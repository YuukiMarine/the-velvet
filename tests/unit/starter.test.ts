/**
 * 上手四件事和小窍门（V2.8.6 第 48 批 c）：挑哪四件、做成了怎么算、带着走的每一步要亮的那块还在不在。
 * 页面上的元素改了名字、忘了改引导的，最后一节会红。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Activity, Settings, StarterId } from '@/types';

type S = Record<string, unknown> & { settings: Partial<Settings>; activities: Activity[] };
const world = vi.hoisted(() => ({ state: {} as Record<string, unknown>, subs: new Set<(s: unknown, p: unknown) => void>(), got: [] as Array<[string, Record<string, number>, string, unknown]>, won: [] as string[], toasts: [] as Array<{ text: string; action?: { label: string; run: () => unknown } }>, desk: null as unknown }));
const set = (patch: Record<string, unknown>) => { const was = world.state; world.state = { ...was, ...patch }; world.subs.forEach((f) => f(world.state, was)); };
vi.mock('@/store', () => ({
  useAppStore: Object.assign(() => undefined, { getState: () => world.state, subscribe: (f: (s: unknown, p: unknown) => void) => { world.subs.add(f); return () => world.subs.delete(f); } }),
  toLocalDateKey: () => '2027-01-01',
}));
vi.mock('@/components/ledger/ui/toast', () => ({ showLkToast: (t: { text: string }) => { world.toasts.push(t); } }));
vi.mock('@/pages/settings/nav', () => ({ openSettingsAt: () => undefined }));
vi.mock('@/ui/layoutMode', () => ({ isPhoneLayout: () => true }));
vi.mock('@/themepack/runtime', () => ({ getActivePack: () => null }));
vi.mock('@/utils/nativeWidget', () => ({ widgetSupported: () => true, widgetDesk: async () => world.desk }));

import { TIPS } from '@/components/guide/tips';
import { useGuide } from '@/utils/guide';
import { closeStarter, noteStarter, STARTER, starterUp, starterWhy, startStarter, watchStarter } from '@/utils/starter';
import { pickStarter } from '@/utils/starterPick';

const NAMES = { knowledge: '知识', guts: '胆量', dexterity: '灵巧', kindness: '温柔', charm: '魅力' };
const FOUR: StarterId[] = ['todo', 'record', 'wheel', 'widget'];
const act = (description: string, o: Partial<Activity> = {}) => ({ id: description, description, method: 'local', date: new Date(2027, 0, 1), ...o }) as Activity;
const st = () => (world.state as S).settings.starter!;
const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };

let off: (() => void) | null = null;
beforeEach(() => {
  Object.assign(world, { subs: new Set(), got: [], won: [], toasts: [], desk: null });
  (globalThis as Record<string, unknown>).document = { visibilityState: 'visible', addEventListener: () => undefined, removeEventListener: () => undefined };
  world.state = {
    user: { id: 'u', theme: 'blue' }, activities: [], todos: [], todoCompletions: [], dailyDivination: null, modalBlocker: null, currentPage: 'dashboard', actionsSubTab: 'todos',
    settings: { attributeNames: NAMES, starter: { items: FOUR, done: [], guide: true } },
    updateSettings: async (p: Partial<Settings>) => { await Promise.resolve(); set({ settings: { ...(world.state as S).settings, ...p } }); },
    addActivity: async (text: string, points: Record<string, number>, method: string, o: unknown) => { world.got.push([text, points, method, o]); },
    unlockAchievement: async (id: string) => { world.won.push(id); },
    getTodayTodoProgress: () => ({ count: 0, isComplete: false }), setCurrentPage: () => undefined, setActionsSubTab: () => undefined,
  };
  useGuide.setState({ sheet: null, run: null });
});
afterEach(() => { off?.(); off = null; });

describe('挑哪四件', () => {
  it('手机 App 是任务、记录、转盘、小组件；缺的拿塔罗、主题色补，总是四件', () => {
    expect(pickStarter({ wheel: true, widget: true })).toEqual(['todo', 'record', 'wheel', 'widget']);
    expect(pickStarter({ wheel: true, widget: false })).toEqual(['todo', 'record', 'wheel', 'tarot']);
    expect(pickStarter({ wheel: false, widget: true })).toEqual(['todo', 'record', 'widget', 'tarot']);
    expect(pickStarter({ wheel: false, widget: false })).toEqual(['todo', 'record', 'tarot', 'theme']);
  });
});

describe('成就上怎么写', () => {
  it('写的是这台设备挑的那四件，不是写死的', () => {
    expect(starterWhy(undefined)).toBe('上手四件事：加一件任务，再把它做完；写一条记录；按住底部中间的键；把一块小组件放到桌面');
    expect(starterWhy({ items: ['todo', 'record', 'tarot', 'theme'], done: [] })).toBe('上手四件事：加一件任务，再把它做完；写一条记录；抽一张今天的塔罗；换个主题色看看');
  });
});

describe('做成一件', () => {
  it('新客人：加 1 点、记一行、说还差几件；同一件不重复给', async () => {
    await noteStarter('record');
    await noteStarter('record');
    expect(world.got).toEqual([['上手：写一条记录', { knowledge: 1 }, 'local', { category: 'starter' }]]);
    expect(world.toasts.map((t) => t.text)).toEqual(['知识 +1，还差 3 件']);
    expect(st().done).toEqual(['record']);
  });
  it('两件同时成：都算上，后写的不盖掉先写的', async () => {
    await Promise.all([noteStarter('todo'), noteStarter('wheel')]);
    expect(st().done).toEqual(['todo', 'wheel']);
    expect(world.got).toHaveLength(2);
  });
  it('四件都成了：解锁成就，首页那一节收走', async () => {
    for (const id of FOUR) { expect(starterUp(world.state as never)).toBe(true); await noteStarter(id); }
    expect(world.won).toEqual(['starter_four']);
    expect(world.got.reduce((n, g) => n + Object.values(g[1]).reduce((a, b) => a + b, 0), 0)).toBe(4);
    expect(world.toasts).toHaveLength(3);
    expect(starterUp(world.state as never)).toBe(false);
  });
  it('老客人只数着，不给点数、不上首页；不在他那四件里的不数', async () => {
    (world.state as S).settings.starter = undefined;
    await noteStarter('record');
    await noteStarter('theme');
    expect(st()).toEqual({ items: FOUR, done: ['record'] });
    expect([world.got, world.toasts, world.won]).toEqual([[], [], []]);
    expect(starterUp(world.state as never)).toBe(false);
  });
  it('收起来就不再提，随手能放回来', async () => {
    await closeStarter();
    expect(starterUp(world.state as never)).toBe(false);
    await noteStarter('todo');
    expect(world.got).toHaveLength(0);
    await world.toasts[0].action!.run();
    expect(starterUp(world.state as never)).toBe(true);
    expect(st().done).toEqual(['todo']);
  });
});

describe('做没做成是真的去看', () => {
  it('自己写的算一条记录；做任务带出来的、App 自己记的不算', async () => {
    off = watchStarter();
    set({ activities: [act('完成任务: 喝水', { method: 'todo' }), act('成就解锁：第一步'), act('升到 2 级', { category: 'level_up' })] });
    await settle();
    expect(st().done).toEqual([]);
    set({ activities: [act('读了二十页书')] });
    await settle();
    expect(st().done).toEqual(['record']);
  });
  it('任务打上勾才算；要做几次的得做满', async () => {
    off = watchStarter();
    set({ todos: [{ id: 't', title: '喝水', targetCount: 3 }] });
    set({ todoCompletions: [{ id: 'c', todoId: 't', count: 2 }] });
    await settle();
    expect(st().done).toEqual([]);
    set({ todoCompletions: [{ id: 'c', todoId: 't', count: 3 }] });
    await settle();
    expect(st().done).toEqual(['todo']);
  });
  it('小组件看桌面上真有没有；主题色要真的换过', async () => {
    (world.state as S).settings.starter = { items: ['widget', 'theme', 'tarot', 'record'], done: [], guide: true };
    world.desk = { on: { moment: 0 }, pin: true };
    off = watchStarter();
    await settle();
    expect(st().done).toEqual([]);
    off();
    world.desk = { on: { moment: 1 }, pin: true };
    off = watchStarter();
    await settle();
    expect(st().done).toEqual(['widget']);
    set({ user: { id: 'u', theme: 'red' } });
    await settle();
    expect(st().done).toEqual(['widget', 'theme']);
  });
});

describe('要亮的那块都还在', () => {
  const dir = join(__dirname, '../../src');
  const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : /\.(tsx?|css)$/.test(n) && !/[\\/]guide[\\/]|utils[\\/]starter\.ts$/.test(p) ? [readFileSync(p, 'utf8')] : []; });
  const src = walk(dir).join('\n');
  const there = (at: string): boolean => {
    const row = /^\[data-setting-row="(\w+)"\]$/.exec(at)?.[1];
    if (row) return new RegExp(`(?:rowId|id|row)[:=]\\s*\\{?["']${row}["']`).test(src);
    if (at.startsWith('.')) return new RegExp(`\\${at}[\\s{.:,]`).test(src);
    if (at.startsWith('[')) return [...at.matchAll(/\[([\w-]+)(?:="([^"]+)")?\]/g)].filter((m) => !at.includes(`:not(${m[0]}`)).every((m) => src.includes(m[2] ? `${m[1]}="${m[2]}"` : `${m[1]}=`) || (!!m[2] && src.includes(`'${m[2]}'`)));
    return new RegExp(`coach=(?:"${at}"|\\{[^}]*'${at}')`).test(src);
  };
  const stepsOf = (go: () => void) => { useGuide.setState({ sheet: null, run: null }); go(); return useGuide.getState(); };
  it('上手的每一件', () => {
    for (const id of Object.keys(STARTER) as StarterId[]) {
      const { sheet, run } = stepsOf(() => startStarter(id));
      if (id === 'widget') { expect(sheet).toBe('widgets'); continue; }
      expect(run!.steps.length, id).toBeGreaterThan(0);
      for (const s of run!.steps) { expect(s.until, `${id} 要等他真的做到`).toBeTruthy(); for (const a of [s.at].flat()) expect(there(a), `${id} → ${a}`).toBe(true); }
    }
  });
  it('小窍门的每一条', () => {
    expect(new Set(TIPS.map((t) => t.id)).size).toBe(TIPS.length);
    for (const t of TIPS) {
      const { sheet, run } = stepsOf(t.run);
      if (t.id === 'widget') { expect(sheet).toBe('widgets'); continue; }
      for (const s of run!.steps) for (const a of [s.at].flat()) expect(there(a), `${t.id} → ${a}`).toBe(true);
    }
    expect(['不存在的', '[data-setting-row="nope"]', '[aria-label="没有这个"]', '.zz-nope'].map(there), '这条检查自己得会说不').toEqual([false, false, false, false]);
  });
  it('设置的两种排法里都有这三条，小窍门在最底下', () => {
    for (const f of ['pages/Settings.tsx', 'pages/settings/SettingsHub.tsx']) {
      const rows = [...readFileSync(join(dir, f), 'utf8').matchAll(/<GuideRowBar sheet="(\w+)"|label="(账号与数据)"/g)].map((m) => m[1] ?? m[2]);
      expect(rows, f).toEqual(['widgets', '账号与数据', 'intro', 'tips']);
    }
  });
});
