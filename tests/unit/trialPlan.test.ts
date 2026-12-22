import { describe, expect, it } from 'vitest';
import type { Activity, AttributeId } from '@/types';
import { newFocusRun, newRestRun, pauseRun, seriesRestOf, type TrialRun } from '@/utils/trial';
import { buildTrialPlan, trialNotifs } from '@/utils/trialPlan';
import { attrsToDecay } from '@/utils/countercurrent';
import { prepDrawCount, prepExtraFromTrials, prepTrialDays } from '@/battle/preparation';

const T0 = new Date('2026-12-20T09:21:00').getTime();
const MIN = 60_000;
const NAMES: Record<AttributeId, string> = { knowledge: '知识', guts: '胆量', dexterity: '灵巧', kindness: '温柔', charm: '魅力' };
const nameOf = (id: AttributeId) => NAMES[id];
const run = (over: Partial<Parameters<typeof newFocusRun>[0]> = {}): TrialRun =>
  newFocusRun({ id: 'r', mode: 'countdown', minutes: 25, label: '写周报', attribute: 'kindness', now: T0, ...over });

describe('往后要响的每一声', () => {
  it('单独一场：走着写几点到点，走完说通过', () => {
    const p = buildTrialPlan(run(), nameOf);
    expect(p).toMatchObject({ countUp: false, strictMs: 0, extras: [] });
    expect(p.segments).toEqual([{
      id: 'r', phase: 'focus', startsAt: T0, endsAt: T0 + 25 * MIN, title: '写周报', text: '温柔 · 09:46 到点',
      doneTitle: '试炼通过：写周报', doneText: '25 分钟到了，回来看看这一笔',
    }]);
  });

  it('连着的一轮：说清歇多久、几点接第几场；最后一场收尾', () => {
    const p = buildTrialPlan(run({ rounds: 2, strict: true }), nameOf);
    expect(p.strictMs).toBe(30_000);
    expect(p.segments.map((s) => [s.phase, s.title, s.text, s.doneTitle, s.doneText])).toEqual([
      ['focus', '写周报', '第 1 / 2 场 · 温柔 · 09:46 到点', '试炼通过：写周报', '歇 5 分钟，09:51 接第 2 场'],
      ['rest', '歇一会儿', '09:51 接第 2 场：写周报', '第 2 场开始了', '写周报 · 25 分钟，到 10:16'],
      ['focus', '写周报', '第 2 / 2 场 · 温柔 · 10:16 到点', '试炼通过：写周报', '2 场都到头了，回来看看这一轮'],
    ]);
    // 歇着的时候重排：只剩后半截，话不变
    const rest = seriesRestOf(run({ rounds: 2, strict: true }), T0 + 25 * MIN) as TrialRun;
    expect(buildTrialPlan(rest, nameOf).segments).toEqual(p.segments.slice(1));
  });

  it('没写做什么：叫「专注」；单独歇一会儿不提下一场', () => {
    expect(buildTrialPlan(run({ label: ' ' }), nameOf).segments[0].title).toBe('专注');
    expect(buildTrialPlan(newRestRun('b', 5, 'guts', T0), nameOf).segments[0]).toMatchObject({ title: '歇一会儿', text: '歇到 09:26', doneTitle: '歇好了' });
  });

  it('正计时：往上走，满一小时说一声「还开着」，到 2 小时替你收', () => {
    const p = buildTrialPlan(run({ mode: 'stopwatch' }), nameOf);
    expect(p.countUp).toBe(true);
    expect(p.extras).toEqual([{ at: T0 + 60 * MIN, title: '还开着', text: '「写周报」已经 1 小时了。做完了就回来收工' }]);
    expect(p.segments[0]).toMatchObject({ endsAt: T0 + 120 * MIN, doneTitle: '替你收工了' });
  });

  it('停着：没有往后的段，10 分钟时提醒一次，15 分钟到头', () => {
    const p = buildTrialPlan(pauseRun(run(), T0 + 12 * MIN), nameOf);
    expect(p.segments).toEqual([]);
    expect(p.paused).toMatchObject({ id: 'r', at: T0 + 12 * MIN, leftMs: 13 * MIN, expiresAt: T0 + 27 * MIN, title: '写周报 · 停着' });
    expect(p.extras).toEqual([{ at: T0 + 22 * MIN, title: '还停着', text: '「写周报」再停 5 分钟，就按停之前的 12 分钟收工了' }]);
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
    const plans = [run(), run({ rounds: 4 }), run({ mode: 'stopwatch' }), pauseRun(run(), T0 + MIN), newRestRun('b', 5, 'guts', T0)].map((r) => buildTrialPlan(r, nameOf));
    expect(JSON.stringify(plans)).not.toContain('守');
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
