import { describe, expect, it } from 'vitest';
import type { Activity, AttributeId } from '@/types';
import {
  TRIAL_DAILY_POINT_CAP, TRIAL_NOTIF_BASE, TRIAL_RUN_POINT_CAP, TRIAL_STOPWATCH_CAP_MIN, adversityAttrs, amendedTrial, attrsOf, clampMinutes, clampRounds, cleanAttrs, dueReason, elapsedSec, endsAt,
  fineBlock, fineDescription, fineOnStop, fineRecordId, fmtClock, fmtMinutes, fmtTime, isDue, isGuarding, isPaused, newFocusRun, newRestRun, nextDueAt, outcomeOf, parseTrialSound, pauseExpiresAt, pauseRun, previewReward,
  progressOf, remainingSec, resumeRun, retargetRest, scaledAward, segmentAt, segmentsOf, seriesFocusOf, seriesRestOf, splitAttrs, suggestedRestMin, targetOf, todoTarget,
  trialAttrsOf, trialDayTotals, trialDescription, trialLabelOf, trialLedger, trialMinutes, trialOf, trialPointsOf, trialReward, trialStats, trialTotalsBetween, wrapsUpAt,
  type TrialDayTotals, type TrialRun,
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
const OFF = { tides: [], fine: false };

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
    expect(o).toEqual({ kind: 'record', sec: 1500, minutes: 25, passed: true, at: T0 + 25 * MIN, endedAt: T0 + 25 * MIN });
  });

  it('提前收工：够 10 分钟就留记录，但不算通过', () => {
    const o = outcomeOf(run(45), T0 + 20 * MIN);
    expect(o).toEqual({ kind: 'record', sec: 1200, minutes: 20, passed: false, at: T0 + 20 * MIN, endedAt: T0 + 20 * MIN });
  });

  it('不满 10 分钟：作废', () => {
    expect(outcomeOf(run(25), T0 + 9 * MIN + 59_000)).toEqual({ kind: 'discard', sec: 599 });
  });

  it('暂停中收工：只算暂停前走过的，记在按下暂停的那一刻', () => {
    const p = pauseRun(run(45), T0 + 12 * MIN);
    expect(outcomeOf(p, T0 + 14 * MIN)).toMatchObject({ kind: 'record', minutes: 12, passed: false, at: T0 + 12 * MIN });
    expect(outcomeOf(p, T0 + 500 * MIN)).toMatchObject({ kind: 'record', minutes: 12, passed: false, at: T0 + 12 * MIN });
  });

  it('跨了零点：记在开始那天（压在那天的最后一秒），停在几点照实留着', () => {
    const late = new Date('2026-12-20T23:50:00').getTime();
    const o = outcomeOf(run(25, { now: late }), late + 600 * MIN);
    expect(o).toMatchObject({ kind: 'record', passed: true, endedAt: late + 25 * MIN, at: new Date('2026-12-20T23:59:59').getTime() });
    // 正好在零点前收工的不动它
    expect(outcomeOf(run(10, { now: late - 5 * MIN }), late + 60 * MIN)).toMatchObject({ at: late + 5 * MIN });
    // 23:59:59.5 才开的：不会落到开始之前去
    const edge = new Date('2026-12-20T23:59:59.500').getTime();
    expect(outcomeOf(run(25, { now: edge }), edge + 60 * MIN)).toMatchObject({ at: edge });
  });

  it('正计时：满一个番茄算通过；到上限自动收在上限', () => {
    const r = run(0, { mode: 'stopwatch' });
    expect(outcomeOf(r, T0 + 24 * MIN)).toMatchObject({ kind: 'record', minutes: 24, passed: false });
    expect(outcomeOf(r, T0 + 25 * MIN)).toMatchObject({ kind: 'record', minutes: 25, passed: true });
    expect(outcomeOf(r, T0 + 999 * MIN)).toMatchObject({ minutes: TRIAL_STOPWATCH_CAP_MIN, passed: true, at: T0 + TRIAL_STOPWATCH_CAP_MIN * MIN });
  });
});

describe('时长折点：当天累计每满 25 分钟 1 点', () => {
  const reward = (minutes: number, totals = NONE, o: { passed?: boolean; adversity?: boolean; attribute?: AttributeId } = {}) => {
    const attribute = o.attribute ?? 'knowledge';
    return trialReward({ minutes, passed: o.passed ?? true, attrs: [attribute], tides: o.adversity ? [attribute] : [], totals });
  };

  it('一场一场看', () => {
    expect(reward(25)).toEqual({ points: { knowledge: 1 }, base: 1, bonus: 0, bonusAttrs: [], units: 1, capped: null, nextIn: 25 });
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
    expect(reward(90, nine)).toMatchObject({ base: 1, capped: 'day', nextIn: null });
    const full = trialDayTotals([row('2026-12-20T08:00:00', 250 * 60, { base: TRIAL_DAILY_POINT_CAP, attr: 'knowledge' })], '2026-12-20');
    expect(reward(60, full)).toMatchObject({ base: 0, points: {}, capped: 'day', nextIn: null });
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
    const r = reward(60, NONE, { adversity: true, attribute: 'charm' });
    expect(previewReward({ minutes: 60, attrs: ['charm'], tides: ['charm'], totals: NONE })).toEqual({ points: r.points, total: r.base + r.bonus, bonus: r.bonus, nextIn: r.nextIn });
  });

  it('一场最多 4 点：再长也到这为止，逆流加成算在里头；碰到的是一场的顶、不是今天的顶', () => {
    expect(reward(100)).toMatchObject({ base: 4, capped: null, nextIn: 25 });
    expect(reward(180)).toMatchObject({ base: 4, units: 7, capped: 'run', nextIn: 20 });
    expect(reward(75, NONE, { adversity: true })).toMatchObject({ base: 3, bonus: 1, capped: null });
    expect(reward(100, NONE, { adversity: true })).toMatchObject({ base: 3, bonus: 1, capped: 'run' });
    // 没进到点数里的那几个番茄已经折掉了：下一场不会再冒出来
    const after = trialDayTotals([{ ...row('2026-12-20T08:00:00', 180 * 60, { attr: 'knowledge', pts: 4 }), trial: { ...row('2026-12-20T08:00:00', 180 * 60).trial!, base: 4, units: 7 } }], '2026-12-20');
    expect(after).toMatchObject({ minutes: 180, units: 7, base: 4 });
    expect(reward(15, after)).toMatchObject({ base: 0, nextIn: 5 });
    expect(reward(25, after)).toMatchObject({ base: 1, nextIn: 20 });
  });

  it('往短了改：时长、点数、通过与否一起退，只退不进', () => {
    const t = { id: 'x', sec: 120 * 60, plannedMin: 0, passed: true, mode: 'stopwatch' as const, base: 4 };
    const day = { minutes: 120, units: 4 };
    const one: AttributeId[] = ['knowledge'];
    expect(amendedTrial(t, 60, day, one)).toEqual({ minutes: 60, sec: 3600, units: 2, points: { knowledge: 2 }, base: 2, bonus: 0, bonusAttrs: [], passed: true });
    expect(amendedTrial(t, 20, day, one)).toMatchObject({ minutes: 20, base: 0, passed: false }); // 不满一个番茄：不算通过
    expect(amendedTrial(t, 3, day, one).minutes).toBe(10); // 最短 10 分钟，再短就该删掉这一条
    expect(amendedTrial(t, 200, day, one)).toMatchObject({ minutes: 120, base: 4, passed: true }); // 往长了改：不动
    expect(amendedTrial(t, Number.NaN, day, one).minutes).toBe(120);
    // 倒计时：没到约定的就不算通过，逆境那 1 点也退
    const c = { id: 'y', sec: 45 * 60, plannedMin: 45, passed: true, mode: 'countdown' as const, base: 1, bonus: 1 };
    expect(amendedTrial(c, 30, { minutes: 45, units: 1 }, one)).toMatchObject({ points: { knowledge: 1 }, base: 1, bonus: 0, bonusAttrs: [], passed: false });
  });

  it('往短了改：按改完之后当天一共该有几点来退，后来又开过几场也不会多退', () => {
    // 这一场 60 分钟拿了 2 点，之后又一场 40 分钟拿了 2 点（合计 100 分钟 4 点）；这一场改成 35 分钟 → 当天 75 分钟该 3 点，退 1
    const t = { id: 'x', sec: 60 * 60, plannedMin: 60, passed: true, mode: 'countdown' as const, base: 2 };
    expect(amendedTrial(t, 35, { minutes: 100, units: 4 }, ['knowledge']).base).toBe(1);
    // 早就过了每日上限的：改短一点还在上限之上，一点不退
    expect(amendedTrial(t, 50, { minutes: 400, units: 10 }, ['knowledge']).base).toBe(2);
    // 要退的比这一场拿的还多（别的场次账就不对）：退到 0 为止
    expect(amendedTrial(t, 10, { minutes: 60, units: 9 }, ['knowledge']).base).toBe(0);
  });

  it('往短了改：碰过一场 4 点那个顶的，改完还在顶上就一点不退', () => {
    const t = { id: 'x', sec: 180 * 60, plannedMin: 180, passed: true, mode: 'countdown' as const, base: 4, units: 7 };
    const day = { minutes: 180, units: 7 };
    expect(amendedTrial(t, 120, day, ['knowledge'])).toMatchObject({ units: 4, base: 4 });
    expect(amendedTrial(t, 80, day, ['knowledge'])).toMatchObject({ units: 3, base: 3 });
  });

  it('实际记上去的点按比例退：塔罗翻倍过的也跟着翻倍地退', () => {
    expect(scaledAward(8, 4, 2)).toBe(4);
    expect(scaledAward(5, 4, 2)).toBe(3); // 面具 +1 过的：5 × 2/4 = 2.5 → 3
    expect(scaledAward(4, 4, 0)).toBe(0);
    expect(scaledAward(1, 4, 2)).toBe(1); // 星象打了折的：不会退成比现在还多
    expect(scaledAward(0, 4, 2)).toBe(0);
    expect(scaledAward(3, 0, 0)).toBe(0);
  });

  it('每通过 4 场建议歇一次长的', () => {
    expect([1, 2, 3, 4, 5, 8].map(suggestedRestMin)).toEqual([5, 5, 5, 15, 5, 15]);
  });
});

describe('一场记在几项上', () => {
  const THREE: AttributeId[] = ['knowledge', 'guts', 'charm'];
  const give = (minutes: number, attrs: AttributeId[], o: { tides?: AttributeId[]; totals?: TrialDayTotals; passed?: boolean } = {}) =>
    trialReward({ minutes, passed: o.passed ?? true, attrs, tides: o.tides ?? [], totals: o.totals ?? NONE });
  const saved = (minutes: number, attrs: AttributeId[], r: ReturnType<typeof give>, passed = true): Activity => ({
    ...row('2026-12-20T08:00:00', minutes * 60), pointsAwarded: { ...zero, ...r.points },
    trial: { id: 'x', sec: minutes * 60, plannedMin: minutes, passed, mode: 'countdown', attr: attrs[0], ...trialLedger(r, attrs) },
  });

  it('最多三项：不认识的、重样的、多出来的去掉，先后不变；只有一项的不多写', () => {
    expect(cleanAttrs(['charm', 'luck', 'charm', 'guts', null, 'kindness', 'dexterity'])).toEqual(['charm', 'guts', 'kindness']);
    expect(attrsOf({ attribute: 'guts', more: ['guts', 'charm'] })).toEqual(['guts', 'charm']);
    expect(splitAttrs(['guts'])).toEqual({ attribute: 'guts' });
    expect(splitAttrs(THREE)).toEqual({ attribute: 'knowledge', more: ['guts', 'charm'] });
    expect(targetOf({ label: 'x', attribute: 'guts', more: [] })).toEqual({ label: 'x', attribute: 'guts' });
    expect(run(25, { more: ['guts', 'charm', 'kindness'] }).more).toEqual(['guts', 'charm']);
    // 歇完接上的下一场、歇着换一件，都带着走
    const r = seriesRestOf(run(25, { rounds: 2, more: ['guts'] }), T0) as TrialRun;
    expect(seriesFocusOf(r, T0, OFF)?.more).toEqual(['guts']);
    expect('more' in retargetRest(r, { label: '别的', attribute: 'charm' })).toBe(false);
  });

  it('一个番茄每一项各 1 点；加起来到 4 点为止，分不匀先给先选的', () => {
    expect(give(25, THREE)).toMatchObject({ points: { knowledge: 1, guts: 1, charm: 1 }, base: 3, units: 1, capped: null, nextIn: 25 });
    expect(give(50, THREE)).toMatchObject({ points: { knowledge: 2, guts: 1, charm: 1 }, base: 4, units: 2, capped: 'run' });
    expect(give(180, THREE)).toMatchObject({ base: 4, units: 7, capped: 'run' });
    expect(give(50, ['guts', 'charm'])).toMatchObject({ points: { guts: 2, charm: 2 }, base: 4, capped: null });
    expect(give(20, THREE)).toMatchObject({ points: {}, base: 0, units: 0, capped: null, nextIn: 5 });
  });

  it('逆流加成也占那 4 点：每一项各看各的，装不下的那几项今天还能再来', () => {
    expect(give(25, ['guts', 'charm'], { tides: ['guts', 'charm'] })).toMatchObject({ points: { guts: 2, charm: 2 }, base: 2, bonus: 2, bonusAttrs: ['guts', 'charm'] });
    const r = give(25, THREE, { tides: THREE });
    expect(r).toMatchObject({ points: { knowledge: 2, guts: 1, charm: 1 }, base: 3, bonus: 1, bonusAttrs: ['knowledge'], capped: 'run' });
    const totals = trialDayTotals([saved(25, THREE, r)], '2026-12-20');
    expect(totals).toMatchObject({ units: 1, base: 3, bonusAttrs: ['knowledge'] });
    expect(give(25, THREE, { tides: THREE, totals })).toMatchObject({ bonus: 1, bonusAttrs: ['guts'] });
    expect(give(25, THREE, { tides: THREE, passed: false })).toMatchObject({ base: 3, bonus: 0 });
  });

  it('一天 10 点是各项加起来的：三项的话差不多四场就满了', () => {
    const rows: Activity[] = [];
    const got: number[] = [];
    for (let n = 0; n < 5; n++) {
      const r = give(25, THREE, { totals: trialDayTotals(rows, '2026-12-20') });
      got.push(r.base);
      rows.push(saved(25, THREE, r));
      if (n === 3) expect(r).toMatchObject({ points: { knowledge: 1 }, capped: 'day', nextIn: null });
    }
    expect(got).toEqual([3, 3, 3, 1, 0]);
    expect(trialDayTotals(rows, '2026-12-20')).toMatchObject({ minutes: 125, units: 5, base: 10 });
  });

  it('连着几场的预告：每一场各有各的 4 点，逆流加成只算一回，今天的 10 点照样管着', () => {
    const pre = (minutes: number, rounds: number, attrs: AttributeId[], tides: AttributeId[] = []) => previewReward({ minutes, rounds, attrs, tides, totals: NONE });
    expect(pre(25, 3, ['guts'], ['guts'])).toMatchObject({ points: { guts: 4 }, total: 4, bonus: 1 });
    expect(pre(50, 2, THREE)).toMatchObject({ points: { knowledge: 4, guts: 2, charm: 2 }, total: 8 });
    expect(pre(25, 4, THREE)).toMatchObject({ points: { knowledge: 4, guts: 3, charm: 3 }, total: 10, nextIn: null });
    expect(NONE).toMatchObject({ minutes: 0, units: 0, base: 0, bonusAttrs: [] }); // 预告只是算算，不动当天的账
  });

  it('凭据上怎么写：能推出来的不写，只记一项的和以前一模一样', () => {
    expect(trialLedger(give(25, ['guts']), ['guts'])).toEqual({ base: 1 });
    expect(trialLedger(give(25, ['guts'], { tides: ['guts'] }), ['guts'])).toEqual({ base: 1, bonus: 1 });
    expect(trialLedger(give(180, ['guts']), ['guts'])).toEqual({ base: 4, units: 7 });
    expect(trialLedger(give(25, THREE), THREE)).toEqual({ base: 3, units: 1, attrs: THREE });
    expect(trialLedger(give(25, ['guts', 'charm'], { tides: ['charm'] }), ['guts', 'charm'])).toEqual({ base: 2, bonus: 1, units: 1, attrs: ['guts', 'charm'], bonusAttrs: ['charm'] });
  });

  it('原来各项拿了几点，从凭据上一样推得回来', () => {
    for (const [minutes, attrs, tides] of [[25, THREE, []], [50, THREE, ['charm']], [60, ['guts', 'charm'], ['charm']], [90, ['guts'], ['guts']], [180, ['guts'], []]] as Array<[number, AttributeId[], AttributeId[]]>) {
      const r = give(minutes, attrs, { tides });
      expect(trialPointsOf(saved(minutes, attrs, r).trial!, attrs)).toEqual(r.points);
    }
  });

  it('往短了改：按新的番茄数重新分，多出来的那几项各退各的', () => {
    const r = give(50, THREE);
    const t = saved(50, THREE, r).trial!;
    expect(amendedTrial(t, 30, { minutes: 50, units: 2 }, THREE)).toMatchObject({ points: { knowledge: 1, guts: 1, charm: 1 }, base: 3, units: 1, passed: false });
    expect(amendedTrial(t, 15, { minutes: 50, units: 2 }, THREE)).toMatchObject({ points: {}, base: 0, units: 0 });
  });

  it('统计：记在几项上的，每一项都算这么久', () => {
    const s = trialStats([saved(25, THREE, give(25, THREE))], new Date('2026-12-20T21:00:00'));
    expect(s.weekMin).toBe(25);
    expect(s.weekByAttr).toMatchObject({ knowledge: 25, guts: 25, charm: 25, kindness: 0 });
  });
});

describe('没走满扣 1 点', () => {
  const DAY = '2026-12-20';
  const loss = (date: string, category: 'trial_fine' | 'countercurrent', attr: AttributeId): Activity => ({
    id: `${date}-${category}-${attr}`, userId: 'u', date: new Date(date), description: 'x', method: 'local', category, pointsAwarded: { ...zero, [attr]: -1 },
  });
  const ask = (activities: Activity[], attr: AttributeId = 'knowledge', points = 5) => fineBlock({ attr, points, activities, dayKey: DAY });

  it('只管倒计时；带在这一场身上，歇完接的下一场看那时候开没开着', () => {
    expect(run(25, { fine: true }).fine).toBe(true);
    expect('fine' in run(25)).toBe(false);
    expect('fine' in run(25, { fine: true, mode: 'stopwatch' })).toBe(false);
    const rest = seriesRestOf(run(25, { fine: true, rounds: 2 }), T0) as TrialRun;
    expect(seriesFocusOf(rest, T0, { tides: [], fine: true })?.fine).toBe(true);
    expect('fine' in (seriesFocusOf(rest, T0, OFF) as TrialRun)).toBe(false);
  });

  it('头 1 分钟反悔不扣；走满不扣；停着的时候收也算没走满；歇着不算', () => {
    const r = run(25, { fine: true, rounds: 2 });
    expect(fineOnStop(r, T0 + 59_000)).toBe(false);
    expect(fineOnStop(r, T0 + 60_000)).toBe(true);
    expect(fineOnStop(r, T0 + 25 * MIN - 1000)).toBe(true);
    expect(fineOnStop(r, T0 + 25 * MIN)).toBe(false);
    expect(fineOnStop(pauseRun(r, T0 + 5 * MIN), T0 + 9 * MIN)).toBe(true);
    // 开了 30 秒就停在那儿：真走过的不到 1 分钟，还算反悔
    expect(fineOnStop(pauseRun(r, T0 + 30_000), T0 + 9 * MIN)).toBe(false);
    expect(fineOnStop(run(25), T0 + 5 * MIN)).toBe(false);
    expect(fineOnStop(seriesRestOf(r, T0) as TrialRun, T0 + 5 * MIN)).toBe(false);
  });

  it('扣不着的三种：已经是 0、今天扣满 2 点、逆流今天扣过这一项', () => {
    expect(ask([])).toBeNull();
    expect(ask([], 'knowledge', 0)).toBe('zero');
    const one = [loss('2026-12-20T09:00:00', 'trial_fine', 'guts')];
    expect(ask(one)).toBeNull();
    expect(ask([...one, loss('2026-12-20T10:00:00', 'trial_fine', 'knowledge')])).toBe('max');
    expect(ask([loss('2026-12-20T06:00:00', 'countercurrent', 'knowledge')])).toBe('tide');
    expect(ask([loss('2026-12-20T06:00:00', 'countercurrent', 'guts')])).toBeNull();
    // 昨天的不算
    expect(ask([loss('2026-12-19T09:00:00', 'trial_fine', 'guts'), loss('2026-12-19T10:00:00', 'trial_fine', 'guts'), loss('2026-12-19T06:00:00', 'countercurrent', 'knowledge')])).toBeNull();
  });

  it('那条记录：id 从这一场推出来，字里写清约好多久、走了多久', () => {
    expect(fineRecordId('r1.2')).toBe('r1.2.fine');
    expect(fineDescription('知识', '背单词', { plannedMin: 45, doneMin: 12 })).toBe('试炼没走满 知识 -1（背单词：约好 45 分钟，走了 12 分钟）');
    expect(fineDescription('知识', ' ', { plannedMin: 45, doneMin: 12 })).toContain('（专注：');
  });
});

describe('拿一件任务来试炼', () => {
  const deal = { id: 'big', title: '毕业论文', attribute: 'knowledge' as AttributeId };
  it('普通任务就是它自己；大事件带着那一步，步骤没写属性就跟着大事件', () => {
    expect(todoTarget(deal)).toEqual({ label: '毕业论文', attribute: 'knowledge', todoId: 'big' });
    expect(todoTarget(deal, null)).toEqual({ label: '毕业论文', attribute: 'knowledge', todoId: 'big' });
    expect(todoTarget(deal, { id: 's1', title: '查资料' })).toEqual({ label: '毕业论文：查资料', attribute: 'knowledge', todoId: 'big', stepId: 's1' });
    expect(todoTarget(deal, { id: 's2', title: '约导师', attribute: 'guts' }).attribute).toBe('guts');
  });
  it('任务带着副奖励：那几项也一起记；大事件的一步只记它自己的', () => {
    const extra = { ...deal, extraBoosts: [{ attribute: 'guts' as AttributeId, points: 1 }, { attribute: 'charm' as AttributeId, points: 2 }] };
    expect(todoTarget(extra)).toEqual({ label: '毕业论文', attribute: 'knowledge', more: ['guts', 'charm'], todoId: 'big' });
    expect('more' in todoTarget(extra, { id: 's1', title: '查资料' })).toBe(false);
  });
});

describe('停太久了就收', () => {
  it('暂停满 15 分钟到头；没到之前不催', () => {
    const p = pauseRun(run(45), T0 + 12 * MIN);
    expect(pauseExpiresAt(p)).toBe(T0 + 27 * MIN);
    expect(nextDueAt(p)).toBe(T0 + 27 * MIN);
    expect(dueReason(p, T0 + 27 * MIN - 1)).toBeNull();
    expect(dueReason(p, T0 + 27 * MIN)).toBe('pause');
    expect(pauseExpiresAt(run(45))).toBeNull();
    expect(nextDueAt(run(45))).toBe(T0 + 45 * MIN);
    expect(dueReason(run(45), T0 + 45 * MIN)).toBe('end');
  });
});

describe('连着的一轮', () => {
  const series = (rounds: number, over: Partial<Parameters<typeof newFocusRun>[0]> = {}) => run(25, { rounds, todoId: 't1', stepId: 's1', strict: true, ...over });

  it('场数夹在 1–4；只有一场就没有「一轮」；正计时轮不起来', () => {
    expect([0, 1, 3, 9, Number.NaN].map(clampRounds)).toEqual([1, 1, 3, 4, 1]);
    expect(series(1).series).toBeUndefined();
    expect(series(3, { mode: 'stopwatch' }).series).toBeUndefined();
    expect(series(3, { mode: 'stopwatch' }).strict).toBeUndefined();
    expect(series(3).series).toEqual({ id: 'r1', index: 1, total: 3, minutes: 25, before: 0 });
  });

  it('守完→歇→下一场：做什么、记在哪、严格都带着走；最后一场之后没有了', () => {
    const f1 = series(2);
    const r1 = seriesRestOf(f1, T0 + 25 * MIN) as TrialRun;
    expect(r1).toMatchObject({ id: 'r1.1r', phase: 'rest', label: '背单词', todoId: 't1', stepId: 's1', plannedSec: 300, startedAt: T0 + 25 * MIN, strict: true });
    expect(r1.series?.index).toBe(1);
    const f2 = seriesFocusOf(r1, T0 + 30 * MIN, { tides: ['guts', 'knowledge'], fine: false }) as TrialRun;
    expect(f2).toMatchObject({ id: 'r1.2', phase: 'focus', mode: 'countdown', plannedSec: 1500, startedAt: T0 + 30 * MIN, tides: ['knowledge'], strict: true, pauses: 0, pausedMs: 0 });
    expect(f2.series?.index).toBe(2);
    expect(seriesRestOf(f2, 0)).toBeNull();
    expect(seriesRestOf(run(25), 0)).toBeNull();
    expect(seriesFocusOf(f1, 0, OFF)).toBeNull();
    expect(seriesFocusOf(newRestRun('b', 5, 'guts', T0), 0, OFF)).toBeNull();
  });

  it('往后每一段几点到几点：和一段段推出来的是同一张表', () => {
    const f1 = series(3);
    const segs = segmentsOf(f1);
    expect(segs.map((s) => [s.phase, s.index, (s.startsAt - T0) / MIN, (s.endsAt - T0) / MIN])).toEqual([
      ['focus', 1, 0, 25], ['rest', 1, 25, 30], ['focus', 2, 30, 55], ['rest', 2, 55, 60], ['focus', 3, 60, 85],
    ]);
    // 一段段推
    let cur: TrialRun | null = f1;
    const walked: string[] = [];
    while (cur) {
      walked.push(cur.id);
      const end = endsAt(cur) as number;
      cur = cur.phase === 'focus' ? seriesRestOf(cur, end) : seriesFocusOf(cur, end, OFF);
    }
    expect(segs.map((s) => s.id)).toEqual(walked);
    expect(wrapsUpAt(f1)).toBe(T0 + 85 * MIN);
    // 从中间那段歇着的往后看，也是同一张表的后半截
    const rest = seriesRestOf(f1, T0 + 25 * MIN) as TrialRun;
    expect(segmentsOf(rest)).toEqual(segs.slice(1));
    expect(segmentsOf(run(25))).toHaveLength(1);
    expect(segmentsOf(pauseRun(f1, T0 + MIN))).toEqual([]);
    expect(wrapsUpAt(pauseRun(f1, T0 + MIN))).toBeNull();
  });

  it('那天前面已经通过 2 场：这一轮第 2 场之后歇长的', () => {
    const segs = segmentsOf(series(4, { before: 2 }));
    expect(segs.filter((s) => s.phase === 'rest').map((s) => (s.endsAt - s.startsAt) / MIN)).toEqual([5, 15, 5]);
  });

  it('此刻该在哪一段：回来晚了也认得出', () => {
    const f1 = series(2);
    expect(segmentAt(f1, T0 + 10 * MIN)?.id).toBe('r1');
    expect(segmentAt(f1, T0 + 27 * MIN)).toMatchObject({ phase: 'rest', index: 1 });
    expect(segmentAt(f1, T0 + 40 * MIN)).toMatchObject({ phase: 'focus', index: 2 });
    expect(segmentAt(f1, T0 + 999 * MIN)).toBeNull();
  });

  it('歇着的时候换一件：只换做什么，旧任务的牵连一并去掉', () => {
    const rest = seriesRestOf(series(2), T0) as TrialRun;
    const next = retargetRest(rest, { label: ' 练琴 ', attribute: 'charm' });
    expect(next).toMatchObject({ id: rest.id, label: '练琴', attribute: 'charm', series: rest.series, startedAt: T0 });
    expect('todoId' in next || 'stepId' in next).toBe(false);
    expect(retargetRest(run(25), { label: '别的', attribute: 'charm' }).label).toBe('背单词');
  });

  it('人还在一场里：在试炼、或者一轮里正歇着；单独歇的不算', () => {
    expect(isGuarding(null)).toBe(false);
    expect(isGuarding(run(25))).toBe(true);
    expect(isGuarding(seriesRestOf(series(2), T0))).toBe(true);
    expect(isGuarding(newRestRun('b', 5, 'guts', T0))).toBe(false);
  });
});

describe('音律存着的那个选择', () => {
  it('认不出就当没选', () => {
    expect(parseTrialSound({ kind: 'noise', id: 'rain' })).toEqual({ kind: 'noise', id: 'rain' });
    expect(parseTrialSound({ kind: 'music', id: 'bgm_1' })).toEqual({ kind: 'music', id: 'bgm_1' });
    for (const bad of [null, 'rain', {}, { kind: 'noise', id: 'thunder' }, { kind: 'noise' }, { kind: 'tv', id: 'x' }, { kind: 'music', id: '' }]) expect(parseTrialSound(bad)).toBeNull();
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

  it('只看今天的扣减；哪种记录给的点都算长（同伴 / 战场 / 大事的小步……）', () => {
    const rows = [
      plain('2026-12-19T06:00:00', { guts: -1 }, 'countercurrent'),
      plain('2026-12-20T06:00:00', { dexterity: -1 }, 'countercurrent'),
      plain('2026-12-20T06:00:01', { charm: -1 }, 'countercurrent'),
      plain('2026-12-20T08:00:00', { dexterity: 2 }, 'confidant'),
    ];
    expect(adversityAttrs(rows, [], TODAY)).toEqual(['charm']);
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

  it('记在哪几项：凭据上写了就用它；老记录从加点里认', () => {
    const silent = row('2026-12-20T08:00:00', 1200);
    const named = (o: Partial<NonNullable<Activity['trial']>>) => trialAttrsOf({ ...silent, trial: { ...silent.trial!, ...o } });
    expect(trialAttrsOf(silent)).toEqual([]);
    expect(named({ attr: 'guts' })).toEqual(['guts']);
    expect(named({ attr: 'luck' as never })).toEqual([]);
    expect(named({ attr: 'charm', attrs: ['charm', 'guts', 'luck' as never] })).toEqual(['charm', 'guts']);
    expect(trialAttrsOf(row('2026-12-20T08:00:00', 1500, { base: 1, attr: 'charm' }))).toEqual(['charm']);
  });

  it('「做什么」那几个字：把落款的时长去掉', () => {
    expect(trialLabelOf({ description: '背单词（专注 25 分钟）' })).toBe('背单词');
    expect(trialLabelOf({ description: '写周报（二稿）（专注 1 小时 30 分）' })).toBe('写周报（二稿）');
    expect(trialLabelOf({ description: '用户改过的话' })).toBe('用户改过的话');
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
  it('几点', () => {
    expect(fmtTime(new Date('2026-12-20T09:06:59').getTime())).toBe('09:06');
  });
  it('一场的上限', () => {
    expect(TRIAL_RUN_POINT_CAP).toBe(4);
  });
  it('通知号段：避开安卓常驻服务自己那条（45000）', () => {
    expect(TRIAL_NOTIF_BASE).toBe(46000);
  });
  it('时长', () => {
    expect(fmtMinutes(45)).toBe('45 分钟');
    expect(fmtMinutes(60)).toBe('1 小时');
    expect(fmtMinutes(80)).toBe('1 小时 20 分');
  });
});
