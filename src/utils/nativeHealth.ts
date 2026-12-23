/**
 * 步数和运动的原生插件：网页这一侧都从这里走（第 38 批 kk）。
 * 原生一端：iPhone VelvetHealthPlugin.swift（「健康」里的步数和体能训练，只读），安卓 VelvetHealthPlugin.java（手机自带的计步）。
 * 网页版、老安装包没有这个插件 → 一律当没有，设置里也不显示那张卡。
 */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { isWorkoutKind, type HealthReading, type Workout } from '@/utils/health';

export interface HealthDevice {
  /** health = iPhone 的「健康」（有运动、有开之前的）；sensor = 安卓自带的计步（只有步数、从打开那一刻数起） */
  source: 'health' | 'sensor';
  /** 这台手机数得了吗：iPad 没有「健康」、有的手机没有计步 */
  able: boolean;
  /** 只有安卓说得准；iPhone 不告诉 App 给没给，恒为 false */
  denied: boolean;
  /** 安卓：原生那头正数着 */
  counting?: boolean;
}

type Look = Partial<HealthDevice> & { on?: boolean };
export interface HealthPlugin {
  state(): Promise<Look>;
  /** 开：要权限、开始数；关：不再数。返回之后的样子 */
  turn(o: { on: boolean }): Promise<Look>;
  read(o: { days: number }): Promise<{ steps?: unknown; workouts?: unknown }>;
  /** 安卓：去系统里把「身体活动」打开 */
  openSettings(): Promise<void>;
}

const real = registerPlugin<HealthPlugin>('VelvetHealth');
let fake: Partial<HealthPlugin> | null = null;
const plugin = (): HealthPlugin => (fake ?? real) as HealthPlugin;

/** 测试：换成假插件并当作在手机上 */
export function _installHealthForTest(p: Partial<HealthPlugin> | null): void { fake = p; }

export const healthSupported = (): boolean => !!fake || (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable('VelvetHealth'));

const normalize = (d: Look | null | undefined): HealthDevice | null =>
  d && (d.source === 'health' || d.source === 'sensor') ? { source: d.source, able: d.able !== false, denied: d.denied === true, ...(d.on ? { counting: true } : {}) } : null;

export async function healthDevice(): Promise<HealthDevice | null> {
  if (!healthSupported()) return null;
  try { return normalize(await plugin().state()); } catch { return null; }
}
export async function turnHealth(on: boolean): Promise<HealthDevice | null> {
  if (!healthSupported()) return null;
  try { return normalize(await plugin().turn({ on })); } catch { return null; }
}
export async function openHealthSettings(): Promise<void> {
  if (!healthSupported()) return;
  try { await plugin().openSettings(); } catch { /* 打不开就算了，卡上写着在哪儿 */ }
}

const pos = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

/** 原生回来的，收成规矩的样子：认不出的丢掉，不认识的运动当「运动」 */
export function cleanReading(r: { steps?: unknown; workouts?: unknown } | null | undefined): HealthReading {
  const steps: Record<string, number> = {};
  for (const s of Array.isArray(r?.steps) ? r.steps as Array<{ day?: unknown; n?: unknown }> : []) {
    if (s && typeof s.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.day)) steps[s.day] = Math.round(pos(s.n));
  }
  const workouts = (Array.isArray(r?.workouts) ? r.workouts as Array<Record<string, unknown>> : []).flatMap((w): Workout[] => {
    const from = pos(w?.from), to = pos(w?.to);
    if (!w || typeof w.id !== 'string' || !w.id || !from || to <= from) return [];
    const meters = Math.round(pos(w.meters));
    return [{ id: w.id, kind: isWorkoutKind(w.kind) ? w.kind : 'other', from, to, minutes: Math.round(pos(w.minutes)) || Math.round((to - from) / 60000), ...(meters ? { meters } : {}) }];
  });
  return { steps, workouts };
}

/** 最近几天的读数（含今天）；读不成是 null */
export async function readHealth(days: number): Promise<HealthReading | null> {
  if (!healthSupported()) return null;
  try { return cleanReading(await plugin().read({ days })); } catch { return null; }
}
