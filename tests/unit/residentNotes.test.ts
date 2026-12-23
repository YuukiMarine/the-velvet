import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ResidentPlugin } from '@/utils/nativeResident';

/** 通知栏里「记一句」写下的，收进记录：不丢、不记两遍、按写下的那一刻算 */
interface Row { id: string; date: Date; description: string; pointsAwarded: Record<string, number> }
const world = vi.hoisted(() => ({
  rows: [] as unknown[],
  user: { id: 'u' } as { id: string } | null,
  toasts: [] as Array<{ text: string; action?: { run: () => void } }>,
  guarding: false,
  page: '', tab: '',
  navOpen: false,
  /** 记录写进去了，还没来得及叫原生删就被杀 */
  dieAfterWrite: false,
}));
vi.mock('@/db', () => ({ db: { activities: { get: async (id: string) => (world.rows as Row[]).find(r => r.id === id) } } }));
vi.mock('@/store', () => ({
  useAppStore: {
    getState: () => ({
      user: world.user, activities: world.rows,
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
      setActionsSubTab: (t: string) => { world.tab = t; },
      setCurrentPage: (p: string) => { world.page = p; },
    }),
  },
}));
vi.mock('@/store/navigator', () => ({ useNavigatorStore: { getState: () => ({ isOpen: world.navOpen, open: () => { world.navOpen = true; }, close: () => { world.navOpen = false; } }) } }));
vi.mock('@/utils/trialRun', () => ({ trialGuarding: () => world.guarding }));
vi.mock('@/components/ledger/ui/toast', () => ({ showLkToast: (t: { text: string }) => { world.toasts.push(t); } }));

import { _installResidentForTest } from '@/utils/nativeResident';
import { _resetResidentNotesForTest, initResident, openResidentNotes, residentNotesSettled, takeResidentNotes } from '@/utils/residentNotes';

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

beforeEach(() => {
  Object.assign(world, { rows: [], user: { id: 'u' }, toasts: [], guarding: false, page: '', tab: '', navOpen: false, dieAfterWrite: false });
  box = []; fire = {}; doc.visibilityState = 'visible';
  _resetResidentNotesForTest();
  _installResidentForTest(native);
});
afterEach(() => { _installResidentForTest(null); vi.restoreAllMocks(); });

describe('收进记录', () => {
  it('按写下的先后和时刻记，按关键词算点；收一句删一句，最后说一声', async () => {
    box = [{ id: 'n2', text: '看书半小时 ', at: at('2026-12-23T08:10:00') }, { id: 'n1', text: '跑步', at: at('2026-12-22T23:50:00') }];
    await openResidentNotes();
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
    await openResidentNotes();
    expect(world.toasts).toEqual([]);
    box = [{ id: 'n1', text: '睡了一觉', at: at('2026-12-23T08:10:00') }];
    await takeResidentNotes();
    expect(world.toasts.map(t => t.text)).toEqual(['通知栏里记的 1 句收进来了']);
  });

  it('写进去了、没来得及删就被杀：下次只删不记，不会有两条', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    box = [{ id: 'n1', text: '跑步', at: at('2026-12-23T08:10:00') }];
    world.dieAfterWrite = true;
    await openResidentNotes();
    expect([world.rows.length, box.length, world.toasts.length]).toEqual([1, 1, 0]);
    world.dieAfterWrite = false;
    await takeResidentNotes();
    expect([world.rows.length, box.length, world.toasts.length]).toEqual([1, 0, 0]);
  });

  it('开机没走完、还没建档：先放着', async () => {
    box = [{ id: 'n1', text: '跑步', at: at('2026-12-23T08:10:00') }];
    await takeResidentNotes();
    expect(box).toHaveLength(1);
    world.user = null;
    await openResidentNotes();
    expect([box.length, world.rows.length]).toEqual([1, 0]);
    world.user = { id: 'u' };
    await takeResidentNotes();
    expect([box.length, world.rows.length]).toEqual([0, 1]);
  });

  it('App 在后台、正试炼着：照收，不弹', async () => {
    doc.visibilityState = 'hidden';
    box = [{ id: 'n1', text: '跑步', at: at('2026-12-23T08:10:00') }];
    await openResidentNotes();
    doc.visibilityState = 'visible'; world.guarding = true;
    box = [{ id: 'n2', text: '跑步', at: at('2026-12-23T08:11:00') }];
    await takeResidentNotes();
    expect([world.rows.length, box.length, world.toasts.length]).toEqual([2, 0, 0]);
  });

  it('正收着又写了一句：收完这趟再看一遍，也不会两趟同时记', async () => {
    box = [{ id: 'n1', text: '跑步', at: at('2026-12-23T08:10:00') }];
    const first = openResidentNotes();
    box.push({ id: 'n2', text: '看书', at: at('2026-12-23T08:11:00') });
    await Promise.all([first, takeResidentNotes(), takeResidentNotes()]);
    expect((world.rows as Row[]).map(r => r.id)).toEqual(['n1', 'n2']);
    expect(box).toEqual([]);
  });
});

describe('别的步骤等它收完（逆流扣点 / 自动总结 / 离开了几天）', () => {
  it('开机没走完就来等：等到收完那一趟才放行；之后再来等，顺手再收一趟', async () => {
    box = [{ id: 'n1', text: '跑步', at: at('2026-12-22T23:50:00') }];
    let through = 0;
    const waiting = residentNotesSettled().then(() => { through = world.rows.length; });
    await new Promise(r => setTimeout(r, 5));
    expect([through, world.rows.length]).toEqual([0, 0]);
    await openResidentNotes();
    await waiting;
    expect(through).toBe(1);
    box = [{ id: 'n2', text: '看书', at: at('2026-12-23T08:10:00') }];
    await residentNotesSettled();
    expect(world.rows).toHaveLength(2);
  });

  it('开机尾巴卡住了：最多等十五秒；没有常驻通知的平台不等', async () => {
    vi.useFakeTimers();
    try {
      let through = false;
      void residentNotesSettled().then(() => { through = true; });
      await vi.advanceTimersByTimeAsync(14_000);
      expect(through).toBe(false);
      await vi.advanceTimersByTimeAsync(1_500);
      expect(through).toBe(true);
    } finally { vi.useRealTimers(); }
    _installResidentForTest(null);
    await residentNotesSettled();
  });
});

describe('通知上按了什么', () => {
  it('开始试炼 / 助手直接到那儿；老系统的「记一句」到记录页；助手开着的话先收起来', async () => {
    initResident();
    await Promise.resolve();
    fire.residentOpen({ to: 'navigator' });
    expect(world.navOpen).toBe(true);
    fire.residentOpen({ to: 'trial' });
    expect([world.navOpen, world.page]).toEqual([false, 'trial']);
    fire.residentOpen({ to: 'record' });
    expect([world.page, world.tab]).toEqual(['actions', 'activities']);
  });

  it('刚写了一句、切回前台，都来收一趟', async () => {
    initResident();
    await openResidentNotes();
    box = [{ id: 'n1', text: '跑步', at: at('2026-12-23T08:10:00') }];
    fire.residentNote({});
    await vi.waitFor(() => expect(world.rows).toHaveLength(1));
    box = [{ id: 'n2', text: '看书', at: at('2026-12-23T09:10:00') }];
    onVis();
    await vi.waitFor(() => expect(world.rows).toHaveLength(2));
  });
});
