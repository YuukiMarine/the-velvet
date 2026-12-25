import { db } from '@/db';
import { pb, getUserId } from './pocketbase';
import { useCloudStore, type SyncNews } from '@/store/cloud';
import { useAppStore, toLocalDateKey } from '@/store';
import { closeBootGate, openBootGate, trackCatchUp } from '@/utils/bootGate';
import { computeTotalLv } from '@/utils/lvTiers';
import { normalizeAttributeLevelTitles } from '@/utils/attributeLevelTitles';
import { resolveLevelDifficulty } from '@/utils/levelDifficulty';
import { buildPresencePatch } from '@/utils/profilePresence';
import {
  LOCAL_ONLY_FIELDS, mergeSessionRows, sessionPairKey, mergeMemoBookkeeping, SETTINGS_CONN_FIELDS, SETTINGS_DEVICE_KEYS, SETTINGS_KEY_FIELDS,
  SETTINGS_VOLATILE_KEYS, SETTINGS_PRESENCE_KEYS,
} from './syncMerge';
import {
  fingerprintRows, judge, movedAlike, shrinksTooMuch, loadBook, saveBook, settleTable, dropTable, forgetSyncBook, hasRecentPeer, readPeerAt,
  savePendingReview, NO_REVIEW,
  type GuardedTable, type JudgeInput, type SyncBook, type Verdict, type PendingReview,
} from './syncState';
import { loadBase, pruneBases, saveBase } from './syncBase';
import { noteSync } from './syncLog';
import { archiveInfo, planMerges, tablesToMerge, type ArchiveInfo, type PlanTable } from './syncPlan';
import { reloadStores } from './syncReload';
import { ADDS, alignPoints, BATTLE_WORLD, countChanges, countIn, landed, uncounted, type RowsResult } from './syncRows';
import { countsTable, tableLabel } from './syncWords';
import { slimSessionRow } from './backupFormat';
import type { NavigatorSessionRow } from '@/types';

/**
 * 哪些表受"同伴"分组开关（syncConfidantsToCloud）管辖——
 * 归档库 counselArchives 的摘要属于"同伴"板块的延伸，一起管。
 * 注意：聊天原文 counselSessions 永远不进入云同步（1 小时后本地也会被销毁）。
 */
const CONFIDANT_TABLES = new Set<string>(['confidants', 'confidantEvents', 'counselArchives']);

/** 核心表，始终同步（即便用户把它们加进黑名单也会被忽略） */
const PROTECTED_TABLES = new Set<string>(['users', 'attributes', 'settings']);

/** 简短哈希，用于判断本地头像 dataUrl 是否变动过 */
function fingerprint(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36) + '_' + s.length.toString(36);
}

/** dataUrl → Blob，便于通过 FormData 走文件字段上传 */
function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const [meta, b64] = dataUrl.split(',');
    if (!b64) return null;
    const mime = /:(.*?);/.exec(meta)?.[1] || 'image/jpeg';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  } catch {
    return null;
  }
}

/**
 * 头像同步：把本地 user.avatarDataUrl 推到 PB users.avatar 文件字段，
 * 通过指纹比对避免重复上传几百 KB 的 base64。
 *
 * dataUrl 已经在 ImageCropDialog 里被压到 ≤80KB（远小于 PB 默认 400KB 限制），
 * 所以直接转 Blob 上传即可，不再做二次压缩。
 *
 * 三种状态：
 *   1. 本地有 dataUrl，指纹与上次不同 → FormData 上传 + 更新指纹
 *   2. 本地没 dataUrl，但指纹非空（说明云端有过） → 清空 PB.avatar + 重置指纹为空
 *   3. 都没动 → 无操作
 */
async function syncAvatarIfChanged(userId: string): Promise<void> {
  if (!pb) return;
  const appState = useAppStore.getState();
  const localDataUrl = appState.user?.avatarDataUrl;
  const lastSig = appState.settings.lastUploadedAvatarSig ?? '';
  const currentSig = localDataUrl ? fingerprint(localDataUrl) : '';

  if (currentSig === lastSig) return;

  if (localDataUrl) {
    const blob = dataUrlToBlob(localDataUrl);
    if (!blob) {
      console.warn('[velvet-sync] avatar: dataUrl 解码失败，跳过上传');
      return;
    }
    const ext = blob.type === 'image/png' ? 'png' : 'jpg';
    const formData = new FormData();
    formData.append('avatar', blob, `avatar.${ext}`);
    try {
      const updated = await pb.collection('users').update(userId, formData);
      pb.authStore.save(pb.authStore.token, updated);
    } catch (err) {
      console.warn('[velvet-sync] avatar upload rejected by PB (size=' + blob.size + 'B)', err);
      return; // 不更新指纹，下次还能重试
    }
  } else {
    // 清空云端头像
    try {
      const updated = await pb.collection('users').update(userId, { avatar: null });
      pb.authStore.save(pb.authStore.token, updated);
    } catch (err) {
      console.warn('[velvet-sync] avatar clear failed', err);
      return;
    }
  }

  // 落本地指纹（同步会把 settings 推到云端，无需手动 push）
  await appState.updateSettings({ lastUploadedAvatarSig: currentSig });
}

/**
 * 轻量推送：只更新 PB users 表的"公开档案"字段（含头像），不动 user_data 大块同步。
 * 适合用户改了昵称 / 头像这类只影响档案展示的小动作 —— 不要为这点事跑全量。
 */
/**
 * 名片状态 / 目标（v2.7.0.6 第 6 项）：只推 users 表的 status / goal 两个字段。
 * 单发：PB 上没建字段就静默跳过，不连累其它档案；目标算不出来（挂的宣告卡不在本机）就不动云端那份。
 * 资料页改完立刻调一次，pushUserProfile / pushAll 也都会顺手推。
 */
export const pushProfilePresence = async (): Promise<void> => {
  if (!pb || !pb.authStore.isValid) return;
  const userId = getUserId();
  if (!userId) return;
  const patch = buildPresencePatch(useAppStore.getState());
  try {
    await pb.collection('users').update(userId, patch);
  } catch { /* 字段还没建 / 离线：下次再推 */ }
};

export const pushUserProfile = async (): Promise<void> => {
  if (!pb || !pb.authStore.isValid) return;
  const userId = getUserId();
  if (!userId) return;

  const appState = useAppStore.getState();
  const totalLv = computeTotalLv(appState.attributes);
  const localUserName = appState.user?.name?.trim();
  const attrLevels: Record<string, number> = {};
  const attrPoints: Record<string, number> = {};
  let totalPoints = 0;
  for (const a of appState.attributes) {
    attrLevels[a.id] = a.level;
    attrPoints[a.id] = a.points;
    totalPoints += a.points ?? 0;
  }
  // 已解锁数量：不计入 blessing_* 这类手动开关型赐福
  const unlockedCount =
    appState.achievements.filter(a => a.unlocked).length +
    appState.skills.filter(s => s.unlocked && !s.id.startsWith('blessing_')).length;
  const profilePatch: Record<string, unknown> = {
    total_lv: totalLv,
    attribute_names: appState.settings.attributeNames,
    attribute_levels: attrLevels,
    attribute_level_titles: normalizeAttributeLevelTitles(
      appState.settings.attributeLevelTitles,
      appState.settings.levelThresholds?.length || 5,
    ),
    attribute_points: attrPoints,
    total_points: totalPoints,
    unlocked_count: unlockedCount,
  };
  if (localUserName) profilePatch.nickname = localUserName;

  try {
    const updated = await pb.collection('users').update(userId, profilePatch);
    pb.authStore.save(pb.authStore.token, updated);
  } catch (err) {
    console.warn('[velvet-sync] pushUserProfile failed', err);
  }
  // 难度档单发（PB 可能还没这个字段；混进上面会连累整份档案，见 pushAll 里的同款注释）
  try {
    await pb.collection('users').update(userId, {
      level_difficulty: resolveLevelDifficulty(appState.settings),
    });
  } catch { /* 字段还没建，跳过 */ }
  // 名片状态 / 目标（v2.7.0.6 第 6 项）：同样单发
  await pushProfilePresence();
  // 头像走单独的指纹比对路径
  try {
    await syncAvatarIfChanged(userId);
  } catch (err) {
    console.warn('[velvet-sync] pushUserProfile: avatar sync failed', err);
  }
};

/** 同步口径里用到的那几个设置（哪些表不传、传不传 API Key） */
interface PolicySettings {
  syncExcludedTables?: string[];
  syncConfidantsToCloud?: boolean;
  syncWishesToCloud?: boolean;
  syncNavigatorToCloud?: boolean;
  syncCloudApiKey?: boolean;
}

/**
 * 这台设备的同步口径，读**库里那一行**设置（第 38 批 i）。
 * 一轮同步可能跑在开机读本机数据之前（开机追平和读数据是并行的，见 beginBoot），那时内存里的设置还是默认值——
 * 按它算，开了「愿望上云」「上传 Key」的设备会被算成没开，指纹口径一变，表就被误判成「两边不一样」。
 */
async function readPolicy(): Promise<{ skipSet: Set<string>; includeApiKey: boolean }> {
  let row: PolicySettings | undefined;
  try { row = (await db.settings.toArray())[0] as PolicySettings | undefined; } catch { /* 读不到就退回内存里的 */ }
  const s: PolicySettings = row ?? useAppStore.getState().settings;
  return { skipSet: skipSetOf(s), includeApiKey: s.syncCloudApiKey === true };
}

/** 哪些表在本次 push/pull 中应被跳过 */
function skipSetOf(s: PolicySettings): Set<string> {
  const skip = new Set<string>();
  // 先应用用户自定义的黑名单（过滤掉受保护的核心表）
  if (Array.isArray(s.syncExcludedTables)) {
    for (const t of s.syncExcludedTables) {
      if (!PROTECTED_TABLES.has(t)) skip.add(t);
    }
  }
  // 再应用旧的"同伴开关"（仅为兼容：如果显式关闭则把两张同伴表加入）
  if (s.syncConfidantsToCloud === false) {
    for (const t of CONFIDANT_TABLES) skip.add(t);
  }
  // F3 愿望清单 opt-in：默认跳过（只存本地），仅当用户显式开启才上云
  if (s.syncWishesToCloud !== true) {
    skip.add('wishes');
  }
  // 黑猫人格与记忆 opt-in：同上口径（记忆含生活细节，默认不出本机）
  if (s.syncNavigatorToCloud !== true) {
    skip.add('navigatorPresets');
    skip.add('navigatorMemos');
    skip.add('navigatorSessions');
  }
  return skip;
}

/**
 * 需要同步到云端的 Dexie 表列表。
 * 每张表作为 user_data 表里的一条 KV 记录存储（key = 表名，value = 序列化后的行数组）。
 *
 * ── 字段账本（FS1 审计 2026-08-01）────────────────────────────────────────
 * 表是同步的最小单位：**只要表在本列表内，行上的所有字段（含后加的）自动上云**，
 * 除非在 push 的 per-key 豁免段里显式剔除。新增功能时只需回答一个问题：
 * "它的数据落在哪张表？那张表在不在这里？"
 *
 * 逐表归属（含 2026-06 以来新增字段的落点）：
 *   users/attributes/settings ····· 受保护，恒同步。新增 settings 字段一律随行上云，
 *                                   例外见下方 push 段（backgroundImage/Orientation 恒豁免、
 *                                   API Key 按 syncCloudApiKey 开关，**默认关**）。
 *                                   新字段：fateDrawState / tasksMergeMigratedAt /
 *                                   terminalDanmakuTokens（投稿权）/ cloudConsentAt。
 *   todos ························ BIG DEAL 全家：isBigDeal / steps[] / currentState /
 *                                   deadline / fateDrawnDate / clearedActivityId。
 *   activities ···················· bigDealId + category 'bigdeal_step'|'bigdeal_clear'。
 *   battleStates + strata ········· 战场 v2 与影时间高塔区层。**必须成对**——
 *                                   battleState 记着"我在第几层"，strata 才是层本身，
 *                                   漏一张就是换设备后塔空了（FS1 修复：strata 补挂）。
 *   navigatorPresets/Memos ········ 黑猫自定义人格 + 原子记忆，opt-in（syncNavigatorToCloud）。
 *   navigatorSessions ············· 助手会话行（第 31 批，同一个 opt-in）：只带每天的摘要和「这天开没开口」，
 *                                   相处阶段 / 认识第几天 / 上次聊到哪靠它；拉取按（日期, 人格）合并，见 localizeCloudRows。
 *
 * 故意不上云（本地专属，改动前先想清楚）：
 *   counselSessions ··············· 谏言聊天原文（1 小时后本地也销毁）
 *   navigatorMessages ············· 黑猫聊天原文：只存本机、永不上云（第 38 批起本机不再删；会话行本身见上，只带摘要）
 *   ledgerEntries/budgets/assets ·· F5 财务数据，永不上云（PRD §F5.8）
 *   ledgerAccounts/ledgerMeta ····· 记账账户、预算周期 / 没花钱打卡 / 提醒记录：同上（settings 是整行上云的，所以这些不放 settings）
 */
const SYNC_TABLES = [
  'users',
  // 记录排在点数前面：比点数时要先有记录（见 syncRows 的 COUNTED）
  'activities',
  'attributes',
  'achievements',
  'skills',
  'dailyEvents',
  'dailyDivinations',
  'longReadings',
  // 窥探命运（v2.7）：7 天塔罗总占卜 + buff 生效期，与 dailyDivinations 同口径上云
  'fateGlimpses',
  'stamps',
  'settings',
  'todos',
  'todoCompletions',
  'summaries',
  'weeklyGoals',
  // 第 6 轮 委托板（每周三行，进度不落库）
  'quests',
  'personas',
  'shadows',
  'battleStates',
  'confidants',
  'confidantEvents',
  // 谏言归档摘要（≤100 字第三人称小结），受"同伴"分组开关约束
  'counselArchives',
  // 宣告卡 / 倒计时（v2.1+），按 id 双向同步，pinned 互斥由本地 saveCallingCard 保障
  'callingCards',
  // F3 治疗终端「愿望清单」：列入 SYNC_TABLES 使其「可」同步，但 opt-in——
  // getSkipSet 默认把它加入 skip，仅当 settings.syncWishesToCloud === true 才上云（默认不传）。
  'wishes',
  // 影时间高塔区层（批2）：battleStates 的伴生表，两者必须同进同出——
  // 只同步 battleState 会让新设备"层数有了、层没了"（FS1 补挂）。
  'strata',
  // 黑猫自定义人格 + 原子记忆：opt-in（getSkipSet 默认加入 skip，
  // 仅 settings.syncNavigatorToCloud === true 才上云）。聊天原文两表不在此列。
  'navigatorPresets',
  'navigatorMemos',
  // 第 31 批：助手会话行（只带摘要 / 这天开没开口；同一个 opt-in）。每台设备每天各建各的一行，
  // 拉取时按（日期, 人格）合并而不是整表覆盖（本机那行挂着本机的聊天原文），见 localizeCloudRows
  'navigatorSessions',
  // ⚠️ F5 心相记账（ledgerEntries / budgets / assets / ledgerAccounts / ledgerMeta）故意不列于此：财务数据始终只存本地、永不上云（PRD §F5.8）。
] as const;

type SyncKey = (typeof SYNC_TABLES)[number];

const LAST_SYNC_KEY = 'velvet:lastSyncAt';
const LAST_AUTO_SYNC_KEY = 'velvet:lastAutoSyncAt';
/** 本机这份数据最近是和哪个账号同步的：换账号登录时用来拦「把上一个人的数据推进新账号」 */
const SYNC_OWNER_KEY = 'velvet:syncOwner';
/** 后台自动同步失败的退避记录：{ at, n }，第 n 次失败后等 30 分钟 × 2^(n-1)（封顶 24 小时）再试 */
const AUTO_SYNC_FAIL_KEY = 'velvet:autoSyncFail';
const AUTO_SYNC_BACKOFF_BASE_MS = 30 * 60 * 1000;
/** 云端 _meta 记录的 key：格式版本 + 哪些表分了片。老版本 App 不认识这个 key，会直接跳过 */
const META_KEY = '_meta';
/** 本客户端认得的云端数据格式版本：2 = 认得分片（key#n）与 _meta。云端 _meta.schema 比这大 = 更新版本的 App 写的，拒绝推拉 */
export const SYNC_SCHEMA = 2;
/** 一张表的 JSON 超过这个就分片（PB 单个 JSON 字段默认上限约 2MB） */
const CHUNK_THRESHOLD_BYTES = 1_500_000;
/** 每片大约多大 */
const CHUNK_TARGET_BYTES = 1_000_000;
/**
 * 后台自动同步节流（切到后台时）。只有这一台设备在用：每 24 小时至多一次（当作每日备份，流量省）；
 * 这个账号最近有别的设备在写（见 syncState.hasRecentPeer）：每 30 分钟至多一次——推得太慢，另一台打开时拿到的就是旧的。
 * 每次只传变了的表，勤一点也不重。
 */
const AUTO_SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;
const AUTO_SYNC_INTERVAL_PEER_MS = 30 * 60 * 1000;
/** 切回前台 / 启动后的「追平」（只看云端有没有别处的新内容，有就拉）节流：有别的设备 15 分钟，否则 1 小时 */
const LAST_CATCH_UP_KEY = 'velvet:lastCatchUpAt';
const CATCH_UP_INTERVAL_MS = 60 * 60 * 1000;
const CATCH_UP_INTERVAL_PEER_MS = 15 * 60 * 1000;
/** 追平拉到东西之后隔这么久再看一眼：对面多半正推到一半，剩下的表马上就到 */
const CATCH_UP_RECHECK_MS = 40 * 1000;
/** 有别的设备在用时，冷启动 / 跨日回前台的那次追平只防抖这么久（开机维护马上要动本机数据，尽量先拿到最新的） */
const CATCH_UP_FRESH_GAP_MS = 60 * 1000;
/** 开机维护最多等开机追平这么久（见 utils/bootGate）：有别的设备在用 3 秒，否则 1.5 秒；到点没完维护照常做，追平在后台接着做 */
const BOOT_GATE_PEER_MS = 3000;
const BOOT_GATE_MS = 1500;
/** 自动同步遇到要用户定的事（一下少了很多 / 两份档案）：24 小时内只提一次 */
const SYNC_PROMPT_KEY = 'velvet:syncPromptAt';
const SYNC_PROMPT_INTERVAL_MS = 24 * 60 * 60 * 1000;
/** 要补下载内容的表不超过这么多（且没有分片的）就逐条取——只下变了的那几张；再多就整份取一次 */
const SELECTIVE_FETCH_MAX = 6;
/**
 * 每台设备各有各的行、云端只是「最后推的那台」的样子的表（助手会话行：按（日期, 人格）合并，本机那行挂着本机的聊天原文）。
 * 两边内容永远对不齐：不走逐条合并、不做缩水保护——云端变了就把多出来的并进本机，本机变了就推。
 */
const DEVICE_DIVERGENT_TABLES = new Set<string>(['navigatorSessions']);

const saveLastSync = (date: Date): void => {
  try {
    localStorage.setItem(LAST_SYNC_KEY, date.toISOString());
  } catch {
    /* localStorage 不可用时静默忽略 */
  }
};

/** 读取上次同步完成时间（多设备冲突判定用） */
export const readLastSync = (): Date | null => {
  try {
    const s = localStorage.getItem(LAST_SYNC_KEY);
    if (!s) return null;
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  } catch {
    return null;
  }
};

const readLastAutoSync = (): Date | null => {
  try {
    const s = localStorage.getItem(LAST_AUTO_SYNC_KEY);
    if (!s) return null;
    const d = new Date(s);
    return isNaN(d.getTime()) ? null : d;
  } catch {
    return null;
  }
};

const saveLastAutoSync = (date: Date): void => {
  try {
    localStorage.setItem(LAST_AUTO_SYNC_KEY, date.toISOString());
  } catch {
    /* ignore */
  }
};

export const readSyncOwner = (): string | null => {
  try { return localStorage.getItem(SYNC_OWNER_KEY); } catch { return null; }
};
const saveSyncOwner = (userId: string): void => {
  try { localStorage.setItem(SYNC_OWNER_KEY, userId); } catch { /* ignore */ }
};

const readAutoSyncFail = (): { at: number; n: number } | null => {
  try {
    const raw = localStorage.getItem(AUTO_SYNC_FAIL_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as { at?: number; n?: number };
    return typeof v.at === 'number' && typeof v.n === 'number' ? { at: v.at, n: v.n } : null;
  } catch { return null; }
};
const noteAutoSyncFail = (): void => {
  const prev = readAutoSyncFail();
  try { localStorage.setItem(AUTO_SYNC_FAIL_KEY, JSON.stringify({ at: Date.now(), n: (prev?.n ?? 0) + 1 })); } catch { /* ignore */ }
};
const clearAutoSyncFail = (): void => {
  try { localStorage.removeItem(AUTO_SYNC_FAIL_KEY); } catch { /* ignore */ }
};

/**
 * 「有一处正在同步」的时间戳（localStorage，各窗口共用）。同一个浏览器里开着两个窗口 / 标签页时，
 * 它们共用本机库和账本、却各有各的内存锁：两边同时自动同步，会互相盖掉对方刚记的账，还可能在云端建出重复的记录。
 * 自动的那几条路径（后台同步、前台追平）看到别处的时间戳还新鲜就让路；用户亲手点的不拦（时间戳可能是被杀掉的那次留下的）。
 */
const SYNC_BUSY_KEY = 'velvet:syncBusyAt';
const SYNC_BUSY_STALE_MS = 3 * 60 * 1000;
const markBusy = (): void => { try { localStorage.setItem(SYNC_BUSY_KEY, String(Date.now())); } catch { /* ignore */ } };
const clearBusy = (): void => { try { localStorage.removeItem(SYNC_BUSY_KEY); } catch { /* ignore */ } };
const busyElsewhere = (): boolean => {
  try {
    const t = Number(localStorage.getItem(SYNC_BUSY_KEY) || 0);
    return t > 0 && Date.now() - t < SYNC_BUSY_STALE_MS;
  } catch { return false; }
};

/**
 * 同一时间只跑一件：推、拉、后台自动同步互不并发。
 * 以前三者可以同时跑，两路 create 同一个 key 会在云端留下重复行，拉到一半推上去的也不知道是哪份。
 */
let syncInFlight: Promise<unknown> | null = null;
export const isSyncInFlight = (): boolean => syncInFlight !== null;
// @copy
async function runExclusive<T>(what: string, fn: () => Promise<T>): Promise<T> {
  if (syncInFlight) throw new Error(`正在同步中，稍等一下再${what}`);
  markBusy();
  const run = fn();
  syncInFlight = run.then(() => undefined, () => undefined);
  try {
    return await run;
  } finally {
    syncInFlight = null;
    clearBusy();
  }
}

type Row = Record<string, unknown>;

/** 记下「还有什么等用户定」（账号页常驻提示；按账号落在本机，重开 App 还在） */
const noteReview = (userId: string, review: PendingReview): void => {
  savePendingReview(userId, review);
  useCloudStore.getState().setPendingReview(review);
};

/** 云端数据是更新版本的 App 写的（_meta.schema 比本机大） */
export class SyncSchemaError extends Error {
  constructor(message: string) { super(message); this.name = 'SyncSchemaError'; }
}

// ── 云端快照：认得分片（key#n）与 _meta ──────────────────────────────────────
interface CloudMeta { schema?: number; chunks?: Record<string, { n: number; at: string }> }
interface CloudTableRec {
  /**
   * 云端真有这张表（整表记录在，或分片在且 _meta 登记过）。只剩没登记的分片 = 读不出来，当作没有：
   * 以前这种表会被读成「空表」，一次拉取就把本机那张清空了。
   */
  exists: boolean;
  /** 拉全量时才有；只拉 id 时为 null */
  rows: Row[] | null;
  /** 这张表的版本：整表记录的 updated，或分片的 _meta.chunks[key].at；乐观并发按它比 */
  version: string;
  plainId: string | null;
  plainUpdated: string | null;
  chunkIds: Map<number, string>;
}
interface CloudSnapshot { tables: Map<string, CloudTableRec>; meta: CloudMeta; metaId: string | null }

const parseValue = (v: unknown): Row[] | null => {
  let parsed = v;
  if (typeof parsed === 'string') { try { parsed = JSON.parse(parsed); } catch { return null; } }
  return Array.isArray(parsed) ? (parsed as Row[]) : null;
};
/** PB 的 updated 是「YYYY-MM-DD HH:MM:SS.mmmZ」，_meta.at 是 ISO：统一成前者再做字符串比较 */
const pbStamp = (iso: string): string => iso.replace('T', ' ');

/**
 * 把当前用户在 user_data 里的记录整理成「按表」的快照。
 * 分片：`activities#1..n` + `_meta.chunks.activities = { n, at }`。整表记录若比分片新（老版本 App 在分片之后
 * 又推过一次整表），以整表为准；否则拼分片。老版本 App 只认 SYNC_TABLES 里的 key，分片和 _meta 都会跳过，
 * 拉取时找不到整表记录就保留本地那张——不会拿到半张表。
 * @copy
 */
async function fetchCloudSnapshot(mode: 'ids' | 'full'): Promise<CloudSnapshot> {
  if (!pb) throw new Error('云同步未配置');
  const userId = getUserId();
  if (!userId) throw new Error('用户信息缺失');
  const records = await pb.collection('user_data').getFullList({
    filter: `user = "${userId}"`,
    ...(mode === 'ids' ? { fields: 'id,key,updated,created' } : {}),
    requestKey: null,
  });
  let meta: CloudMeta = {};
  let metaId: string | null = null;
  const metaRec = records.find(r => r.key === META_KEY);
  if (metaRec) {
    metaId = metaRec.id;
    let v: unknown = mode === 'ids' ? (await pb.collection('user_data').getOne(metaRec.id, { requestKey: null })).value : metaRec.value;
    if (typeof v === 'string') { try { v = JSON.parse(v); } catch { v = {}; } }
    if (v && typeof v === 'object' && !Array.isArray(v)) meta = v as CloudMeta;
  }
  if (typeof meta.schema === 'number' && meta.schema > SYNC_SCHEMA) {
    throw new SyncSchemaError('云端数据是更新版本的 App 写的，先更新 App 再同步');
  }
  const tables = new Map<string, CloudTableRec>();
  const rec = (key: string): CloudTableRec => {
    let t = tables.get(key);
    if (!t) { t = { exists: false, rows: null, version: '', plainId: null, plainUpdated: null, chunkIds: new Map() }; tables.set(key, t); }
    return t;
  };
  const chunkValues = new Map<string, Map<number, Row[]>>();
  for (const r of records) {
    const key = r.key as string;
    if (key === META_KEY) continue;
    const hash = key.indexOf('#');
    if (hash < 0) {
      const t = rec(key);
      t.plainId = r.id;
      t.plainUpdated = (r.updated as string) || (r.created as string) || '';
      if (mode === 'full') t.rows = parseValue(r.value) ?? [];
      continue;
    }
    const base = key.slice(0, hash);
    const idx = Number(key.slice(hash + 1));
    if (!Number.isInteger(idx) || idx < 1) continue;
    rec(base).chunkIds.set(idx, r.id);
    if (mode === 'full') {
      let m = chunkValues.get(base);
      if (!m) { m = new Map(); chunkValues.set(base, m); }
      m.set(idx, parseValue(r.value) ?? []);
    }
  }
  for (const [key, t] of tables) {
    const chunkMeta = meta.chunks?.[key];
    const hasChunks = t.chunkIds.size > 0 && !!chunkMeta;
    const usePlain = !!t.plainId && (!hasChunks || (t.plainUpdated ?? '') > pbStamp(chunkMeta!.at));
    t.exists = usePlain || hasChunks;
    if (usePlain || !hasChunks) {
      t.version = t.plainUpdated ?? '';
    } else {
      t.version = chunkMeta!.at;
      if (mode === 'full') {
        const parts = chunkValues.get(key) ?? new Map<number, Row[]>();
        const rows: Row[] = [];
        for (let i = 1; i <= chunkMeta!.n; i++) rows.push(...(parts.get(i) ?? []));
        t.rows = rows;
      }
    }
    if (mode === 'full' && !t.rows) t.rows = [];
  }
  return { tables, meta, metaId };
}

/**
 * 把这几张表的内容补下载进快照（别的表不动）。表多、或其中有分片的：整份重取一次（返回新的快照）。
 * 逐条取的时候顺手把版本号刷成这一刻的——从「只看 id」到「取内容」之间别处又写了一次的话，以取到的为准。
 * @copy
 */
async function loadCloudRows(snap: CloudSnapshot, keys: string[]): Promise<CloudSnapshot> {
  if (!keys.length) return snap;
  const client = pb;
  if (!client) throw new Error('云同步未配置');
  const chunked = keys.some(k => (snap.tables.get(k)?.chunkIds.size ?? 0) > 0);
  if (chunked || keys.length > SELECTIVE_FETCH_MAX) return fetchCloudSnapshot('full');
  await Promise.all(keys.map(async k => {
    const t = snap.tables.get(k);
    if (!t?.plainId) return;
    const r = await client.collection('user_data').getOne(t.plainId, { requestKey: null });
    t.rows = parseValue(r.value) ?? [];
    const v = (r.updated as string) || (r.created as string) || '';
    t.plainUpdated = v;
    t.version = v;
  }));
  return snap;
}

/** 按大小切片：每片不超过 targetBytes（单行本身超过也单独成片） */
/** JSON 字节数（UTF-8）。紧急修复 #4：以前用 .length（UTF-16 码元数），中文一个字 3 字节，
 *  一张 150 万「字符」的表其实有 4MB 多，超过 PB JSON 字段 2MB 上限 → 整表 / 每片都被 400 打回。 */
const jsonBytes = (v: unknown): number => new TextEncoder().encode(JSON.stringify(v)).length;

function splitRows(rows: Row[], targetBytes: number): Row[][] {
  const out: Row[][] = [];
  let cur: Row[] = [];
  let size = 2;
  for (const r of rows) {
    const b = jsonBytes(r) + 1;
    if (cur.length && size + b > targetBytes) { out.push(cur); cur = []; size = 2; }
    cur.push(r);
    size += b;
  }
  if (cur.length || out.length === 0) out.push(cur);
  return out;
}

/** 云端行 → 本机行：用 reviver 把 ISO 字符串还原成 Date */
const reviveRows = (key: string, rows: Row[]): Row[] => {
  try {
    const r = JSON.parse(JSON.stringify(rows), dateReviver);
    if (!Array.isArray(r)) return [];
    // completedAt 在 ISO_STRING_KEYS 里（为了愿望步骤的字符串字段），任务 / 本周目标的 completedAt 却是 Date：按表还原（第 31 批）
    if (key === 'todos' || key === 'weeklyGoals') {
      for (const x of r as Row[]) if (x && typeof x.completedAt === 'string' && !isNaN(new Date(x.completedAt).getTime())) x.completedAt = new Date(x.completedAt);
    }
    return r as Row[];
  } catch { return []; }
};

/**
 * 类型上就是 ISO **字符串**的字段（不是 Date）——reviver 必须放过它们。
 * 否则一次 pull 之后 `step.doneAt` 之流会从 string 变成 Date，类型说谎、
 * 字符串比较/切片全歪（FS1 审计发现的隐患类，目前尚无消费点，先堵住）。
 */
const ISO_STRING_KEYS = new Set<string>([
  'doneAt',            // TodoStep.doneAt
  'completedAt',       // Wish.stepHistory[].completedAt
  'tasksMergeMigratedAt',
  'lastCounselStartedAt',
  'cloudConsentAt',
  'defeatedAt',        // 战场纪念条目（ISO string 口径）
  'at',                // WishProgressPoint.at（PRD_V2.6 §8；全库唯一叫 at 的字段）
  'blessingRemovedAt', // Settings.blessingRemovedAt（第 22 批：赐福删过了的标记，ISO 字符串）
]);

/**
 * JSON reviver：把 ISO 日期字符串自动还原为 Date 对象。
 * 因为 Dexie 部分字段（如 activities.date、users.createdAt）是 Date，
 * 不做还原会导致 `.getTime()` 等调用失败。
 * 例外见 ISO_STRING_KEYS：那些字段的类型本身就是 string。
 */
const dateReviver = (key: string, value: unknown): unknown => {
  if (ISO_STRING_KEYS.has(key)) return value;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z?$/.test(value)) {
    const d = new Date(value);
    return isNaN(d.getTime()) ? value : d;
  }
  return value;
};

/** 本地 Dexie 是否有数据（以 users 表是否有记录为准） */
export const hasLocalData = async (): Promise<boolean> => {
  try {
    return (await db.users.count()) > 0;
  } catch {
    return false;
  }
};

/**
 * 云端 user_data 表里当前登录用户是否已有同步数据。
 * 三态：true / false / null（**查不到**——断网、服务端抖、请求被取消）。
 * 以前查失败也回 false，登录流程就把它当「云端没数据」直接推送覆盖：弱网下等于把云端那份抹了。
 */
export const hasCloudData = async (): Promise<boolean | null> => {
  if (!pb || !pb.authStore.isValid) return null;
  const userId = getUserId();
  if (!userId) return null;
  try {
    const res = await pb.collection('user_data').getList(1, 1, {
      filter: `user = "${userId}"`,
      // 关掉 SDK 的同路径 autocancel：别处同时在读的话，这一条会被它掐掉
      requestKey: null,
    });
    return res.totalItems > 0;
  } catch {
    return null;
  }
};

const omit = (r: Row, fields: readonly string[]): Row => {
  if (!r || typeof r !== 'object' || !fields.some(f => f in r)) return r;
  const out = { ...r };
  for (const f of fields) delete out[f];
  return out;
};

/**
 * 上云前把「只留本机」的剥掉：LOCAL_ONLY_FIELDS 里的字段、（默认）API Key、24 小时终端卡、助手会话行里属于聊天的部分。
 * 推送和两边比较都走这里，比的才是同一口径。
 */
function stripForCloud(key: string, rows: Row[], includeApiKey: boolean): Row[] {
  // 默认**不**上传 Key（v2.6 起翻转）：多设备同步 Key 的便利，换不来"服务器上躺着一堆用户付费 Key"的风险。
  // 存量用户里显式打开过开关的（=== true）维持上传，其余一律剔除。
  const fields = [...(LOCAL_ONLY_FIELDS[key] ?? []), ...(key === 'settings' && !includeApiKey ? SETTINGS_KEY_FIELDS : [])];
  if (fields.length) return rows.map(r => omit(r, fields));
  // 吞话片段 / 今天早些时候的压缩是本机聊天的一部分，不上云（第 31 批）
  if (key === 'navigatorSessions') return rows.map(r => (r && typeof r === 'object' ? slimSessionRow(r as unknown as NavigatorSessionRow) as unknown as Row : r));
  // F3 终端 24h 任务存在 callingCards 表，但属临时态、且 terminal.goalTitle 复刻了愿望标题。
  // 愿望(wishes)默认本地优先(opt-in 上云)，故终端卡一律不上云，避免从 callingCards 通道泄漏愿望语义。
  if (key === 'callingCards') return rows.filter(r => !(r && typeof r === 'object' && r.terminal));
  return rows;
}

/** 比较两边时用的样子：上云口径之外，不上传 Key 的设备再去掉连接三件套（见 SETTINGS_CONN_FIELDS） */
const forCompare = (key: string, row: Row, includeApiKey: boolean): Row => {
  const r = stripForCloud(key, [row], includeApiKey)[0] ?? row;
  return key === 'settings' && !includeApiKey ? omit(r, SETTINGS_CONN_FIELDS) : r;
};
/** 记录和点数：点数是跟着记录算的（见 syncRows 的 COUNTED），传也要按这个先后 */
const POINT_PAIR: readonly string[] = ['activities', 'attributes'];
/** 一张表（已经是上云口径的行）的内容指纹 */
const fpOf = (key: string, rows: readonly Row[], includeApiKey: boolean): string =>
  fingerprintRows(key, key === 'settings' ? rows.map(r => forCompare(key, r, includeApiKey)) : rows);

// ── 同步主流程：按内容判定，每张表只做它需要的那件事 ─────────────────────────────
//
// 每张表算内容指纹，和上次同步完的基线比，分出 一样 / 只本机变了 / 只云端变了 / 两边都变了（第 38 批 i）：
//   只本机变了 → 只推这一张；只云端变了 → 只拉这一张；
//   两边都变了 → 拿「底」（syncBase）逐条合起来（syncPlan / syncRows），写进本机，再把比云端多的推上去（第 38 批 gg）。
//   两边改了同一处就用新的，没用上的那份留 7 天（syncLog）——都不用问。
// 还要问用户的只剩：一同步就会让某一边少掉一大截（guarded），和这台设备从没和这个账号对过账、两边各有一份档案（strangers）。
// 写一张记一张（写前登记正要写的那份）：推到一半被杀、回执丢了，下次认得出云端那份就是自己写的，不再当成「别处改过」。

export type { GuardedTable } from './syncState';

export interface ReconcileResult {
  /** 每张表的判定 */
  verdicts: Record<string, Verdict>;
  /** 这一轮推上去的表 */
  pushed: string[];
  /** 这一轮写进本机的表（拉下来的、合出来的） */
  pulled: string[];
  /** 两边都动过、逐条合了的表 */
  merged: string[];
  /** 这台设备和这个账号没对过账、内容又不一样的表：整轮没做，等用户选怎么放 */
  strangers: string[];
  /** 缩水保护拦下来的表（没动，等用户确认） */
  guarded: GuardedTable[];
  /** 上去 / 下来几条（只数用户自己写下 / 做过的，见 syncWords 的 countsAsOne） */
  up: number;
  down: number;
  /** 两边改了同一处、用了新的那份的有几条（另一份在同步记录里） */
  kept: number;
  /** 正要推的时候发现云端又被别处写过：这几张没推，得再来一轮 */
  beaten: string[];
}

interface ReconcileOpts {
  /** 本机 → 云端 */
  push: boolean;
  /** 云端 → 本机 */
  pull: boolean;
  /** 以本机为准：所有表都推，不看云端变没变（用户已经选过了） */
  force?: boolean;
  /** 两份档案合成一份（用户选的）：两边的记录都留，名字 / 设置 / 爬塔用记录多的那份 */
  combine?: boolean;
  /** 一下少了很多、用户说「都留着」的表 */
  keepAll?: ReadonlySet<string>;
  /** 一下少了很多、用户说「是我删的」的表 */
  allowShrink?: ReadonlySet<string>;
  /** 不动同步状态，直到真的要写东西（切回前台的静默追平、登录探路） */
  quiet?: boolean;
}

/** 以本机为准：所有表都推（用户已经选过「只留这台的」）。同一时间只跑一件（见 runExclusive） @copy */
export const pushAll = (): Promise<ReconcileResult> => runExclusive('推送', () => reconcileInner({ push: true, pull: false, force: true }));

/** 一张表看过之后的样子 */
interface Looked extends PlanTable {
  localFp: string;
  /** 云端内容的指纹：null = 云端没有这张表；undefined = 没下载（版本没变，还是底那份） */
  cloudFp: string | null | undefined;
  /** 云端的行，上云口径（记底用）；null = 没下载 */
  cloudRaw: Row[] | null;
  nCloud: number;
  version: string | undefined;
}

/** PB 的「YYYY-MM-DD HH:MM:SS.mmmZ」或 ISO → 毫秒 */
const stampMs = (v: string | undefined): number => { const t = v ? new Date(v.replace(' ', 'T')).getTime() : 0; return isNaN(t) ? 0 : t; };

/** 同步一次。推之前发现云端刚被别的设备写过：接着再来一轮，把那几张也合上（至多一次，还撞上就留给下次） @copy */
const reconcile = (opts: ReconcileOpts): Promise<ReconcileResult> => runExclusive('同步', async () => {
  const a = await reconcileInner(opts);
  if (!a.beaten.length) return a;
  const b = await reconcileInner({ ...opts, combine: false });
  const uni = (x: string[], y: string[]): string[] => [...new Set([...x, ...y])];
  return {
    ...b, pushed: uni(a.pushed, b.pushed), pulled: uni(a.pulled, b.pulled), merged: uni(a.merged, b.merged),
    up: a.up + b.up, down: a.down + b.down, kept: a.kept + b.kept,
  };
});

/**
 * 一轮同步。调用方已经持有 runExclusive 的锁。
 * 顺序：看云端各表的版本 → 只把变了的 / 还没基线的表的内容下载下来 → 逐表判定 → 两边都动过的逐条合
 * → 先写本机（一个事务）→ 再推（写一张记一张）。
 * @copy
 */
async function reconcileInner(opts: ReconcileOpts): Promise<ReconcileResult> {
  const cloudStore = useCloudStore.getState();
  if (!pb || !pb.authStore.isValid) throw new Error('未登录');
  const userId = getUserId();
  if (!userId) throw new Error('用户信息缺失（请退出重新登录）');
  const client = pb;
  const res: ReconcileResult = { verdicts: {}, pushed: [], pulled: [], merged: [], strangers: [], guarded: [], up: 0, down: 0, kept: 0, beaten: [] };

  let shown = false;
  const show = (): void => {
    if (shown) return;
    shown = true;
    cloudStore.setSyncStatus('syncing');
    cloudStore.setLastError(null);
  };
  if (!opts.quiet) show();
  /** 没写任何东西就结束：状态若已亮起「同步中」要收回去 */
  const endIdle = (): ReconcileResult => {
    if (shown) cloudStore.setSyncStatus('idle');
    return res;
  };

  try {
    let snap = await fetchCloudSnapshot('ids');
    const book: SyncBook = loadBook(userId, readSyncOwner());
    /** 这台设备按新办法和云端对过账（至少有一张表的基线） */
    const bookKnown = Object.keys(book.base).length > 0;
    /**
     * 这台设备确实和这个账号同步成过（账号归属记着是它，而且有账：新账本的基线，或从旧版接过来的版本号）。
     * 只有在这种时候才敢自己选边、自己合——不然两边可能是两份不相干的数据（刚换手机登录、刚导入了备份）。
     */
    const acquainted = opts.combine === true || (readSyncOwner() === userId && (bookKnown || Object.keys(book.seen).length > 0));
    // 只拉不推（追平）需要基线才分得清谁新：还没对过账就等第一次完整同步
    if (!opts.push && !bookKnown) return endIdle();

    const { skipSet, includeApiKey } = await readPolicy();
    const keys = SYNC_TABLES.filter(k => !skipSet.has(k));
    const versionSame = (k: string): boolean => {
      const t = snap.tables.get(k);
      return !!t?.exists && !!t.version && book.seen[k] === t.version;
    };
    const readLocal = async (k: string): Promise<Row[]> => {
      if (k !== 'attributes') return stripForCloud(k, (await db.table(k).toArray()) as Row[], includeApiKey);
      // 点数带上「其中多少是记录加的」：两张表要同一刻读，中间隔着用户记了一笔就对不上了
      const [attrs, acts] = await db.transaction('r', [db.attributes, db.activities], () => Promise.all([db.attributes.toArray(), db.activities.toArray()]));
      return countIn(stripForCloud(k, attrs as unknown as Row[], includeApiKey), acts as unknown as Row[]);
    };
    /** 这张表两边对齐到这一份了：先存底、再记账（账本等调用方 saveBook） */
    const settle = async (key: string, fp: string, rows: readonly Row[], version: string | undefined): Promise<void> => {
      await saveBase(key, fp, rows);
      settleTable(book, key, fp, rows.length, version);
    };

    // ① 要看云端内容的表：云端有、且（版本号变了 或 还没有基线）。版本没变又有基线的不用下载——云端还是基线那份
    const need = opts.force ? [] : keys.filter(k => !!snap.tables.get(k)?.exists && (opts.combine || !(versionSame(k) && book.base[k] !== undefined)));
    if (!opts.push && need.length === 0) return endIdle();   // 只拉、云端没动静：到此为止（本机的表都不用读）
    snap = await loadCloudRows(snap, need);

    // ② 逐表判定
    const tables = new Map<string, Looked>();
    let peer = false;
    /** 云端那些记录现在的样子（没下载 = 云端还是底那份）；说不出来返回 null */
    const cloudActs = async (): Promise<Row[] | null> => {
      const a = tables.get('activities');
      if (!a) return null;
      if (a.cloudRaw || a.absent) return a.cloudRaw ?? [];
      return a.localFp === book.base.activities ? a.local : loadBase('activities', book.base.activities);
    };
    /** 云端的行过一遍本机的上云口径；老版本写的点数行没带着「其中多少是记录加的」，拿云端那些记录补上 */
    const outward = async (key: string, rows: Row[]): Promise<Row[]> => {
      const out = stripForCloud(key, rows, includeApiKey);
      const acts = key === 'attributes' ? await cloudActs() : null;
      return acts ? countIn(out, acts, true) : out;
    };
    for (const key of keys) {
      const t = snap.tables.get(key);
      const exists = !!t?.exists;
      const local = await readLocal(key);
      // 云端那份也过一遍本机的上云口径再比：这台设备不传的字段（API Key、老版本推上去的记录天气…）不算差异
      const cloudRaw = exists && t!.rows ? await outward(key, t!.rows) : null;
      const localFp = fpOf(key, local, includeApiKey);
      const cloudFp = !exists ? null : cloudRaw ? fpOf(key, cloudRaw, includeApiKey) : undefined;
      // 第 38 批 gg 起设置的指纹不看连接三件套、点数的带上了「其中多少是记录加的」：旧账里的基线按旧口径对得上的换成新口径，
      // 不然升级后第一轮会误判成「改过」
      if ((key === 'settings' && !includeApiKey || key === 'attributes') && book.base[key] !== undefined) {
        const old = (rows: Row[]): string => fingerprintRows(key, rows.map(uncounted));
        if (book.base[key] === old(local)) book.base[key] = localFp;
        else if (cloudRaw && book.base[key] === old(cloudRaw)) book.base[key] = cloudFp as string;
      }
      let v: Verdict, alike = false;
      if (opts.force || !exists) v = local.length || (exists && opts.force) ? 'push' : 'same';
      else if (opts.combine) v = localFp === cloudFp ? 'same' : 'both';
      else {
        const same = versionSame(key);
        const at: JudgeInput = {
          local: localFp, cloud: cloudFp, base: book.base[key], pending: book.pending[key], versionUnchanged: same,
          canAutoSide: acquainted && book.seen[key] === undefined, localEmpty: !local.length, cloudEmpty: cloudRaw?.length === 0,
          adds: ADDS.has(key),
        };
        v = judge(at);
        alike = v === 'same' && movedAlike(at);
        // 版本号变了，而且不是本机那次没收到回执的写：这个账号有别的设备在写
        if (typeof cloudFp === 'string' && !same && t!.version && book.seen[key] !== undefined) {
          const pend = book.pending[key];
          if (pend === undefined || (cloudFp !== pend && cloudFp !== book.base[key])) peer = true;
        }
      }
      res.verdicts[key] = v;
      const version = exists ? t!.version : undefined;
      tables.set(key, {
        key, verdict: v, local, localFp, cloud: null, cloudRaw, cloudFp, base: null, version, cloudAt: stampMs(version),
        absent: !exists, alike, nCloud: !exists ? 0 : cloudRaw ? cloudRaw.length : book.rows[key] ?? 0,
      });
    }
    if (peer) book.peerAt = Date.now();

    if (!acquainted) {
      res.strangers = [...tables.values()].filter(x => x.verdict === 'both' && !DEVICE_DIVERGENT_TABLES.has(x.key)).map(x => x.key);
      if (res.strangers.length) {
        if (opts.push) noteReview(userId, { archives: true, guarded: [] });
        return endIdle();
      }
    }

    // ③ 两边都动过的（和被它们牵连的）逐条合
    const planned = new Map([...tables].filter(([k]) => !DEVICE_DIVERGENT_TABLES.has(k)));
    const side = (rowsOf: (x: Looked) => readonly Row[] | null): ArchiveInfo => archiveInfo(k => { const x = tables.get(k); return (x && rowsOf(x)) || []; }, keys);
    const main = !opts.combine ? undefined : side(x => x.cloudRaw).total > side(x => x.local).total ? 'cloud' as const : 'local' as const;
    const toMerge = opts.force ? new Set<string>() : tablesToMerge(planned, { keepAll: opts.keepAll, main });

    for (const x of tables.values()) {
      // 「一样」但两边各自动过、还要跟着别的表一起对：先别记账，等都写好了再记（中途被杀，下次还得知道当时是从哪份底动起的）
      if (x.verdict === 'same') { if (!(x.alike && toMerge.has(x.key))) await settle(x.key, x.localFp, x.local, x.version); }
      // 云端没被别处动过：它现在的样子就是基线（记下来，下一轮不用再下载；缩水保护也有行数可看）
      else if (x.verdict === 'push' && opts.push && !opts.force && typeof x.cloudFp === 'string') await settle(x.key, x.cloudFp, x.cloudRaw!, x.version);
    }
    saveBook(book);

    const cloudRowsOf = (key: string): Row[] => reviveRows(key, (key === 'attributes' ? tables.get(key)?.cloudRaw : snap.tables.get(key)?.rows) ?? []);
    let plans = new Map<string, RowsResult>();
    if (toMerge.size) {
      /** 两边上次对齐时的样子。只有一边动过的，没动的那边就是它：没存下来的时候（刚升级上来）也分得清谁删了什么 */
      const baseOf = async (x: Looked): Promise<Row[] | null> => {
        if (opts.combine || x.absent) return null;             // 云端没有这张表：分不出删没删，本机的都留
        if (x.verdict === 'pull' || (x.verdict === 'same' && !x.alike)) return x.local;
        if (x.verdict === 'push' && x.cloudRaw) return x.cloudRaw;
        const base = await loadBase(x.key, book.base[x.key]);
        // 上次写上去没等到回执、云端其实收到了：那份才是真正的底
        if (x.cloudRaw && book.pending[x.key] !== undefined) {
          const mine = await loadBase(x.key, book.pending[x.key]);
          if (mine && landed(x.key, base, mine, x.cloudRaw) !== false) return mine;
        }
        return base;
      };
      const lack: string[] = [];
      for (const k of toMerge) {
        const x = tables.get(k)!;
        if (x.cloudRaw) x.cloud = cloudRowsOf(k);
        else if (x.absent) x.cloud = [];
        const base = await baseOf(x);
        x.base = base && reviveRows(k, base);                // 牵连进来的表没下载，云端那份就是底：写回本机的日期得是 Date
        if (!x.cloud && !x.base) lack.push(k);               // 没下载过、又没有底：补下一份
      }
      if (lack.length) {
        const more = await loadCloudRows(snap, lack);
        for (const k of lack) {
          const x = tables.get(k)!, t = more.tables.get(k);
          if (!t?.rows) continue;
          x.cloudRaw = await outward(k, t.rows);
          x.cloud = reviveRows(k, k === 'attributes' ? x.cloudRaw : t.rows);
          if (x.verdict === 'push') x.base = x.cloud;          // 云端没动过：它就是底
          x.cloudFp = fpOf(k, x.cloudRaw, includeApiKey);
          x.nCloud = x.cloudRaw.length;
          x.version = t.version;
          x.cloudAt = stampMs(t.version);
        }
      }
      plans = planMerges(planned, { strip: (k, r) => forCompare(k, r, includeApiKey), keepAll: opts.keepAll, main });
    }

    // 缩水保护：一同步就会让某一边少掉一大截的先不动，等用户说是不是自己删的
    for (const x of tables.values()) {
      if (opts.force || opts.combine || opts.allowShrink?.has(x.key) || DEVICE_DIVERGENT_TABLES.has(x.key)) continue;
      const guard = (dir: GuardedTable['dir'], before: number, lost: number): boolean => {
        if (!shrinksTooMuch(before, before - lost, PROTECTED_TABLES.has(x.key))) return false;
        res.guarded.push({ key: x.key, dir, local: x.local.length, cloud: x.nCloud, lost });
        return true;
      };
      const r = plans.get(x.key);
      if (r) { if (!BATTLE_WORLD.has(x.key)) guard('pull', x.local.length, r.lostLocal) || guard('push', x.nCloud, r.lostCloud); }
      else if (x.verdict === 'push' && opts.push) guard('push', x.nCloud, x.nCloud - x.local.length);
      else if (x.verdict === 'pull') guard('pull', x.local.length, x.local.length - x.nCloud);
    }
    // 拦下来的那张牵着别的：记录没动，点数也先别动（不然选了「都留着」点数对不回来）；爬塔的几张一起停
    const held = new Set(res.guarded.map(g => g.key));
    if (held.has('activities')) held.add('attributes');
    if ([...BATTLE_WORLD].some(k => held.has(k))) BATTLE_WORLD.forEach(k => held.add(k));
    // 完整的一轮（推拉都做 / 以本机为准）才看全了所有表：这时更新「等用户定」的名单
    if (opts.push && (opts.pull || opts.force)) noteReview(userId, { archives: false, guarded: res.guarded });

    // ④ 写本机：拉下来的 + 合出来的。先把每张要写的行算好（还原日期、并回本机专属字段），再放进一个事务写
    /** 合完之后和云端不一样、得推上去的 */
    const ahead = new Set<string>();
    if (opts.pull) {
      const writes: LocalPlan[] = [];
      /** 写成之后记账：底 = 云端那份（并回本机专属的东西 / 合出来的若比它多，接着推上去） */
      const after = new Map<string, () => void>();
      /** 合完和本机现有的一样、不用写库的 */
      const asIs: string[] = [];
      const applied = new Set<string>();
      for (const x of tables.values()) {
        const r = plans.get(x.key);
        const divergent = DEVICE_DIVERGENT_TABLES.has(x.key);
        if (held.has(x.key) || !(r || x.verdict === 'pull' || (divergent && x.verdict === 'both'))) continue;
        const localized = await localizeCloudRows(x.key, r ? r.rows : cloudRowsOf(x.key));
        if (!localized) continue;                              // 云端 settings 是空数组：不拿它盖本机
        show();
        const mine = stripForCloud(x.key, localized, includeApiKey);
        const fp = fpOf(x.key, mine, includeApiKey);
        // 底先存好（没下载过的表，云端还是账本里那份，不用动）；账等写库的事务一提交就记，中间不隔任何等待——
        // 落了库却没记上账的话，下次会把刚合进来的那份再加一遍。各设备各有各的行的表并进来就算对齐，不再推回去
        const mark = divergent && x.verdict === 'pull' ? { fp, rows: mine } : x.cloudRaw && typeof x.cloudFp === 'string' ? { fp: x.cloudFp, rows: x.cloudRaw } : null;
        if (mark) await saveBase(x.key, mark.fp, mark.rows);
        after.set(x.key, () => {
          if (r && fp !== (x.cloudFp ?? book.base[x.key])) ahead.add(x.key);
          if (mark) settleTable(book, x.key, mark.fp, mark.rows.length, x.version);
          if (countsTable(x.key)) res.down += countChanges(x.key, x.local, mine);
          applied.add(x.key);
        });
        // 和本机现有的一样（差的只是不上云 / 不参与比较的字段，或者本机那份本来就全）：不用写库
        if (fp === x.localFp) { asIs.push(x.key); continue; }
        writes.push({
          key: x.key as SyncKey, rows: localized, together: !!r,
          // 判定之后、写库之前这张表又被改了（用户正好在操作）：先不写，下一轮再判
          unchanged: cur => {
            const now = fpOf(x.key, stripForCloud(x.key, cur, includeApiKey), includeApiKey);
            return now === (x.key === 'attributes' ? fpOf(x.key, x.local.map(uncounted), includeApiKey) : x.localFp);
          },
        });
      }
      const written = await writePlansLocally(writes, async done => {
        // 一起合的几张里有哪张正好又被改了、没写成：不用写的那几张也别算数，下一轮重新对着算
        const torn = writes.some(w => w.together && !done.includes(w.key));
        for (const k of [...asIs.filter(x => !(torn && plans.has(x))), ...done]) after.get(k)?.();
        saveBook(book);
        const kept = [...plans].filter(([k]) => applied.has(k)).flatMap(([, r]) => r.kept);
        res.kept = kept.length;
        await noteSync({ up: 0, down: res.down, kept });
      });
      res.pulled.push(...written);
      res.merged.push(...[...plans.keys()].filter(k => applied.has(k)));
      if (written.length) console.log('[velvet-sync] pulled', written.join(','));
    }

    // ⑤ 推：只有本机变了的表，和合完之后比云端多的表
    if (opts.push) {
      let pushKeys = [...tables.values()].filter(x => !held.has(x.key) && (plans.has(x.key) ? ahead.has(x.key) : x.verdict === 'push')).map(x => x.key);
      // 从看版本到现在（下载、合并、重载内存态）可能过了好几秒：别的设备要是正好也写了，直接推就把它的盖掉了
      if (pushKeys.length && !opts.force) {
        const now = await fetchCloudSnapshot('ids');
        const moved = (k: string): boolean => (now.tables.get(k)?.version ?? '') !== (snap.tables.get(k)?.version ?? '');
        // 说同一件事的几张（记录和点数、爬塔那一套）一张被抢先，整组都等下一轮
        const kin = (k: string): readonly string[] => (POINT_PAIR.includes(k) ? POINT_PAIR : BATTLE_WORLD.has(k) ? [...BATTLE_WORLD] : [k]);
        res.beaten = pushKeys.filter(k => kin(k).some(moved));
        if (res.beaten.length) pushKeys = pushKeys.filter(k => !res.beaten.includes(k));
        snap = { ...snap, meta: now.meta, metaId: now.metaId };
      }
      const meta: CloudMeta = { ...snap.meta, chunks: { ...(snap.meta.chunks ?? {}) } };
      const chunksBefore = JSON.stringify(meta.chunks ?? {});
      const del = async (id: string) => { try { await client.collection('user_data').delete(id, { requestKey: null }); } catch (e) { console.warn('[velvet-sync] push: delete failed', id, e); } };
      /** 写一张表：小表整条记录；大表切片（key#1..n）并登记到 _meta，同时清掉另一种形态的残留。返回写完后这张表的版本 */
      const writeTable = async (key: string, rows: Row[]): Promise<{ version: string; chunked: boolean }> => {
        const cur = snap.tables.get(key);
        if (jsonBytes(rows) <= CHUNK_THRESHOLD_BYTES) {
          // 直接传数组：SDK 会用 JSON.stringify 序列化请求体（Date → ISO），PocketBase 的 JSON 字段存为原生数组。
          // 不要先 JSON.stringify 成字符串再传 —— 那会被 PB 解析两次，行为不一致。
          const r = cur?.plainId
            ? await client.collection('user_data').update(cur.plainId, { value: rows }, { requestKey: null })
            : await client.collection('user_data').create({ user: userId, key, value: rows }, { requestKey: null });
          for (const id of cur?.chunkIds.values() ?? []) await del(id);
          if (meta.chunks) delete meta.chunks[key];
          return { version: (r.updated as string) || (r.created as string) || '', chunked: false };
        }
        const parts = splitRows(rows, CHUNK_TARGET_BYTES);
        const at = new Date().toISOString();
        for (let i = 0; i < parts.length; i++) {
          const idx = i + 1;
          const id = cur?.chunkIds.get(idx);
          if (id) await client.collection('user_data').update(id, { value: parts[i] }, { requestKey: null });
          else await client.collection('user_data').create({ user: userId, key: `${key}#${idx}`, value: parts[i] }, { requestKey: null });
        }
        for (const [idx, id] of cur?.chunkIds ?? []) if (idx > parts.length) await del(id);
        if (cur?.plainId) await del(cur.plainId);
        meta.chunks = { ...(meta.chunks ?? {}), [key]: { n: parts.length, at } };
        return { version: at, chunked: true };
      };

      // 用户选择不上传的表：云端若还留着**上次开着开关时**推上去的那份（整表或分片），就顺手删掉——
      // 否则「关掉开关」只是停止继续上传，历史数据永远躺在服务器上，
      // 与同步隐私面板给用户的承诺（这类数据不出本机）对不上（FS7 审查）。
      for (const key of SYNC_TABLES) {
        if (!skipSet.has(key)) continue;
        const cur = snap.tables.get(key);
        if (cur?.plainId) await del(cur.plainId);
        for (const id of cur?.chunkIds.values() ?? []) await del(id);
        if (meta.chunks) delete meta.chunks[key];
        dropTable(book, key);
      }

      /** 没传上去的表：一张表失败不中断后面的（以前第一张出错整轮就停，后面的表永远传不上去） */
      const failed: Array<{ key: string; why: string }> = [];
      /** 分片表：要等 _meta 登记成功才算数（别的设备靠它才读得到新分片） */
      const deferred: Array<{ key: string; fp: string; rows: Row[]; version: string }> = [];
      if (pushKeys.length) show();
      for (const key of pushKeys) {
        // 记录没传上去，点数也先不传：点数里的底数是跟着「删掉了哪几条」变的，先到了别的设备会多算一份
        if (key === 'attributes' && failed.some(f => f.key === 'activities')) continue;
        // 重新读一遍：上面拉完会重载本机状态，派生出来的改动要一起带上；记账记的是真正写上去的那一份
        const rows = await readLocal(key);
        const fp = fpOf(key, rows, includeApiKey);
        // 「上去几条」：和云端原来那份比（没有它的底就不数）
        const was = !countsTable(key) ? null : tables.get(key)?.cloudFp === null ? [] : await loadBase(key, book.base[key]);
        // 写前登记：这一写的回执要是丢了 / 进程在这儿被杀，下次看到云端是这份内容，就知道是自己写的
        await saveBase(key, fp, rows);
        book.pending[key] = fp;
        saveBook(book);
        markBusy();
        try {
          const w = await writeTable(key, rows);
          if (w.chunked) deferred.push({ key, fp, rows, version: w.version });
          else {
            await settle(key, fp, rows, w.version);
            saveBook(book);
          }
          res.pushed.push(key);
          if (was) res.up += countChanges(key, was, rows);
        } catch (e) {
          const st = (e as { status?: number })?.status;
          // 服务器明说没收：登记作废（整表写的才算数；分片可能已经写进去几片）
          if (st && st >= 400 && !snap.tables.get(key)?.chunkIds.size) { delete book.pending[key]; saveBook(book); }
          // 紧急修复 #4：把服务器的话带出来（PB 的 400 会说是哪个字段、为什么），别只剩一个数字
          const resp = (e as { response?: { message?: string; data?: Record<string, { message?: string }> } })?.response;
          const fieldMsg = resp?.data ? Object.entries(resp.data).map(([f, d]) => `${f}：${d?.message ?? ''}`).filter(Boolean).join('；') : '';
          const detail = [resp?.message, fieldMsg].filter(Boolean).join(' ').slice(0, 160);
          failed.push({ key, why: st === 413 ? '太大（超过服务器单次请求上限）' : st ? `服务器回 ${st}${detail ? `：${detail}` : ''}` : '网络错误' });
          console.warn('[velvet-sync] push: table failed, continuing', key, e);
        }
      }
      // _meta：格式版本 + 分片登记。只在需要时写（还没有 / 版本不对 / 分片登记变了）；分片表要靠它才读得到，写不成就当那几张没成
      const metaDirty = !snap.metaId || snap.meta.schema !== SYNC_SCHEMA || JSON.stringify(meta.chunks ?? {}) !== chunksBefore;
      if (metaDirty) {
        try {
          const metaValue = { schema: SYNC_SCHEMA, chunks: meta.chunks ?? {} };
          if (snap.metaId) await client.collection('user_data').update(snap.metaId, { value: metaValue }, { requestKey: null });
          else await client.collection('user_data').create({ user: userId, key: META_KEY, value: metaValue }, { requestKey: null });
          for (const d of deferred) await settle(d.key, d.fp, d.rows, d.version);
        } catch (e) {
          failed.push({ key: '_meta', why: '登记分片失败' });
          console.warn('[velvet-sync] push: meta failed', e);
        }
      }
      saveBook(book);
      await noteSync({ up: res.up, down: 0, kept: [] });
      if (res.pushed.length) console.log('[velvet-sync] pushed', res.pushed.join(','));

      // 「公开档案」（等级 / 昵称 / 五维 / 名片 / 头像，在线同伴和好友页查的是 users 表这份）是从这些表里算出来的：
      // 这一轮往云端写了表、或用户选了「以本机为准」才跟着推一次；什么都没变就不发
      if (res.pushed.length || opts.force) await pushUserProfile();

      if (failed.length) {
        // 传上去的表已经在云端、账也记了；没传上去的报出来，让用户知道哪几张还留在本机（下次再推）
        throw new Error(`这几样没有传上去：${failed.map(f => `${f.key === '_meta' ? '分片登记' : tableLabel(f.key)}（${f.why}）`).join('、')}`);
      }
    }

    await pruneBases(book.base, book.pending);
    saveSyncOwner(userId);
    if (shown) {
      const now = new Date();
      saveLastSync(now);
      cloudStore.setLastSyncAt(now);
      cloudStore.setSyncStatus('success');
    }
    return res;
  } catch (err) {
    if (shown) {
      cloudStore.setSyncStatus('error');
      cloudStore.setLastError(err instanceof Error ? err.message : '同步失败');
    }
    throw err;
  }
}

/** 全量拉取：用云端数据覆盖本地 Dexie，然后刷新 Zustand 状态。同一时间只跑一件（见 runExclusive） @copy */
export const pullAll = (): Promise<void> => runExclusive('拉取', pullAllInner);

/**
 * 云端行 → 可以写进本机的行：把「只留本机」的东西并回去。
 *   · settings：云端没带的 API Key（及其连接三件套）、背景图、天气、按设备生效的同步开关、簿记字段，用本机的
 *   · navigatorMemos：召回簿记（用过几次 / 上次想起）取两边大的
 *   · confidants：自定义头像、对方头像裁图，按 id 并回
 *   · callingCards：24 小时终端卡只存本机，云端没有，并回去
 *   · dailyDivinations：云端没有今天这一张时保留本地那张（每日一抽不可逆，丢了等于可以重抽）
 * 返回 null = 这张表跳过（云端 settings 是空数组：覆盖会把本地设置抹掉）。
 * 云端的行写进本机之前都走这里。
 */
export async function localizeCloudRows(key: string, rows: Row[]): Promise<Row[] | null> {
  if (key === 'settings' && rows.length === 0) {
    console.warn('[velvet-sync] pull: 云端 settings 为空数组，跳过覆盖以保护本地设置');
    return null;
  }
  let toWrite = rows;
  if (key === 'confidants') {
    const local = await db.confidants.toArray();
    const avatarById = new Map(local.filter(c => typeof c.customAvatarDataUrl === 'string' && c.customAvatarDataUrl).map(c => [c.id, c.customAvatarDataUrl as string]));
    const faceById = new Map(local.filter(c => typeof c.cardFaceDataUrl === 'string' && c.cardFaceDataUrl).map(c => [c.id, c.cardFaceDataUrl as string]));
    const faceSrcById = new Map(local.filter(c => typeof c.cardFaceSourceUrl === 'string' && c.cardFaceSourceUrl).map(c => [c.id, c.cardFaceSourceUrl as string]));
    toWrite = toWrite.map(r => {
      const id = r?.id as string | undefined;
      if (!r || !id) return r;
      let next = r;
      if (avatarById.has(id)) next = { ...next, customAvatarDataUrl: avatarById.get(id) };
      if (faceById.has(id)) next = { ...next, cardFaceDataUrl: faceById.get(id) };
      if (faceSrcById.has(id)) next = { ...next, cardFaceSourceUrl: faceSrcById.get(id) };
      return next;
    });
  }
  if (key === 'activities') {
    // 云端不存记录天气（见 stripForCloud）：本机原来有的按 id 补回来
    const local = await db.activities.toArray();
    const wById = new Map(local.filter(a => !!a.weather).map(a => [a.id, a.weather]));
    if (wById.size) {
      toWrite = toWrite.map(r => {
        const id = r?.id as string | undefined;
        if (!r || !id || r.weather || !wById.has(id)) return r;
        return { ...r, weather: wById.get(id) };
      });
    }
  }
  if (key === 'navigatorSessions') {
    // 会话行按（日期, 人格）对齐（第 31 批）：每台设备每天各建各的一行、id 不同，本机那行挂着本机的聊天原文——
    // 本机有的那天一律留本机那行（只把云端多出来的摘要 / 开口标记补进去），本机没有的那天才用云端的
    const local = (await db.navigatorSessions.toArray()) as unknown as Row[];
    const cloudByPair = new Map<string, Row>();
    for (const r of toWrite) if (r && !cloudByPair.has(sessionPairKey(r))) cloudByPair.set(sessionPairKey(r), r);
    const pairs = new Set<string>();
    const ids = new Set<string>();
    const merged: Row[] = [];
    for (const l of local) {
      const c = cloudByPair.get(sessionPairKey(l));
      merged.push(c ? mergeSessionRows(l, c) : l);
      pairs.add(sessionPairKey(l));
      ids.add(String(l.id));
    }
    for (const c of toWrite) {
      if (!c || pairs.has(sessionPairKey(c)) || ids.has(String(c.id))) continue;
      merged.push(c);
      pairs.add(sessionPairKey(c));
      ids.add(String(c.id));
    }
    toWrite = merged;
  }
  if (key === 'navigatorMemos') {
    // 召回簿记每台设备各记各的、也不参与「两边一不一样」的比较（第 38 批 i）：同一条记忆取两边大的，
    // 不让一次拉取把本机记的次数冲回去
    const local = (await db.table('navigatorMemos').toArray()) as Row[];
    if (local.length) {
      const byId = new Map(local.map(r => [String(r.id), r]));
      toWrite = toWrite.map(r => {
        const mine = r ? byId.get(String(r.id)) : undefined;
        return mine ? mergeMemoBookkeeping(r, mine) : r;
      });
    }
  }
  if (key === 'summaries') {
    // 云端不存追问上下文（见 stripForCloud）：本机原来有的补回来，追问功能不因一次拉取而失效
    const local = await db.summaries.toArray();
    const rcById = new Map(local.filter(s => !!s.reqContext).map(s => [s.id, s.reqContext]));
    toWrite = toWrite.map(r => {
      const id = r?.id as string | undefined;
      if (!r || !id || r.reqContext || !rcById.has(id)) return r;
      return { ...r, reqContext: rcById.get(id) };
    });
  }
  if (key === 'callingCards') {
    const terminal = (await db.callingCards.toArray()).filter(c => !!(c as { terminal?: unknown }).terminal) as unknown as Row[];
    if (terminal.length) {
      const ids = new Set(toWrite.map(r => r?.id));
      toWrite = [...toWrite, ...terminal.filter(c => !ids.has(c.id))];
    }
  }
  if (key === 'dailyDivinations') {
    const today = toLocalDateKey();
    // 取**最早**的那一张，与 store 的 loadDailyDivination 同口径：同一天可能存着两行（原抽 + 重抽）
    const sameDay = await db.dailyDivinations.where('date').equals(today).toArray();
    const localToday = sameDay.length
      ? sameDay.reduce((x, y) => (new Date(x.createdAt).getTime() <= new Date(y.createdAt).getTime() ? x : y))
      : undefined;
    if (localToday && !toWrite.some(r => r && r.date === today)) {
      const fb = localToday as unknown as Row;
      // 先剔掉同 id 的再追加：同一事务里主键重复会让整张表回滚
      toWrite = [...toWrite.filter(r => !(r && r.id === fb.id)), fb];
      console.warn('[velvet-sync] pull: 云端没有今日塔罗，保留本地这一张（避免可重抽）');
    }
  }
  if (key === 'skills') {
    // 赐福（第 22 批）：本机删过（设置里有标记）就不让云端那行回来；本机开关得更新就用本机那行；
    // 云端没有、本机有（老云端快照 / 还没推过）保留本机的——标记不在时才保留
    const [localSettings] = await db.settings.toArray();
    const removedAt = (localSettings as unknown as Row | undefined)?.blessingRemovedAt;
    const isBlessing = (r: Row | undefined): boolean => !!r && String(r.id ?? '').startsWith('blessing_');
    const localSkills = (await db.skills.toArray()) as unknown as Row[];
    const localById = new Map(localSkills.map(r => [String(r.id), r]));
    const at = (v: unknown): number => { const t = v ? new Date(v as string | number | Date).getTime() : 0; return isNaN(t) ? 0 : t; };
    toWrite = toWrite
      .filter(r => !(removedAt && isBlessing(r)))
      .map(r => {
        if (!isBlessing(r)) return r;
        const mine = localById.get(String(r.id));
        return mine && at(mine.updatedAt) > at(r.updatedAt) ? mine : r;
      });
    if (!removedAt) {
      for (const mine of localSkills) {
        if (isBlessing(mine) && !toWrite.some(r => r && r.id === mine.id)) toWrite.push(mine);
      }
    }
  }
  if (key === 'settings') {
    const local = await db.settings.toArray();
    if (local.length > 0) {
      const ov = local[0] as unknown as Row;
      toWrite = toWrite.map((r, idx) => {
        if (idx !== 0 || !r) return r;
        const merged: Row = { ...r };
        // 赐福「删过了」的标记（第 22 批）：本机有就不能被云端的空值冲掉
        if (ov.blessingRemovedAt && !merged.blessingRemovedAt) merged.blessingRemovedAt = ov.blessingRemovedAt;
        // API Key：云端没带才回填（云端有值就尊重它，允许多设备同步）
        if (!merged.summaryApiKey && ov.summaryApiKey) merged.summaryApiKey = ov.summaryApiKey;
        if (!merged.openaiApiKey && ov.openaiApiKey) merged.openaiApiKey = ov.openaiApiKey;
        if (!merged.aiProfiles && ov.aiProfiles) merged.aiProfiles = ov.aiProfiles;
        // 连接三件套跟着 Key 走：这一次实际用的是本地 Key 时，provider / baseUrl / model 也用本地那套，否则错配
        if (!r.summaryApiKey && ov.summaryApiKey) {
          if (ov.summaryApiProvider) merged.summaryApiProvider = ov.summaryApiProvider;
          if (ov.summaryApiBaseUrl) merged.summaryApiBaseUrl = ov.summaryApiBaseUrl;
          if (ov.summaryModel) merged.summaryModel = ov.summaryModel;
        }
        // 背景图、天气：永远用本地（云端根本不存这几个字段）
        if (ov.backgroundImage) merged.backgroundImage = ov.backgroundImage;
        if (ov.backgroundOrientation) merged.backgroundOrientation = ov.backgroundOrientation;
        if (ov.weatherApiKey) merged.weatherApiKey = ov.weatherApiKey;
        if (ov.weatherApiHost) merged.weatherApiHost = ov.weatherApiHost;
        if (ov.weatherCity) merged.weatherCity = ov.weatherCity;
        // 按设备生效的同步开关：一律用本机的（本机没设过就删掉云端带来的，回到默认）
        for (const k of SETTINGS_DEVICE_KEYS) {
          if (ov[k] === undefined) delete merged[k]; else merged[k] = ov[k];
        }
        // 簿记字段（上次打开、当日计数、问候过没有…，第 38 批 i）：本机有值就留本机的——云端那份是别的设备的计数
        for (const k of SETTINGS_VOLATILE_KEYS) {
          if (ov[k] !== undefined) merged[k] = ov[k];
        }
        // 迁移盖的时间戳：两边都有就留本机的（值只是各自迁移的时刻）；云端没有的不补——
        // 那是没迁移过的设备推上来的数据，拉完要补跑迁移（见 writePlansLocally）
        for (const k of SETTINGS_PRESENCE_KEYS) {
          if (merged[k] && ov[k]) merged[k] = ov[k];
        }
        return merged;
      });
    }
  }
  return toWrite;
}

/**
 * 开机阶段（第 38 批 i）：loading = 冷启动正在把首屏要的本机数据读进内存（顺带跑 loadData 里的补种 / 清理）；idle = 平时。
 * 同步往本机写表要避开这一段（见 writePlansLocally）：读到一半时落库，内存里新旧各半，开机那几步拿旧对象整行写回去，
 * 刚拉下来的就被盖掉了。
 */
let bootPhase: 'idle' | 'loading' = 'idle';
let bootLoaded: Promise<void> = Promise.resolve();
let resolveBootLoaded: () => void = () => { /* 没在开机 */ };
/** 等开机读完的上限：开机万一卡住，别让同步的锁跟着一直占着 */
const BOOT_WAIT_MAX_MS = 15 * 1000;
/** 开机正在读本机数据就等它读完（有上限） */
const waitForBoot = async (): Promise<void> => {
  if (bootPhase !== 'loading') return;
  await Promise.race([bootLoaded, new Promise<void>(r => setTimeout(r, BOOT_WAIT_MAX_MS))]);
};

interface LocalPlan {
  key: SyncKey;
  rows: Row[];
  /** 写之前在事务里再看一眼本机这张表现在的行：返回 false = 判定之后又被改过，这张不写（自动拉取用；用户点的整体拉取不设） */
  unchanged?: (current: Row[]) => boolean;
  /** 逐条合出来的几张是互相对着算的（记录 ↔ 点数、爬塔那一套）：其中一张又被改过，就都不写，留给下一轮 */
  together?: boolean;
}

/**
 * 把算好的各表一次性写进本机（一个事务，任何一张失败整体回滚），再重载内存态。
 * 返回真正写了的表（带 unchanged 检查的可能被跳过）；一张都没写就不重载。
 * afterCommit：事务提交之后、重载之前立刻调（传真正写了的表）——调用方在这里记账。重载要读好几张表、跑开机清扫，
 * 手机上切到后台时常常就在这段时间被系统挂起 / 杀掉；账若等重载完再记，下次会把自己刚拉下来的东西当成「本机改过」。
 */
async function writePlansLocally(plans: LocalPlan[], afterCommit?: (written: SyncKey[]) => Promise<void>): Promise<SyncKey[]> {
  const written: SyncKey[] = [];
  if (!plans.length) { await afterCommit?.(written); return written; }
  // 冷启动正在读本机数据：等它读完再落库（见 bootPhase）。等完之后事务里照常复核（unchanged）：
  // 开机那几步动过的表这一轮不拉，留给下一轮判
  await waitForBoot();
  await db.transaction('rw', plans.map(p => db.table(p.key)), async () => {
    const stale = new Set<LocalPlan>();
    for (const p of plans) if (p.unchanged && !p.unchanged((await db.table(p.key).toArray()) as Row[])) stale.add(p);
    const torn = [...stale].some(p => p.together);
    for (const p of plans) {
      if (stale.has(p) || (torn && p.together)) continue;
      const table = db.table(p.key);
      await table.clear();
      if (p.rows.length) await table.bulkAdd(p.rows.map(uncounted) as never[]);
      written.push(p.key);
    }
  });
  await afterCommit?.(written);
  if (!written.length) return written;
  // 等在开机闸后面的开机维护：云端数据落库了，这一趟别在旧的内存态上动手，下面的重载里会重跑（见 utils/bootGate）
  openBootGate(true);
  await reloadStores(written, { migrate: true });
  return written;
}

// @copy
const pullAllInner = async (): Promise<void> => {
  const cloudStore = useCloudStore.getState();
  if (!pb || !pb.authStore.isValid) throw new Error('未登录');
  const userId = getUserId();
  if (!userId) throw new Error('用户信息缺失（请退出重新登录）');

  cloudStore.setSyncStatus('syncing');
  cloudStore.setLastError(null);
  try {
    const snap = await fetchCloudSnapshot('full');
    console.log('[velvet-sync] pull: fetched', snap.tables.size, 'cloud tables');

    const { skipSet, includeApiKey } = await readPolicy();
    const book = loadBook(userId, readSyncOwner());
    let totalRowsWritten = 0;
    /**
     * 两段式：先把每张表要写的行算好（解析、还原日期、本机专属字段回填），
     * 最后放进**一个**事务写。任何一张失败整体回滚，本地维持拉取前的样子。
     */
    const plans: LocalPlan[] = [];
    /** 拉完之后的账：云端这一刻的样子就是新的基线（并回本机专属的东西之后若比它多，下一轮同步会认出来推上去） */
    const settled: Array<{ key: string; fp: string; n: number; version: string }> = [];
    for (const key of SYNC_TABLES) {
      if (skipSet.has(key)) continue; // 用户选择不从云端覆盖该表
      const t = snap.tables.get(key);
      // 云端没有这张表（从没推过 / 只剩没登记的分片）：保留本地，账本里也不留它——下一轮同步会把本机这张推上去
      if (!t || !t.exists || !t.rows) { dropTable(book, key); continue; }
      const acts = key === 'attributes' ? snap.tables.get('activities')?.rows : null;
      const rows = reviveRows(key, acts ? alignPoints(t.rows, acts, (snap.tables.get('settings')?.rows?.[0] as Row | undefined)?.levelThresholds) : t.rows);
      const toWrite = await localizeCloudRows(key, rows);
      if (!toWrite) continue;
      plans.push({ key, rows: toWrite });
      totalRowsWritten += rows.length;
      const cr = acts ? countIn(stripForCloud(key, t.rows, includeApiKey), acts, true) : stripForCloud(key, t.rows, includeApiKey);
      const fp = fpOf(key, cr, includeApiKey);
      await saveBase(key, fp, cr);
      settled.push({ key, fp, n: cr.length, version: t.version });
    }
    await writePlansLocally(plans, async () => {
      for (const s of settled) settleTable(book, s.key, s.fp, s.n, s.version);
      saveBook(book);
      saveSyncOwner(userId);
    });
    await pruneBases(book.base);
    console.log('[velvet-sync] pull: rewrote', plans.length, 'tables,', totalRowsWritten, 'total rows');

    noteReview(userId, NO_REVIEW);
    const now = new Date();
    saveLastSync(now);
    cloudStore.setLastSyncAt(now);
    cloudStore.setSyncStatus('success');
  } catch (err) {
    cloudStore.setSyncStatus('error');
    cloudStore.setLastError(err instanceof Error ? err.message : '拉取失败');
    throw err;
  }
};

// ── 要用户选的三件事：两份档案怎么放 / 一下少了很多是不是自己删的 / 这台是空的要不要拿回来 ──────────

/** 两边各是一份什么样的档案（名字、多少条、最近一次动静）。读不到就抛错——界面上写「没读到」，不能写成 0 */
export const compareArchives = async (): Promise<{ local: ArchiveInfo; cloud: ArchiveInfo }> => {
  const snap = await fetchCloudSnapshot('full');
  const { skipSet, includeApiKey } = await readPolicy();
  const keys = SYNC_TABLES.filter(k => !skipSet.has(k));
  const mine = new Map<string, Row[]>();
  for (const k of keys) mine.set(k, stripForCloud(k, (await db.table(k).toArray()) as Row[], includeApiKey));
  return {
    local: archiveInfo(k => mine.get(k) ?? [], keys),
    cloud: archiveInfo(k => { const t = snap.tables.get(k); return t?.exists ? stripForCloud(k, t.rows ?? [], includeApiKey) : []; }, keys),
  };
};

/** 两份档案怎么放：both = 合成一份（两边的记录都留）；local / cloud = 只留一边的，另一边被盖掉 */
export const settleArchives = async (keep: 'both' | 'local' | 'cloud'): Promise<ReconcileResult | null> => {
  if (keep === 'cloud') { await pullAll(); return null; }
  if (keep === 'both') return finish('user', await reconcile({ push: true, pull: true, combine: true }));
  const r = await pushAll();
  saveLastAutoSync(new Date());
  return r;
};

/** 一下少了很多的那几张：keep = 少的补回来，两边新记的也都在；drop = 是用户自己删的，照着删 */
export const settleGuarded = async (choice: 'keep' | 'drop', tables: readonly string[]): Promise<ReconcileResult> => {
  const set = new Set(tables);
  // 选完之后又冒出别的一截（刚好另一台也在动）：finish 里接着问，不悄悄放过
  return finish('user', await reconcile({ push: true, pull: true, ...(choice === 'keep' ? { keepAll: set } : { allowShrink: set }) }));
};

/** 一轮之后还剩下要用户定的：弹出来 */
function askLeftovers(r: ReconcileResult): void {
  if (r.strangers.length) useCloudStore.getState().setAsk({ kind: 'archives' });
  else if (r.guarded.length) useCloudStore.getState().setAsk({ kind: 'guard', tables: r.guarded });
}
const asksUser = (r: ReconcileResult): boolean => r.strangers.length > 0 || r.guarded.length > 0;
/** 合好了在底下说一声（见 components/sync/SyncHost）；还有要问的就直接问，不说 */
function finish(by: SyncNews['by'], r: ReconcileResult): ReconcileResult {
  if (asksUser(r)) askLeftovers(r);
  else useCloudStore.getState().setNews({ by, up: r.up, down: r.down, kept: r.kept, moved: r.pushed.length + r.pulled.length > 0 });
  return r;
}

/** 两份档案：弹出来让用户选怎么放。关掉了也记着，账号页一直能点开 */
function askArchives(me: string): void {
  noteReview(me, { archives: true, guarded: [] });
  useCloudStore.getState().setAsk({ kind: 'archives' });
}

/** 本机没有档案（清空过 / 新装还没建档）而云端有：不自动拉回来，也不拿空的去盖云端。返回 true = 这一轮不用再同步了 @copy */
async function askIfEmpty(): Promise<boolean> {
  if (await hasLocalData()) return false;
  const cloud = await hasCloudData();
  if (cloud === null) throw new Error('连不上云端，稍后再试');
  if (cloud) useCloudStore.getState().setAsk({ kind: 'restore' });
  return true;
}

export type LoginSyncResult = 'pulled' | 'pushed' | 'synced' | 'ask' | 'skip';

/**
 * 手动「立即同步」：各自的改动自动合到一起；一下少了很多的、两份档案的，弹出来让用户定。
 * 返回 null = 没有同步（弹出来让用户选了：本机没有档案，或本机这份数据是另一个账号的）。
 * @copy
 */
export const syncNow = async (): Promise<ReconcileResult | null> => {
  const owner = readSyncOwner();
  const me = getUserId();
  // 本机这份数据上次是和另一个账号同步的：不自动合，让用户选怎么放
  if (owner && me && owner !== me) { askArchives(me); return null; }
  try {
    if (await askIfEmpty()) return null;
  } catch (e) {
    // 连云端有什么都查不到：亮出来，别让按钮点了没反应
    const cloudStore = useCloudStore.getState();
    cloudStore.setSyncStatus('error');
    cloudStore.setLastError(e instanceof Error ? e.message : '同步失败');
    throw e;
  }
  return finish('user', await reconcile({ push: true, pull: true }));
};

/**
 * 登录成功后调用，根据本地 / 云端数据情况决定：
 *  - 两边都没数据   → skip
 *  - 只有本地有数据 → 推送（新账号首次使用）；但本机这份上次是和另一个账号同步的 → ask，不自动推进新账号
 *  - 只有云端有数据 → 拉取（换设备登录）
 *  - 两边都有数据   → 同一个账号回来就照常同步（两边都改过的自己合）；两边其实一样也直接过；
 *    换了账号、或这台设备从没和这个账号对过账且内容不一样 → ask（弹「两份档案」让用户选怎么放）
 * @copy
 */
export const syncOnLogin = async (): Promise<LoginSyncResult> => {
  const cloudStore = useCloudStore.getState();
  const [local, cloud] = await Promise.all([hasLocalData(), hasCloudData()]);
  if (cloud === null) {
    // 查不到云端有没有数据：不能当成「没有」去推送（弱网下会把云端那份抹掉）。报出来，让用户稍后手动同步
    cloudStore.setLastError('连不上云端，先不同步；网络好了再到账号页手动同步');
    throw new Error('连不上云端，稍后再试');
  }
  if (!local && !cloud) return 'skip';
  const owner = readSyncOwner();
  const me = getUserId();
  if (!local) {
    await pullAll();
    // 新设备登录、云端已经有数据：这个账号有别的设备在用（或刚用过）——从这一刻起同步勤一点、开机先追平
    if (me) {
      const book = loadBook(me, readSyncOwner());
      book.peerAt = Date.now();
      saveBook(book);
    }
    return 'pulled';
  }
  if (owner && me && owner !== me) { askArchives(me); return 'ask'; }
  /** 这台设备以前就是和这个账号同步的 */
  const known = !!owner && owner === me;
  try {
    const r = await reconcile({ push: true, pull: true, quiet: !known });
    if (asksUser(r)) { askLeftovers(r); return 'ask'; }
    return r.pulled.length && r.pushed.length ? 'synced' : r.pulled.length ? 'pulled' : r.pushed.length ? 'pushed' : 'skip';
  } catch (e) {
    if (known || !cloud) {
      // 同一个账号回来（或云端还是空的），只是这一次没同步成（网络抖了、某张表没传上去、云端是更新版本写的…）：
      // 不是「留哪边」的问题——把错误亮出来，之后的自动 / 手动同步会接着做
      cloudStore.setSyncStatus('error');
      cloudStore.setLastError(e instanceof Error ? e.message : '同步失败');
      throw e;
    }
    // 没和这个账号对过账、探路又没走通：让用户自己选
    console.warn('[velvet-sync] login reconcile failed, asking the user', e);
    if (me) askArchives(me);
    return 'ask';
  }
};

/** 自动同步遇到要用户定的事：24 小时内只提一次（别每次退后台都弹） */
const promptDue = (): boolean => {
  try {
    const last = Number(localStorage.getItem(SYNC_PROMPT_KEY) || 0);
    return !(last > 0 && Date.now() - last < SYNC_PROMPT_INTERVAL_MS);
  } catch { return true; }
};
const markPrompted = (): void => {
  try { localStorage.setItem(SYNC_PROMPT_KEY, String(Date.now())); } catch { /* ignore */ }
};

/**
 * 后台自动同步（切到后台 / 页面关闭时调用）。
 *  - 节流：只有这台设备在用时每 24 小时至多一次；这个账号最近有别的设备在写时每 30 分钟至多一次
 *  - 只本机变了的推、只云端变了的拉、两边都动过的逐条合，都不问
 *  - 一次同步会让某张表少一大截 / 两份没对过账的档案：不动，交给用户（24 小时内只提一次）；别的表照常同步
 *  - 本机没有档案（清空过）而云端有：不自动拉回来，也不拿空的去盖云端，问一句
 * 失败不抛出，仅更新 syncStatus。
 */
export const trySyncInBackground = async (): Promise<void> => {
  if (!pb || !pb.authStore.isValid) return;
  if (isSyncInFlight() || busyElsewhere()) return; // 用户正在手动推 / 拉、或另一个窗口正在同步：别插队
  const me = getUserId();
  if (!me) return;
  // 节流
  const interval = hasRecentPeer({ peerAt: readPeerAt(me) }) ? AUTO_SYNC_INTERVAL_PEER_MS : AUTO_SYNC_INTERVAL_MS;
  const last = readLastAutoSync();
  if (last && Date.now() - last.getTime() < interval) return;
  // 退避：上次失败后按 30 分钟 × 2^(n-1) 等（封顶 24 小时），不再每次退后台都重来
  const fail = readAutoSyncFail();
  if (fail && Date.now() - fail.at < Math.min(AUTO_SYNC_INTERVAL_MS, AUTO_SYNC_BACKOFF_BASE_MS * 2 ** Math.max(0, fail.n - 1))) return;
  // 本机这份数据上次是和另一个账号同步的（换号登录后还没选怎么办）：后台不替用户做主
  const owner = readSyncOwner();
  if (owner && owner !== me) return;

  try {
    if (!(await hasLocalData())) {
      if (promptDue() && await hasCloudData()) {
        useCloudStore.getState().setAsk({ kind: 'restore' });
        markPrompted();
      }
      saveLastAutoSync(new Date());
      return;
    }
    const r = await reconcile({ push: true, pull: true });
    saveLastAutoSync(new Date());
    clearAutoSyncFail();
    if (asksUser(r) && promptDue()) {
      markPrompted();
      askLeftovers(r);
    }
  } catch {
    noteAutoSyncFail(); // 已由 reconcileInner 内部 setLastError 记录，静默不扰民
  }
};

/**
 * 这会儿该不该去看一眼云端（追平的前置条件 + 节流）。不发请求、不读库。
 * fresh = 冷启动 / 跨日回前台：有别的设备在用时只防抖一分钟；只有这一台在用的照旧一小时一次。recheck 不受节流。
 */
function catchUpDue(me: string, opts: { recheck?: boolean; fresh?: boolean }): boolean {
  if (!pb || !pb.authStore.isValid || isSyncInFlight() || busyElsewhere()) return false;
  // 这台设备还没和这个账号对过账：交给登录流程 / 手动同步
  if (readSyncOwner() !== me) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  if (opts.recheck) return true;
  const peer = hasRecentPeer({ peerAt: readPeerAt(me) });
  const interval = peer ? (opts.fresh ? CATCH_UP_FRESH_GAP_MS : CATCH_UP_INTERVAL_PEER_MS) : CATCH_UP_INTERVAL_MS;
  let last = 0;
  try { last = Number(localStorage.getItem(LAST_CATCH_UP_KEY) || 0); } catch { /* ignore */ }
  return !(last > 0 && Date.now() - last < interval);
}

let catchUpRecheck: ReturnType<typeof setTimeout> | null = null;

/**
 * 追平（启动之后 / 切回前台时调用，第 38 批 i）：看一眼云端有没有别的设备推上来的新内容，有就拉下来（本机也动过的逐条合）。
 * 只写本机不推、不弹窗，拿回来几条在底下说一声；合完比云端多的、要问用户的，留给后台那一轮。
 * 平时只是一次很小的请求（各表的版本号）；云端没动静就到此为止，本机的表都不用读。
 * 节流：有别的设备在用时 15 分钟一次，否则 1 小时一次。recheck = 上一次拉到了东西之后的补看（不受节流）。
 * 失败不抛出、不报错（下次再看）。
 */
export const tryCatchUp = async (opts: { recheck?: boolean; fresh?: boolean } = {}): Promise<void> => {
  const me = getUserId();
  if (!me || !catchUpDue(me, opts)) return;
  const look = catchUp(opts);
  looking = look;
  await look;
  if (looking === look) looking = null;
};
/** 正在看的那一眼 */
let looking: Promise<void> | null = null;

/**
 * 要往库里补记几个钟头前、昨天的事了（桌面上勾的，第 38 批 jj）：别的设备要是刚用过，先接过来，免得同一件事记两遍。
 * 该看就看一眼，正在看就等它；最多等 ms，等不到照样往下走。
 */
export const catchUpFirst = async (ms: number): Promise<void> => {
  void tryCatchUp({ fresh: true });
  if (looking) await Promise.race([looking, new Promise<void>(r => setTimeout(r, ms))]);
};

async function catchUp(opts: { recheck?: boolean }): Promise<void> {
  // 先记时间：这一次失败了也别连着重试
  try { localStorage.setItem(LAST_CATCH_UP_KEY, String(Date.now())); } catch { /* ignore */ }
  try {
    // 这一趟交给开机闸记着（第 39 批）：逆流要等它真的走完再扣，不然别的设备昨天记的那几笔还没落库
    const run = (async () => ((await hasLocalData()) ? reconcile({ push: false, pull: true, quiet: true }) : null))();
    trackCatchUp(run);
    const r = await run;
    if (!r) return;
    if (r.down || r.kept) useCloudStore.getState().setNews({ by: 'auto', up: 0, down: r.down, kept: r.kept, moved: true });
    // 拉到了东西：对面多半正推到一半（它是一张一张写的），过一会儿再看一眼把剩下的接上
    if (r.pulled.length && !opts.recheck && !catchUpRecheck) {
      catchUpRecheck = setTimeout(() => {
        catchUpRecheck = null;
        void tryCatchUp({ recheck: true });
      }, CATCH_UP_RECHECK_MS);
    }
  } catch (e) {
    console.warn('[velvet-sync] catch-up failed', e);
  }
}

let bootBegun = false;
/**
 * 冷启动时最先调（第 38 批 i）：标记「开机正在读本机数据」，并且不挡开机地去看一眼云端有没有别的设备的新内容。
 *
 * 开机会自动动本机数据：过期占卜 / 宣告卡的清扫、同伴每日维护、上周委托自动领取……另一台设备刚用过的话，
 * 这些要是跑在旧数据上，同一张表就成了「本机改过 + 云端也改过」——用户什么都没做，却成了「两边都改过」，
 * 奖励类的还会两台各领一遍。所以追平真的发了请求时把开机闸关上（utils/bootGate），那些维护在闸后面等：
 * 追平没东西可拉 → 立刻放开；拉到了 → 等开机读完再落库、放开、整体重载（维护在重载里跑，用的是新数据）；
 * 限时到了还没结果 → 放开，维护照常做，追平在后台接着做（落库前复核：维护动过的表这一轮不拉）。
 *
 * 数据照常立刻读进内存——**不能**为了等云端推迟这一步：好友 / 约定的同步一登录就在跑，它们按内存里有没有
 * 对应的待办、同伴来决定要不要新建，内存空着的时间一长就会建出重复的；主题和夜间也是读完才生效。
 *
 * skipCatchUp：安全模式（启动看门狗判定上次开机没走完）不看云端，少一步是一步。
 * 调用方必须在首屏那一截读完之后调 noteBootLoaded()，成功失败都要调。
 */
export const beginBoot = (opts: { skipCatchUp?: boolean } = {}): void => {
  // 一次开机只做一回（开发模式下 React 会把启动 effect 跑两遍）
  if (bootBegun) return;
  bootBegun = true;
  bootPhase = 'loading';
  bootLoaded = new Promise<void>(r => { resolveBootLoaded = r; });
  if (opts.skipCatchUp) return;
  try {
    const me = getUserId();
    if (!me || !catchUpDue(me, { fresh: true })) return;
    closeBootGate();
    const budget = hasRecentPeer({ peerAt: readPeerAt(me) }) ? BOOT_GATE_PEER_MS : BOOT_GATE_MS;
    const timer = setTimeout(() => openBootGate(false), budget);
    void tryCatchUp({ fresh: true }).finally(() => {
      clearTimeout(timer);
      openBootGate(false);                                    // 没拉到东西 / 失败 / 已经在落库时放开过了（那时这句不起作用）
    });
  } catch {
    openBootGate(false);                                      // 追平起不来不影响开机
  }
};

/** 首屏那一截读完了（见 beginBoot）：等着落库的同步可以写了 */
export const noteBootLoaded = (): void => {
  bootPhase = 'idle';
  resolveBootLoaded();
};

/**
 * 删除当前用户在云端的全部 user_data 记录。
 * 本地数据不动；删完之后立即把 lastSyncAt 清空（避免状态徽章显示"已同步"）。
 * 调用方（UI）应当先展示确认弹窗，不要默认直接调用。
 * @copy
 */
export const deleteAllCloudData = async (): Promise<{ deleted: number }> => {
  const cloudStore = useCloudStore.getState();
  if (!pb || !pb.authStore.isValid) throw new Error('未登录');
  const userId = getUserId();
  if (!userId) throw new Error('用户信息缺失');

  cloudStore.setSyncStatus('syncing');
  cloudStore.setLastError(null);
  try {
    const records = await pb.collection('user_data').getFullList({
      filter: `user = "${userId}"`,
      fields: 'id',
    });
    let deleted = 0;
    for (const r of records) {
      await pb.collection('user_data').delete(r.id);
      deleted += 1;
    }
    // 清除云端 total_lv（users 表本身不动，避免 RLS 问题）
    try {
      const updated = await pb.collection('users').update(userId, {
        total_lv: 0,
        attribute_level_titles: {},
      });
      pb.authStore.save(pb.authStore.token, updated);
    } catch (e) {
      console.warn('[velvet-sync] deleteAllCloudData: failed to reset total_lv', e);
    }
    cloudStore.setLastSyncAt(null);
    cloudStore.setSyncStatus('idle');
    try { localStorage.removeItem(LAST_SYNC_KEY); } catch { /* ignore */ }
    try { localStorage.removeItem(LAST_AUTO_SYNC_KEY); } catch { /* ignore */ }
    // 云端那份没了，记着它的账也作废（留着的话会以为「云端还是上次那份」）
    forgetSyncBook();
    await pruneBases({});
    cloudStore.setPendingReview(NO_REVIEW);
    return { deleted };
  } catch (err) {
    cloudStore.setSyncStatus('error');
    cloudStore.setLastError(err instanceof Error ? err.message : '删除云端数据失败');
    throw err;
  }
};
