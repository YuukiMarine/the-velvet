/** 成长轨迹的时间轴：把记录分进一格一格（天 / 周 / 月），每格记下五项各加了多少 */
import type { AttributeId } from '@/types';
import { ATTRIBUTE_IDS } from '@/utils/attributeLevelTitles';
import { localDayNumber } from '@/utils/streak';

export type Who = 'all' | AttributeId;
export type Range = '7' | '30' | 'all';
export type PerAttr = Record<AttributeId, number>;
export type Unit = 'day' | 'week' | 'month';

const DAY = 86400000;
export const empty = (): PerAttr => ({ knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0 });
export const total = (p: Partial<PerAttr>) => ATTRIBUTE_IDS.reduce((s, id) => s + (p[id] ?? 0), 0);
export const pick = (p: PerAttr, who: Who): number => (who === 'all' ? total(p) : p[who]);

/** 图上写的日子：12/21 */
export const dayLabel = (at: number | Date): string => { const d = new Date(at); return `${d.getMonth() + 1}/${d.getDate()}`; };

export interface Bin { key: string; label: string; add: PerAttr; sum: number }
export interface Track { unit: Unit; bins: Bin[]; /** 这段时间开始之前已经有多少 */ base: PerAttr; any: boolean }

/** 7 天、30 天按天；全部的话一个月以内按天、半年多以内按周，再长就按月 */
export const buildTrack = (activities: Array<{ date: string | Date; pointsAwarded: Partial<PerAttr> }>, range: Range, now = new Date()): Track => {
  const today = localDayNumber(now), of = (d: string | Date) => localDayNumber(d), dateOf = (n: number) => { const d = new Date(n * DAY); return new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };
  let first = today, end = today;
  for (const a of activities) { const n = of(a.date); if (n < first) first = n; if (n > end) end = n; }
  const from = range === 'all' ? Math.min(first, end - 6) : end - (range === '7' ? 6 : 29), span = end - from + 1;
  const unit: Unit = range !== 'all' || span <= 31 ? 'day' : span <= 31 * 7 ? 'week' : 'month', month = (n: number) => { const d = dateOf(n); return d.getFullYear() * 12 + d.getMonth(); };
  // 按周的时候从今天往回数七天一格，最后一格总是满的
  const count = unit === 'day' ? span : unit === 'week' ? Math.ceil(span / 7) : month(end) - month(from) + 1;
  const slot = (n: number) => (unit === 'day' ? n - from : unit === 'week' ? count - 1 - Math.floor((end - n) / 7) : month(n) - month(from));
  const bins: Bin[] = Array.from({ length: count }, (_, i) => {
    if (unit === 'month') { const m = month(from) + i; return { key: `m${m}`, label: `${Math.floor(m / 12)}/${(m % 12) + 1}`, add: empty(), sum: 0 }; }
    const at = unit === 'day' ? from + i : end - (count - i) * 7 + 1, label = dayLabel(dateOf(at));
    return { key: `d${at}`, label: unit === 'week' ? `${label} – ${dayLabel(dateOf(at + 6))}` : label, add: empty(), sum: 0 };
  });
  const base = empty();
  for (const a of activities) {
    const n = of(a.date), to = n < from ? base : bins[slot(n)]?.add;
    if (to) for (const id of ATTRIBUTE_IDS) to[id] += a.pointsAwarded[id] ?? 0;
  }
  for (const b of bins) b.sum = total(b.add);
  return { unit, bins, base, any: activities.length > 0 };
};
