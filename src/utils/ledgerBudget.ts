/**
 * ledgerBudget.ts — 一期预算的规则（第 38 批 r）。纯函数，不碰 store。
 *
 * 三件事：
 *   · 预算那一行怎么写：定 / 改 / 删 / 从上一期沿用。奖励按**期初定下的数**判（头 3 天内随便改，之后再改只影响显示）——
 *     以前按最后那个数判，月底把预算往上一拉就稳赢；
 *   · 现在花到哪了：剩多少、今天还能花多少、照这个速度期末会花多少；
 *   · 该不该提醒一句（只算数，怎么说、什么时候说由助手那边定）。
 */
import type { Budget, LedgerEntry } from '@/types';
import { fmtMoney, roundMoney } from '@/utils/ledgerFormat';
import { isSpend, ledgerFirstDay, spendDayOf, expenseOf } from '@/utils/ledgerMath';
import { dayDiff, periodByKey, periodTerms, prevPeriod, type CycleChange, type CycleRule, type LedgerPeriod } from '@/utils/ledgerPeriods';

/** 定下来的头几天（含当天）还能随便改，改了都算数；过了就锁住，奖励按锁住的数判 */
export const BUDGET_LOCK_DAYS = 3;

/** 奖励按哪个数判：期初定下的；老数据没有这一项，按现在的数 */
export const rewardLimitOf = (b?: Budget): number | undefined =>
  b?.monthlyLimit == null ? undefined : (b.baseline ?? b.monthlyLimit);

/** 奖励的标准锁住了没有（锁住之后再改预算，只影响显示） */
export const budgetLocked = (b: Budget | undefined, today: string): boolean =>
  !!b && b.baseline != null && !!b.baselineOn && dayDiff(b.baselineOn, today) >= BUDGET_LOCK_DAYS;

/**
 * 定 / 改这一期的预算。
 * asGoal：新一期第一次打开时的规划窗里定的——哪怕已经是期中，也算这一期的目标（那是用户这一期第一次看到它）。
 */
export function withLimit(
  row: Budget | undefined, period: LedgerPeriod, limit: number, today: string, opts: { asGoal?: boolean } = {},
): Budget {
  const base: Budget = row ?? { id: period.key, period: period.key, createdAt: new Date() };
  const { carriedFrom: _c, fullLimit: _f, removedOn: _r, ...rest } = base;
  void _c; void _f; void _r; // 用户亲手定过：不再标「沿用上期」，也不再是折算出来的数
  const next: Budget = { ...rest, monthlyLimit: roundMoney(limit) };
  if (opts.asGoal || (base.baseline == null && base.monthlyLimit == null)) {
    next.baseline = next.monthlyLimit;
    next.baselineOn = today;
  } else if (base.baseline == null) {
    // 升级前就有的预算：锁在它当时的数上（从期初算起，过了头 3 天就不跟着改了）
    const fresh = dayDiff(period.start, today) < BUDGET_LOCK_DAYS;
    next.baseline = fresh ? next.monthlyLimit : base.monthlyLimit;
    next.baselineOn = period.start;
  } else if (!budgetLocked(base, today)) {
    next.baseline = next.monthlyLimit;
  }
  return next;
}

/**
 * 删掉这一期的预算。留一行空的：没有它，下次打开又会从上一期沿用回来；
 * 期初定下的数也留着——删了再定一个高的，奖励照旧按原来那个判。
 */
export function withoutLimit(row: Budget, period: LedgerPeriod, today: string): Budget {
  const { monthlyLimit, carriedFrom: _c, fullLimit: _f, savingsGoal: _g, ...rest } = row;
  void _c; void _f; void _g;
  const kept = rest.baseline == null && monthlyLimit != null ? { baseline: monthlyLimit, baselineOn: period.start } : {};
  return { ...rest, ...kept, removedOn: today };
}

/** 折成整期是多少：折算出来的过渡期预算记着原数；自己给短的一期定的，按天数放大 */
function fullLimitOf(row: Budget, p: LedgerPeriod, firstDay?: string): number {
  if (row.fullLimit != null) return row.fullLimit;
  const limit = row.monthlyLimit ?? 0;
  const { days } = periodTerms(p, firstDay);
  if (days >= p.fullDays) return limit;
  // 放大出来的数取整到 10：它只是个起点，规划窗里可以直接改
  return Math.max(10, Math.round((limit * p.fullDays) / days / 10) * 10);
}

/** 过渡期的预算：整期的数按天数折算 */
const prorated = (full: number, p: LedgerPeriod): number => Math.max(1, Math.round((full * p.days) / p.fullDays));

/** 沿用上一期时往前找几期 */
const CARRY_LOOKBACK = 12;

/**
 * 新的一期还没有预算：从最近一期沿用（用户拍板「新周期沿用上期预算」）。过渡期按天数折算。
 * 上一期是用户亲手删掉的 → 不沿用。返回要写进表里的那一行；null = 没得沿用。
 */
export function carriedBudget(
  budgets: readonly Budget[], rules: readonly CycleRule[], period: LedgerPeriod, firstDay?: string,
): Budget | null {
  const byKey = new Map(budgets.map(b => [b.period, b]));
  if (byKey.has(period.key)) return null;
  let p = period;
  for (let i = 0; i < CARRY_LOOKBACK; i++) {
    p = prevPeriod(rules, p);
    const row = byKey.get(p.key);
    if (!row) continue;
    if (row.monthlyLimit == null) {
      if (row.removedOn) return null; // 删掉的：到此为止，不往更早的找
      continue;
    }
    if (row.monthlyLimit <= 0) continue;
    const full = fullLimitOf(row, p, firstDay);
    const limit = period.short ? prorated(full, period) : full;
    return {
      id: period.key, period: period.key, monthlyLimit: limit, createdAt: new Date(),
      carriedFrom: p.key,
      ...(period.short ? { fullLimit: full } : {}),
      baseline: limit, baselineOn: period.start, // 沿用来的算期初就定下了
    };
  }
  return null;
}

/** 老键 'YYYY-MM' → 现在的键（只在第一次建周期规则、而且那时候开着发薪日周期时用得上） */
export function rekeyBudgets(budgets: readonly Budget[], rules: readonly CycleRule[]): { next: Budget[]; dropped: string[] } {
  const next: Budget[] = [];
  const dropped: string[] = [];
  const taken = new Set(budgets.map(b => b.period));
  for (const b of budgets) {
    const p = periodByKey(rules, b.period);
    if (!p || p.key === b.period) continue;
    dropped.push(b.id);
    if (taken.has(p.key)) continue; // 已经有新键那一行了：老的丢掉
    taken.add(p.key);
    next.push({ ...b, id: p.key, period: p.key, ...(b.carriedFrom ? { carriedFrom: periodByKey(rules, b.carriedFrom)?.key ?? b.carriedFrom } : {}) });
  }
  return { next, dropped };
}

const md = (k: string) => { const [, m, d] = k.split('-'); return `${Number(m)}/${Number(d)}`; };

/** 改周期会怎样，用一两句话说清楚（预算面板里、点保存之前给用户看）。limit = 这一期现在填的预算 @copy */
export function cycleChangeNote(change: CycleChange, current: LedgerPeriod, day: number, limit: number | undefined, $: string): string {
  const every = day <= 1 ? '按自然月算' : day > 28 ? `每期从 ${day} 号起（没有 ${day} 号的月份按月底）` : `每期 ${day} 号到下月 ${day - 1} 号`;
  if (change.effect === 'same') return `下一期不改了，还是${every}。`;
  if (change.effect === 'now' || !change.first || !change.firstFull) return `马上生效，${every}。`;
  const { first, firstFull } = change;
  const keep = `这一期照旧到 ${md(current.end)}`;
  if (first.short) {
    const cut = limit && limit > 0 ? `，预算按天数折成 ${$}${fmtMoney(prorated(limit, first))}` : '';
    return `${keep}；${md(first.start)} – ${md(first.end)} 是过渡${cut}；${md(firstFull.start)} 起${every}。`;
  }
  const extra = first.days - first.fullDays;
  if (extra > 0) return `${keep}；下一期 ${md(first.start)} – ${md(first.end)}（前面空出来的 ${extra} 天并进去）；之后${every}。`;
  return `${keep}；${md(first.start)} 起${every}。`;
}

// ── 花到哪了 ────────────────────────────────────────────

export interface BudgetPulse {
  limit: number;
  /** 这一期已经记下的全部支出（含记在今天以后的） */
  spent: number;
  /** 剩多少（超了为负） */
  left: number;
  /** 今天之前花的 / 今天花的 / 记在今天以后的（提前记好的房租之类） */
  before: number;
  today: number;
  ahead: number;
  /** 含今天还剩几天 */
  daysLeft: number;
  /** 从开始记账那天算，今天是第几天 / 一共几天 */
  dayNo: number;
  days: number;
  /** 整期折合每天多少 */
  perDay: number;
  /** 今天还能花多少；负 = 今天已经超了；0 = 整期的钱已经花完了 */
  todayLeft: number;
  /** 照现在的速度，到期末一共会花多少（大额的一次性支出不按天外推）；日子太短看不出来时没有 */
  projected?: number;
}

/** 一笔占到预算这么多，就当是一次性的大额（房租、机票）：算预计时不按天外推 */
const ONE_OFF_SHARE = 0.2;
/** 记了至少这么多天，才谈得上「速度」 */
const PACE_MIN_DAYS = 5;

export function budgetPulse(entries: readonly LedgerEntry[], period: LedgerPeriod, limit: number, today: string): BudgetPulse {
  let before = 0;
  let now = 0;
  let ahead = 0;
  let oneOff = 0;
  for (const e of entries) {
    if (e.direction !== 'expense') continue;
    const day = spendDayOf(e, entries);
    if (day < period.start || day > period.end) continue;
    const n = expenseOf(e);
    if (day < today) before += n;
    else if (day === today) now += n;
    else ahead += n;
    if (day <= today && isSpend(e) && e.amount >= limit * ONE_OFF_SHARE) oneOff += e.amount;
  }
  const spent = Math.max(0, roundMoney(before + now + ahead));
  const terms = periodTerms(period, ledgerFirstDay(entries));
  const ref = today < terms.start ? terms.start : today > period.end ? period.end : today;
  const daysLeft = dayDiff(ref, period.end) + 1;
  const dayNo = dayDiff(terms.start, ref) + 1;
  // 今天能花的 =（预算 − 今天之前花的 − 已经记在后面几天的）÷ 剩下的天数 − 今天花的
  const pool = roundMoney(limit - Math.max(0, before) - ahead);
  const todayLeft = pool > 0 ? roundMoney(pool / daysLeft - now) : 0;
  const past = Math.max(0, before + now);
  const steady = Math.max(0, past - oneOff);
  return {
    limit, spent, left: roundMoney(limit - spent),
    before: roundMoney(Math.max(0, before)), today: roundMoney(now), ahead: roundMoney(ahead),
    daysLeft, dayNo, days: terms.days,
    perDay: roundMoney(limit / terms.days),
    todayLeft,
    ...(dayNo >= PACE_MIN_DAYS ? { projected: roundMoney(past - steady + (steady / dayNo) * terms.days + ahead) } : {}),
  };
}
