/**
 * 逆境试炼（番茄钟，第 38 批 m）——运行时那一半：正在走的这一场存在哪、到点谁来结算、结算成一条记录、到点的本地通知。
 * 纯逻辑（怎么算）在 utils/trial；页面在 pages/Trial；别的页上那枚小钟在 components/trial/TrialPill。
 *
 * 几条要紧的：
 *   · 正在走的一场只存本机（localStorage）。钟按墙上时间算，App 被杀 / 息屏 / 切后台都不影响；回来的时候按时刻结算，
 *     记录落在**到点那一刻**（昨晚到点、今早才打开，记在昨晚）。
 *   · 结算幂等：记录上带着这一场的 id，写之前先查库——结算到一半被杀、下次开机再结算一遍，不会记两条。
 *   · 页面不在前台时不结算（留给系统通知去提醒）；回到前台再结——否则后台里悄悄结掉、顺手把通知撤了，人就收不到「到点了」。
 *   · 原生端到点提醒走本地通知（精确闹钟，App 被划掉也会响）；网页端没有通知，回到这页时结算。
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
  TRIAL_ATTRS, TRIAL_NOTIF_ID, TRIAL_PRESETS, TRIAL_UNIT_MIN, adversityAttrs, clampMinutes, elapsedSec, endsAt, isDue, isPaused,
  newFocusRun, newRestRun, outcomeOf, pauseRun, resumeRun, trialDayKey, trialDayTotals, trialDescription, trialOf, trialReward,
  fmtMinutes,
  type TrialMode, type TrialRun,
} from '@/utils/trial';

const RUN_KEY = 'velvet:trial:run';
const PREFS_KEY = 'velvet:trial:prefs';

/** 上次怎么开的：只是这台设备上的习惯，不进设置、不同步 */
export interface TrialPrefs {
  mode: TrialMode;
  minutes: number;
  attribute: AttributeId;
  /** 试炼页开着的时候不让屏幕熄 */
  keepAwake: boolean;
}

/** 别处带过来的预设（对着任务开 / 从逆流预警进来 / 助手帮开的） */
export interface TrialDraft {
  label?: string;
  attribute?: AttributeId;
  todoId?: string;
  minutes?: number;
}

/** 刚结算完的那一场：试炼页拿它画结果卡 */
export interface TrialResult {
  runId: string;
  kind: 'record' | 'discard';
  label: string;
  attribute: AttributeId;
  todoId?: string;
  mode: TrialMode;
  plannedMin: number;
  minutes: number;
  passed: boolean;
  base: number;
  bonus: number;
  capped: boolean;
  nextIn: number | null;
  /** 实际记到属性上的点（过了塔罗 / 技能 / 面具这些加成之后的数） */
  gained: Partial<Record<AttributeId, number>>;
  activityId?: string;
  /** 记录落在哪一刻 */
  at: number;
  /** 算上这一场，那天通过了几场（决定建议歇多久） */
  passedThatDay: number;
  /** 到点自动结算的（不是手动收工） */
  auto: boolean;
}

interface TrialState {
  run: TrialRun | null;
  result: TrialResult | null;
  draft: TrialDraft | null;
  prefs: TrialPrefs;
  /** 正在把这一场写成记录 */
  settling: boolean;
  /** 原生端：通知没授权，到点不会响 */
  notifBlocked: boolean;
  hydrated: boolean;
}

const DEFAULT_PREFS: TrialPrefs = { mode: 'countdown', minutes: TRIAL_UNIT_MIN, attribute: 'knowledge', keepAwake: false };

const isAttr = (v: unknown): v is AttributeId => typeof v === 'string' && (TRIAL_ATTRS as string[]).includes(v);

function readPrefs(): TrialPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as Partial<TrialPrefs> | null;
    if (!raw || typeof raw !== 'object') return DEFAULT_PREFS;
    return {
      mode: raw.mode === 'stopwatch' ? 'stopwatch' : 'countdown',
      minutes: clampMinutes(Number(raw.minutes ?? DEFAULT_PREFS.minutes)),
      attribute: isAttr(raw.attribute) ? raw.attribute : DEFAULT_PREFS.attribute,
      keepAwake: raw.keepAwake === true,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

/** 存着的那一场可能是别的版本写的 / 被手改过：逐项验过才认 */
export function parseStoredRun(raw: string | null): TrialRun | null {
  if (!raw) return null;
  try {
    const r = JSON.parse(raw) as Partial<TrialRun> | null;
    if (!r || typeof r !== 'object') return null;
    if (typeof r.id !== 'string' || !r.id) return null;
    if (r.phase !== 'focus' && r.phase !== 'rest') return null;
    if (r.mode !== 'countdown' && r.mode !== 'stopwatch') return null;
    if (!isAttr(r.attribute)) return null;
    const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
    if (!num(r.plannedSec) || (r.plannedSec as number) <= 0 || (r.plannedSec as number) > 12 * 3600) return null;
    if (!num(r.startedAt) || !num(r.pausedMs) || (r.pausedMs as number) < 0) return null;
    if (r.pausedAt !== undefined && !num(r.pausedAt)) return null;
    return {
      id: r.id, phase: r.phase, mode: r.mode, label: typeof r.label === 'string' ? r.label.slice(0, 60) : '',
      attribute: r.attribute, ...(typeof r.todoId === 'string' && r.todoId ? { todoId: r.todoId } : {}),
      plannedSec: r.plannedSec as number, startedAt: r.startedAt as number,
      ...(r.pausedAt !== undefined ? { pausedAt: r.pausedAt } : {}),
      pausedMs: r.pausedMs as number, pauses: num(r.pauses) ? Math.max(0, Math.floor(r.pauses as number)) : 0,
      ...(r.adversity === true ? { adversity: true } : {}),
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

export const useTrialStore = create<TrialState>(() => ({
  run: null, result: null, draft: null, prefs: readPrefs(), settling: false, notifBlocked: false, hydrated: false,
}));

const state = () => useTrialStore.getState();
const visible = () => typeof document === 'undefined' || document.visibilityState === 'visible';

// ── 到点的本地通知（原生端）──────────────────────────────────────────

async function cancelEndNotif(): Promise<void> {
  if (!isNative()) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.cancel({ notifications: [{ id: TRIAL_NOTIF_ID.focus }, { id: TRIAL_NOTIF_ID.rest }] });
  } catch { /* 撤不掉就让它响：最多多一条提醒 */ }
}

/** 到点提醒的文案（纯函数，测试用） */
export function endNotifText(run: Pick<TrialRun, 'phase' | 'mode' | 'label' | 'plannedSec'>): { title: string; body: string } {
  if (run.phase === 'rest') return { title: '休息结束', body: '下一场试炼，随时可以开始。' };
  const what = run.label.trim() ? `「${run.label.trim()}」` : '这一场';
  if (run.mode === 'stopwatch') return { title: '试炼收工', body: `${what}已经走满 ${fmtMinutes(Math.round(run.plannedSec / 60))}，替你收在这里。回来看看这一笔。` };
  return { title: '试炼通过', body: `${what}的 ${fmtMinutes(Math.round(run.plannedSec / 60))}守住了。回来领这一笔。` };
}

/**
 * 给正在走的这一场排到点提醒。ask = 可以弹系统的授权框（只在用户亲手点「开始」的那一下）。
 * 提醒排在到点后 1.5 秒：人就在这页上的话，页面自己先结算并把它撤掉，不会又响一声。
 */
async function scheduleEndNotif(run: TrialRun, ask: boolean): Promise<void> {
  if (!isNative()) return;
  const end = endsAt(run);
  if (end === null) return;
  try {
    let perm = await getNotifPermission();
    if (perm === 'prompt' && ask) perm = await requestNotifPermission();
    useTrialStore.setState({ notifBlocked: perm !== 'granted' });
    if (perm !== 'granted') return;
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.cancel({ notifications: [{ id: TRIAL_NOTIF_ID.focus }, { id: TRIAL_NOTIF_ID.rest }] });
    // 这期间这一场已经被收掉 / 暂停了：不排
    const now = state().run;
    if (!now || now.id !== run.id || isPaused(now)) return;
    const { title, body } = endNotifText(run);
    await LocalNotifications.schedule({
      notifications: [{
        id: run.phase === 'rest' ? TRIAL_NOTIF_ID.rest : TRIAL_NOTIF_ID.focus,
        title, body,
        schedule: { at: new Date(Math.max(Date.now() + 1000, end + 1500)), allowWhileIdle: true },
        extra: { content: 'trial' },
      }],
    });
  } catch { /* 插件不可用：到点不响，回到这页照常结算 */ }
}

// ── 到点的看守 ───────────────────────────────────────────────────────

let watchTimer: ReturnType<typeof setTimeout> | null = null;
let listening = false;

function armWatcher(): void {
  if (watchTimer) { clearTimeout(watchTimer); watchTimer = null; }
  const run = state().run;
  if (!run) return;
  const end = endsAt(run);
  if (end === null) return;
  // setTimeout 最长约 24.8 天，这里最多十几个小时；后台会被节流 / 冻结，所以回到前台还要再看一眼（下面的监听）
  watchTimer = setTimeout(() => { void settleIfDue(); }, Math.max(0, end - Date.now()) + 50);
}

function ensureListeners(): void {
  if (listening || typeof document === 'undefined') return;
  listening = true;
  document.addEventListener('visibilitychange', () => { if (visible()) void settleIfDue(); });
  window.addEventListener('focus', () => { void settleIfDue(); });
  // 别的标签页动了这一场（开始 / 暂停 / 收工）：跟上，别两边各结一遍
  window.addEventListener('storage', (e) => {
    if (e.key !== RUN_KEY) return;
    useTrialStore.setState({ run: parseStoredRun(e.newValue) });
    armWatcher();
  });
}

// ── 结算 ─────────────────────────────────────────────────────────────

let settleChain: Promise<void> = Promise.resolve();

/** 把这一场从「正在走」里拿掉（不管结果如何，最后都要走到这里） */
function clearRun(runId: string): void {
  if (state().run?.id === runId) useTrialStore.setState({ run: null });
  const stored = parseStoredRun((() => { try { return localStorage.getItem(RUN_KEY); } catch { return null; } })());
  if (!stored || stored.id === runId) persistRun(null);
  armWatcher();
}

async function settleFocus(run: TrialRun, now: number, opts: { auto: boolean; discard?: boolean }): Promise<void> {
  const outcome = opts.discard ? { kind: 'discard' as const, sec: elapsedSec(run, now) } : outcomeOf(run, now);
  const plannedMin = run.mode === 'stopwatch' ? 0 : Math.round(run.plannedSec / 60);
  const blank = {
    runId: run.id, label: run.label, attribute: run.attribute, ...(run.todoId ? { todoId: run.todoId } : {}),
    mode: run.mode, plannedMin, auto: opts.auto,
  };
  if (outcome.kind === 'discard') {
    clearRun(run.id);
    useTrialStore.setState({
      result: { ...blank, kind: 'discard', minutes: Math.floor(outcome.sec / 60), passed: false, base: 0, bonus: 0, capped: false, nextIn: null, gained: {}, at: now, passedThatDay: 0 },
    });
    return;
  }

  const app = useAppStore.getState();
  if (!app.user) return; // 还没读完库：这一场留着，等下一次（开机尾巴 / 回到前台）再结
  const dayKey = trialDayKey(outcome.at);
  const rows = await db.activities.toArray();
  // 幂等：这一场已经落过记录了（上次结算到一半被杀）——只收尾，不再写
  const existing = rows.find((a) => trialOf(a)?.id === run.id);
  const totals = trialDayTotals(rows.filter((a) => trialOf(a)?.id !== run.id), dayKey);
  const reward = trialReward({ minutes: outcome.minutes, passed: outcome.passed, adversity: !!run.adversity, attribute: run.attribute, totals });

  let activityId = existing?.id;
  if (!existing) {
    const payload: ActivityTrial = {
      id: run.id, sec: outcome.sec, plannedMin, passed: outcome.passed, mode: run.mode, base: reward.base,
      ...(reward.bonus > 0 ? { bonus: reward.bonus } : {}),
      ...(run.todoId ? { todoId: run.todoId } : {}),
      ...(run.pauses > 0 ? { pauses: run.pauses } : {}),
    };
    const pts = reward.base + reward.bonus;
    const res = await app.addActivity(
      trialDescription(run.label, outcome.minutes),
      pts > 0 ? { [run.attribute]: pts } : {},
      'local',
      { date: new Date(outcome.at), trial: payload },
    );
    activityId = res.activityId || undefined;
  }
  const saved = useAppStore.getState().activities.find((a) => a.id === activityId) ?? existing;
  const gained: Partial<Record<AttributeId, number>> = {};
  for (const k of TRIAL_ATTRS) {
    const v = saved?.pointsAwarded?.[k] ?? 0;
    if (v > 0) gained[k] = v;
  }
  const savedTrial = existing ? trialOf(existing) : null;
  clearRun(run.id);
  useTrialStore.setState({
    result: {
      ...blank, kind: 'record', minutes: outcome.minutes, passed: outcome.passed,
      base: savedTrial ? savedTrial.base : reward.base, bonus: savedTrial ? (savedTrial.bonus ?? 0) : reward.bonus,
      capped: reward.capped, nextIn: reward.nextIn, gained, activityId, at: outcome.at,
      passedThatDay: totals.passed + (outcome.passed ? 1 : 0),
    },
  });
  if (visible()) {
    if (outcome.passed) triggerSuccessFeedback();
    else triggerLightHaptic();
  }
}

function settle(run: TrialRun, opts: { auto: boolean; discard?: boolean }): Promise<void> {
  const job = settleChain.then(async () => {
    // 排队的时候这一场可能已经被前一个结算收掉了
    const current = state().run;
    if (!current || current.id !== run.id) return;
    useTrialStore.setState({ settling: true });
    try {
      if (current.phase === 'rest') {
        clearRun(current.id);
        if (opts.auto && visible()) triggerLightHaptic();
      } else {
        await settleFocus(current, Date.now(), opts);
      }
      void cancelEndNotif();
    } catch (e) {
      console.warn('[velvet] trial settle failed; will retry', e);
    } finally {
      useTrialStore.setState({ settling: false });
    }
  });
  settleChain = job.catch(() => undefined);
  return job;
}

/** 钟走完了就结算（没走完 / 暂停中 / 页面不在前台：什么都不做） */
export async function settleIfDue(): Promise<void> {
  const run = state().run;
  if (!run || !isDue(run, Date.now()) || !visible()) return;
  await settle(run, { auto: true });
}

// ── 对外的动作 ───────────────────────────────────────────────────────

/** 现在哪几项属性在逆流里（读 store 的当前数据；页面要跟着数据变就自己 useMemo 调它） */
export function currentAdversity(): AttributeId[] {
  const app = useAppStore.getState();
  return adversityAttrs(app.activities, app.getCountercurrentWarnings(), toLocalDateKey());
}

/** 开机时把上次没走完的那一场接回来（到点了就结算）。App 的开机尾巴调一次；重复调没有副作用。 */
export async function hydrateTrial(): Promise<void> {
  ensureListeners();
  if (!state().hydrated) {
    let raw: string | null = null;
    try { raw = localStorage.getItem(RUN_KEY); } catch { /* 读不了就当没有 */ }
    useTrialStore.setState({ run: parseStoredRun(raw), hydrated: true });
  }
  armWatcher();
  const run = state().run;
  if (run && isNative() && !isPaused(run) && !isDue(run, Date.now())) {
    // 通知可能在重装 / 重启后丢了：补排一次（不弹授权框）
    void scheduleEndNotif(run, false);
  }
  await settleIfDue();
}

export interface TrialStartConfig {
  mode: TrialMode;
  minutes: number;
  label: string;
  attribute: AttributeId;
  todoId?: string;
}

/** 开一场。已经有一场在走：不动它，返回 false。 */
export function startTrial(cfg: TrialStartConfig): boolean {
  ensureListeners();
  const cur = state().run;
  if (cur && cur.phase === 'focus') return false;
  const adversity = currentAdversity().includes(cfg.attribute);
  const run = newFocusRun({ id: uuidv4(), ...cfg, adversity, now: Date.now() });
  persistRun(run);
  useTrialStore.setState({ run, result: null, draft: null });
  setTrialPrefs({ mode: cfg.mode, attribute: cfg.attribute, ...(cfg.mode === 'countdown' ? { minutes: clampMinutes(cfg.minutes) } : {}) });
  armWatcher();
  void scheduleEndNotif(run, true);
  return true;
}

export function pauseTrial(): void {
  const run = state().run;
  if (!run) return;
  const next = pauseRun(run, Date.now());
  if (next === run) return;
  persistRun(next);
  useTrialStore.setState({ run: next });
  armWatcher();
  void cancelEndNotif();
}

export function resumeTrial(): void {
  const run = state().run;
  if (!run) return;
  const next = resumeRun(run, Date.now());
  if (next === run) return;
  persistRun(next);
  useTrialStore.setState({ run: next });
  armWatcher();
  void scheduleEndNotif(next, false);
}

/** 手动收工：够 10 分钟留一条记录（没守满不算通过），不够的作废。discard = 不管多久都不留记录。 */
export async function finishTrial(opts: { discard?: boolean } = {}): Promise<void> {
  const run = state().run;
  if (!run) return;
  await settle(run, { auto: false, discard: opts.discard });
}

/** 歇一会儿（不出记录、不出点）。有试炼在走的时候不能歇。 */
export function startRest(minutes: number): boolean {
  ensureListeners();
  const cur = state().run;
  if (cur && cur.phase === 'focus') return false;
  const run = newRestRun(uuidv4(), minutes, state().prefs.attribute, Date.now());
  persistRun(run);
  useTrialStore.setState({ run, result: null });
  armWatcher();
  void scheduleEndNotif(run, false);
  return true;
}

export function setTrialPrefs(patch: Partial<TrialPrefs>): void {
  const prefs = { ...state().prefs, ...patch };
  useTrialStore.setState({ prefs });
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* 记不住就下次再选 */ }
}

export const setTrialDraft = (draft: TrialDraft | null): void => { useTrialStore.setState({ draft }); };
export const clearTrialResult = (): void => { useTrialStore.setState({ result: null }); };

/** 带着预设去试炼页（对着任务开 / 从逆流预警进来）。有一场在走的话预设不生效，只是把人带过去。 */
export function openTrialWith(draft: TrialDraft | null): void {
  if (draft && !state().run) useTrialStore.setState({ draft, result: null });
  useAppStore.getState().setCurrentPage('trial');
}

/** 预设里的时长落到哪一档：正好是某一档就用它，不是就当自定 */
export const isPresetMinutes = (m: number): boolean => TRIAL_PRESETS.includes(m);

/** 测试用：把模块状态清回出厂 */
export function __resetTrialForTest(): void {
  if (watchTimer) { clearTimeout(watchTimer); watchTimer = null; }
  settleChain = Promise.resolve();
  useTrialStore.setState({ run: null, result: null, draft: null, prefs: DEFAULT_PREFS, settling: false, notifBlocked: false, hydrated: false });
}
