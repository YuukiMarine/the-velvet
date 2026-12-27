/**
 * 开机上色：朴素界面和夜间都写在设置里，读库之前内存里是默认值（新界面、白天）。
 * 出过的事：开关存进去了，重开以后却变回新界面——开机按默认值画了一次，读完库只补了夜间。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDb, fakeDbProxy, settle } from './helpers/fakeDb';

const world = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('@/db', () => ({ get db() { return world.db; }, ALL_LOCAL_TABLES: [] }));

const ls = new Map<string, string>(), attrs = new Map<string, string>(), names = new Set<string>(), seen: string[] = [], noop = () => {};
const note = () => { const v = [attrs.get('data-theme') ?? '-', attrs.get('data-ui-channel') ?? '素', attrs.has('data-classic') ? '旧蓝' : '-', names.has('dark') ? '夜' : '日'].join(' '); if (seen[seen.length - 1] !== v) seen.push(v); };
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => { ls.set(k, v); }, removeItem: (k: string) => { ls.delete(k); } },
  document: {
    documentElement: {
      classList: { contains: (c: string) => names.has(c), add: (c: string) => { names.add(c); note(); }, remove: (c: string) => { names.delete(c); note(); }, toggle: (c: string, on: boolean) => { if (on) names.add(c); else names.delete(c); note(); } },
      style: { setProperty: noop, removeProperty: noop }, dataset: {},
      getAttribute: (k: string) => attrs.get(k) ?? null, hasAttribute: (k: string) => attrs.has(k), setAttribute: (k: string, v: string) => { attrs.set(k, v); note(); }, removeAttribute: (k: string) => { attrs.delete(k); note(); },
      toggleAttribute: (k: string, on: boolean) => { if (on) attrs.set(k, ''); else attrs.delete(k); note(); },
    },
    querySelector: () => null, addEventListener: noop, removeEventListener: noop,
  },
});

const { useAppStore } = await import('@/store');
const { INITIAL_ATTRIBUTES } = await import('@/constants');

let fake: FakeDb;
/** 关掉重开：第一帧（index.html）已经按上次的样子挂好，再开机读库 */
const boot = async (theme: string, settings: Record<string, unknown>, first: { c?: string; k?: boolean; d?: boolean }) => {
  fake = new FakeDb(); world.db = fakeDbProxy(fake);
  fake.seed('users', [{ id: 'u1', name: '测试', theme, createdAt: new Date() }]);
  fake.seed('attributes', INITIAL_ATTRIBUTES.map((a) => ({ ...a, points: 10, level: 1 })) as unknown as Array<Record<string, unknown>>);
  fake.seed('settings', [{ ...useAppStore.getState().settings, id: 'default', ...settings }]);
  attrs.clear(); names.clear(); attrs.set('data-theme', theme); if (first.c) attrs.set('data-ui-channel', first.c); if (first.k) attrs.set('data-classic', ''); if (first.d) names.add('dark');
  seen.length = 0; note();
  await useAppStore.getState().initializeApp(); await settle();
  return [...seen];
};

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(noop); vi.spyOn(console, 'warn').mockImplementation(noop); });

describe('开机上色', () => {
  it('朴素的蓝重开还是朴素的蓝，中间不跳', async () => {
    expect(await boot('blue', { plainUi: true, darkMode: false }, { k: true })).toEqual(['blue 素 旧蓝 日']);
    expect(useAppStore.getState().settings.plainUi).toBe(true);
  });

  it('夜间重开不先闪一下白天', async () => {
    expect(await boot('blue', { plainUi: true, darkMode: true }, { k: true, d: true })).toEqual(['blue 素 旧蓝 夜']);
    expect(await boot('yellow', { plainUi: false, darkMode: true }, { c: 'p4', d: true })).toEqual(['yellow p4 - 夜']);
  });

  it('第一帧记的和库里不一样时，以库里为准', async () => {
    expect((await boot('pink', { plainUi: true, darkMode: false }, { c: 'p3', d: true })).slice(-1)[0]).toBe('pink 素 - 日');
  });
});
