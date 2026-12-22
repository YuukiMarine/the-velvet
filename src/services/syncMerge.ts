/**
 * 「查阅并合并」的合并引擎（v2.7.0.6 第 3 轮）——纯函数，不碰网络和数据库。
 *
 * 云端是整表 KV，本机是 Dexie：两边各拿一份行数组，按行键分成四类
 *   只本机有 / 只云端有 / 两边都有且一样 / 两边都有但不同（冲突）
 * 合并规则：
 *   · 只本机有 → 留（这台设备新写的）
 *   · 只云端有 → 默认留（多半是别的设备新写的）；用户确认是自己在这台删掉的，可以按表选「丢弃」
 *   · 冲突 → 行上没有修改时间，分不出谁新：按用户选的一边（默认本机）；几张表有更好的规则：
 *       成就 / 技能 = 解锁的一边赢；任务完成 = 同一天取次数大的；每日塔罗 = 同一天取最早抽的那张
 * 行键：绝大多数表是 id；任务完成按 (todoId, date)（两台设备各自完成同一天会生成两个 id，不能都留）；
 * 每日塔罗按 date；助手会话行按 (dateKey, presetId)（第 31 批：每台设备每天各建一行）；
 * 设置 / 客人档案 / 战场状态是单行表，整表当一行。
 * 第 31 批又加了三张表的规则：助手记忆按字段合（「别再提」「作废」这类粘性标记哪边有都算、用过几次取大）；
 * 委托板领了的一边赢、没领就换过的一边赢；助手会话行留本机那行、补上云端多出来的摘要。
 */

export type MergeSide = 'local' | 'cloud';

export interface MergeOptions {
  /** 两边都有但不同的行，用哪一边 */
  conflictWins: MergeSide;
  /** 这些表里「只云端有」的行丢掉（用户确认是自己删的） */
  dropOnlyCloud: ReadonlySet<string>;
  /**
   * 比较两行「是不是一样」之前先过一遍（第 38 批 i）：调用方用它把「只留本机、不上云」的字段剥掉
   * （这台设备不传 API Key 时，云端那行带着别的设备传的 Key 不算不同）。不传 = 只按 comparableRow 的口径比。
   * 只影响比较，合并出来的行仍是原样的那一行。
   */
  comparable?: (table: string, row: Record<string, unknown>) => Record<string, unknown>;
}

export interface TableMergeStats {
  key: string;
  local: number;
  cloud: number;
  onlyLocal: number;
  onlyCloud: number;
  same: number;
  conflict: number;
  /** 界面上给用户看的几条样本（标题） */
  samples: { onlyLocal: string[]; onlyCloud: string[]; conflict: string[] };
}

export interface TableMergeResult {
  rows: Record<string, unknown>[];
  stats: TableMergeStats;
}

type Row = Record<string, unknown>;

/** 单行表：整张表就是一行 */
const SINGLE_ROW_TABLES = new Set(['settings', 'users', 'battleStates']);

/**
 * settings 里按设备生效的开关：拉取时一律用本机的值（见 sync.ts 的 localizeCloudRows），比较两边是否一样时不看。
 * 它们随 settings 整行上云，另一台设备一推、这台一拉，「这台设备不上传 Key / 愿望」的选择就被对方的覆盖回来了。
 */
export const SETTINGS_DEVICE_KEYS = ['syncExcludedTables', 'syncConfidantsToCloud', 'syncCloudApiKey', 'syncWishesToCloud', 'syncNavigatorToCloud',
  // 导入音乐（第 13 轮 B 组）：曲目只在本机，槽位 id 在别的设备上没有意义
  'bgmEnabled', 'bgmVolume', 'bgmBattleTrackId', 'bgmBossTrackId', 'bgmTowerTrackId', 'bgmHomeTrackIds', 'bgmNoticeSeen',
  // 第 31 批：只对这台设备有意义的几个开关——自动加到系统日历（原生才有）、AI 写完的本机通知、
  // 原生工具调用试验（看这台设备配的服务商）、响应系统静音（iOS / 安卓默认值不同）
  'todoAutoCalendar', 'aiJobDoneNotify', 'navigatorNativeTools', 'soundRespectSilent'] as const;

/**
 * settings 里的「簿记」字段（第 38 批 i）：打开一次 App、每天的封顶计数、同步自己记的指纹……它们会自己变，
 * 没有「用户在这台设备上改了设置」的意思。以前它们算进比较，于是什么都没做也会被判成「设置两边不同」。
 *   · 比较两边是否一样时不看（判定要不要推 / 拉 / 对一对、「和云端对一对」里算不算冲突，都是这个口径）；
 *   · 拉取时本机有值就留本机的（云端那份是别的设备的计数），本机没有才用云端的；
 *   · 仍随 settings 整行上云（别的原因要推这一行时带着走）。
 */
export const SETTINGS_VOLATILE_KEYS = [
  // 「上次打开」与回归面板防重入
  'lastOpenedAt', 'lastReturnPanelAt',
  // 记账（账本身只存本机）：当日奖励封顶计数、上次用的渠道、选择器展开没有
  'ledgerRewardDate', 'ledgerSpToday', 'ledgerAttrToday', 'ledgerBonusSpToday', 'ledgerLastChannel', 'ledgerChannelsExpanded',
  // 助手：今天问候过没有
  'navigatorLastGreetDate', 'navigatorGreetDates',
  // 头像上次传的是哪一张（同步自己记的）；今日委托 ↔ 属性的 AI 对应结果（后台自动算的缓存，每台各算各的）
  'lastUploadedAvatarSig', 'lifeQuestAttrMap',
] as const;

/**
 * settings 里「只看有没有、不看值」的字段（第 38 批 i）：一次性迁移盖的时间戳。每台设备各跑各的迁移、各盖各的时间，
 * 值不一样不代表设置不同；但「有没有」要比——云端那行没有它 = 那是没迁移过的旧设备推上来的，拉下来之后本机要补跑一次迁移。
 * 拉取时两边都有就留本机的值。
 */
export const SETTINGS_PRESENCE_KEYS = ['tasksMergeMigratedAt'] as const;

const SETTINGS_COMPARE_IGNORE: ReadonlySet<string> = new Set<string>([...SETTINGS_DEVICE_KEYS, ...SETTINGS_VOLATILE_KEYS]);
const SAMPLE_MAX = 8;

/** 不用 instanceof：IndexedDB 读出来的 Date 可能来自另一个 realm（iframe / 测试壳换过 Date），instanceof 会判错 */
const isDate = (v: unknown): v is Date => Object.prototype.toString.call(v) === '[object Date]';

/** 稳定序列化：键排序、Date 变 ISO，两边内容一样就得到同一串 */
export function stableStringify(v: unknown): string {
  return JSON.stringify(normalize(v));
}
function normalize(v: unknown): unknown {
  if (isDate(v)) return isNaN(v.getTime()) ? null : v.toISOString();
  if (Array.isArray(v)) return v.map(normalize);
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as Row).sort()) {
      const val = (v as Row)[k];
      if (val === undefined) continue;
      out[k] = normalize(val);
    }
    return out;
  }
  return v;
}

/** 助手会话行的对齐键：同一天、同一个人格就是同一行（两台设备各有各的 id） */
export const sessionPairKey = (row: Row): string => `${String(row.dateKey ?? '')}|${String(row.presetId ?? '')}`;

/** 同一天同一人格的两行会话：留 base（本机那行，消息挂在它的 id 上），缺的摘要从 other 补，开过口哪边算都算 */
export function mergeSessionRows(base: Row, other: Row): Row {
  const out: Row = { ...base };
  for (const f of ['compactedSummary', 'personaSummary', 'diary'] as const) {
    if (!out[f] && other[f]) out[f] = other[f];
  }
  // 这边删过日记就别让云端那份又回来
  if (base.diaryDeleted === true) { out.diaryDeleted = true; delete out.diary; }
  if (base.userSpoke === true || other.userSpoke === true) out.userSpoke = true;
  else if (out.userSpoke === undefined && other.userSpoke !== undefined) out.userSpoke = other.userSpoke;
  const bc = toTime(base.createdAt), oc = toTime(other.createdAt);
  if (oc && (!bc || oc < bc)) out.createdAt = other.createdAt;
  const bu = toTime(base.updatedAt), ou = toTime(other.updatedAt);
  if (ou > bu) out.updatedAt = other.updatedAt;
  return out;
}

/** 助手记忆的「簿记字段」：每轮召回都会动，比较两边是不是同一条时不看它们（不然几乎每条都算冲突） */
export const MEMO_BOOKKEEPING = ['lastRecalledAt', 'recallCount', 'usedCount', 'lastUsedAt', 'followUpOffered'] as const;
const withoutBookkeeping = (row: Row): Row => {
  const out: Row = { ...row };
  for (const k of MEMO_BOOKKEEPING) delete out[k];
  return out;
};

/**
 * 「比较用」的一行（第 38 批 i）：把不代表内容改动的字段去掉——settings 的设备开关和簿记、助手记忆的召回簿记。
 * 同步判定（这张表两边一样不一样）和合并引擎（这一行算不算冲突）用的是同一个口径，
 * 不会出现「自动同步说一样、点开对账又说不同」。
 */
export function comparableRow(table: string, row: Row): Row {
  if (!row || typeof row !== 'object') return row;
  if (table === 'settings') {
    const out: Row = {};
    for (const k of Object.keys(row)) if (!SETTINGS_COMPARE_IGNORE.has(k)) out[k] = row[k];
    for (const k of SETTINGS_PRESENCE_KEYS) {
      if (out[k]) out[k] = true; else delete out[k];
    }
    return out;
  }
  if (table === 'navigatorMemos') return withoutBookkeeping(row);
  return row;
}

/** 同一条记忆、只差召回簿记：簿记取两边大的 / 新的，别的不动（拉取时用：云端那行的内容 + 本机也记过的次数） */
export function mergeMemoBookkeeping(base: Row, other: Row): Row {
  const out: Row = { ...base };
  for (const k of ['recallCount', 'usedCount', 'followUpOffered'] as const) {
    const v = Math.max(Number(base[k] ?? 0), Number(other[k] ?? 0));
    if (v > 0) out[k] = v;
  }
  for (const k of ['lastRecalledAt', 'lastUsedAt'] as const) {
    if (toTime(other[k]) > toTime(out[k])) out[k] = other[k];
  }
  return out;
}
const PROMISE_RANK: Record<string, number> = { waiting: 0, asked: 1, resolved: 2, expired: 2 };

/**
 * 同一条记忆两边不一样（第 31 批）：以用户选的那边为底，再按字段合——
 *   · 「别再提」（muted）、作废（invalidAt / supersededBy）这类用户或整理器做过的标记，哪边有都留，有了就归档；
 *   · 未完话头（followUp）是一次性的：哪边已经用掉（没了），合并后也没有；
 *   · 用过几次 / 上次想起：取大的；约定问到哪一步：走得远的那边算。
 * 人格归属、置顶、文字按底的那边（用户选的）。
 */
function mergeMemoRows(base: Row, other: Row): Row {
  const out: Row = { ...base };
  if (base.muted === true || other.muted === true) out.muted = true;
  if (!out.invalidAt && other.invalidAt) out.invalidAt = other.invalidAt;
  if (!out.supersededBy && other.supersededBy) out.supersededBy = other.supersededBy;
  if (out.invalidAt || out.supersededBy) out.status = 'archived';
  if (!base.followUp || !other.followUp) delete out.followUp;
  for (const k of ['recallCount', 'usedCount', 'promiseDeferred', 'followUpOffered'] as const) {
    const v = Math.max(Number(base[k] ?? 0), Number(other[k] ?? 0));
    if (v > 0) out[k] = v;
  }
  for (const k of ['lastRecalledAt', 'lastUsedAt', 'promiseClosedAt'] as const) {
    if (toTime(other[k]) > toTime(out[k])) out[k] = other[k];
  }
  if (base.promiseCheered === true || other.promiseCheered === true) out.promiseCheered = true;
  const br = PROMISE_RANK[String(base.promiseState ?? '')] ?? -1;
  const or = PROMISE_RANK[String(other.promiseState ?? '')] ?? -1;
  if (or > br) out.promiseState = other.promiseState;
  return out;
}

/** 行键 */
export function rowKeyOf(table: string, row: Row): string {
  if (SINGLE_ROW_TABLES.has(table)) return '__single__';
  if (table === 'navigatorSessions') return sessionPairKey(row);
  if (table === 'todoCompletions') return `${String(row.todoId ?? '')}|${String(row.date ?? '')}`;
  if (table === 'dailyDivinations' || table === 'dailyEvents') return String(row.date ?? row.id ?? '');
  return String(row.id ?? stableStringify(row));
}

const toTime = (v: unknown): number => {
  if (isDate(v)) return v.getTime();
  if (typeof v === 'string' || typeof v === 'number') { const t = new Date(v).getTime(); return isNaN(t) ? 0 : t; }
  return 0;
};

/** 冲突时的特殊规则；返回 null 表示按用户选的一边 */
function resolveSpecial(table: string, local: Row, cloud: Row): Row | null {
  if (table === 'skills' && String(local.id ?? '').startsWith('blessing_')) {
    // 赐福是用户手动开关的（第 22 批）：「解锁优先」会把关掉的又合并回开——改成改动时间新的那份赢；
    // 两边都没记过时间（老数据）才退回下面的通用规则
    const lt = toTime(local.updatedAt), ct = toTime(cloud.updatedAt);
    if (lt || ct) return lt >= ct ? local : cloud;
  }
  if (table === 'achievements' || table === 'skills') {
    const lu = local.unlocked === true, cu = cloud.unlocked === true;
    if (lu && !cu) return local;
    if (cu && !lu) return cloud;
    if (lu && cu) {
      // 都解锁了：解锁时间早的那份（unlockedDate 是 Date 或缺省）
      const lt = toTime(local.unlockedDate), ct = toTime(cloud.unlockedDate);
      return lt && ct ? (lt <= ct ? local : cloud) : (lt ? local : ct ? cloud : null);
    }
    return null;
  }
  if (table === 'todoCompletions') {
    const lc = Number(local.count ?? 0), cc = Number(cloud.count ?? 0);
    return lc >= cc ? local : cloud;
  }
  if (table === 'dailyDivinations') {
    const lt = toTime(local.createdAt), ct = toTime(cloud.createdAt);
    return lt && ct ? (lt <= ct ? local : cloud) : null;
  }
  if (table === 'quests') {
    // 委托板（第 31 批）：领了的一边赢（两台设备各领一张不能合并后又变回没领）；都领了取早领的；
    // 都没领、一边「换过一张」——换过的那边是用户操作过的
    const lc = toTime(local.claimedAt), cc = toTime(cloud.claimedAt);
    if (lc && !cc) return local;
    if (cc && !lc) return cloud;
    if (lc && cc) return lc <= cc ? local : cloud;
    if (local.swapped && !cloud.swapped) return local;
    if (cloud.swapped && !local.swapped) return cloud;
    return null;
  }
  return null;
}

/**
 * 战场状态冲突时按用户选的一边，但几样东西两边都要（第 8 轮）：
 *   · 借面具：同一周取用得多的那边（借着的面具取新借的），不同周取新的那周——不然两台设备各用一场，合并后又能多用；
 *   · 领过奖励的作战 id（组织 P2 起还有团战 id）：取并集——不然另一台设备会再领一次；
 *   · 做到过的战场壮举（毒杀、无伤这些，第 39 批）：取并集——成就按它判，丢了就得重打一遍。
 */
type BorrowRow = { weekKey?: string; battles?: number; mask?: { at?: string } };
function mergeBattleExtras(pick: Row, other: Row): Row {
  const a = pick.borrow as BorrowRow | undefined;
  const b = other.borrow as BorrowRow | undefined;
  let borrow: BorrowRow | undefined = a ?? b;
  if (a && b) {
    if (a.weekKey !== b.weekKey) borrow = String(a.weekKey) > String(b.weekKey) ? a : b;
    else {
      const [hi, lo] = (a.battles ?? 0) >= (b.battles ?? 0) ? [a, b] : [b, a];
      const mask = hi.mask && lo.mask ? (String(hi.mask.at ?? '') >= String(lo.mask.at ?? '') ? hi.mask : lo.mask) : hi.mask ?? lo.mask;
      borrow = { ...hi, ...(mask ? { mask } : {}) };
    }
  }
  const rewards = [...new Set([...((pick.orgOpRewards as string[] | undefined) ?? []), ...((other.orgOpRewards as string[] | undefined) ?? [])])].slice(-200);
  const raidRewards = [...new Set([...((pick.orgRaidRewards as string[] | undefined) ?? []), ...((other.orgRaidRewards as string[] | undefined) ?? [])])].slice(-100);
  const feats = [...new Set([...((pick.battleFeats as string[] | undefined) ?? []), ...((other.battleFeats as string[] | undefined) ?? [])])];
  return {
    ...pick,
    ...(borrow ? { borrow } : {}),
    ...(rewards.length ? { orgOpRewards: rewards } : {}),
    ...(raidRewards.length ? { orgRaidRewards: raidRewards } : {}),
    ...(feats.length ? { battleFeats: feats } : {}),
  };
}

/** 样本标题：给界面看的一句 */
export function rowTitle(table: string, row: Row): string {
  const pick = (...keys: string[]): string => {
    for (const k of keys) {
      const v = row[k];
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    return '';
  };
  const date = (v: unknown): string => {
    if (isDate(v)) return `${v.getFullYear()}/${v.getMonth() + 1}/${v.getDate()}`;
    if (typeof v === 'string') return v.length >= 10 ? v.slice(5, 10).replace('-', '/') : v;
    return '';
  };
  switch (table) {
    case 'activities': return `${date(row.date)} ${pick('description')}`.trim().slice(0, 40);
    case 'todoCompletions': return `${date(row.date)} ×${String(row.count ?? 1)}`;
    case 'dailyDivinations': case 'dailyEvents': return date(row.date) || String(row.id ?? '');
    case 'confidantEvents': return `${date(row.date)} ${pick('narrative', 'type')}`.trim().slice(0, 40);
    case 'settings': return '设置';
    case 'users': return pick('name') || '客人档案';
    case 'battleStates': return '战场状态';
    case 'navigatorSessions': return `${String(row.dateKey ?? '')} ${String(row.presetId ?? '')}`.trim();
    case 'attributes': return String(row.id ?? '');
    default: {
      const t = pick('title', 'name', 'label', 'description', 'narrative', 'content');
      return (t || String(row.id ?? '')).slice(0, 40);
    }
  }
}

/** 合并一张表 */
export function mergeTable(table: string, localRows: Row[], cloudRows: Row[], opts: MergeOptions): TableMergeResult {
  const localBy = new Map<string, Row>();
  const cloudBy = new Map<string, Row>();
  const order: string[] = [];
  for (const r of localRows) { const k = rowKeyOf(table, r); if (!localBy.has(k)) { localBy.set(k, r); order.push(k); } }
  for (const r of cloudRows) { const k = rowKeyOf(table, r); if (!cloudBy.has(k)) { cloudBy.set(k, r); if (!localBy.has(k)) order.push(k); } }
  const stats: TableMergeStats = {
    key: table, local: localRows.length, cloud: cloudRows.length,
    onlyLocal: 0, onlyCloud: 0, same: 0, conflict: 0,
    samples: { onlyLocal: [], onlyCloud: [], conflict: [] },
  };
  const rows: Row[] = [];
  const keep = !opts.dropOnlyCloud.has(table);
  const cmp = (r: Row): Row => comparableRow(table, opts.comparable ? opts.comparable(table, r) : r);
  for (const k of order) {
    const l = localBy.get(k), c = cloudBy.get(k);
    if (l && !c) {
      stats.onlyLocal++;
      if (stats.samples.onlyLocal.length < SAMPLE_MAX) stats.samples.onlyLocal.push(rowTitle(table, l));
      rows.push(l);
    } else if (c && !l) {
      stats.onlyCloud++;
      if (stats.samples.onlyCloud.length < SAMPLE_MAX) stats.samples.onlyCloud.push(rowTitle(table, c));
      if (keep) rows.push(c);
    } else if (l && c) {
      if (stableStringify(l) === stableStringify(c)) { stats.same++; rows.push(l); continue; }
      // 助手记忆：只差在召回簿记上的不算冲突，簿记取大的（第 31 批）
      if (table === 'navigatorMemos' && stableStringify(withoutBookkeeping(l)) === stableStringify(withoutBookkeeping(c))) {
        stats.same++;
        rows.push(mergeMemoRows(l, c));
        continue;
      }
      // 只差在「不代表改动」的字段上（settings 的簿记 / 设备开关、这台设备不上云的字段）：算一样，留本机那行（第 38 批 i）
      if (stableStringify(cmp(l)) === stableStringify(cmp(c))) { stats.same++; rows.push(l); continue; }
      stats.conflict++;
      if (stats.samples.conflict.length < SAMPLE_MAX) stats.samples.conflict.push(rowTitle(table, l));
      if (table === 'navigatorSessions') { rows.push(mergeSessionRows(l, c)); continue; }
      if (table === 'navigatorMemos') {
        const base = opts.conflictWins === 'cloud' ? c : l;
        rows.push(mergeMemoRows(base, base === l ? c : l));
        continue;
      }
      const picked = resolveSpecial(table, l, c) ?? (opts.conflictWins === 'cloud' ? c : l);
      rows.push(table === 'battleStates' ? mergeBattleExtras(picked, picked === l ? c : l) : picked);
    }
  }
  return { rows, stats };
}

export const TABLE_LABELS: Record<string, string> = {
  users: '客人档案', attributes: '属性', activities: '记录', achievements: '成就', skills: '技能',
  dailyEvents: '每日事件', dailyDivinations: '每日塔罗', longReadings: '中长期占卜', fateGlimpses: '命运一瞥',
  settings: '设置', todos: '任务', todoCompletions: '任务完成', summaries: '总结', weeklyGoals: '本周目标',
  personas: '人格面具', shadows: '心魔', battleStates: '战场状态', confidants: '同伴', confidantEvents: '羁绊事件',
  counselArchives: '谏言归档', callingCards: '宣告卡', wishes: '愿望', strata: '区层',
  navigatorPresets: '助手人格', navigatorMemos: '助手记忆', navigatorSessions: '助手相处记录', stamps: '岁时印章', quests: '委托',
};
export const tableLabel = (key: string): string => TABLE_LABELS[key] ?? key;
