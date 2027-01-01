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
  desk(): Promise<{ on?: unknown; pin?: unknown }>;
  pin(o: { which: WidgetName }): Promise<{ asked?: unknown }>;
  look(o: { which: WidgetName; w: number; h: number }): Promise<{ src?: unknown }>;
  sky(o: { plan?: string; again?: boolean }): Promise<void>;
  skyState(): Promise<{ on?: unknown; own?: unknown; fail?: unknown }>;
}

/** 七块小组件在这一层的名字 */
export type WidgetName = 'daily' | 'tarot' | 'journey' | 'agenda' | 'calendar' | 'moment' | 'date';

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

/**
 * 桌面上摆着哪几块（名字 → 几块），能不能在 App 里直接放（安卓 8 起、桌面也支持才行；iPhone 一律不行）。
 * null = 问不到：网页版，或者装的还是没有这一样的旧包。
 */
export async function widgetDesk(): Promise<{ on: Partial<Record<WidgetName, number>>; pin: boolean } | null> {
  if (!widgetSupported()) return null;
  try {
    const { on, pin } = await plugin().desk();
    return on && typeof on === 'object' ? { on: on as Partial<Record<WidgetName, number>>, pin: pin === true } : null;
  } catch { return null; }
}

/** 叫系统把这一块放到桌面。true = 系统弹了确认；放没放成要再问 widgetDesk */
export async function pinWidget(which: WidgetName): Promise<boolean> {
  try { return (await plugin().pin({ which })).asked === true; } catch { return false; }
}

/** 照现在的数据和主题画一张（只有安卓画得了）：data URL，画不了是 null */
export async function widgetLook(which: WidgetName, w: number, h: number): Promise<string | null> {
  if (!widgetSupported()) return null;
  try { const { src } = await plugin().look({ which, w, h }); return typeof src === 'string' && src.startsWith('data:image/') ? src : null; } catch { return null; }
}

/** 自己取天气的单子；null = 不取了。again = 出错停手以后「再试一次」。送不过去会抛（旧包没有这一样） */
export async function pushSkyPlan(plan: string | null, again = false): Promise<void> {
  await plugin().sky({ ...(plan ? { plan } : {}), again });
}

export interface WidgetSkyState { own: { text: string; temp: number; at: number } | null; fail: { at: number; status: number; title: string; type: string; stop: boolean } | null }
export async function widgetSkyState(): Promise<WidgetSkyState | null> {
  if (!widgetSupported()) return null;
  try {
    const r = await plugin().skyState(), own = r.own as Partial<WidgetSkyState['own'] & object> | null, fail = r.fail as Partial<WidgetSkyState['fail'] & object> | null;
    return {
      own: own && typeof own.at === 'number' && typeof own.temp === 'number' ? { text: String(own.text ?? ''), temp: own.temp, at: own.at } : null,
      fail: fail && typeof fail.at === 'number' ? { at: fail.at, status: Number(fail.status) || 0, title: String(fail.title ?? ''), type: String(fail.type ?? ''), stop: fail.stop === true } : null,
    };
  } catch { return null; }
}
