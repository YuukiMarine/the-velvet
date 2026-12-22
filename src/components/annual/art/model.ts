/**
 * 一年摆成一座城要用的数（第 38 批 bb）：纯函数，只吃 YearRecap，不碰画布（单测直接喂）。
 *
 * 每天一扇窗：来过的亮着。存档里没有 daysMap 的（老存档、换了设备），窗子按每个月的记录数大致撒开——
 * 那时图例会改说「灯越密，那个月记得越多」，不假装知道是哪几天（real = false）。
 */
import type { YearRecap } from '@/types';

export interface DayCell {
  /** 一年里的第几天（0 起） */
  i: number;
  /** 0–11 月 */
  m: number;
  /** 几号 */
  d: number;
  on: boolean;
  /** 亮度 0–1：那天记得越多越亮 */
  lv: number;
}
export interface YearModel {
  year: number;
  days: DayCell[];
  /** 每个月多少天、来过几天、记了几条 */
  dim: number[];
  visit: number[];
  rec: number[];
  /** 哪天来过是真的知道 */
  real: boolean;
  /** 五项：全年加了多少、到每个月底累计多少 */
  attrs: Array<{ name: string; v: number; cum: number[] }>;
  /** 每月长了多少是真的知道 */
  rings: boolean;
  /** 从第几个月开始长（1–12），长到第几个月 */
  firstRing: number;
  lastRing: number;
  vmax: number;
  hours: number[];
  /** 坐得最稳的那个钟头（没有就按最长的那根算） */
  bestHour?: number;
  /** 没断过的那段：起止日序；最晚那一夜的日序 */
  streak: { a: number; b: number } | null;
  night: number | null;
}

const pad2 = (n: number): string => String(n).padStart(2, '0');
export const dayKey = (year: number, c: { m: number; d: number }): string => `${year}-${pad2(c.m + 1)}-${pad2(c.d)}`;

/** 不知道是哪几天时：每个月该亮几盏，匀着撒开（不早于来的那天、不晚于统计那天） */
function spreadDays(r: YearSeed, cells: DayCell[], dim: number[]): void {
  const total = r.monthly.reduce((s, n) => s + n, 0);
  if (!total || !r.daysRecorded) return;
  for (let m = 0; m < 12; m++) {
    if (!r.monthly[m]) continue;
    const pool = cells.filter(c => c.m === m && dayKey(r.year, c) >= (r.spanStart ?? '') && dayKey(r.year, c) <= r.asOf);
    const n = Math.min(pool.length, Math.max(1, Math.round((r.daysRecorded * r.monthly[m]) / total)), r.monthly[m], dim[m]);
    for (let j = 0; j < n; j++) { const c = pool[Math.floor(((j + 0.5) * pool.length) / n)]; c.on = true; c.lv = 0.8; }
  }
}

/** 摆一座城至少要这几样；开场给整份 YearRecap，入口那张卡只给得出这些 */
export type YearSeed = Pick<YearRecap, 'year' | 'asOf' | 'monthly' | 'daysRecorded' | 'attrs'> & Partial<YearRecap>;

export function buildYearModel(r: YearSeed): YearModel {
  const dim = Array.from({ length: 12 }, (_, m) => new Date(r.year, m + 1, 0).getDate());
  const total = dim.reduce((s, n) => s + n, 0);
  const real = !!r.daysMap && r.daysMap.length === total;
  const days: DayCell[] = [];
  for (let m = 0; m < 12; m++) {
    for (let d = 1; d <= dim[m]; d++) {
      const n = real ? Number(r.daysMap![days.length]) || 0 : 0;
      days.push({ i: days.length, m, d, on: n > 0, lv: n > 0 ? Math.min(1, 0.52 + n * 0.12) : 0 });
    }
  }
  if (!real) spreadDays(r, days, dim);

  const at = (k: string): number => days.findIndex(c => dayKey(r.year, c) === k);
  let streak: YearModel['streak'] = null;
  if (r.streak && r.streak.days >= 2) {
    const a = at(r.streak.start), b = at(r.streak.end);
    if (a >= 0 && b >= a) {
      streak = { a, b };
      // 连续那几天按统计页的口径都来过；总结不算的系统记录也在里头，窗子照样亮着
      for (let i = a; i <= b; i++) if (!days[i].on) { days[i].on = true; days[i].lv = 0.6; }
    }
  }
  let night: number | null = null;
  if (r.lateNight) {
    const w = new Date(r.lateNight.at), i = at(dayKey(w.getFullYear(), { m: w.getMonth(), d: w.getDate() }));
    if (i >= 0) { night = i; if (!days[i].on) { days[i].on = true; days[i].lv = 0.6; } }
  }

  // 五项：有每月的账就按账画圈；没有就只画最外面那一圈（firstRing = lastRing = 12）
  const rings = Array.isArray(r.growth) && r.growth.length === 12;
  const grown = rings ? r.growth!.map(row => row.reduce((s, n) => s + n, 0)) : [];
  const firstRing = rings ? grown.findIndex(n => n > 0) + 1 || 12 : 12;
  const lastRing = rings ? 12 - [...grown].reverse().findIndex(n => n > 0) : 12;
  const attrs = r.attrs.map((a, i) => {
    let sum = 0;
    return { name: a.name, v: Math.max(0, a.points), cum: Array.from({ length: 12 }, (_, m) => { sum += rings ? r.growth![m][i] ?? 0 : m === 11 ? a.points : 0; return Math.max(0, sum); }) };
  });
  return {
    year: r.year, days, dim, real, rings, attrs, streak, night,
    visit: dim.map((_, m) => days.filter(c => c.m === m && c.on).length),
    rec: r.monthly.slice(0, 12),
    firstRing, lastRing: rings && grown.some(n => n > 0) ? lastRing : 12,
    vmax: Math.max(1, ...attrs.map(a => a.v)),
    hours: r.trial?.hours?.length === 24 ? r.trial.hours : Array.from({ length: 24 }, () => 0),
    bestHour: r.trial?.bestHour,
  };
}

/** 数到第 n 天为止亮了几盏 */
export const litUpTo = (M: YearModel, n: number): number => { let k = 0; for (const c of M.days) { if (c.i >= n) break; if (c.on) k++; } return k; };
/** 某一项长到第 m 个月（可以是小数）时是多少 */
export function grownAt(a: YearModel['attrs'][number], m: number): number {
  const q = Math.max(0, Math.min(12, m));
  if (q >= 12) return a.v;
  const i = Math.floor(q), from = i ? a.cum[i - 1] : 0;
  return from + (a.cum[i] - from) * (q - i);
}
/** 数值 → 画多远：按面积算（开方），差得太远的也看得见 */
export const reach = (M: YearModel, v: number, R: number): number => R * Math.sqrt(Math.max(0, v) / M.vmax);
