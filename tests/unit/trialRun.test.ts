import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Activity, AttributeId } from '@/types';

/**
 * 试炼的运行时那一半（utils/trialRun）：开一场 → 存本机 → 到点 / 手动收工 → 结算成一条记录。
 * 仓、库、通知、震动都换成假的；钟用 vitest 的假时钟拨。
 */
const world = vi.hoisted(() => ({
  rows: [] as unknown[],
  added: [] as unknown[],
  user: { id: 'u' } as { id: string } | null,
  warnings: [] as string[],
  page: '',
  /** 模拟「记录写进去了，但收尾前 App 被杀」：addActivity 写完就抛 */
  dieAfterWrite: false,
  /** 往短了改：store.amendTrial 收到的参数 */
  amended: [] as Array<[string, number]>,
  /** 叫了几次「重排提醒」 */
  resynced: 0,
  /** 没走满扣 1 点：设置里开没开、每一项现在几点、store.fineTrial 收到的参数（按先后） */
  fineOn: false,
  points: {} as Record<string, number>,
  fines: [] as Array<Record<string, unknown>>,
  /** 扣完就被杀：记录还没来得及写 */
  dieAfterFine: false,
}));

vi.mock('@/db', () => ({ db: { activities: { toArray: async () => world.rows.slice() } } }));
vi.mock('@/store', () => {
  const pad = (n: number) => String(n).padStart(2, '0');
  const toLocalDateKey = (d: Date = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return {
    toLocalDateKey,
    useAppStore: {
      getState: () => ({
        user: world.user,
        activities: world.rows,
        settings: { attributeNames: { knowledge: '知识', guts: '胆量', dexterity: '灵巧', kindness: '温柔', charm: '魅力' }, trialFineEnabled: world.fineOn },
        attributes: Object.entries(world.points).map(([id, points]) => ({ id, points })),
        getCountercurrentWarnings: () => world.warnings,
        // 和 store 里那个一样：id 从这一场推出来，重复叫只扣一次；扣不着把原因说回来
        fineTrial: async (i: { runId: string; attr: string; at: number }) => {
          world.fines.push({ ...i, after: world.rows.length });
          const id = `${i.runId}.fine`;
          if (!(world.rows as Array<{ id: string }>).some((a) => a.id === id)) {
            if (!(world.points[i.attr] > 0)) return 'zero';
            world.points[i.attr] -= 1;
            world.rows.push({ id, userId: 'u', date: new Date(i.at), description: '没走满', method: 'local', category: 'trial_fine', pointsAwarded: { [i.attr]: -1 } });
          }
          if (world.dieAfterFine) throw new Error('killed');
          return 'taken';
        },
        amendTrial: async (id: string, minutes: number) => {
          world.amended.push([id, minutes]);
          const row = (world.rows as Array<{ id: string; trial: Record<string, unknown>; pointsAwarded: Record<string, number> }>).find((a) => a.id === id);
          if (!row) return null;
          return { ...row, pointsAwarded: { ...row.pointsAwarded, knowledge: 1 }, trial: { ...row.trial, sec: minutes * 60, base: 1, passed: true } };
        },
        setCurrentPage: (p: string) => { world.page = p; },
        syncNotifications: async () => { world.resynced += 1; },
        addActivity: async (description: string, points: Record<string, number>, method: string, options: { date: Date; trial: unknown }) => {
          const id = `a${world.rows.length + 1}`;
          const row = {
            id, userId: 'u', date: options.date, description, method,
            pointsAwarded: { knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0, ...points }, trial: options.trial,
          };
          world.rows.push(row);
          world.added.push(row);
          if (world.dieAfterWrite) throw new Error('killed');
          return { activityId: id };
        },
      }),
    },
  };
});
vi.mock('@/utils/native', () => ({ isNative: () => false }));
vi.mock('@/utils/notifications', () => ({ getNotifPermission: async () => 'granted', requestNotifPermission: async () => 'granted' }));
vi.mock('@/utils/feedback', () => ({ triggerLightHaptic: () => undefined, triggerSuccessFeedback: () => undefined }));

import {
  __resetTrialForTest, clearTrialResult, currentAdversity, fineIfStarted, fineNow, finishTrial, hydrateTrial, isPresetMinutes, openTrialWith, parseStoredRun, pauseTrial,
  reopenTrialResult, resumeTrial, retargetNext, settleIfDue, shortenTrial, skipRest, startRest, startTrial, stopSeries, trialBusyUntil, trialGuarding, useTrialStore,
  type TrialStartConfig,
} from '@/utils/trialRun';
import { _installTrialNativeForTest, type TrialNativeReport, type TrialPlan } from '@/utils/trialNative';

const MIN = 60_000;
const T0 = new Date('2026-12-20T10:00:00').getTime();
const added = () => world.added as Activity[];
const stored = () => parseStoredRun(localStorage.getItem('velvet:trial:run'));
const start = (minutes: number, over: Partial<TrialStartConfig> = {}) =>
  startTrial({ mode: 'countdown', minutes, label: '背单词', attribute: 'knowledge' as AttributeId, ...over });
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  const mem = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (mem.has(k) ? (mem.get(k) as string) : null),
    setItem: (k: string, v: string) => { mem.set(k, String(v)); },
    removeItem: (k: string) => { mem.delete(k); },
  });
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  world.rows = []; world.added = []; world.user = { id: 'u' }; world.warnings = []; world.page = ''; world.dieAfterWrite = false; world.amended = []; world.resynced = 0;
  world.fineOn = false; world.points = { knowledge: 5, guts: 5 }; world.fines = []; world.dieAfterFine = false;
  _installTrialNativeForTest(null);
  __resetTrialForTest();
});
afterEach(() => {
  __resetTrialForTest();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('开一场', () => {
  it('存进本机；已经有一场在走就不再开', () => {
    expect(start(25)).toBe(true);
    const run = useTrialStore.getState().run;
    expect(run?.plannedSec).toBe(1500);
    expect(stored()?.id).toBe(run?.id);
    expect(start(45)).toBe(false);
    expect(useTrialStore.getState().run?.plannedSec).toBe(1500);
  });

  it('记住上次怎么开的（正计时不改记着的分钟数）', () => {
    start(45, { attribute: 'guts' });
    expect(useTrialStore.getState().prefs).toMatchObject({ mode: 'countdown', minutes: 45, attribute: 'guts' });
    void finishTrial({ discard: true });
  });

  it('开场时选了的里头正在逆流的那几项：这一场带着', () => {
    world.warnings = ['guts', 'charm'];
    expect(currentAdversity()).toEqual(['guts', 'charm']);
    start(25, { attribute: 'knowledge', more: ['guts'] });
    expect(useTrialStore.getState().run?.tides).toEqual(['guts']);
    expect(stored()?.tides).toEqual(['guts']);
  });

  it('记在几项上：存进本机，也记进「上次怎么开的」；下一场只选一项就不留旧的', async () => {
    start(25, { attribute: 'guts', more: ['charm', 'knowledge'] });
    expect(stored()).toMatchObject({ attribute: 'guts', more: ['charm', 'knowledge'] });
    expect(useTrialStore.getState().prefs).toMatchObject({ attribute: 'guts', more: ['charm', 'knowledge'] });
    await finishTrial({ discard: true });
    start(25, { attribute: 'charm' });
    expect(useTrialStore.getState().prefs).toMatchObject({ attribute: 'charm', more: [] });
  });

  it('休息中可以直接开下一场；试炼中不能歇', async () => {
    expect(startRest(5)).toBe(true);
    expect(useTrialStore.getState().run?.phase).toBe('rest');
    expect(start(25)).toBe(true);
    expect(useTrialStore.getState().run?.phase).toBe('focus');
    expect(startRest(5)).toBe(false);
  });
});

describe('别的提醒给它让路', () => {
  it('开场、收工（作废的也算）各重排一次；忙到什么时候随着走', async () => {
    expect(trialBusyUntil()).toBeNull();
    start(25);
    expect(world.resynced).toBe(1);
    expect(trialBusyUntil()).toBe(T0 + 25 * MIN);
    await finishTrial({ discard: true });
    expect(world.resynced).toBeGreaterThan(1);
    expect(trialBusyUntil()).toBeNull();
  });
});

describe('到点自动结算', () => {
  it('守满：记一条普通记录，落在到点那一刻，带着凭据', async () => {
    start(25);
    const id = useTrialStore.getState().run?.id;
    await tick(24 * MIN);
    expect(added()).toHaveLength(0);
    await tick(MIN + 500);
    expect(added()).toHaveLength(1);
    const a = added()[0];
    expect(a.description).toBe('背单词（专注 25 分钟）');
    expect(a.method).toBe('local');
    expect(a.category).toBeUndefined();
    expect(new Date(a.date).getTime()).toBe(T0 + 25 * MIN);
    expect(a.pointsAwarded.knowledge).toBe(1);
    expect(a.trial).toEqual({ id, sec: 1500, plannedMin: 25, passed: true, mode: 'countdown', base: 1, attr: 'knowledge', startedAt: T0 });
    const s = useTrialStore.getState();
    expect(s.run).toBeNull();
    expect(stored()).toBeNull();
    expect(s.result).toMatchObject({ kind: 'record', passed: true, minutes: 25, base: 1, bonus: 0, end: 'end', nextIn: 25, passedThatDay: 1, gained: { knowledge: 1 } });
  });

  it('零头留在当天的账上：两场 15 分钟，第二场出 1 点', async () => {
    start(15);
    await tick(15 * MIN + 500);
    expect(added()[0].pointsAwarded.knowledge).toBe(0);
    expect(added()[0].trial?.base).toBe(0);
    expect(useTrialStore.getState().result?.nextIn).toBe(10);
    start(15);
    await tick(15 * MIN + 500);
    expect(added()).toHaveLength(2);
    expect(added()[1].pointsAwarded.knowledge).toBe(1);
    expect(added()[1].trial?.base).toBe(1);
  });

  it('逆境：守住额外 +1，记在凭据上', async () => {
    world.warnings = ['guts'];
    start(15, { attribute: 'guts', label: '俯卧撑' });
    await tick(15 * MIN + 500);
    expect(added()[0].pointsAwarded.guts).toBe(1);
    expect(added()[0].trial).toMatchObject({ base: 0, bonus: 1, passed: true });
    expect(useTrialStore.getState().result).toMatchObject({ base: 0, bonus: 1 });
  });

  it('记在三项上：各 +1，凭据上写着哪几项；同一天再来一场接着当天的账算', async () => {
    start(25, { attribute: 'guts', more: ['charm', 'knowledge'] });
    await tick(25 * MIN + 500);
    expect(added()[0].pointsAwarded).toMatchObject({ guts: 1, charm: 1, knowledge: 1, kindness: 0 });
    expect(added()[0].trial).toMatchObject({ base: 3, units: 1, attr: 'guts', attrs: ['guts', 'charm', 'knowledge'] });
    expect(useTrialStore.getState().result).toMatchObject({ attribute: 'guts', more: ['charm', 'knowledge'], base: 3, bonus: 0, capped: null, gained: { guts: 1, charm: 1, knowledge: 1 } });
    clearTrialResult();
    start(50, { attribute: 'guts', more: ['charm', 'knowledge'] });
    await tick(50 * MIN + 500);
    expect(added()[1].pointsAwarded).toMatchObject({ guts: 2, charm: 1, knowledge: 1 });
    expect(useTrialStore.getState().result).toMatchObject({ base: 4, capped: 'run' });
  });

  it('暂停的时候不会到点；继续之后顺延', async () => {
    start(25);
    await tick(10 * MIN);
    pauseTrial();
    expect(stored()?.pausedAt).toBe(T0 + 10 * MIN);
    await tick(14 * MIN);
    expect(added()).toHaveLength(0);
    resumeTrial();
    await tick(14 * MIN);
    expect(added()).toHaveLength(0);
    await tick(MIN + 500);
    expect(added()).toHaveLength(1);
    expect(added()[0].trial).toMatchObject({ sec: 1500, passed: true, pauses: 1 });
    expect(new Date(added()[0].date).getTime()).toBe(T0 + 39 * MIN);
  });

  it('停满 15 分钟没回来：按停之前的时间收工，记在按下暂停的那一刻', async () => {
    start(45);
    await tick(12 * MIN);
    pauseTrial();
    await tick(15 * MIN + 500);
    expect(added()).toHaveLength(1);
    expect(added()[0].trial).toMatchObject({ sec: 720, passed: false, pauses: 1 });
    expect(new Date(added()[0].date).getTime()).toBe(T0 + 12 * MIN);
    expect(useTrialStore.getState().result).toMatchObject({ kind: 'record', end: 'pause', minutes: 12 });
    expect(useTrialStore.getState().run).toBeNull();
  });

  it('停着不回来、之前还不满 10 分钟：不留记录；到头之后点「继续」也接不上', async () => {
    start(45);
    await tick(4 * MIN);
    pauseTrial();
    vi.setSystemTime(T0 + 30 * MIN); // 钟没来得及响（手机睡着了），人先点了继续
    resumeTrial();
    expect(useTrialStore.getState().run?.pausedAt).toBe(T0 + 4 * MIN);
    await settleIfDue();
    expect(added()).toHaveLength(0);
    expect(useTrialStore.getState().result).toMatchObject({ kind: 'discard', end: 'pause', minutes: 4 });
  });

  it('23:50 开的，零点后才到点：记在开始那天', async () => {
    const late = new Date('2026-12-20T23:50:00').getTime();
    vi.setSystemTime(late);
    start(25);
    await tick(25 * MIN + 500);
    expect(new Date(added()[0].date).getTime()).toBe(new Date('2026-12-20T23:59:59').getTime());
    expect(useTrialStore.getState().result).toMatchObject({ passed: true, endedAt: late + 25 * MIN, passedThatDay: 1 });
  });

  it('休息到点：不出记录', async () => {
    startRest(5);
    await tick(5 * MIN + 500);
    expect(useTrialStore.getState().run).toBeNull();
    expect(added()).toHaveLength(0);
    expect(useTrialStore.getState().result).toBeNull();
  });
});

describe('手动收工', () => {
  it('够 10 分钟：照实记，不算通过', async () => {
    start(45);
    await tick(20 * MIN);
    await finishTrial();
    expect(added()).toHaveLength(1);
    expect(added()[0].description).toBe('背单词（专注 20 分钟）');
    expect(added()[0].trial).toMatchObject({ sec: 1200, plannedMin: 45, passed: false, base: 0 });
    expect(new Date(added()[0].date).getTime()).toBe(T0 + 20 * MIN);
    expect(useTrialStore.getState().result).toMatchObject({ kind: 'record', passed: false, end: 'hand', nextIn: 5, passedThatDay: 0 });
  });

  it('不满 10 分钟：作废，不留记录', async () => {
    start(25);
    await tick(4 * MIN);
    await finishTrial();
    expect(added()).toHaveLength(0);
    expect(useTrialStore.getState().run).toBeNull();
    expect(stored()).toBeNull();
    expect(useTrialStore.getState().result).toMatchObject({ kind: 'discard', minutes: 4 });
  });

  it('够 10 分钟也可以明说作废', async () => {
    start(45);
    await tick(30 * MIN);
    await finishTrial({ discard: true });
    expect(added()).toHaveLength(0);
    expect(useTrialStore.getState().result?.kind).toBe('discard');
  });

  it('正计时：满 25 分钟收工算通过；一直不管，到上限自动收', async () => {
    start(25, { mode: 'stopwatch' });
    await tick(30 * MIN);
    await finishTrial();
    expect(added()[0].trial).toMatchObject({ mode: 'stopwatch', plannedMin: 0, passed: true, sec: 1800, base: 1 });
    clearTrialResult();
    start(25, { mode: 'stopwatch' });
    await tick(120 * MIN + 500);
    expect(added()).toHaveLength(2);
    expect(added()[1].trial).toMatchObject({ sec: 7200, passed: true });
  });
});

describe('结算是幂等的', () => {
  it('并发叫两次只记一条', async () => {
    start(25);
    vi.setSystemTime(T0 + 26 * MIN);
    await Promise.all([settleIfDue(), settleIfDue(), finishTrial()]);
    expect(added()).toHaveLength(1);
  });

  it('记录写进去了、收尾前被杀：下次开机只收尾，不再记一条', async () => {
    start(25);
    const run = stored();
    world.dieAfterWrite = true;
    await tick(25 * MIN + 500);
    expect(added()).toHaveLength(1);
    // 这一场还在本机存着（收尾没走到）
    expect(stored()?.id).toBe(run?.id);
    // 重开：模块状态清空，从本机接回来
    world.dieAfterWrite = false;
    __resetTrialForTest();
    await hydrateTrial();
    expect(added()).toHaveLength(1);
    expect(stored()).toBeNull();
    expect(useTrialStore.getState().run).toBeNull();
    expect(useTrialStore.getState().result).toMatchObject({ kind: 'record', runId: run?.id, passed: true, base: 1, activityId: 'a1' });
  });

  it('库还没读完（没有 user）：这一场留着，等下次再结', async () => {
    start(25);
    world.user = null;
    await tick(25 * MIN + 500);
    expect(added()).toHaveLength(0);
    expect(useTrialStore.getState().run).not.toBeNull();
    world.user = { id: 'u' };
    await settleIfDue();
    expect(added()).toHaveLength(1);
    expect(new Date(added()[0].date).getTime()).toBe(T0 + 25 * MIN);
  });
});

describe('App 关着的时候到点', () => {
  it('开机接回来：按到点那一刻结算（昨晚到点、今早才开，记在昨晚）', async () => {
    start(25);
    const run = stored();
    __resetTrialForTest();
    vi.setSystemTime(T0 + 20 * 3600_000);
    await hydrateTrial();
    expect(added()).toHaveLength(1);
    expect(new Date(added()[0].date).getTime()).toBe(T0 + 25 * MIN);
    expect(useTrialStore.getState().result).toMatchObject({ runId: run?.id, passed: true });
  });

  it('没到点：钟接着走', async () => {
    start(25);
    __resetTrialForTest();
    vi.setSystemTime(T0 + 10 * MIN);
    await hydrateTrial();
    expect(useTrialStore.getState().run?.plannedSec).toBe(1500);
    expect(added()).toHaveLength(0);
    await tick(15 * MIN + 500);
    expect(added()).toHaveLength(1);
  });
});

describe('别处带过来的预设', () => {
  it('带着预设去试炼页；有一场在走就只带人过去', () => {
    openTrialWith({ label: '写周报', attribute: 'dexterity', more: ['guts'], todoId: 't1' });
    expect(world.page).toBe('trial');
    expect(useTrialStore.getState().draft).toEqual({ label: '写周报', attribute: 'dexterity', more: ['guts'], todoId: 't1' });
    start(25);
    expect(useTrialStore.getState().draft).toBeNull();
    world.page = '';
    openTrialWith({ label: '别的' });
    expect(world.page).toBe('trial');
    expect(useTrialStore.getState().draft).toBeNull();
  });
});

describe('本机存的那一场：逐项验过才认', () => {
  const good = { id: 'r', phase: 'focus', mode: 'countdown', label: 'x', attribute: 'guts', plannedSec: 1500, startedAt: 1, pausedMs: 0, pauses: 0 };
  it('好的原样读回来', () => {
    expect(parseStoredRun(JSON.stringify(good))).toEqual(good);
    const full = { ...good, more: ['charm'], pausedAt: 5, tides: ['charm'], fine: true, todoId: 't' };
    expect(parseStoredRun(JSON.stringify(full))).toEqual(full);
  });
  it('记在哪几项、逆流里的几项：乱写的只留认得的；不在这一场里的逆流不算', () => {
    expect(parseStoredRun(JSON.stringify({ ...good, more: ['luck', 'guts', 'charm', 'knowledge', 'kindness'], tides: ['charm', 'dexterity'], fine: 'yes' })))
      .toEqual({ ...good, more: ['charm', 'knowledge'], tides: ['charm'] });
    expect(parseStoredRun(JSON.stringify({ ...good, more: 'charm', tides: 7 }))).toEqual(good);
  });
  it('残缺 / 乱写的不认', () => {
    expect(parseStoredRun(null)).toBeNull();
    expect(parseStoredRun('{oops')).toBeNull();
    expect(parseStoredRun('null')).toBeNull();
    for (const bad of [
      { ...good, id: '' }, { ...good, phase: 'nap' }, { ...good, mode: 'x' }, { ...good, attribute: 'luck' },
      { ...good, plannedSec: 0 }, { ...good, plannedSec: 99 * 3600 }, { ...good, startedAt: 'now' }, { ...good, pausedMs: -1 }, { ...good, pausedAt: 'x' },
    ]) expect(parseStoredRun(JSON.stringify(bad))).toBeNull();
  });
  it('一轮的信息：好的认，残缺的当单独一场（不为它丢掉整场）', () => {
    const series = { id: 'r', index: 2, total: 4, minutes: 25, before: 1 };
    const full = { ...good, todoId: 't', stepId: 's', strict: true, leaves: 1, awayMs: 4000, series };
    expect(parseStoredRun(JSON.stringify(full))).toEqual(full);
    for (const bad of [{ ...series, index: 5 }, { ...series, total: 9 }, { ...series, minutes: 0 }, { ...series, id: '' }, 'x', null]) {
      const r = parseStoredRun(JSON.stringify({ ...good, series: bad }));
      expect(r?.id).toBe('r');
      expect(r && 'series' in r).toBe(false);
    }
    // 没有任务就谈不上哪一步
    expect(parseStoredRun(JSON.stringify({ ...good, stepId: 's' }))).toEqual(good);
  });
  it('多余的字段丢掉，标签截到 60 字', () => {
    const r = parseStoredRun(JSON.stringify({ ...good, label: 'a'.repeat(100), evil: true, pauses: 2.9 }));
    expect(r?.label).toHaveLength(60);
    expect(r?.pauses).toBe(2);
    expect(r && 'evil' in r).toBe(false);
  });
});

describe('连着守一轮', () => {
  const phases = () => { const r = useTrialStore.getState().run; return r ? `${r.phase}${r.series?.index ?? ''}` : '-'; };

  it('守 25 歇 5 自己往下轮，中间不用碰；一场一条记录，同一轮的 id', async () => {
    start(25, { rounds: 2, todoId: 't1' });
    const id = useTrialStore.getState().run?.id;
    expect(useTrialStore.getState().prefs.rounds).toBe(2);
    await tick(25 * MIN + 500);
    expect(phases()).toBe('rest1');
    expect(trialGuarding()).toBe(true);
    expect(useTrialStore.getState().result).toMatchObject({ passed: true, series: { index: 1, total: 2, passed: 1, minutes: 25 } });
    expect(stored()?.startedAt).toBe(T0 + 25 * MIN); // 从到点那一刻起歇，不是从结算那一刻
    await tick(5 * MIN);
    expect(phases()).toBe('focus2');
    expect(useTrialStore.getState().result).toBeNull(); // 下一场开始了，上一场的结果收起来
    expect(useTrialStore.getState().last).toMatchObject({ runId: id });
    await tick(25 * MIN);
    expect(phases()).toBe('-');
    expect(added()).toHaveLength(2);
    expect(added().map((a) => a.trial)).toMatchObject([
      { id, seriesId: id, round: 1, rounds: 2, todoId: 't1', startedAt: T0 },
      { id: `${id}.2`, seriesId: id, round: 2, rounds: 2, todoId: 't1', startedAt: T0 + 30 * MIN },
    ]);
    expect(useTrialStore.getState().result).toMatchObject({ series: { index: 2, total: 2, passed: 2, minutes: 50, gained: { knowledge: 2 } }, passedThatDay: 2 });
  });

  it('手机睡了一路、过了很久才回来：中间该记的一条条补上，各在各的时刻', async () => {
    start(25, { rounds: 3 });
    __resetTrialForTest();
    vi.setSystemTime(T0 + 300 * MIN);
    await hydrateTrial();
    expect(added().map((a) => (new Date(a.date).getTime() - T0) / MIN)).toEqual([25, 55, 85]);
    expect(phases()).toBe('-');
    expect(useTrialStore.getState().result).toMatchObject({ series: { index: 3, passed: 3, minutes: 75 } });
  });

  it('补到一半追上了：停在此刻该在的那一段', async () => {
    start(25, { rounds: 3 });
    __resetTrialForTest();
    vi.setSystemTime(T0 + 40 * MIN);
    await hydrateTrial();
    expect(added()).toHaveLength(1);
    expect(phases()).toBe('focus2');
    expect(useTrialStore.getState().run?.startedAt).toBe(T0 + 30 * MIN);
  });

  it('记完一条、还没换到休息就被杀：下次开机不多记，接着往下走', async () => {
    start(25, { rounds: 2 });
    world.dieAfterWrite = true;
    await tick(25 * MIN + 500);
    world.dieAfterWrite = false;
    __resetTrialForTest();
    vi.setSystemTime(T0 + 27 * MIN);
    await hydrateTrial();
    expect(added()).toHaveLength(1);
    expect(phases()).toBe('rest1');
  });

  it('中途收工 / 停太久：这一轮到此为止', async () => {
    start(25, { rounds: 3 });
    await tick(40 * MIN);
    expect(phases()).toBe('focus2');
    await finishTrial();
    expect(phases()).toBe('-');
    expect(added()).toHaveLength(2);
    expect(useTrialStore.getState().result).toMatchObject({ passed: false, end: 'hand', minutes: 10, series: { index: 2, total: 3, passed: 1, minutes: 35 } });
    clearTrialResult();
    vi.setSystemTime(T0 + 24 * 60 * MIN);
    start(25, { rounds: 3 });
    await tick(11 * MIN);
    pauseTrial();
    await tick(16 * MIN);
    expect(phases()).toBe('-');
  });

  it('歇着的时候：换一件、不歇了、不接了', async () => {
    start(25, { rounds: 3, todoId: 't1' });
    await tick(25 * MIN + 500);
    expect(start(25)).toBe(false); // 一轮里歇着，不能另开
    expect(startRest(5)).toBe(false);
    retargetNext({ label: '练琴', attribute: 'charm' });
    expect(stored()).toMatchObject({ phase: 'rest', label: '练琴', attribute: 'charm', startedAt: T0 + 25 * MIN });
    expect(stored()?.todoId).toBeUndefined();
    await tick(MIN);
    skipRest();
    expect(phases()).toBe('focus2');
    expect(stored()?.startedAt).toBe(T0 + 26 * MIN + 500);
    await tick(25 * MIN + 500);
    expect(added()[1].description).toBe('练琴（专注 25 分钟）');
    expect(phases()).toBe('rest2');
    stopSeries();
    expect(phases()).toBe('-');
    expect(stored()).toBeNull();
    await tick(60 * MIN);
    expect(added()).toHaveLength(2);
  });

  it('歇着的时候从任务上点「试炼」：下一场换成它，不打断这一轮', async () => {
    start(25, { rounds: 2 });
    await tick(25 * MIN + 500);
    openTrialWith({ label: '写周报', attribute: 'dexterity', more: ['charm'], todoId: 't9' });
    expect(world.page).toBe('trial');
    expect(useTrialStore.getState().draft).toBeNull();
    expect(stored()).toMatchObject({ phase: 'rest', label: '写周报', attribute: 'dexterity', more: ['charm'], todoId: 't9' });
  });

  it('逆境每一场开头重新看：第一场已经把它顶回去了，第二场就不再算', async () => {
    world.warnings = ['guts'];
    start(25, { rounds: 2, attribute: 'guts' });
    expect(useTrialStore.getState().run?.tides).toEqual(['guts']);
    await tick(25 * MIN + 500);
    world.warnings = [];
    await tick(5 * MIN);
    expect(useTrialStore.getState().run?.tides).toBeUndefined();
  });
});

describe('没走满扣 1 点', () => {
  const result = () => useTrialStore.getState().result;

  it('没开：收工怎么都不扣', async () => {
    start(45);
    expect(stored()?.fine).toBeUndefined();
    await tick(20 * MIN);
    await finishTrial();
    expect(world.fines).toEqual([]);
    expect(added()[0].trial).not.toHaveProperty('fine');
    expect(result()?.fine).toBeUndefined();
  });

  it('开着、走满了：不扣，记录上写一笔「开着」；点数和不开的时候一样', async () => {
    world.fineOn = true;
    start(25);
    await tick(25 * MIN + 500);
    expect(world.fines).toEqual([]);
    expect(added()[0].trial).toMatchObject({ passed: true, base: 1, fine: 'on' });
    expect(result()).toMatchObject({ fine: 'on', gained: { knowledge: 1 } });
  });

  it('开着、自己收工：先扣、再写这一场；扣的是先选的那一项', async () => {
    world.fineOn = true;
    start(45, { attribute: 'guts', more: ['knowledge'] });
    const id = stored()?.id;
    await tick(20 * MIN);
    await finishTrial();
    expect(world.fines).toEqual([{ runId: id, attr: 'guts', at: T0 + 20 * MIN, label: '背单词', plannedMin: 45, doneMin: 20, after: 0 }]);
    expect(world.points).toEqual({ knowledge: 5, guts: 4 });
    expect(added()[0].trial).toMatchObject({ passed: false, fine: 'taken' });
    expect(result()).toMatchObject({ kind: 'record', fine: 'taken' });
  });

  it('头 1 分钟反悔不扣；过了以后不满 10 分钟、不留记录的照样扣', async () => {
    world.fineOn = true;
    start(25);
    await tick(50_000);
    await finishTrial();
    expect(world.fines).toEqual([]);
    expect(result()).toMatchObject({ kind: 'discard', fine: 'on' });
    clearTrialResult();
    start(25);
    await tick(4 * MIN);
    await finishTrial();
    expect(result()).toMatchObject({ kind: 'discard', minutes: 4, fine: 'taken' });
    clearTrialResult();
    start(45);
    await tick(30 * MIN);
    await finishTrial({ discard: true });
    expect(added()).toHaveLength(0);
    expect(result()).toMatchObject({ kind: 'discard', fine: 'taken' });
    expect(world.points.knowledge).toBe(3);
  });

  it('停太久收掉的也扣，记在按下暂停的那一刻；正计时不扣', async () => {
    world.fineOn = true;
    start(45);
    await tick(12 * MIN);
    pauseTrial();
    await tick(15 * MIN + 500);
    expect(world.fines).toMatchObject([{ at: T0 + 12 * MIN, doneMin: 12 }]);
    expect(result()).toMatchObject({ end: 'pause', fine: 'taken' });
    clearTrialResult();
    start(25, { mode: 'stopwatch' });
    await tick(12 * MIN);
    await finishTrial();
    expect(world.fines).toHaveLength(1);
    expect(result()?.fine).toBeUndefined();
  });

  it('扣不着（已经是 0）：照常收工，不算扣过', async () => {
    world.fineOn = true;
    world.points = { knowledge: 0 };
    start(45);
    await tick(20 * MIN);
    expect(fineNow(stored()!)).toBe('');
    await finishTrial();
    expect(added()[0].trial).toMatchObject({ fine: 'on' });
    expect(result()?.fine).toBe('on');
  });

  it('扣完、记录还没写就被杀：下次开机把记录补上，不扣第二次', async () => {
    world.fineOn = true;
    start(45);
    await tick(20 * MIN);
    pauseTrial();
    world.dieAfterFine = true;
    await finishTrial().catch(() => undefined);
    expect(world.points.knowledge).toBe(4);
    expect(added()).toHaveLength(0);
    expect(stored()).not.toBeNull();
    world.dieAfterFine = false;
    __resetTrialForTest();
    vi.setSystemTime(T0 + 300 * MIN);
    await hydrateTrial();
    expect(world.points.knowledge).toBe(4);
    expect(added()).toHaveLength(1);
    expect(added()[0].trial).toMatchObject({ passed: false, fine: 'taken' });
  });

  it('半路去设置里关掉：管不到正在走的这一场，从下一场起算', async () => {
    world.fineOn = true;
    start(25, { rounds: 2 });
    world.fineOn = false;
    expect(stored()?.fine).toBe(true);
    expect(fineNow(stored()!)).toBe('知识');
    await tick(30 * MIN + 500);
    expect(stored()).toMatchObject({ phase: 'focus' });
    expect(stored()?.fine).toBeUndefined();
    await finishTrial();
    expect(world.fines).toEqual([]);
  });

  it('库还没读完：要扣点的这一场也留着，等读完再结', async () => {
    world.fineOn = true;
    start(25);
    await tick(4 * MIN);
    world.user = null;
    await finishTrial();
    expect(stored()).not.toBeNull();
    expect(world.fines).toEqual([]);
    world.user = { id: 'u' };
    await finishTrial();
    expect(stored()).toBeNull();
    expect(world.fines).toHaveLength(1);
  });

  it('开场之前问：现在开一场会从哪一项扣', () => {
    expect(fineIfStarted({ mode: 'countdown', attribute: 'guts' })).toBe('');
    world.fineOn = true;
    expect(fineIfStarted({ mode: 'countdown', attribute: 'guts' })).toBe('胆量');
    expect(fineIfStarted({ mode: 'stopwatch', attribute: 'guts' })).toBe('');
    expect(fineIfStarted({ mode: 'countdown', attribute: 'charm' })).toBe(''); // 魅力没有点可扣
  });
});

describe('歇完了、结果看过了', () => {
  it('单独歇一会儿：歇完把刚才那件事留给立约页', async () => {
    start(25, { todoId: 't1' });
    await tick(25 * MIN + 500);
    startRest(5);
    expect(useTrialStore.getState().result).toBeNull();
    expect(useTrialStore.getState().last).toMatchObject({ label: '背单词' });
    await tick(5 * MIN + 500);
    expect(useTrialStore.getState().run).toBeNull();
    expect(useTrialStore.getState().draft).toEqual({ label: '背单词', attribute: 'knowledge', todoId: 't1' });
  });

  it('看过的结果收起来，还能翻出来', async () => {
    start(25);
    await tick(25 * MIN + 500);
    const id = useTrialStore.getState().result?.runId;
    clearTrialResult();
    expect(useTrialStore.getState().result).toBeNull();
    reopenTrialResult();
    expect(useTrialStore.getState().result?.runId).toBe(id);
  });

  it('往短了改：结果跟着变', async () => {
    start(25, { mode: 'stopwatch' });
    await tick(60 * MIN);
    await finishTrial();
    expect(await shortenTrial(30)).toBe(true);
    expect(world.amended).toEqual([['a1', 30]]);
    expect(useTrialStore.getState().result).toMatchObject({ minutes: 30, base: 1, gained: { knowledge: 1 }, amended: true });
    clearTrialResult();
    useTrialStore.setState({ last: null });
    expect(await shortenTrial(20)).toBe(false);
  });
});

describe('页面不在前台', () => {
  it('到点了先不结，回来再结', async () => {
    const doc = { visibilityState: 'hidden', addEventListener: () => undefined };
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', { addEventListener: () => undefined });
    start(25);
    await tick(26 * MIN);
    expect(added()).toHaveLength(0);
    expect(useTrialStore.getState().run).not.toBeNull();
    doc.visibilityState = 'visible';
    await settleIfDue();
    expect(added()).toHaveLength(1);
    expect(new Date(added()[0].date).getTime()).toBe(T0 + 25 * MIN);
  });
});

describe('安卓那边记下的事', () => {
  const side = () => {
    const box: { report: Partial<TrialNativeReport>; plans: TrialPlan[] } = { report: {}, plans: [] };
    _installTrialNativeForTest({
      available: async () => ({ ok: true }),
      plan: async ({ plan }) => { box.plans.push(plan); return { ok: true }; },
      clear: async () => undefined,
      drain: async () => { const r = box.report; box.report = {}; return r; },
      screen: async () => undefined,
      addListener: () => ({ remove: () => undefined }),
    });
    return box;
  };
  const runId = () => useTrialStore.getState().run?.id ?? '';

  it('通知上按的暂停 / 继续：按那一刻补，不按回来的这一刻', async () => {
    const box = side();
    start(25);
    const id = runId();
    // 10 分时暂停、14 分时继续，30 分才回到 App：本来 25 分到点，顺延到 29 分
    box.report = { events: [{ id, type: 'resume', at: T0 + 14 * MIN }, { id, type: 'pause', at: T0 + 10 * MIN }] };
    vi.setSystemTime(T0 + 30 * MIN);
    await settleIfDue();
    expect(added()).toHaveLength(1);
    expect(new Date(added()[0].date).getTime()).toBe(T0 + 29 * MIN);
    expect(added()[0].trial).toMatchObject({ pauses: 1, passed: true });
  });

  it('严格模式离开太久：停在离开的那一刻，不算通过', async () => {
    const box = side();
    start(45, { strict: true, rounds: 3 });
    const id = runId();
    box.report = { events: [{ id, type: 'strict', at: T0 + 18 * MIN }], away: [{ id, leaves: 2, ms: 31_000 }] };
    vi.setSystemTime(T0 + 40 * MIN);
    await settleIfDue();
    expect(added()[0].trial).toMatchObject({ sec: 18 * 60, passed: false, strict: true, leaves: 2, awaySec: 31 });
    expect(useTrialStore.getState().result).toMatchObject({ end: 'strict', minutes: 18, leaves: 2 });
    expect(useTrialStore.getState().run).toBeNull();
  });

  it('离开几次按段记；一次没离开也照实写 0', async () => {
    const box = side();
    start(25, { rounds: 2 });
    const id = runId();
    box.report = { away: [{ id, leaves: 0, ms: 0 }] };
    await settleIfDue();
    expect(useTrialStore.getState().run).toMatchObject({ leaves: 0, awayMs: 0 });
    vi.setSystemTime(T0 + 60 * MIN);
    box.report = { away: [{ id, leaves: 0, ms: 0 }, { id: `${id}.2`, leaves: 3, ms: 61_400 }] };
    await settleIfDue();
    expect(added().map((a) => [a.trial?.leaves, a.trial?.awaySec])).toEqual([[0, 0], [3, 61]]);
  });

  it('锁屏上点了「不歇了」「到此为止」', async () => {
    const box = side();
    start(25, { rounds: 3 });
    const id = runId();
    box.report = { events: [{ id: `${id}.1r`, type: 'skip', at: T0 + 26 * MIN }, { id: `${id}.2r`, type: 'stop', at: T0 + 52 * MIN }] };
    vi.setSystemTime(T0 + 120 * MIN);
    await settleIfDue();
    expect(added().map((a) => (new Date(a.date).getTime() - T0) / MIN)).toEqual([25, 51]);
    expect(useTrialStore.getState().run).toBeNull();
  });

  it('到点那条通知上点「歇 5 分钟」：接在这一场后面歇；再点「歇够了」对得上', async () => {
    const box = side();
    start(25);
    const id = runId();
    box.report = { events: [{ id, type: 'rest', at: T0 + 26 * MIN }] };
    vi.setSystemTime(T0 + 27 * MIN);
    await settleIfDue();
    expect(added()).toHaveLength(1);
    expect(useTrialStore.getState().run).toMatchObject({ id: `${id}.r`, phase: 'rest', startedAt: T0 + 26 * MIN, plannedSec: 300 });
    box.report = { events: [{ id: `${id}.r`, type: 'skip', at: T0 + 28 * MIN }] };
    vi.setSystemTime(T0 + 29 * MIN);
    await settleIfDue();
    expect(useTrialStore.getState().run).toBeNull();
    // 冲着别的场来的「歇」不理
    box.report = { events: [{ id: '别的场', type: 'rest', at: T0 + 30 * MIN }] };
    vi.setSystemTime(T0 + 31 * MIN);
    await settleIfDue();
    expect(useTrialStore.getState().run).toBeNull();
  });

  it('取来的时候库还没读完：留着，读完了再补，不丢', async () => {
    const box = side();
    start(45);
    const id = runId();
    const user = world.user;
    world.user = null;
    box.report = { events: [{ id, type: 'finish', at: T0 + 20 * MIN }] };
    vi.setSystemTime(T0 + 21 * MIN);
    await settleIfDue();
    expect(added()).toHaveLength(0);
    world.user = user;
    await settleIfDue();
    expect(added()).toHaveLength(1);
    expect(added()[0].trial).toMatchObject({ sec: 1200, passed: false });
  });
});

describe('字面', () => {
  it('哪些时长是现成的一档', () => {
    expect([25, 45, 60, 90].every(isPresetMinutes)).toBe(true);
    expect(isPresetMinutes(30)).toBe(false);
  });
});
