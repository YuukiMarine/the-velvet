/**
 * 小组件的原生插件：网页这一侧都从这里走（第 38 批 jj 起；以前只有推快照一样，直接写在 widgetSnapshot 里）。
 * 原生一端：安卓 VelvetWidgetPlugin.java，iPhone VelvetWidgetPlugin.swift。
 * 老安装包没有 push 以外的几样 → 调用失败 → 一律当没有。
 */
import { Capacitor, registerPlugin } from '@capacitor/core';

/** 在桌面「清单」上勾的一下（撤回了的不在里面） */
export interface WidgetTick {
  id: string;
  /** 哪条任务 */
  todo: string;
  /** 什么时候勾的（ms） */
  at: number;
}

export interface WidgetPlugin {
  push(o: { json: string }): Promise<void>;
  ticks(): Promise<{ ticks?: unknown }>;
  settleTicks(o: { ids: string[] }): Promise<void>;
  placed(): Promise<{ agenda?: unknown }>;
}

/** 插件句柄只能注册一次（重复 registerPlugin 会报警告） */
const real = registerPlugin<WidgetPlugin>('VelvetWidget');
let fake: Partial<WidgetPlugin> | null = null;
const plugin = (): WidgetPlugin => (fake ?? real) as WidgetPlugin;

/** 测试：换成假插件并当作在手机上 */
export function _installWidgetForTest(p: Partial<WidgetPlugin> | null): void { fake = p; }

export const widgetSupported = (): boolean => !!fake || Capacitor.isNativePlatform();

/** 推一份快照，小组件当场重画。推不成会抛 */
export async function pushSnapshot(json: string): Promise<void> {
  await plugin().push({ json });
}

/** 还没算进来的那几下，按勾的先后 */
export async function widgetTicks(): Promise<WidgetTick[]> {
  if (!widgetSupported()) return [];
  try {
    const { ticks } = await plugin().ticks();
    return (Array.isArray(ticks) ? ticks as WidgetTick[] : [])
      .filter(t => !!t && typeof t.id === 'string' && !!t.id && typeof t.todo === 'string' && !!t.todo && Number.isFinite(t.at) && t.at > 0)
      .sort((a, b) => a.at - b.at);
  } catch { return []; }
}

/** 算好了才叫它销：中途被杀，那几下还在。销不成会抛 */
export async function settleWidgetTicks(ids: string[]): Promise<void> {
  if (ids.length && widgetSupported()) await plugin().settleTicks({ ids });
}

/** iPhone 桌面上摆着能勾的「清单」没有。安卓不用问：到点的提醒它自己会改口（VelvetReminders.java） */
export async function agendaPlaced(): Promise<boolean> {
  if (!widgetSupported()) return false;
  try { return (await plugin().placed()).agenda === true; } catch { return false; }
}
