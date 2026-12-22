/**
 * 试炼在安卓那一侧（第 38 批 u 定接口，x 写原生）：通知栏 / 锁屏上走着的倒计时、到点那一声、数离开、严格模式。**只有安卓有**。
 *
 * 分工：
 *   · 网页这边把「往后每一段几点到几点」整张表推过去（pushTrialPlan），原生的前台服务照表走——App 被划掉、网页没在跑，
 *     倒计时照走、到点照响、连着的下一场照接。
 *   · 人在通知上按了什么（暂停 / 继续 / 收工……）、离开了几次、严格模式有没有触发，原生记下**发生在哪一刻**；
 *     网页醒过来时一并取走（drainTrialReport），按时刻补进自己的状态里。结算、写记录永远只在网页这边。
 *   · 老安装包 / 苹果 / 网页版没有这个插件：一律当「不支持」，到点提醒退回普通的本地通知（见 trialRun）。
 */
import { Capacitor, registerPlugin } from '@capacitor/core';

export interface TrialPlanSegment {
  /** = 那一段 TrialRun 的 id（一轮里每段的 id 是推出来的，两边对得上） */
  id: string;
  phase: 'focus' | 'rest';
  startsAt: number;
  endsAt: number;
  /** 走着的时候通知上写什么 */
  title: string;
  text: string;
  /** 走完那一刻写什么 */
  doneTitle: string;
  doneText: string;
}

export interface TrialPlan {
  segments: TrialPlanSegment[];
  /** 半路上要响的几声：正计时每小时一次「还开着」、停着快到头了 */
  extras: Array<{ at: number; title: string; text: string }>;
  /** 停着：钟面停在多少毫秒、停的时刻、什么时候到头自动收工 */
  paused?: { id: string; at: number; leftMs: number; expiresAt: number; title: string; text: string };
  /** 正计时：通知上的钟往上走 */
  countUp: boolean;
  /** 离开超过这么多毫秒当场收工；0 = 不是严格 */
  strictMs: number;
}

export type TrialNativeEventType = 'pause' | 'resume' | 'finish' | 'strict' | 'skip' | 'stop' | 'rest';
export interface TrialNativeEvent {
  /** 冲着哪一段来的 */
  id: string;
  type: TrialNativeEventType;
  at: number;
}
/** 离开的次数 / 时长：按段累计（不是增量），重复取也不会多算 */
export interface TrialNativeAway { id: string; leaves: number; ms: number }
export interface TrialNativeReport { events: TrialNativeEvent[]; away: TrialNativeAway[] }

interface TrialNativePlugin {
  available(): Promise<{ ok?: boolean }>;
  plan(o: { plan: TrialPlan }): Promise<{ ok?: boolean }>;
  clear(): Promise<void>;
  drain(): Promise<Partial<TrialNativeReport>>;
  addListener(event: 'trialNative', cb: () => void): Promise<{ remove: () => void }> | { remove: () => void };
}

let fake: TrialNativePlugin | null = null;
const real = registerPlugin<TrialNativePlugin>('VelvetTrial');
const plugin = (): TrialNativePlugin => fake ?? real;
let ok: Promise<boolean> | null = null;
let known = false;

/** 测试：换成假插件并当作安卓 */
export function _installTrialNativeForTest(p: TrialNativePlugin | null): void { fake = p; ok = null; known = false; }

/** 这台机器上有没有原生那一侧（第一次问要等一下，问过就记住） */
export function trialNativeOn(): Promise<boolean> {
  if (!fake && Capacitor.getPlatform() !== 'android') return Promise.resolve(false);
  ok ??= plugin().available().then((r) => r.ok === true).catch(() => false).then((v) => { known = v; return v; });
  return ok;
}
/** 同步版：还没问出来之前当没有。界面上「严格」那个开关用 */
export const trialNativeKnown = (): boolean => known;

export async function pushTrialPlan(plan: TrialPlan): Promise<boolean> {
  if (!(await trialNativeOn())) return false;
  try { return (await plugin().plan({ plan })).ok !== false; } catch { return false; }
}

export async function clearTrialPlan(): Promise<void> {
  if (!(await trialNativeOn())) return;
  try { await plugin().clear(); } catch { /* 撤不掉：那条通知用户自己能划掉 */ }
}

const EMPTY: TrialNativeReport = { events: [], away: [] };
const EVENT_TYPES: readonly string[] = ['pause', 'resume', 'finish', 'strict', 'skip', 'stop', 'rest'];
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** 取走原生记下的事（取完那边就清了）。按发生的时刻排好 */
export async function drainTrialReport(): Promise<TrialNativeReport> {
  if (!(await trialNativeOn())) return EMPTY;
  try {
    const r = await plugin().drain();
    return {
      events: (Array.isArray(r.events) ? r.events : [])
        .filter((e) => !!e && typeof e.id === 'string' && EVENT_TYPES.includes(e.type) && num(e.at))
        .sort((a, b) => a.at - b.at),
      away: (Array.isArray(r.away) ? r.away : [])
        .filter((a) => !!a && typeof a.id === 'string' && num(a.leaves) && num(a.ms))
        .map((a) => ({ id: a.id, leaves: Math.max(0, Math.floor(a.leaves)), ms: Math.max(0, a.ms) })),
    };
  } catch { return EMPTY; }
}

/** 网页活着的时候，通知上一按就来取（不用等回到前台） */
export async function onTrialNative(cb: () => void): Promise<void> {
  if (!(await trialNativeOn())) return;
  try { await plugin().addListener('trialNative', cb); } catch { /* 听不到就等回前台再取 */ }
}
