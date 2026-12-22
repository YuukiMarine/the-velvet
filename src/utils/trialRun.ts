/**
 * 逆境试炼（番茄钟，第 38 批 m；u 重做）——运行时那一半：正在走的这一场存在哪、到点谁来结算、结算成一条记录、连着的下一场谁来接。
 * 纯逻辑（怎么算）在 utils/trial；往后要响的每一声在 utils/trialPlan；安卓那一侧在 utils/trialNative；页面在 pages/Trial。
 *
 * 几条要紧的：
 *   · 正在走的一场只存本机（localStorage）。钟按墙上时间算，App 被杀 / 息屏 / 切后台都不影响；回来的时候按时刻结算，
 *     记录落在**停下的那一刻**，跨了零点的压在**开始那天**（昨晚开的、今早才打开，记在昨晚）。
 *   · 结算幂等：记录上带着这一场的 id，写之前先查库——结算到一半被杀、下次开机再结算一遍，不会记两条。
 *     一轮里每一段的 id 是推出来的，两个标签页各结各的也撞在同一个 id 上。
 *   · 回来晚了，中间该结的一段一段补（settleDue 的循环）：守完→歇→下一场……直到追上现在。
 *   · 页面不在前台时不结算（留给系统通知去提醒）；回到前台再结——否则后台里悄悄结掉、顺手把通知撤了，人就收不到「到点了」。
 *   · 到点提醒：安卓交给前台服务照表走；苹果 / 老安装包排普通本地通知；网页端没有，回到这页时结算。
 *   · 没走满扣 1 点（第 38 批 aa，自己在设置里开的）：先扣、再写这一场的记录——倒过来的话，刚加上去的那一点可能升了一级又掉回来。
 *     扣不扣得着在 store.fineTrial 的事务里定，同一场结几遍都只扣一次。
 */
import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';
import type { ActivityTrial, AttributeId } from '@/types';
import { db } from '@/db';
import { useAppStore, toLocalDateKey } from '@/store';
import { isNative } from '@/utils/native';
import { getNotifPermission, requestNotifPermission } from '@/utils/notifications';
import { triggerLightHaptic, triggerSuccessFeedback } from '@/utils/feedback';
import {
  TRIAL_ATTRS, TRIAL_CUSTOM_MAX, TRIAL_CUSTOM_MIN, TRIAL_NOTIF_BASE, TRIAL_NOTIF_COUNT, TRIAL_PRESETS, TRIAL_ROUNDS_MAX, TRIAL_UNIT_MIN,
  adversityAttrs, attrsOf, busyUntilOf, clampMinutes, clampRounds, cleanAttrs, dueReason, elapsedSec, endsAt, fineBlock, fineOnStop, isGuarding, newFocusRun, newRestRun, nextDueAt, outcomeOf,
  parseTrialSound, pauseRun, recordAtOf, resumeRun, retargetRest, seriesFocusOf, seriesRestOf, singleRestId, suggestedRestMin, targetOf, trialDayKey, trialDayTotals, trialDescription, trialLedger, trialOf,
  trialReward, type TrialMode, type TrialReward, type TrialRun, type TrialSeries, type TrialSound, type TrialTarget,
} from '@/utils/trial';
import { buildTrialPlan, trialNotifs } from '@/utils/trialPlan';
import { clearTrialPlan, drainTrialReport, onTrialNative, pushTrialPlan, trialNativeOn, type TrialNativeAway, type TrialNativeEvent } from '@/utils/trialNative';

const RUN_KEY = 'velvet:trial:run';
const PREFS_KEY = 'velvet:trial:prefs';

/** 上次怎么开的：只是这台设备上的习惯，不进设置、不同步 */
export interface TrialPrefs {
  mode: TrialMode;
  minutes: number;
  attribute: AttributeId;
  /** 还记在哪几项 */
  more: AttributeId[];
  /** 连续几场 */
  rounds: number;
  /** 试炼页开着的时候不让屏幕熄 */
  keepAwake: boolean;
  /** 严格：离开超过 30 秒当场收工（只有安卓开得了） */
  strict: boolean;
  /** 音律：试炼的时候放什么；null = 不放 */
  sound: TrialSound | null;
  /** 音律的音量 0–100 */
  soundVolume: number;
}

/** 别处带过来的预设（对着任务开 / 从逆流预警进来 / 助手帮开的） */
export interface TrialDraft {
  label?: string;
  attribute?: AttributeId;
  /** 只在写了 attribute 的时候算数 */
  more?: readonly AttributeId[];
  todoId?: string;
  stepId?: string;
  minutes?: number;
}

/** 这一场是怎么停的：到点 / 自己收工 / 停太久 / 严格模式离开太久 */
export type TrialEnd = 'end' | 'hand' | 'pause' | 'strict';

/** 一轮连着的合计（按记录算，中途被杀也对得上） */
export interface TrialSeriesSum { index: number; total: number; passed: number; minutes: number; gained: Partial<Record<AttributeId, number>> }

/** 刚结算完的那一场：试炼页拿它画「试炼通过」那一屏 */
export interface TrialResult {
  runId: string;
  kind: 'record' | 'discard';
  end: TrialEnd;
  label: string;
  attribute: AttributeId;
  more?: AttributeId[];
  todoId?: string;
  stepId?: string;
  mode: TrialMode;
  plannedMin: number;
  minutes: number;
  passed: boolean;
  base: number;
  bonus: number;
  capped: TrialReward['capped'];
  nextIn: number | null;
  /** 开着「没走满扣 1 点」：on = 没扣，taken = 从主的那一项扣了 */
  fine?: ActivityTrial['fine'];
  /** 实际记到属性上的点（过了塔罗 / 技能 / 面具这些加成之后的数） */
  gained: Partial<Record<AttributeId, number>>;
  activityId?: string;
  startedAt: number;
  /** 停在哪一刻 */
  endedAt: number;
  /** 记录落在哪一刻（跨了零点的是开始那天的最后一秒） */
  at: number;
  /** 算上这一场，那天通过了几场（决定建议歇多久、今晚备战多看几张） */
  passedThatDay: number;
  strict?: boolean;
  /** 离开过几次 / 共多少秒：安卓才有 */
  leaves?: number;
  awaySec?: number;
  series?: TrialSeriesSum;
  /** 往短了改过 */
  amended?: boolean;
}

interface TrialState {
  run: TrialRun | null;
  /** 还没看过的结果 */
  result: TrialResult | null;
  /** 刚看过的那一个：一轮里歇着的时候可以再翻出来看 */
  last: TrialResult | null;
  draft: TrialDraft | null;
  prefs: TrialPrefs;
  /** 正在把这一场写成记录 */
  settling: boolean;
  /** 原生端：通知没授权，到点不会响 */
  notifBlocked: boolean;
  /** 安卓那一侧在：能数离开、能开严格、通知栏上有倒计时 */
  nativeSide: boolean;
  hydrated: boolean;
}

const DEFAULT_PREFS: TrialPrefs = {
  mode: 'countdown', minutes: TRIAL_UNIT_MIN, attribute: 'knowledge', more: [], rounds: 1, keepAwake: false, strict: false, sound: null, soundVolume: 60,
};

const isAttr = (v: unknown): v is AttributeId => typeof v === 'string' && (TRIAL_ATTRS as string[]).includes(v);
const moreOf = (attribute: AttributeId, more: unknown): AttributeId[] => cleanAttrs([attribute, ...(Array.isArray(more) ? more : [])]).slice(1);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const intIn = (v: unknown, lo: number, hi: number): v is number => num(v) && Number.isInteger(v) && v >= lo && v <= hi;

function readPrefs(): TrialPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as Partial<TrialPrefs> | null;
    if (!raw || typeof raw !== 'object') return DEFAULT_PREFS;
    const attribute = isAttr(raw.attribute) ? raw.attribute : DEFAULT_PREFS.attribute;
    return {
      mode: raw.mode === 'stopwatch' ? 'stopwatch' : 'countdown',
      minutes: clampMinutes(Number(raw.minutes ?? DEFAULT_PREFS.minutes)),
      attribute, more: moreOf(attribute, raw.more),
      rounds: clampRounds(Number(raw.rounds ?? 1)),
      keepAwake: raw.keepAwake === true,
      strict: raw.strict === true,
      sound: parseTrialSound(raw.sound),
      soundVolume: num(raw.soundVolume) ? Math.max(0, Math.min(100, Math.round(raw.soundVolume))) : DEFAULT_PREFS.soundVolume,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function parseSeries(v: unknown): TrialSeries | null {
  if (!v || typeof v !== 'object') return null;
  const s = v as Partial<TrialSeries>;
  if (typeof s.id !== 'string' || !s.id) return null;
  if (!intIn(s.total, 2, TRIAL_ROUNDS_MAX) || !intIn(s.index, 1, s.total)) return null;
  if (!intIn(s.minutes, TRIAL_CUSTOM_MIN, TRIAL_CUSTOM_MAX)) return null;
  return { id: s.id, index: s.index, total: s.total, minutes: s.minutes, before: num(s.before) ? Math.max(0, Math.floor(s.before)) : 0 };
}

/** 存着的那一场可能是别的版本写的 / 被手改过：逐项验过才认（一轮的信息残缺就当单独一场，不为它丢掉整场） */
export function parseStoredRun(raw: string | null): TrialRun | null {
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as Partial<TrialRun> | null;
    if (!r || typeof r !== 'object') return null;
    if (typeof r.id !== 'string' || !r.id) return null;
    if (r.phase !== 'focus' && r.phase !== 'rest') return null;
    if (r.mode !== 'countdown' && r.mode !== 'stopwatch') return null;
    if (!isAttr(r.attribute)) return null;
    if (!num(r.plannedSec) || r.plannedSec <= 0 || r.plannedSec > 12 * 3600) return null;
    if (!num(r.startedAt) || !num(r.pausedMs) || r.pausedMs < 0) return null;
    if (r.pausedAt !== undefined && !num(r.pausedAt)) return null;
    const todoId = typeof r.todoId === 'string' && r.todoId ? r.todoId : undefined;
    const more = moreOf(r.attribute, r.more);
    const mine = [r.attribute, ...more];
    const tides = cleanAttrs(Array.isArray(r.tides) ? r.tides : []).filter((k) => mine.includes(k));
    const series = parseSeries(r.series);
    return {
      id: r.id, phase: r.phase, mode: r.mode, label: typeof r.label === 'string' ? r.label.slice(0, 60) : '',
      attribute: r.attribute, ...(more.length ? { more } : {}), ...(todoId ? { todoId } : {}),
      ...(todoId && typeof r.stepId === 'string' && r.stepId ? { stepId: r.stepId } : {}),
      plannedSec: r.plannedSec, startedAt: r.startedAt,
      ...(r.pausedAt !== undefined ? { pausedAt: r.pausedAt } : {}),
      pausedMs: r.pausedMs, pauses: num(r.pauses) ? Math.max(0, Math.floor(r.pauses)) : 0,
      ...(tides.length ? { tides } : {}),
      ...(r.strict === true ? { strict: true } : {}),
      ...(r.fine === true ? { fine: true } : {}),
      ...(num(r.leaves) && r.leaves >= 0 ? { leaves: Math.floor(r.leaves), awayMs: num(r.awayMs) ? Math.max(0, r.awayMs) : 0 } : {}),
      ...(series ? { series } : {}),
    };
  } catch {
    return null;
  }
}

function persistRun(run: TrialRun | null): void {
  try {
    if (run) localStorage.setItem(RUN_KEY, JSON.stringify(run));
    else localStorage.removeItem(RUN_KEY);
  } catch { /* 存不了：这一场只活在这次运行里 */ }
}
const storedRun = (): TrialRun | null => {
  try { return parseStoredRun(localStorage.getItem(RUN_KEY)); } catch { return null; }
};

export const useTrialStore = create<TrialState>(() => ({
  run: null, result: null, last: null, draft: null, prefs: readPrefs(), settling: false, notifBlocked: false, nativeSide: false, hydrated: false,
}));

const state = () => useTrialStore.getState();
const visible = () => typeof document === 'undefined' || document.visibilityState === 'visible';

// ── 到点的提醒 ───────────────────────────────────────────────────────

const OUR_NOTIFS = Array.from({ length: TRIAL_NOTIF_COUNT }, (_, i) => ({ id: TRIAL_NOTIF_BASE + i }));

/** 把往后要响的每一声重排一遍（没有在走的 = 全撤）。ask = 可以弹系统的授权框（只在用户亲手点「开始」的那一下） */
async function syncBells(ask = false): Promise<void> {
  if (!isNative()) return;
  const was = state().run;
  try {
    if (was) {
      let perm = await getNotifPermission();
      if (perm === 'prompt' && ask) perm = await requestNotifPermission();
      useTrialStore.setState({ notifBlocked: perm !== 'granted' });
    }
    const native = await trialNativeOn();
    // 上面都是等的：等的时候这一场可能已经停了 / 换段了，永远按最新的那一段排
    const run = state().run;
    const plan = run ? buildTrialPlan(run, attrName, restAfter(run), fineNow(run)) : null;
    if (native && !plan) await clearTrialPlan();
    const carried = !!plan && native && await pushTrialPlan(plan);
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.cancel({ notifications: OUR_NOTIFS });
    if (!plan || carried || state().notifBlocked) return;
    const list = trialNotifs(plan, Date.now());
    if (!list.length) return;
    await LocalNotifications.schedule({
      notifications: list.map((n) => ({
        id: n.id, title: n.title, body: n.body,
        schedule: { at: new Date(n.at), allowWhileIdle: true },
        extra: { content: 'trial' },
      })),
    });
  } catch { /* 插件不可用：到点不响，回到这页照常结算 */ }
}
const attrName = (id: AttributeId): string => useAppStore.getState().settings?.attributeNames?.[id] ?? '';
/** 没走满就收工的话，真会从哪一项扣（那一项的名字；扣不着是空） */
const fineFrom = (attr: AttributeId, startedAt: number): string => {
  const { activities, attributes } = useAppStore.getState();
  const points = attributes?.find((a) => a.id === attr)?.points ?? 0;
  return fineBlock({ attr, points, activities, dayKey: trialDayKey(startedAt) }) ? '' : attrName(attr) || attr;
};
/** 正在走的这一场，此刻收工会从哪一项扣（没开 / 扣不着都是空） */
export const fineNow = (run: TrialRun): string => (run.fine ? fineFrom(run.attribute, run.startedAt) : '');
/** 现在开一场的话，没走满会从哪一项扣（助手那张卡上要先写明） */
export const fineIfStarted = (t: Pick<TrialStartConfig, 'mode' | 'attribute'>): string => (t.mode === 'countdown' && fineEnabled() ? fineFrom(t.attribute, Date.now()) : '');
/** 这一场要是走满了，接着该歇几分钟 */
const restAfter = (run: TrialRun): number => suggestedRestMin(trialDayTotals(useAppStore.getState().activities, trialDayKey(run.startedAt)).passed + 1);

/** 连着几次改动（结算→歇→下一场）只排最后一次 */
let bellsQueue: Promise<void> = Promise.resolve();
function ringLater(ask = false): void {
  bellsQueue = bellsQueue.then(() => syncBells(ask)).catch(() => undefined);
  // 别的提醒、助手的推送也重排一遍：开场了就挪到走完以后，收工了就放回来（第 38 批 y；它自己合并 250 毫秒内的连发）
  void useAppStore.getState().syncNotifications?.();
}

// ── 到点的看守 ───────────────────────────────────────────────────────

let watchTimer: ReturnType<typeof setTimeout> | null = null;
let listening = false;

function armWatcher(): void {
  if (watchTimer) { clearTimeout(watchTimer); watchTimer = null; }
  const run = state().run;
  if (!run) return;
  // setTimeout 最长约 24.8 天，这里最多十几个小时；后台会被节流 / 冻结，所以回到前台还要再看一眼（下面的监听）
  watchTimer = setTimeout(() => { void settleIfDue(); }, Math.max(0, nextDueAt(run) - Date.now()) + 50);
}

function ensureListeners(): void {
  if (listening || typeof document === 'undefined') return;
  listening = true;
  const back = () => { if (visible()) void settleIfDue(); };
  document.addEventListener('visibilitychange', back);
  window.addEventListener('focus', back);
  // 别的标签页动了这一场（开始 / 暂停 / 收工）：跟上，别两边各结一遍
  window.addEventListener('storage', (e) => {
    if (e.key !== RUN_KEY) return;
    useTrialStore.setState({ run: parseStoredRun(e.newValue) });
    armWatcher();
  });
  void onTrialNative(() => { void settleIfDue(); });
}

// ── 换段 ─────────────────────────────────────────────────────────────

/** 这一段收掉，换成下一段（没有就是空）。先落盘再进内存：中间被杀，下次开机接得上 */
function replaceRun(runId: string, next: TrialRun | null): void {
  const stored = storedRun();
  // 另一个标签页已经走到后面去了：跟它，别把它的写回旧的
  const winner = stored && stored.id !== runId ? stored : next;
  if (!stored || stored.id === runId) persistRun(next);
  if (state().run?.id === runId) useTrialStore.setState({ run: winner });
  armWatcher();
}

/** 只动当前这一段的几个字段（暂停 / 继续 / 换一件 / 离开次数） */
function patchRun(next: TrialRun): void {
  persistRun(next);
  useTrialStore.setState({ run: next });
  armWatcher();
}

// ── 结算 ─────────────────────────────────────────────────────────────

let settleChain: Promise<void> = Promise.resolve();
function enqueue(job: () => Promise<void>): Promise<void> {
  const run = settleChain.then(job);
  settleChain = run.catch(() => undefined);
  return run;
}

/** 原生数好的离开（按段累计）：到结算那一段时拿来用 */
const awayOf = new Map<string, TrialNativeAway>();
const withAway = (run: TrialRun): TrialRun => {
  const a = awayOf.get(run.id);
  return a ? { ...run, leaves: a.leaves, awayMs: a.ms } : run;
};

/** 一轮的合计：从记录里数（刚写进去的也在里面） */
function sumSeries(s: TrialSeries): TrialSeriesSum {
  const out: TrialSeriesSum = { index: s.index, total: s.total, passed: 0, minutes: 0, gained: {} };
  for (const a of useAppStore.getState().activities) {
    const t = trialOf(a);
    if (!t || t.seriesId !== s.id) continue;
    out.minutes += Math.floor(t.sec / 60);
    if (t.passed) out.passed += 1;
    for (const k of TRIAL_ATTRS) {
      const v = a.pointsAwarded?.[k] ?? 0;
      if (v > 0) out.gained[k] = (out.gained[k] ?? 0) + v;
    }
  }
  return out;
}

/** 把一场写成记录（或者作废）。返回 false = 现在还结不了（库没读完），这一场原样留着 */
async function settleFocus(cur: TrialRun, now: number, opts: { end: TrialEnd; discard?: boolean }): Promise<boolean> {
  const run = withAway(cur);
  const outcome = opts.discard ? { kind: 'discard' as const, sec: elapsedSec(run, now) } : outcomeOf(run, now);
  const plannedMin = run.mode === 'stopwatch' ? 0 : Math.round(run.plannedSec / 60);
  const app = useAppStore.getState();
  // 还没读完库：这一场留着，等下一次（开机尾巴 / 回到前台）再结。不留记录、也不用扣点的那种没什么可等的
  const fining = fineOnStop(run, now);
  if (!app.user && (outcome.kind === 'record' || fining)) return false;
  const stoppedAt = outcome.kind === 'record' ? outcome.at : recordAtOf(run, run.pausedAt ?? now);
  const taken = fining && await app.fineTrial({
    runId: run.id, attr: run.attribute, at: stoppedAt, label: run.label, plannedMin, doneMin: Math.floor(outcome.sec / 60),
  }) === 'taken';
  const fine: TrialResult['fine'] = taken ? 'taken' : run.fine ? 'on' : undefined;
  const blank = {
    runId: run.id, end: opts.end, ...targetOf(run), mode: run.mode, plannedMin, startedAt: run.startedAt,
    ...(run.strict ? { strict: true } : {}), ...(fine ? { fine } : {}),
    ...(run.leaves !== undefined ? { leaves: run.leaves, awaySec: Math.round((run.awayMs ?? 0) / 1000) } : {}),
  };
  if (outcome.kind === 'discard') {
    replaceRun(run.id, null);
    useTrialStore.setState({
      result: {
        ...blank, kind: 'discard', minutes: Math.floor(outcome.sec / 60), passed: false, base: 0, bonus: 0, capped: null, nextIn: null, gained: {},
        endedAt: run.pausedAt ?? now, at: stoppedAt, passedThatDay: 0, ...(run.series ? { series: sumSeries(run.series) } : {}),
      },
    });
    return true;
  }

  const dayKey = trialDayKey(outcome.at);
  const rows = await db.activities.toArray();
  // 幂等：这一场已经落过记录了（上次结算到一半被杀）——只收尾，不再写
  const existing = rows.find((a) => trialOf(a)?.id === run.id);
  const totals = trialDayTotals(rows.filter((a) => trialOf(a)?.id !== run.id), dayKey);
  const attrs = attrsOf(run);
  const reward = trialReward({ minutes: outcome.minutes, passed: outcome.passed, attrs, tides: run.tides ?? [], totals });

  let activityId = existing?.id;
  if (!existing) {
    const payload: ActivityTrial = {
      id: run.id, sec: outcome.sec, plannedMin, passed: outcome.passed, mode: run.mode, ...trialLedger(reward, attrs),
      ...(run.todoId ? { todoId: run.todoId } : {}),
      ...(run.stepId ? { stepId: run.stepId } : {}),
      ...(run.pauses > 0 ? { pauses: run.pauses } : {}),
      attr: run.attribute, startedAt: run.startedAt,
      ...(run.leaves !== undefined ? { leaves: run.leaves, awaySec: Math.round((run.awayMs ?? 0) / 1000) } : {}),
      ...(run.strict ? { strict: true } : {}), ...(fine ? { fine } : {}),
      ...(run.series ? { seriesId: run.series.id, round: run.series.index, rounds: run.series.total } : {}),
    };
    const res = await app.addActivity(
      trialDescription(run.label, outcome.minutes),
      reward.points,
      'local',
      { date: new Date(outcome.at), trial: payload },
    );
    activityId = res.activityId || undefined;
  }
  const saved = useAppStore.getState().activities.find((a) => a.id === activityId) ?? existing;
  const gained = gainedOf(saved?.pointsAwarded);
  const savedTrial = existing ? trialOf(existing) : null;
  // 走满了、后面还有：接上休息（从到点那一刻起算，回来晚了也不会往后拖）
  replaceRun(run.id, opts.end === 'end' && outcome.passed ? seriesRestOf(run, outcome.endedAt) : null);
  awayOf.delete(run.id);
  useTrialStore.setState({
    result: {
      ...blank, kind: 'record', minutes: outcome.minutes, passed: outcome.passed,
      base: savedTrial ? savedTrial.base : reward.base, bonus: savedTrial ? (savedTrial.bonus ?? 0) : reward.bonus,
      capped: reward.capped, nextIn: reward.nextIn, gained, activityId, endedAt: outcome.endedAt, at: outcome.at,
      passedThatDay: totals.passed + (outcome.passed ? 1 : 0),
      ...(run.series ? { series: sumSeries(run.series) } : {}),
    },
  });
  if (visible()) {
    if (outcome.passed) triggerSuccessFeedback();
    else triggerLightHaptic();
  }
  return true;
}

function gainedOf(points: Partial<Record<AttributeId, number>> | undefined): Partial<Record<AttributeId, number>> {
  const out: Partial<Record<AttributeId, number>> = {};
  for (const k of TRIAL_ATTRS) {
    const v = points?.[k] ?? 0;
    if (v > 0) out[k] = v;
  }
  return out;
}

/** 歇完了（或者不歇了）：一轮里接上下一场；单独歇的就收掉，把「接着做什么」留给立约页预先填好 */
function leaveRest(rest: TrialRun, at: number): void {
  const next = seriesFocusOf(rest, at, { tides: currentAdversity(), fine: fineEnabled() });
  replaceRun(rest.id, next);
  if (next) {
    useTrialStore.setState((s) => ({ result: null, last: s.result ?? s.last }));
  } else if (!rest.series && !state().draft && rest.label) {
    useTrialStore.setState({ draft: { ...targetOf(rest) } });
  }
  if (visible()) triggerLightHaptic();
}

/** 到 until 这一刻为止，该收的一段一段收掉。返回 false = 卡住了（库没读完） */
async function settleDue(until: number): Promise<boolean> {
  // 一轮最多 7 段，再多就是哪里不对了：别转死
  for (let i = 0; i < 16; i++) {
    const run = state().run;
    if (!run) return true;
    const why = dueReason(run, until);
    if (!why) return true;
    if (run.phase === 'rest') {
      if (why === 'pause') replaceRun(run.id, null);
      else leaveRest(run, endsAt(run) as number);
    } else if (!(await settleFocus(run, until, { end: why }))) {
      return false;
    }
  }
  return true;
}

async function guarded(job: () => Promise<void>): Promise<void> {
  useTrialStore.setState({ settling: true });
  const before = state().run;
  try {
    await job();
  } catch (e) {
    console.warn('[velvet] trial settle failed; will retry', e);
  } finally {
    useTrialStore.setState({ settling: false });
    if (state().run !== before) ringLater();
  }
}

/** 安卓那边记下的一件事，按它发生的时刻补进来。返回 false = 现在还补不了（库没读完），留着下次 */
async function applyNative(e: TrialNativeEvent): Promise<boolean> {
  // 先走到它发生的那一刻：10 点按的暂停，要按 10 点时的样子来
  if (!(await settleDue(e.at))) return false;
  const run = state().run;
  if (!run || run.id !== e.id) {
    const done = state().result;
    // 走满以后在通知上点了「歇 5 分钟」：接在刚收下的那一场后面
    if (e.type === 'rest' && !run && done?.runId === e.id) restFrom(done, e.at);
    return true;
  }
  if (e.type === 'pause') patchRun(pauseRun(run, e.at));
  else if (e.type === 'resume') patchRun(resumeRun(run, e.at));
  else if (e.type === 'finish' && run.phase === 'focus') return settleFocus(run, e.at, { end: 'hand' });
  else if (e.type === 'strict' && run.phase === 'focus') return settleFocus(run, e.at, { end: 'strict' });
  else if (e.type === 'skip' && run.phase === 'rest') leaveRest(run, e.at);
  else if ((e.type === 'stop' || e.type === 'finish') && run.phase === 'rest') replaceRun(run.id, null);
  return true;
}
/** 从安卓那边取来、还没补进来的（那边取完就清了，丢了就真丢了） */
let owed: TrialNativeEvent[] = [];

/**
 * 追上现在：先把安卓那边记下的事补进来，再把该收的收掉。整件事排在一条队里——
 * 回前台时「可见」和「得到焦点」几乎同时来，各跑各的会先按没暂停过的样子结掉，再去补那次暂停。
 * 页面不在前台时只补事、不收：到点那一声留给系统通知去响。
 */
export function settleIfDue(): Promise<void> {
  return enqueue(async () => {
    if (await trialNativeOn()) {
      const rep = await drainTrialReport();
      for (const a of rep.away) awayOf.set(a.id, a);
      owed = [...owed, ...rep.events];
      if (owed.length) await guarded(async () => { while (owed.length && await applyNative(owed[0])) owed = owed.slice(1); });
      // 还在走的这一段：离开次数跟上，界面上看得到
      const cur = state().run;
      const next = cur && withAway(cur);
      if (cur && next && (next.leaves !== cur.leaves || next.awayMs !== cur.awayMs)) patchRun(next);
    }
    const run = state().run;
    if (!run || !visible() || !dueReason(run, Date.now())) return;
    await guarded(async () => { await settleDue(Date.now()); });
  });
}

// ── 对外的动作 ───────────────────────────────────────────────────────

/** 现在哪几项属性在逆流里（读 store 的当前数据；页面要跟着数据变就自己 useMemo 调它） */
export function currentAdversity(): AttributeId[] {
  const app = useAppStore.getState();
  return adversityAttrs(app.activities, app.getCountercurrentWarnings(), toLocalDateKey());
}

/** 「没走满扣 1 点」此刻开着没有 */
const fineEnabled = (): boolean => useAppStore.getState().settings?.trialFineEnabled === true;

/** 人还在一场（一轮）里：逆流等它完了再说 */
export const trialGuarding = (): boolean => isGuarding(state().run);

/** 大概要忙到什么时候（毫秒）；没在试炼是 null。排提醒的那两处照它让路 */
export const trialBusyUntil = (now: number = Date.now()): number | null => busyUntilOf(state().run, now);

/** 把上次没走完的那一场接回来（该收的收掉）。开机尾巴、首页的逆流都会先叫它一次；重复调没有副作用。 */
export async function hydrateTrial(): Promise<void> {
  ensureListeners();
  const first = !state().hydrated;
  if (first) {
    useTrialStore.setState({ run: storedRun(), hydrated: true });
    void trialNativeOn().then((on) => useTrialStore.setState({ nativeSide: on }));
  }
  armWatcher();
  await settleIfDue();
  // 提醒可能在重装 / 重启后丢了：补排一次（不弹授权框）
  if (first && state().run) ringLater();
}

export interface TrialStartConfig extends TrialTarget {
  mode: TrialMode;
  minutes: number;
  /** 连续几场（只有倒计时轮得起来） */
  rounds?: number;
  strict?: boolean;
}

/** 开一场。已经有一场（一轮）在走：不动它，返回 false。 */
export function startTrial(cfg: TrialStartConfig): boolean {
  ensureListeners();
  if (isGuarding(state().run)) return false;
  const now = Date.now();
  const before = trialDayTotals(useAppStore.getState().activities, trialDayKey(now)).passed;
  const run = newFocusRun({ id: uuidv4(), ...cfg, tides: currentAdversity(), fine: fineEnabled(), before, now });
  persistRun(run);
  useTrialStore.setState({ run, result: null, last: null, draft: null });
  setTrialPrefs({
    mode: cfg.mode, attribute: cfg.attribute, more: attrsOf(cfg).slice(1),
    ...(cfg.mode === 'countdown' ? { minutes: clampMinutes(cfg.minutes), ...(cfg.rounds ? { rounds: clampRounds(cfg.rounds) } : {}) } : {}),
  });
  armWatcher();
  ringLater(true);
  return true;
}

export function pauseTrial(): void {
  const run = state().run;
  if (!run) return;
  const next = pauseRun(run, Date.now());
  if (next === run) return;
  patchRun(next);
  ringLater();
}

export function resumeTrial(): void {
  const run = state().run;
  if (!run || dueReason(run, Date.now()) === 'pause') return; // 已经停到头了：等着收工
  const next = resumeRun(run, Date.now());
  if (next === run) return;
  patchRun(next);
  ringLater();
}

/** 手动收工：够 10 分钟留一条记录（没走满不算通过），不够的作废；一轮里收工 = 这一轮到此为止。discard = 不管多久都不留记录。 */
export async function finishTrial(opts: { discard?: boolean } = {}): Promise<void> {
  const run = state().run;
  if (!run) return;
  await enqueue(async () => {
    const cur = state().run;
    if (!cur || cur.id !== run.id) return; // 排队的时候这一场已经被收掉了
    await guarded(async () => {
      if (cur.phase === 'rest') { replaceRun(cur.id, null); return; }
      // 点「收工」的时候其实已经到点 / 停到头了：按到点收
      await settleFocus(cur, Date.now(), { end: opts.discard ? 'hand' : dueReason(cur, Date.now()) ?? 'hand', discard: opts.discard });
    });
  });
}

/** 不歇了 / 歇够了：一轮里马上开下一场；单独歇的就收掉 */
export function skipRest(): void {
  const run = state().run;
  if (!run || run.phase !== 'rest') return;
  leaveRest(run, Date.now());
  ringLater();
}

/** 歇着的时候：这一轮不接了 */
export function stopSeries(): void {
  const run = state().run;
  if (!run || run.phase !== 'rest') return;
  replaceRun(run.id, null);
  useTrialStore.setState({ result: null });
  ringLater();
}

/** 一轮里歇着的时候：下一场换一件做 */
export function retargetNext(t: TrialTarget): void {
  const run = state().run;
  if (!run || run.phase !== 'rest') return;
  patchRun(retargetRest(run, t));
  ringLater();
}

function restFrom(after: TrialResult | null, at: number, minutes?: number): void {
  const { attribute } = after ?? state().prefs;
  const run = newRestRun(after ? singleRestId(after.runId) : uuidv4(), minutes ?? suggestedRestMin(after?.passedThatDay ?? 0), attribute, at, after ? targetOf(after) : undefined);
  persistRun(run);
  useTrialStore.setState((s) => ({ run, result: null, last: s.result ?? s.last }));
  armWatcher();
}

/** 歇一会儿（不出记录、不出点）。有试炼在走的时候不能歇。 */
export function startRest(minutes: number): boolean {
  ensureListeners();
  if (isGuarding(state().run)) return false;
  restFrom(state().result, Date.now(), minutes);
  ringLater();
  return true;
}

export function setTrialPrefs(patch: Partial<TrialPrefs>): void {
  const prefs = { ...state().prefs, ...patch };
  useTrialStore.setState({ prefs });
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* 记不住就下次再选 */ }
}

export const setTrialDraft = (draft: TrialDraft | null): void => { useTrialStore.setState({ draft }); };

/** 结果看过了：收起来（一轮里歇着的时候还能翻出来看，见 reopenTrialResult） */
export const clearTrialResult = (): void => { useTrialStore.setState((s) => ({ result: null, last: s.result ?? s.last })); };
export const reopenTrialResult = (): void => { useTrialStore.setState((s) => ({ result: s.result ?? s.last })); };

/** 把刚收工的这一场往短了改（正计时忘了关、中途睡着了）。点数跟着退。返回 false = 没改成 */
export async function shortenTrial(minutes: number): Promise<boolean> {
  const r = state().result ?? state().last;
  if (!r?.activityId || r.kind !== 'record') return false;
  const saved = await useAppStore.getState().amendTrial(r.activityId, minutes);
  const t = saved ? trialOf(saved) : null;
  if (!saved || !t) return false;
  const next: TrialResult = {
    ...r, minutes: Math.floor(t.sec / 60), passed: t.passed, base: t.base, bonus: t.bonus ?? 0, gained: gainedOf(saved.pointsAwarded), amended: true, capped: null, nextIn: null,
    passedThatDay: r.passedThatDay - (r.passed && !t.passed ? 1 : 0),
  };
  useTrialStore.setState((s) => ({ result: s.result?.runId === r.runId ? next : s.result, last: s.last?.runId === r.runId ? next : s.last }));
  return true;
}

/** 带着预设去试炼页（对着任务开 / 从逆流预警进来）。一轮里正歇着 = 下一场换成它；有一场在走就只是把人带过去。 */
export function openTrialWith(draft: TrialDraft | null): void {
  const run = state().run;
  if (draft && run?.phase === 'rest' && run.series && draft.label) {
    retargetNext({ label: draft.label, ...(draft.attribute ? { attribute: draft.attribute, more: draft.more } : { attribute: run.attribute, more: run.more }), todoId: draft.todoId, stepId: draft.stepId });
  } else if (draft && !isGuarding(run)) {
    useTrialStore.setState((s) => ({ draft, result: null, last: s.result ?? s.last }));
  }
  useAppStore.getState().setCurrentPage('trial');
}

/** 有一场正走着（含停着）：这时候开不了第二场，别处的「试炼」入口先收起来。歇着不算——一轮里歇着时点别的事 = 换下一场 */
export const useTrialFocusing = (): boolean => useTrialStore((s) => s.run?.phase === 'focus');

/** 预设里的时长落到哪一档：正好是某一档就用它，不是就当自定 */
export const isPresetMinutes = (m: number): boolean => TRIAL_PRESETS.includes(m);

/** 测试用：把模块状态清回出厂 */
export function __resetTrialForTest(): void {
  if (watchTimer) { clearTimeout(watchTimer); watchTimer = null; }
  settleChain = Promise.resolve();
  bellsQueue = Promise.resolve();
  awayOf.clear();
  owed = [];
  useTrialStore.setState({
    run: null, result: null, last: null, draft: null, prefs: DEFAULT_PREFS, settling: false, notifBlocked: false, nativeSide: false, hydrated: false,
  });
}
