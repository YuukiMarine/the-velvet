/** 逆流落到库里的那几步：扣、退、删掉那条记录——跑的是真 store，只把本机库换成会排队的假库 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Activity, Attribute, AttributeId } from '@/types';
import { FakeDb, fakeDbProxy, settle } from './helpers/fakeDb';

const world = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('@/db', () => ({
  get db() { return world.db; },
  ALL_LOCAL_TABLES: [],
}));

const ls = new Map<string, string>();
(globalThis as unknown as { localStorage: unknown }).localStorage = {
  getItem: (k: string) => ls.get(k) ?? null,
  setItem: (k: string, v: string) => { ls.set(k, v); },
  removeItem: (k: string) => { ls.delete(k); },
};
const noop = () => {};
(globalThis as unknown as { document: unknown }).document = {
  documentElement: {
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    style: { setProperty: noop, removeProperty: noop }, dataset: {}, setAttribute: noop, removeAttribute: noop, toggleAttribute: noop, getAttribute: () => null,
  },
  querySelector: () => null, addEventListener: noop, removeEventListener: noop,
};

const { useAppStore } = await import('@/store');
const { INITIAL_ATTRIBUTES } = await import('@/constants');

const zero = { knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0 };
const daysAgo = (n: number, h = 12) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(h, 0, 0, 0); return d; };
const rec = (id: string, date: Date, pts: Partial<Record<AttributeId, number>>, over: Partial<Activity> = {}): Activity => ({
  id, userId: 'u1', date, description: id, method: 'local', pointsAwarded: { ...zero, ...pts }, ...over,
});

let fake: FakeDb;
async function setup(activities: Activity[], points = 10) {
  fake = new FakeDb();
  world.db = fakeDbProxy(fake);
  const user = { id: 'u1', name: '测试', theme: 'blue', createdAt: daysAgo(100) };
  // 其余四项昨天都长过，只盯着「胆量」一项看
  const others = rec('others', daysAgo(1), { knowledge: 1, dexterity: 1, kindness: 1, charm: 1 });
  fake.seed('users', [user]);
  fake.seed('attributes', INITIAL_ATTRIBUTES.map(a => ({ ...a, points, level: 1 })) as unknown as Array<Record<string, unknown>>);
  fake.seed('activities', [others, ...activities] as unknown as Array<Record<string, unknown>>);
  fake.seed('settings', [{ ...useAppStore.getState().settings, id: 'default', countercurrentEnabled: true, countercurrentEnabledAt: '2020-01-01', levelThresholds: [0, 10, 30, 60, 100] }]);
  useAppStore.setState({ user: user as never, activities: [], attributes: [], dailyDivination: null, fateGlimpses: [], confidants: [], skills: [], persona: null });
  await useAppStore.getState().loadData();
}
const S = () => useAppStore.getState();
const guts = () => fake.peek<Attribute>('attributes', 'guts')!;
const tideRows = () => S().activities.filter(a => a.category === 'countercurrent');
const decay = () => S().applyCountercurrentDecay();

beforeEach(() => { ls.clear(); });

describe('逆流：扣与退', () => {
  it('前三天没长、今天也没长：扣 1 点，等级跟着掉；同一天再来不重复扣', async () => {
    await setup([]);
    expect(await decay()).toEqual(['guts']);
    expect(guts()).toMatchObject({ points: 9, level: 1 });
    expect(tideRows()).toHaveLength(1);
    expect(await decay()).toEqual([]);
    expect(guts().points).toBe(9);
  });

  it('今天先记了一笔再回首页：不扣', async () => {
    await setup([]);
    await S().addActivity('跑步', { guts: 2 }, 'local');
    expect(await decay()).toEqual([]);
    expect(guts().points).toBe(12);
    expect(tideRows()).toHaveLength(0);
  });

  it('昨天做完的是大事的一小步（带类别的记录）：也算长过，不扣', async () => {
    await setup([rec('step', daysAgo(1), { guts: 2 }, { category: 'bigdeal_step' })]);
    expect(await decay()).toEqual([]);
  });

  it('早上先扣了，后来今天又加了点：扣的那 1 点退回来，那条逆流记录也没了', async () => {
    await setup([]);
    await decay();
    await S().addActivity('跑步', { guts: 2 }, 'local');
    await settle(50);
    expect(guts().points).toBe(12); // 10 − 1 + 2 + 退 1
    expect(guts().level).toBe(2);
    expect(S().attributes.find(a => a.id === 'guts')!.points).toBe(12); // 内存里也是退过的
    expect(tideRows()).toHaveLength(0);
    // 又把刚才那一笔删了：等于今天还是没长，照样扣一次，不多不少
    await S().deleteActivity(S().activities.find(a => a.description === '跑步')!.id);
    expect(guts().points).toBe(10);
    expect(await decay()).toEqual(['guts']);
    expect(guts().points).toBe(9);
  });

  it('补录昨天的：一样退', async () => {
    await setup([]);
    await decay();
    await S().addActivity('昨天跑步了', { guts: 1 }, 'local', { date: daysAgo(1) });
    await settle(50);
    expect(guts().points).toBe(11);
    expect(tideRows()).toHaveLength(0);
  });

  it('别的设备昨天那条晚一步才同步过来：重读数据时退；几处同时重读也只退一次', async () => {
    await setup([]);
    await decay();
    fake.seed('activities', [rec('other-device', daysAgo(1, 21), { guts: 1 })] as unknown as Array<Record<string, unknown>>);
    fake.seed('attributes', [{ ...guts(), points: 10 }] as unknown as Array<Record<string, unknown>>); // 对面 +1
    await Promise.all([S().loadData(), S().loadData(), S().loadData()]);
    await settle(50);
    expect(guts().points).toBe(11);
    expect(tideRows()).toHaveLength(0);
  });

  it('在记录页把逆流那条删掉：选「回档」点数还回来；怎么删都不会回首页再扣一遍', async () => {
    await setup([]);
    await decay();
    await S().deleteActivity(tideRows()[0].id);
    expect(guts()).toMatchObject({ points: 10, level: 2 });
    expect(await decay()).toEqual([]);
    expect(guts().points).toBe(10);

    ls.clear();
    await setup([]);
    await decay();
    await S().deleteActivityRecordOnly(tideRows()[0].id);
    expect(await decay()).toEqual([]);
    expect(guts().points).toBe(9);
  });

  it('一边在记、一边在扣，撞在一起：最后都是加了点、没有逆流', async () => {
    for (const first of ['add', 'decay'] as const) {
      ls.clear();
      await setup([]);
      const add = () => S().addActivity('跑步', { guts: 2 }, 'local');
      await Promise.all(first === 'add' ? [add(), decay()] : [decay(), add()]);
      await S().loadData();
      await settle(50);
      expect(guts().points, first).toBe(12);
      expect(tideRows(), first).toHaveLength(0);
    }
  });
});
