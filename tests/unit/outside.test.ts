import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ResidentPlugin } from '@/utils/nativeResident';
import type { WidgetPlugin, WidgetTick } from '@/utils/nativeWidget';

/** 没打开 App 时做的（通知栏里写的、桌面上勾的），算进来：不丢、不算两遍、按做的那一刻算 */
interface Row { id: string; date: Date; description: string; pointsAwarded: Record<string, number>; method: string }
interface Fake { id: string; title: string; target: number; pts: Record<string, number>; once?: boolean }
const world = vi.hoisted(() => ({
  rows: [] as unknown[],
  user: { id: 'u' } as { id: string } | null,
  toasts: [] as Array<{ text: string; action?: { run: () => void } }>,
  guarding: false,
  page: '', tab: '',
  navOpen: false,
  /** 记录写进去了，还没来得及叫原生删就被杀 */
  dieAfterWrite: false,
  todos: [] as unknown[],
  /** 完成记录：任务、哪天、几次、最近是哪一下 */
  done: [] as Array<{ todoId: string; date: string; count: number; tick?: string }>,
  /** 库里有、内存里还没读进来的任务 */
  onlyInDb: [] as string[],
  /** 这条任务一算就出错 */
  broken: '',
  stuck: [] as Array<{ title: string; activityId: string }>,
  log: [] as string[],
}));
vi.mock('@/db', () => ({
  db: {
    activities: { get: async (id: string) => (world.rows as Row[]).find(r => r.id === id) },
    todos: { get: async (id: string) => (world.onlyInDb.includes(id) ? { id } : (world.todos as Fake[]).find(t => t.id === id)) },
  },
}));
vi.mock('@/services/sync', () => ({ catchUpFirst: async () => { world.log.push('先看一眼云端'); } }));
vi.mock('@/utils/widgetSnapshot', () => ({ pushWidgetSnapshotNow: async (o?: { always?: boolean }) => { world.log.push(o?.always ? '推新快照' : '推'); } }));
vi.mock('@/utils/longTermTodos', () => ({ settleStuckLongTerm: async () => world.stuck.splice(0) }));
vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => ({
      user: world.user, activities: world.rows, todos: world.todos, todoCompletions: world.done,
      settings: {
        attributeNames: { knowledge: '学识', guts: '勇气', dexterity: '灵巧', kindness: '温柔', charm: '魅力' },
        keywordRules: [{ keywords: ['看书'], attribute: 'knowledge', points: 2 }, { keywords: ['跑步'], attribute: 'guts', points: 1 }],
      },
      addActivity: async (description: string, points: Record<string, number>, method: string, o: { id: string; date: Date; onTheSpot?: boolean }) => {
        if (!o.onTheSpot) throw new Error('要按写下的那天算');
        world.rows = [...world.rows, { id: o.id, date: o.date, description, pointsAwarded: points, method }];
        if (world.dieAfterWrite) throw new Error('killed');
        return { activityId: o.id };
      },
      // 和 store.completeTodo 同一套规矩：同一下只数一次，满了记一条，次次都按勾的那一刻
      completeTodo: async (id: string, o: { at: Date; tick: string }) => {
        const t = (world.todos as Fake[]).find(x => x.id === id);
        if (!t) return null;
        if (world.broken === id) throw new Error('坏了');
        const date = new Intl.DateTimeFormat('sv-SE').format(o.at);
        let row = world.done.find(c => c.todoId === id && c.date === date);
        if (row?.tick !== o.tick) {
          if ((row?.count ?? 0) >= t.target) return null;
          if (!row) { row = { todoId: id, date, count: 0 }; world.done = [...world.done, row]; }
          row.count += 1; row.tick = o.tick;
          if (row.count >= t.target) world.rows = [...world.rows, { id: `${id}-${date}`, date: o.at, description: `完成任务: ${t.title}`, pointsAwarded: t.pts, method: 'todo' }];
        }
        return null;
      },
      setActionsSubTab: (t: string) => { world.tab = t; },
      setCurrentPage: (p: string) => { world.page = p; },
    }),
  },
}));
vi.mock('@/store/navigator', () => ({ useNavigatorStore: { getState: () => ({ isOpen: world.navOpen, open: () => { world.navOpen = true; }, close: () => { world.navOpen = false; } }) } }));
vi.mock('@/utils/trialRun', () => ({ trialGuarding: () => world.guarding }));
vi.mock('@/components/ledger/ui/toast', () => ({ showLkToast: (t: { text: string }) => { world.toasts.push(t); } }));

import { _installResidentForTest } from '@/utils/nativeResident';
import { _installWidgetForTest } from '@/utils/nativeWidget';
import { _resetOutsideForTest, initOutside, openOutside, outsideSettled, takeOutside } from '@/utils/outside';

const at = (s: string) => new Date(s).getTime();
let box: Array<{ id: string; text: string; at: number }> = [];
let fire: Record<string, (e: { to?: string }) => void> = {};
let onVis: () => void = () => undefined;
const doc = { visibilityState: 'visible', addEventListener: (_: string, cb: () => void) => { onVis = cb; } };
vi.stubGlobal('document', doc);

const native: Partial<ResidentPlugin> = {
  notes: async () => ({ notes: box.slice() }),
  dropNotes: async ({ ids }) => { box = box.filter(n => !ids.includes(n.id)); },
  addListener: async (e: string, cb: (x: { to?: string }) => void) => { fire[e] = cb; return { remove: () => undefined }; },
} as Partial<ResidentPlugin>;

/** 桌面上勾的；销掉的那几下 */
let ticks: WidgetTick[] = [];
let settleFails = false;
const widget: Partial<WidgetPlugin> = {
  ticks: async () => ({ ticks: ticks.slice() }),
  settleTicks: async ({ ids }) => {
    if (settleFails) throw new Error('原生没应');
    world.log.push(`销 ${ids.join(' ')}`); ticks = ticks.filter(t => !ids.includes(t.id));
  },
};

beforeEach(() => {
  Object.assign(world, {
    rows: [], user: { id: 'u' }, toasts: [], guarding: false, page: '', tab: '', navOpen: false, dieAfterWrite: false,
    todos: [
      { id: 'read', title: '看书', target: 1, pts: { knowledge: 2 } }, { id: 'run', title: '晨跑', target: 1, pts: { guts: 1, dexterity: 2 } },
      { id: 'water', title: '喝水', target: 3, pts: { kindness: 1 } },
    ],
    done: [], onlyInDb: [], broken: '', stuck: [], log: [],
  });
  box = []; fire = {}; ticks = []; settleFails = false; doc.visibilityState = 'visible';
  _resetOutsideForTest();
  _installResidentForTest(native); _installWidgetForTest(widget);
});
afterEach(() => { _installResidentForTest(null); _installWidgetForTest(null); vi.restoreAllMocks(); });

describe('通知栏里写的', () => {
  it('按写下的先后和时刻记，按关键词算点；收一句删一句，最后说一声', async () => {
    box = [{ id: 'n2', text: '看书半小时 ', at: at('2026-12-23T08:10:00') }, { id: 'n1', text: '跑步', at: at('2026-12-22T23:50:00') }];
    await openOutside();
    expect((world.rows as Row[]).map(r => [r.id, r.description, r.date.getTime(), r.pointsAwarded.knowledge, r.pointsAwarded.guts])).toEqual([
      ['n1', '跑步', at('2026-12-22T23:50:00'), 0, 1],
      ['n2', '看书半小时', at('2026-12-23T08:10:00'), 2, 0],
    ]);
    expect(box).toEqual([]);
    expect(world.toasts.map(t => t.text)).toEqual(['通知栏里记的 2 句收进来了\n学识 +2，勇气 +1']);
    world.toasts[0].action!.run();
    expect([world.page, world.tab]).toEqual(['actions', 'activities']);
  });

  it('没得点的只说收了几句；没有新写的一声不吭', async () => {
    await openOutside();
    expect(world.toasts).toEqual([]);
    box = [{ id: 'n1', text: '睡了一觉', at: at('2026-12-23T08:10:00') }];
    await takeOutside();
    expect(world.toasts.map(t => t.text)).toEqual(['通知栏里记的 1 句收进来了']);
  });

  it('写进去了、没来得及删就被杀：下次只删不记，不会有两条', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    box = [{ id: 'n1', text: '跑步', at: at('2026-12-23T08:10:00') }];
    world.dieAfterWrite = true;
    await openOutside();
    expect([world.rows.length, box.length, world.toasts.length]).toEqual([1, 1, 0]);
    world.dieAfterWrite = false;
    await takeOutside();
    expect([world.rows.length, box.length, world.toasts.length]).toEqual([1, 0, 0]);
  });

  it('开机没走完、还没建档：先放着', async () => {
    box = [{ id: 'n1', text: '跑步', at: at('2026-12-23T08:10:00') }];
    await takeOutside();
    expect(box).toHaveLength(1);
    world.user = null;
    await openOutside();
    expect([box.length, world.rows.length]).toEqual([1, 0]);
    world.user = { id: 'u' };
    await takeOutside();
    expect([box.length, world.rows.length]).toEqual([0, 1]);
  });

  it('App 在后台、正试炼着：照收，不弹', async () => {
    doc.visibilityState = 'hidden';
    box = [{ id: 'n1', text: '跑步', at: at('2026-12-23T08:10:00') }];
    await openOutside();
    doc.visibilityState = 'visible'; world.guarding = true;
    box = [{ id: 'n2', text: '跑步', at: at('2026-12-23T08:11:00') }];
    await takeOutside();
    expect([world.rows.length, box.length, world.toasts.length]).toEqual([2, 0, 0]);
  });

  it('正收着又写了一句：收完这趟再看一遍，也不会两趟同时记', async () => {
    box = [{ id: 'n1', text: '跑步', at: at('2026-12-23T08:10:00') }];
    const first = openOutside();
    box.push({ id: 'n2', text: '看书', at: at('2026-12-23T08:11:00') });
    await Promise.all([first, takeOutside(), takeOutside()]);
    expect((world.rows as Row[]).map(r => r.id)).toEqual(['n1', 'n2']);
    expect(box).toEqual([]);
  });
});

describe('桌面上勾的', () => {
  const t = (id: string, todo: string, when: string): WidgetTick => ({ id, todo, at: at(when) });

  it('先看一眼云端，再按勾的先后一下一下算，算好一下销一下，最后推一份新的；说一声做完了几件、得了几点', async () => {
    ticks = [t('k3', 'water', '2026-03-11T09:00:00'), t('k1', 'read', '2026-03-10T23:50:00'), t('k2', 'water', '2026-03-11T08:00:00'), t('k4', 'run', '2026-03-11T09:10:00')];
    await openOutside();
    expect(world.log).toEqual(['先看一眼云端', '销 k1', '销 k2', '销 k3', '销 k4', '推新快照']);
    expect((world.rows as Row[]).map(r => [r.description, r.date.getTime()])).toEqual([['完成任务: 看书', at('2026-03-10T23:50:00')], ['完成任务: 晨跑', at('2026-03-11T09:10:00')]]);
    expect(world.done).toEqual([
      { todoId: 'read', date: '2026-03-10', count: 1, tick: 'k1' }, { todoId: 'water', date: '2026-03-11', count: 2, tick: 'k3' }, { todoId: 'run', date: '2026-03-11', count: 1, tick: 'k4' },
    ]);
    expect(world.toasts.map(x => x.text)).toEqual(['桌面上勾的 3 件算进来了\n学识 +2，勇气 +1，灵巧 +2']);
    world.toasts[0].action!.run();
    expect([world.page, world.tab]).toEqual(['actions', 'activities']);
  });

  it('只加了次数：没得点的不说点，「看看」去任务那一页；没勾过的一声不吭、也不多问云端', async () => {
    await openOutside();
    expect([world.toasts, world.log]).toEqual([[], []]);
    ticks = [t('k1', 'water', '2026-03-11T08:00:00')];
    await takeOutside();
    expect(world.toasts.map(x => x.text)).toEqual(['桌面上勾的 1 件算进来了']);
    world.toasts[0].action!.run();
    expect([world.page, world.tab]).toEqual(['actions', 'todos']);
  });

  it('算进去了、没销掉就断了：停下；下次来认得出，不算第二遍', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    ticks = [t('k1', 'water', '2026-03-11T08:00:00'), t('k2', 'water', '2026-03-11T08:01:00')];
    settleFails = true;
    await openOutside();
    expect([world.done[0].count, ticks.length]).toEqual([1, 2]);
    settleFails = false;
    await takeOutside();
    expect([world.done[0].count, ticks.length]).toEqual([2, 0]);
  });

  it('任务删了、已经在别处做完了：销掉，不说；库里有、内存里还没读到的先留着', async () => {
    world.done = [{ todoId: 'read', date: '2026-03-11', count: 1 }];
    world.onlyInDb = ['half'];
    ticks = [t('k1', 'gone', '2026-03-11T08:00:00'), t('k2', 'read', '2026-03-11T08:01:00'), t('k3', 'half', '2026-03-11T08:02:00')];
    await openOutside();
    expect([ticks.map(x => x.id), world.rows, world.toasts]).toEqual([['k3'], [], []]);
  });

  it('有一条算出了错：它后面那几下也先放着，别的照算', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    world.broken = 'water';
    ticks = [t('k1', 'water', '2026-03-11T08:00:00'), t('k2', 'read', '2026-03-11T08:01:00'), t('k3', 'water', '2026-03-11T08:02:00')];
    await openOutside();
    expect(ticks.map(x => x.id)).toEqual(['k1', 'k3']);
    expect(world.toasts.map(x => x.text)).toEqual(['桌面上勾的 1 件算进来了\n学识 +2']);
  });

  it('手机的钟往回拨过：不记到将来去', async () => {
    ticks = [{ id: 'k1', todo: 'read', at: Date.now() + 86400000 }];
    await openOutside();
    expect((world.rows as Row[])[0].date.getTime()).toBeLessThanOrEqual(Date.now());
    expect(world.toasts[0].text).toContain('学识 +2');
  });

  it('老安装包没有这几个方法：当没勾过', async () => {
    _installWidgetForTest({});
    await openOutside();
    expect(world.log).toEqual([]);
  });
});

describe('一起来的只说一声', () => {
  it('通知栏里写的、桌面上勾的、早就做满的长期任务：合成一条，点数加在一起', async () => {
    box = [{ id: 'n1', text: '跑步', at: at('2026-03-11T08:10:00') }];
    ticks = [{ id: 'k1', todo: 'read', at: at('2026-03-11T08:00:00') }];
    world.stuck = [{ title: '把那本八百页的大部头从头到尾读完', activityId: 'long' }];
    world.rows = [{ id: 'long', date: new Date(at('2026-03-08T12:00:00')), description: '', pointsAwarded: { knowledge: 5 }, method: 'todo' }];
    await openOutside();
    expect(world.toasts.map(x => x.text)).toEqual(['桌面上勾的 1 件、通知栏里记的 1 句，都算进来了\n1 件早就做满的长期任务，也补上了\n学识 +7，勇气 +1']);
    // 只在开机后的头一趟补
    world.stuck = [{ title: '又一条', activityId: 'x' }];
    await takeOutside();
    expect(world.toasts).toHaveLength(1);
  });

  it('只有长期任务：说补上了多少点；一件说名字（太长截短），几件说几件', async () => {
    const row = (id: string, p: Record<string, number>) => ({ id, date: new Date(at('2026-03-08T12:00:00')), description: '', pointsAwarded: p, method: 'todo' });
    world.rows = [row('a', { knowledge: 5 }), row('b', { guts: 3 })];
    world.stuck = [{ title: '把那本八百页的大部头读完', activityId: 'a' }];
    await openOutside();
    _resetOutsideForTest();
    world.stuck = [{ title: '读完 5 本书', activityId: 'a' }, { title: '练字 30 天', activityId: 'b' }];
    await openOutside();
    expect(world.toasts.map(x => x.text)).toEqual(['「把那本八百页的大…」早就做满了\n点数补上了：学识 +5', '2 件长期任务早就做满了\n点数补上了：学识 +5，勇气 +3']);
  });

  it('一样出了错不耽误另一样', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    world.dieAfterWrite = true;
    box = [{ id: 'n1', text: '跑步', at: at('2026-03-11T08:10:00') }];
    ticks = [{ id: 'k1', todo: 'read', at: at('2026-03-11T08:00:00') }];
    await openOutside();
    expect([box.length, ticks.length]).toEqual([1, 0]);
    expect(world.toasts.map(x => x.text)).toEqual(['桌面上勾的 1 件算进来了\n学识 +2']);
  });
});

describe('别的步骤等它收完（逆流扣点 / 自动总结 / 离开了几天）', () => {
  it('开机没走完就来等：等到收完那一趟才放行；之后再来等，顺手再收一趟', async () => {
    box = [{ id: 'n1', text: '跑步', at: at('2026-12-22T23:50:00') }];
    let through = 0;
    const waiting = outsideSettled().then(() => { through = world.rows.length; });
    await new Promise(r => setTimeout(r, 5));
    expect([through, world.rows.length]).toEqual([0, 0]);
    await openOutside();
    await waiting;
    expect(through).toBe(1);
    box = [{ id: 'n2', text: '看书', at: at('2026-12-23T08:10:00') }];
    await outsideSettled();
    expect(world.rows).toHaveLength(2);
  });

  it('开机尾巴卡住了：最多等十五秒；网页版不等', async () => {
    vi.useFakeTimers();
    try {
      let through = false;
      void outsideSettled().then(() => { through = true; });
      await vi.advanceTimersByTimeAsync(14_000);
      expect(through).toBe(false);
      await vi.advanceTimersByTimeAsync(1_500);
      expect(through).toBe(true);
    } finally { vi.useRealTimers(); }
    _installResidentForTest(null); _installWidgetForTest(null);
    await outsideSettled();
  });
});

describe('通知上按了什么', () => {
  it('开始试炼 / 助手直接到那儿；老系统的「记一句」到记录页；助手开着的话先收起来', async () => {
    initOutside();
    await Promise.resolve();
    fire.residentOpen({ to: 'navigator' });
    expect(world.navOpen).toBe(true);
    fire.residentOpen({ to: 'trial' });
    expect([world.navOpen, world.page]).toEqual([false, 'trial']);
    fire.residentOpen({ to: 'record' });
    expect([world.page, world.tab]).toEqual(['actions', 'activities']);
  });

  it('刚写了一句、切回前台，都来收一趟', async () => {
    initOutside();
    await openOutside();
    box = [{ id: 'n1', text: '跑步', at: at('2026-12-23T08:10:00') }];
    fire.residentNote({});
    await vi.waitFor(() => expect(world.rows).toHaveLength(1));
    box = [{ id: 'n2', text: '看书', at: at('2026-12-23T09:10:00') }];
    onVis();
    await vi.waitFor(() => expect(world.rows).toHaveLength(2));
  });
});
