/**
 * 逆境试炼（番茄钟，第 38 批 m；u 重做）——纯逻辑：一场试炼的状态、怎么算守没守住、时长怎么折成点、当天的账。
 *
 * 这里不碰仓、不碰存储、不碰时钟（now 都是传进来的）；运行时那一半在 utils/trialRun，战绩的统计在 utils/trialReport，页面在 pages/Trial。
 *
 * 几条定下来的口径：
 *   · 一场试炼 = 一条**普通记录**（不带 category）外加一段时长凭据（Activity.trial）。
 *     全库认「用户自己的记录」的地方（连续天数 / 逆流 / 战斗弹药 / 委托板 / 总结）都只看有没有 category，
 *     所以试炼记录天然被它们认，不用一处处打补丁。
 *   · 时长折点按**当天累计**算：每满 25 分钟一个番茄，零头留在当天的账上（15 + 15 分钟 = 1 个，不会因为拆短了多拿，也不会白丢）。
 *   · 一场最多记在三项上（第 38 批 aa，和待办的「主属性 + 2 条副奖励」一个口径）：一个番茄给每一项各 1 点；
 *     **一场所有点数加起来最多 4 点**，逆流加成也算在里头。第一项是主的：分不匀的时候先给它，扣点也扣它。
 *   · 每天从试炼最多拿 10 点基础点（各项加起来）；过了上限照样记时长、照样算「通过」，只是不再出点。
 *   · 没走满扣 1 点（第 38 批 aa）：自己在设置里开的，默认关。只管倒计时；开头 1 分钟反悔不扣，一天最多扣 2 点、扣到 0 为止，
 *     同一项同一天不和逆流叠着扣。走满不多给点——多给的话人人都会开。
 *   · 逆境：开场时这项属性正在逆流里（预警中，或今早刚掉过还没补回来），守住这一场额外 +1（每项属性每天一次；不占每天的 10 点，但算在一场的 4 点里）。
 *   · 钟走的是墙上时间：开始时刻 + 暂停累计，剩多少现算——App 被杀、手机息屏都不影响，回来按时刻结算。
 *   · 跨零点的一场记在**开始那天**（第 38 批 u，用户口径）：23:50 守到 00:15，是昨晚守住的，不是今天的。
 *   · 暂停满 15 分钟就按停之前的时间收工：停着不管的钟，第二天翻出来还是一笔糊涂账。
 *   · 连着守（series）：守 25 歇 5 自己往下轮。一轮里每一段的 id、起止时刻都能从当前这一段推出来——
 *     页面、两个标签页、安卓那边的前台服务各算各的，算出来是同一张表（segmentsOf）。
 */
import type { Activity, ActivityTrial, AttributeId, Todo, TodoStep } from '@/types';

export const TRIAL_ATTRS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];

/** 一个番茄：每满这么多分钟 1 点 */
export const TRIAL_UNIT_MIN = 25;
/** 每天从试炼最多拿的基础点（各项加起来） */
export const TRIAL_DAILY_POINT_CAP = 10;
/** 一场最多记在几项上 */
export const TRIAL_ATTR_MAX = 3;
/** 一场所有点数加起来最多几点（逆流加成也算在里头） */
export const TRIAL_RUN_POINT_CAP = 4;
/** 没走满扣 1 点：开头这么多秒内反悔不扣 */
export const TRIAL_FINE_GRACE_SEC = 60;
/** 没走满扣 1 点：一天最多扣几点 */
export const TRIAL_FINE_DAILY_MAX = 2;
/** 不满这么多分钟的一场不留记录（收工时直接作废） */
export const TRIAL_MIN_RECORD_MIN = 10;
/** 倒计时顺手的几档（别的时长拖刻度尺） */
export const TRIAL_PRESETS: readonly number[] = [25, 45, 60, 90];
/** 刻度尺的范围和步长（分钟） */
export const TRIAL_CUSTOM_MIN = 10;
export const TRIAL_CUSTOM_MAX = 180;
export const TRIAL_CUSTOM_STEP = 5;
/** 正计时：最长这么久，到点自动收工（防「忘了关」） */
export const TRIAL_STOPWATCH_CAP_MIN = 120;
/** 正计时：每走这么久提醒一次「还开着」 */
export const TRIAL_STOPWATCH_NUDGE_MIN = 60;
/** 正计时：满一个番茄算「守住」 */
export const TRIAL_STOPWATCH_PASS_MIN = TRIAL_UNIT_MIN;
/** 暂停满这么久，按停之前的时间自动收工；到这个数之前先提醒一次 */
export const TRIAL_PAUSE_MAX_MIN = 15;
export const TRIAL_PAUSE_WARN_MIN = 10;
/** 严格：离开超过这么多秒，当场收工（只有安卓分得清锁屏和切走） */
export const TRIAL_STRICT_AWAY_SEC = 30;
/** 休息：短 / 长（每守住 4 场歇一次长的） */
export const TRIAL_REST_SHORT_MIN = 5;
export const TRIAL_REST_LONG_MIN = 15;
export const TRIAL_REST_LONG_EVERY = 4;
/** 连着守：一轮最多几场 */
export const TRIAL_ROUNDS_MAX = 4;
/**
 * 本地通知占的号段：46000–46019（各模块各占一段，见 utils/notifications 的说明）。
 * 第 38 批 u 从 45000 挪过来：那个号是安卓常驻服务自己那条通知的，试炼一撤提醒就把常驻通知一起撤了。
 */
export const TRIAL_NOTIF_BASE = 46000;
export const TRIAL_NOTIF_COUNT = 20;

export type TrialMode = 'countdown' | 'stopwatch';
export type TrialPhase = 'focus' | 'rest';

// ── 音律（试炼的时候放什么）：白噪音现场合成，音乐是用户自己导入的那几首 ──
export const TRIAL_NOISES = ['rain', 'wind', 'sea', 'fire'] as const;
export type TrialNoise = (typeof TRIAL_NOISES)[number];
/** 音乐的 id 填这个 = 导入过的全部轮着放 */
export const TRIAL_MUSIC_ALL = '*';
export type TrialSound = { kind: 'noise'; id: TrialNoise } | { kind: 'music'; id: string };
/** 存着的 / 别处来的：认不出就当没选 */
export function parseTrialSound(v: unknown): TrialSound | null {
  if (!v || typeof v !== 'object') return null;
  const { kind, id } = v as { kind?: unknown; id?: unknown };
  if (typeof id !== 'string' || !id) return null;
  if (kind === 'music') return { kind, id };
  return kind === 'noise' && (TRIAL_NOISES as readonly string[]).includes(id) ? { kind, id: id as TrialNoise } : null;
}

/** 连着守的一轮 */
export interface TrialSeries {
  /** 这一轮的 id = 第一场的 id */
  id: string;
  /** 现在是第几场，从 1 数（歇着的时候 = 刚守完的那一场） */
  index: number;
  total: number;
  /** 每场几分钟 */
  minutes: number;
  /** 开这一轮之前，那天已经守住了几场（决定中间哪一次歇长的） */
  before: number;
}

/** 正在走的这一场（或一段休息）。只存本机。 */
export interface TrialRun {
  id: string;
  phase: TrialPhase;
  mode: TrialMode;
  /** 做什么（用户写的，或者任务标题）。歇着的时候：接下来要做的那件 */
  label: string;
  /** 记在哪一项（主的那一项） */
  attribute: AttributeId;
  /** 还记在哪几项（最多再两项） */
  more?: AttributeId[];
  todoId?: string;
  /** 大事件的某一步（todoId = 那件大事） */
  stepId?: string;
  /** 倒计时 / 休息：约定的秒数；正计时：上限秒数 */
  plannedSec: number;
  /** 开始时刻（毫秒） */
  startedAt: number;
  /** 暂停中：这次暂停从什么时候开始 */
  pausedAt?: number;
  /** 以前几次暂停累计的毫秒 */
  pausedMs: number;
  pauses: number;
  /** 开场时正在逆流里的那几项（只写选了的；见 adversityAttrs） */
  tides?: AttributeId[];
  /** 严格：离开超过 30 秒当场收工 */
  strict?: boolean;
  /** 没走满扣 1 点：开场时开着的（半路去设置里关掉，管不到已经开了的这一场；一轮里从下一场起算） */
  fine?: boolean;
  /** 离开过几次 / 一共多少毫秒：安卓那边数好了送进来；别处没有这两项 */
  leaves?: number;
  awayMs?: number;
  series?: TrialSeries;
}

const MIN_MS = 60_000;

export const clampRounds = (n: number): number =>
  Math.max(1, Math.min(TRIAL_ROUNDS_MAX, Math.round(Number.isFinite(n) ? n : 1)));

export const clampMinutes = (m: number): number =>
  Math.max(TRIAL_CUSTOM_MIN, Math.min(TRIAL_CUSTOM_MAX, Math.round(Number.isFinite(m) ? m : TRIAL_UNIT_MIN)));

export interface TrialStartInput {
  id: string;
  mode: TrialMode;
  minutes: number;
  label: string;
  attribute: AttributeId;
  more?: readonly AttributeId[];
  todoId?: string;
  stepId?: string;
  tides?: readonly AttributeId[];
  strict?: boolean;
  fine?: boolean;
  /** 连着守几场（正计时没有约定的时长，轮不起来，只算 1 场） */
  rounds?: number;
  /** 那天已经守住了几场（连着守的时候用来排长休息） */
  before?: number;
  now: number;
}

const cleanLabel = (s: string): string => s.replace(/\s+/g, ' ').trim().slice(0, 60);
/** 「在做什么」那几样：开场、换一件、歇完接上都带着它们走 */
export interface TrialTarget {
  label: string;
  attribute: AttributeId;
  more?: readonly AttributeId[];
  todoId?: string;
  stepId?: string;
}

/** 收拾一串属性：认得的、不重样的，最多三项，先后不变 */
export const cleanAttrs = (list: readonly unknown[]): AttributeId[] =>
  [...new Set(list)].filter((k): k is AttributeId => (TRIAL_ATTRS as unknown[]).includes(k)).slice(0, TRIAL_ATTR_MAX);
/** 这一场记在哪几项，主的在前 */
export const attrsOf = (t: Pick<TrialTarget, 'attribute' | 'more'>): AttributeId[] => cleanAttrs([t.attribute, ...(t.more ?? [])]);
/** 反过来：一串属性 → 主的 + 另外几项（没有另外的就不写） */
export const splitAttrs = (list: readonly AttributeId[]): Pick<TrialTarget, 'attribute' | 'more'> => {
  const [attribute, ...more] = cleanAttrs(list);
  return { attribute: attribute ?? 'knowledge', ...(more.length ? { more } : {}) };
};

/**
 * 一件任务、或者大事件里的某一步 → 拿来试炼的那一件。任务带着副奖励的，那几项也一起记；
 * 大事件的一步只记在它自己的属性上（没写就跟着大事件）——完成一步也只给那一项的点。
 */
export const todoTarget = (
  t: Pick<Todo, 'id' | 'title' | 'attribute' | 'extraBoosts'>, step?: Pick<TodoStep, 'id' | 'title' | 'attribute'> | null,
): TrialTarget => (step
  ? { label: `${t.title}：${step.title}`, attribute: step.attribute ?? t.attribute, todoId: t.id, stepId: step.id }
  : { label: t.title, ...splitAttrs([t.attribute, ...(t.extraBoosts ?? []).map((b) => b.attribute)]), todoId: t.id });
export const targetOf = (t: TrialTarget): { label: string; attribute: AttributeId; more?: AttributeId[]; todoId?: string; stepId?: string } => ({
  label: cleanLabel(t.label), attribute: t.attribute,
  ...(attrsOf(t).length > 1 ? { more: attrsOf(t).slice(1) } : {}),
  ...(t.todoId ? { todoId: t.todoId } : {}),
  ...(t.todoId && t.stepId ? { stepId: t.stepId } : {}),
});

/** 选了的里头，正在逆流的那几项（没有就不写这一样） */
const tidesIn = (t: Pick<TrialTarget, 'attribute' | 'more'>, tides: readonly AttributeId[]): { tides?: AttributeId[] } => {
  const hit = attrsOf(t).filter((k) => tides.includes(k));
  return hit.length ? { tides: hit } : {};
};

export function newFocusRun(i: TrialStartInput): TrialRun {
  const plannedMin = i.mode === 'stopwatch' ? TRIAL_STOPWATCH_CAP_MIN : clampMinutes(i.minutes);
  const rounds = i.mode === 'stopwatch' ? 1 : clampRounds(i.rounds ?? 1);
  return {
    id: i.id, phase: 'focus', mode: i.mode, ...targetOf(i),
    plannedSec: plannedMin * 60, startedAt: i.now, pausedMs: 0, pauses: 0,
    ...tidesIn(i, i.tides ?? []),
    ...(i.strict && i.mode === 'countdown' ? { strict: true } : {}),
    ...(i.fine && i.mode === 'countdown' ? { fine: true } : {}),
    ...(rounds > 1 ? { series: { id: i.id, index: 1, total: rounds, minutes: plannedMin, before: Math.max(0, Math.floor(i.before ?? 0)) } } : {}),
  };
}

/** 单独歇一会儿（不在一轮里）。next = 歇完大概接着做什么，只用来把立约页预先填好 */
export function newRestRun(id: string, minutes: number, attribute: AttributeId, now: number, next?: TrialTarget): TrialRun {
  const m = Math.max(1, Math.min(60, Math.round(minutes)));
  return { id, phase: 'rest', mode: 'countdown', ...targetOf(next ?? { label: '', attribute }), plannedSec: m * 60, startedAt: now, pausedMs: 0, pauses: 0 };
}

// ── 连着守 ───────────────────────────────────────────────────────────

/** 一轮里每一段的 id 都是推出来的：两边各结各的也对得上，同一场不会记两条 */
const seriesRunId = (id: string, index: number, phase: TrialPhase): string =>
  phase === 'rest' ? `${id}.${index}r` : index <= 1 ? id : `${id}.${index}`;

/** 单独一场走满以后接着歇的那一段：通知上按的和页面上按的是同一个 id，之后再按「歇够了」也对得上 */
export const singleRestId = (focusId: string): string => `${focusId}.r`;

/** 通过了这么多场之后歇多久：每守住 4 场歇一次长的 */
export const suggestedRestMin = (passedTodayIncludingThis: number): number =>
  passedTodayIncludingThis > 0 && passedTodayIncludingThis % TRIAL_REST_LONG_EVERY === 0 ? TRIAL_REST_LONG_MIN : TRIAL_REST_SHORT_MIN;

/** 这一轮守完第 index 场歇多久 */
export const seriesRestMin = (s: Pick<TrialSeries, 'before'>, index: number): number => suggestedRestMin(s.before + index);

/** 这一场守住了、后面还有：接上的那段休息。没有下一场返回 null */
export function seriesRestOf(run: TrialRun, at: number): TrialRun | null {
  const s = run.series;
  if (!s || run.phase !== 'focus' || s.index >= s.total) return null;
  return {
    id: seriesRunId(s.id, s.index, 'rest'), phase: 'rest', mode: 'countdown', ...targetOf(run),
    plannedSec: seriesRestMin(s, s.index) * 60, startedAt: at, pausedMs: 0, pauses: 0,
    ...(run.strict ? { strict: true } : {}), ...(run.fine ? { fine: true } : {}), series: s,
  };
}

/** 歇完（或者不歇了）接上的下一场。逆流、扣不扣点都看它开始的这一刻 */
export function seriesFocusOf(rest: TrialRun, at: number, on: { tides: readonly AttributeId[]; fine: boolean }): TrialRun | null {
  const s = rest.series;
  if (!s || rest.phase !== 'rest' || s.index >= s.total) return null;
  const index = s.index + 1;
  return {
    id: seriesRunId(s.id, index, 'focus'), phase: 'focus', mode: 'countdown', ...targetOf(rest),
    plannedSec: s.minutes * 60, startedAt: at, pausedMs: 0, pauses: 0,
    ...tidesIn(rest, on.tides), ...(rest.strict ? { strict: true } : {}), ...(on.fine ? { fine: true } : {}),
    series: { ...s, index },
  };
}

/** 歇着的时候换一件：只换「做什么、记在哪」，时间和场次不动 */
export const retargetRest = (rest: TrialRun, t: TrialTarget): TrialRun => {
  if (rest.phase !== 'rest') return rest;
  const { todoId: _t, stepId: _s, more: _m, ...keep } = rest;
  void _t; void _s; void _m;
  return { ...keep, ...targetOf(t) };
};

export interface TrialSegment {
  id: string;
  phase: TrialPhase;
  /** 第几场（休息 = 守完第几场之后的那段） */
  index: number;
  startsAt: number;
  endsAt: number;
}

/**
 * 从现在这一段起，往后每一段几点开始、几点结束（暂停着就排不出来，返回空）。
 * 到点提醒、白噪音什么时候停、安卓通知栏上走的倒计时、「几点收工」都照这一张表。
 */
export function segmentsOf(run: TrialRun): TrialSegment[] {
  const end = endsAt(run);
  if (end === null) return [];
  const s = run.series;
  const out: TrialSegment[] = [{ id: run.id, phase: run.phase, index: s?.index ?? 1, startsAt: run.startedAt, endsAt: end }];
  if (!s) return out;
  let t = end, phase = run.phase, index = s.index;
  while (index < s.total) {
    if (phase === 'focus') phase = 'rest';
    else { phase = 'focus'; index += 1; }
    const e = t + (phase === 'rest' ? seriesRestMin(s, index) : s.minutes) * MIN_MS;
    out.push({ id: seriesRunId(s.id, index, phase), phase, index, startsAt: t, endsAt: e });
    t = e;
    if (phase === 'focus' && index >= s.total) break;
  }
  return out;
}

/** 全部守完大概几点（不算之后的暂停） */
export function wrapsUpAt(run: TrialRun): number | null {
  const segs = segmentsOf(run);
  return segs.length ? segs[segs.length - 1].endsAt : null;
}

/** 此刻应该在哪一段：页面在后台没来得及换段时，声音按它走。全部走完了返回 null */
export const segmentAt = (run: TrialRun, now: number): TrialSegment | null =>
  segmentsOf(run).find((x) => now < x.endsAt) ?? null;

/**
 * 此刻「音律」该怎么样：
 *   sound = 该响的那一种（只在试炼中响；暂停、歇着、收工了都是 null）；
 *   hush = 首页那套背景音乐要不要让位（试炼中一律让，没选音律就是安静的；歇着的时候它回来）；
 *   next = 下一次该再看一眼的时刻（人不在的时候，到点停、歇完自己接着响）。
 */
export function soundPlanOf(run: TrialRun | null, sound: TrialSound | null, now: number): { sound: TrialSound | null; hush: boolean; next: number | null } {
  if (!run) return { sound: null, hush: false, next: null };
  if (isPaused(run)) return { sound: null, hush: run.phase === 'focus', next: null };
  const seg = segmentAt(run, now);
  if (!seg) return { sound: null, hush: false, next: null };
  const on = seg.phase === 'focus';
  return { sound: on ? sound : null, hush: on, next: seg.endsAt };
}

/** 全部轮着放：往后数一首，跳过放不出来的，到头再从第一首来；一首能放的都没有 = null */
export function nextTrack(ids: readonly string[], from: string | null, broken: readonly string[]): string | null {
  const at = from ? ids.indexOf(from) : -1;
  return [...ids.slice(at + 1), ...ids.slice(0, at + 1)].find((x) => !broken.includes(x)) ?? null;
}

/** 人还在一场（或一轮）里：在守，或者一轮里正歇着。逆流不在这时候动手，助手不在这时候起话头 */
export const isGuarding = (run: TrialRun | null): boolean => !!run && (run.phase === 'focus' || !!run.series);

export const isPaused = (run: TrialRun): boolean => typeof run.pausedAt === 'number';

/**
 * 大概要忙到什么时候（第 38 批 y：提醒和助手的推送照它让路）：连着的算到最后一场走完，停着的按现在就接着走算，
 * 正计时按封顶算。没在试炼、单独歇着、已经走完了都是 null。
 */
export function busyUntilOf(run: TrialRun | null, now: number): number | null {
  if (!run || !isGuarding(run)) return null;
  const at = wrapsUpAt(isPaused(run) ? resumeRun(run, now) : run);
  return at !== null && at > now ? at : null;
}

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

/** 停了这么久还没回来，就按停之前的时间收工：那个时刻（没在暂停返回 null） */
export const pauseExpiresAt = (run: TrialRun): number | null =>
  isPaused(run) ? (run.pausedAt as number) + TRIAL_PAUSE_MAX_MIN * MIN_MS : null;

/** 这一段该收了没有：走完了 / 停太久了 / 都不是 */
export function dueReason(run: TrialRun, now: number): 'end' | 'pause' | null {
  if (isDue(run, now)) return 'end';
  const p = pauseExpiresAt(run);
  return p !== null && now >= p ? 'pause' : null;
}

/** 下一次该看一眼的时刻（到点，或者暂停到头） */
export const nextDueAt = (run: TrialRun): number => endsAt(run) ?? (pauseExpiresAt(run) as number);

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
  /** 留一条记录；endedAt = 这一场停在哪一刻（到点的是到点那一刻，不是回来的那一刻），at = 记录落在哪一刻 */
  | { kind: 'record'; sec: number; minutes: number; passed: boolean; at: number; endedAt: number };

/** 记录落在哪一刻：停下的那一刻；跨了零点的，压在开始那天的最后一秒 */
export function recordAtOf(run: Pick<TrialRun, 'startedAt'>, endedAt: number): number {
  const eod = new Date(run.startedAt);
  eod.setHours(23, 59, 59, 0);
  return Math.min(endedAt, Math.max(run.startedAt, eod.getTime()));
}

/**
 * 这一场现在收掉会是什么结果（到点自动结算和手动收工走同一个）。
 * 倒计时：守满约定的时长才算通过；正计时：满一个番茄算通过。
 */
export function outcomeOf(run: TrialRun, now: number): TrialOutcome {
  const sec = elapsedSec(run, now);
  if (sec < TRIAL_MIN_RECORD_MIN * 60) return { kind: 'discard', sec };
  const passed = run.mode === 'stopwatch' ? sec >= TRIAL_STOPWATCH_PASS_MIN * 60 : sec >= run.plannedSec;
  const end = endsAt(run);
  // 停着的时候收工：专注停在按下暂停的那一刻
  const endedAt = isPaused(run) ? (run.pausedAt as number) : end !== null && now >= end ? end : now;
  return { kind: 'record', sec, minutes: Math.floor(sec / 60), passed, at: recordAtOf(run, endedAt), endedAt };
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

/** 没写做什么的那一场，记录上叫这个 */
export const TRIAL_UNNAMED = '专注';

/** 记录上落的那句话：做什么 + 时长（别的版本 / 导出 / 给 AI 的简报里没有徽章，时长得写在字面上） */
export function trialDescription(label: string, minutes: number): string {
  const what = label.replace(/\s+/g, ' ').trim() || TRIAL_UNNAMED;
  return `${what}（专注 ${minutes} 分钟）`;
}

/** 记录上「做什么」那几个字（把落款的时长去掉） */
export const trialLabelOf = (a: Pick<Activity, 'description'>): string =>
  (a.description ?? '').replace(/（专注 [^（）]*）\s*$/, '').trim();

/** 这条试炼记录记在哪几项属性上，主的在前：凭据上写了就用它；老记录从加点里认（没出点的认不出，返回空） */
export function trialAttrsOf(a: Pick<Activity, 'pointsAwarded' | 'trial'>): AttributeId[] {
  const t = trialOf(a);
  const named = cleanAttrs([t?.attr, ...(Array.isArray(t?.attrs) ? t.attrs : [])]);
  if (named.length) return named;
  let best: AttributeId | null = null, v = 0;
  for (const k of TRIAL_ATTRS) {
    const p = a.pointsAwarded?.[k] ?? 0;
    if (p > v) { v = p; best = k; }
  }
  return best ? [best] : [];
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
      else if (p > 0) grown.add(k); // 哪种记录给的点都算长（第 39 批，和 utils/countercurrent 同一口径）
    }
  }
  return TRIAL_ATTRS.filter((k) => warnings.includes(k) || (decayed.has(k) && !grown.has(k)));
}

// ── 时长折点 ─────────────────────────────────────────────────────────

export interface TrialDayTotals {
  /** 当天已经专注的分钟（各场向下取整后相加） */
  minutes: number;
  /** 当天已经折掉的番茄：每满 25 分钟一个 */
  units: number;
  /** 当天已经从试炼拿到的基础点（各项加起来） */
  base: number;
  sessions: number;
  passed: number;
  /** 当天已经吃过逆境加成的属性 */
  bonusAttrs: AttributeId[];
}

type TrialRow = Pick<Activity, 'date' | 'trial' | 'pointsAwarded'>;

const whole = (v: unknown): number => Math.max(0, Math.floor(Number(v) || 0));
/** 这一场折掉了几个番茄。只记一项、也没碰到上限的，番茄数就是点数，凭据上不另写 */
const unitsOf = (t: ActivityTrial): number => whole(t.units ?? t.base);
/** 吃到逆境加成的是哪几项：只记一项的不另写，就是那一项 */
const bonusAttrsOf = (t: ActivityTrial, attrs: readonly AttributeId[]): AttributeId[] =>
  ((t.bonus ?? 0) <= 0 ? [] : Array.isArray(t.bonusAttrs) ? cleanAttrs(t.bonusAttrs) : attrs.slice(0, 1));

export function trialDayTotals(activities: readonly TrialRow[], dayKey: string): TrialDayTotals {
  const out: TrialDayTotals = { minutes: 0, units: 0, base: 0, sessions: 0, passed: 0, bonusAttrs: [] };
  for (const a of activities) {
    const t = trialOf(a);
    if (!t || trialDayKey(a.date) !== dayKey) continue;
    out.minutes += Math.floor(t.sec / 60);
    out.units += unitsOf(t);
    out.base += whole(t.base);
    out.sessions += 1;
    if (t.passed) out.passed += 1;
    for (const k of bonusAttrsOf(t, trialAttrsOf(a))) if (!out.bonusAttrs.includes(k)) out.bonusAttrs.push(k);
  }
  return out;
}

export type TrialPoints = Partial<Record<AttributeId, number>>;

interface TrialSpread {
  /** 每一项各几点（基础 + 加成）；没分到的不写 */
  points: TrialPoints;
  /** 基础点：各项加起来 */
  base: number;
  /** 逆境加成：各项加起来 */
  bonus: number;
  /** 吃到加成的那几项 */
  bonusAttrs: AttributeId[];
}

/**
 * 点怎么分到每一项上：先每项各 1，再给正在逆流的那几项加成，剩下的番茄一轮一轮往上加——
 * 碰到一场 4 点的顶就停，所以分不匀的时候，先选的那几项多一点。
 */
function spreadPoints(attrs: readonly AttributeId[], units: number, bonusOn: readonly AttributeId[], baseMax: number): TrialSpread {
  const out: TrialSpread = { points: {}, base: 0, bonus: 0, bonusAttrs: [] };
  const room = () => out.base + out.bonus < TRIAL_RUN_POINT_CAP;
  const give = (k: AttributeId) => { out.points[k] = (out.points[k] ?? 0) + 1; };
  const round = () => { for (const k of attrs) if (room() && out.base < baseMax) { give(k); out.base += 1; } };
  if (units > 0) round();
  for (const k of bonusOn) if (room()) { give(k); out.bonus += 1; out.bonusAttrs.push(k); }
  for (let n = 1; n < units && room() && out.base < baseMax; n++) round();
  return out;
}

export interface TrialReward extends TrialSpread {
  /** 这一场折掉几个番茄 */
  units: number;
  /** 被哪条上限截掉了一截：day = 今天的 10 点，run = 一场的 4 点 */
  capped: 'day' | 'run' | null;
  /** 结算后离下一个番茄还差几分钟（今天的点满了为 null） */
  nextIn: number | null;
}

/**
 * 这一场该出几点。minutes = 这一场专注的分钟；totals = 当天（记录落在哪天就算哪天）在这一场之前的累计。
 * 逆境加成：开场时这项属性在逆流里、这一场守住了、当天这项属性还没吃过。
 */
export function trialReward(i: {
  minutes: number; passed: boolean; attrs: readonly AttributeId[]; tides: readonly AttributeId[]; totals: TrialDayTotals;
}): TrialReward {
  const banked = i.totals.minutes + Math.max(0, Math.floor(i.minutes));
  const units = Math.max(0, Math.floor(banked / TRIAL_UNIT_MIN) - i.totals.units);
  const room = Math.max(0, TRIAL_DAILY_POINT_CAP - i.totals.base);
  const bonusOn = i.passed ? i.attrs.filter((k) => i.tides.includes(k) && !i.totals.bonusAttrs.includes(k)) : [];
  const got = spreadPoints(i.attrs, units, bonusOn, room);
  const short = got.base + got.bonus < units * i.attrs.length + bonusOn.length;
  // 零头：当天累计的分钟里，还没折成番茄的那部分
  const leftover = Math.max(0, Math.min(TRIAL_UNIT_MIN - 1, banked - (i.totals.units + units) * TRIAL_UNIT_MIN));
  return {
    ...got, units,
    capped: !short ? null : got.base >= room ? 'day' : 'run',
    nextIn: got.base >= room ? null : TRIAL_UNIT_MIN - leftover,
  };
}

/** 开场前的预告：连着 rounds 场、每场都走满 minutes 分钟，一共出几点（每一场各有各的 4 点上限，逆境加成一天一次） */
export function previewReward(i: {
  minutes: number; rounds?: number; attrs: readonly AttributeId[]; tides: readonly AttributeId[]; totals: TrialDayTotals;
}): { points: TrialPoints; total: number; bonus: number; nextIn: number | null } {
  const totals: TrialDayTotals = { ...i.totals, bonusAttrs: [...i.totals.bonusAttrs] };
  const out = { points: {} as TrialPoints, total: 0, bonus: 0, nextIn: null as number | null };
  for (let n = 0; n < Math.max(1, i.rounds ?? 1); n++) {
    const r = trialReward({ minutes: i.minutes, passed: true, attrs: i.attrs, tides: i.tides, totals });
    for (const k of i.attrs) if (r.points[k]) out.points[k] = (out.points[k] ?? 0) + (r.points[k] as number);
    out.total += r.base + r.bonus;
    out.bonus += r.bonus;
    out.nextIn = r.nextIn;
    totals.minutes += Math.max(0, Math.floor(i.minutes));
    totals.units += r.units;
    totals.base += r.base;
    totals.bonusAttrs.push(...r.bonusAttrs);
  }
  return out;
}

/** 点数那几样在凭据上怎么写：能从别的推出来的不写（只记一项、没碰到上限的，和以前写的一模一样） */
export const trialLedger = (r: Pick<TrialReward, 'base' | 'bonus' | 'bonusAttrs' | 'units'>, attrs: readonly AttributeId[]): Pick<ActivityTrial, 'base' | 'bonus' | 'units' | 'attrs' | 'bonusAttrs'> => ({
  base: r.base,
  ...(r.bonus > 0 ? { bonus: r.bonus } : {}),
  ...(r.units !== r.base ? { units: r.units } : {}),
  ...(attrs.length > 1 ? { attrs: [...attrs], ...(r.bonus > 0 ? { bonusAttrs: r.bonusAttrs } : {}) } : {}),
});

// ── 没走满扣 1 点（自己在设置里开的） ────────────────────────────────

/** 扣点那条记录的 id：从这一场的 id 推出来——结算到一半被杀、下次再结一遍，也不会扣两次 */
export const fineRecordId = (runId: string): string => `${runId}.fine`;

/** 这一次为什么扣不着：那一项已经是 0 / 那天扣满 2 点了 / 那天逆流已经扣过它了 */
export type FineBlock = 'zero' | 'max' | 'tide';

type FineRow = Pick<Activity, 'date' | 'category' | 'pointsAwarded'>;

/** 扣得着返回 null */
export function fineBlock(i: { attr: AttributeId; points: number; activities: readonly FineRow[]; dayKey: string }): FineBlock | null {
  if (i.points <= 0) return 'zero';
  let taken = 0;
  for (const a of i.activities) {
    if (a.category !== 'trial_fine' && a.category !== 'countercurrent') continue;
    if (trialDayKey(a.date) !== i.dayKey) continue;
    if (a.category === 'trial_fine') taken += 1;
    else if ((a.pointsAwarded?.[i.attr] ?? 0) < 0) return 'tide';
  }
  return taken >= TRIAL_FINE_DAILY_MAX ? 'max' : null;
}

/** 扣点那条记录上的话 */
export const fineDescription = (name: string, label: string, i: { plannedMin: number; doneMin: number }): string =>
  `试炼没走满 ${name} -1（${label.trim() || TRIAL_UNNAMED}：约好 ${i.plannedMin} 分钟，走了 ${i.doneMin} 分钟）`;

/** 此刻收工会不会碰上「没走满扣 1 点」：这一场开着它、过了反悔的那一分钟、钟还没走到头 */
export const fineOnStop = (run: TrialRun, now: number): boolean =>
  !!run.fine && run.phase === 'focus' && elapsedSec(run, now) >= TRIAL_FINE_GRACE_SEC && remainingSec(run, now) > 0;

// ── 往短了改 ─────────────────────────────────────────────────────────

export interface AmendedTrial extends TrialSpread {
  minutes: number;
  sec: number;
  units: number;
  passed: boolean;
}

/** 这一场原来各项拿了几点（塔罗 / 技能那些加成之前的数） */
export const trialPointsOf = (t: ActivityTrial, attrs: readonly AttributeId[]): TrialPoints => (attrs.length === 1
  ? { [attrs[0]]: whole(t.base) + whole(t.bonus) }
  : spreadPoints(attrs, unitsOf(t), bonusAttrsOf(t, attrs), whole(t.base)).points);

/**
 * 收工之后把时长往短了改（正计时忘了关、守到一半睡着了）：新的时长之下各样剩多少。**只会变少**——往长了改等于自己给自己发点。
 * 番茄按改完之后的当天累计重算：那天一共该有几个，多出来的从这一场里退（退不过这一场自己折的）；点跟着番茄走。
 */
export function amendedTrial(t: ActivityTrial, minutes: number, day: Pick<TrialDayTotals, 'minutes' | 'units'>, attrs: readonly AttributeId[]): AmendedTrial {
  const was = Math.floor(t.sec / 60);
  const unitsWas = unitsOf(t), bonusOn = bonusAttrsOf(t, attrs);
  const m = Math.min(was, Math.max(TRIAL_MIN_RECORD_MIN, Math.floor(Number.isFinite(minutes) ? minutes : was)));
  if (m >= was) {
    return { minutes: was, sec: t.sec, units: unitsWas, base: whole(t.base), bonus: t.bonus ?? 0, bonusAttrs: bonusOn, points: trialPointsOf(t, attrs), passed: t.passed };
  }
  const allowed = Math.floor((day.minutes - was + m) / TRIAL_UNIT_MIN);
  const units = Math.max(0, unitsWas - Math.max(0, day.units - allowed));
  const passed = t.passed && (t.mode === 'stopwatch' ? m >= TRIAL_STOPWATCH_PASS_MIN : m >= t.plannedMin);
  return { minutes: m, sec: m * 60, units, ...spreadPoints(attrs, units, passed ? bonusOn : [], whole(t.base)), passed };
}

/** 塔罗 / 技能 / 面具这些加成是乘在原始点上的：原始点从 from 退到 to，实际记上去的那个数按同样的比例退 */
export const scaledAward = (got: number, from: number, to: number): number =>
  got <= 0 || to <= 0 ? 0 : from <= 0 || to >= from ? got : Math.min(got, Math.max(to, Math.round((got * to) / from)));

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
  /** 最近 7 天各属性的分钟（记在几项上的，每一项都算这么久） */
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
      for (const k of trialAttrsOf(a)) weekByAttr[k] += m;
    }
    if (key === todayKey) {
      s.todayMin += m;
      s.todaySessions += 1;
      s.todayBase += whole(t.base);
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

/** 「09:46」：这一刻是几点 */
export const fmtTime = (ms: number): string => {
  const d = new Date(ms);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/** 「45 分钟」「1 小时 20 分」「2 小时」 @copy */
export function fmtMinutes(min: number): string {
  const m = Math.max(0, Math.round(min));
  if (m < 60) return `${m} 分钟`;
  const h = Math.floor(m / 60), r = m % 60;
  return r === 0 ? `${h} 小时` : `${h} 小时 ${r} 分`;
}
