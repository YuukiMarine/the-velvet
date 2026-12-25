/**
 * 逐条合并（第 38 批 gg）——纯函数，不碰网络、数据库和 store。
 *
 * 以前两台设备改了同一张表就停下来让用户「对一对」，整张表只能选一次「本机 / 云端」，选了还会丢掉另一边。
 * 现在拿「上次两边对齐时的样子」（底，见 syncBase）来比，每一条都分得清是谁动的：
 *   · 只有一边改了 → 用改了的；一边新添 → 留着；一边删了、另一边没动 → 跟着删；一边删了、另一边改过 → 留着改过的；
 *   · 两边改了同一条 → 再往下分到字段：各改各的就都要；同一处才用新的那边（行上的 touchedAt，见 db/touch），
 *     没用上的那份记下来（KeptRow），7 天内能换回来（见 syncLog）。
 * 有几样不是「谁新用谁」（POLICIES）：两边各加各的就加起来（SP、面具出场次数）；解锁 / 达成 / 领过哪边有都算；点数跟着记录算（COUNTED）；
 * 步骤这类按 id 合；截止日 + 截止时刻这类要一起走。
 * 爬塔那一套（战场 / 区层 / 心魔 / 面具）是一个整体：两边都爬过就整套跟着新的那边，攒下来的点数照样相加。
 */
import { levelForPoints } from '@/utils/levels';
import {
  comparableRow, isDate, mergeMemoBookkeeping, mergeMemoRows, mergeSessionRows, rowKeyOf, SINGLE_ROW_TABLES, stableStringify, toTime, TOUCHED,
} from './syncMerge';
import { countsAsOne, partTitle, rowTitle, worthKeeping } from './syncWords';

type Row = Record<string, unknown>;
export type Side = 'local' | 'cloud';

// ── 没用上的那一份 ──────────────────────────────────────────────────────────

/** 从一行走到改动所在的那个对象：字段名，或数组里某个 id 的那一项 */
export type KeptPath = Array<string | { id: string }>;
/** 一处改动：u = 哪一处（字段名 / 一起走的那组的名字，说法见 syncWords），now / was = 这一处的字段值（缺的 = 没有这个字段） */
export interface KeptPart { at: KeptPath; u: string; f: string[]; now: Row; was: Row }
export interface KeptRow {
  id: string;
  table: string;
  /** 行键（rowKeyOf 的口径） */
  key: string;
  title: string;
  /** 两边改得不一样的几处 */
  parts?: KeptPart[];
  /** 一边删了、另一边改过，先留着：这里是留下来的那一行（换 = 删掉；再换 = 放回去） */
  gone?: Row;
  /** 爬塔那一套整个换：now / was 各是四张表的行 */
  world?: { now: WorldSnap; was: WorldSnap };
}
export interface WorldSnap { strata: Row[]; shadows: Row[]; personas: Row[]; run: Row; where: string }

// ── 规矩 ────────────────────────────────────────────────────────────────────

type Picker = (l: Row, c: Row, win: Side) => Side;
interface Group { u: string; f: readonly string[]; pick?: Picker }
interface Policy {
  /** 一起走的字段：两边都动过这一组里的任何一个，就整组跟着一边（缺省 = 新的那边） */
  groups?: readonly Group[];
  /** 两边各加各的：底 + 两边的增量，不低于 0（没有底可比就用新的那边） */
  sum?: readonly string[];
  /** 取大的 / 晚的 */
  max?: readonly string[];
  /** 哪边是真就算真 */
  on?: readonly string[];
  /** 两边都有就取早的 */
  first?: readonly string[];
  /** 按 id 合的数组（没有 id 的按内容），每一项再按自己的规矩合 */
  lists?: Readonly<Record<string, Policy>>;
  /** 里面那层对象自己的规矩 */
  deep?: Readonly<Record<string, Policy>>;
  /** 这个对象里的每个数都按同一个办法合 */
  each?: 'sum' | 'max';
}

const num = (v: unknown): number => (typeof v === 'number' && isFinite(v) ? v : 0);
const scale = (v: unknown): number | string => (isDate(v) ? (isNaN(v.getTime()) ? '' : v.toISOString()) : typeof v === 'number' || typeof v === 'string' ? v : '');
/** a 比 b 大 / 晚（没有值的最小） */
const bigger = (a: unknown, b: unknown): boolean => {
  const x = scale(a), y = scale(b);
  if (typeof x === typeof y) return x > y;
  return x !== '' && y === '';
};
const further = (...keys: string[]): Picker => (l, c, win) => {
  for (const k of keys) { if (bigger(l[k], c[k])) return 'local'; if (bigger(c[k], l[k])) return 'cloud'; }
  return win;
};
const having = (k: string): Picker => (l, c, win) => (!!l[k] === !!c[k] ? win : l[k] ? 'local' : 'cloud');
const FINALE = ['revealed', 'finale', 'defeated'];
const MOON = ['generating', 'ready', 'installed', 'skipped', 'defeated'];
const byRank = (rank: (r: Row) => number): Picker => (l, c, win) => { const a = rank(l), b = rank(c); return a === b ? win : a > b ? 'local' : 'cloud'; };
/** 同一周比深度，不同周用新的那周 */
const weekly = (field: string, score: string): Picker => (l, c, win) => {
  const a = (l[field] ?? {}) as Row, b = (c[field] ?? {}) as Row;
  return further('weekKey', score)(a, b, win);
};
const STEP: Policy = { groups: [{ u: 'done', f: ['done', 'doneAt'], pick: having('done') }] };
/** 当前这一趟塔：状态、血量、今天爬到哪——两边都动过就整套跟着一边 */
const RUN = ['status', 'towerSession', 'parkedStratum', 'parkedShadow', 'playerHp'] as const;

const POLICIES: Record<string, Policy> = {
  users: { first: ['createdAt'] },
  attributes: { on: ['unlocked'], groups: [{ u: 'level', f: ['points', 'level'] }] },
  activities: { groups: [{ u: 'worth', f: ['pointsAwarded', 'levelUps', 'trial'] }] },
  achievements: { on: ['unlocked'], first: ['unlockedDate'], deep: { condition: { max: ['currentProgress'] } } },
  skills: { on: ['unlocked'] },
  longReadings: { on: ['archived'], lists: { followUps: {} } },
  todos: {
    groups: [
      { u: 'freq', f: ['frequency', 'targetCount', 'repeatDaily', 'isLongTerm', 'weekdays', 'stepGoal'] },
      { u: 'due', f: ['deadline', 'deadlineTime'] },
      { u: 'state', f: ['isActive', 'archivedAt', 'completedAt'] },
      { u: 'worth', f: ['attribute', 'points', 'extraBoosts'] },
    ],
    lists: { steps: STEP },
  },
  summaries: {
    groups: [{ u: 'letter', f: ['content', 'label', 'promptPresetId', 'promptPresetName', 'totalPoints', 'attributePoints', 'activityCount', 'recap', 'memo', 'question', 'deliberate', 'createdAt'] }],
    first: ['viewedAt'], lists: { followUps: {} },
  },
  weeklyGoals: { groups: [{ u: 'won', f: ['completed', 'completedAt', 'rewardAttribute', 'rewardPoints'], pick: having('completed') }] },
  callingCards: {
    groups: [
      { u: 'days', f: ['mode', 'targetDate', 'startDate', 'linkedTodoIds'] },
      { u: 'state', f: ['archived', 'archivedAt', 'archiveReason'] },
    ],
    on: ['cutInShown', 'ledgerWritten'],
  },
  wishes: {
    groups: [
      { u: 'state', f: ['status', 'archivedAt', 'fulfilledAt'] },
      { u: 'progress', f: ['progressPct', 'progressBasis', 'progressUpdatedAt', 'progressSource'], pick: further('progressUpdatedAt') },
    ],
    lists: { steps: STEP, stepHistory: {}, progressHistory: {} },
  },
  confidants: {
    groups: [
      { u: 'bond', f: ['intimacy', 'intimacyPoints', 'buffs', 'starShiftCharges', 'intimacyCurve'], pick: further('intimacy', 'intimacyPoints') },
      { u: 'words', f: ['description', 'aiInterpretation', 'aiAdvice', 'orientation'] },
      { u: 'prayer', f: ['prayerStreak', 'lastPrayerDate'], pick: further('lastPrayerDate', 'prayerStreak') },
      { u: 'link', f: ['source', 'linkedCloudUserId', 'linkedEmail', 'linkedProfile', 'bondSeverDismissed'] },
    ],
    max: ['dailyUsedDate', 'itemUsedDate', 'lastInteractionDate', 'lastInteractionAt'],
    lists: { coopMemorials: {} },
  },
  settings: {
    groups: [
      { u: 'curve', f: ['levelThresholds', 'levelDifficulty', 'customLevelThresholds'] },
      { u: 'provider', f: ['summaryApiProvider', 'summaryApiBaseUrl', 'summaryModel', 'summaryApiKey', 'customProviderName', 'customProviderProtocol', 'customProviderPreset'] },
      { u: 'navModel', f: ['navigatorModel', 'navigatorProvider'] },
      { u: 'asstModel', f: ['assistantModel', 'assistantProvider'] },
      { u: 'visionModel', f: ['visionModel', 'visionProvider'] },
      { u: 'audioModel', f: ['audioModel', 'audioProvider'] },
      { u: 'countercurrent', f: ['countercurrentEnabled', 'countercurrentEnabledAt'] },
      { u: 'shadowTime', f: ['battleShadowTimeStart', 'battleShadowTimeEnd', 'battleShadowTimeDays'] },
      { u: 'fateDraw', f: ['fateDrawState'], pick: (l, c, win) => further('date')((l.fateDrawState ?? {}) as Row, (c.fateDrawState ?? {}) as Row, win) },
      { u: 'profileStatus', f: ['profileStatus'], pick: (l, c, win) => further('at')((l.profileStatus ?? {}) as Row, (c.profileStatus ?? {}) as Row, win) },
      { u: 'profileGoal', f: ['profileGoal'] },
    ],
    sum: ['terminalDanmakuTokens'],
    max: ['returnCount', 'lastCounselStartedAt', 'lastDanmakuSentAt', 'cloudConsentAt', 'blessingRemovedAt'],
    lists: {
      customAchievements: {}, customSkills: {}, summaryPromptPresets: {}, notificationSlots: {}, ledgerBudgetBonusMonths: {}, ledgerChallengeWonMonths: {},
      fateHistoryMuted: {}, ledgerCategories: {}, ledgerIncomeSources: {}, aiNativeHosts: {},
    },
  },
  battleStates: {
    groups: [
      { u: 'run', f: RUN },
      { u: 'finale', f: ['finalBossStage', 'finalBossFlaw', 'finalBossDefeatedAt', 'finalePhase', 'finaleHits', 'finaleAllySp', 'finaleSpBefore'], pick: byRank(r => FINALE.indexOf(String(r.finalBossStage))) },
      { u: 'moon', f: ['moonShadow'], pick: byRank(r => { const m = (r.moonShadow ?? {}) as Row; return num(m.slot) * 10 + MOON.indexOf(String(m.status)); }) },
      { u: 'abyssWeek', f: ['abyssWeekly'], pick: weekly('abyssWeekly', 'bestRing') },
      { u: 'diligence', f: ['diligenceCharges', 'diligenceLastGrantKey'], pick: further('diligenceLastGrantKey') },
    ],
    sum: ['sp', 'totalSpEarned', 'shadowsDefeated', 'hpBonusFromDefeats', 'moonDefeats', 'playerMaxHp'],
    max: ['abyssHighestRing', 'maxStratumLevel', 'lastChallengeDate', 'lastBattleDate'],
    on: ['everRetreatedDown'],
    lists: { battleFeats: {}, orgOpRewards: {}, orgRaidRewards: {}, defeatedShadowLog: {}, battleLog: {} },
    deep: { maskBattles: { each: 'sum' }, abyssRuleBest: { each: 'max' }, arsenal: { lists: { relics: {}, myths: {}, oaths: {}, chains: {} } } },
  },
};

/** 两边各加各的几张：同一行两边碰巧变得一样、又都和底不一样，也得把两份增量都算上（见 syncState.judge） */
export const ADDS: ReadonlySet<string> = new Set(['battleStates', 'todoCompletions']);

// ── 点数 ────────────────────────────────────────────────────────────────────

/**
 * 点数和记录是两张表，说的却是一件事：一项有多少点 = 现有记录给它加的总和 + 记录之外的底数（只删了条目没退点的、早年清掉的记录……平时不动）。
 * 合的时候不拿两边的点数加加减减——两台各删了同一条、各扣了同一天的逆流、一张表传上去了另一张还没传到，都会算错——
 * 而是底数合底数、记录合记录，再加起来。
 * 云端的记录和点数不一定是同一刻的（推到一半被杀），所以点数行上云时自己带着「这些点里有多少是记录加的」（这个字段；本机库里不存）。
 */
export const COUNTED = 'counted';

/** 这些记录给每一项加了多少点 */
export function pointsIn(acts: readonly Row[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of acts) if (isPlain(r.pointsAwarded)) for (const [id, n] of Object.entries(r.pointsAwarded)) if (num(n)) out[id] = (out[id] ?? 0) + num(n);
  return out;
}
/** 带着的数是不是这一行的（老版本不认得它：改了点数、却原样把它带着传回来） */
const countedOk = (r: Row): boolean => isPlain(r[COUNTED]) && (r[COUNTED] as Row).points === r.points && typeof (r[COUNTED] as Row).records === 'number';
/** 点数行带上「其中多少是记录加的」。missing = 只补没带着的那几行 */
export function countIn(attrs: readonly Row[], acts: readonly Row[], missing = false): Row[] {
  const sum = pointsIn(acts);
  return attrs.map(r => (missing && countedOk(r) ? r : { ...r, [COUNTED]: { points: num(r.points), records: sum[String(r.id)] ?? 0 } }));
}
export const uncounted = (r: Row): Row => { if (!(COUNTED in r)) return r; const { [COUNTED]: _c, ...rest } = r; void _c; return rest; };
/** 整份拉下来时：记录和点数不是同一刻的（别的设备推到一半被杀），点数按底数 + 记录重算 */
export function alignPoints(attrs: readonly Row[], acts: readonly Row[], thresholds: unknown): Row[] {
  const sum = pointsIn(acts);
  return attrs.map(r => {
    const own = ownPoints(r);
    const points = own === undefined ? r.points : Math.max(0, own + (sum[String(r.id)] ?? 0));
    const th = (Array.isArray(thresholds) && thresholds.length ? thresholds : arr(r.levelThresholds)) as number[];
    return points === r.points ? r : { ...r, points, level: levelForPoints(num(points), th) };
  });
}
/** 记录之外的底数；没带着数的说不出来 */
export const ownPoints = (r: Row | undefined): number | undefined => (r && countedOk(r) ? num(r.points) - num((r[COUNTED] as Row).records) : undefined);

/** 几个数里共有的那一份：同号取绝对值最小的，有正有负就没有 */
const common = (...xs: number[]): number => (xs.every(x => x > 0) ? Math.min(...xs) : xs.every(x => x < 0) ? Math.max(...xs) : 0);
/**
 * 两边的底数合成一个：各自的变动都算。「只删条目、点数留着」会让底数涨一截，有两种情形得扣回来（gone 里各是一共多少点）：
 *   both = 两边都删了的那些——底数各涨了一遍，只算一遍；local / cloud = 这边删了、另一边改过所以又留下来的——记录还在，底数就不该涨。
 * 没有上次的可比：听 prefer 的。
 * 分不清的只有一种：同一段时间里，一台「仅删除条目」、另一台连点数一起删（同一条或别的条），可能差出那一条的几点。
 */
export function mergeOwn(l: number | undefined, c: number | undefined, b: number | undefined, gone: Record<Side | 'both', number>, prefer: Side): number | undefined {
  if (l === undefined || c === undefined) return l ?? c;
  if (b === undefined) return prefer === 'local' ? l : c;
  const x = l - b - common(l - b, gone.local), y = c - b - common(c - b, gone.cloud);
  return b + x + y - common(x, y, gone.both);
}

/** 爬塔那一套里整张跟着一边走的三张（战场状态另外逐项合） */
const WORLD_TABLES: ReadonlySet<string> = new Set(['strata', 'shadows', 'personas']);
export const BATTLE_WORLD: ReadonlySet<string> = new Set([...WORLD_TABLES, 'battleStates']);

/**
 * 自己会动的字段：一边把这条删了，另一边只是这几样变了（到期自动归档、每日清扫、顺延排序），删除照算——
 * 不然删掉的东西会自己回来。
 */
const SELF_MOVING: Record<string, ReadonlySet<string>> = {
  todos: new Set(['isActive', 'archivedAt', 'completedAt', 'sortOrder', 'fateDrawnDate']),
  callingCards: new Set(['archived', 'archivedAt', 'archiveReason', 'cutInShown', 'pinned']),
  confidants: new Set(['intimacy', 'intimacyPoints', 'dailyUsedDate', 'linkedProfile', 'linkedEmail', 'decayEnabled', 'intimacyCurve']),
  achievements: new Set(['condition']),
  longReadings: new Set(['archived']),
};
/** 删了又留下来的，这几类才值得问一声「要不要还是删掉」（记录另说：删记录会退点数，走列表里自己的删除） */
const ASK_GONE: ReadonlySet<string> = new Set(['todos', 'callingCards', 'wishes', 'weeklyGoals', 'navigatorPresets', 'navigatorMemos']);

// ── 一行里的字段 ────────────────────────────────────────────────────────────

const same = (a: unknown, b: unknown): boolean => a === b || stableStringify(a) === stableStringify(b);
const isPlain = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v) && !isDate(v);
const other = (s: Side): Side => (s === 'local' ? 'cloud' : 'local');
const only = (r: Row, f: readonly string[]): Row => { const o: Row = {}; for (const k of f) if (r[k] !== undefined) o[k] = r[k]; return o; };

interface Walk { win: Side; at: KeptPath; parts: KeptPart[] }
const unitOf = (at: KeptPath, k: string): string => [...at.filter((x): x is string => typeof x === 'string'), k].join('.');

/** 两边都动过的一个对象（一行，或行里的一层 / 数组里的一项）：逐个字段合。b = 底，没有 = 两边各自新添的 */
function mergeFields(p: Policy, b: Row | undefined, l: Row, c: Row, w: Walk): Row {
  const out: Row = {};
  const seen = new Set<string>([TOUCHED]);
  const take = (f: string, from: Row): void => { if (from[f] !== undefined) out[f] = from[f]; };
  const lose = (u: string, f: readonly string[], side: Side): void => {
    const now = side === 'local' ? l : c, was = side === 'local' ? c : l;
    w.parts.push({ at: w.at, u: unitOf(w.at, u), f: [...f], now: only(now, f), was: only(was, f) });
  };

  for (const g of p.groups ?? []) {
    for (const f of g.f) seen.add(f);
    const fs = g.f.filter(f => l[f] !== undefined || c[f] !== undefined || b?.[f] !== undefined);
    if (!fs.length) continue;
    const lc = fs.some(f => !same(l[f], b?.[f])), cc = fs.some(f => !same(c[f], b?.[f]));
    if (!cc || fs.every(f => same(l[f], c[f]))) { fs.forEach(f => take(f, l)); continue; }
    if (!lc) { fs.forEach(f => take(f, c)); continue; }
    const side = g.pick ? g.pick(l, c, w.win) : w.win;
    fs.forEach(f => take(f, side === 'local' ? l : c));
    lose(g.u, fs, side);
  }

  for (const k of new Set([...Object.keys(l), ...Object.keys(c)])) {
    if (seen.has(k)) continue;
    const lv = l[k], cv = c[k], bv = b?.[k];
    // 加起来的先算：两边各加了同样多，值也会一样
    if (b && (p.sum?.includes(k) || p.each === 'sum')) { out[k] = Math.max(0, num(lv) + num(cv) - num(bv)); continue; }
    if (same(lv, cv)) { take(k, l); continue; }
    if (p.on?.includes(k)) { if (lv === true || cv === true) out[k] = true; else take(k, w.win === 'local' ? l : c); continue; }
    if (p.max?.includes(k) || p.each === 'max') { take(k, bigger(cv, lv) ? c : l); continue; }
    if (p.first?.includes(k)) { take(k, lv === undefined || (cv !== undefined && bigger(lv, cv)) ? c : l); continue; }
    const lc = !same(lv, bv), cc = !same(cv, bv);
    if (!cc) { take(k, l); continue; }
    if (!lc) { take(k, c); continue; }
    if (p.sum?.includes(k) || p.each === 'sum') { take(k, w.win === 'local' ? l : c); continue; }
    const list = p.lists?.[k];
    if (list && (Array.isArray(lv) || Array.isArray(cv))) { out[k] = mergeList(list, bv, lv, cv, k, w); continue; }
    if (isPlain(lv) && isPlain(cv)) {
      out[k] = mergeFields(p.deep?.[k] ?? {}, isPlain(bv) ? bv : undefined, lv, cv, { ...w, at: [...w.at, k] });
      continue;
    }
    take(k, w.win === 'local' ? l : c);
    lose(k, [k], w.win);
  }
  return out;
}

export const itemKey = (x: unknown): string => {
  if (!isPlain(x)) return stableStringify(x);
  const id = x.id ?? x.key ?? x.at ?? (isDate(x.createdAt) ? x.createdAt.toISOString() : x.createdAt);
  return id === undefined || id === null ? stableStringify(x) : String(id);
};
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** 按 id 合的数组：新添的都留，一边删掉、另一边没动过的跟着删；顺序跟新的那边，多出来的接在后面 */
function mergeList(p: Policy, b: unknown, l: unknown, c: unknown, k: string, w: Walk): unknown[] {
  const map = (v: unknown): Map<string, unknown> => { const m = new Map<string, unknown>(); for (const x of arr(v)) if (!m.has(itemKey(x))) m.set(itemKey(x), x); return m; };
  const bm = map(b), lm = map(l), cm = map(c);
  const [first, second] = w.win === 'local' ? [lm, cm] : [cm, lm];
  const out: unknown[] = [];
  for (const id of [...first.keys(), ...[...second.keys()].filter(x => !first.has(x))]) {
    const lv = lm.get(id), cv = cm.get(id), bv = bm.get(id);
    const had = bm.has(id);
    if (lm.has(id) && cm.has(id)) {
      if (same(lv, cv) || (had && same(cv, bv))) out.push(lv);
      else if (had && same(lv, bv)) out.push(cv);
      else if (isPlain(lv) && isPlain(cv)) out.push(mergeFields(p, isPlain(bv) ? bv : undefined, lv, cv, { ...w, at: [...w.at, k, { id }] }));
      else out.push(w.win === 'local' ? lv : cv);
      continue;
    }
    const mine = lm.has(id) ? lv : cv;
    if (!had || !same(mine, bv)) out.push(mine);
  }
  return out;
}

// ── 整张表 ──────────────────────────────────────────────────────────────────

/** 同一个本周目标两台各领了一遍：side 那边 at 时刻领的那次作废（没有目标的 id 可对，靠时刻找那条奖励记录） */
export interface TwiceWon { side: Side; at: number }

export interface RowsCtx {
  /** 爬塔那一套听谁的 */
  world?: Side;
  /** 两边都爬过：当前这一趟（状态 / 血量 / 今天爬到哪）也整套跟着 world 那边，哪怕只有一边变了 */
  follow?: boolean;
  /** 合并之后的任务行：一天做了几次要封顶 */
  todos?: readonly Row[];
  /** 合并之后的等级门槛（设置里那份；没有就用属性自带的） */
  thresholds?: readonly number[];
  /** 合完之后每一项该有多少点、其中多少是记录加的（见 COUNTED） */
  points?: Readonly<Record<string, number>>;
  records?: Readonly<Record<string, number>>;
  /** SP 的找补（同一张委托两台各领了一遍，见 RowsResult.sp） */
  sp?: number;
  /** 本周目标两台各领了一遍奖励（见 RowsResult.twice）：多出来的那条记录去掉 */
  twice?: readonly TwiceWon[];
}
export interface RowsInput {
  table: string;
  /** 上次两边对齐时的样子（上云口径）。null = 没有留（刚升级上来 / 第一次碰面）：分不出删没删，两边多出来的都留 */
  base: readonly Row[] | null;
  /** 本机的行（上云口径） */
  local: readonly Row[];
  /** 云端的行（日期已经还原；可能带着别的设备传的、这台不传的字段） */
  cloud: readonly Row[];
  /** 云端这张表最后一次被写的时刻：行上没有时间戳的（老版本写的）拿它顶 */
  cloudAt?: number;
  /** 比较前先过一遍上云口径 */
  strip?: (row: Row) => Row;
  ctx?: RowsCtx;
  /** 都留着：没动过、又被另一边删掉的也留（缩水保护拦下来、用户选了「都留着」） */
  keepAll?: boolean;
  /**
   * 两份不相干的档案合成一份：主的是哪边（记录多的那边）。名字、设置、爬塔、成就的叫法用主的。
   * 不设 = 同一份档案的两个副本，时间比不出来就用本机的
   */
  main?: Side;
}
export interface RowsResult {
  rows: Row[];
  /** 本机 / 云端各会少几行（缩水保护看它） */
  lostLocal: number;
  lostCloud: number;
  kept: KeptRow[];
  /** 同一张委托两台各领了一遍：多领的 SP */
  sp: number;
  /** 同一个本周目标两台各领了一遍 */
  twice: TwiceWon[];
}

const stampOf = (r: Row | undefined, b: Row | undefined): number => {
  const t = num(r?.[TOUCHED]);
  if (t && t !== num(b?.[TOUCHED])) return t;
  const u = toTime(r?.updatedAt);
  return u && u !== toTime(b?.updatedAt) ? u : 0;
};
/** 一行里最晚的那个时刻（做完、归档、上次互动……）：老版本写的行没有时间戳，拿它凑合着比 */
function latestIn(v: unknown, now = Date.now()): number {
  if (isDate(v) || (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v))) { const t = toTime(v); return t <= now ? t : 0; }
  if (Array.isArray(v)) return v.reduce<number>((m, x) => Math.max(m, latestIn(x, now)), 0);
  if (isPlain(v)) return Object.values(v).reduce<number>((m, x) => Math.max(m, latestIn(x, now)), 0);
  return 0;
}
/** 两边都改过同一处：听新的那边。实在说不出时间就听 prefer 的，另一份反正留着 */
function winnerOf(b: Row | undefined, l: Row, c: Row, cloudAt: number, prefer: Side): Side {
  const lt = stampOf(l, b), ct = stampOf(c, b);
  const vs = (x: number, y: number): Side => (x === y ? prefer : x > y ? 'local' : 'cloud');
  // 另一台的钟走快了：改动不可能晚于它推上来的时刻
  if (lt && ct) return vs(lt, cloudAt ? Math.min(ct, cloudAt) : ct);
  if (lt && cloudAt) return vs(lt, cloudAt);
  return vs(latestIn(l), latestIn(c));
}

const dayOf = (v: unknown): string => { const t = toTime(v); if (!t) return ''; const d = new Date(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

let seq = 0;
const keptId = (table: string, key: string): string => `${table}:${key}:${Date.now().toString(36)}${(seq++).toString(36)}`;

export function mergeRows(inp: RowsInput): RowsResult {
  const { table, ctx = {} } = inp;
  const strip = inp.strip ?? ((r: Row) => r);
  const sig = (r: Row): string => stableStringify(comparableRow(table, strip(r)));
  const index = (rows: readonly Row[]): Map<string, { r: Row; s: string }> => {
    const m = new Map<string, { r: Row; s: string }>();
    for (const r of rows) { const k = rowKeyOf(table, r); if (!m.has(k)) m.set(k, { r, s: sig(r) }); }
    return m;
  };
  const L = index(inp.local), C = index(inp.cloud), B = inp.base ? index(inp.base) : null;
  const prefer: Side = inp.main ?? 'local';
  const res: RowsResult = {
    rows: [], lostLocal: 0, lostCloud: 0, kept: [], sp: 0, twice: [],
  };
  const out = new Map<string, Row>();
  const keep = (key: string, row: Row, more: Pick<KeptRow, 'parts' | 'gone'>): void => {
    // 设置 / 档案一处一条：那一行没有「名字」，标题用改的是什么
    if (more.parts && (table === 'settings' || table === 'users')) {
      for (const p of more.parts) res.kept.push({ id: keptId(table, key), table, key, title: partTitle(table, p.u, { attr: id => id }), parts: [p] });
      return;
    }
    res.kept.push({ id: keptId(table, key), table, key, title: rowTitle(table, row), ...more });
  };

  // 整张跟着一边走的：爬塔的三张；两份档案合成一份时的名字 / 设置
  const whole: Side | null = WORLD_TABLES.has(table) ? (ctx.world ?? prefer) : inp.main && SINGLE_ROW_TABLES.has(table) && table !== 'battleStates' ? inp.main : null;
  if (whole) {
    const [from, rest] = whole === 'local' ? [L, C] : [C, L];
    // 心魔打完就是空的：空着也算数。名字 / 设置不会是空的，空了 = 那边没有，用另一边的
    for (const [k, v] of from.size || WORLD_TABLES.has(table) ? from : rest) out.set(k, v.r);
  } else {
    for (const k of new Set([...L.keys(), ...C.keys()])) {
      const l = L.get(k), c = C.get(k), b = B?.get(k);
      if (l && c) {
        if (l.s === c.s && !(b && b.s !== l.s && ADDS.has(table))) { out.set(k, table === 'navigatorMemos' ? mergeMemoBookkeeping(l.r, c.r) : newerStamp(l.r, c.r)); continue; }
        if (b && l.s === b.s) { out.set(k, c.r); continue; }
        if (b && c.s === b.s) { out.set(k, l.r); continue; }
        out.set(k, both(k, b?.r, l.r, c.r));
        continue;
      }
      const mine = (l ?? c)!;
      if (!b) { out.set(k, mine.r); continue; }                  // 一边新添的（或者没有底，分不出是不是删的）
      const moved = mine.s !== b.s && !selfMoved(b.r, mine.r);
      if (!moved && !inp.keepAll) continue;                      // 另一边删了、这边没动过：跟着删
      out.set(k, mine.r);
      if (moved && ASK_GONE.has(table)) keep(k, mine.r, { gone: mine.r });
    }
  }

  if (table === 'activities') dropDoubles();
  if (table === 'callingCards') onePinned();
  // 点数按底数 + 记录算，等级按合完的门槛算（一边改了升级门槛、另一边加了点）
  if (table === 'attributes' && ctx.points) for (const [k, r] of out) {
    const row = { ...r };
    row.points = Math.max(0, Math.round(ctx.points[k] ?? num(r.points)));
    row.level = levelForPoints(num(row.points), ctx.thresholds?.length ? ctx.thresholds : arr(row.levelThresholds) as number[]);
    row[COUNTED] = { points: row.points, records: ctx.records?.[k] ?? 0 };
    out.set(k, row);
  }
  if (table === 'battleStates' && ctx.follow && ctx.world) for (const [k, r] of out) {
    const from = (ctx.world === 'local' ? L : C).get(k)?.r;
    if (!from) continue;
    const row = { ...r };
    for (const f of RUN) delete row[f];
    out.set(k, { ...row, ...only(from, RUN) });
  }
  if (table === 'battleStates' && ctx.sp) for (const [k, r] of out) {
    out.set(k, { ...r, sp: Math.max(0, num(r.sp) - ctx.sp), totalSpEarned: Math.max(0, num(r.totalSpEarned) - ctx.sp) });
  }

  for (const k of L.keys()) if (!out.has(k)) res.lostLocal++;
  for (const k of C.keys()) if (!out.has(k)) res.lostCloud++;
  res.rows = [...out.values()];
  return res;

  /** 两边都改了同一条（或者都新添了同一条） */
  function both(key: string, b: Row | undefined, l: Row, c: Row): Row {
    // 系统自带的成就 / 技能：两份档案合一时叫法跟主的，不看谁先动过（新档案开机就会动一遍进度）
    const win = inp.main && (table === 'achievements' || table === 'skills') ? inp.main : winnerOf(b, l, c, inp.cloudAt ?? 0, prefer);
    const pick = (s: Side): Row => (s === 'local' ? l : c);
    switch (table) {
      case 'navigatorSessions': return mergeSessionRows(l, c);
      case 'navigatorMemos': {
        const row = mergeMemoRows(pick(win), pick(other(win)));
        const [now, was] = [only(pick(win), ['text']), only(pick(other(win)), ['text'])];
        if (worthKeeping(table, 'text', now, was)) keep(key, row, { parts: [{ at: [], u: 'text', f: ['text'], now, was }] });
        return row;
      }
      case 'todoCompletions': {
        // 有底：两边各做了几次加起来，不超过这条任务一天要做的次数；没有底分不清是不是同一次，取多的
        const lc = num(l.count), cc = num(c.count);
        const todo = ctx.todos?.find(t => t.id === l.todoId);
        const cap = !todo ? Math.max(lc, cc) : todo.frequency === 'count' ? num(todo.targetCount) || 1 : 1;
        const n = inp.base && !inp.main ? lc + cc - num(b?.count) : Math.max(lc, cc);
        return { ...l, count: Math.max(1, lc > cap || cc > cap ? Math.max(lc, cc) : Math.min(cap, n)) };
      }
      case 'dailyDivinations': case 'dailyEvents':
        // 一天只有一张：两台各抽了一张，算先抽的
        if (l.id !== c.id) return toTime(c.createdAt) && toTime(c.createdAt) < (toTime(l.createdAt) || Infinity) ? c : l;
        break;
      case 'quests': {
        // 领过的算数（都领了取早的，多领的 SP 退回去）；都没领，换过一张的那边算数
        const lt = toTime(l.claimedAt), ct = toTime(c.claimedAt);
        if (lt && ct) {
          if (B && !toTime(b?.claimedAt)) res.sp += num(l.rewardSp);
          return lt <= ct ? l : c;
        }
        if (lt || ct) return lt ? l : c;
        return !!l.swapped === !!c.swapped ? pick(win) : l.swapped ? l : c;
      }
      case 'skills':
        // 赐福是用户自己开关的（第 22 批），「解锁优先」会把关掉的又打开：改得新的那份算
        if (key.startsWith('blessing_')) return toTime(c.updatedAt) > toTime(l.updatedAt) ? c : l;
        break;
      case 'attributes':
        return stamped(mergeFields(POLICIES.attributes, b, l, c, { win, at: [], parts: [] }), l, c); // 点数另算（ctx.points）
      default:
    }
    if (table === 'weeklyGoals' && B && l.completed && c.completed && !b?.completed) {
      res.twice.push({ side: other(win), at: toTime(pick(other(win)).completedAt) });
    }
    const parts: KeptPart[] = [];
    const world = table === 'battleStates' ? (ctx.world ?? win) : win;
    const row = mergeFields(POLICIES[table] ?? {}, b, l, c, { win: world, at: [], parts });
    if (table === 'battleStates') {
      const borrow = mergeBorrow(l.borrow as BorrowRow | undefined, c.borrow as BorrowRow | undefined);
      if (borrow) row.borrow = borrow;
      for (const [k, n] of [['orgOpRewards', 200], ['orgRaidRewards', 100]] as const) if (Array.isArray(row[k])) row[k] = (row[k] as unknown[]).slice(-n);
    }
    if (table === 'wishes' && Array.isArray(row.progressHistory)) {
      row.progressHistory = (row.progressHistory as Row[]).slice().sort((x, y) => toTime(x.at) - toTime(y.at)).slice(-12);
    }
    const worth = parts.filter(p => worthKeeping(table, p.u, p.now, p.was));
    if (worth.length) keep(key, row, { parts: worth });
    return stamped(row, l, c);
  }

  function selfMoved(b: Row, mine: Row): boolean {
    const auto = SELF_MOVING[table];
    if (!auto) return false;
    const x = comparableRow(table, strip(b)), y = comparableRow(table, strip(mine));
    return [...new Set([...Object.keys(x), ...Object.keys(y)])].every(k => auto.has(k) || same(x[k], y[k]));
  }

  /**
   * 两台各自记了一遍的同一件事，只留一条（点数按留下的记录算，自然跟着退）：
   *   同一天、同一项的逆流（各扣了 1 点）；升到同一级的那条「升级」；同一个本周目标的奖励（ctx.twice）。
   */
  function dropDoubles(): void {
    const tag = (r: Row): string => {
      if (r.category === 'level_up') return `lv|${String(r.description)}`;
      if (r.category !== 'countercurrent') return '';
      return `cc|${dayOf(r.date)}|${Object.entries((r.pointsAwarded ?? {}) as Row).filter(([, n]) => num(n) < 0).map(([id]) => id).join()}`;
    };
    const fresh = (s: Side): Row[] => {
      const [m, not] = s === 'local' ? [L, C] : [C, L];
      return [...m].filter(([k]) => !not.has(k) && !B?.has(k)).map(([, v]) => v.r);
    };
    const mine = new Set(fresh('local').map(tag).filter(Boolean));
    if (mine.size) for (const r of fresh('cloud')) if (mine.has(tag(r))) out.delete(rowKeyOf(table, r));
    for (const w of ctx.twice ?? []) {
      const r = fresh(w.side).find(x => x.category === 'weekly_goal' && Math.abs(toTime(x.date) - w.at) < 60_000);
      if (r) out.delete(rowKeyOf(table, r));
    }
  }

  /** 钉在首页的倒计时只有一张 */
  function onePinned(): void {
    const pins = [...out].filter(([, r]) => r.pinned === true && r.archived !== true);
    if (pins.length < 2) return;
    pins.sort(([, a], [, x]) => num(x[TOUCHED]) - num(a[TOUCHED]) || toTime(x.createdAt) - toTime(a.createdAt));
    for (const [k, r] of pins.slice(1)) out.set(k, { ...r, pinned: false });
  }
}

const stamped = (row: Row, l: Row, c: Row): Row => { const t = Math.max(num(l[TOUCHED]), num(c[TOUCHED])); if (t) row[TOUCHED] = t; return row; };
/** 内容一样：留本机那行，时间戳跟新的 */
const newerStamp = (l: Row, c: Row): Row => (num(c[TOUCHED]) > num(l[TOUCHED]) ? { ...l, [TOUCHED]: c[TOUCHED] } : l);

/**
 * 上次写上去、没等到回执的那份（mine），云端收到过没有——别的设备可能又在它上面改过，看不出原样了。
 * 收到了就得拿它当底：还拿更早的底来比，自己那次的改动会算两遍（点数多加一次）。
 * true / false = 看得出来；null = 说不准（改的那几行对面也动过）。
 */
export function landed(table: string, base: readonly Row[] | null, mine: readonly Row[], cloud: readonly Row[]): boolean | null {
  const index = (rows: readonly Row[]) => new Map(rows.map(r => [rowKeyOf(table, r), stableStringify(comparableRow(table, r))] as const));
  const [b, m, c] = [index(base ?? []), index(mine), index(cloud)];
  const ids = new Set(cloud.map(r => r.id));
  let fresh = 0;
  for (const r of mine) {
    const k = rowKeyOf(table, r);
    if (b.get(k) === m.get(k)) continue;
    // 自己新添的那条在云端（id 是自己起的），或改过的那条原样在云端
    if ((!b.has(k) && ids.has(r.id)) || c.get(k) === m.get(k)) return true;
    if (!b.has(k)) fresh++;
  }
  if (fresh) return false;
  const gone = [...b.keys()].filter(k => !m.has(k));
  return gone.length ? gone.every(k => !c.has(k)) : null;
}

/** 从 from 到 to 变了几条：新添 / 改过 / 删掉各算一条，只数用户认得出的那几类（都是上云口径的行） */
export function countChanges(table: string, from: readonly Row[], to: readonly Row[]): number {
  const index = (rows: readonly Row[]) => new Map(rows.map(r => [rowKeyOf(table, r), { r, s: stableStringify(comparableRow(table, r)) }] as const));
  const [a, b] = [index(from), index(to)];
  let n = 0;
  for (const [k, v] of b) if (a.get(k)?.s !== v.s && countsAsOne(table, v.r)) n++;
  for (const [k, v] of a) if (!b.has(k) && countsAsOne(table, v.r)) n++;
  return n;
}

/**
 * 借来的面具（第 8 轮）：同一周取用得多的那边（借着的面具取新借的），不同周取新的那周——
 * 不然两台设备各用一场，合并后又能多用。
 */
type BorrowRow = { weekKey?: string; battles?: number; mask?: { at?: string } };
function mergeBorrow(a: BorrowRow | undefined, b: BorrowRow | undefined): BorrowRow | undefined {
  if (!a || !b) return a ?? b;
  if (a.weekKey !== b.weekKey) return String(a.weekKey) > String(b.weekKey) ? a : b;
  const [hi, lo] = (a.battles ?? 0) >= (b.battles ?? 0) ? [a, b] : [b, a];
  const mask = hi.mask && lo.mask ? (String(hi.mask.at ?? '') >= String(lo.mask.at ?? '') ? hi.mask : lo.mask) : hi.mask ?? lo.mask;
  return { ...hi, ...(mask ? { mask } : {}) };
}

// ── 爬塔那一套听谁的 ─────────────────────────────────────────────────────────

export interface WorldSide { strata: readonly Row[]; shadows: readonly Row[]; personas: readonly Row[]; battle?: Row }
const newestStamp = (w: WorldSide): number => Math.max(0, num(w.battle?.[TOUCHED]), ...[...w.strata, ...w.shadows, ...w.personas].map(r => num(r[TOUCHED])));
/**
 * 两边都动过的时候，爬塔那一套（区层 / 心魔 / 面具 / 血量）听谁的：
 * 只有一边真的爬过（区层或心魔变了）就听它的；都爬过听新的那边，说不出时间听本机的。
 */
export function worldWinner(climbed: { local: boolean; cloud: boolean }, l: WorldSide, c: WorldSide, prefer: Side = 'local'): Side {
  if (climbed.local !== climbed.cloud) return climbed.local ? 'local' : 'cloud';
  const a = newestStamp(l), b = newestStamp(c);
  return a === b ? prefer : a > b ? 'local' : 'cloud';
}
/** 爬到哪了：「第 27 层」（同步记录里给人看） @copy */
export function whereOf(w: WorldSide): string {
  const st = [...w.strata].sort((a, b) => toTime(b.createdAt) - toTime(a.createdAt))[0];
  if (!st) return '还没进塔';
  const at = (arr(st.nodes) as Row[]).find(n => n.id === st.currentNodeId);
  const floor = num(st.baseFloor) + num(at?.floor);
  return floor > 0 ? `第 ${floor} 层` : '塔门口';
}
export const snapWorld = (w: WorldSide): WorldSnap =>
  ({ strata: [...w.strata], shadows: [...w.shadows], personas: [...w.personas], run: only(w.battle ?? {}, RUN), where: whereOf(w) });
export const WORLD_RUN_FIELDS: readonly string[] = RUN;
