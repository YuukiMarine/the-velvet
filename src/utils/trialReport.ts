/**
 * 试炼战绩（第 38 批 v）——纯函数：这一周 / 这个月 / 全部，花了多少时间、几点最稳、花在哪一项和哪件事上。
 *
 * 记录就是唯一的账（Activity.trial），这里不另存任何汇总：删掉一条、把一场往短了改，战绩跟着变。
 * 当天的账 / 委托板 / 年终总结用的是 utils/trial 里那几个更小的（trialDayTotals / trialTotalsBetween）。
 */
import type { Activity, AttributeId } from '@/types';
import { TRIAL_ATTRS, TRIAL_UNNAMED, trialAttrsOf, trialDayKey, trialLabelOf, trialMinutes, trialOf } from '@/utils/trial';

export type TrialRange = 'week' | 'month' | 'all';

export interface TrialBar {
  key: string;
  /** 柱子底下写什么（排不下的留空） */
  label: string;
  minutes: number;
  /** 今天 / 这个月那一根 */
  now?: boolean;
}

export interface TrialTaskRow {
  key: string;
  /** 绑着任务的：任务 id（名字以任务现在的标题为准，由页面去查） */
  todoId?: string;
  label: string;
  sessions: number;
  passed: number;
  minutes: number;
}

/** 一堆试炼记录加起来是什么样（不管是哪一段时间的） */
export interface TrialDigest {
  minutes: number;
  sessions: number;
  passed: number;
  /** 0–23 点各专注了多少分钟：一场跨几个钟头就摊到几个钟头里 */
  hours: number[];
  /** 通过得最多的那个钟头；场次太少看不出来是 null */
  bestHour: number | null;
  /** 记在几项上的一场，每一项都算这么久 */
  byAttr: Array<{ attr: AttributeId; minutes: number }>;
  byTask: TrialTaskRow[];
}

export interface TrialReport extends TrialDigest {
  range: TrialRange;
  /** 提前收工（没通过）的场次 */
  early: number;
  /** 开着「没走满扣 1 点」：走满了几场、扣过几次（不满 10 分钟的一场不留记录，那一次也在里面） */
  kept: number;
  fined: number;
  /** 上一段同样长的时间里专注了多少分钟；没有可比的（全部 / 刚开始用）是 null */
  prevMinutes: number | null;
  bars: TrialBar[];
}

type Row = Pick<Activity, 'date' | 'description' | 'trial' | 'pointsAwarded' | 'category'>;

const WEEK_DAYS = 7;
const MONTH_DAYS = 30;
const ALL_MONTHS = 12;
/** 少于这么多场，「几点最稳」只是碰巧 */
const BEST_HOUR_MIN_SESSIONS = 3;

const addDays = (d: Date, n: number): Date => {
  const x = new Date(d);
  x.setHours(12, 0, 0, 0);
  x.setDate(x.getDate() + n);
  return x;
};
const monthKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** 一场专注的秒数摊到它走过的那几个钟头里 */
function spreadHours(into: number[], startMs: number, sec: number): void {
  let left = sec, t = startMs;
  while (left > 0) {
    const d = new Date(t);
    const take = Math.min(left, 3600 - d.getMinutes() * 60 - d.getSeconds());
    into[d.getHours()] += take;
    left -= take;
    t += take * 1000;
  }
}

/** 哪件事：绑着任务的按任务归堆（大事件的几步算同一件），自己写的按字面归堆 */
const taskKeyOf = (a: Row): string => trialOf(a)?.todoId ?? `~${trialLabelOf(a)}`;

/** 花了多少时间、几点最稳、花在哪一项和哪件事上。战绩页、年终总结、写信的简报都从这里拿 */
export function digestTrials(activities: readonly Row[]): TrialDigest {
  let minutes = 0, sessions = 0, passed = 0;
  const hourSec = new Array<number>(24).fill(0);
  const passSec = new Array<number>(24).fill(0);
  const attrMin = new Map<AttributeId, number>();
  const tasks = new Map<string, TrialTaskRow & { at: number }>();

  for (const a of activities) {
    const t = trialOf(a);
    if (!t) continue;
    const at = new Date(a.date).getTime();
    const m = trialMinutes(a);
    minutes += m;
    sessions += 1;
    if (t.passed) passed += 1;

    const startMs = typeof t.startedAt === 'number' ? t.startedAt : at - t.sec * 1000;
    spreadHours(hourSec, startMs, t.sec);
    if (t.passed) spreadHours(passSec, startMs, t.sec);

    for (const k of trialAttrsOf(a)) attrMin.set(k, (attrMin.get(k) ?? 0) + m);

    const tk = taskKeyOf(a);
    const row = tasks.get(tk) ?? { key: tk, ...(t.todoId ? { todoId: t.todoId } : {}), label: '', sessions: 0, passed: 0, minutes: 0, at: -Infinity };
    row.sessions += 1;
    row.minutes += m;
    if (t.passed) row.passed += 1;
    if (at > row.at) { row.at = at; row.label = trialLabelOf(a) || TRIAL_UNNAMED; }
    tasks.set(tk, row);
  }

  const top = Math.max(...passSec);
  return {
    minutes, sessions, passed,
    hours: hourSec.map((s) => Math.round(s / 60)),
    bestHour: sessions >= BEST_HOUR_MIN_SESSIONS && top > 0 ? passSec.indexOf(top) : null,
    byAttr: TRIAL_ATTRS.filter((k) => attrMin.has(k)).map((attr) => ({ attr, minutes: attrMin.get(attr)! })).sort((a, b) => b.minutes - a.minutes),
    byTask: [...tasks.values()].sort((a, b) => b.minutes - a.minutes || b.at - a.at).map(({ at: _at, ...row }) => { void _at; return row; }),
  };
}

/** 花时间最多的那一件，叫得出名字的才算（没写做什么的那些不算一件事）。绑着任务的以任务现在的标题为准 */
export function topTrialTask(d: TrialDigest, titleOf: (todoId: string) => string | undefined): { title: string; sessions: number; minutes: number } | null {
  for (const r of d.byTask) {
    const title = (r.todoId ? titleOf(r.todoId) : undefined) ?? (r.label === TRIAL_UNNAMED ? '' : r.label);
    if (title && r.minutes > 0) return { title, sessions: r.sessions, minutes: r.minutes };
  }
  return null;
}

// @copy
export function buildTrialReport(activities: readonly Row[], range: TrialRange, now: Date): TrialReport {
  const todayKey = trialDayKey(now);
  const rows = activities.filter((a) => trialOf(a));
  const span = range === 'week' ? WEEK_DAYS : range === 'month' ? MONTH_DAYS : 0;

  // ── 柱子 ──
  const bars: TrialBar[] = [];
  let first = '';
  if (span) {
    for (let i = span - 1; i >= 0; i--) {
      const d = addDays(now, -i);
      const key = trialDayKey(d);
      const isNow = i === 0;
      const label = isNow ? '今天' : range === 'week' ? String(d.getDate()) : i % 7 === 0 ? `${d.getMonth() + 1}/${d.getDate()}` : '';
      bars.push({ key, label, minutes: 0, ...(isNow ? { now: true } : {}) });
    }
    first = bars[0].key;
  } else {
    const oldest = rows.reduce((m, a) => Math.min(m, new Date(a.date).getTime()), now.getTime());
    const from = new Date(oldest);
    const n = Math.min(ALL_MONTHS, (now.getFullYear() - from.getFullYear()) * 12 + now.getMonth() - from.getMonth() + 1);
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      bars.push({ key: monthKey(d), label: `${d.getMonth() + 1} 月`, minutes: 0, ...(i === 0 ? { now: true } : {}) });
    }
  }
  const barAt = new Map(bars.map((b) => [b.key, b]));

  // ── 一条一条数 ──
  const prevFrom = span ? trialDayKey(addDays(now, -(span * 2 - 1))) : '';
  let prev = 0, older = false;
  const inside: Row[] = [];
  for (const a of rows) {
    const at = new Date(a.date);
    const key = trialDayKey(at);
    const m = trialMinutes(a);
    if (span && (key < first || key > todayKey)) {
      if (key < first) {
        older = true;
        if (key >= prevFrom) prev += m;
      }
      continue;
    }
    inside.push(a);
    const bar = barAt.get(span ? key : monthKey(at));
    if (bar) bar.minutes += m;
  }

  const d = digestTrials(inside);
  const fined = activities.filter((a) => a.category === 'trial_fine' && (!span || (trialDayKey(a.date) >= first && trialDayKey(a.date) <= todayKey))).length;
  return {
    ...d, range, early: d.sessions - d.passed, kept: inside.filter((a) => trialOf(a)?.passed && trialOf(a)?.fine).length, fined,
    prevMinutes: span && older ? prev : null, bars,
  };
}

// ── 立约页、任务上要用的 ─────────────────────────────────────────────

/** 每件任务（和大事件的每一步）试炼过几场。键：任务 id，或者「任务 id/步骤 id」 */
export function trialCounts(activities: readonly Row[]): Map<string, number> {
  const out = new Map<string, number>();
  const add = (k: string) => out.set(k, (out.get(k) ?? 0) + 1);
  for (const a of activities) {
    const t = trialOf(a);
    if (!t?.todoId) continue;
    add(t.todoId);
    if (t.stepId) add(`${t.todoId}/${t.stepId}`);
  }
  return out;
}

/** 一件大事（和它的每一步）试炼过几场、一共多少分钟：大事件那张面板用 */
export function trialsOnDeal(activities: readonly Row[], todoId: string): { sessions: number; minutes: number; steps: Map<string, number> } {
  const out = { sessions: 0, minutes: 0, steps: new Map<string, number>() };
  for (const a of activities) {
    const t = trialOf(a);
    if (t?.todoId !== todoId) continue;
    out.sessions += 1;
    out.minutes += trialMinutes(a);
    if (t.stepId) out.steps.set(t.stepId, (out.steps.get(t.stepId) ?? 0) + 1);
  }
  return out;
}

/** attrs：上次记在哪几项（老记录认不出来的是空的） */
export interface TrialRecent { label: string; attrs: AttributeId[]; sessions: number }

/** 最近自己写过的那几件（没绑任务的），新的在前：任务不多的人，下次不用再打一遍字 */
export function recentTrialLabels(activities: readonly Row[], now: Date, limit: number, days = 21): TrialRecent[] {
  const from = trialDayKey(addDays(now, -days));
  const seen = new Map<string, TrialRecent & { at: number }>();
  for (const a of activities) {
    const t = trialOf(a);
    if (!t || t.todoId || trialDayKey(a.date) < from) continue;
    const label = trialLabelOf(a);
    if (!label || label === TRIAL_UNNAMED) continue;
    const at = new Date(a.date).getTime();
    const row = seen.get(label) ?? { label, attrs: [], sessions: 0, at: -Infinity };
    row.sessions += 1;
    if (at > row.at) { row.at = at; row.attrs = trialAttrsOf(a); }
    seen.set(label, row);
  }
  return [...seen.values()].sort((a, b) => b.at - a.at).slice(0, limit).map(({ at: _at, ...row }) => { void _at; return row; });
}

/** 「5 小时 45 分」拆成大字和单位，战绩页的大数字用：[['5','小时'],['45','分']] @copy */
export function bigMinutes(min: number): Array<[string, string]> {
  const m = Math.max(0, Math.round(min));
  const h = Math.floor(m / 60), r = m % 60;
  if (!h) return [[String(r), '分钟']];
  return r ? [[String(h), '小时'], [String(r), '分']] : [[String(h), '小时']];
}

/** 「上午 9 点」 @copy */
export function hourWord(h: number): string {
  const part = h < 5 ? '凌晨' : h < 8 ? '清早' : h < 12 ? '上午' : h < 14 ? '中午' : h < 18 ? '下午' : '晚上';
  return `${part} ${h > 12 ? h - 12 : h} 点`;
}
