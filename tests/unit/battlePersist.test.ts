/**
 * 战场的写入与成就：一场胜利收尾会同时发出好几笔写（面具羁绊 / 登塔统计 / 壮举 / 节点结算 / 掉落），
 * 每一笔都是「读当前战况 → 改一处 → 整份写回」。这里跑的是真 store，只把本机库换成会排队、有延迟的假库。
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
// loadData 会把深浅色写到根节点上：给一个什么都不做的 document
const noop = () => {};
(globalThis as unknown as { document: unknown }).document = {
  documentElement: {
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    style: { setProperty: noop, removeProperty: noop }, dataset: {}, setAttribute: noop, removeAttribute: noop, toggleAttribute: noop, getAttribute: () => null,
  },
  querySelector: () => null, addEventListener: noop, removeEventListener: noop,
};

const { useAppStore, toLocalDateKey } = await import('@/store');
const { ACHIEVEMENTS } = await import('@/constants');

const today = toLocalDateKey();
const battle = (extra: Record<string, unknown> = {}) => ({
  id: 'current', playerHp: 40, playerMaxHp: 40, sp: 100, totalSpEarned: 100, status: 'in_battle', shadowsDefeated: 0,
  lastChallengeDate: today,
  towerSession: { dateKey: today, startFloor: 0, floorsClimbed: 0, nodesCleared: 0, mobsDefeated: 0, damageDealt: 0, maxSingleHit: 0, weaknessHits: 0, spEarned: 0, buffs: [], daysAway: 0 },
  arsenal: { relics: [], myths: [], oaths: [], chains: [] },
  ...extra,
});
const elite = { name: '僵化的执典者', tier: 'elite', attribute: 'knowledge', weakAttribute: 'guts', maxHp: 100, affixes: ['keen'] };
const NODES = [
  { id: 'n1', floor: 4, lane: 1, type: 'elite', edges: ['n2'], cleared: false, mob: elite },
  { id: 'n2', floor: 5, lane: 1, type: 'boss', edges: [], cleared: false },
];
const stratumOf = (extra: Record<string, unknown> = {}) => ({
  id: 'st1', level: 1, name: '测试区层', description: '', createdWeekKey: '2026-01-01', baseFloor: 0, floors: 5,
  nodes: NODES, currentNodeId: 'n1', deepenCount: 0, status: 'climbing', createdAt: new Date('2026-01-01T00:00:00'), ...extra,
});
const bossOf = (extra: Record<string, unknown> = {}) => ({
  id: 'sh1', name: '测试心魔', description: '', level: 1, weakAttribute: 'guts', attribute: 'knowledge',
  currentHp: 30, maxHp: 200, responseLines: ['……'], createdAt: new Date('2026-01-01T00:00:00'), ...extra,
});

let fake: FakeDb;
function setup({ bs = battle(), stratum = stratumOf(), shadow = null }: {
  bs?: Record<string, unknown>; stratum?: Record<string, unknown>; shadow?: Record<string, unknown> | null;
} = {}) {
  fake = new FakeDb();
  world.db = fakeDbProxy(fake);
  fake.seed('battleStates', [bs]);
  fake.seed('strata', [stratum]);
  if (shadow) fake.seed('shadows', [shadow]);
  fake.seed('settings', [{ ...useAppStore.getState().settings, id: 'default' }]);
  fake.seed('achievements', ACHIEVEMENTS as unknown as Array<Record<string, unknown>>);
  useAppStore.setState({
    battleState: bs as never, stratum: stratum as never, shadow: shadow as never, persona: null, activities: [],
    achievements: structuredClone(ACHIEVEMENTS) as never, achievementNotification: null, user: null,
  });
}
const mem = () => useAppStore.getState().battleState!;
const plain = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const unlocked = (id: string) => fake.peek<{ unlocked: boolean }>('achievements', id)?.unlocked;

beforeEach(() => { ls.clear(); });

describe('成就弹窗', () => {
  it('同时解锁几个成就：弹窗一张张来，不互相顶掉', async () => {
    setup();
    const st = useAppStore.getState();
    const seen: string[] = [];
    const off = useAppStore.subscribe((s, prev) => {
      const n = s.achievementNotification;
      if (n && n !== prev.achievementNotification) {
        seen.push(n.id);
        setTimeout(() => useAppStore.getState().setAchievementNotification(null), 10); // 用户点掉
      }
    });
    for (const id of ['a', 'b', 'c']) st.setAchievementNotification({ id, title: id });
    st.setAchievementNotification({ id: 'b', title: 'b' }); // 重复的不排两次
    await settle(1000);
    off();
    expect(seen).toEqual(['a', 'b', 'c']);
    expect(useAppStore.getState().achievementNotification).toBeNull();
  });
});

describe('一场胜利的收尾：几笔写同时发出，一样都不能丢', () => {
  it('强敌被毒杀且无伤：两个成就都解锁，面具羁绊 / 登塔统计 / 节点 / SP / 掉落也都在', async () => {
    setup();
    const st = useAppStore.getState();
    // 顺序照 BattleModal → BattleArena：叙事播完同一拍里全发出去
    void st.recordMaskBattles(['dexterity', 'guts']);
    void st.towerRecordBattleStats({ damage: 120, maxHit: 40, weaknessHits: 2 });
    void st.recordBattleFeat('poison_elite');
    void st.recordBattleFeat('flawless');
    const sp = await st.completeTowerNode('n1', { wasMob: true });
    await useAppStore.getState().rollTowerLoot('golden', 0.5); // golden 必掉，好断言
    await settle();

    expect(mem().battleFeats).toEqual(expect.arrayContaining(['poison_elite', 'flawless']));
    expect(unlocked('battle_poison_elite')).toBe(true);
    expect(unlocked('battle_flawless')).toBe(true);
    expect(mem().maskBattles).toEqual({ dexterity: 1, guts: 1 });
    expect(mem().towerSession).toMatchObject({ damageDealt: 120, maxSingleHit: 40, weaknessHits: 2, nodesCleared: 1, mobsDefeated: 1 });
    expect(mem().sp).toBeGreaterThanOrEqual(100 + sp);
    const bag = mem().arsenal!;
    expect(bag.relics.length + bag.myths.length).toBeGreaterThan(0);
    // 库里和内存里是同一份
    expect(plain(fake.peek('battleStates', 'current'))).toEqual(plain(mem()));
    expect(useAppStore.getState().stratum!.nodes.find(n => n.id === 'n1')!.cleared).toBe(true);
  });
});

describe('读库的时候有人在写：不拿旧的盖新的', () => {
  it('loadBattleData 读到一半写了战况：以写的为准', async () => {
    setup();
    const reading = useAppStore.getState().loadBattleData();
    void useAppStore.getState().patchBattleState(bs => ({ sp: bs.sp + 7 }));
    await reading;
    expect(mem().sp).toBe(107);
    expect(fake.peek<{ sp: number }>('battleStates', 'current')!.sp).toBe(107);
  });

  it('心魔「清表再写入」的中间被读到：本体不会从内存里消失', async () => {
    setup({ shadow: bossOf() });
    const saving = useAppStore.getState().saveShadow(bossOf({ currentHp: 12 }) as never);
    await useAppStore.getState().loadBattleData();
    await saving;
    expect(useAppStore.getState().shadow?.currentHp).toBe(12);
  });

  it('换面具存到一半读库：内存里还是新的', async () => {
    setup();
    const persona = { id: 'p1', name: '试作人格', skills: {}, attributePersonas: {}, equippedMaskAttribute: 'guts' };
    const saving = useAppStore.getState().savePersona(persona as never);
    await useAppStore.getState().loadBattleData();
    await saving;
    expect(useAppStore.getState().persona?.name).toBe('试作人格');
  });

  it('离开重游时正好读库：主塔还是主塔，再进一次重游也不会把它弄丢', async () => {
    setup({ shadow: bossOf() });
    const now = () => ({
      层: useAppStore.getState().stratum?.name, 心魔: useAppStore.getState().shadow?.name, 寄存: mem().parkedStratum?.name,
    });
    for (const lag of [0, 1, 2, 4]) {
      await useAppStore.getState().startRevisit(1);
      expect(now().寄存).toBe('测试区层');
      expect(now().层).not.toBe('测试区层');
      const leaving = useAppStore.getState().endRevisit();
      if (lag) await settle(lag);
      await useAppStore.getState().loadBattleData();
      await leaving;
      expect(now()).toEqual({ 层: '测试区层', 心魔: '测试心魔', 寄存: undefined });
    }
    await useAppStore.getState().loadBattleData();
    expect(now()).toEqual({ 层: '测试区层', 心魔: '测试心魔', 寄存: undefined });
  });

  it('一回合的结果：心魔的血和战况一起落', async () => {
    setup({ shadow: bossOf() });
    await useAppStore.getState().saveBattleTurn(bossOf({ currentHp: 0 }) as never, { ...mem(), status: 'victory' });
    expect(fake.peek<{ currentHp: number }>('shadows', 'sh1')!.currentHp).toBe(0);
    expect(fake.peek<{ status: string }>('battleStates', 'current')!.status).toBe('victory');
  });
});

describe('心魔血是 0 却没判胜利的坏档', () => {
  it('补成胜利，之后的「异变加深」不会把它回满', async () => {
    setup({ shadow: bossOf({ currentHp: 0 }) });
    expect(await useAppStore.getState().healDeadShadow()).toBe(true);
    expect(mem().status).toBe('victory');
    expect(await useAppStore.getState().deepenStratumIfNewWeek()).toBe(false);
    expect(useAppStore.getState().shadow!.currentHp).toBe(0);
  });

  it.each([
    ['还有血', { currentHp: 5 }],
    ['一条血打空、第二条还没打', { currentHp: 0, maxHp2: 150 }],
    ['第二条打空、第三条还在', { currentHp: 0, maxHp2: 150, currentHp2: 0, maxHp3: 90, currentHp3: 90 }],
  ])('%s：不动', async (_n, extra) => {
    setup({ shadow: bossOf(extra) });
    expect(await useAppStore.getState().healDeadShadow()).toBe(false);
    expect(mem().status).toBe('in_battle');
  });

  it('奖已经领过（区层通关了）：不再补，免得重复发奖', async () => {
    setup({ bs: battle({ status: 'idle' }), shadow: bossOf({ currentHp: 0 }), stratum: stratumOf({ status: 'cleared' }) });
    expect(await useAppStore.getState().healDeadShadow()).toBe(false);
  });
});
