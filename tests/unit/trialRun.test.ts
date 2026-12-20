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
        getCountercurrentWarnings: () => world.warnings,
        setCurrentPage: (p: string) => { world.page = p; },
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
  __resetTrialForTest, clearTrialResult, currentAdversity, endNotifText, finishTrial, hydrateTrial, isPresetMinutes, openTrialWith,
  parseStoredRun, pauseTrial, resumeTrial, settleIfDue, startRest, startTrial, useTrialStore,
} from '@/utils/trialRun';

const MIN = 60_000;
const T0 = new Date('2026-12-20T10:00:00').getTime();
const added = () => world.added as Activity[];
const stored = () => parseStoredRun(localStorage.getItem('velvet:trial:run'));
const start = (minutes: number, over: Partial<{ label: string; attribute: AttributeId; mode: 'countdown' | 'stopwatch'; todoId: string }> = {}) =>
  startTrial({ mode: 'countdown', minutes, label: '背单词', attribute: 'knowledge', ...over });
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
  world.rows = []; world.added = []; world.user = { id: 'u' }; world.warnings = []; world.page = ''; world.dieAfterWrite = false;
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

  it('开场时这项属性在逆流里：这一场带着逆境标', () => {
    world.warnings = ['guts'];
    expect(currentAdversity()).toEqual(['guts']);
    start(25, { attribute: 'guts' });
    expect(useTrialStore.getState().run?.adversity).toBe(true);
    expect(stored()?.adversity).toBe(true);
  });

  it('休息中可以直接开下一场；试炼中不能歇', async () => {
    expect(startRest(5)).toBe(true);
    expect(useTrialStore.getState().run?.phase).toBe('rest');
    expect(start(25)).toBe(true);
    expect(useTrialStore.getState().run?.phase).toBe('focus');
    expect(startRest(5)).toBe(false);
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
    expect(a.trial).toEqual({ id, sec: 1500, plannedMin: 25, passed: true, mode: 'countdown', base: 1 });
    const s = useTrialStore.getState();
    expect(s.run).toBeNull();
    expect(stored()).toBeNull();
    expect(s.result).toMatchObject({ kind: 'record', passed: true, minutes: 25, base: 1, bonus: 0, auto: true, nextIn: 25, passedThatDay: 1, gained: { knowledge: 1 } });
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

  it('暂停的时候不会到点；继续之后顺延', async () => {
    start(25);
    await tick(10 * MIN);
    pauseTrial();
    expect(stored()?.pausedAt).toBe(T0 + 10 * MIN);
    await tick(60 * MIN);
    expect(added()).toHaveLength(0);
    resumeTrial();
    await tick(14 * MIN);
    expect(added()).toHaveLength(0);
    await tick(MIN + 500);
    expect(added()).toHaveLength(1);
    expect(added()[0].trial).toMatchObject({ sec: 1500, passed: true, pauses: 1 });
    expect(new Date(added()[0].date).getTime()).toBe(T0 + 85 * MIN);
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
    expect(useTrialStore.getState().result).toMatchObject({ kind: 'record', passed: false, auto: false, nextIn: 5, passedThatDay: 0 });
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
    openTrialWith({ label: '写周报', attribute: 'dexterity', todoId: 't1' });
    expect(world.page).toBe('trial');
    expect(useTrialStore.getState().draft).toEqual({ label: '写周报', attribute: 'dexterity', todoId: 't1' });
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
    expect(parseStoredRun(JSON.stringify({ ...good, pausedAt: 5, adversity: true, todoId: 't' }))).toEqual({ ...good, pausedAt: 5, adversity: true, todoId: 't' });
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
  it('多余的字段丢掉，标签截到 60 字', () => {
    const r = parseStoredRun(JSON.stringify({ ...good, label: 'a'.repeat(100), evil: true, pauses: 2.9 }));
    expect(r?.label).toHaveLength(60);
    expect(r?.pauses).toBe(2);
    expect(r && 'evil' in r).toBe(false);
  });
});

describe('字面', () => {
  it('到点提醒', () => {
    expect(endNotifText({ phase: 'focus', mode: 'countdown', label: '背单词', plannedSec: 1500 })).toEqual({ title: '试炼通过', body: '「背单词」的 25 分钟守住了。回来领这一笔。' });
    expect(endNotifText({ phase: 'focus', mode: 'countdown', label: ' ', plannedSec: 5400 }).body).toBe('这一场的 1 小时 30 分守住了。回来领这一笔。');
    expect(endNotifText({ phase: 'focus', mode: 'stopwatch', label: '写作', plannedSec: 7200 }).title).toBe('试炼收工');
    expect(endNotifText({ phase: 'rest', mode: 'countdown', label: '', plannedSec: 300 }).title).toBe('休息结束');
  });
  it('哪些时长是现成的一档', () => {
    expect([15, 25, 45, 60, 90].every(isPresetMinutes)).toBe(true);
    expect(isPresetMinutes(30)).toBe(false);
  });
});
