/**
 * ledgerPeriods.ts — 记账周期（第 38 批 r）。
 *
 * 一期 = 预算管的那一段日子。切法两种：自然月（每月 1 号起），或按发薪日（每月 2–31 号起，短月没有这天就落在月底）。
 *
 * 以前切法只有「现在的设置」一份：一改，过去每一期都按新切法重新划，预算却还按旧月份存着——
 * 11 月的预算会跑到「11/25 – 12/24」头上，两种切法起始月相同的那一期还会共用一个键。
 * 现在切法是一串**带生效日的规则**：改了从下一期起生效，过去的日子照当时的规则算。
 * 新旧对不齐时，中间空出来的那几天自成一期（过渡期），预算和要记够的天数按天数折算；
 * 空档只有三天以内的话不单算，并进后面那一期。
 *
 * 纯函数，不碰 store。
 */
import { monthLabel } from '@/utils/ledgerFormat';
import type { LedgerCycleRule } from '@/types';

export type CycleRule = LedgerCycleRule;

export interface LedgerPeriod {
  /** 自然月整月 = 'YYYY-MM'；其余 = 起始日 'YYYY-MM-DD'。预算、奖励都按它记 */
  key: string;
  start: string;
  end: string;
  /** 这一期一共几天 */
  days: number;
  /** 同一个切法下，完整的一期是几天（过渡期按 days / fullDays 折算） */
  fullDays: number;
  /** 过渡期：换切法时空出来的一小段 */
  short: boolean;
  /** 自然月整月（页面上叫「本月」，其余叫「本期」） */
  monthly: boolean;
  /** 每月几号起算（1 = 自然月） */
  day: number;
  label: string;
}

/** 换切法时空出来的日子不超过这么多天，就并进后面那一期（一两天的预算没有意义） */
export const MERGE_GAP_DAYS = 3;
export const NATURAL_MONTH: readonly CycleRule[] = [{ from: '', day: 1 }];

const DAY_MS = 86_400_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-\d{2}$/;
const pad2 = (n: number) => String(n).padStart(2, '0');
const dateOf = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const keyOf = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const daysInMonth = (y: number, m0: number) => new Date(y, m0 + 1, 0).getDate();

/** 往后（往前）挪几天 */
export function shiftDay(key: string, delta: number): string {
  const d = dateOf(key);
  d.setDate(d.getDate() + delta);
  return keyOf(d);
}
/** b − a 差几天（同一天 = 0） */
export const dayDiff = (a: string, b: string): number => Math.round((dateOf(b).getTime() - dateOf(a).getTime()) / DAY_MS);
const spanDays = (a: string, b: string) => dayDiff(a, b) + 1;

/** y 年 m0 月（0 起）的起算日：短月没有这天就落在月底 */
const gridDay = (y: number, m0: number, day: number): string => {
  const d = new Date(y, m0, 1);
  const yy = d.getFullYear();
  const mm = d.getMonth();
  return `${yy}-${pad2(mm + 1)}-${pad2(Math.min(day, daysInMonth(yy, mm)))}`;
};
/** 不晚于 key 的最近一个起算日 */
const gridStartOn = (key: string, day: number): string => {
  const [y, m] = key.split('-').map(Number);
  const here = gridDay(y, m - 1, day);
  return key >= here ? here : gridDay(y, m - 2, day);
};
/** 起算日 start 的下一个起算日 */
const gridNext = (start: string, day: number): string => {
  const [y, m] = start.split('-').map(Number);
  return gridDay(y, m, day);
};

const validDay = (n: unknown): number => {
  const d = Math.round(Number(n));
  return Number.isFinite(d) ? Math.max(1, Math.min(31, d)) : 1;
};

/** 规整一串规则：按生效日排好、第一条补成「从头」、同一天生效的留最后一条、前后一样的合掉 */
export function normalizeRules(raw: unknown): CycleRule[] {
  const list: CycleRule[] = [];
  for (const r of Array.isArray(raw) ? raw : []) {
    if (!r || typeof r !== 'object') continue;
    const from = String((r as CycleRule).from ?? '');
    if (from !== '' && !DATE_RE.test(from)) continue;
    list.push({ from, day: validDay((r as CycleRule).day) });
  }
  list.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  const out: CycleRule[] = [];
  for (const r of list) {
    const last = out[out.length - 1];
    if (!last) { out.push({ from: '', day: r.day }); continue; }
    if (r.from === last.from) { last.day = r.day; continue; }
    if (r.day === last.day) continue;
    out.push(r);
  }
  return out.length ? out : [{ from: '', day: 1 }];
}

const mdLabel = (k: string) => { const [, m, d] = k.split('-'); return `${Number(m)}/${Number(d)}`; };

/** 某一天落在哪一期 */
export function periodOf(rules: readonly CycleRule[], dateKey: string): LedgerPeriod {
  const rs = rules.length ? rules : NATURAL_MONTH;
  let i = rs.length - 1;
  while (i > 0 && rs[i].from > dateKey) i--;
  const { from, day } = rs[i];
  const until = rs[i + 1]?.from; // 下一条规则接手的那天

  let start = gridStartOn(dateKey, day);
  let next = gridNext(start, day);
  let fullDays = dayDiff(start, next);
  if (i > 0) {
    if (start < from) {
      // 这条规则是从格子中间接手的：前半截归上一条规则
      start = from;
      if (dayDiff(from, next) <= MERGE_GAP_DAYS) {
        const after = gridNext(next, day);
        fullDays = dayDiff(next, after);
        next = after;
      }
    } else {
      // 本身是完整的一格，但前面那点空档太短、并进来了
      const head = gridStartOn(from, day);
      if (head < from && gridNext(head, day) === start && dayDiff(from, start) <= MERGE_GAP_DAYS) start = from;
    }
  }
  let end = shiftDay(next, -1);
  if (until && end >= until) end = shiftDay(until, -1);

  const days = spanDays(start, end);
  const monthly = day === 1 && start.endsWith('-01') && days === fullDays;
  const key = monthly ? start.slice(0, 7) : start;
  return {
    key, start, end, days, fullDays, monthly, day,
    short: days < fullDays,
    label: monthly ? monthLabel(key) : `${mdLabel(start)} – ${mdLabel(end)}`,
  };
}

/** 上一期 / 下一期 */
export const prevPeriod = (rules: readonly CycleRule[], p: LedgerPeriod): LedgerPeriod => periodOf(rules, shiftDay(p.start, -1));
export const nextPeriod = (rules: readonly CycleRule[], p: LedgerPeriod): LedgerPeriod => periodOf(rules, shiftDay(p.end, 1));

/**
 * 键 → 那一期。认两种写法：起始日 'YYYY-MM-DD'，和 'YYYY-MM'。
 * 'YYYY-MM' 在自然月就是那个月；在发薪日周期里是老数据的写法——「从那个月起算的那一期」。
 */
export function periodByKey(rules: readonly CycleRule[], key: string): LedgerPeriod | null {
  if (DATE_RE.test(key)) return periodOf(rules, key);
  if (!MONTH_RE.test(key)) return null;
  const first = periodOf(rules, `${key}-01`);
  if (first.key === key) return first;
  const [y, m] = key.split('-').map(Number);
  let p = periodOf(rules, `${key}-${pad2(daysInMonth(y, m - 1))}`);
  // 换切法的那个月里可能有两期都从这个月起算：取早的那期
  while (prevPeriod(rules, p).start.slice(0, 7) === key) p = prevPeriod(rules, p);
  return p;
}

/** 从 fromKey 那期到 toKey 那期（含两头），早的在前；最多 max 期（只留靠后的） */
export function periodsBetween(rules: readonly CycleRule[], fromKey: string, toKey: string, max = 36): LedgerPeriod[] {
  const out: LedgerPeriod[] = [];
  const stop = periodOf(rules, fromKey).start;
  let p = periodOf(rules, toKey);
  while (out.length < max) {
    if (p.start < stop) break;
    out.push(p);
    p = prevPeriod(rules, p);
  }
  return out.reverse();
}

export interface CycleChange {
  rules: CycleRule[];
  /** same = 本来就是这个切法（或把还没生效的改动撤了）；now = 立刻生效；next = 下一期起 */
  effect: 'same' | 'now' | 'next';
  /** 生效后的第一期（effect='next' 时；可能是过渡期） */
  first?: LedgerPeriod;
  /** 第一个完整的周期（first 是过渡期时才和它不同） */
  firstFull?: LedgerPeriod;
}

/**
 * 改切法。used = 用户已经用过预算：从下一期起生效（正在走的这期不动）；没用过就直接换掉，从头按新的算。
 * 还没生效的旧改动会被这次替掉；改回现在的切法 = 撤销。
 */
export function changeCycle(rules: readonly CycleRule[], day: number, today: string, used: boolean): CycleChange {
  const d = validDay(day);
  const active = normalizeRules(rules.filter(r => r.from === '' || r.from <= today));
  const now = active[active.length - 1].day;
  if (!used) {
    const same = active.length === 1 && now === d;
    return { rules: [{ from: '', day: d }], effect: same ? 'same' : 'now' };
  }
  if (now === d) return { rules: active, effect: 'same' };
  const from = shiftDay(periodOf(active, today).end, 1);
  const next = [...active, { from, day: d }];
  const first = periodOf(next, from);
  return { rules: next, effect: 'next', first, firstFull: first.short ? nextPeriod(next, first) : first };
}

/** 现在生效的是每月几号起算（1 = 自然月）；pending = 已经定了、还没生效的那条 */
export function cycleInForce(rules: readonly CycleRule[], today: string): { day: number; pending?: CycleRule } {
  const rs = normalizeRules(rules);
  let i = rs.length - 1;
  while (i > 0 && rs[i].from > today) i--;
  return { day: rs[i].day, ...(rs[i + 1] ? { pending: rs[i + 1] } : {}) };
}

// @copy
export const cycleDayLabel = (day: number): string => (day <= 1 ? '自然月' : `每月 ${day} 号起`);

// ── 这一期从哪天开始算「在记账」 ──────────────────────────────

/** 整期要记够这么多天，才计入「攒下」和期末奖励 */
export const FULL_PERIOD_MIN_DAYS = 10;

export interface PeriodTerms {
  /** 从哪天算起：账本是这一期半路开始记的，就从第一笔那天 */
  start: string;
  /** 从 start 到期末几天 */
  days: number;
  /** 半路开始的（第一期） */
  late: boolean;
  /** 这一期要记够几天（过渡期、半路开始的按天数折算） */
  minDays: number;
}
/** firstDay = 账本里最早一笔的日期 */
export function periodTerms(p: LedgerPeriod, firstDay?: string): PeriodTerms {
  const late = !!firstDay && firstDay > p.start && firstDay <= p.end;
  const start = late ? firstDay : p.start;
  const days = spanDays(start, p.end);
  const minDays = days >= p.fullDays ? FULL_PERIOD_MIN_DAYS : Math.max(1, Math.ceil((FULL_PERIOD_MIN_DAYS * days) / p.fullDays));
  return { start, days, late, minDays };
}
