/**
 * navigatorRegistry — F6 黑猫（Navigator）的 Action Registry（Batch1 地基）。
 *
 * 在 store action 之上建一层「动作注册表」：每个动作 = 参数草稿（draft）+ 预览文案 +
 * 执行器（回执文案）。菜单层迷你表单与（Batch2 的）AI 意图解析共用同一套 draft 结构，
 * 保证「表单直填」与「AI 产卡」走完全相同的确认→执行→回执链路。
 *
 * 权限边界（PRD F6.3）：本表只注册记录类动作；resetAllData / 账号 / 导入导出等禁区
 * **不在此文件出现**——Batch2 的 AI 只能看到这里注册的动作。
 * 增强反馈免费继承：执行直接调用现有 store action，升级/成就/技能弹窗照常触发。
 */
import { v4 as uuidv4 } from 'uuid';
import { db } from '@/db';
import { useAppStore, toLocalDateKey } from '@/store';
import { forAI } from '@/utils/healthBorn';
import { memoOwner } from '@/utils/navigatorMemoryScope';
import { effectivePresetId } from '@/constants/navigatorPresets';
import { TAROT_BY_ID, cardNameOf } from '@/constants/tarot';
import { reportForGreeting, annualEntrySeen, annualGreeted } from '@/utils/reportNotice';
import { annualPromptYear, annualSummaryOf, annualWorthTelling } from '@/utils/summaryAI';
import { topicAllowance } from '@/utils/navigatorTopics';
import {
  ledgerDigestLines, ledgerDraftProblem, ledgerEntryInput, ledgerPreviewLines, ledgerReceipt, type LedgerDraft, type LedgerEntryInput,
} from '@/utils/navigatorLedger';
import {
  editLedgerDigest, entryTitle, ledgerChange, ledgerEditDiff, ledgerEditProblem, ledgerEditReceipt, ledgerEditRows, ledgerEditStorePatch,
  type EditLedgerDraft,
} from '@/utils/navigatorLedgerEdit';
import {
  batchDigest, batchInputs, batchReady, batchRows, batchTotalText, bulkReceipt, receiptCheck, receiptDigest, receiptInputs, receiptReady,
  type LedgerBatchDraft, type ReceiptDraft,
} from '@/utils/navigatorReceipt';
import { alertDigest, type BudgetAlertDraft } from '@/utils/ledgerAlerts';
import { DEFAULT_INCOME_SOURCES } from '@/utils/ledgerFormat';
import { deadlineLabelCN } from '@/utils/navigatorClock';
import { attrsOf, fineOnStop, isGuarding, splitAttrs } from '@/utils/trial';
import { roundsOf, trialBusyReceipt, trialPreviewLines, trialReceipt, type StartTrialDraft } from '@/utils/navigatorTrial';
import { clearTrialResult, fineIfStarted, fineNow, finishTrial, hydrateTrial, startTrial, useTrialStore } from '@/utils/trialRun';
import { dressPreviewLines, dressReceipt, type DressDraft } from '@/utils/navigatorDress';
import { isDeadlineTime } from '@/utils/deadline';
import { addActivityImages } from '@/utils/activityImages';
import { takeCardImages } from '@/utils/navigatorCardImages';
import type { AttributeId, LedgerEntry, Todo } from '@/types';

export const ATTR_IDS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];

/** 属性中文兜底（用户未自定义命名时） */
const ATTR_FALLBACK: Record<AttributeId, string> = {
  knowledge: '知识', guts: '胆量', dexterity: '灵巧', kindness: '温柔', charm: '魅力',
};

/** 取当前属性显示名（自定义命名优先） */
export const navAttrName = (id: AttributeId): string =>
  useAppStore.getState().settings.attributeNames?.[id] ?? ATTR_FALLBACK[id];

// ── 动作草稿（菜单层表单与 Batch2 AI 卡片共用） ──────────────────

export interface ActivityDraft {
  kind: 'activity';
  text: string;
  points: Record<AttributeId, number>;
  important: boolean;
  /** 挂到哪个愿望（PRD_V2.6 §1.3）；黑猫记录卡与「记录一件事」表单同口径 */
  wishId?: string;
}
export interface TodoDraft {
  kind: 'todo';
  title: string;
  attribute: AttributeId;
  points: number;
  /** 副奖励维度（可选）：与主属性不同的第二属性，落库进 Todo.extraBoosts */
  extraAttribute: AttributeId | null;
  extraPoints: number;
  repeatDaily: boolean;
  /** 截止日 YYYY-MM-DD（第 28 批，可选）；「提醒我明早七点背单词」= 明天 + 07:00。与每日重复互斥 */
  deadline?: string;
  /** 截止时刻 HH:MM（只在有 deadline 时有意义） */
  deadlineTime?: string;
}
export type { LedgerDraft } from '@/utils/navigatorLedger';
export interface CompleteTodoDraft {
  kind: 'completeTodo';
  todoId: string;
  todoTitle: string;
}
/**
 * 改一条已有待办（第 13 轮用户需求「AI 不能通过对话直接改待办」）：只带要改的字段，确认后 updateTodo。
 * archive = 不做了 → 移到归档（不算完成、不发点数，可在归档里恢复），不是删除。
 */
export interface EditTodoDraft {
  kind: 'editTodo';
  todoId: string;
  /** 原任务名（卡片标题用；改名后也靠它认出是哪条） */
  todoTitle: string;
  title?: string;
  attribute?: AttributeId;
  points?: number;
  repeatDaily?: boolean;
  /** 截止日 YYYY-MM-DD；'' = 取消截止 */
  deadline?: string;
  /** 截止时刻 HH:MM（第 28 批）；'' = 取消时刻（日子留着） */
  deadlineTime?: string;
  archive?: boolean;
}
/**
 * 一件大事 + 拆好的子步，确认即立 BIG DEAL。开这种卡的「要我拆成小步吗」12-31 去掉了（作者：没用，还一直弹），
 * 拆步在任务表单的 BIG DEAL 里；这里留着是因为聊天记录里可能还有没确认的旧卡。
 */
export interface BigDealDraft {
  kind: 'bigdeal';
  title: string;
  attribute: AttributeId;
  points: number;
  /** 现状一句话（倾诉原文截段，AI 拆解已参考） */
  currentState: string;
  /** 截止日 YYYY-MM-DD；'' = 无 */
  deadline: string;
  steps: string[];
}
/** 记住一件事（第 26 批 · B4）：用户说「记住，我对花生过敏」→ 一条置顶记忆（永不遗忘） */
export interface RememberDraft {
  kind: 'remember';
  text: string;
}
/** 忘掉一件事（第 26 批 · B4）：用户说「别记那个了」→ 那条记忆作废、不再进召回 */
export interface ForgetDraft {
  kind: 'forget';
  memoId: string;
  memoText: string;
}
/** 开一场逆境试炼（第 38 批 n）：用户说「帮我开个番茄钟」→ 一张确认卡，确认后钟开始走 */
export type { StartTrialDraft } from '@/utils/navigatorTrial';
export type { DressDraft } from '@/utils/navigatorDress';
/** 改一笔记过的账 / 一张小票 / 账单截图里的几笔 / 预算提醒（第 38 批 t） */
export type { EditLedgerDraft } from '@/utils/navigatorLedgerEdit';
export type { LedgerBatchDraft, ReceiptDraft } from '@/utils/navigatorReceipt';
export type { BudgetAlertDraft } from '@/utils/ledgerAlerts';
export type NavigatorDraft =
  | ActivityDraft | TodoDraft | LedgerDraft | CompleteTodoDraft | EditTodoDraft | BigDealDraft | RememberDraft | ForgetDraft | StartTrialDraft
  | EditLedgerDraft | ReceiptDraft | LedgerBatchDraft | BudgetAlertDraft | DressDraft;
/** 记账那几样卡：用记账页同一套零件画（components/navigator/LedgerCards），办完收成一行 */
export type LedgerCardDraft = LedgerDraft | EditLedgerDraft | ReceiptDraft | LedgerBatchDraft | BudgetAlertDraft;
export const isLedgerCard = (d: NavigatorDraft): d is LedgerCardDraft =>
  d.kind === 'ledger' || d.kind === 'editLedger' || d.kind === 'receipt' || d.kind === 'ledgerBatch' || d.kind === 'budgetAlert';

/** 改待办卡里真正要改的字段（除去 kind / todoId / todoTitle） */
export const editTodoChanges = (d: EditTodoDraft) =>
  (['title', 'attribute', 'points', 'repeatDaily', 'deadline', 'deadlineTime', 'archive'] as const).filter((k) => d[k] !== undefined);
export type NavigatorActionKind = NavigatorDraft['kind'];

/** 走迷你表单（NavigatorActionForm）的几种；记账那几样用记账页自己的表（第 38 批 t） */
export type FormDraft = Exclude<NavigatorDraft, LedgerCardDraft>;

export const emptyDraft = (kind: FormDraft['kind']): FormDraft => {
  switch (kind) {
    case 'activity':
      return { kind, text: '', points: { knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0 }, important: false };
    case 'todo':
      return { kind, title: '', attribute: 'guts', points: 2, extraAttribute: null, extraPoints: 1, repeatDaily: false };
    case 'completeTodo':
      return { kind, todoId: '', todoTitle: '' };
    case 'editTodo':
      return { kind, todoId: '', todoTitle: '' };
    case 'bigdeal':
      return { kind, title: '', attribute: 'guts', points: 2, currentState: '', deadline: '', steps: [] };
    case 'remember':
      return { kind, text: '' };
    case 'forget':
      return { kind, memoId: '', memoText: '' };
    case 'dress':
      return { kind, text: '' };
    case 'trial': {
      // 缺省和试炼页一样：上次怎么开的
      const prefs = useTrialStore.getState().prefs;
      return { kind, label: '', ...splitAttrs(attrsOf(prefs)), mode: prefs.mode, minutes: prefs.minutes, ...(prefs.rounds > 1 ? { rounds: prefs.rounds } : {}) };
    }
  }
};

// @copy
export const ACTION_META: Record<NavigatorActionKind, { label: string; icon: string; /** 卡片办完后盖的章；缺省「已记录」 */ done?: string; /** 确认中的按钮字；缺省「记录中…」 */ busy?: string }> = {
  activity: { label: '记录活动', icon: '✍️' },
  todo: { label: '添加待办', icon: '📌' },
  ledger: { label: '记账', icon: '💰' },
  completeTodo: { label: '完成任务', icon: '✅' },
  editTodo: { label: '修改待办', icon: '✏️' },
  bigdeal: { label: '拆一件大事', icon: '◆' },
  remember: { label: '记住一件事', icon: '🔖' },
  forget: { label: '忘掉一件事', icon: '🫥' },
  trial: { label: '开始试炼', icon: '⏳', done: '已开始', busy: '开始中…' },
  dress: { label: '换装', icon: '🎨', done: '在做了', busy: '准备中…' },
  editLedger: { label: '改记账', icon: '✏️', done: '已改', busy: '正在改…' },
  receipt: { label: '小票', icon: '🧾' },
  ledgerBatch: { label: '记几笔账', icon: '🧾' },
  budgetAlert: { label: '预算提醒', icon: '📊', done: '知道了' },
};

const ledgerSources = (): readonly string[] => useAppStore.getState().settings.ledgerIncomeSources ?? DEFAULT_INCOME_SOURCES;
const entryById = (id: string): LedgerEntry | undefined => (useAppStore.getState().ledgerEntries ?? []).find((e) => e.id === id);

/** 确认卡的参数预览行 @copy */
export function buildPreviewLines(draft: NavigatorDraft): string[] {
  switch (draft.kind) {
    case 'activity': {
      const gains = ATTR_IDS.filter((id) => draft.points[id] > 0)
        .map((id) => `${navAttrName(id)} +${draft.points[id]}`)
        .join(' · ');
      return [
        `「${draft.text}」`,
        gains ? `加点：${gains}` : '加点：暂无（可编辑补上）',
        ...(draft.important ? ['标记为重要事件'] : []),
      ];
    }
    case 'todo':
      return [
        `「${draft.title}」`,
        `${navAttrName(draft.attribute)} +${draft.points}${draft.extraAttribute ? ` · ${navAttrName(draft.extraAttribute)} +${draft.extraPoints}` : ''} · ${draft.repeatDaily && !draft.deadline ? '每日重复' : '单次完成'}`,
        // 截止（第 28 批 · G3）：把解析出来的日子 / 时刻写清楚，听错了一眼能看出来
        ...(draft.deadline ? [`截止 ${deadlineLabelCN(draft.deadline, toLocalDateKey(), draft.deadlineTime)}`] : []),
      ];
    case 'ledger':
      return ledgerPreviewLines(draft, useAppStore.getState().ledgerAccounts ?? [], toLocalDateKey());
    case 'completeTodo':
      return [`把「${draft.todoTitle}」标记为完成`, '完成加点与反馈按任务设置发放'];
    case 'editTodo': {
      if (draft.archive) return [`「${draft.todoTitle}」不做了`, '移到归档：不算完成、不发点数，想重启可以在归档里恢复'];
      const t = useAppStore.getState().todos.find((x) => x.id === draft.todoId);
      const lines = [`修改「${draft.todoTitle}」`];
      if (draft.title !== undefined) lines.push(`名字 → 「${draft.title}」`);
      if (draft.attribute !== undefined || draft.points !== undefined) {
        const before = t ? `${navAttrName(t.attribute)} +${t.points} → ` : '';
        lines.push(`奖励 ${before}${navAttrName(draft.attribute ?? t?.attribute ?? 'guts')} +${draft.points ?? t?.points ?? 2}`);
      }
      if (draft.repeatDaily !== undefined) lines.push(`频率 → ${draft.repeatDaily ? '每日' : '单次'}`);
      {
        // 截止日 / 时刻（第 28 批）：合成一行「截止 → 明天 07:00（10/3 周六）」；只改时刻时日子取原任务的
        const today = toLocalDateKey();
        const day = draft.deadline !== undefined ? draft.deadline : (t?.deadline ?? '');
        const time = draft.deadlineTime !== undefined ? draft.deadlineTime : (t?.deadlineTime ?? '');
        if (draft.deadline === '') lines.push('截止 → 取消');
        else if (draft.deadline !== undefined || draft.deadlineTime !== undefined) {
          if (day) lines.push(`截止 → ${deadlineLabelCN(day, today, time || undefined)}${draft.deadline === undefined && draft.deadlineTime === '' ? '（时刻取消）' : ''}`);
          else if (draft.deadlineTime) lines.push(`截止时刻 → ${draft.deadlineTime}（这条任务还没有截止日，先设日子）`);
        }
      }
      return lines;
    }
    case 'bigdeal': {
      const head = draft.steps.slice(0, 3).map((s, i) => `${i + 1}. ${s}`);
      return [
        `「${draft.title}」 · BIG DEAL`,
        ...head,
        ...(draft.steps.length > 3 ? [`…共 ${draft.steps.length} 步`] : []),
        `${navAttrName(draft.attribute)} 每步 +${draft.points}${draft.deadline ? ` · 截止 ${draft.deadline}` : ''} · 全成有收官奖励`,
      ];
    }
    case 'remember':
      return [`「${draft.text}」`, '会置顶记下，以后不会遗忘；记事本里随时能改、能删'];
    case 'forget':
      return [`「${draft.memoText}」`, '这条记忆会作废：不再想起、不再提；记事本里还能看到'];
    case 'trial':
      return trialPreviewLines(draft, navAttrName, draft.todoId ? useAppStore.getState().todos.find((t) => t.id === draft.todoId)?.title : undefined, fineIfStarted(draft));
    case 'dress':
      return dressPreviewLines(draft);
    // 下面几样在聊天里有自己的卡；这几行给「它替你做过的事」和聊天导出用（都只在本机，可以写账户名）
    case 'editLedger': {
      const accounts = useAppStore.getState().ledgerAccounts ?? [];
      const e = entryById(draft.entryId);
      if (!e) return editLedgerDigest(draft, undefined, accounts);
      const rows = ledgerEditRows(e, ledgerEditDiff(e, draft.patch), toLocalDateKey(), '¥');
      return [`改「${entryTitle(e, accounts)}」`, ...rows.map((r) => `${r.label}：${r.from} → ${r.to}`)];
    }
    case 'receipt':
      return [...receiptDigest(draft), ...(draft.receipt.channel ? [`账户：${draft.receipt.channel}`] : [])];
    case 'ledgerBatch':
      return batchDigest(draft);
    case 'budgetAlert':
      return alertDigest(draft);
  }
}

/**
 * 卡片实录里给模型看的那两行（第 38 批 k）。和 buildPreviewLines 的前两行一样，只有记账那几样例外：
 * 确认卡上会写账户名，那一行不发给模型（记账的账户、余额只留本机）。
 */
export function buildDigestLines(draft: NavigatorDraft): string[] {
  const accounts = useAppStore.getState().ledgerAccounts ?? [];
  if (draft.kind === 'ledger') return ledgerDigestLines(draft, accounts, toLocalDateKey());
  if (draft.kind === 'editLedger') return editLedgerDigest(draft, entryById(draft.entryId), accounts);
  if (draft.kind === 'receipt') return receiptDigest(draft);
  return buildPreviewLines(draft).slice(0, 2);
}

/** 草稿是否已可执行（确认按钮可用性） */
export function draftReady(draft: NavigatorDraft): boolean {
  switch (draft.kind) {
    case 'activity': return draft.text.trim().length > 0;
    case 'todo': return draft.title.trim().length > 0;
    case 'ledger': return ledgerDraftProblem(draft) === null;
    case 'completeTodo': return draft.todoId.length > 0;
    case 'editTodo':
      return draft.todoId.length > 0 && editTodoChanges(draft).length > 0 && (draft.title === undefined || draft.title.trim().length > 0);
    case 'bigdeal': return draft.title.trim().length > 0 && draft.steps.some(s => s.trim());
    case 'remember': return draft.text.trim().length > 0;
    case 'forget': return draft.memoId.length > 0;
    // 做什么可以不写（记录上写「专注」），所以这张卡总是能确认
    case 'trial': return true;
    case 'dress': return draft.text.trim().length > 1;
    case 'editLedger': {
      const e = entryById(draft.entryId);
      const diff = e ? ledgerEditDiff(e, draft.patch) : {};
      return !!e && Object.keys(diff).length > 0 && ledgerEditProblem(e, diff) === null;
    }
    case 'receipt': return receiptReady(draft);
    case 'ledgerBatch': return batchReady(batchRows(draft, useAppStore.getState().ledgerAccounts ?? [], ledgerSources(), toLocalDateKey()));
    // 提醒不用确认：那几个按钮各走各的
    case 'budgetAlert': return false;
  }
}

/**
 * 撤销要用的改前值（第 28 批 · G2）：随操作日志存成 JSON，`navigatorActions.undoCardAction` 按它写回去。
 * null = 这一步没法撤（比如「今天已经完成过了」什么都没做）。
 */
export type UndoSpec =
  | { kind: 'activity'; activityId: string }
  | { kind: 'todo'; todoId: string }
  | { kind: 'ledger'; entryId: string }
  | { kind: 'completeTodo'; todoId: string }
  /** before 里「原来没有」的字段存 null（JSON 会丢 undefined；写回时换回 undefined） */
  /** after（第 31 批）：改成了什么；撤销前对一下，别处（另一台设备同步过来 / 任务页）又改过的字段就不往回改 */
  | { kind: 'editTodo'; todoId: string; before: Record<string, unknown>; after?: Record<string, unknown> }
  | { kind: 'memoDelete'; memoId: string }
  | { kind: 'memoRestore'; memoId: string; before: { muted?: boolean; pinned?: boolean } }
  /** 助手替你开的那一场试炼：撤销 = 这一场作废（只在它还在走的时候） */
  | { kind: 'trial'; runId: string }
  /** 改一笔账：和 editTodo 一个做法（原来没有的字段存 null；后来别处又改过的不往回改） */
  | { kind: 'editLedger'; entryId: string; before: Record<string, unknown>; after: Record<string, unknown> }
  /** 一次记了好几笔：撤销 = 还在的都删掉 */
  | { kind: 'ledgerBatch'; entryIds: string[] };

/** 一次落好几笔账：中途没存上就把已经存的撤回去，要么全记、要么一笔都没记。奖励等都落稳了再发 */
async function addLedgerBulk(inputs: readonly LedgerEntryInput[]): Promise<string[]> {
  const s = useAppStore.getState();
  const saved: LedgerEntry[] = [];
  try {
    for (const input of inputs) saved.push(await s.addLedgerEntry(input));
  } catch (e) {
    for (const x of saved) { try { await s.deleteLedgerEntry(x.id); } catch { /* 下面照样把失败说出来 */ } }
    throw e;
  }
  for (const x of saved) await s.rewardForLedgerEntry(x);
  return saved.map((x) => x.id);
}

/** 执行草稿 → 回执文案（直接调用现有 store action，反馈弹窗免费继承）。日志 / 撤销走 executeDraftDetailed */
export async function executeDraft(draft: NavigatorDraft, opts: { cardId?: string } = {}): Promise<string> {
  return (await executeDraftDetailed(draft, opts)).receipt;
}

/** 执行草稿，连同撤销要用的改前值一起回（第 28 批 · G2）。回执写中性事实，口吻交给人格自己的回复 @copy */
export async function executeDraftDetailed(draft: NavigatorDraft, opts: { cardId?: string } = {}): Promise<{ receipt: string; undo: UndoSpec | null }> {
  const s = useAppStore.getState();
  switch (draft.kind) {
    case 'activity': {
      const { unlockHints, activityId } = await s.addActivity(
        draft.text.trim(),
        draft.points,
        'local',
        { important: draft.important, wishId: draft.wishId },
      );
      // 卡片上挂着的图（第 28 批）：记录落库后随它存进图片表（记录页同一套，最多 3 张）
      let imageCount = 0;
      const imgs = opts.cardId ? takeCardImages(opts.cardId) : [];
      if (imgs.length) {
        try { imageCount = (await addActivityImages(activityId, imgs)).length; } catch (e) { console.warn('[navigator] 记录配图没存上', e); }
      }
      const gains = ATTR_IDS.filter((id) => draft.points[id] > 0)
        .map((id) => `${navAttrName(id)} +${draft.points[id]}`)
        .join('、');
      // 回执写中性事实（第 24 批 · C2）：以前是黑猫腔（「行动比嘴上说说有说服力多了」），所有人格共用，
      // 还会进卡片实录喂给模型——别的人格看见就学过去了。口吻交给人格自己的回复
      const unlockLine = unlockHints.achievements + unlockHints.skills > 0 ? '另有新解锁，去看看。' : '';
      const imageLine = imageCount ? `附了 ${imageCount} 张图。` : '';
      const receipt = gains
        ? `已记录「${draft.text.trim()}」：${gains}。${imageLine}${unlockLine}`.trim()
        : `已记录「${draft.text.trim()}」（没有加点）。${imageLine}${unlockLine}`.trim();
      return { receipt, undo: { kind: 'activity', activityId } };
    }
    case 'todo': {
      // 截止与每日互斥（任务页「更多设置」同口径）：带截止的一律单次
      const deadline = draft.deadline || undefined;
      const repeatDaily = draft.repeatDaily && !deadline;
      const todoId = await s.addTodo({
        title: draft.title.trim(),
        attribute: draft.attribute,
        points: draft.points,
        extraBoosts: draft.extraAttribute
          ? [{ attribute: draft.extraAttribute, points: draft.extraPoints }]
          : undefined,
        frequency: 'single',
        repeatDaily,
        isActive: true,
        deadline,
        deadlineTime: deadline && isDeadlineTime(draft.deadlineTime) ? draft.deadlineTime : undefined,
      });
      const due = deadline ? `，截止 ${deadlineLabelCN(deadline, toLocalDateKey(), isDeadlineTime(draft.deadlineTime) ? draft.deadlineTime : undefined)}` : '';
      const receipt = repeatDaily
        ? `已加入每日清单：「${draft.title.trim()}」。`
        : `已加入待办：「${draft.title.trim()}」${due}。`;
      return { receipt, undo: { kind: 'todo', todoId } };
    }
    case 'ledger': {
      // 第 38 批 k：日期 / 账户 / 转账 / 退款和记账页同一个口径；账户名在落账前再对一遍，对不上就不带（不新建账户）
      const today = toLocalDateKey();
      const saved = await s.addLedgerEntry(ledgerEntryInput(draft, s.ledgerAccounts ?? [], today));
      // 转账 / 退款不发奖励（rewardForLedgerEntry 自己会挡）
      await s.rewardForLedgerEntry(saved);
      return { receipt: ledgerReceipt(draft, useAppStore.getState().ledgerAccounts ?? [], today), undo: { kind: 'ledger', entryId: saved.id } };
    }
    case 'completeTodo': {
      const result = await s.completeTodo(draft.todoId);
      if (!result) return { receipt: `「${draft.todoTitle}」今天已经完成过了，这次没重复记。`, undo: null };
      const unlockLine = result.unlockHints.achievements + result.unlockHints.skills > 0 ? '另有新解锁，去看看。' : '';
      return { receipt: `已完成「${draft.todoTitle}」，加点到账。${unlockLine}`.trim(), undo: { kind: 'completeTodo', todoId: draft.todoId } };
    }
    case 'editTodo': {
      const t = s.todos.find((x) => x.id === draft.todoId);
      if (!t || !t.isActive || t.archivedAt) return { receipt: `「${draft.todoTitle}」已经不在清单里了，这次没改。`, undo: null };
      if (draft.archive) {
        // isActive=false：store 会盖上 archivedAt，不算完成、不发点数（Bug fix #7 同口径）
        await s.updateTodo(t.id, { isActive: false });
        return { receipt: `「${t.title}」已收进归档（归档里随时能恢复）。`, undo: { kind: 'editTodo', todoId: t.id, before: { isActive: true, archivedAt: undefined }, after: { isActive: false } } };
      }
      const patch: Partial<Todo> = {};
      if (draft.title !== undefined && draft.title.trim()) patch.title = draft.title.trim();
      if (draft.attribute !== undefined) {
        patch.attribute = draft.attribute;
        // 副奖励和新主属性撞了就去掉那一项（添加待办同口径：同一维不双发）
        if (t.extraBoosts?.some((b) => b.attribute === draft.attribute)) patch.extraBoosts = t.extraBoosts.filter((b) => b.attribute !== draft.attribute);
      }
      if (draft.points !== undefined) patch.points = draft.points;
      if (draft.repeatDaily !== undefined) patch.repeatDaily = draft.repeatDaily;
      if (draft.deadline !== undefined) {
        patch.deadline = draft.deadline || undefined;
        // 取消截止日 → 时刻一起清；改了日子、时刻没说 → 时刻保留
        if (!draft.deadline) patch.deadlineTime = undefined;
      }
      if (draft.deadlineTime !== undefined) patch.deadlineTime = isDeadlineTime(draft.deadlineTime) && (patch.deadline ?? t.deadline) ? draft.deadlineTime : undefined;
      // 改前值：只记真正要改的那几个字段（第 28 批 · 撤销）；原来没有的存 null，JSON 才不会把它丢掉
      const before: Record<string, unknown> = {};
      const after: Record<string, unknown> = {};
      for (const k of Object.keys(patch) as Array<keyof Todo>) {
        before[k] = t[k] === undefined ? null : t[k];
        after[k] = patch[k] === undefined ? null : patch[k];
      }
      await s.updateTodo(t.id, patch);
      return { receipt: `已修改：「${patch.title ?? t.title}」。`, undo: { kind: 'editTodo', todoId: t.id, before, after } };
    }
    case 'bigdeal': {
      const steps = draft.steps.map(t => t.trim()).filter(Boolean);
      const todoId = await s.addTodo({
        title: draft.title.trim(),
        attribute: draft.attribute,
        points: draft.points,
        frequency: 'single',
        isActive: true,
        isBigDeal: true,
        currentState: draft.currentState.trim() || undefined,
        deadline: draft.deadline || undefined,
        steps: steps.map(t => ({ id: uuidv4(), title: t, source: 'ai' as const })),
      });
      return { receipt: `大事「${draft.title.trim()}」已立好，拆成 ${steps.length} 步。`, undo: { kind: 'todo', todoId } };
    }
    case 'remember': {
      // 用户亲口让记的：置顶（永不遗忘）、重要度拉满；按记忆隔离规则归当前人格
      const text = draft.text.trim().slice(0, 80);
      // 归实际在说话的那个人格（设置里那个在本机缺失时是黑猫在接手，第 31 批）
      const owner = memoOwner(effectivePresetId(s.settings.navigatorPresetId));
      const memoId = uuidv4();
      await db.navigatorMemos.put({
        id: memoId, source: 'manual', text, importance: 5, pinned: true, status: 'active', createdAt: new Date(),
        ...(owner ? { presetId: owner } : {}),
      });
      return { receipt: `已记住：「${text}」（置顶，不会遗忘）。`, undo: { kind: 'memoDelete', memoId } };
    }
    case 'forget': {
      const m = await db.navigatorMemos.get(draft.memoId);
      if (!m || m.status !== 'active') return { receipt: `「${draft.memoText}」已经不在记忆里了。`, undo: null };
      await db.navigatorMemos.update(m.id, { status: 'archived', invalidAt: new Date(), muted: true, pinned: false });
      return { receipt: `已忘掉：「${m.text}」。`, undo: { kind: 'memoRestore', memoId: m.id, before: { muted: !!m.muted, pinned: !!m.pinned } } };
    }
    case 'trial': {
      // 先把上次没走完的那一场接回来（开机尾巴一般已经做过；这里再保一道，免得把存着的那一场盖掉）
      await hydrateTrial();
      const cur = useTrialStore.getState().run;
      // 连着开的几场中间歇着也算：钟自己会接着走，另开一场是开不起来的
      if (cur && isGuarding(cur)) return { receipt: trialBusyReceipt(cur), undo: null };
      // 任务可能在卡片等确认的这段时间里做完 / 归档了：那就不绑它，钟照开
      const todo = draft.todoId ? s.todos.find((t) => t.id === draft.todoId && t.isActive && !t.archivedAt) : undefined;
      const rounds = roundsOf(draft);
      const ok = startTrial({ mode: draft.mode, minutes: draft.minutes, ...(rounds > 1 ? { rounds } : {}), label: draft.label.trim(), attribute: draft.attribute, more: draft.more, todoId: todo?.id });
      const run = useTrialStore.getState().run;
      if (!ok || !run) return { receipt: '这一场没开起来，去试炼页再试一次。', undo: null };
      return { receipt: trialReceipt(draft, navAttrName, fineNow(run)), undo: { kind: 'trial', runId: run.id } };
    }
    case 'dress': {
      // 单独开一个任务去做：它有自己的上下文，聊天这边只留一张看进度的卡（第 51 批 b）
      const { startTailor } = await import('@/tailor/job');
      await startTailor({ id: opts.cardId ?? uuidv4(), text: draft.text.trim(), fresh: draft.fresh, packId: draft.packId });
      return { receipt: dressReceipt(), undo: null };
    }
    case 'editLedger': {
      // 旧值现读：卡片躺着的这段时间里那笔可能在别处改过、删过
      const accounts = s.ledgerAccounts ?? [];
      const was = entryById(draft.entryId);
      if (!was) return { receipt: '那笔账已经不在了，这次没改。', undo: null };
      const diff = ledgerEditDiff(was, draft.patch);
      if (!Object.keys(diff).length) return { receipt: `「${entryTitle(was, accounts)}」已经是这样了，没有改动。`, undo: null };
      const problem = ledgerEditProblem(was, diff);
      if (problem) throw new Error(problem);
      const now = await s.updateLedgerEntry(was.id, ledgerEditStorePatch(was, diff));
      if (!now) throw new Error('这笔没改成，去记账页看一下');
      const change = ledgerChange(was, now);
      return { receipt: ledgerEditReceipt(entryTitle(was, accounts), change, toLocalDateKey()), undo: { kind: 'editLedger', entryId: was.id, ...change } };
    }
    case 'receipt': {
      if (!receiptReady(draft)) throw new Error('各项加起来和实付对不上，先点「先看看」核对一下');
      const entryIds = await addLedgerBulk(receiptInputs(draft, s.ledgerAccounts ?? [], toLocalDateKey()));
      return { receipt: bulkReceipt(entryIds.length, `支出 ¥${receiptCheck(draft).total}`), undo: { kind: 'ledgerBatch', entryIds } };
    }
    case 'ledgerBatch': {
      const rows = batchRows(draft, s.ledgerAccounts ?? [], ledgerSources(), toLocalDateKey());
      if (!batchReady(rows)) throw new Error('有几笔还差东西，先点「先看看」补上');
      const entryIds = await addLedgerBulk(batchInputs(rows));
      return { receipt: bulkReceipt(entryIds.length, batchTotalText(rows)), undo: { kind: 'ledgerBatch', entryIds } };
    }
    case 'budgetAlert':
      return { receipt: '', undo: null };
  }
}

/** 撤销助手替你开的那一场试炼：还在走就作废（不留记录）；已经结束了就什么都不动 @copy */
export async function undoStartedTrial(runId: string): Promise<string> {
  const cur = useTrialStore.getState().run;
  if (!cur || cur.id !== runId) return '那一场已经结束了，这里没有可撤的；要删记录去记录页。';
  // 开着「没走满扣 1 点」、又过了反悔的那一分钟（第 38 批 aa）：现在停就要扣点。撤销是点一下就办的，不替他扣——让他去试炼页收，那里会先问
  if (fineOnStop(cur, Date.now()) && fineNow(cur)) throw new Error(`这一场没走满要扣 1 点${fineNow(cur)}，过了头 1 分钟就不能从这里撤了。去试炼页收工，那里会先问一遍`);
  await finishTrial({ discard: true });
  // 回执已经在对话里说清楚了：别让试炼页下次打开时还留着一张「这一场没有留下记录」的结果卡
  clearTrialResult();
  return '那一场作废了，没有留下记录。';
}

// ── 今日快照（问候拼接 + Batch2 上下文无感附送共用） ──────────────

export interface NavigatorSnapshot {
  dateKey: string;
  hour: number;
  userName: string;
  todosDone: number;
  todosTotal: number;
  tarotDrawn: boolean;
  tarotCardName?: string;
  activityCountToday: number;
  terminalStepTitle?: string;
  /**
   * 离开了多少天（≥7 才有值；PRD_V2.6 §12）。
   * 猫在这种时候要说的第一句话不是"今天任务还剩几条"，是"你可算回来了"。
   */
  daysAway?: number;
  /**
   * 要在问候里提一句的新总结（v2.7.0.6 收紧：写好 7 天内、未读、问候还没提过的那一份）。
   * 之前取「最新一份未读」不看新旧，于是九月的开屏还在念「五月的总结还没拆」。
   */
  unreadSummaryLabel?: string;
  unreadSummaryId?: string;
  /**
   * 年度总结的入口开了、客人还不知道（第 38 批 c）：12/24～1/7 之间，这一年的还没写、入口没看过、问候也没提过。
   * 问候里提一句（只这一次）——年度总结不自动写，以前除了记录页一颗红点没有任何地方告诉他。
   */
  annualOpenYear?: number;
  /**
   * 今天截止、还没做完的任务（第 28 批）：带时刻的在前、按时刻排。问候在塔罗那句之后顺口提一句（只这一次）；
   * 不发通知——「助手记得」止于开口提一句。
   */
  todayDeadlines: Array<{ title: string; time?: string }>;
  /** 打开之前他自己记下的（utils/navigatorFresh）：几条、最近那条叫什么。问候时由 store 填 */
  logged?: { title: string; count: number };
  /** 出了新版本、还没跟他提过（只提一次）。问候时由 store 填 */
  newVersion?: string;
}

export function buildSnapshot(): NavigatorSnapshot {
  const s = forAI(useAppStore.getState()); // 本地问候也留在聊天记录里、下一轮跟着进提示词，数目得是同一份（第 38 批 kk）
  const dateKey = toLocalDateKey();
  const due = s.getDueTodosToday();
  const done = due.filter((t) => s.getTodayTodoProgress(t.id).isComplete).length;
  const tarot = s.dailyDivination && s.dailyDivination.date === dateKey ? s.dailyDivination : null;
  const activityCountToday = s.activities.filter((a) => toLocalDateKey(new Date(a.date)) === dateKey).length;
  // 新总结（写好 7 天内、未读、问候还没提过）：每份只在问候里提一次
  const unread = reportForGreeting(s.summaries);
  const annualYear = annualPromptYear();
  const annualOpenYear = annualYear !== null && !annualSummaryOf(s.summaries, annualYear) && !annualEntrySeen(annualYear) && !annualGreeted(annualYear)
    && annualWorthTelling(s.activities, annualYear, s.settings.summaryIncludeSpecial === true) // 首页没有那张卡的，就别说「首页那张卡」
    ? annualYear : undefined;
  const todayDeadlines = s.todos
    .filter((t) => t.isActive && !t.archivedAt && t.deadline === dateKey && !(t.completedAt && toLocalDateKey(new Date(t.completedAt)) === dateKey) && !s.getTodayTodoProgress(t.id).isComplete)
    .map((t) => ({ title: t.title, time: t.deadlineTime || undefined }))
    .sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'))
    .slice(0, 4);
  return {
    todayDeadlines,
    dateKey,
    hour: new Date().getHours(),
    // @copy
    userName: s.user?.name ?? '客人',
    todosDone: done,
    todosTotal: due.length,
    tarotDrawn: !!tarot,
    tarotCardName: tarot && TAROT_BY_ID[tarot.cardId] ? cardNameOf(TAROT_BY_ID[tarot.cardId]) : undefined,
    activityCountToday,
    daysAway: daysAwayNow(s.settings.lastOpenedAt),
    unreadSummaryLabel: unread?.label,
    unreadSummaryId: unread?.id,
    annualOpenYear,
    // terminalStepTitle 字段保留在类型上（navigatorIntent 仍引用），终端退役后恒 undefined
  };
}

/**
 * 距上次打开过去了几天；不足 7 天返回 undefined（PRD_V2.6 §12）。
 *
 * 注意读的是 lastOpenedAt 而不是"最后一条记录"：天天打开却什么都不记的人**没有离开**，
 * 对他说「我还以为你不来了」是荒唐的。
 */
function daysAwayNow(lastOpenedAt: string | undefined): number | undefined {
  if (!lastOpenedAt) return undefined;
  const d = Math.floor((Date.now() - new Date(lastOpenedAt).getTime()) / 86400000);
  return Number.isFinite(d) && d >= 7 ? d : undefined;
}

const pick = (lines: string[]) => lines[Math.floor(Math.random() * lines.length)];

/**
 * 模板问候 / 接话的口吻（第 37 批 · 串戏修补）：没 Key、AI 问候失败、当天再次开窗都走模板，
 * 以前只有一套黑猫口吻（「坐。」「灯我一直没关」「翻译水晶」），烤面包机和熊也这么说。
 * 内置三个人格各一套（与 navigatorPresets 的人设、navigatorPush 的开场模板对齐），自定义人格走中性第一人称。
 */
interface GreetVoice {
  away: (name: string, d: number) => string[];
  /** 凌晨 / 上午 / 中午 / 下午 / 晚上，各两句 */
  hello: (name: string) => [string[], string[], string[], string[], string[]];
  summary: (label: string) => string;
  /** 年度总结的入口开了（只提一次） */
  annual: (year: number) => string;
  todosDone: (done: number, total: number) => string;
  todosLeft: (done: number, total: number) => string;
  tarotDrawn: (card: string) => string;
  tarotNot: string;
  due: (list: string) => string;
  terminal: (title: string) => string;
  /** 他打开之前自己记了几条（最近那条叫什么）。只说看到了：不知道是好事还是坏事，不夸也不评 */
  logged: (title: string, count: number) => string;
  /** 出了新版本（每一版只提一次） */
  update: (version: string) => string;
  short: (name: string) => string[];
  fallback: string[];
}

// @copy
const GREET_VOICES: Record<string, GreetVoice> = {
  // 久别归来：先说想念，别急着报今天的账（PRD_V2.6 §12）。只说"我惦记着"，**不催、不问为什么、不提补记**——
  // 补记那件事回归面板已经问过一次了，再问第二遍就成了追债。四个口吻都守这条
  'builtin-cat': {
    away: (n, d) => [
      `${n}……你可算回来了。${d} 天，我数着的。`,
      `哟。${d} 天没见，我还以为你把这间屋子忘了。\n没忘就好。坐。`,
      `${d} 天。灯我一直没关。\n不用解释去哪了——回来就行。`,
      `你回来了。${d} 天里我把你的东西都按原样放着，一件没动。`,
    ],
    hello: (n) => [
      [`这个点还醒着？行吧，${n}，正好我也睡不着。`, `凌晨了。夜里想说的话，我都接着。`],
      [`早，${n}。今天从哪件事开刀？`, `早上好。趁脑子还清醒，先定一件事。`],
      [`中午好。吃了吗——顺便，今天过半了。`, `午安，${n}。上半天的账我可都记着。`],
      [`下午好。犯困的话，跟我说两句提提神。`, `午后了。今天还有想推进的事吗？`],
      [`晚上好，${n}。今天过得怎么样？`, `夜里好。今天的事，记完就放下。`],
    ],
    summary: (l) => `对了，「${l}」的总结写好了，在记录页的「成长总结」里，下面有个「看总结」也能直接打开。`,
    annual: (y) => `对了，${y} 的年终总结可以翻了，首页那张卡，点开就行。一整年的账，我可都给你留着。`,
    todosDone: (d, t) => `今日任务全清了，${d}/${t}——少见，值得记一笔。`,
    todosLeft: (d, t) => `今日任务 ${d}/${t}，还有得做。`,
    tarotDrawn: (c) => `今天的牌面是「${c}」，我瞄过了。`,
    tarotNot: '今天的塔罗还没抽。',
    due: (l) => `今天到期的：${l}。我记着呢。`,
    terminal: (t) => `那件「${t}」还在进行中，别忘了。`,
    logged: (t, c) => (c > 1 ? `你记的那 ${c} 条我都翻过了，最近的是「${t}」。` : `「${t}」，我看见了。`),
    update: (v) => `对了，新版本 v${v} 出了，「菜单」里的「关于」能看到。`,
    short: (n) => [`又来了？坐。`, `我还在。想记点什么？`, `${n}，回来啦。继续。`],
    fallback: [
      `这句我先记在心里——不过眼下我还接不住自由对话，用下面的快捷项吧。等你配好 AI 密钥，我就能听懂整句话了。`,
      `唔，我懂你想说话。但我的「翻译水晶」还没接上（去设置 → AI 服务 配好密钥就行）。先用下面的快捷项，一样管用。`,
      `先别急着跟我聊天——快捷项在下面，点一下就能记。等密钥配好，你说人话我办事。`,
    ],
  },
  // 烤面包机：报告腔、称「阁下」、不用感叹号
  'builtin-toaster': {
    away: (n, d) => [
      `报告：距阁下上次上线已过去 ${d} 天。本机体……一直在待命。`,
      `${d} 天未检测到阁下。阁下的位置本机体保持原样，欢迎回来。`,
      `阁下回来了。这 ${d} 天的空白已记录，无需说明原因。`,
      `确认：${n}阁下已归来。这 ${d} 天里，本机体每日执行一次等待程序。`,
    ],
    hello: (n) => [
      [`报告：当前为深夜时段，检测到阁下仍在活动。本机体陪同待命。`, `${n}阁下，夜间模式运行中。有需要记录的事项，请吩咐。`],
      [`早安，阁下。今日任务清单已就绪，请指示从哪一项开始。`, `报告：晨间时段，适合启动今日的第一项任务。`],
      [`午间好，阁下。今日已过半，请确认是否已进食。`, `报告：午间时段。上半日的记录已同步，阁下请继续。`],
      [`下午好，阁下。检测到午后疲劳的可能，本机体可以陪同进行简短对话。`, `报告：午后时段。阁下今日还有需要推进的事项吗。`],
      [`晚上好，${n}阁下。今日过得如何，本机体想知道。`, `报告：已进入夜间时段。今日的事项，记录完毕即可放下。`],
    ],
    summary: (l) => `报告：「${l}」的总结已生成，在记录页的「成长总结」里，也可以点下方的「看总结」直接查看。`,
    annual: (y) => `报告：${y} 年终总结已开放，入口为首页的那张卡片。阁下这一年的记录，本机体均已存档。`,
    todosDone: (d, t) => `报告：今日任务 ${d}/${t} 全部完成。本机体判定，值得记录。`,
    todosLeft: (d, t) => `今日任务进度 ${d}/${t}，尚有未完成项。`,
    tarotDrawn: (c) => `今日牌面为「${c}」，已记录在案。`,
    tarotNot: '今日的塔罗尚未抽取。',
    due: (l) => `今日到期事项：${l}。本机体会持续关注。`,
    terminal: (t) => `「${t}」仍在进行中，请阁下勿忘。`,
    logged: (t, c) => (c > 1 ? `报告：已读取新记录 ${c} 条，最近一条为「${t}」。` : `报告：已读取新记录「${t}」。`),
    update: (v) => `报告：检测到新版本 v${v}，入口为「菜单」里的「关于」。`,
    short: (n) => [`阁下再次上线。本机体待命中。`, `收到。阁下请继续。`, `欢迎回来，${n}阁下。需要记录什么吗。`],
    fallback: [
      `报告：本机体的语言模块尚未接入（请在设置的 AI 服务里配置密钥）。在此之前，请使用下方的快捷项进行记录。`,
      `已收到阁下的输入。对话功能需要先配置 AI 密钥，在此之前，下方快捷项可正常使用。`,
      `本机体暂时无法理解自由对话。请先使用下方快捷项，配置密钥后即可正常交流。`,
    ],
  },
  // 熊：元气、自称帅熊、句尾带「熊」
  'builtin-bear': {
    away: (n, d) => [
      `${n}！你终于回来了熊！${d} 天熊，帅熊一天一天数着的！`,
      `哇——${d} 天没见熊！帅熊还以为你被别的熊拐走了……没有就好熊！`,
      `${d} 天熊！不用解释去哪了，回来就好熊！`,
      `回来啦熊！这 ${d} 天帅熊把你的位置看得好好的，谁都没让坐熊！`,
    ],
    hello: (n) => [
      [`这个点还醒着熊？那帅熊陪你熬一会儿熊。`, `凌晨了熊……有什么想说的，帅熊都听着。`],
      [`早上好熊！今天也是元气满满的一天熊！`, `早安熊！先挑一件事开始吧，帅熊给你加油！`],
      [`中午好熊！吃饭了吗熊？今天已经过一半啦！`, `午安熊！${n}上半天辛苦了熊！`],
      [`下午好熊！困了的话跟帅熊聊两句提提神熊！`, `下午啦熊！今天还有想做的事吗熊？`],
      [`晚上好熊！${n}今天过得怎么样熊？`, `晚上好熊！今天的事记完就放下吧熊。`],
    ],
    summary: (l) => `对了熊！「${l}」的总结写好啦，在记录页的「成长总结」里，下面的「看总结」也能直接打开熊！`,
    annual: (y) => `对了熊！${y} 的年终总结可以看啦，就是首页那张卡，点开就行熊！一整年的事帅熊都记着熊！`,
    todosDone: (d, t) => `今日任务全清了熊！${d}/${t}，太厉害了熊！`,
    todosLeft: (d, t) => `今日任务 ${d}/${t}，还差一点点熊！`,
    tarotDrawn: (c) => `今天的牌是「${c}」熊，帅熊偷偷看过了！`,
    tarotNot: '今天的塔罗还没抽熊！',
    due: (l) => `今天到期的有：${l}。帅熊帮你记着熊！`,
    terminal: (t) => `那件「${t}」还在进行中熊，别忘了哦！`,
    logged: (t, c) => (c > 1 ? `你记的 ${c} 条帅熊都看了熊！最近的是「${t}」！` : `帅熊看到你记的「${t}」了熊！`),
    update: (v) => `对了熊！新版本 v${v} 出来啦，「菜单」里的「关于」能看到熊！`,
    short: (n) => [`又来啦熊！`, `帅熊在呢熊！想记点什么？`, `${n}回来啦熊！继续继续！`],
    fallback: [
      `帅熊现在还听不懂长句子熊……先用下面的快捷项吧！去设置的 AI 服务里配好密钥，熊就能好好聊天了熊！`,
      `呜，帅熊的翻译耳朵还没装上熊（设置 → AI 服务 配好密钥就行）。先用下面的快捷项，一样能记熊！`,
      `先别急着找熊聊天熊！快捷项在下面，点一下就能记。等密钥配好，熊陪你聊个够！`,
    ],
  },
};

/** 自定义人格：中性第一人称，不带任何内置人格的口癖 @copy */
const NEUTRAL_GREET_VOICE: GreetVoice = {
  away: (n, d) => [
    `${n}，你回来了。${d} 天没见，有点想你。`,
    `${d} 天不见。不用解释去哪了，回来就好。`,
    `欢迎回来。这 ${d} 天，我一直在。`,
    `你回来了。${d} 天里你的事我都记着，一件没丢。`,
  ],
  hello: (n) => [
    [`这么晚还没睡？我陪你一会儿。`, `夜深了，想说什么都可以。`],
    [`早，${n}。今天想先做哪件事？`, `早上好。先挑一件事做？`],
    [`中午好，记得吃饭。今天过半了。`, `午安，${n}。上午辛苦了。`],
    [`下午好。累了的话跟我聊两句。`, `午后了，今天还有想推进的事吗？`],
    [`晚上好，${n}。今天过得怎么样？`, `晚上好。今天的事，记完就放下吧。`],
  ],
  summary: (l) => `对了，「${l}」的总结写好了，在记录页的「成长总结」里，下面的「看总结」也能直接打开。`,
  annual: (y) => `对了，${y} 的年终总结可以看了，就是首页那张卡，点开就行。`,
  todosDone: (d, t) => `今日任务全部完成了，${d}/${t}，很棒。`,
  todosLeft: (d, t) => `今日任务 ${d}/${t}，还有几件。`,
  tarotDrawn: (c) => `今天的牌是「${c}」。`,
  tarotNot: '今天的塔罗还没抽。',
  due: (l) => `今天到期的：${l}。我记着。`,
  terminal: (t) => `「${t}」还在进行中，别忘了。`,
  logged: (t, c) => (c > 1 ? `你记的 ${c} 条我都看了，最近的是「${t}」。` : `看到你记的「${t}」了。`),
  update: (v) => `对了，新版本 v${v} 出来了，在「菜单」的「关于」里能看到。`,
  short: (n) => [`你来了。`, `我在。想记点什么？`, `${n}，回来啦。`],
  fallback: [
    `我现在还接不住自由对话，先用下面的快捷项吧。在设置的 AI 服务里配好密钥，我就能听懂整句话了。`,
    `这句我先记在心里。不过要聊天得先配好 AI 密钥（设置 → AI 服务），在那之前快捷项一样能用。`,
    `先用下面的快捷项记录吧。等密钥配好，我们就能好好聊了。`,
  ],
};

const voiceOf = (presetId?: string): GreetVoice => (presetId && GREET_VOICES[presetId]) || NEUTRAL_GREET_VOICE;

/** 每日首开的完整问候（模板层：无 Key、AI 问候失败时用；有 Key 正常走 AI 生成）；口吻按人格 */
export function buildDailyGreeting(snap: NavigatorSnapshot, presetId?: string): string {
  const v = voiceOf(presetId);
  if (snap.daysAway && snap.daysAway >= 7) return pick(v.away(snap.userName, snap.daysAway));

  const slots = v.hello(snap.userName);
  const hello = pick(slots[snap.hour < 5 ? 0 : snap.hour < 11 ? 1 : snap.hour < 14 ? 2 : snap.hour < 19 ? 3 : 4]);

  const status: string[] = [];
  // 打开之前刚记的：先接住这件事（12-31 作者）
  if (snap.logged) status.push(v.logged(snap.logged.title, snap.logged.count));
  // 未读总结放最前：用户点名要的提醒，不能被 slice(0,2) 挤掉
  if (snap.unreadSummaryLabel) status.push(v.summary(snap.unreadSummaryLabel));
  // 年度总结的入口开了：同样放前面（一年只提这一次）
  if (snap.annualOpenYear) status.push(v.annual(snap.annualOpenYear));
  // 主动话题配额（v2.7.0.6）：塔罗一天提一次；待办每条只提一次（全清了照样可以夸一句）
  const allow = topicAllowance();
  if (snap.todosTotal > 0) {
    if (snap.todosDone >= snap.todosTotal) status.push(v.todosDone(snap.todosDone, snap.todosTotal));
    else if (allow.todos) status.push(v.todosLeft(snap.todosDone, snap.todosTotal));
  }
  if (allow.tarot) {
    if (snap.tarotDrawn && snap.tarotCardName) status.push(v.tarotDrawn(snap.tarotCardName));
    else if (!snap.tarotDrawn) status.push(v.tarotNot);
  }
  // 今天截止的任务（第 28 批）：塔罗那句之后顺口提一句，带几点的说几点。只提这一次，不催
  const dueLine = snap.todayDeadlines.length
    ? v.due(snap.todayDeadlines.map((d) => `${d.time ? `${d.time} ` : ''}${d.title}`).join('、'))
    : '';
  if (dueLine) status.push(dueLine);
  if (snap.terminalStepTitle) status.push(v.terminal(snap.terminalStepTitle));

  return [hello, ...status.slice(0, dueLine ? 3 : 2), ...(snap.newVersion ? [v.update(snap.newVersion)] : [])].join('\n');
}

/** 当日再次打开（会话被清空 / App 重启）时的简短招呼；口吻按人格 */
export function buildShortGreeting(snap: NavigatorSnapshot, presetId?: string): string {
  const v = voiceOf(presetId);
  return [pick(v.short(snap.userName)), ...(snap.logged ? [v.logged(snap.logged.title, snap.logged.count)] : []), ...(snap.newVersion ? [v.update(snap.newVersion)] : [])].join('\n');
}

/** 没 Key 时自由输入的模板接话；口吻按人格 */
export function buildFallbackReply(presetId?: string): string {
  return pick(voiceOf(presetId).fallback);
}
