import { describe, expect, it } from 'vitest';
import type { Activity, AttributeId } from '@/types';
import {
  TRIAL_DAILY_POINT_CAP, TRIAL_STOPWATCH_CAP_MIN, adversityAttrs, clampMinutes, elapsedSec, endsAt, fmtClock, fmtMinutes, isDue, isPaused,
  newFocusRun, newRestRun, outcomeOf, pauseRun, previewReward, progressOf, remainingSec, resumeRun, suggestedRestMin,
  trialDayTotals, trialDescription, trialMinutes, trialOf, trialReward, trialStats, trialTotalsBetween,
} from '@/utils/trial';

const T0 = new Date('2026-12-20T10:00:00').getTime();
const MIN = 60_000;

const run = (minutes: number, over: Partial<Parameters<typeof newFocusRun>[0]> = {}) =>
  newFocusRun({ id: 'r1', mode: 'countdown', minutes, label: '背单词', attribute: 'knowledge', now: T0, ...over });

const zero = { knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0 };
const row = (date: string, sec: number, o: { base?: number; passed?: boolean; attr?: AttributeId; pts?: number; bonus?: number } = {}): Activity => ({
  id: `${date}-${sec}-${Math.random()}`, userId: 'u', date: new Date(date), description: 'x', method: 'local',
  pointsAwarded: { ...zero, ...(o.attr ? { [o.attr]: o.pts ?? o.base ?? 0 } : {}) },
  trial: { id: 'x', sec, plannedMin: Math.round(sec / 60), passed: o.passed ?? true, mode: 'countdown', base: o.base ?? 0, ...(o.bonus ? { bonus: o.bonus } : {}) },
});
const NONE = trialDayTotals([], '2026-12-20');

describe('试炼的钟：按墙上时间走', () => {
  it('开场：约定的分钟夹在 10–180；正计时用上限当约定', () => {
    expect(run(25).plannedSec).toBe(1500);
    expect(run(3).plannedSec).toBe(600);
    expect(run(999).plannedSec).toBe(180 * 60);
    expect(run(25, { mode: 'stopwatch' }).plannedSec).toBe(TRIAL_STOPWATCH_CAP_MIN * 60);
    expect(clampMinutes(Number.NaN)).toBe(25);
  });

  it('标签收拾干净：折行压成空格、去头尾、截 60 字', () => {
    expect(run(25, { label: '  读\n论文  ' }).label).toBe('读 论文');
    expect(run(25, { label: 'a'.repeat(200) }).label).toHaveLength(60);
  });

  it('走了多少 / 还剩多少 / 到没到点', () => {
    const r = run(25);
    expect(elapsedSec(r, T0 + 10 * MIN)).toBe(600);
    expect(remainingSec(r, T0 + 10 * MIN)).toBe(900);
    expect(progressOf(r, T0 + 12.5 * MIN)).toBeCloseTo(0.5);
    expect(isDue(r, T0 + 25 * MIN - 1)).toBe(false);
    expect(isDue(r, T0 + 25 * MIN)).toBe(true);
    // 回来晚了：走过的时间不超过约定
    expect(elapsedSec(r, T0 + 600 * MIN)).toBe(1500);
    expect(remainingSec(r, T0 + 600 * MIN)).toBe(0);
    // 时钟被往回拨：不出负数
    expect(elapsedSec(r, T0 - 5 * MIN)).toBe(0);
  });

  it('暂停把钟冻住，继续之后到点时刻顺延', () => {
    const paused = pauseRun(run(25), T0 + 10 * MIN);
    expect(isPaused(paused)).toBe(true);
    expect(paused.pauses).toBe(1);
    expect(elapsedSec(paused, T0 + 300 * MIN)).toBe(600);
    expect(isDue(paused, T0 + 300 * MIN)).toBe(false);
    expect(endsAt(paused)).toBeNull();
    const resumed = resumeRun(paused, T0 + 40 * MIN);
    expect(isPaused(resumed)).toBe(false);
    expect(resumed.pausedMs).toBe(30 * MIN);
    expect(elapsedSec(resumed, T0 + 45 * MIN)).toBe(900);
    expect(endsAt(resumed)).toBe(T0 + 55 * MIN);
  });

  it('暂停 / 继续点重了不出事；到点之后不能再暂停', () => {
    const p = pauseRun(run(25), T0 + MIN);
    expect(pauseRun(p, T0 + 2 * MIN)).toBe(p);
    const r = run(25);
    expect(resumeRun(r, T0 + MIN)).toBe(r);
    expect(pauseRun(r, T0 + 30 * MIN)).toBe(r);
  });

  it('休息也是一段钟', () => {
    const r = newRestRun('b1', 5, 'guts', T0);
    expect(r.phase).toBe('rest');
    expect(remainingSec(r, T0 + 2 * MIN)).toBe(180);
    expect(newRestRun('b2', 0, 'guts', T0).plannedSec).toBe(60);
  });
});

describe('收掉这一场是什么结果', () => {
  it('守满 = 通过；记在到点那一刻，不是回来的那一刻', () => {
    const o = outcomeOf(run(25), T0 + 300 * MIN);
    expect(o).toEqual({ kind: 'record', sec: 1500, minutes: 25, passed: true, at: T0 + 25 * MIN });
  });

  it('提前收工：够 10 分钟就留记录，但不算通过', () => {
    const o = outcomeOf(run(45), T0 + 20 * MIN);
    expect(o).toEqual({ kind: 'record', sec: 1200, minutes: 20, passed: false, at: T0 + 20 * MIN });
  });

  it('不满 10 分钟：作废', () => {
    expect(outcomeOf(run(25), T0 + 9 * MIN + 59_000)).toEqual({ kind: 'discard', sec: 599 });
  });

  it('暂停中收工：只算暂停前走过的', () => {
    const p = pauseRun(run(45), T0 + 12 * MIN);
    const o = outcomeOf(p, T0 + 500 * MIN);
    expect(o).toMatchObject({ kind: 'record', minutes: 12, passed: false, at: T0 + 500 * MIN });
  });

  it('正计时：满一个番茄算通过；到上限自动收在上限', () => {
    const r = run(0, { mode: 'stopwatch' });
    expect(outcomeOf(r, T0 + 24 * MIN)).toMatchObject({ kind: 'record', minutes: 24, passed: false });
    expect(outcomeOf(r, T0 + 25 * MIN)).toMatchObject({ kind: 'record', minutes: 25, passed: true });
    expect(outcomeOf(r, T0 + 999 * MIN)).toMatchObject({ minutes: TRIAL_STOPWATCH_CAP_MIN, passed: true, at: T0 + TRIAL_STOPWATCH_CAP_MIN * MIN });
  });
});

describe('时长折点：当天累计每满 25 分钟 1 点', () => {
  const reward = (minutes: number, totals = NONE, o: { passed?: boolean; adversity?: boolean; attribute?: AttributeId } = {}) =>
    trialReward({ minutes, passed: o.passed ?? true, adversity: o.adversity ?? false, attribute: o.attribute ?? 'knowledge', totals });

  it('一场一场看', () => {
    expect(reward(25)).toMatchObject({ base: 1, bonus: 0, capped: false, nextIn: 25 });
    expect(reward(45)).toMatchObject({ base: 1, nextIn: 5 });
    expect(reward(60)).toMatchObject({ base: 2, nextIn: 15 });
    expect(reward(90)).toMatchObject({ base: 3, nextIn: 10 });
    expect(reward(15)).toMatchObject({ base: 0, nextIn: 10 });
  });

  it('零头留在当天的账上：拆短了不多拿，也不白丢', () => {
    const after15 = trialDayTotals([row('2026-12-20T09:00:00', 15 * 60, { base: 0 })], '2026-12-20');
    expect(after15).toMatchObject({ minutes: 15, base: 0, sessions: 1 });
    expect(reward(15, after15)).toMatchObject({ base: 1, nextIn: 20 });
    // 45 分钟拿了 1 点、账上留 20 分钟 → 再守 5 分钟… 不够 10 分钟不留记录，所以拿 15 分钟的举例
    const after45 = trialDayTotals([row('2026-12-20T09:00:00', 45 * 60, { base: 1, attr: 'knowledge' })], '2026-12-20');
    expect(reward(15, after45)).toMatchObject({ base: 1, nextIn: 15 });
  });

  it('只数当天的；不是试炼的记录不数', () => {
    const rows: Activity[] = [
      row('2026-12-19T23:50:00', 50 * 60, { base: 2, attr: 'knowledge' }),
      row('2026-12-20T08:00:00', 30 * 60, { base: 1, attr: 'guts' }),
      { id: 'n', userId: 'u', date: new Date('2026-12-20T09:00:00'), description: '跑步', method: 'local', pointsAwarded: { ...zero, guts: 3 } },
    ];
    expect(trialDayTotals(rows, '2026-12-20')).toMatchObject({ minutes: 30, base: 1, sessions: 1, passed: 1 });
  });

  it('每天最多 10 点：过了上限照样记，只是不再出点', () => {
    const nine = trialDayTotals([row('2026-12-20T08:00:00', 225 * 60, { base: 9, attr: 'knowledge' })], '2026-12-20');
    expect(reward(90, nine)).toMatchObject({ base: 1, capped: true, nextIn: null });
    const full = trialDayTotals([row('2026-12-20T08:00:00', 250 * 60, { base: TRIAL_DAILY_POINT_CAP, attr: 'knowledge' })], '2026-12-20');
    expect(reward(60, full)).toMatchObject({ base: 0, capped: true, nextIn: null });
  });

  it('账对不上（记录被删过 / 别的设备改过）：不出负数', () => {
    const odd = trialDayTotals([row('2026-12-20T08:00:00', 10 * 60, { base: 3, attr: 'knowledge' })], '2026-12-20');
    expect(reward(15, odd).base).toBe(0);
  });

  it('逆境加成：在逆流里、守住了、当天这项还没吃过，才 +1；不占上限', () => {
    expect(reward(15, NONE, { adversity: true })).toMatchObject({ base: 0, bonus: 1 });
    expect(reward(25, NONE, { adversity: true, passed: false }).bonus).toBe(0);
    expect(reward(25, NONE, { adversity: false }).bonus).toBe(0);
    const eaten = trialDayTotals([row('2026-12-20T08:00:00', 25 * 60, { base: 1, bonus: 1, attr: 'knowledge', pts: 2 })], '2026-12-20');
    expect(eaten.bonusAttrs).toEqual(['knowledge']);
    expect(reward(25, eaten, { adversity: true }).bonus).toBe(0);
    expect(reward(25, eaten, { adversity: true, attribute: 'charm' }).bonus).toBe(1);
    const full = trialDayTotals([row('2026-12-20T08:00:00', 250 * 60, { base: 10, attr: 'guts' })], '2026-12-20');
    expect(reward(25, full, { adversity: true })).toMatchObject({ base: 0, bonus: 1 });
  });

  it('开场前的预告和结算是同一个算法', () => {
    expect(previewReward(60, true, 'charm', NONE)).toEqual(reward(60, NONE, { adversity: true, attribute: 'charm' }));
  });

  it('每通过 4 场建议歇一次长的', () => {
    expect([1, 2, 3, 4, 5, 8].map(suggestedRestMin)).toEqual([5, 5, 5, 15, 5, 15]);
  });
});

describe('哪几项在逆流里', () => {
  const plain = (date: string, pts: Partial<Record<AttributeId, number>>, category?: Activity['category']): Activity => ({
    id: `${date}-${Math.random()}`, userId: 'u', date: new Date(date), description: 'x', method: 'local',
    pointsAwarded: { ...zero, ...pts }, ...(category ? { category } : {}),
  });
  const TODAY = '2026-12-20';

  it('预警里的原样算', () => {
    expect(adversityAttrs([], ['guts', 'charm'], TODAY)).toEqual(['guts', 'charm']);
    expect(adversityAttrs([], [], TODAY)).toEqual([]);
  });

  it('今早已经被扣过、今天还没补回来的也算（预警不再提它，可它明早接着掉）', () => {
    const rows = [plain('2026-12-20T06:00:00', { kindness: -1 }, 'countercurrent')];
    expect(adversityAttrs(rows, [], TODAY)).toEqual(['kindness']);
    // 和预警里的合在一起，按属性的固定顺序出
    expect(adversityAttrs(rows, ['charm', 'knowledge'], TODAY)).toEqual(['knowledge', 'kindness', 'charm']);
  });

  it('今天已经有增长了：这次逆流被顶回去了，不再算', () => {
    const rows = [
      plain('2026-12-20T06:00:00', { kindness: -1 }, 'countercurrent'),
      plain('2026-12-20T09:00:00', { kindness: 1 }),
    ];
    expect(adversityAttrs(rows, [], TODAY)).toEqual([]);
  });

  it('只看今天的扣减；别的来源（羁绊 / 战斗这些带 category 的）不算增长', () => {
    const rows = [
      plain('2026-12-19T06:00:00', { guts: -1 }, 'countercurrent'),
      plain('2026-12-20T06:00:00', { dexterity: -1 }, 'countercurrent'),
      plain('2026-12-20T08:00:00', { dexterity: 2 }, 'confidant'),
    ];
    expect(adversityAttrs(rows, [], TODAY)).toEqual(['dexterity']);
  });
});

describe('记录上的凭据', () => {
  it('认得出试炼记录；残缺的凭据当没有', () => {
    expect(trialOf(row('2026-12-20T08:00:00', 1500))).not.toBeNull();
    expect(trialMinutes(row('2026-12-20T08:00:00', 1559))).toBe(25);
    expect(trialOf({})).toBeNull();
    expect(trialOf({ trial: { sec: 0 } as never })).toBeNull();
    expect(trialOf({ trial: 'x' as never })).toBeNull();
    expect(trialMinutes({})).toBe(0);
  });

  it('落在记录上的那句话', () => {
    expect(trialDescription('背单词', 25)).toBe('背单词（专注 25 分钟）');
    expect(trialDescription('   ', 45)).toBe('专注（专注 45 分钟）');
  });
});

describe('统计', () => {
  const now = new Date('2026-12-20T21:00:00');
  const rows: Activity[] = [
    row('2026-12-20T09:00:00', 25 * 60, { base: 1, attr: 'knowledge' }),
    row('2026-12-20T10:00:00', 20 * 60, { base: 0, passed: false }),
    row('2026-12-19T10:00:00', 50 * 60, { base: 2, attr: 'guts' }),
    row('2026-12-18T10:00:00', 30 * 60, { base: 1, attr: 'guts' }),
    row('2026-12-16T10:00:00', 30 * 60, { base: 1, attr: 'charm', passed: false }),
    row('2026-12-01T10:00:00', 90 * 60, { base: 3, attr: 'knowledge' }),
  ];

  it('今天 / 最近 7 天 / 累计', () => {
    const s = trialStats(rows, now);
    expect(s).toMatchObject({ todayMin: 45, todayPassed: 1, todaySessions: 2, todayBase: 1, weekMin: 155, weekPassed: 3, totalMin: 245, totalPassed: 4, totalSessions: 6 });
    expect(s.days.map(d => d.minutes)).toEqual([0, 0, 30, 0, 30, 50, 45]);
    expect(s.days[6].key).toBe('2026-12-20');
    expect(s.weekByAttr).toMatchObject({ knowledge: 25, guts: 80, charm: 30, dexterity: 0, kindness: 0 });
  });

  it('连着几天有通过的：今天还没有就从昨天数起', () => {
    expect(trialStats(rows, now).passStreak).toBe(3);
    expect(trialStats(rows.slice(2), now).passStreak).toBe(2);
    expect(trialStats([], now).passStreak).toBe(0);
  });

  it('一段日子里的合计（委托板 / 年终总结）', () => {
    expect(trialTotalsBetween(rows, '2026-12-14', '2026-12-20')).toEqual({ minutes: 155, passed: 3, sessions: 5 });
    expect(trialTotalsBetween(rows, '2026-01-01', '2026-12-31')).toEqual({ minutes: 245, passed: 4, sessions: 6 });
  });
});

describe('字面', () => {
  it('钟面', () => {
    expect(fmtClock(0)).toBe('00:00');
    expect(fmtClock(1499)).toBe('24:59');
    expect(fmtClock(3600)).toBe('1:00:00');
    expect(fmtClock(5400 + 7)).toBe('1:30:07');
    expect(fmtClock(-3)).toBe('00:00');
  });
  it('时长', () => {
    expect(fmtMinutes(45)).toBe('45 分钟');
    expect(fmtMinutes(60)).toBe('1 小时');
    expect(fmtMinutes(80)).toBe('1 小时 20 分');
  });
});
