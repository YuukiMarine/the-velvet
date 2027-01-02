/**
 * navigator store — F6 黑猫：窗口开关 + 回合仲裁器（Batch2）+ 会话持久化与人格（Batch3）。
 *
 * 仲裁器把「消息流」与「LLM 回合」解耦（F6_NAVIGATOR_MEMORY.md §3）：
 *   idle → collecting(动态收口窗口) → thinking(AI 在飞,可 abort) → replying(分段吐泡,可打断) → idle
 * 崩溃安全：待收口批 = 消息流尾部连续的用户消息（从日志推导）；计时器/AbortController 易失。
 *
 * 持久化（Batch3）：会话按「每日 × 人格」一条（跨天清流、切人格开新会话，当日切回旧人格
 * 恢复旧会话）；消息/卡片状态/吞话全部落 Dexie，跨重启存活。hydrate 异步、写库 fire-and-forget，
 * 竞态用 pendingWrites 缓冲（hydrate 完成前产生的消息补写入库）。
 *
 * 连续上下文（第 38 批）：会话行还是一天一条（界面按天翻、日记 / 归档按天写），但**带给模型的对话不再按天断**——
 * 一位人格一条线：之前几天还在对话窗里的原话（threadPrior）+ 今天的，按 token 预算滑动；超了才把最早一截折进前情提要
 * （maintainThread，规则在 navigatorThread）。聊天原文一直留在本机，不再有 7 天删除，也不再有「压缩」把原文换成摘要。
 */
import { create } from 'zustand';
import { prefetchWeather, weatherConfigOf } from '@/utils/weather';
import { v4 as uuidv4 } from 'uuid';
import { db } from '@/db';
import { useAppStore, toLocalDateKey } from '@/store';
import { getAIConfig, getAssistantAIConfig } from '@/utils/aiClient';
import { isThinkingModel } from '@/utils/aiProviders';
import { isNativeHost } from '@/utils/aiTransport';
import {
  ACTION_META, buildDailyGreeting, buildDigestLines, buildFallbackReply, buildShortGreeting,
  buildSnapshot, isLedgerCard, type NavigatorDraft,
} from '@/utils/navigatorRegistry';
import {
  generateAIGreeting, runNavigatorTurn, splitSegments, startTriage,
  type MemoRef, type TriageResult, type TurnExtras, type TurnHistoryItem,
} from '@/utils/navigatorIntent';
import { assocTick, pickAssociation } from '@/utils/navigatorAssociation';
import { anchorLine, anchorOf, ensurePersonaAnchor, ensurePersonaSerious, seriousOf } from '@/utils/navigatorPersona';
import { buildDayRecall, hasRecallCue, RECALL_GAP_LINE } from '@/utils/navigatorDayRecall';
import { buildHappenings, coachStyleOf, happeningsBlock, happeningsSince } from '@/utils/navigatorHappenings';
import { recordsBlock, searchRecords } from '@/utils/navigatorIndex';
import { freshGreetBlock, freshItems, freshTitles, freshTurnBlock, markFresh } from '@/utils/navigatorFresh';
import { CURRENT_VERSION, markUpdateTold, releaseNotesLine, updateToTell } from '@/utils/appUpdate';
import { copyText } from '@/i18n/core';
import { briefingBlock, FIRST_MEET_LINE, freshIntroLine, recordsLevelOf } from '@/utils/navigatorBriefing';
import { tarotBlock } from '@/utils/navigatorTarot';
import { maybeRefreshProfileFromRecords } from '@/utils/navigatorProfileRefresh';
import { attachDataUrlsToCard } from '@/utils/navigatorCardImages';
import { careTemplateLine, scheduleCare, takeCareLine } from '@/utils/navigatorGravity';
import {
  buildOldStoryLine, buildTogetherLine, markMilestoneMentioned, noteOldStoryMentioned, pickOldStory, togetherFacts,
} from '@/utils/navigatorBond';
import { adoptDiarySeed, buildInnerLine, buildOwnDayLine, ensureOwnDay, noteOwnDayMentioned, peekInner, peekOwnDay } from '@/utils/navigatorDay';
import { noteInnerShown } from '@/utils/navigatorInner';
import { diaryBlock, writeDiaries } from '@/utils/navigatorDiary';
import { evolveBlock, maybeEvolve } from '@/utils/navigatorEvolve';
import {
  AFTERTHOUGHT_MAX_MS, AFTERTHOUGHT_MIN_MS, appendSessionRead, buildLocalFacts, noteRead, readConfig,
  renderAfterthought, startRead, type AfterthoughtBasis, type LocalTurnFacts, type ReadResult,
} from '@/utils/navigatorRead';
import { dressDigest } from '@/utils/navigatorDress';
import { useTailor } from '@/tailor/state';
import { paceAfterTurn, paceKnobs, paceNoteAfterthought, raisedTopic, type PaceChannelId } from '@/utils/navigatorPace';
import { trialFocusing } from '@/utils/navigatorTrial';
import { useTrialStore } from '@/utils/trialRun';
import {
  buildAskLine, buildCheerLine, buildUpcomingLine, listPromises, markCheered, noteAskResult, promiseContext, promisePhase,
  sniffPromises, type PromiseMemo,
} from '@/utils/navigatorPromise';
import {
  openerInstruction, openerTemplate, settleDeliveredPushes, takePushOpener, type PushOpener, type TalkKind,
} from '@/utils/navigatorPush';
import { budgetAlertAgain, budgetAlertDue, budgetAlertLines, noteBudgetAlert } from '@/utils/navigatorBudget';
import type { AlertKind } from '@/utils/ledgerAlerts';
import { looksLikeBill, saysBill, shotCard, type ShotCard } from '@/utils/navigatorReceipt';
import { parseLedgerShot } from '@/utils/ledgerAI';
import { MILESTONES } from '@/utils/navigatorBond';
import { dayLabelCN, relativeDayCN } from '@/utils/navigatorClock';
import {
  archiveBeforeFold, bitsBlock, buildWarmthLine, finalizeStaleSessions, followUpLine, getProfile, lazySweepMemos, loadTurnMemory, loadWho, noteBitsUsed, noteFollowUpOffered,
  summarizeThreadFold,
} from '@/utils/navigatorMemory';
import { ROSTER_BY_CONTEXT, ROSTER_GREET } from '@/utils/navigatorRecall';
import { profileLine, splitDayLevel, whoHead, whoTail } from '@/utils/navigatorWho';
import {
  capToBudget, chunkLines, CONTEXT_BUDGET, contextSizeOf, FOLD_KEEP_RATIO, foldLines, HARD_CAP_RATIO, itemTokens, localFoldSummary, planFold,
  readThread, threadSummaryBlock, writeThread, type ThreadLineItem,
} from '@/utils/navigatorThread';
import { markReportGreeted, markAnnualGreeted } from '@/utils/reportNotice';
import { buildTopicPermission, noteHappeningsMentioned, noteTopicsMentioned, unmentionedHappenings } from '@/utils/navigatorTopics';
import { buildWishContextLine, maybeProposeWishProgress } from '@/utils/navigatorWishProgress';
import { describeImagesSettled, imageBlockForTurn, type ImageDescResult } from '@/utils/visionIntake';
import { webStageNote, type WebLookup, type WebSource } from '@/utils/navigatorWeb';
import { isNetworkError } from '@/utils/aiNet';
import { BUILTIN_NAVIGATOR_PRESETS, knownCustomPreset, markPresetMissing, personaWithExamples, presetNameOf, presetToStore, resolveNavigatorPreset } from '@/constants/navigatorPresets';
import type { NavigatorMemo, NavigatorMessageRow, NavigatorPreset, Settings } from '@/types';
import { isAITimeout } from '@/utils/aiErrors';

/**
 * 这个人格今天问候过没有（第 37 批 · 串戏修补）：以前全人格共用 navigatorLastGreetDate，当天先和黑猫聊过、再切到别的人格，
 * 那个人格只拿到一句模板短招呼（还是黑猫口吻），没有自己的问候、回访和沉下来第二天那句。
 * 旧字段照旧写，当「今天有人格问候过」；navigatorGreetDates 细分到人格。老档没有这张表时按旧字段算，升级当天不会重复问候。
 */
const greetedToday = (settings: Settings, presetId: string, dateKey: string): boolean =>
  settings.navigatorLastGreetDate === dateKey && (!settings.navigatorGreetDates || settings.navigatorGreetDates[presetId] === dateKey);
const greetedPatch = (settings: Settings, presetId: string, dateKey: string): Partial<Settings> => ({
  navigatorLastGreetDate: dateKey,
  navigatorGreetDates: { ...(settings.navigatorLastGreetDate === dateKey ? settings.navigatorGreetDates ?? {} : {}), [presetId]: dateKey },
});

/** 一次最多随消息发几张图（第 38 批 d）：每张都要单独过一遍视觉模型、原图也留在本机聊天记录里 */
export const MAX_CHAT_IMAGES = 6;

export type NavigatorCardStatus = 'pending' | 'done' | 'cancelled';
export type NavigatorPhase = 'idle' | 'collecting' | 'thinking' | 'replying';

export interface NavigatorMessage {
  id: string;
  /** cat=黑猫气泡 / user=用户气泡 / card=待确认动作卡 / summary=compact 摘要占位（Batch3 后段） */
  role: 'cat' | 'user' | 'card' | 'summary';
  text?: string;
  /** 用户随消息附的图片（降采样后的 data URL；FS3.4 聊天发图）。
   *  收口时经视觉档转述成文字并入 batch——分诊/表演看到的都是转述文本（半解耦） */
  imageDataUrl?: string;
  /** 视觉档的转述结果（第 4 轮持久化）：这一轮被打断重来时直接复用，历史里也能带上 */
  imageDesc?: string;
  draft?: NavigatorDraft;
  cardStatus?: NavigatorCardStatus;
  /** 用户手改过这张卡：进卡片实录，模型据此知道内容已不是它提议的那版 */
  userEdited?: boolean;
  /** 执行成功后的回执文案（渲染在卡片下方的签章行） */
  receipt?: string;
  /** 沉下来的那一轮（第 25 批）：归档时标 [沉]，归档器不从中出话头 */
  heavy?: boolean;
  /** 这条回复沾到的记忆 id（「想起了 x 件事」小标，挂在一轮回复的第一泡上；第 38 批起回完再挂、设置里打开才显示） */
  recalled?: string[];
  /** 执行过又撤销了（第 28 批 · G2）：卡片标「已撤销」，实录写【已撤销】 */
  undone?: boolean;
  /** 执行成功的时刻（第 28 批）：回执旁「撤销」按它算 10 分钟 */
  actionAt?: number;
  /** 同一条回复里这一泡后面切掉的原文（句号 / 双破折号 / 换行；没删 = ''）：拼回历史按它接（第 33 批） */
  sep?: string;
  /** 这条回复联网查过的来源（第 38 批 e）：挂在一轮回复的最后一泡上，界面在它下面列出来 */
  sources?: WebSource[];
  createdAt: number;
  /** 归属会话：上拉加载的历史消息与今日会话共存于 messages，凭它区分（收口批 / 卡片实录只认今日的；写库时写回它自己的会话） */
  sessionId?: string;
}

/** 气泡时间戳（渲染层 + 历史上下文标注共用）：今天 HH:mm / 昨天 HH:mm / M月D日 HH:mm */
// @copy
export function formatBubbleTime(ts: number): string {
  const d = new Date(ts);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const today0 = new Date();
  today0.setHours(0, 0, 0, 0);
  if (ts >= today0.getTime()) return hm;
  if (ts >= today0.getTime() - 86400_000) return `昨天 ${hm}`;
  return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
}

/** 相邻消息隔 >5 分钟 → 显示新时间戳（UI 与 LLM 历史标注同一规则） */
export const TIME_GAP_MS = 5 * 60 * 1000;

/**
 * 一轮没回上 / 没收完 / 等太久（第 38 批 b）。易失、不进库：界面据此在消息流底下出一行带按钮的提示。
 *   failed  —— 这一轮一个字都没回上（超时 / 没连上 / 服务商报错 / 上次没等到回复就关了）→「重试」
 *   cut     —— 回复说到一半断了，已经上屏的先留着 →「重说一遍」（撤掉半截，整条重新生成）
 *   stalled —— 还在等，但已经很久没动静 →「重新连接」（掐掉挂着的请求，重发）
 * 以前：没回上是推一句「刚才没接住，稍后再试试」当回复（进了聊天记录，话还得重打一遍）；说到一半断了则什么提示都没有。
 */
export interface NavigatorTurnIssue {
  kind: 'failed' | 'cut' | 'stalled';
  /** failed 的原因：超时 / 没连上 / 上次没等到回复 / 其它（detail 里是原话） */
  why?: 'timeout' | 'network' | 'lost' | 'error';
  /** why=error 时服务商 / 客户端给的原话（截短）：余额不足、Key 失效这类得让用户看到 */
  detail?: string;
}

interface NavigatorState {
  isOpen: boolean;
  /** 会话所属日期（跨天清流判据） */
  dateKey: string;
  /** 当前会话 id（hydrate 后非空） */
  sessionId: string | null;
  messages: NavigatorMessage[];
  /** 已加载历史的最早日期（上拉分页游标；初始=今日） */
  oldestLoadedDate: string;
  /** 是否还有更早的历史可拉（原文一直留在本机，拉到这位人格的第一场为止） */
  hasOlder: boolean;
  /** 上拉加载更早一天的对话（当前人格线；返回是否加载到内容） */
  loadOlder: () => Promise<boolean>;
  /** 自定义人格（内置在常量里，不入表） */
  presets: NavigatorPreset[];
  /**
   * 设置里指着的自定义人格在这台设备上**真的没有**（换设备 / 备份没带人格表）时的一句说明（第 23 批 · 串戏排查 ②）：
   * 以前静默回落黑猫，用户只觉得「角色突然换了」；现在回落后在对话里明说一次，说完清掉
   */
  presetNotice: string | null;
  /**
   * 对话窗的水位（第 38 批 · 连续上下文）：带给模型的原话从这个时刻（消息的 createdAt）开始，再早的在前情提要里。
   * 0 = 还没折过（载入的都在窗里）。界面据此在消息流里画一道「这条线往上，助手只记得大意」
   */
  contextFrom: number;
  /** 仲裁器相位（UI 据此渲染打字指示等） */
  phase: NavigatorPhase;
  /** 这一轮出的岔子（见 NavigatorTurnIssue）；没事为 null */
  turnIssue: NavigatorTurnIssue | null;
  /** 这一轮正在做的事（第 38 批 e）：联网查证时是「正在联网查…」/「正在读链接…」，显示在打字指示里；易失，没有为 null */
  turnNote: string | null;
  /** 重试 / 重说一遍 / 重新连接：把这一轮的回复重新生成（已经上屏的半截先撤掉） */
  retryTurn: () => void;
  open: () => void;
  close: () => void;
  /** 当前激活人格（settings.navigatorPresetId 解析；缺省黑猫） */
  activePreset: () => NavigatorPreset;
  loadPresets: () => Promise<void>;
  /** 第一次用到人格前把表读进来（读过就不再读；正在读就等它）——「聊着聊着变黑猫」修复的根（第 12 轮） */
  ensurePresets: () => Promise<void>;
  savePreset: (p: NavigatorPreset) => Promise<void>;
  deletePreset: (id: string) => Promise<void>;
  /** 切人格 = 开（或恢复）该人格的今日会话，空会话时播接管语 */
  switchPreset: (id: string) => Promise<void>;
  /** 跨天则清流并重挂当日会话；返回是否发生了清流 */
  rolloverIfNewDay: () => boolean;
  /** 输入框活动信号（聚焦且非空 / IME 组合中）→ 收口窗口挂起等它说完 */
  setInputActive: (active: boolean) => void;
  /**
   * 用户发一条消息 → 进入/重置收口，或打断 thinking/replying；可随消息附图。
   * 多图（第 38 批 d）传数组：库里仍是「一条消息一张图」（视觉转述、重试、记录卡挂图都按消息算），
   * 一次发出的几条时间戳紧挨着，窗口里并成一组显示；文字跟在最后一张那条上。
   */
  userSend: (text: string, images?: string | string[]) => void;
  /** 开窗问候：先 hydrate 当日会话，空会话才问候（跨天完整版走 AI + 超时落模板） */
  greet: () => void;
  /** sep：流式切泡时这一泡后面切掉的原文（拼回历史用，见 NavigatorMessage.sep）。返回这条消息的 id */
  pushCat: (text: string, sep?: string) => string;
  pushUser: (text: string, imageDataUrl?: string) => void;
  pushCard: (draft: NavigatorDraft) => string;
  updateCard: (id: string, patch: Partial<Pick<NavigatorMessage, 'draft' | 'cardStatus' | 'userEdited' | 'receipt' | 'undone' | 'actionAt'>>) => void;
}

/**
 * 消息的时刻严格递增（第 38 批）：同一毫秒里连推几泡（问候分段、卡片连发）以前 createdAt 相同，
 * 重开后按 createdAt 排序时这几泡的先后就看 id 的字典序了——顺序会乱；对话线按时刻折叠也要靠它分得清先后
 */
let lastMsgAt = 0;
const nextMsgAt = (): number => {
  lastMsgAt = Math.max(Date.now(), lastMsgAt + 1);
  return lastMsgAt;
};
const msg = (partial: Omit<NavigatorMessage, 'id' | 'createdAt'>): NavigatorMessage => ({
  id: uuidv4(),
  createdAt: nextMsgAt(),
  ...partial,
});

// ── 仲裁器易失状态（模块级；崩溃/重开即重建，不进 zustand） ──
let settleTimer: ReturnType<typeof setTimeout> | null = null;
let settleWaitStart = 0;
let turnAbort: AbortController | null = null;
/** 代计数：每次打断/清流 +1，异步续体凭票入场，过期作废 */
let generation = 0;
let inputActive = false;
/** 被打断吞掉的回复段（随 session.swallowed 持久化，跨重启回捞） */
let swallowed: string[] = [];
/** hydrate 完成前产生的消息先入内存，这里排队补写 */
let pendingWrites: NavigatorMessage[] = [];
let hydrating: Promise<void> | null = null;
/** 人格表读过一次就算齐（savePreset / deletePreset 会再读）；读失败保持 false，下次用到再试 */
let presetsLoaded = false;
/** 人格表「读过了」的标记作废（导入备份 / 拉取 / 清空数据之后）：下次用到时重读，不然要重启才看得到新的人格 */
export function invalidateNavigatorPresets(): void {
  presetsLoaded = false;
}
/** 缺失人格的提示只说一次（每个人格 id 一次；第 31 批：设置不再被改写，不记一下的话每次启动都会说） */
const MISSING_NOTICE_KEY = 'velvet.navMissingPresetNotice.v1';
function missingNoticeShown(id: string): boolean {
  try { return localStorage.getItem(MISSING_NOTICE_KEY) === id; } catch { return false; }
}
function rememberMissingNotice(id: string | null): void {
  try { if (id) localStorage.setItem(MISSING_NOTICE_KEY, id); else localStorage.removeItem(MISSING_NOTICE_KEY); } catch { /* */ }
}
let presetsLoading: Promise<void> | null = null;
/**
 * 收口窗口里预跑的分诊（第 24 批 · D2）：用户发完一句，等 250ms 没再发就开始分诊；收口时批次没变就直接用。
 * key = 批次文本 + 卡片实录 + 历史长度——任何一样变了都作废重跑。带图的批次要先转述，不预跑。
 */
let prefetch: { key: string; promise: Promise<TriageResult>; abort: AbortController; read: Promise<ReadResult | null>; facts: LocalTurnFacts } | null = null;
/** 补一句（第 36 批）：回完过几十秒再发一条短的；用户一打字 / 关窗 / 新一轮就取消 */
let afterthoughtTimer: ReturnType<typeof setTimeout> | null = null;
const cancelAfterthought = () => { if (afterthoughtTimer) { clearTimeout(afterthoughtTimer); afterthoughtTimer = null; } };
let prefetchTimer: ReturnType<typeof setTimeout> | null = null;
const PREFETCH_DEBOUNCE_MS = 250;
const clearPrefetch = () => {
  if (prefetchTimer) { clearTimeout(prefetchTimer); prefetchTimer = null; }
  prefetch?.abort.abort();
  prefetch = null;
};
/**
 * 连续上下文（第 38 批）：这位人格今天之前、还在对话窗里的原话（旧 → 新）。只进上下文、不进界面——界面看更早的靠上拉。
 * 已经转成轻量的行（正文里带好图片转述），不留图片本体。挂载会话时装、换人格 / 过零点时清、折叠后裁。
 */
interface ThreadItem extends ThreadLineItem { sep?: string }
let threadPrior: ThreadItem[] = [];
/** 折叠单飞；写提要失败后歇一会儿再试 */
let threadBusy = false;
let threadRetryAt = 0;
/** 一次折的量太大就分几块并进提要（每块 ≤ 这么多 token） */
const FOLD_CHUNK_TOKENS = 8000;
/** 上次说话到现在不到这么久（哪怕过了零点）：算接着聊——不另起问候，上一场对话直接留在屏幕上 */
const CONTINUE_GAP_MS = 3 * 3600_000;
/** 清空数据 / 导入之后由 store 调：内存里的对话线一并清掉 */
export function resetNavigatorThread(): void {
  threadPrior = [];
  threadRetryAt = 0;
  lastTurn = null;
  lastWeb = null;
  billReads.clear();
}
/**
 * 最近一次查成的联网结果（第 38 批 e）：之后一小段时间里接着聊同一件事时当背景带着（追问「那篇里第三点怎么说的」不用重查；
 * 真要重查时把读过的链接一并交过去，让它能再读一遍）。只在内存里，换人格不带、重开 App 就没了。
 */
let lastWeb: { at: number; presetId: string; lookup: WebLookup } | null = null;
const WEB_CARRY_MS = 20 * 60_000;
/** 联网查证那一段的卡顿提示放宽到这么久（查证自己 45 秒超时，见 navigatorWeb.WEB_TIMEOUT_MS；比它长，别查着查着跳出「重新连接」） */
const STALL_HINT_WEB_MS = 60_000;
/**
 * 发来的照片读出来的记账卡（第 38 批 t），按图片消息的 id 记着：这一轮被打断、或者重试时接着用，不再读一遍。
 * null = 按账单读过了，里面没有账。只在内存里
 */
const billReads = new Map<string, ShotCard | null>();
/** 一轮里最多按账单细读这么多张（每张都要再过一遍视觉模型）；读太久就算了，照常聊 */
const MAX_BILLS_PER_TURN = 3;
const BILL_READ_MS = 45_000;
/** 上一轮带着的记忆（第 26 批）：分诊的 forget 卡只认这些 id；预跑分诊时也用它 */
let lastMemoRefs: MemoRef[] = [];

/**
 * 最近一轮的底子（第 38 批 b · 重试用）：是哪几条用户消息、吐过哪些泡、当时带着的「被打断没说完的话」、分诊 / 读的结果。
 * settled = 这一轮的收尾（开卡、读留档、嗅探约定、愿望提议）已经做过——重说时只重新生成回复，这些不再来一遍。
 */
interface TurnTrace {
  batchIds: string[];
  replyIds: string[];
  swallowed: string[];
  triage?: TriageResult;
  read?: ReadResult | null;
  /** 这一轮查成的联网结果（第 38 批 e）：重试 / 重说时接着用，不再查一遍 */
  web?: WebLookup;
  settled: boolean;
}
let lastTurn: TurnTrace | null = null;
/** 被「重新连接」掐掉的那一代：它没吐完的不算「被用户打断」，不记进 swallowed */
let discardedGen = -1;
/** 卡顿计时：这一轮这么久没动静（没开始新请求、没收到增量、没吐泡）→ 出「重新连接」 */
let stallTimer: ReturnType<typeof setTimeout> | null = null;
const STALL_HINT_MS = 30_000;
/**
 * 本来就会安静很久的两种情况给足时间，别动不动就提示：原生通道拿不到流式（整段生成完才回来）；
 * 「闷头想」的思维链模型想的时候一个字节都不发
 */
const STALL_HINT_SLOW_MS = 60_000;
/** 这一轮用哪个时长（收口时按当前的助手配置定） */
let stallHintMs = STALL_HINT_MS;
/** 切到后台又回来（连接多半已经被系统掐了）：这么久还没动静就提示，不用再等满 30 秒 */
const STALL_AFTER_RESUME_MS = 15_000;
const RESUME_AWAY_MS = 5_000;
/** 回到前台时由下面的 visibilitychange 监听调（store 建好后挂上） */
let onResumeFromBackground: (() => void) | null = null;

/** 没回上的原因 → 界面那一行说什么 */
const failureIssue = (e: unknown): NavigatorTurnIssue => {
  const m = e instanceof Error ? e.message : String(e ?? '');
  if (isAITimeout(e) || m.includes('超时')) return { kind: 'failed', why: 'timeout' };
  if (isNetworkError(e)) return { kind: 'failed', why: 'network' };
  return { kind: 'failed', why: 'error', detail: m.replace(/\s+/g, ' ').trim().slice(0, 90) };
};

/**
 * AI 问候的**总闸**。generateAIGreeting 里另有「多久没动静就算断了」的那一道；这里只兜「想个没完」。
 * 原来是 30 秒（空闲 9 秒）。12-31 作者：「每日第一句问候降档的时间太短了，我换了比较好的模型，上下文一长就会慢非常多」，放到两分半。
 * 等得久也不耽误人：几秒后那行小字会说一声还在想，他先开口就不等了；Key 不对、断网会立刻报错，照旧马上落模板。
 */
const GREET_TOTAL_MS = 150_000;
/** 过多久说一声「还在想」 */
const GREET_NOTE_MS = 7_000;
const SETTLE_INPUT_POLL_MS = 500;
const SETTLE_INPUT_MAX_WAIT_MS = 15000;

const isD0 = () =>
  typeof document !== 'undefined' && document.documentElement.getAttribute('data-boldness') === '0';

/** 动态收口窗口：按"这句像不像说完了"定时长（D0 压最短，仪式不变负担） */
const settleWindowMs = (text: string): number => {
  if (isD0()) return 300;
  const t = text.trim();
  if (/[。？！?!~～)）」”]$/.test(t)) return 800;
  if (t.length <= 4 || /[，、,…—-]$/.test(t)) return 2500;
  return 1400;
};

/** 分段吐泡延迟：模拟打字节奏（D0 直出） */
const segmentDelayMs = (seg: string): number => {
  if (isD0()) return 0;
  const base = Math.min(2200, Math.max(400, seg.length * 30));
  return Math.round(base * (0.85 + Math.random() * 0.3));
};

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** 可中断睡眠：小片轮询 gen，打断在 ~120ms 内被察觉（吐泡段间隙即插话点） */
const sleepUnlessStale = async (ms: number, gen: number): Promise<boolean> => {
  let waited = 0;
  while (waited < ms) {
    if (gen !== generation) return false;
    const chunk = Math.min(120, ms - waited);
    await sleep(chunk);
    waited += chunk;
  }
  return gen === generation;
};

const clearSettle = () => {
  if (settleTimer) { clearTimeout(settleTimer); settleTimer = null; }
};

// ── 持久化编解码 ──

const toRow = (m: NavigatorMessage, sessionId: string): NavigatorMessageRow => ({
  id: m.id,
  sessionId,
  role: m.role,
  text: m.text,
  imageDataUrl: m.imageDataUrl,
  imageDesc: m.imageDesc,
  draftJson: m.draft ? JSON.stringify(m.draft) : undefined,
  cardStatus: m.cardStatus,
  userEdited: m.userEdited,
  receipt: m.receipt,
  heavy: m.heavy,
  recalled: m.recalled,
  undone: m.undone,
  actionAt: m.actionAt,
  sep: m.sep,
  sources: m.sources,
  createdAt: m.createdAt,
});

/** 单行解析失败只丢这条的草稿，不能让 rows.map 整批抛掉——
 *  一条损坏记录若把整日会话恢复炸掉，代价远大于少一张卡片草稿 */
const parseDraft = (json: string | undefined): NavigatorDraft | undefined => {
  if (!json) return undefined;
  try {
    return JSON.parse(json) as NavigatorDraft;
  } catch (e) {
    console.warn('[navigator] draftJson 损坏，跳过该条草稿', e);
    return undefined;
  }
};

const fromRow = (r: NavigatorMessageRow): NavigatorMessage => ({
  id: r.id,
  role: r.role,
  text: r.text,
  imageDataUrl: r.imageDataUrl,
  imageDesc: r.imageDesc,
  draft: parseDraft(r.draftJson),
  cardStatus: r.cardStatus,
  userEdited: r.userEdited,
  receipt: r.receipt,
  heavy: r.heavy,
  recalled: r.recalled,
  undone: r.undone,
  actionAt: r.actionAt,
  sep: r.sep,
  sources: r.sources,
  createdAt: r.createdAt,
  sessionId: r.sessionId,
});

/** 一条消息在上下文里的正文：带图的把转述带上（第 4 轮；没转述也没配文的给个占位） */
const contextTextOf = (m: Pick<NavigatorMessage, 'text' | 'imageDataUrl' | 'imageDesc'>): string =>
  m.imageDataUrl
    ? `${m.text ?? ''}${m.imageDesc ? `（图片：${m.imageDesc.slice(0, 160)}）` : m.text ? '' : '（发了一张图片）'}`
    : (m.text ?? '');

/** 消息 / 库里的行 → 对话线上的一行（卡片不进；没正文的不进） */
const toThreadItem = (m: Pick<NavigatorMessage, 'role' | 'text' | 'imageDataUrl' | 'imageDesc' | 'createdAt' | 'sep'>): ThreadItem | null => {
  if (m.role !== 'cat' && m.role !== 'user' && m.role !== 'summary') return null;
  const text = contextTextOf(m);
  if (!text) return null;
  return { role: m.role, text, createdAt: m.createdAt, ...(m.role === 'cat' && m.sep !== undefined ? { sep: m.sep } : {}) };
};
type TalkItem = ThreadItem & { role: 'cat' | 'user' };
const isTalk = (x: ThreadItem): x is TalkItem => x.role !== 'summary';

export const useNavigatorStore = create<NavigatorState>((set, get) => {
  /** 消息写库（fire-and-forget；未 hydrate 先排队） */
  const persistMessage = (m: NavigatorMessage) => {
    const sid = get().sessionId;
    if (!sid) { pendingWrites.push(m); return; }
    // 写回它自己的会话（第 38 批修）：上拉看到的前几天的卡片点了确认 / 取消，以前一律盖成今天的会话 id——那条消息就「搬」到了今天
    const own = m.sessionId ?? sid;
    void db.navigatorMessages.put(toRow(m, own)).catch((e) => console.warn('[navigator] 消息写库失败', e));
    // userSpoke：「相处时长」数一起聊过几天用（这天用户开过口）
    if (own === sid) void db.navigatorSessions.update(sid, { updatedAt: new Date(), ...(m.role === 'user' ? { userSpoke: true } : {}) }).catch(() => {});
  };

  const persistSwallowed = () => {
    const sid = get().sessionId;
    if (sid) void db.navigatorSessions.update(sid, { swallowed, updatedAt: new Date() }).catch(() => {});
  };

  /**
   * 挂载「今日 × 当前人格」的会话：有则恢复（消息回灌），无则新建。
   * 跨天/切人格都汇到这里——它是会话生命周期的唯一入口。
   */
  const hydrateSession = (): Promise<void> => {
    if (hydrating) return hydrating;
    hydrating = (async () => {
      try {
        // 人格表先读进来：没读到就解析人格，自定义人格会挂到黑猫的会话线上（第 12 轮）
        await get().ensurePresets();
        const today = toLocalDateKey();
        const preset = get().activePreset();
        const cur = get();
        if (cur.sessionId && cur.dateKey === today) {
          // 已挂载今日会话：只需校验人格没变
          const row = await db.navigatorSessions.get(cur.sessionId);
          if (row && row.presetId === preset.id) return;
        }
        const existing = await db.navigatorSessions
          .where('dateKey').equals(today)
          .and((s) => s.presetId === preset.id)
          .first();
        const sessionId = existing?.id ?? uuidv4();
        if (!existing) {
          await db.navigatorSessions.put({
            id: sessionId, dateKey: today, presetId: preset.id,
            createdAt: new Date(), updatedAt: new Date(),
          });
        }
        const rows = await db.navigatorMessages.where('sessionId').equals(sessionId).sortBy('createdAt');
        // 连续上下文（第 38 批）：这位人格之前几天、还在对话窗里的原话
        const thread = await loadThreadPrior(preset.id, today);
        swallowed = existing?.swallowed ?? [];
        // hydrate 期间产生的内存消息（如无 Key 秒开就发话）追加在库存消息之后并补写
        const inMemoryNew = pendingWrites.slice().map((m) => ({ ...m, sessionId }));
        pendingWrites = [];
        threadPrior = thread.prior;
        // 刚聊完不久又打开（哪怕过了零点）：上一场对话直接留在屏幕上，接着聊（greet 那边也不另起问候）
        const carry = thread.lastRows.length && Date.now() - thread.lastAt < CONTINUE_GAP_MS ? thread.lastRows.map(fromRow) : [];
        set({
          sessionId, dateKey: today, messages: [...carry, ...rows.map(fromRow), ...inMemoryNew],
          oldestLoadedDate: carry.length ? thread.lastDateKey : today, hasOlder: true, contextFrom: thread.at,
        });
        for (const m of inMemoryNew) persistMessage(m);
        void maintainThread(); // 上下文长度调小过 / 上次没折完：这里补一次
      } catch (e) {
        console.warn('[navigator] 会话挂载失败（本次退化为内存会话）', e);
      } finally {
        hydrating = null;
      }
    })();
    return hydrating;
  };

  /**
   * 这位人格今天之前、还在对话窗里的原话（第 38 批）。聊天原文一直留在本机——以前这里是「7 天保存期」的删除。
   *   · 水位定过：水位之后的全装（到硬上限为止）；
   *   · 没定过（刚升级上来 / 这位人格第一次用）：从最近往前装到预算的六成——留出余量，免得下一轮就要折——并把水位定在装到的地方
   *     （再早的那些天，日记和每天的摘要里有）。
   * 顺手带回最近一场有内容的会话：刚聊完不久的话直接留在屏幕上。
   */
  const loadThreadPrior = async (presetId: string, today: string): Promise<{ prior: ThreadItem[]; at: number; lastRows: NavigatorMessageRow[]; lastDateKey: string; lastAt: number }> => {
    const st = readThread(presetId);
    const out = { prior: [] as ThreadItem[], at: st.at, lastRows: [] as NavigatorMessageRow[], lastDateKey: today, lastAt: 0 };
    try {
      const cat = BUILTIN_NAVIGATOR_PRESETS[0].id;
      const budget = CONTEXT_BUDGET[contextSizeOf(useAppStore.getState().settings)];
      const cap = st.at > 0 ? budget * HARD_CAP_RATIO : budget * FOLD_KEEP_RATIO;
      const sessions = (await db.navigatorSessions.toArray())
        .filter((x) => (x.presetId ?? cat) === presetId && x.dateKey < today)
        .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
      let tokens = 0;
      for (const sess of sessions) {
        const rows = await db.navigatorMessages.where('sessionId').equals(sess.id).sortBy('createdAt');
        if (!rows.length) continue;
        if (!out.lastRows.length) { out.lastRows = rows; out.lastDateKey = sess.dateKey; out.lastAt = rows[rows.length - 1].createdAt; }
        const items = rows.map(toThreadItem).filter((x): x is ThreadItem => !!x);
        const inWindow = items.filter((x) => x.createdAt >= st.at);
        out.prior = [...inWindow, ...out.prior];
        tokens += inWindow.filter(isTalk).reduce((n, it) => n + itemTokens(it), 0);
        if (inWindow.length < items.length || tokens > cap) break; // 跨过水位了 / 装满了
      }
      // 按时刻排一遍：老版本的压缩 / 卡片回写会把前几天的行挂到别的会话上，逐场拼出来的先后不一定对
      out.prior.sort((a, b) => a.createdAt - b.createdAt);
      // 装多了就从头按整轮丢到上限以内
      const talk = out.prior.filter(isTalk);
      const kept = capToBudget(talk, cap);
      const trimmed = kept.length > 0 && kept.length < talk.length;
      if (trimmed) { const from = kept[0].createdAt; out.prior = out.prior.filter((x) => x.createdAt >= from); }
      if (out.prior.length && (st.at === 0 || trimmed)) {
        out.at = out.prior[0].createdAt;
        writeThread(presetId, { ...st, at: out.at });
      }
    } catch (e) {
      if (import.meta.env.DEV) console.warn('[navigator] 对话线载入失败（这次只带今天的）', e);
    }
    return out;
  };

  /** 今日会话的消息（上拉 / 接着聊留在屏幕上的前几天的消息只供浏览，不进收口批和卡片实录；上下文走 threadItems） */
  const currentSessionMessages = (): NavigatorMessage[] => {
    const sid = get().sessionId;
    return get().messages.filter((m) => !sid || !m.sessionId || m.sessionId === sid);
  };

  /** 待收口的那几条 = 消息尾部"最后一条非用户消息之后"的连续用户消息（§3.7 可推导性） */
  const pendingUserMessages = (): NavigatorMessage[] => {
    const ms = currentSessionMessages();
    let i = ms.length;
    while (i > 0 && ms[i - 1].role === 'user') i--;
    return ms.slice(i);
  };

  /** 待收口批的正文（同一段尾部用户消息） */
  const pendingBatch = (): string => pendingUserMessages().map((m) => m.text ?? '').join('\n');

  /** 待收口批里带图的消息（同一段尾部用户消息，同口径推导） */
  const pendingImageMessages = (): NavigatorMessage[] => pendingUserMessages().filter((m) => !!m.imageDataUrl);

  /** 把视觉转述写回消息（内存 + 库），下次收口直接复用 */
  const rememberImageDesc = (id: string, imageDesc: string) => {
    set((s) => ({ messages: s.messages.map((m) => (m.id === id ? { ...m, imageDesc } : m)) }));
    const updated = get().messages.find((m) => m.id === id);
    if (updated) persistMessage(updated);
  };

  /**
   * 对话线上还在窗里的行（第 38 批）：之前几天的（threadPrior）+ 今天的（不含尾部待收口的用户消息）；水位之前的不算。
   * 含老版本压缩留下的摘要行（role=summary），历史投影时滤掉、另放在动态块开头。
   */
  const threadItems = (before?: number): ThreadItem[] => {
    const ms = currentSessionMessages();
    let end = ms.length;
    while (end > 0 && ms[end - 1].role === 'user') end--;
    const at = get().contextFrom;
    // before（第 38 批 b · 重说一遍）：那一批用户消息后面可能已经跟着卡片了、不在尾部，改按时刻截——只要这一批之前的
    const todays = ms.slice(0, end).filter((m) => before === undefined || m.createdAt < before).map(toThreadItem).filter((x): x is ThreadItem => !!x);
    return [...threadPrior, ...todays].filter((x) => x.createdAt >= at).sort((a, b) => a.createdAt - b.createdAt);
  };

  /**
   * 历史投影（不含待收口批）。卡片**不进 assistant 历史**——模型会模仿自己
   * "说过"的折叠标记、在 reply 里手画假卡；卡片状态改走动态块的数据区（cardsDigest）。
   * createdAt 随行传出：intent 层按「隔 >5 分钟标时间」给模型时间感（与 UI 时间戳同规则；跨天的会标上日子）。
   */
  const historyForTurn = (before?: number): TurnHistoryItem[] =>
    threadItems(before).filter(isTalk).map((x): TurnHistoryItem => ({ role: x.role, text: x.text, createdAt: x.createdAt, sep: x.sep }));

  const clearStall = () => { if (stallTimer) { clearTimeout(stallTimer); stallTimer = null; } };
  /** 卡顿计时（第 38 批 b）：到点这一轮还在等 → 出「重新连接」；有动静就重新计时（见 turnBeat） */
  const armStall = (gen: number, ms: number = stallHintMs) => {
    clearStall();
    stallTimer = setTimeout(() => {
      stallTimer = null;
      if (gen !== generation) return;
      const p = get().phase;
      if (p === 'thinking' || p === 'replying') set({ turnIssue: { kind: 'stalled' } });
    }, ms);
  };
  /** 这一轮有动静了（开始请求 / 收到增量 / 吐了一泡）：提示收起来，重新计时 */
  const turnBeat = (gen: number) => {
    if (gen !== generation) return;
    if (get().turnIssue?.kind === 'stalled') set({ turnIssue: null });
    armStall(gen);
  };
  // 切到后台再回来：连接多半已经被系统掐了，读流的那一头却常常收不到任何错误、就那么挂着。
  // 这一轮还在等（计时器还挂着）→ 把计时缩短，尽快给出「重新连接」；其间收到新内容，turnBeat 会把它恢复成平时的长度
  onResumeFromBackground = () => {
    const p = get().phase;
    if (stallTimer && (p === 'thinking' || p === 'replying')) armStall(generation, STALL_AFTER_RESUME_MS);
  };

  /** 本会话卡片实录（进动态块数据区）：AI 提议的与用户手建的一视同仁，模型据此读卡 */
  const cardsDigest = (): string[] =>
    currentSessionMessages()
      .filter((m) => m.role === 'card' && m.draft)
      .slice(-10)
      .map((m) => {
        // 撤销过的（第 28 批）：模型得知道它已经不生效了，别再当成办完了
        const status = m.draft!.kind === 'budgetAlert' ? '已经跟他说过，不用确认'
          : m.undone ? '已撤销' : m.cardStatus === 'done' ? '已确认生效' : m.cardStatus === 'cancelled' ? '已取消' : '待用户确认';
        // 用户手改过就显式标出来：否则改后的卡和模型自己提议的那版在实录里长得一模一样，
        // 模型无从得知内容被动过（用户上报「Agent 不知道我改没改 / 取消没取消卡片」）
        const edited = m.userEdited ? ' · 用户已手改' : '';
        // 记账卡不带账户那一行（buildDigestLines）：账户名只留本机
        const head = m.draft!.kind === 'dress' ? dressDigest(m.draft!, m.id, useTailor.getState().job) : buildDigestLines(m.draft!).join('；');
        return `- ${ACTION_META[m.draft!.kind].label}【${status}${edited}】${head}${m.receipt ? `（回执：${m.receipt}）` : ''}`;
      });

  /** 动态块开头：前情提要（水位之前折出去的那些）+ 老版本压缩留下的摘要行里还在窗内的 */
  const threadLeadBlock = (): string => {
    const legacy = threadItems().filter((x) => x.role === 'summary').map((x) => x.text.trim()).filter(Boolean);
    return [
      threadSummaryBlock(readThread(get().activePreset().id).summary),
      legacy.length ? `【更早的一段对话（当时压成了摘要，原话没留）】\n${legacy.map((t) => `- ${t}`).join('\n')}` : '',
    ].filter(Boolean).join('\n');
  };

  /**
   * 对话窗的维护（第 38 批；替掉「阈值泵」和「今天早些时候」两套）：回复完了看一眼——窗里的原话超过预算（设置里的上下文长度）
   * 才动手，把最早的一截（折到预算的六成）并进前情提要，然后把水位挪过去。**库里和界面上的消息一个字都不动**。
   * 提要没写成：还没到硬上限就先不动（原话都还带着），过一分钟再试；到了硬上限才本地拼一句顶上。
   */
  const maintainThread = async () => {
    if (threadBusy || Date.now() < threadRetryAt) return;
    const sid = get().sessionId;
    const settings = useAppStore.getState().settings;
    if (!sid || !getAIConfig(settings)) return; // 没配 AI 时不走模型，谈不上上下文
    const pid = get().activePreset().id;
    const items = threadItems();
    const talk = items.filter(isTalk);
    const budget = CONTEXT_BUDGET[contextSizeOf(settings)];
    const cut = planFold(talk, budget);
    if (cut <= 0) return;
    const newAt = talk[cut].createdAt;
    const folded = items.filter((x) => x.createdAt < newAt);
    if (!folded.length) return;
    threadBusy = true;
    try {
      // 折叠前先归档（第 38 批 q）：要折出去的这截里还没归档的，先交给归档器抽记忆 / 改画像；成不成都不挡折叠（收尾时还会从进度往后读）
      await archiveBeforeFold(pid, newAt).catch(() => undefined);
      if (get().sessionId !== sid || get().activePreset().id !== pid) return;
      const st = readThread(pid);
      let summary: string | null = st.summary;
      // 它说的话记在它自己名下（第 46 批）：提要里两个人的事分开写
      const selfName = get().activePreset().name;
      for (const chunk of chunkLines(foldLines(folded, selfName), FOLD_CHUNK_TOKENS)) {
        summary = await summarizeThreadFold(summary, chunk, selfName);
        if (summary === null) break;
      }
      if (get().sessionId !== sid || get().activePreset().id !== pid) return; // 期间换了人格 / 过了零点：这次作废，下回再折
      if (summary === null) {
        const total = talk.reduce((n, it) => n + itemTokens(it), 0);
        if (total <= budget * HARD_CAP_RATIO) { threadRetryAt = Date.now() + 60_000; return; }
        summary = localFoldSummary(st.summary, folded);
      }
      writeThread(pid, { at: newAt, summary, through: folded[folded.length - 1].createdAt });
      threadPrior = threadPrior.filter((x) => x.createdAt >= newAt);
      set({ contextFrom: newAt });
    } catch (e) {
      if (import.meta.env.DEV) console.warn('[navigator] 对话窗折叠失败', e);
    } finally {
      threadBusy = false;
    }
  };

  const prefetchKey = (batch: string): string => `${batch}\u0001${cardsDigest().join('|')}\u0001${historyForTurn().length}`;
  /** 收口窗口里预跑分诊（第 24 批 · D2）：等 250ms 没再发就开始；批次没变就不重跑 */
  const schedulePrefetch = () => {
    if (prefetchTimer) clearTimeout(prefetchTimer);
    prefetchTimer = setTimeout(() => {
      prefetchTimer = null;
      if (get().phase !== 'collecting') return;
      if (!getAIConfig(useAppStore.getState().settings)) return;
      if (pendingImageMessages().length) return;
      const batch = pendingBatch().trim();
      if (!batch) return;
      const key = prefetchKey(batch);
      if (prefetch && prefetch.key === key) return;
      prefetch?.abort.abort();
      const abort = new AbortController();
      const history = historyForTurn();
      const promise = startTriage(history, batch, cardsDigest(), abort.signal, lastMemoRefs);
      promise.catch(() => { /* 收口时现跑 */ });
      // 「读」（第 36 批）和分诊并行预跑：本地事实先算（会话行里上一轮想的要读一次库）
      const presetNow = get().activePreset();
      const sidNow = get().sessionId;
      const factsP = buildLocalFacts(history, batch, Date.now(), sidNow, paceKnobs(useAppStore.getState().settings).askLimit)
        .then((f) => ({ ...f, fresh: freshTitles(freshItems(presetNow.id)) }));
      // 他是谁也交给它（第 46 批）：不知道的话，它会拿自己的人设去猜
      const whoP = loadWho(presetNow);
      const read = Promise.all([factsP, whoP]).then(([facts, who]) => startRead(useAppStore.getState().settings, personaWithExamples(presetNow), history, batch, facts, abort.signal, who));
      read.catch(() => { /* 回合里现跑 */ });
      const entry = { key, promise, abort, read, facts: { gapMinutes: null, askStreak: 0, shortAck: false, openings: [], lastRead: null, mood: null } as LocalTurnFacts };
      void factsP.then((facts) => { entry.facts = facts; });
      prefetch = entry;
    }, PREFETCH_DEBOUNCE_MS);
  };

  /**
   * 出卡前的机械查重（分诊漏网时的兜底；语义级查重靠分诊的三张清单）：
   * ① 同批内完全同键的草稿只留一张；
   * ② activity/todo 与场上**待确认**同类卡同键 → 拦（那张卡还在等确认，一张就够）；
   * ③ todo 与任务清单里未归档任务同名 → 拦（改旧任务走 editTodo，重建只会出重复项）；
   * ④ editTodo 与场上待确认的同一改法完全相同 → 拦。
   * 已确认生效的卡不在此拦：用户明确说「又做了一次」属于合法重复，交给分诊判断。
   */
  const dedupDrafts = (drafts: NavigatorDraft[]): NavigatorDraft[] => {
    if (drafts.length === 0) return drafts;
    const norm = (t: string) => t.toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
    const keyOf = (d: NavigatorDraft): string =>
      d.kind === 'activity' ? `a:${norm(d.text)}`
        : d.kind === 'todo' ? `t:${norm(d.title)}`
          : d.kind === 'editTodo' ? `e:${d.todoId}:${JSON.stringify([d.title, d.attribute, d.points, d.repeatDaily, d.deadline, d.archive])}`
            // 开试炼的卡场上只留一张（第 38 批 n）：钟一次只能走一场，还有一张等确认就别再出第二张
            : d.kind === 'trial' ? 'trial'
              // 换装也一样（第 51 批 b）：一次只做一身
              : d.kind === 'dress' ? 'dress'
              // 改同一笔账的同一种改法，场上只留一张（第 38 批 t）
              : d.kind === 'editLedger' ? `l:${d.entryId || d.candidates?.join()}:${JSON.stringify(d.patch)}`
                : '';
    const blocked = new Set<string>();
    for (const m of currentSessionMessages()) {
      if (m.role === 'card' && m.draft && m.cardStatus === 'pending') {
        const k = keyOf(m.draft);
        if (k) blocked.add(k);
      }
    }
    for (const t of useAppStore.getState().todos) {
      if (t.isActive && !t.archivedAt) blocked.add(`t:${norm(t.title)}`);
    }
    return drafts.filter((d) => {
      const k = keyOf(d);
      if (!k) return true; // ledger/completeTodo/bigdeal 不做机械查重
      if (blocked.has(k)) {
        if (import.meta.env.DEV) console.warn('[navigator] 机械查重拦下重复草稿:', d);
        return false;
      }
      blocked.add(k); // 同批内去重
      return true;
    });
  };

  /** 还在等着、还能问的那条约定（推送开场用） */
  const openPromiseById = async (id: string): Promise<PromiseMemo | null> => {
    const m = (await listPromises()).find((x) => x.id === id);
    if (!m) return null;
    const phase = promisePhase(m);
    return phase === 'due' || phase === 'today' ? m : null;
  };

  /** 他此刻正在逆境试炼（专注途中抽空点开的）：不起话头、不提醒、问候也只招呼一声 */
  const inTrial = (): boolean =>
    useAppStore.getState().settings.trialEnabled !== false && trialFocusing(useTrialStore.getState().run, Date.now());
  /** 试炼途中点开、只招呼了一声：今天那份完整的问候还欠着，收工以后再打开就补上（第 38 批 y） */
  let greetOwed = false;

  /**
   * 预算提醒（第 38 批 t，样稿 D1）：打开对话之后、在这里记完一笔之后看一眼，该说就说一句、带一张进度卡。
   * 半夜不说；今天沉下来过、正在试炼、他正在打字都不说——没说出口就不算说过，下次再看。
   */
  let budgetTelling = false;
  const tellBudget = async (again?: AlertKind | null) => {
    const free = () => get().isOpen && get().phase === 'idle' && !get().turnIssue && !inputActive;
    if (budgetTelling || !free() || new Date().getHours() < 6) return;
    if (currentSessionMessages().some((m) => m.heavy)) return;
    if (inTrial()) return;
    budgetTelling = true;
    try {
      const gen = generation;
      const sid = get().sessionId;
      const d = (again ? await budgetAlertAgain(again) : null) ?? await budgetAlertDue();
      if (!d) return;
      const lines = await budgetAlertLines(d, get().activePreset());
      if (gen !== generation || get().sessionId !== sid || !free()) return;
      await noteBudgetAlert(d);
      for (const line of lines) get().pushCat(line);
      get().pushCard(d);
      void useAppStore.getState().syncNotifications(); // 已经当面说了：排着的那条通知撤掉
    } catch (e) {
      console.warn('[navigator] 预算提醒没说成', e);
    } finally {
      budgetTelling = false;
    }
  };

  /**
   * 照片里是小票 / 账单就再细读一遍，读成一张记账卡（第 38 批 t，样稿 D3）。读不成返回空，照常聊。
   * 只读还没按账单读过的；读过的（被打断 / 重试）接着用
   */
  const readBills = async (msgs: NavigatorMessage[], signal: AbortSignal): Promise<void> => {
    const todo = msgs.filter((m) => m.imageDataUrl && !billReads.has(m.id)).slice(0, MAX_BILLS_PER_TURN);
    if (!todo.length) return;
    const ac = new AbortController();
    const stop = () => ac.abort();
    if (signal.aborted) stop(); else signal.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(stop, BILL_READ_MS);
    try {
      await Promise.all(todo.map(async (m) => {
        const { settings, ledgerAccounts, ledgerEntries } = useAppStore.getState();
        const read = await parseLedgerShot(m.imageDataUrl!, settings, ledgerAccounts, ac.signal);
        if (ac.signal.aborted || read.via === 'none') return; // 没读完 / 没读成的不记：重试时再读
        billReads.set(m.id, shotCard(read, { entries: ledgerEntries, accounts: ledgerAccounts }, toLocalDateKey(), m.id));
      }));
    } catch (e) {
      if (import.meta.env.DEV) console.warn('[navigator] 小票没读成，照常聊', e);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
    }
  };

  /** 今天已经聊过了又从推送进来：开场句接在后面（模板，按人格口吻） */
  const deliverOpenerInline = async (op: PushOpener<TalkKind>) => {
    const preset = get().activePreset();
    const today = toLocalDateKey();
    let line = '';
    if (op.kind === 'promise') {
      const m = await openPromiseById(op.ref);
      if (m) {
        line = openerTemplate('promise', preset.id, { rel: relativeDayCN(m.dueDate, today), topic: m.promiseTopic });
        get().pushCat(line);
        void noteAskResult(m, line).then(() => useAppStore.getState().syncNotifications());
      }
      return;
    }
    if (op.kind === 'milestone') {
      const ms = MILESTONES.find((x) => String(x.days) === op.ref);
      if (ms) {
        line = openerTemplate('milestone', preset.id, { label: ms.label });
        get().pushCat(line);
        markMilestoneMentioned(preset.id, ms.days);
      }
      return;
    }
    get().pushCat(openerTemplate('missyou', preset.id, {}));
  };

  /** 补一句（第 36 批）：回完过 20–45 秒，还是空闲、他没在打字、最后一条还是自己的 → 把心里那句用人格的口吻补发出来 */
  const scheduleAfterthought = (gen: number, preset: NavigatorPreset, anchor: string, unsaid: string, basis: AfterthoughtBasis) => {
    cancelAfterthought();
    const delay = AFTERTHOUGHT_MIN_MS + Math.random() * (AFTERTHOUGHT_MAX_MS - AFTERTHOUGHT_MIN_MS);
    afterthoughtTimer = setTimeout(() => {
      afterthoughtTimer = null;
      void (async () => {
        const stillFree = () => gen === generation && get().isOpen && get().phase === 'idle' && !inputActive && currentSessionMessages().slice(-1)[0]?.role === 'cat';
        if (!stillFree()) return;
        const cfg = readConfig(useAppStore.getState().settings);
        if (!cfg) return;
        const text = await renderAfterthought(cfg, personaWithExamples(preset), anchorLine(anchor), unsaid, basis);
        if (!text || !stillFree()) return;
        get().pushCat(text);
        noteTopicsMentioned(text);
        paceNoteAfterthought(preset.id); // 节奏的账：这一句他接没接，下一轮判
      })();
    }, delay);
  };

  /**
   * 收口 → thinking → replying → idle（gen 凭票，全程可被打断作废）。
   * force = 不等输入框（用户点了重试，就是现在）；redo = 重说上一轮（第 38 批 b）：按那一轮记下的用户消息重新生成回复，
   * 分诊 / 读的结果有就接着用，那一轮已经做过的收尾（开卡、嗅探约定……）不再来一遍。
   */
  const settleNow = async (opts: { force?: boolean; redo?: TurnTrace } = {}) => {
    if (get().phase !== 'collecting') return;
    if (!opts.force && inputActive && Date.now() - settleWaitStart < SETTLE_INPUT_MAX_WAIT_MS) {
      settleTimer = setTimeout(() => void settleNow(), SETTLE_INPUT_POLL_MS);
      return;
    }
    const redo = opts.redo ?? null;
    // 这一轮的用户消息：平时是尾部那一串；重说时按上一轮记下的 id 找（它们后面可能已经跟着卡片，不在尾部了）
    const batchMsgs = redo
      ? currentSessionMessages().filter((m) => m.role === 'user' && redo.batchIds.includes(m.id))
      : pendingUserMessages();
    const batch = batchMsgs.map((m) => m.text ?? '').join('\n').trim();
    const imageMsgs = batchMsgs.filter((m) => !!m.imageDataUrl);
    const images = imageMsgs.map((m) => m.imageDataUrl!);
    if (!batch && !images.length) { set({ phase: 'idle' }); return; }
    const gen = ++generation;
    set({ phase: 'thinking', turnIssue: null, turnNote: null });
    // 这一轮的用户消息（沉下来时要标记）与起点时刻
    const batchMsgIds = batchMsgs.map((m) => m.id);
    const turnStartedAt = Date.now();
    // 重说时历史只到这一批之前（见 threadItems 的 before）
    const batchFrom = redo ? Math.min(...batchMsgs.map((m) => m.createdAt)) : undefined;
    const turnHistory = () => historyForTurn(batchFrom);
    // 这一轮的底子：没回上 / 说到一半断了时，重试照它来
    const trace: TurnTrace = { batchIds: batchMsgIds, replyIds: [], swallowed: [], triage: redo?.triage, read: redo?.read, web: redo?.web, settled: !!redo?.settled };
    lastTurn = trace;

    const cfg = getAIConfig(useAppStore.getState().settings);
    if (!cfg) {
      // 菜单层模板接话（连发只回这一次——仲裁器治愈 Batch1 的刷屏）
      await sleep(isD0() ? 0 : 500);
      if (gen !== generation) return;
      get().pushCat(buildFallbackReply(get().activePreset().id));
      set({ phase: 'idle' });
      return;
    }
    // 从这里开始看着：太久没动静就出「重新连接」
    {
      const acfg = getAssistantAIConfig(useAppStore.getState().settings);
      stallHintMs = acfg && (isNativeHost(acfg.baseUrl) || isThinkingModel(acfg.model)) ? STALL_HINT_SLOW_MS : STALL_HINT_MS;
    }
    armStall(gen);

    // 预跑的分诊对得上这一批就接着用，对不上的取消（第 24 批 · D2）；重说不用预跑的
    if (prefetchTimer) { clearTimeout(prefetchTimer); prefetchTimer = null; }
    const pre = !redo && prefetch && !images.length && prefetch.key === prefetchKey(batch) ? prefetch : null;
    if (prefetch && !pre) prefetch.abort.abort();
    prefetch = null;

    // 人格表没读进来之前别开口（否则自定义人格会静默解析成黑猫，第 12 轮）
    await get().ensurePresets();
    if (gen !== generation) { pre?.abort.abort(); return; }
    turnAbort = new AbortController();
    if (pre) turnAbort.signal.addEventListener('abort', () => pre.abort.abort(), { once: true });
    // 上一轮被打断没说完的话：带给这一轮；重说时用那一轮当时带着的（它已经从会话行上清掉了）
    const mySwallowed = redo && redo.swallowed.length ? redo.swallowed : swallowed;
    trace.swallowed = mySwallowed;
    swallowed = [];
    persistSwallowed();
    try {
      /**
       * 图片预读（FS3.4）：图先经视觉档转述成文字，再并入 batch 本体——分诊只看
       * userText，转述并进 batch 两相才都看得见（卡片同款半解耦：视觉挂了不拖垮聊天，
       * 失败时如实告知模型「你没看到图」，让它向用户交代而不是装看过）。
       */
      let turnBatch = batch;
      let opened: ShotCard[] = [];
      if (images.length) {
        // 已转述过的（上一轮被打断、这轮重来）直接复用；没转述的限并发逐张转述，读出来一张记一张（第 38 批 d：
        // 以前任何一张失败整批作废、读到的也不留——多图时一张超时就全白读）
        const todo = imageMsgs.filter((m) => !m.imageDesc);
        let errorHint = '';
        let fresh: ImageDescResult[] = [];
        // 小票 / 账单（第 38 批 t）：他自己说了是来记账的，就和转述一起读；没说就等转述出来，像消费凭证再细读
        const canBill = useAppStore.getState().settings.ledgerEnabled !== false;
        const billStage = (msgs: NavigatorMessage[]) => {
          if (!msgs.some((m) => !billReads.has(m.id))) return Promise.resolve();
          // @copy
          set({ turnNote: '正在读小票…' });
          armStall(gen, STALL_HINT_WEB_MS);
          return readBills(msgs, turnAbort!.signal);
        };
        const early = canBill && saysBill(batch) ? billStage(imageMsgs) : null;
        try {
          fresh = todo.length
            ? await describeImagesSettled(todo.map((m) => m.imageDataUrl!), useAppStore.getState().settings, turnAbort.signal, { onEach: () => { if (!early) turnBeat(gen); } })
            : [];
        } catch (e) {
          // 整批都没法读（没配视觉档之类）
          // @copy
          errorHint = e instanceof Error ? e.message.slice(0, 60) : '视觉调用失败';
        }
        // 读出来的先记下（哪怕这一轮已经被新消息打断：下一轮收口直接用，不再读一遍）
        const freshById = new Map<string, string>();
        todo.forEach((m, i) => {
          const r = fresh[i];
          if (r?.ok) { rememberImageDesc(m.id, r.text); freshById.set(m.id, r.text); }
          else if (r && !errorHint) errorHint = r.error.slice(0, 60);
        });
        if (gen !== generation) return;
        const descOf = (m: NavigatorMessage): string => m.imageDesc ?? freshById.get(m.id) ?? '';
        if (canBill) {
          await (early ?? billStage(imageMsgs.filter((m) => looksLikeBill(descOf(m)))));
          if (gen !== generation) return;
          set({ turnNote: null });
          opened = imageMsgs.flatMap((m) => billReads.get(m.id) ?? []);
        }
        turnBeat(gen);
        // 转述没成、小票却读出来了（比如没配视觉档、本机识字）：把读到的写给它，别让它说「没看到图」
        const seen = (m: NavigatorMessage): string => {
          const card = descOf(m) ? null : billReads.get(m.id);
          return card ? `一张消费凭证：${buildDigestLines(card).join('；')}` : descOf(m);
        };
        turnBatch = [batch, imageBlockForTurn(imageMsgs.map(seen), errorHint)].filter(Boolean).join('\n');
      }
      // 素材并行取（第 24 批把串行改成并行：记忆 / 画像 / 相处 / 约定 / 最近几次聊天 / 按日子回溯 / 人设锚）
      const presetNow = get().activePreset();
      const activeId = presetNow.id;
      const todayKey = toLocalDateKey();
      const settingsNow = useAppStore.getState().settings;
      const coach = coachStyleOf(presetNow);
      // 之前几句用户的话（新的在后）：召回时权重减半地一起查，指代（「那个考试」）才接得上
      const prevUser = turnHistory().filter((h) => h.role === 'user').slice(-2).map((h) => h.text);
      const turnNo = assocTick(presetNow.id);
      void turnNo;
      const recordsLevel = recordsLevelOf(settingsNow);
      // 他上次说话之后自己在 App 里记的（12-31 作者：聊到一半切出去记完回来，要马上看得到）
      const fresh = freshItems(activeId);
      const [memory, profile, who, together, pctx, diaries, dayRecall, anchor, sinceKey, serious, bits, tarot, evolve] = await Promise.all([
        loadTurnMemory(batch, activeId, prevUser, ROSTER_BY_CONTEXT[contextSizeOf(settingsNow)], presetNow.name), // 记忆（第 38 批重做：常驻清单 + 实词命中的沾边 + 话头；纯本地，失败返回空不阻断）
        getProfile(activeId),
        loadWho(presetNow), // 他是谁（第 46 批）：先想一遍、天级块开头、回合末尾、补一句都用这一份
        togetherFacts(presetNow.id),
        promiseContext(Date.now(), presetNow.id),
        diaryBlock(presetNow.id, todayKey), // 你的日记（第 36 批 c：替掉「最近几次聊天的摘要」；近 3 天全文、4–14 天缩略；没日记的日子退回摘要行）
        buildDayRecall(batch, presetNow.id, todayKey, presetNow.name), // 他说起「昨天 / 上周三」→ 那几天的摘要和记忆
        // 人设锚：自定义人格第一次用到要 AI 写一句（≤ 4s，超了这轮先用兜底）
        Promise.race([ensurePersonaAnchor(presetNow, settingsNow), sleep(4000).then(() => anchorOf(presetNow))]),
        happeningsSince(presetNow.id, todayKey), // 近况流：上次聊完是哪天
        Promise.race([ensurePersonaSerious(presetNow, settingsNow), sleep(4000).then(() => seriousOf(presetNow))]), // 认真模式（沉下来时用）
        bitsBlock(presetNow.id), // 你们之间的说法（第 26 批）
        // 塔罗块（第 35 批 f）：只有「让助手了解你的记录」高档才有；结论第一次要压一句，最多等 3s，超了这轮先不带
        Promise.race([tarotBlock(presetNow, settingsNow, todayKey), sleep(3000).then(() => '')]),
        evolveBlock(presetNow.id), // 印象 + 最近学到的（第 36 批 c · 自进化；天级）
      ]);
      // 走神位（第 26 批 · §24.11）：概率 + 冷却在模块里；姿态门控在 intent 层（闲话一律跟着 casualContext 走）
      const assoc = await pickAssociation(presetNow, settingsNow, [...prevUser, batch], new Set(memory.matchedIds));
      // 「忘掉那条」的候选：给分诊的 forget 卡认 id（比沾边的松，只给分诊、不贴给表演）
      const memoRefs: MemoRef[] = memory.refs;
      lastMemoRefs = memoRefs;
      // 用户这句里用到了你们的说法 → 计一次
      void noteBitsUsed(batch, bits.bits);
      // 活用记录（第 25 批）：近况流（本地算，按话题配额去掉提过的）+ 和这句话有关的记录（本地索引）+ 用户简报（天级）
      // 「让助手了解你的记录」关着（第 35 批 f 三档的 off）：近况流、记录检索也一并不给——只剩今日状态和聊天记忆
      // 今天刚说过预算（第 38 批 t）：「这周花得比平时多」就别再提一遍
      const toldBudget = currentSessionMessages().some((m) => m.draft?.kind === 'budgetAlert');
      const happenings = recordsLevel === 'off' ? [] : unmentionedHappenings(buildHappenings(sinceKey, coach, todayKey))
        .filter((h) => !(toldBudget && h.key.startsWith('spend:'))).slice(0, 5);
      const recordHits = recordsLevel === 'off' ? [] : searchRecords(batch, 4);
      // 天级块分成「他的事」和「你自己的事」两段（第 46 批）：以前几块接着往下贴，模型会把用户的记忆当成自己的设定。
      // 常驻记忆清单放在前面：它只在记忆变了才变，比后面按天变的几块更稳，前缀缓存能多吃一段
      const dayLevel = splitDayLevel(
        [whoHead(who), memory.rosterBlock, briefingBlock(presetNow, settingsNow, todayKey), freshIntroLine(presetNow, settingsNow, todayKey), tarot],
        [evolve, diaries],
      );
      const coachLine = coach === 'push'
        ? '【相处方式】督促型：ta 没做的事（断了的习惯、快到的截止、没动的任务）可以提，一天最多一次，说事实不说教、不翻旧账。'
        : '【相处方式】陪伴型：只提好事和快到的事；没做的、断了的不主动提，ta 说起再接。';
      const extra = [
        profileLine(profile),
        freshTurnBlock(fresh),
        // 问起版本、更新了什么，才把发布说明带上（每一轮都带的只有一行版本号，见 buildDynamicContext）
        releaseNotesLine(batch),
        // 和这句话沾边的记忆：放到回合里「读」完之后再定（turnExtras.memoryMatch；读给了检索词会再对一遍）
        recordsBlock(recordHits),
        bits.block,
        buildWarmthLine(),
        buildWishContextLine(), // 愿望与距离（PRD_V2.6 §8 的"读取"侧；无愿望时返回空串被 filter 掉）
        // 第二批：相处时长（纪念日只在问候里提，这里去掉）
        buildTogetherLine({ ...together, milestone: undefined }),
        // 回访约定：快到的事当背景（别追问）；该问的那一条交给闲聊（倾诉 / 道别时 intent 层不放），这一轮就不翻旧账
        buildUpcomingLine(pctx, todayKey),
      ].filter(Boolean);
      const ask = pctx.ask;
      // 话头（第 38 批）：以前贴在记忆行上、贴了就清，模型没问也算问过；现在和别的「起」排队，问出口才清
      const followUp: NavigatorMemo | null = ask ? null : memory.followUp;
      const oldStory = ask ? null : await pickOldStory(together);
      if (gen !== generation) return;
      // 「起」每轮只放一条（第 36 批）：约定该问的 > 话头 > 走神 > 旧事 > 近况，共用问题预算；「收着」档一半的轮次一条都不放。自己的一天另算（它只是背景）
      // 节奏（第 38 批 p）：放不放这一条、回完补不补一句、连问几轮才提醒，都看「性格」那一档；选「自适应」时按他平时接不接来（navigatorPace）。
      // 他正在试炼（专注途中抽空来说话的）：这一轮不起话头、回完也不补一句
      const pace = paceKnobs(settingsNow);
      const focusing = inTrial();
      const slot: 'ask' | 'followUp' | 'assoc' | 'oldStory' | 'happenings' | null = focusing || Math.random() >= pace.slot ? null
        : ask ? 'ask' : followUp ? 'followUp' : assoc?.line ? 'assoc' : oldStory ? 'oldStory' : happenings.length ? 'happenings' : null;
      const slotLine = slot === 'ask' && ask ? buildAskLine(ask, todayKey)
        : slot === 'followUp' && followUp ? followUpLine(followUp, presetNow.name)
          : slot === 'assoc' ? (assoc?.line ?? '')
            : slot === 'oldStory' && oldStory ? buildOldStoryLine(oldStory, presetNow.name)
              : slot === 'happenings' ? happeningsBlock(happenings) : '';
      // 读的本地事实：预跑算好的拿来用，没有就现算
      const readFacts = pre?.facts ?? { ...await buildLocalFacts(turnHistory(), batch, turnStartedAt, get().sessionId, pace.askLimit), fresh: freshTitles(fresh) };
      if (gen !== generation) return;
      // 这一轮它起没起头（节奏的账用）：递过去的那条「起」、或它自己的事在回复里出现了 = 起了话头；不然回复里有问句 = 问了问题
      const topicProbes: string[] = slot === 'ask' && ask ? [ask.promiseTopic]
        : slot === 'followUp' && followUp ? [followUp.followUp ?? '', followUp.text]
          : slot === 'assoc' && assoc ? [assoc.memo.text]
            : slot === 'oldStory' && oldStory ? [oldStory.text]
              : slot === 'happenings' ? happenings.flatMap((h) => h.probes) : [];
      const ownDayNow = peekOwnDay(presetNow.id);
      if (ownDayNow && ownDayNow.kind !== 'signature') topicProbes.push(ownDayNow.text);
      topicProbes.push(peekInner(presetNow.id)?.want ?? '');
      let initiative: PaceChannelId | null = null;
      const turnExtras: TurnExtras = {
        // 心思（第 36 批 c）也放闲话位：倾诉 / 道别 / 精力低 / 沉下来时和别的闲话一起收起
        casualContext: [slotLine, buildOwnDayLine(presetNow.id), buildInnerLine(presetNow.id)],
        afterReply: (text, _stance, _energy, casualShown) => {
          initiative = casualShown && raisedTopic(text, topicProbes) ? 'topic' : /[?？]/.test(text) ? 'ask' : null;
          markFresh(activeId, fresh); // 这一句送到了，才算看过
          noteOwnDayMentioned(text, presetNow.id);
          if (casualShown) noteInnerShown(text, presetNow.id, peekInner(presetNow.id));
          if (oldStory && slot === 'oldStory') noteOldStoryMentioned(text, presetNow.id, oldStory);
          if (casualShown && slot === 'happenings') noteHappeningsMentioned(text, happenings);
          if (followUp && casualShown && slot === 'followUp') void noteFollowUpOffered(followUp, text);
          void noteBitsUsed(text, bits.bits);
          // 交给它了才算一次机会：问了 → 问过了；没问 → 记一次，两次都没问就作废（关了就重排推送：那条不用推了）
          if (ask && casualShown && slot === 'ask') void noteAskResult(ask, text).then((r) => { if (r !== 'deferred') void useAppStore.getState().syncNotifications(); });
        },
        // 重说：上一轮的分诊 / 读原样交回去（卡片已经照那份开过了，再分诊一次只会对不上）
        pretriage: redo?.triage ? Promise.resolve(redo.triage) : pre?.promise,
        preread: redo && redo.read !== undefined ? Promise.resolve(redo.read) : pre?.read,
        // 联网（第 38 批 e）：重试 / 重说时上一轮查到的接着用；前面几轮查到的没过期就带着
        preweb: redo?.web,
        webCarry: lastWeb && lastWeb.presetId === presetNow.id && Date.now() - lastWeb.at < WEB_CARRY_MS
          ? { lookup: lastWeb.lookup, minutesAgo: (Date.now() - lastWeb.at) / 60_000 }
          : undefined,
        onWebStage: (stage) => {
          if (gen !== generation) return;
          set({ turnNote: stage ? webStageNote(stage) : null });
          if (!stage) { turnBeat(gen); return; }
          // 查证要好几秒到几十秒，中间没有增量：这一段把卡顿计时放宽，查完（turnBeat）再恢复
          if (get().turnIssue?.kind === 'stalled') set({ turnIssue: null });
          armStall(gen, STALL_HINT_WEB_MS);
        },
        onWeb: (w) => {
          if (!w.ok) return;
          trace.web = w;
          if (w.searched) lastWeb = { at: Date.now(), presetId: presetNow.id, lookup: w };
        },
        readFacts,
        presetId: presetNow.id,
        who,
        serious,
        coachLine,
        memoRefs,
        opened,
        dayLevel,
        leading: [threadLeadBlock()].filter(Boolean),
        trailing: [
          dayRecall.block,
          whoTail(who), // 「他是谁」紧挨着「你是谁」（第 46 批）：最后再说一遍这是两个人
          anchorLine(anchor), // 人设锚一定在最后一行（第 24 批 · C1）
        ].filter(Boolean),
        memoryMatch: {
          resolve: (cue) => (cue ? memory.rematch(cue) : { block: memory.matchBlock, ids: memory.matchedIds }),
          // 他在问「记不记得」、沾边的记忆和那几天里都没找到：让它先在对话和清单里找，找不到就明说别编（第 24 批 · A2）
          gapLine: hasRecallCue(batch) && !dayRecall.found ? RECALL_GAP_LINE : '',
        },
      };
      const persona = personaWithExamples(presetNow);
      const immersive = !!settingsNow.navigatorImmersive && !isD0();

      // 两种模式都走流式（第 24 批 · D3）：拟真按标点切泡、普通按空行切段；切出来的先入队，这里按节奏吐（吐泡与生成并行）
      const queue: Array<{ seg: string; sep?: string }> = [];
      let streamEnded = false;
      turnBeat(gen); // 素材备齐、要发请求了
      const turnPromise = runNavigatorTurn(
        turnHistory(), turnBatch, mySwallowed, turnAbort.signal, cardsDigest(), persona, extra,
        {
          mode: immersive ? 'sentence' : 'paragraph',
          onSegment: (seg, sep) => { queue.push({ seg, sep }); return gen === generation; },
          onBeat: () => turnBeat(gen),
        },
        turnExtras,
      ).finally(() => { streamEnded = true; });
      turnPromise.catch(() => { /* 下面 await 时再处理；这里只防「未处理的拒绝」 */ });
      // 被打断：还没吐出去的记下来带给下一轮。被「重新连接」掐掉的不算（那一轮是整条重说，不需要「你刚才没说完」）
      const bail = () => {
        if (gen === discardedGen) return;
        swallowed = queue.splice(0).map((q) => q.seg);
        persistSwallowed();
      };
      for (;;) {
        if (gen !== generation) { bail(); return; }
        if (queue.length > 0) {
          if (get().phase !== 'replying') set({ phase: 'replying' });
          const { seg, sep } = queue.shift()!;
          trace.replyIds.push(get().pushCat(seg, sep));
          turnBeat(gen);
          if (streamEnded && queue.length === 0) continue;
          // 拟真固定 1.2s 一泡；普通模式按下一段的长度模拟打字（D0 直出）。段间隙 = 天然插话点
          const wait = immersive ? 1200 : segmentDelayMs(queue[0]?.seg ?? seg);
          if (wait > 0) {
            const alive = await sleepUnlessStale(wait, gen);
            if (!alive) { bail(); return; }
          }
        } else if (streamEnded) {
          break;
        } else {
          const alive = await sleepUnlessStale(90, gen);
          if (!alive) { bail(); return; }
        }
      }
      const result = await turnPromise;
      if (gen !== generation) return;
      clearStall();
      // 这一轮的收尾做过没有：重说（上一轮已经收过尾）时，开卡 / 读留档 / 嗅探约定 / 愿望提议都不再来一遍
      const alreadySettled = trace.settled;
      trace.triage = result.triage;
      trace.read = result.read;
      trace.settled = true;
      // 联网查过（第 38 批 e）：来源挂在这一轮回复的最后一泡上，界面在它下面列出来（重说时新的那一条照样挂）
      if (result.web?.ok && result.web.searched && result.web.sources.length && trace.replyIds.length) {
        const lastId = trace.replyIds[trace.replyIds.length - 1];
        const target = get().messages.find((m) => m.id === lastId);
        if (target) {
          const upd = { ...target, sources: result.web.sources };
          set((st) => ({ messages: st.messages.map((m) => (m.id === lastId ? upd : m)) }));
          persistMessage(upd);
        }
      }
      // 「想起了 x 件事」（第 26 批；第 38 批改成回完再挂）：只挂和这句话沾边的、以及回复里确实用到的清单项——
      // 以前是把这轮塞给模型的记忆全挂上（含不相干的保底条），用户看到的就是「问一句带出一堆别的事」。界面上默认不显示
      void memory.noteReply(result.segments.join('\n')).then((ids) => {
        if (!ids.length) return;
        const sidNow = get().sessionId;
        const first = get().messages.find((m) => m.role === 'cat' && m.createdAt >= turnStartedAt && (!m.sessionId || m.sessionId === sidNow));
        if (!first) return;
        const upd = { ...first, recalled: ids };
        set((st) => ({ messages: st.messages.map((m) => (m.id === first.id ? upd : m)) }));
        persistMessage(upd);
      });
      if (!alreadySettled) {
        // 小票 / 账单读出来的卡排在前面，不占「一轮最多三张」（第 38 批 t）；沉下来的那一轮什么卡都不出
        if (!result.heavy) for (const d of opened) get().pushCard(d);
        // 换装任务正做着：他对这身说的话直接转过去，不另开卡（第 51 批 b）
        for (const d of result.drafts) if (d.kind === 'dress' && d.relay) void import('@/tailor/job').then((m) => m.tellTailor(d.text));
        const pushed = dedupDrafts(result.drafts.filter((d) => !(d.kind === 'dress' && d.relay))).map((d) => ({ id: get().pushCard(d), kind: d.kind }));
        // 这一批里用户随消息发了图（第 28 批）：第一张记录卡自动带上它，确认时随记录存（卡片上能看到缩略图）
        const sentImages = currentSessionMessages().filter((m) => batchMsgIds.includes(m.id) && m.imageDataUrl).map((m) => m.imageDataUrl!);
        const firstActivity = pushed.find((p) => p.kind === 'activity');
        if (sentImages.length && firstActivity) void attachDataUrlsToCard(firstActivity.id, sentImages);
      }
      // 说到一半断了（第 38 批 b）：已经上屏的留着，下面出一行「重说一遍」
      set({ phase: 'idle', turnIssue: result.cut ? { kind: 'cut' } : null });
      // 节奏的账（第 38 批 p）：他这一句对上一轮起的头接没接（或者明说了「话好多 / 别老问」）、这一轮又起了什么头。
      // 重说不重复记；沉下来的那一轮没读、不记；沉下来 / 话没说完的那一轮也不算起了头
      if (!alreadySettled) {
        paceAfterTurn({
          presetId: presetNow.id,
          now: Date.now(),
          answered: result.heavy ? null : result.read?.answered ?? null,
          wants: result.read?.wants ?? null,
          gapMinutes: readFacts.gapMinutes,
          shortAck: readFacts.shortAck,
          userChars: [...batch.replace(/\s/g, '')].length,
          userText: batch,
          initiative: result.heavy || result.cut ? null : initiative,
        });
      }
      // 「读」留档（第 36 批）：下一轮「我上一轮想的」+ 第二天的日记；闲聊且它心里还有一句没说 → 按性格的概率过几十秒补一句
      const sidAfter = get().sessionId;
      if (result.read && sidAfter) {
        if (!alreadySettled) {
          noteRead(sidAfter, result.read);
          void appendSessionRead(sidAfter, result.read, Date.now());
        }
        const chatty = !result.heavy && (result.stance === 'chat' || result.stance === 'report') && result.energy !== 'low';
        // 话没说完的那一轮不补一句（先等他决定要不要重说）；概率现取（他这一句要是刚说了「你话好多」，这一轮就已经算数）
        if (!result.cut && !focusing && chatty && result.read.unsaid && Math.random() < paceKnobs(settingsNow).afterthought) {
          scheduleAfterthought(gen, presetNow, anchor, result.read.unsaid, { who, said: batch, replied: result.segments.join(' ') });
        }
      }
      if (result.heavy) {
        // 沉下来的那一轮（第 25 批）：这轮的消息标 heavy（归档器不从中出话头）、明天轻轻问一句；不嗅探约定、不提议愿望
        const ids = new Set([...batchMsgIds, ...currentSessionMessages().filter((m) => m.role === 'cat' && m.createdAt >= turnStartedAt).map((m) => m.id)]);
        set((st) => ({ messages: st.messages.map((m) => (ids.has(m.id) ? { ...m, heavy: true } : m)) }));
        for (const m of get().messages) if (ids.has(m.id)) persistMessage(m);
        scheduleCare(presetNow.id, todayKey);
      } else if (!alreadySettled) {
        // 回访约定（后台）：分诊说这句带日子的安排 / 说了约定结果才判（第 24 批 · D4）；分诊没给就按日子词正则；记下 / 关了就重排推送
        void sniffPromises(batch, useAppStore.getState().settings, Date.now(), get().activePreset().id, result.sniffHint).then((changed) => { if (changed) void useAppStore.getState().syncNotifications(); });
        void maybeProposeWishProgress(batch); // 愿望进度提议（六道闸在模块内，PRD_V2.6 §8）
      }
      void maintainThread(); // 对话窗超了预算才动手（把最早一截折进前情提要；原文不动），平时空转
    } catch (e) {
      if (gen !== generation) return; // 被打断的 abort，静默
      clearStall();
      if (import.meta.env.DEV) console.warn('[navigator] 这一轮没回上', e);
      // 没回上（第 38 批 b）：以前是推一句「刚才没接住，稍后再试试」当回复——它进了聊天记录和上下文，用户还得把话重打一遍。
      // 现在不造回复：那几句话留在尾巴上等着（再发新的会一起收口），界面出一行「重试」，原因也写给他看
      set({ phase: 'idle', turnIssue: failureIssue(e) });
    } finally {
      if (gen === generation) turnAbort = null;
    }
  };

  const scheduleSettle = (lastText: string) => {
    clearSettle();
    settleWaitStart = Date.now();
    settleTimer = setTimeout(() => void settleNow(), settleWindowMs(lastText));
  };

  return {
    isOpen: false,
    dateKey: toLocalDateKey(),
    sessionId: null,
    messages: [],
    presets: [],
    presetNotice: null,
    contextFrom: 0,
    phase: 'idle',
    turnIssue: null,
    turnNote: null,
    oldestLoadedDate: toLocalDateKey(),
    hasOlder: true,

    retryTurn: () => {
      const issue = get().turnIssue;
      if (!issue) return;
      const phase = get().phase;
      if (issue.kind === 'stalled') {
        if (phase !== 'thinking' && phase !== 'replying') { set({ turnIssue: null }); return; }
        // 掐掉挂着的这一轮。它不算「被用户打断」：没吐完的不留给下一轮（见 settleNow 的 bail）
        discardedGen = generation;
        generation++;
        turnAbort?.abort();
        turnAbort = null;
      } else if (phase !== 'idle') {
        return; // 已经有新的一轮在跑了
      }
      clearStall();
      clearSettle();
      clearPrefetch();
      cancelAfterthought();
      const trace = lastTurn;
      const ms = currentSessionMessages();
      const batchAlive = !!trace && trace.batchIds.length > 0 && trace.batchIds.every((id) => ms.some((m) => m.id === id));
      if (!trace || !batchAlive) {
        // 那一轮的消息已经不在这个会话里了（换了人格 / 过了零点）：没什么可重试的
        set({ turnIssue: null, turnNote: null, phase: 'idle' });
        return;
      }
      // 这一轮已经上屏的半截回复撤掉（库里一并删）：重说的那版顶上。只动这一轮吐出来的泡，别的消息不碰
      if (trace.replyIds.length) {
        const drop = new Set(trace.replyIds);
        set((s) => ({ messages: s.messages.filter((m) => !drop.has(m.id)) }));
        pendingWrites = pendingWrites.filter((m) => !drop.has(m.id));
        void db.navigatorMessages.bulkDelete([...drop]).catch((e) => console.warn('[navigator] 撤掉半截回复失败', e));
      }
      set({ turnIssue: null, phase: 'collecting' });
      void settleNow({ force: true, redo: { ...trace, replyIds: [] } });
    },

    open: () => set({ isOpen: true }),
    close: () => { cancelAfterthought(); set({ isOpen: false }); },

    loadOlder: async () => {
      const { oldestLoadedDate, hasOlder } = get();
      if (!hasOlder) return false;
      const preset = get().activePreset();
      const cat = BUILTIN_NAVIGATOR_PRESETS[0].id;
      try {
        // 当前人格线里，比已加载最早日期更早的会话，从近到远找到第一场有内容的（原文一直留着，没有保存期了；
        // 老版本删过原文的那些天是空的，一路跳过去，不用一天一天地拉）
        const older = (await db.navigatorSessions.toArray())
          .filter((x) => (x.presetId ?? cat) === preset.id && x.dateKey < oldestLoadedDate)
          .sort((a, b) => b.dateKey.localeCompare(a.dateKey));
        for (const sess of older) {
          const rows = await db.navigatorMessages.where('sessionId').equals(sess.id).sortBy('createdAt');
          if (!rows.length) continue;
          // 拉的过程中换了人格 / 过了零点：这批不属于现在的消息流了
          if (get().activePreset().id !== preset.id || get().oldestLoadedDate !== oldestLoadedDate) return false;
          set((st) => ({ oldestLoadedDate: sess.dateKey, messages: [...rows.map(fromRow), ...st.messages] }));
          return true;
        }
        set({ hasOlder: false });
        return false;
      } catch {
        return false;
      }
    },

    activePreset: () => resolveNavigatorPreset(
      useAppStore.getState().settings.navigatorPresetId,
      get().presets,
    ),

    loadPresets: () => {
      if (presetsLoading) return presetsLoading;
      const run = (async () => {
        try {
          const presets = await db.navigatorPresets.orderBy('createdAt').toArray();
          set({ presets });
          presetsLoaded = true;
          // 表读到了：设置里指着的自定义人格既不在表里、本机也没有任何一份顶着 → 真缺失，明说后回落黑猫（第 23 批）。
          // 第 31 批：**不再改写设置**——设置整行上云，改成黑猫会把有这个人格的那台设备也换掉；只在内存里记缺失，
          // 解析时自然回落黑猫，提示每个人格只说一次。人格回来了（开了人格上云再拉取）就自动恢复。
          const wanted = useAppStore.getState().settings.navigatorPresetId;
          const missing = !!wanted && !BUILTIN_NAVIGATOR_PRESETS.some((b) => b.id === wanted) && !presets.some((p) => p.id === wanted) && !knownCustomPreset(wanted);
          if (wanted) markPresetMissing(wanted, missing);
          if (missing && wanted && !missingNoticeShown(wanted)) {
            const cat = BUILTIN_NAVIGATOR_PRESETS[0];
            // @copy
            set({ presetNotice: `（这台设备上没有原来那个人格的资料，先由${presetNameOf(cat.id, cat.name)}接手。自定义人格默认只存在创建它的设备上；要带过来，在那台设备的 设置 → 云同步 里打开「人格上云」后再拉取一次。）` });
            rememberMissingNotice(wanted);
          } else if (!missing && wanted && missingNoticeShown(wanted)) {
            rememberMissingNotice(null);
          }
        } catch (e) {
          // 读失败不清空已有的列表（安卓从后台恢复时 IndexedDB 偶发报错）；resolveNavigatorPreset
          // 另有一份最近解析成功的自定义人格顶着，不会因此变成黑猫
          console.warn('[navigator] presets 加载失败', e);
        }
      })();
      presetsLoading = run;
      // 句柄的清理放在 finally 回调里（微任务）而不是 IIFE 的 finally：orderBy 同步抛错时 IIFE 的 finally
      // 会在上面那句赋值**之前**跑完，句柄就永远卡着，之后再也不读表
      void run.finally(() => { if (presetsLoading === run) presetsLoading = null; });
      return run;
    },

    ensurePresets: async () => {
      if (!presetsLoaded) await get().loadPresets();
    },

    savePreset: async (p) => {
      await db.navigatorPresets.put(presetToStore(p));
      await get().loadPresets();
    },

    deletePreset: async (id) => {
      await db.navigatorPresets.delete(id);
      // 删的是当前激活人格 → 回落黑猫
      if (useAppStore.getState().settings.navigatorPresetId === id) {
        await get().switchPreset(BUILTIN_NAVIGATOR_PRESETS[0].id);
      }
      await get().loadPresets();
    },

    switchPreset: async (id) => {
      const app = useAppStore.getState();
      if (app.settings.navigatorPresetId === id) return;
      generation++;
      clearSettle();
      clearPrefetch();
      turnAbort?.abort();
      await app.updateSettings({ navigatorPresetId: id });
      // 换会话：清内存流 → 挂载该人格今日会话（当日切回旧人格 = 恢复旧流）
      swallowed = [];
      pendingWrites = [];
      threadPrior = [];
      lastTurn = null;
      clearStall();
      set({ sessionId: null, messages: [], phase: 'idle', contextFrom: 0, turnIssue: null, turnNote: null });
      await hydrateSession();
      // 换进来的人格今天的小状态也要有（窗口开着切人格不会再走 greet）
      void ensureOwnDay(get().activePreset(), useAppStore.getState().settings);
      // 它的日记 / 印象也在这时补（第 36 批 c；后台）
      { const p = get().activePreset(); void writeDiaries(p.id, useAppStore.getState().settings).then(() => maybeEvolve(p, useAppStore.getState().settings)).catch(() => {}); }
      if (currentSessionMessages().length === 0) {
        const preset = get().activePreset();
        // 这个人格今天还没问候过：窗口开着就走一次完整问候（自己的口吻、回访、小状态）；关着就先空着，打开时 greet 会问候。
        // 今天已经问候过（比如清过今天的对话）才推那句接管语（第 37 批）
        if (!greetedToday(useAppStore.getState().settings, preset.id, toLocalDateKey())) { if (get().isOpen) get().greet(); }
        // @copy
        else get().pushCat(preset.handoffLine ?? `（${preset.name} 上线了）`);
      }
    },

    rolloverIfNewDay: () => {
      const today = toLocalDateKey();
      if (get().dateKey === today) return false;
      generation++;
      clearSettle();
      clearPrefetch();
      turnAbort?.abort();
      swallowed = [];
      pendingWrites = [];
      threadPrior = [];
      lastTurn = null;
      clearStall();
      // 旧会话留库（归档摘要 / 日记第二天补写；原话接着在对话线里带着）
      set({ dateKey: today, sessionId: null, messages: [], phase: 'idle', contextFrom: 0, turnIssue: null, turnNote: null });
      void hydrateSession();
      return true;
    },

    setInputActive: (active) => { inputActive = active; },

    userSend: (text, images) => {
      const phase = get().phase;
      cancelAfterthought(); // 他开口了：心里那句不用补了
      const imgs = (Array.isArray(images) ? images : images ? [images] : []).filter(Boolean).slice(0, MAX_CHAT_IMAGES);
      if (imgs.length <= 1) get().pushUser(text, imgs[0]);
      else imgs.forEach((u, i) => get().pushUser(i === imgs.length - 1 ? text : '', u));
      // 第 31 批：说话时顺手把天气取上（缓存新鲜就不发）——助手开出来的记录卡点确认时，记录要附一份天气
      prefetchWeather(weatherConfigOf(useAppStore.getState().settings));
      if (phase === 'thinking') {
        generation++;
        turnAbort?.abort();
        turnAbort = null;
      } else if (phase === 'replying') {
        generation++;
      }
      // 他接着说了：上一轮的「重试 / 重说 / 重新连接」收起来。没回上的那几句还在尾巴上，会和这句一起收口
      clearStall();
      set({ phase: 'collecting', turnIssue: null });
      scheduleSettle(text);
      schedulePrefetch(); // 收口窗口里先把分诊跑起来（第 24 批 · D2）
    },

    greet: () => {
      // 从预算提醒的通知点进来的：问候完把那件事说了（第 38 批 t）；不是从通知来的，也看一眼这会儿该不该说
      let budgetWhy: AlertKind | null = null;
      const takeOpener = (): PushOpener<TalkKind> | null => {
        const op = takePushOpener();
        if (op?.kind === 'budget') { budgetWhy = op.ref as AlertKind; return null; }
        return op as PushOpener<TalkKind> | null;
      };
      void (async () => {
        await get().ensurePresets();
        get().rolloverIfNewDay();
        // 主泵（昨日会话末 compact）与遗忘清扫：开窗惰性触发
        const finalizing = finalizeStaleSessions(get().activePreset().id);
        void lazySweepMemos();
        // 画像参考我的记录（第 33 批）：每 5 天一次，排在归档后面（不和它抢 AI），不挡问候
        { const pid = get().activePreset().id; void finalizing.then(() => maybeRefreshProfileFromRecords(pid)).catch(() => {}); }
        // 日记（第 36 批 c）：归档完了再补写昨天（和更早几天）的日记；攒够了就整理一次印象 / 成长记录。都在后台，不挡问候
        {
          const preset = get().activePreset();
          void finalizing
            .then(() => writeDiaries(preset.id, useAppStore.getState().settings))
            .then((n) => (n > 0 ? adoptDiarySeed(preset.id) : undefined)) // 昨天日记里「明天想说」的那句补进今天的心思
            .then(() => maybeEvolve(preset, useAppStore.getState().settings))
            .catch(() => {});
        }
        await hydrateSession();
        // 上次没等到回复就关了（进程被杀 / 刷新 / 断线后没重试，第 38 批 b）：今天的尾巴上还挂着没回的话 → 出一行「重试」。
        // 以前这种时候什么提示都没有，他得再发一句才有动静
        if (get().phase === 'idle' && !get().turnIssue) {
          const owed = pendingUserMessages();
          if (owed.length) {
            lastTurn = { batchIds: owed.map((m) => m.id), replyIds: [], swallowed: [], settled: false };
            set({ turnIssue: { kind: 'failed', why: 'lost' } });
          }
        }
        // 人格真缺失的那句说明（第 23 批）：挂好会话后说一次
        const notice = get().presetNotice;
        if (notice) { set({ presetNotice: null }); get().pushCat(notice); }
        // 今天的小状态（第 35 批修）：以前排在下面「今天已有消息就返回」之后——切人格会先推一句接管语、会话立刻非空，
        // 自定义人格几乎永远生成不到，页头一直是兜底的「万能记录 · 有事直说」；内置人格当天第二次开窗也一样。
        // 有缓存立刻返回、同一天同人格只跑一份，这里多调一次没有额外开销
        void ensureOwnDay(get().activePreset(), useAppStore.getState().settings);
        // 「助手找你」（第二批 C）：从推送点进来时重排可能还没跑，先判一次送达，取开场
        await settleDeliveredPushes();
        {
          // 今天已经聊着了、或者刚聊完不久又打开（哪怕过了零点，第 38 批）：不另起问候，推送开场接在后面（模板句）。
          // 以前只看「消息流空不空」：零点一过就清流、从头问候一遍，聊到一半的话被打断；反过来，上拉看过旧消息又会让当天的问候再也不出来。
          // 现在看两件事：这位人格今天问候过没有、上一句话是多久以前。过了零点接着聊的那天，等隔了几个小时再打开时补上当天的问候
          const todays = currentSessionMessages();
          const lastMsg = get().messages[get().messages.length - 1];
          const lastAt = Math.max(lastMsg?.createdAt ?? 0, threadPrior[threadPrior.length - 1]?.createdAt ?? 0);
          const recentlyActive = Date.now() - lastAt < CONTINUE_GAP_MS;
          const greeted = greetedToday(useAppStore.getState().settings, get().activePreset().id, toLocalDateKey());
          const makeup = greetOwed && !greeted && !inTrial() && !todays.some((m) => m.role === 'user');
          if (!makeup && (recentlyActive || (todays.length > 0 && greeted))) {
            const op = takeOpener();
            if (op) await deliverOpenerInline(op);
            return;
          }
        }
        const opener = takeOpener();
        const snap = buildSnapshot();
        const app = useAppStore.getState();
        const preset = get().activePreset();
        // 打开之前他自己记下的（12-31 作者：首次打开的问候要能对今天的记录说一句）；新版本每一版只提一次
        const fresh = freshItems(preset.id);
        if (fresh.length) snap.logged = { title: fresh[fresh.length - 1].title, count: fresh.length };
        snap.newVersion = updateToTell() ?? undefined;
        /** 这一句送到了：刚记的算看过、新版本算提过 */
        const noteTold = () => { markFresh(preset.id, fresh); if (snap.newVersion) markUpdateTold(snap.newVersion); };
        // 正在试炼的：招呼一声就好，约定、总结、塔罗那些留到收工以后
        greetOwed = !opener && inTrial();
        if (greetOwed) { get().pushCat(buildShortGreeting({ ...snap, logged: undefined, newVersion: undefined }, preset.id)); return; }
        // 从推送进来的那一次一定走完整问候（第一句就是推送要说的那件事），哪怕今天已经问候过
        const firstToday = !greetedToday(app.settings, preset.id, snap.dateKey) || !!opener;
        // 第二批：今天的小状态（有 Key 一次 AI，没 Key 模板）先跑着；相处时长（纪念日在这里提）
        const ownDayP = ensureOwnDay(preset, app.settings);
        const together = await togetherFacts(preset.id);
        // 久别归来只说想念：小状态、纪念日、约定都先不提（纪念日留到宽限期内的下一次）
        const away = !!snap.daysAway && snap.daysAway >= 7;
        // 回访约定：该问的一条 / 当天的加油（问候是第一个机会）；推送开场的那件事优先
        const pctx = await promiseContext(Date.now(), preset.id);
        const openerPromise = opener?.kind === 'promise' ? await openPromiseById(opener.ref) : null;
        const ask = openerPromise ?? (away ? null : pctx.ask);
        const cheer = away || openerPromise ? null : pctx.cheer;
        const openerMilestone = opener?.kind === 'milestone' ? MILESTONES.find((m) => String(m.days) === opener.ref) ?? null : null;
        // 问候里顺口问的那条话头（第 38 批；只在 AI 问候里给，问出口才清）
        let greetFollow: NavigatorMemo | null = null;
        // 「今日已问候」的标记改在**问候真正送达后**再写（下方各分支）：
        // 此前进门就写，AI 问候若被打断/崩溃（gen 作废 return），完整版问候当天就永远消失了。
        const markGreeted = (text?: string) => {
          void useAppStore.getState().updateSettings(greetedPatch(useAppStore.getState().settings, preset.id, snap.dateKey));
          // 新总结只在问候里提一次（v2.7.0.6）；问候里提到的塔罗 / 待办也记账
          if (snap.unreadSummaryId) markReportGreeted(snap.unreadSummaryId);
          // 久别归来那天的问候只说想念，没提年度总结：这次机会留到下一回
          if (snap.annualOpenYear && !away) markAnnualGreeted(snap.annualOpenYear);
          if (text) {
            noteTopicsMentioned(text);
            noteOwnDayMentioned(text, preset.id);
          }
          if (together.milestone && !away) markMilestoneMentioned(preset.id, together.milestone.days);
          if (openerMilestone) markMilestoneMentioned(preset.id, openerMilestone.days);
          if (ask) void noteAskResult(ask, text ?? '').then((r) => { if (r !== 'deferred') void useAppStore.getState().syncNotifications(); });
          if (cheer) void markCheered(cheer.id);
          if (greetFollow && text) void noteFollowUpOffered(greetFollow, text);
        };
        // 推送开场的模板句（没 Key 时放在最前面）
        const openerLine = !opener ? ''
          : opener.kind === 'promise'
            ? (openerPromise ? openerTemplate('promise', preset.id, { rel: relativeDayCN(openerPromise.dueDate, snap.dateKey), topic: openerPromise.promiseTopic }) : '')
            : opener.kind === 'milestone'
              ? (openerMilestone ? openerTemplate('milestone', preset.id, { label: openerMilestone.label }) : '')
              : openerTemplate('missyou', preset.id, {});

        // 沉下来的第二天（第 25 批）：轻轻问一句——只在今天第一次问候时取走
        const careLine = firstToday ? takeCareLine(preset.id, snap.dateKey) : null;
        if (!firstToday || !getAIConfig(app.settings)) {
          let text = firstToday ? buildDailyGreeting(snap, preset.id) : buildShortGreeting(snap, preset.id);
          // 推送开场：那件事放第一句（约定已经在这句里问了，下面不再重复）
          if (openerLine) text = [openerLine, text].join('\n');
          if (careLine) text = [careTemplateLine(), text].join('\n');
          if (firstToday && !away) {
            // 没 Key 的跨天首开：纪念日、今天的小状态（模板）也补一句
            const day = await Promise.race([ownDayP, sleep(400).then(() => null)]);
            const ms = together.milestone;
            // @copy
            const lines = [
              ms ? `对了，${ms.dateKey === snap.dateKey ? '今天' : relativeDayCN(ms.dateKey, snap.dateKey)}是我们认识满${ms.label}的日子。` : '',
              ask && !openerPromise ? `${relativeDayCN(ask.dueDate, snap.dateKey)}的${ask.promiseTopic}怎么样了？` : '',
              cheer ? `今天${cheer.promiseTopic}吧？加油。` : '',
              day?.text ?? '',
            ].filter(Boolean);
            if (lines.length) text = [text, ...lines].join('\n');
          }
          get().pushCat(text);
          if (firstToday) markGreeted(text);
          noteTold();
          return;
        }
        // 有 Key 的跨天首开：打字指示等 AI，超时/失败静默落模板（等待本身就是拟人）
        const gen = ++generation;
        set({ phase: 'thinking', turnNote: null });
        // 好一点的模型、上下文长了以后，第一个字常常要等很久：过一会儿说一声在想，也让他知道可以先开口
        const noteTimer = setTimeout(() => { if (gen === generation && get().phase === 'thinking') set({ turnNote: copyText('还在想第一句，你可以先说') }); }, GREET_NOTE_MS);
        try {
          // 塔罗、人设锚和摘要一起等（以前排着队等，光备素材就可能先花掉 8 秒）
          const tarotP = Promise.race([tarotBlock(preset, app.settings, snap.dateKey), sleep(3000).then(() => '')]);
          const greetAnchorP = Promise.race([ensurePersonaAnchor(preset, app.settings), sleep(2500).then(() => anchorOf(preset))]);
          // 跨日叙事素材：上次聊天的摘要（等主泵最多 2.5s，拿不到就不带）+ 今天的小状态（同样最多等 2.5s）+ 记忆 + 语气
          const [last] = await Promise.all([
            Promise.race([finalizing, sleep(2500).then(() => null)]),
            Promise.race([ownDayP, sleep(2500).then(() => null)]),
          ]);
          // 记忆（第 38 批）：问候带小一点的常驻清单；话头只在没有别的要说的事（约定 / 加油 / 久别 / 推送 / 昨天沉下来）时给一条
          const memory = await loadTurnMemory('', preset.id, [], ROSTER_GREET, preset.name);
          const who = await loadWho(preset);
          greetFollow = !ask && !cheer && !careLine && !away && !opener ? memory.followUp : null;
          const profile = await getProfile(preset.id);
          const briefing = briefingBlock(preset, app.settings, snap.dateKey);
          // 塔罗块（第 35 批 f）：高档才有；最多等 3s
          const tarot = await tarotP;
          // 人设锚（第 35 批 · 串戏排查）：问候以前只带人格设定不带锚，和聊天回合不是一个口径
          const greetAnchor = await greetAnchorP;
          const extra = [
            // 推送开场：第一句就说那件事（压过别的素材）
            opener ? openerInstruction(opener.kind, preset.name, { topic: openerPromise?.promiseTopic, label: openerMilestone?.label }) : '',
            // 沉下来的第二天：轻轻问一句（压过别的闲话）
            careLine ?? '',
            profileLine(profile),
            // 他自己刚记下的：久别归来只说想念、昨天沉下来另有专门的那一句，这两种情况先不提
            away || careLine ? '' : freshGreetBlock(fresh),
            // 用户简报（第 25 批）：记录里的 ta；这个人格第一次见面时另加一句「别炫耀」
            briefing,
            freshIntroLine(preset, app.settings, snap.dateKey),
            tarot,
            briefing && together.chatDays === 0 ? FIRST_MEET_LINE : '',
            // 标真实的日子（以前一律写「昨日」，上次聊天可能是五天前）
            last ? `【上次聊天（${relativeDayCN(last.dateKey, snap.dateKey)}，${dayLabelCN(last.dateKey, snap.dateKey)}）的摘要】${last.summary}` : '',
            buildTogetherLine(away ? { ...together, milestone: undefined } : together, snap.dateKey),
            away ? '' : buildUpcomingLine(pctx, snap.dateKey),
            ask ? buildAskLine(ask, snap.dateKey) : '',
            cheer ? buildCheerLine(cheer) : '',
            memory.rosterBlock,
            greetFollow ? followUpLine(greetFollow, preset.name) : '',
            buildWarmthLine(),
            away ? '' : buildOwnDayLine(preset.id),
            // 今天的心思（第 36 批 c）：久别归来 / 昨天沉下来另有专门的那一句，这两种情况不再叠一层
            away || careLine ? '' : buildInnerLine(preset.id),
            // 新写好的成长总结：问候顺带提一句（每份只提这一次；指向记录页，聊天框下面也有「看总结」）
            snap.unreadSummaryLabel
              ? `【新写好的成长总结】「${snap.unreadSummaryLabel}」的总结已经写好、对方还没看：问候里顺带提一句，它在记录页的「成长总结」里，聊天框下面的「看总结」也能直接打开。一句就好，别展开内容。`
              : '',
            // 年度总结的入口开了（12/24～1/7，只提这一次）：年度总结不自动写，得他自己去点
            snap.annualOpenYear && !away
              ? `【年终总结可以看了】${snap.annualOpenYear} 年的年终总结已经开放（开到 1 月底）：首页有一张卡，点开就能把这一年从头翻一遍，最后是一封信。问候里顺带提一句就好，用你自己的口吻；别替他总结这一年，也别报数字。`
              : '',
            snap.newVersion && !away
              ? `【出了新版本】他装的是 v${CURRENT_VERSION}，v${snap.newVersion} 已经发布了。问候最后顺带说一句就好：在「菜单」的「关于」里能看到。只提这一次，别催。`
              : '',
            // 主动话题配额：问候也算一次主动提起（塔罗一天一次；待办、报告各只提一次）
            buildTopicPermission(null, null),
            // 久别归来（PRD_V2.6 §12）：这一条要压过上面所有素材。
            // 明确禁掉三件事——问去哪了、催补记、报今天的账：
            // 补记那件事回归面板已经问过一次了，猫再问一遍就成了追债。
            away
              ? `【久别归来】对方已经 ${snap.daysAway} 天没打开过这个 App 了，现在刚回来。\n`
                + '这一轮**只说想念**：让他知道你惦记着、位置一直留着。\n'
                + '禁止追问他去哪了/为什么不来，禁止催他补记录，禁止先报今天的任务与塔罗。'
              : '',
            whoTail(who),
            anchorLine(greetAnchor), // 锚一定在最后一行（与聊天回合同口径）
          ].filter(Boolean);
          // 总闸计时只覆盖 AI 调用本身（此前从素材准备就开始计时，预算被前置步骤吃掉）
          if (gen !== generation) return; // 备素材的时候他已经开口了
          const ac = new AbortController();
          turnAbort = ac; // 他先开口（userSend）就把这一句掐掉，不白等也不白花
          const timer = setTimeout(() => ac.abort(), GREET_TOTAL_MS);
          const text = await generateAIGreeting(snap, ac.signal, personaWithExamples(preset), extra);
          clearTimeout(timer);
          if (gen !== generation) return;
          if (turnAbort === ac) turnAbort = null;
          if (!text && import.meta.env.DEV) console.warn('[navigator] AI 问候失败/超时，落模板');
          if (!text) greetFollow = null; // 落了模板：话头没递出去，不算一次机会
          const greeting = text ?? buildDailyGreeting(snap, preset.id);
          splitSegments(greeting).forEach((seg) => get().pushCat(seg));
          markGreeted(greeting);
          noteTold();
          set({ phase: 'idle', turnNote: null });
        } catch (e) {
          if (gen !== generation) return;
          if (import.meta.env.DEV) console.warn('[navigator] 问候流程异常，落模板', e);
          greetFollow = null;
          const fallback = buildDailyGreeting(snap, preset.id);
          get().pushCat(fallback);
          markGreeted(fallback);
          noteTold();
          set({ phase: 'idle', turnNote: null });
        } finally {
          clearTimeout(noteTimer);
        }
      })().then(() => tellBudget(budgetWhy));
    },

    pushCat: (text, sep) => {
      const m = msg({ role: 'cat', text, ...(sep !== undefined ? { sep } : {}), sessionId: get().sessionId ?? undefined });
      set((s) => ({ messages: [...s.messages, m] }));
      persistMessage(m);
      return m.id;
    },
    pushUser: (text, imageDataUrl) => {
      const m = msg({ role: 'user', text, imageDataUrl, sessionId: get().sessionId ?? undefined });
      set((s) => ({ messages: [...s.messages, m] }));
      persistMessage(m);
    },
    pushCard: (draft) => {
      const m = msg({ role: 'card', draft, cardStatus: 'pending', sessionId: get().sessionId ?? undefined });
      set((s) => ({ messages: [...s.messages, m] }));
      persistMessage(m);
      return m.id;
    },
    updateCard: (id, patch) => {
      set((s) => ({
        messages: s.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)),
      }));
      const updated = get().messages.find((m) => m.id === id);
      if (updated) persistMessage(updated);
      // 在这里记完一笔 / 改完一笔：看一眼预算到没到该说一声的时候（等卡片先收好）
      if (patch.cardStatus === 'done' && updated?.draft && isLedgerCard(updated.draft) && updated.draft.kind !== 'budgetAlert') {
        setTimeout(() => void tellBudget(), 1200);
      }
    },
  };
});

// 回到前台的监听（第 38 批 b）：离开超过几秒才算（切个通知栏不算）
if (typeof document !== 'undefined') {
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    const away = hiddenAt ? Date.now() - hiddenAt : 0;
    hiddenAt = 0;
    if (away >= RESUME_AWAY_MS) onResumeFromBackground?.();
  });
}
