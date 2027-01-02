/**
 * 现在按哪套用法来：用户自己排过的（settings.flow）> 主题包的（pack.flow）> 原来的样子。一项一项地比，不是整份盖掉。
 *
 * 底部栏那三格用户早就能排（settings.bottomNavItems），仍归 utils/bottomNav 管，那边自己来问包。
 */
import { useAppStore } from '@/store';
import { packFlow, usePackFlow } from '@/themepack/runtime';
import type { Act, Celebrate, FlowPage, Haptics, MenuItem, PackCard, PackFlow, Routine, SoundFrom, SoundSlot, Swipe } from '@/themepack/contract';
import { readFlow } from './read';

export interface Flow {
  /** null = 这一页原来的排法 */
  home: readonly string[] | null;
  menu: readonly MenuItem[] | null;
  hide: readonly MenuItem[];
  wheel: ReadonlyArray<FlowPage | 'assistant'> | null;
  start: FlowPage;
  pace: number;
  celebrate: Celebrate;
  haptics: Haptics;
  sounds: Partial<Record<SoundSlot, SoundFrom>>;
  center: Act;
  swipe: { left: Swipe; right: Swipe };
  routines: readonly Routine[];
  /** 包带的和自己拼的都在；同一个 id 听自己的 */
  cards: readonly PackCard[];
  /** 哪一项听谁的；没写的就是原来的 */
  from: Partial<Record<keyof PackFlow, 'mine' | 'pack'>>;
}

/** 首页原来的排法，给「自己排」打底用 */
export const PLAIN_HOME = ['year', 'greet', 'today', 'rites', 'growth'] as const;

export const mixFlow = (mine: PackFlow, pack: PackFlow | null): Flow => {
  const from: Flow['from'] = {};
  const take = <K extends keyof PackFlow>(key: K): PackFlow[K] => {
    if (mine[key] !== undefined) { from[key] = 'mine'; return mine[key]; }
    if (pack?.[key] !== undefined) from[key] = 'pack';
    return pack?.[key];
  };
  const swipe = take('swipe'), own = mine.cards ?? [];
  if (own.length) from.cards = 'mine'; else if (pack?.cards?.length) from.cards = 'pack';
  return {
    home: take('home') ?? null, menu: take('menu') ?? null, hide: take('hide') ?? [], wheel: take('wheel') ?? null, start: take('start') ?? 'dashboard',
    pace: take('pace') ?? 1, celebrate: take('celebrate') ?? 'full', haptics: take('haptics') ?? 'normal', sounds: take('sounds') ?? {}, center: take('center') ?? 'assistant',
    swipe: { left: swipe?.left ?? 'none', right: swipe?.right ?? 'none' }, routines: take('routines') ?? [],
    cards: [...own, ...(pack?.cards ?? []).filter((c) => !own.some((x) => x.id === c.id))],
    from,
  };
};

// 设置和包都没换就给同一份，选择器、memo 认得出来
let last: { raw: PackFlow | undefined; pack: PackFlow | null; flow: Flow } | null = null;
const flowOf = (raw: PackFlow | undefined, pack: PackFlow | null): Flow => {
  if (!last || last.raw !== raw || last.pack !== pack) last = { raw, pack, flow: mixFlow(readFlow(raw), pack) };
  return last.flow;
};
export const getFlow = (): Flow => flowOf(useAppStore.getState().settings.flow, packFlow());
export const useFlow = (): Flow => { const raw = useAppStore((s) => s.settings.flow), pack = usePackFlow(); return flowOf(raw, pack); };

/** 改自己排的那几项；给 undefined = 不自己管了，听包的或者回到原来的 */
export const setMyFlow = (patch: Partial<PackFlow>): Promise<void> => {
  const st = useAppStore.getState(), next: PackFlow = { ...st.settings.flow, ...patch };
  (Object.keys(next) as Array<keyof PackFlow>).forEach((k) => { if (next[k] === undefined) delete next[k]; });
  return st.updateSettings({ flow: Object.keys(next).length ? next : undefined });
};
