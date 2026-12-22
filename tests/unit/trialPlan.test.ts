import { describe, expect, it } from 'vitest';
import type { Activity, AttributeId } from '@/types';
import { newFocusRun, newRestRun, pauseRun, resumeRun, seriesRestOf, type TrialRun } from '@/utils/trial';
import { buildTrialPlan, fillPlanText, trialNotifs } from '@/utils/trialPlan';
import type { TrialPlan } from '@/utils/trialNative';
import { attrsToDecay } from '@/utils/countercurrent';
import { prepDrawCount, prepExtraFromTrials, prepTrialDays } from '@/battle/preparation';

const T0 = new Date('2026-12-20T09:21:00').getTime();
const MIN = 60_000;
const NAMES: Record<AttributeId, string> = { knowledge: '知识', guts: '胆量', dexterity: '灵巧', kindness: '温柔', charm: '魅力' };
const nameOf = (id: AttributeId) => NAMES[id];
const run = (over: Partial<Parameters<typeof newFocusRun>[0]> = {}): TrialRun =>
  newFocusRun({ id: 'r', mode: 'countdown', minutes: 25, label: '写周报', attribute: 'kindness', now: T0, ...over });

/** 空位都填上之后，每一段说的是什么 */
const said = (p: TrialPlan) => p.segments.map((s, i) => {
  const v = { end: s.endsAt, next: p.segments[i + 1]?.endsAt };
  return [s.phase, s.title, fillPlanText(s.text, v), s.doneTitle, fillPlanText(s.doneText, v)];
});

describe('往后要响的每一声', () => {
  it('单独一场：走着写几点到点，走完说通过', () => {
    const p = buildTrialPlan(run(), nameOf);
    expect(p).toMatchObject({ countUp: false, extras: [] });
    expect(p.strict).toBeUndefined();
    expect(p.pausedAt).toBeUndefined();
    expect(p.segments).toEqual([{
      id: 'r', phase: 'focus', ms: 25 * MIN, endsAt: T0 + 25 * MIN, title: '写周报', text: '{end} 到点 · 温柔',
      doneTitle: '试炼通过：写周报', doneText: '25 分钟到了，回来看看这一笔',
    }]);
    expect(said(p)[0][2]).toBe('09:46 到点 · 温柔');
    // 走满以后通知上能直接歇：id 和页面上歇的是同一个
    expect(p.rest).toMatchObject({ id: 'r.r', ms: 5 * MIN, label: '歇 5 分钟' });
    expect(buildTrialPlan(run(), nameOf, 15).rest).toMatchObject({ ms: 15 * MIN, label: '歇 15 分钟' });
  });

  it('连着的一轮：说清歇多久、几点接第几场；最后一场收尾', () => {
    const p = buildTrialPlan(run({ rounds: 2, strict: true }), nameOf);
    expect(p.strict).toMatchObject({ ms: 30_000 });
    expect(p.rest).toBeUndefined();
    expect(said(p)).toEqual([
      ['focus', '写周报', '09:46 到点 · 第 1/2 场', '试炼通过：写周报', '歇 5 分钟，09:51 接第 2 场'],
      ['rest', '歇一会儿', '09:51 接第 2 场：写周报', '第 2 场开始了', '写周报 · 25 分钟，到 10:16'],
      ['focus', '写周报', '10:16 到点 · 第 2/2 场', '试炼通过：写周报', '2 场都到头了，回来看看这一轮'],
    ]);
    // 歇着的时候重排：只剩后半截，话不变
    const rest = seriesRestOf(run({ rounds: 2, strict: true }), T0 + 25 * MIN) as TrialRun;
    expect(buildTrialPlan(rest, nameOf).segments).toEqual(p.segments.slice(1));
  });

  it('没写做什么：叫「专注」；单独歇一会儿不提下一场', () => {
    expect(buildTrialPlan(run({ label: ' ' }), nameOf).segments[0].title).toBe('专注');
    expect(said(buildTrialPlan(newRestRun('b', 5, 'guts', T0), nameOf))[0].slice(1, 4)).toEqual(['歇一会儿', '歇到 09:26', '歇好了']);
  });

  it('正计时：往上走，满一小时说一声「还开着」，到 2 小时替你收', () => {
    const p = buildTrialPlan(run({ mode: 'stopwatch' }), nameOf);
    expect(p.countUp).toBe(true);
    expect(p.extras).toEqual([{ at: T0 + 60 * MIN, title: '还开着', text: '「写周报」已经 1 小时了。做完了就回来收工' }]);
    expect(p.segments[0]).toMatchObject({ endsAt: T0 + 120 * MIN, doneTitle: '替你收工了' });
  });

  it('停着：给的是停下那一刻的样子；10 分钟时提醒一次，15 分钟到头', () => {
    const p = buildTrialPlan(pauseRun(run({ rounds: 2 }), T0 + 12 * MIN), nameOf);
    expect(p.pausedAt).toBe(T0 + 12 * MIN);
    expect(p.pause).toMatchObject({ warnMs: 10 * MIN, maxMs: 15 * MIN, title: '停着 · 写周报' });
    expect(p.segments.map((s) => (s.endsAt - T0) / MIN)).toEqual([25, 30, 55]);
    expect(trialNotifs(p, T0 + 13 * MIN)).toEqual([{ id: 46010, at: T0 + 22 * MIN, title: '还停着', body: '「写周报」再停 5 分钟，就按停之前的 12 分钟收工了' }]);
    expect(trialNotifs(p, T0 + 23 * MIN)).toEqual([]);
  });

  it('停过再继续：一共多长不变，结束往后推；正计时的「还开着」也跟着推', () => {
    const back = (r: TrialRun) => buildTrialPlan(resumeRun(pauseRun(r, T0 + 10 * MIN), T0 + 16 * MIN), nameOf);
    expect(back(run()).segments[0]).toMatchObject({ ms: 25 * MIN, endsAt: T0 + 31 * MIN });
    expect(back(run({ mode: 'stopwatch' })).extras[0].at).toBe(T0 + 66 * MIN);
  });

  it('折成普通本地通知：号段里各占一个，已经过去的不排，排在到点后一点点', () => {
    const p = buildTrialPlan(run({ rounds: 2 }), nameOf);
    const all = trialNotifs(p, T0);
    expect(all.map((n) => n.id)).toEqual([46000, 46001, 46002]);
    expect(all[0].at).toBe(T0 + 25 * MIN + 1500);
    expect(trialNotifs(p, T0 + 26 * MIN).map((n) => n.id)).toEqual([46001, 46002]);
    expect(trialNotifs(buildTrialPlan(run({ mode: 'stopwatch' }), nameOf), T0).map((n) => n.id)).toEqual([46000, 46010]);
  });

  it('一律叫「试炼」，不写「守住」', () => {
    const plans = [run(), run({ rounds: 4 }), run({ mode: 'stopwatch' }), pauseRun(run(), T0 + MIN), newRestRun('b', 5, 'guts', T0)].flatMap((r) => [buildTrialPlan(r, nameOf), buildTrialPlan(r, nameOf, 5, '温柔')]);
    expect(JSON.stringify(plans)).not.toContain('守');
  });

  it('记在几项上的：通知里列全', () => {
    expect(said(buildTrialPlan(run({ more: ['guts', 'charm'] }), nameOf))[0][2]).toBe('09:46 到点 · 温柔、胆量、魅力');
  });

  it('没走满扣 1 点：锁屏上能把它收掉的每一处都先写明；没开 / 扣不着的一个字不多', () => {
    const on = buildTrialPlan(run({ strict: true }), nameOf, 5, '温柔');
    const off = buildTrialPlan(run({ strict: true }), nameOf);
    expect(fillPlanText(on.finish.ask, { doneMin: 12 })).toBe('已经专注 12 分钟，没走满不算通过，扣 1 点温柔');
    expect(fillPlanText(on.finish.askShort, { doneMin: 4 })).toBe('才 4 分钟，不留记录，扣 1 点温柔（头 1 分钟不扣）');
    expect(on.strict?.warnText).toContain('扣 1 点');
    expect(on.pause.text).toContain('扣 1 点');
    expect(JSON.stringify(off)).not.toContain('扣');
    // 后面那几场开始的时候还不知道扣不扣得着：段落上的字不变
    expect(on.segments).toEqual(off.segments);
  });
});

describe('逆流今天扣哪几项', () => {
  const zero = { knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0 };
  const row = (date: string, pts: Partial<Record<AttributeId, number>>, over: Partial<Activity> = {}): Activity => ({
    id: date, userId: 'u', date: new Date(date), description: 'x', method: 'local', pointsAwarded: { ...zero, ...pts }, ...over,
  });
  const trial = (attr: AttributeId, passed: boolean) => ({ id: 't', sec: 1500, plannedMin: 25, passed, mode: 'countdown' as const, base: 0, attr });
  const attributes = (['knowledge', 'guts', 'dexterity', 'kindness', 'charm'] as AttributeId[]).map((id) => ({ id, points: id === 'charm' ? 0 : 10 }));
  const today = new Date('2026-12-20T08:00:00');
  const due = (activities: Activity[], enabledAt?: string) => attrsToDecay({ attributes, activities, enabledAt, today });

  it('昨天、前天、大前天都没增长的扣；三天里有过的、已经是 0 的不扣', () => {
    expect(due([row('2026-12-17T23:00:00', { knowledge: 1 }), row('2026-12-16T10:00:00', { guts: 3 })])).toEqual(['guts', 'dexterity', 'kindness']);
  });
  it('今天扣过的不再扣；今天的普通增长不影响今天这一次；战斗 / 羁绊给的点不算增长', () => {
    expect(due([row('2026-12-20T06:00:00', { guts: -1 }, { category: 'countercurrent' }), row('2026-12-20T07:00:00', { kindness: 1 }), row('2026-12-19T07:00:00', { dexterity: 5 }, { category: 'battle' as never })]))
      .toEqual(['knowledge', 'dexterity', 'kindness']);
  });
  it('今天对着它试炼通过了：顶回去了，不扣；没走满的不算', () => {
    expect(due([row('2026-12-20T07:30:00', {}, { trial: trial('kindness', true) }), row('2026-12-20T07:50:00', {}, { trial: trial('guts', false) })])).toEqual(['knowledge', 'guts', 'dexterity']);
  });
  it('一场记在几项上：通过了几项都顶回去；今天因为没走满扣过的那一项也不再扣', () => {
    const more = { ...trial('kindness', true), attrs: ['kindness', 'dexterity'] as AttributeId[] };
    expect(due([row('2026-12-20T07:30:00', {}, { trial: more })])).toEqual(['knowledge', 'guts']);
    expect(due([row('2026-12-20T07:30:00', { guts: -1 }, { category: 'trial_fine' })])).toEqual(['knowledge', 'dexterity', 'kindness']);
    expect(due([row('2026-12-19T07:30:00', { guts: -1 }, { category: 'trial_fine' })])).toEqual(['knowledge', 'guts', 'dexterity', 'kindness']);
  });
  it('刚打开逆流不满三天：不扣', () => {
    expect(due([], '2026-12-18')).toEqual([]);
    expect(due([], '2026-12-17')).toHaveLength(4);
  });
});

describe('备战抽取摊几张', () => {
  it('底子 1 张；待办勤加 1 张；试炼每通过一场加 1 张，最多加 2 张', () => {
    expect([[0, 0], [3, 0], [0, 1], [0, 2], [0, 5], [3, 2]].map(([t, p]) => prepDrawCount(t, p))).toEqual([1, 2, 2, 3, 3, 4]);
    expect(prepExtraFromTrials(-1)).toBe(0);
  });
  it('影时间跨零点：过了零点才登塔，昨天白天那几场还算今晚的；昨晚登过就不算了', () => {
    const at = new Date('2026-12-21T00:40:00');
    expect(prepTrialDays(at, 20, 7)).toEqual(['2026-12-21', '2026-12-20']);
    expect(prepTrialDays(at, 20, 7, '2026-12-20')).toEqual(['2026-12-21']);
    expect(prepTrialDays(new Date('2026-12-21T21:00:00'), 20, 7)).toEqual(['2026-12-21']);
    expect(prepTrialDays(new Date('2026-12-21T09:00:00'), 8, 12)).toEqual(['2026-12-21']);
  });
});
