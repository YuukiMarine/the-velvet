/** 菜单、转盘、底部栏按用法排好：收起来的不出现，没写到的接在后面 */
import type { FlowPage, MenuItem } from '@/themepack/contract';
import type { Flow } from './index';

/** 菜单入口：按 flow.menu 的先后，收起来的拿掉；没写到的照原来的先后接在后面 */
export const arrangeMenu = <T extends { key: string }>(list: readonly T[], flow: Pick<Flow, 'menu' | 'hide'>): T[] => {
  const shown = list.filter((e) => !flow.hide.includes(e.key as MenuItem)), order = flow.menu;
  if (!order) return shown;
  const at = (e: T) => { const i = order.indexOf(e.key as MenuItem); return i < 0 ? order.length : i; };
  return shown.map((e, i) => ({ e, i })).sort((a, b) => at(a.e) - at(b.e) || a.i - b.i).map((x) => x.e);
};

export type WheelId = FlowPage | 'assistant';
/** 转盘原来的七格 */
export const PLAIN_WHEEL: readonly WheelId[] = ['astrology', 'activities', 'todos', 'cooperation', 'ledger', 'achievements', 'settings'];
const SPARE: readonly WheelId[] = ['statistics', 'trial', 'battle', 'actions', 'menu', 'dashboard'];

/**
 * 转盘上摆哪七格。一直是七格（四套转盘的排布都按七格画）：收起来的、关掉的功能让位给后面的。
 * 菜单不在底部栏上时，转盘上得有它；中间的键不是助手时，转盘上得有助手——不能没有明面上的路。
 */
export const wheelIds = (o: { wheel: readonly WheelId[] | null; hide: readonly MenuItem[]; open: (page: FlowPage) => boolean; menuOnBar: boolean; assistantAway: boolean }): WheelId[] => {
  const fits = (id: WheelId) => id === 'assistant' || (!o.hide.includes(id as MenuItem) && o.open(id));
  const list: WheelId[] = [];
  const add = (id: WheelId) => { if (list.length < 7 && !list.includes(id) && fits(id)) list.push(id); };
  (o.wheel ?? PLAIN_WHEEL).forEach(add);
  PLAIN_WHEEL.forEach(add);
  SPARE.forEach(add);
  /** 把 id 放进来：能顶掉设置就顶设置（菜单里有它），不然顶最后一格 */
  const must = (id: WheelId, spare: readonly WheelId[]) => {
    if (list.includes(id)) return;
    const i = list.findIndex((x) => spare.includes(x));
    list[i < 0 ? list.length - 1 : i] = id;
  };
  if (!o.menuOnBar) must('menu', ['settings']);
  if (o.assistantAway) must('assistant', ['statistics', 'achievements', 'astrology']);
  return list;
};
