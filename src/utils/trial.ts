/**
 * 逆境试炼（番茄钟，第 38 批 m）——纯逻辑：一场试炼的状态、怎么算守没守住、时长怎么折成点、当天 / 本周的统计。
 *
 * 这里不碰仓、不碰存储、不碰时钟（now 都是传进来的）；运行时那一半在 utils/trialRun，页面在 pages/Trial。
 *
 * 几条定下来的口径：
 *   · 一场试炼 = 一条**普通记录**（不带 category）外加一段时长凭据（Activity.trial）。
 *     全库认「用户自己的记录」的地方（连续天数 / 逆流 / 战斗弹药 / 委托板 / 总结）都只看有没有 category，
 *     所以试炼记录天然被它们认，不用一处处打补丁。
 *   · 时长折点按**当天累计**算：每满 25 分钟 1 点，零头留在当天的账上（15 + 15 分钟 = 1 点，不会因为拆短了多拿，也不会白丢）。
 *   · 每天从试炼最多拿 10 点基础点；过了上限照样记时长、照样算「通过」，只是不再出点。
 *   · 逆境：开场时这项属性正在逆流里（预警中，或今早刚掉过还没补回来），守住这一场额外 +1（每项属性每天一次，不占上限）。
 *   · 钟走的是墙上时间：开始时刻 + 暂停累计，剩多少现算——App 被杀、手机息屏都不影响，回来按时刻结算。
 */
import type { Activity, ActivityTrial, AttributeId } from '@/types';

export const TRIAL_ATTRS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];

/** 一个番茄：每满这么多分钟 1 点 */
export const TRIAL_UNIT_MIN = 25;
/** 每天从试炼最多拿的基础点 */
export const TRIAL_DAILY_POINT_CAP = 10;
/** 不满这么多分钟的一场不留记录（收工时直接作废） */
export const TRIAL_MIN_RECORD_MIN = 10;
/** 倒计时的几档 */
export const TRIAL_PRESETS: readonly number[] = [15, 25, 45, 60, 90];
/** 自定时长的范围（分钟） */
export const TRIAL_CUSTOM_MIN = 10;
export const TRIAL_CUSTOM_MAX = 180;
/** 正计时：最长这么久，到点自动收工（防「忘了关」） */
export const TRIAL_STOPWATCH_CAP_MIN = 120;
/** 正计时：满一个番茄算「通过」 */
export const TRIAL_STOPWATCH_PASS_MIN = TRIAL_UNIT_MIN;
/** 休息：短 / 长（每通过 4 场建议一次长的） */
export const TRIAL_REST_SHORT_MIN = 5;
export const TRIAL_REST_LONG_MIN = 15;
export const TRIAL_REST_LONG_EVERY = 4;
/** 本地通知的 ID（各模块各占一段，见 utils/notifications 的说明）：45000 = 试炼到点，45001 = 休息结束 */
export const TRIAL_NOTIF_ID = { focus: 45000, rest: 45001 } as const;

export type TrialMode = 'countdown' | 'stopwatch';
export type TrialPhase = 'focus' | 'rest';

/** 正在走的这一场（或一段休息）。只存本机。 */
export interface TrialRun {
  id: string;
  phase: TrialPhase;
  mode: TrialMode;
  /** 做什么（用户写的，或者任务标题） */
  label: string;
  attribute: AttributeId;
  todoId?: string;
  /** 倒计时 / 休息：约定的秒数；正计时：上限秒数 */
  plannedSec: number;
  /** 开始时刻（毫秒） */
  startedAt: number;
  /** 暂停中：这次暂停从什么时候开始 */
  pausedAt?: number;
  /** 以前几次暂停累计的毫秒 */
  pausedMs: number;
  pauses: number;
  /** 开场时这项属性在逆流里（见 adversityAttrs） */
  adversity?: boolean;
}

export const clampMinutes = (m: number): number =>
  Math.max(TRIAL_CUSTOM_MIN, Math.min(TRIAL_CUSTOM_MAX, Math.round(Number.isFinite(m) ? m : TRIAL_UNIT_MIN)));

export interface TrialStartInput {
  id: string;
  mode: TrialMode;
  minutes: number;
  label: string;
  attribute: AttributeId;
  todoId?: string;
  adversity?: boolean;
  now: number;
}

export function newFocusRun(i: TrialStartInput): TrialRun {
  const plannedMin = i.mode === 'stopwatch' ? TRIAL_STOPWATCH_CAP_MIN : clampMinutes(i.minutes);
  return {
    id: i.id, phase: 'focus', mode: i.mode, label: i.label.replace(/\s+/g, ' ').trim().slice(0, 60),
    attribute: i.attribute, ...(i.todoId ? { todoId: i.todoId } : {}),
    plannedSec: plannedMin * 60, startedAt: i.now, pausedMs: 0, pauses: 0,
    ...(i.adversity ? { adversity: true } : {}),
  };
}

export function newRestRun(id: string, minutes: number, attribute: AttributeId, now: number): TrialRun {
  const m = Math.max(1, Math.min(60, Math.round(minutes)));
  return { id, phase: 'rest', mode: 'countdown', label: '', attribute, plannedSec: m * 60, startedAt: now, pausedMs: 0, pauses: 0 };
}

export const isPaused = (run: TrialRun): boolean => typeof run.pausedAt === 'number';

/** 已经专注（或休息）了多少秒：暂停的不算，最多算到约定 / 上限 */
export function elapsedSec(run: TrialRun, now: number): number {
  const end = isPaused(run) ? (run.pausedAt as number) : now;
  const raw = Math.floor((end - run.startedAt - run.pausedMs) / 1000);
  return Math.max(0, Math.min(run.plannedSec, raw));
}

export const remainingSec = (run: TrialRun, now: number): number => Math.max(0, run.plannedSec - elapsedSec(run, now));

/** 这一场走到头的时刻（暂停中没有「到点」这回事） */
export const endsAt = (run: TrialRun): number | null =>
  isPaused(run) ? null : run.startedAt + run.pausedMs + run.plannedSec * 1000;

/** 钟走完了没（暂停中永远没有） */
export const isDue = (run: TrialRun, now: number): boolean => {
  const end = endsAt(run);
  return end !== null && now >= end;
};

/** 进度 0–1（倒计时 / 休息：走了多少；正计时：离上限多远） */
export const progressOf = (run: TrialRun, now: number): number =>
  run.plannedSec > 0 ? Math.min(1, elapsedSec(run, now) / run.plannedSec) : 0;

export function pauseRun(run: TrialRun, now: number): TrialRun {
  if (isPaused(run) || isDue(run, now)) return run;
  return { ...run, pausedAt: now, pauses: run.pauses + 1 };
}

export function resumeRun(run: TrialRun, now: number): TrialRun {
  if (!isPaused(run)) return run;
  const { pausedAt, ...rest } = run;
  return { ...rest, pausedMs: run.pausedMs + Math.max(0, now - (pausedAt as number)) };
}

export type TrialOutcome =
  /** 太短，不留记录 */
  | { kind: 'discard'; sec: number }
  /** 留一条记录；at = 记在什么时刻（到点结算的记到点那一刻，不是回来的那一刻） */
  | { kind: 'record'; sec: number; minutes: number; passed: boolean; at: number };

/**
 * 这一场现在收掉会是什么结果（到点自动结算和手动收工走同一个）。
 * 倒计时：守满约定的时长才算通过；正计时：满一个番茄算通过。
 */
export function outcomeOf(run: TrialRun, now: number): TrialOutcome {
  const sec = elapsedSec(run, now);
  if (sec < TRIAL_MIN_RECORD_MIN * 60) return { kind: 'discard', sec };
  const passed = run.mode === 'stopwatch' ? sec >= TRIAL_STOPWATCH_PASS_MIN * 60 : sec >= run.plannedSec;
  const end = endsAt(run);
  const at = end !== null && now >= end ? end : now;
  return { kind: 'record', sec, minutes: Math.floor(sec / 60), passed, at };
}

// ── 记录 ─────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, '0');
export const trialDayKey = (d: Date | string | number): string => {
  const x = new Date(d);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
};

/** 这条记录是不是试炼留下的（凭据是别的版本 / 手改的备份写的也可能残缺，逐项兜住） */
export const trialOf = (a: Pick<Activity, 'trial'>): ActivityTrial | null => {
  const t = a.trial;
  if (!t || typeof t !== 'object' || !Number.isFinite(t.sec) || t.sec <= 0) return null;
  return t;
};

export const trialMinutes = (a: Pick<Activity, 'trial'>): number => {
  const t = trialOf(a);
  return t ? Math.floor(t.sec / 60) : 0;
};

/** 记录上落的那句话：做什么 + 时长（别的版本 / 导出 / 给 AI 的简报里没有徽章，时长得写在字面上） */
export function trialDescription(label: string, minutes: number): string {
  const what = label.replace(/\s+/g, ' ').trim() || '专注';
  return `${what}（专注 ${minutes} 分钟）`;
}

/** 这条试炼记录主要记在哪一项属性上（没出点的那几场记不到属性上，返回 null） */
export function trialAttrOf(a: Pick<Activity, 'pointsAwarded'>): AttributeId | null {
  let best: AttributeId | null = null, v = 0;
  for (const k of TRIAL_ATTRS) {
    const p = a.pointsAwarded?.[k] ?? 0;
    if (p > v) { v = p; best = k; }
  }
  return best;
}

// ── 逆境 ─────────────────────────────────────────────────────────────

type GrowthRow = Pick<Activity, 'date' | 'category' | 'pointsAwarded'>;

/**
 * 哪几项属性正处在逆流里（对着它开一场、守住了有逆境加成）：
 *   · 预警里的（今天和前两天都没有增长，明早要掉）——调用方把 store 的 getCountercurrentWarnings() 传进来；
 *   · 今早已经掉过一次、今天到现在还没有增长的。预警那边不再提它（「今天已经扣过就不预警」），
 *     可它明早照样接着掉——恰恰是最该被顶回去的那一项。
 */
export function adversityAttrs(activities: readonly GrowthRow[], warnings: readonly AttributeId[], todayKey: string): AttributeId[] {
  const decayed = new Set<AttributeId>();
  const grown = new Set<AttributeId>();
  for (const a of activities) {
    if (trialDayKey(a.date) !== todayKey) continue;
    for (const k of TRIAL_ATTRS) {
      const p = a.pointsAwarded?.[k] ?? 0;
      if (a.category === 'countercurrent' && p < 0) decayed.add(k);
      else if (!a.category && p > 0) grown.add(k);
    }
  }
  return TRIAL_ATTRS.filter((k) => warnings.includes(k) || (decayed.has(k) && !grown.has(k)));
}

// ── 时长折点 ─────────────────────────────────────────────────────────

export interface TrialDayTotals {
  /** 当天已经专注的分钟（各场向下取整后相加） */
  minutes: number;
  /** 当天已经从试炼拿到的基础点 */
  base: number;
  sessions: number;
  passed: number;
  /** 当天已经吃过逆境加成的属性 */
  bonusAttrs: AttributeId[];
}

type TrialRow = Pick<Activity, 'date' | 'trial' | 'pointsAwarded'>;

export function trialDayTotals(activities: readonly TrialRow[], dayKey: string): TrialDayTotals {
  const out: TrialDayTotals = { minutes: 0, base: 0, sessions: 0, passed: 0, bonusAttrs: [] };
  for (const a of activities) {
    const t = trialOf(a);
    if (!t || trialDayKey(a.date) !== dayKey) continue;
    out.minutes += Math.floor(t.sec / 60);
    out.base += Math.max(0, Math.floor(Number(t.base) || 0));
    out.sessions += 1;
    if (t.passed) out.passed += 1;
    if ((t.bonus ?? 0) > 0) {
      const attr = trialAttrOf(a);
      if (attr && !out.bonusAttrs.includes(attr)) out.bonusAttrs.push(attr);
    }
  }
  return out;
}

export interface TrialReward {
  /** 这一场按时长折出来的基础点 */
  base: number;
  /** 逆境加成 */
  bonus: number;
  /** 当天的上限把这一场的点截掉了 */
  capped: boolean;
  /** 结算后离下一点还差几分钟（已到上限为 null） */
  nextIn: number | null;
}

/**
 * 这一场该出几点。minutes = 这一场专注的分钟；totals = 当天（记录落在哪天就算哪天）在这一场之前的累计。
 * 逆境加成：开场时这项属性在逆流里、这一场守住了、当天这项属性还没吃过。
 */
export function trialReward(i: {
  minutes: number; passed: boolean; adversity: boolean; attribute: AttributeId; totals: TrialDayTotals;
}): TrialReward {
  const minutes = Math.max(0, Math.floor(i.minutes));
  const bankedAfter = i.totals.minutes + minutes;
  const due = Math.floor(bankedAfter / TRIAL_UNIT_MIN) - i.totals.base;
  const room = Math.max(0, TRIAL_DAILY_POINT_CAP - i.totals.base);
  const base = Math.max(0, Math.min(due, room));
  const capped = due > room;
  const bonus = i.adversity && i.passed && !i.totals.bonusAttrs.includes(i.attribute) ? 1 : 0;
  const atCap = i.totals.base + base >= TRIAL_DAILY_POINT_CAP;
  // 零头：当天累计的分钟里，还没折成点的那部分
  const leftover = bankedAfter - (i.totals.base + base) * TRIAL_UNIT_MIN;
  const nextIn = atCap ? null : Math.max(1, TRIAL_UNIT_MIN - Math.max(0, Math.min(TRIAL_UNIT_MIN - 1, leftover)));
  return { base, bonus, capped, nextIn };
}

/** 开场前的预告：守满 minutes 分钟这一场会出几点 */
export function previewReward(minutes: number, adversity: boolean, attribute: AttributeId, totals: TrialDayTotals): TrialReward {
  return trialReward({ minutes, passed: true, adversity, attribute, totals });
}

/** 通过了这一场之后，建议歇多久：每通过 4 场歇一次长的 */
export const suggestedRestMin = (passedTodayIncludingThis: number): number =>
  passedTodayIncludingThis > 0 && passedTodayIncludingThis % TRIAL_REST_LONG_EVERY === 0 ? TRIAL_REST_LONG_MIN : TRIAL_REST_SHORT_MIN;

// ── 统计 ─────────────────────────────────────────────────────────────

export interface TrialStats {
  todayMin: number;
  todayPassed: number;
  todaySessions: number;
  todayBase: number;
  /** 最近 7 天（含今天，从早到晚） */
  days: Array<{ key: string; minutes: number }>;
  weekMin: number;
  weekPassed: number;
  totalMin: number;
  totalPassed: number;
  totalSessions: number;
  /** 最近 7 天各属性的分钟（没出点的场次不计入任何属性） */
  weekByAttr: Record<AttributeId, number>;
  /** 连着几天有通过的试炼（今天还没有就从昨天数起） */
  passStreak: number;
}

export function trialStats(activities: readonly TrialRow[], now: Date): TrialStats {
  const todayKey = trialDayKey(now);
  const days: Array<{ key: string; minutes: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    days.push({ key: trialDayKey(d), minutes: 0 });
  }
  const dayIndex = new Map(days.map((d, i) => [d.key, i]));
  const weekByAttr = Object.fromEntries(TRIAL_ATTRS.map((k) => [k, 0])) as Record<AttributeId, number>;
  const passedDays = new Set<string>();
  const s: TrialStats = {
    todayMin: 0, todayPassed: 0, todaySessions: 0, todayBase: 0, days,
    weekMin: 0, weekPassed: 0, totalMin: 0, totalPassed: 0, totalSessions: 0, weekByAttr, passStreak: 0,
  };
  for (const a of activities) {
    const t = trialOf(a);
    if (!t) continue;
    const m = Math.floor(t.sec / 60);
    const key = trialDayKey(a.date);
    s.totalMin += m;
    s.totalSessions += 1;
    if (t.passed) { s.totalPassed += 1; passedDays.add(key); }
    const idx = dayIndex.get(key);
    if (idx !== undefined) {
      days[idx].minutes += m;
      s.weekMin += m;
      if (t.passed) s.weekPassed += 1;
      const attr = trialAttrOf(a);
      if (attr) weekByAttr[attr] += m;
    }
    if (key === todayKey) {
      s.todayMin += m;
      s.todaySessions += 1;
      s.todayBase += Math.max(0, Math.floor(Number(t.base) || 0));
      if (t.passed) s.todayPassed += 1;
    }
  }
  const cursor = new Date(now);
  if (!passedDays.has(trialDayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  while (passedDays.has(trialDayKey(cursor))) {
    s.passStreak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return s;
}

/** 一段时间里（含两端的日期键）的试炼：专注分钟 / 通过场数。委托板、年终总结用。 */
export function trialTotalsBetween(activities: readonly TrialRow[], startKey: string, endKey: string): { minutes: number; passed: number; sessions: number } {
  let minutes = 0, passed = 0, sessions = 0;
  for (const a of activities) {
    const t = trialOf(a);
    if (!t) continue;
    const key = trialDayKey(a.date);
    if (key < startKey || key > endKey) continue;
    minutes += Math.floor(t.sec / 60);
    sessions += 1;
    if (t.passed) passed += 1;
  }
  return { minutes, passed, sessions };
}

// ── 字面 ─────────────────────────────────────────────────────────────

/** 钟面：不到一小时 MM:SS，过了 H:MM:SS */
export function fmtClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
}

/** 「45 分钟」「1 小时 20 分」「2 小时」 */
export function fmtMinutes(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} 分钟`;
  const h = Math.floor(m / 60), r = m % 60;
  return r === 0 ? `${h} 小时` : `${h} 小时 ${r} 分`;
}
