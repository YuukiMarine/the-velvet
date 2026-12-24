/** 「记录」页的筛选和分组：纯函数，页面和单测共用 */
import { toLocalDateKey } from '@/store';
import type { Activity, AttributeId } from '@/types';
import { isKeyRecord, pointsOf } from './kinds';
import { recordTextOf } from '@/utils/recordText';

export type RecordSource = 'all' | Activity['method'];
export interface RecordFilter { /** 空 = 不限 */ attrs: AttributeId[]; source: RecordSource; year: number | null; /** 1～12，选了年份才有 */ month: number | null; key: boolean; q: string }
export const NO_FILTER: RecordFilter = { attrs: [], source: 'all', year: null, month: null, key: false, q: '' };

/** 搜索以外还开着几个条件 */
export const filterCount = (f: RecordFilter): number => f.attrs.length + (f.source !== 'all' ? 1 : 0) + (f.year != null ? 1 : 0) + (f.key ? 1 : 0);
export const isFiltering = (f: RecordFilter): boolean => filterCount(f) > 0 || f.q.trim() !== '';

/** 收官了的大事：它的每一步从列表里收起来，点那张收官卡才看得到 */
export const filterRecords = (list: Activity[], f: RecordFilter): Activity[] => {
  const closed = new Set(list.filter((a) => a.category === 'bigdeal_clear' && a.bigDealId).map((a) => a.bigDealId)), q = f.q.trim().toLowerCase();
  return list.filter((a) => {
    if (a.category === 'bigdeal_step' && a.bigDealId && closed.has(a.bigDealId)) return false;
    if (f.attrs.length && !f.attrs.some((k) => a.pointsAwarded[k] > 0)) return false;
    if (f.source !== 'all' && a.method !== f.source) return false;
    if (f.key && !isKeyRecord(a)) return false;
    if (f.year != null) {
      const d = new Date(a.date);
      if (d.getFullYear() !== f.year || (f.month != null && d.getMonth() + 1 !== f.month)) return false;
    }
    return !q || a.description.toLowerCase().includes(q) || recordTextOf(a).toLowerCase().includes(q);
  });
};

export interface DayGroup { key: string; date: Date; items: Activity[]; pts: number }
export interface MonthGroup { key: string; m: number; count: number; days: DayGroup[] }
export interface YearGroup { y: number; count: number; months: MonthGroup[] }

/** 年 → 月 → 日，都是新的在前；一天之内照原来的先后 */
export const groupRecords = (list: Activity[]): YearGroup[] => {
  const years = new Map<number, Map<number, Map<string, DayGroup>>>();
  const pick = <K, V>(map: Map<K, V>, key: K, make: () => V): V => { let v = map.get(key); if (!v) map.set(key, v = make()); return v; };
  for (const a of list) {
    const date = new Date(a.date), key = toLocalDateKey(date);
    const months = pick(years, date.getFullYear(), () => new Map<number, Map<string, DayGroup>>()), days = pick(months, date.getMonth() + 1, () => new Map<string, DayGroup>());
    const day = pick(days, key, () => ({ key, date, items: [], pts: 0 }) as DayGroup);
    day.items.push(a); day.pts += pointsOf(a);
  }
  const sum = (xs: { count: number }[]) => xs.reduce((n, x) => n + x.count, 0);
  return [...years].sort((a, b) => b[0] - a[0]).map(([y, ms]) => {
    const months = [...ms].sort((a, b) => b[0] - a[0]).map(([m, ds]) => {
      const days = [...ds.values()].sort((a, b) => (b.key > a.key ? 1 : -1));
      return { key: `${y}-${m}`, m, days, count: days.reduce((n, d) => n + d.items.length, 0) };
    });
    return { y, months, count: sum(months) };
  });
};

/** 搜出来的东西默认就摊开，从新到旧摊到差不多一屏半为止——不然结果藏在收起来的月份里，看着像没搜到 */
export const monthsToOpen = (groups: YearGroup[], enough = 60): Set<string> => {
  const out = new Set<string>();
  let n = 0;
  for (const y of groups) for (const m of y.months) { if (n >= enough) return out; out.add(m.key); n += m.count; }
  return out;
};
