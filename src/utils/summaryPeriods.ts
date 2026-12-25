/**
 * 成长总结弹窗里「哪一期」和「那一期的数」（第 38 批 dd）：先看见这一周，再决定写不写。
 *
 * 全是纯函数。条数和点数的算法跟写信时喂给对方的那份简报一样（includeActivity + 按本机日期归日），
 * 弹窗上看到的「23 条 · +31」和信里说的就不会是两套数。
 */
import type { Activity, AttributeId, PeriodSummary, SummaryPeriod } from '@/types';
import { includeActivity, summaryKindOf } from '@/utils/summaryAI';

export interface PeriodRange { period: SummaryPeriod; startDate: string; endDate: string }
export type PickPeriod = 'week' | 'month';

const p2 = (n: number): string => String(n).padStart(2, '0');
const keyOf = (d: Date): string => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const at = (key: string): Date => new Date(`${key}T12:00:00`);

/** offset：0 = 眼下这一期，-1 = 上一期。周从周一算起 */
export function periodAt(period: PickPeriod, offset: number, now: Date = new Date()): PeriodRange {
  const y = now.getFullYear(), m = now.getMonth(), d = now.getDate();
  if (period === 'month') return { period, startDate: keyOf(new Date(y, m + offset, 1)), endDate: keyOf(new Date(y, m + offset + 1, 0)) };
  const monday = d - ((now.getDay() + 6) % 7) + offset * 7;
  return { period, startDate: keyOf(new Date(y, m, monday)), endDate: keyOf(new Date(y, m, monday + 6)) };
}

// ── 那一期的数 ─────────────────────────────────────────────────────────────

const ATTRS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];

export interface PeriodDay { key: string; n: number; future: boolean }
export interface PeriodStats {
  count: number;
  points: number;
  /** 长得最多的那一项；一点没长就是 null。并列时按属性本来的顺序 */
  top: AttributeId | null;
  /** 从头到尾每一天几条；还没到的日子 future */
  days: PeriodDay[];
}

export const topAttributeOf = (points: Partial<Record<string, number>> | undefined): AttributeId | null => {
  let best: AttributeId | null = null, max = 0;
  for (const k of ATTRS) { const v = points?.[k] ?? 0; if (v > max) { max = v; best = k; } }
  return best;
};

export function periodStats(acts: readonly Activity[], range: Pick<PeriodRange, 'startDate' | 'endDate'>, includeSpecial: boolean, now: Date = new Date()): PeriodStats {
  const { startDate, endDate } = range, today = keyOf(now);
  const perDay = new Map<string, number>(), sums: Record<AttributeId, number> = { knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0 };
  let count = 0;
  for (const a of acts) {
    const k = keyOf(new Date(a.date));
    if (k < startDate || k > endDate || !includeActivity(a, includeSpecial)) continue;
    count++;
    perDay.set(k, (perDay.get(k) ?? 0) + 1);
    for (const x of ATTRS) sums[x] += a.pointsAwarded?.[x] ?? 0;
  }
  const days: PeriodDay[] = [];
  for (const d = at(startDate); days.length < 400; d.setDate(d.getDate() + 1)) {
    const key = keyOf(d);
    if (key > endDate) break;
    days.push({ key, n: perDay.get(key) ?? 0, future: key > today });
  }
  return { count, points: ATTRS.reduce((s, x) => s + sums[x], 0), top: topAttributeOf(sums), days };
}

/** 打开时停在哪一期：这一期还空着、上一期有东西，就先给上一期（周一早上点进来，看见的不该是一张白卡） */
export function firstOffset(acts: readonly Activity[], period: PickPeriod, includeSpecial: boolean, now: Date = new Date()): 0 | -1 {
  const has = (o: number) => { const r = periodAt(period, o, now); return acts.some(a => { const k = keyOf(new Date(a.date)); return k >= r.startDate && k <= r.endDate && includeActivity(a, includeSpecial); }); };
  return !has(0) && has(-1) ? -1 : 0;
}

// ── 怎么叫它 ───────────────────────────────────────────────────────────────

const slash = (d: Date): string => `${d.getMonth() + 1}/${d.getDate()}`;

/** 一眼看得完的写法：12/14 – 12/20、12 月；不是今年的带上年份 @copy */
export function rangeShort(r: PeriodRange, now: Date = new Date()): string {
  const s = at(r.startDate), e = at(r.endDate), old = e.getFullYear() !== now.getFullYear();
  if (r.period === 'year') return `${s.getFullYear()} 年`;
  if (r.period === 'month') return `${old ? `${s.getFullYear()} 年 ` : ''}${s.getMonth() + 1} 月`;
  return `${old ? `${s.getFullYear()}/` : ''}${slash(s)} – ${slash(e)}`;
}

/** 列表里的写法：12 月 14 – 20 日、11 月 30 – 12 月 6 日、2025 年 11 月 @copy */
export function rangeLong(r: PeriodRange, now: Date = new Date()): string {
  if (r.period !== 'week') return rangeShort(r, now);
  const s = at(r.startDate), e = at(r.endDate), old = e.getFullYear() !== now.getFullYear();
  const head = `${old ? `${s.getFullYear()} 年 ` : ''}${s.getMonth() + 1} 月 ${s.getDate()} – `;
  return `${head}${s.getMonth() === e.getMonth() ? '' : `${e.getMonth() + 1} 月 `}${e.getDate()} 日`;
}

/** 说话时怎么指它：这一周 / 上一周 / 那一周、这个月 / 上个月 / 9 月 @copy */
export function periodWord(r: PeriodRange, now: Date = new Date()): string {
  if (r.period === 'year') return '这一年';
  const is = (o: number) => periodAt(r.period as PickPeriod, o, now).startDate === r.startDate;
  if (r.period === 'week') return is(0) ? '这一周' : is(-1) ? '上一周' : '那一周';
  return is(0) ? '这个月' : is(-1) ? '上个月' : rangeShort(r, now);
}

/** 这一期写过的信（周 / 月），新写的在前。老档案里按月存的年度总结不算 */
export function lettersOf(summaries: readonly PeriodSummary[], r: PeriodRange): PeriodSummary[] {
  return summaries.filter(s => summaryKindOf(s) === r.period && s.startDate === r.startDate)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}
