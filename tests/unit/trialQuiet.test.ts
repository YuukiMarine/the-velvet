import { describe, expect, it, vi } from 'vitest';

/** 试炼的时候别来打扰（第 38 批 y）：时段提醒和「助手找你」落在走完之前的，挪到走完以后 */
vi.mock('@/db', () => ({ db: {} }));
vi.mock('@/store', () => ({ toLocalDateKey: () => '2026-12-21', useAppStore: { getState: () => ({ settings: {}, activities: [], todos: [] }) } }));
vi.mock('@/utils/native', () => ({ isNative: () => false }));

import { planAssistantPush, type PushInput } from '@/utils/navigatorPush';
import { movedOf, planNotifications, type NotifSnapshot } from '@/utils/notifications';
import { busyUntilOf, newFocusRun, newRestRun, pauseRun, resumeRun, seriesRestOf } from '@/utils/trial';
import type { NotifContentType } from '@/types';

const at = (h: number, m = 0, d = 21) => new Date(2026, 11, d, h, m).getTime();
const MIN = 60_000;
const run = (minutes: number, now: number, rounds = 1, mode: 'countdown' | 'stopwatch' = 'countdown') =>
  newFocusRun({ id: 'r', mode, minutes, rounds, label: '背单词', attribute: 'knowledge', now });

describe('大概要忙到什么时候', () => {
  it('一场：到点；连着几场：算到最后一场走完（中间的歇也算进去）', () => {
    expect(busyUntilOf(run(25, at(15)), at(15, 10))).toBe(at(15, 25));
    const four = run(25, at(15), 4);
    expect(busyUntilOf(four, at(15, 10))! - at(15)).toBeGreaterThan(4 * 25 * MIN);
    // 两场之间正歇着，也还没完
    const rest = seriesRestOf(four, at(15, 25))!;
    expect(busyUntilOf(rest, at(15, 26))).toBe(busyUntilOf(four, at(15, 10)));
  });

  it('停着的按现在就接着走算', () => {
    const paused = pauseRun(run(25, at(15)), at(15, 10));
    expect(busyUntilOf(paused, at(15, 20))).toBe(at(15, 35));
    expect(busyUntilOf(resumeRun(paused, at(15, 20)), at(15, 21))).toBe(at(15, 35));
  });

  it('没在试炼、单独歇着、已经走完：没有', () => {
    expect(busyUntilOf(null, at(15))).toBeNull();
    expect(busyUntilOf(newRestRun('r', 15, 'knowledge', at(15)), at(15, 5))).toBeNull();
    expect(busyUntilOf(run(25, at(15)), at(15, 30))).toBeNull();
  });
});

describe('时段提醒', () => {
  const slot = (id: string, time: string, contents: NotifContentType[] = ['record']) => ({ id, label: id, time, enabled: true, contents });
  const snap = (p: Partial<NotifSnapshot> = {}): NotifSnapshot => ({
    enabled: true, slots: [slot('a', '20:00'), slot('b', '20:30', ['tarot']), slot('c', '22:00')],
    attributeNames: { knowledge: '知识', guts: '胆量', dexterity: '灵巧', kindness: '温柔', charm: '魅力' },
    tarotDrawnToday: false, incompleteTodoCount: 0, hasActiveDailyTodos: false, countercurrentWarnings: [], loggedToday: false, ...p,
  });
  const today = (s: NotifSnapshot, now: number) => planNotifications(s, new Date(now)).filter((p) => p.at.getDate() === 21).map((p) => [p.slotId, p.at.getTime()]);

  it('走完之前到点的挪到走完以后，几条一条条隔开；之后的不动', () => {
    expect(today(snap(), at(19, 50))).toEqual([['a', at(20)], ['b', at(20, 30)], ['c', at(22)]]);
    expect(today(snap({ busyUntil: at(20, 45) }), at(19, 50))).toEqual([['a', at(20, 50)], ['b', at(20, 55)], ['c', at(22)]]);
  });

  it('编号还是原来那一格的（重排时撤得掉）；明天的照旧', () => {
    const a = planNotifications(snap(), new Date(at(19, 50)));
    const b = planNotifications(snap({ busyUntil: at(20, 45) }), new Date(at(19, 50)));
    expect(b.map((p) => p.id)).toEqual(a.map((p) => p.id));
    expect(b.filter((p) => p.at.getDate() !== 21).map((p) => p.at.getTime())).toEqual(a.filter((p) => p.at.getDate() !== 21).map((p) => p.at.getTime()));
  });

  it('让路让过了零点：说的都是「今天」，那天的就不提了', () => {
    expect(today(snap({ busyUntil: at(0, 10, 22) }), at(19, 50))).toEqual([]);
  });

  /** 像真机那样一次接一次地重排：上一次挪过的，下一次认得 */
  const chain = (steps: Array<[now: number, busyUntil: number | null]>, base: Partial<NotifSnapshot> = {}) => {
    let moved: NotifSnapshot['moved'] = [];
    return steps.map(([now, busyUntil]) => {
      const plan = planNotifications(snap({ ...base, busyUntil, moved }), new Date(now));
      moved = movedOf(plan);
      return plan.filter((p) => p.at.getDate() === 21).map((p) => [p.slotId, p.at.getTime()]);
    });
  };

  it('挪过的不会丢：原来的钟点过了再重排（中途切回来、暂停了一下）还在；走完回到 App 也照样响一次', () => {
    const [start, peek, late, done, again, rung] = chain([
      [at(19, 50), at(20, 45)], // 开场：20:00 和 20:30 的两条挪走
      [at(20, 10), at(20, 45)], // 中途看了一眼
      [at(20, 35), at(20, 55)], // 停了十分钟，走完的钟点往后拖了
      [at(20, 55), null],       // 走完了，人就在 App 里
      [at(20, 57), null],       // 又改了点别的，重排：不往后拖
      [at(21, 6), null],        // 两条都响过了：不响第二遍
    ]);
    expect(start).toEqual([['a', at(20, 50)], ['b', at(20, 55)], ['c', at(22)]]);
    expect(peek).toEqual(start);
    expect(late).toEqual([['a', at(21)], ['b', at(21, 5)], ['c', at(22)]]);
    expect(done).toEqual([['a', at(21)], ['b', at(21, 5)], ['c', at(22)]]);
    expect(again).toEqual(done);
    expect(rung).toEqual([['c', at(22)]]);
  });

  it('提前收工：还没到原来钟点的回到原处，已经过了的几分钟后就响', () => {
    const [, early] = chain([[at(19, 50), at(20, 45)], [at(20, 10), null]]);
    expect(early).toEqual([['a', at(20, 15)], ['b', at(20, 30)], ['c', at(22)]]);
  });

  it('刚要响的时候又重排了一次：往后让一分钟，不会撤掉了却没重排上', () => {
    const [, , edge] = chain([[at(19, 50), at(20, 45)], [at(20, 45), null], [at(20, 50) - 5000, null]]);
    expect(edge.map(([id]) => id)).toEqual(['a', 'b', 'c']);
    expect(edge[0][1]).toBeGreaterThan(at(20, 50));
  });

  it('没挪过的，钟点过了就是过了', () => {
    expect(today(snap({ busyUntil: at(20, 45) }), at(20, 10))).toEqual([['b', at(20, 50)], ['c', at(22)]]);
  });
});

describe('助手找你', () => {
  const input = (p: Partial<PushInput> = {}): PushInput => ({ now: at(15), presetName: '黑猫', promises: [], pushedPromiseIds: [], milestone: null, habitualMin: 16 * 60, ...p });
  const promise = { id: 'p1', dueAt: at(14), expireAt: at(14) + 3 * 86_400_000 };

  it('约定：落在走完之前的，挪到走完十分钟以后', () => {
    expect(planAssistantPush(input({ promises: [promise] }))[0].at).toBe(at(16));
    expect(planAssistantPush(input({ promises: [promise], busyUntil: at(17) }))[0].at).toBe(at(17, 10));
    // 走完得早：不受影响
    expect(planAssistantPush(input({ promises: [promise], busyUntil: at(15, 25) }))[0].at).toBe(at(16));
  });

  it('走完已经是深夜：第二天早上再说；那时候约定过了问的窗口就不说了', () => {
    expect(planAssistantPush(input({ now: at(21), promises: [promise], busyUntil: at(23) }))[0].at).toBe(at(8, 30, 22));
    expect(planAssistantPush(input({ now: at(21), promises: [{ ...promise, expireAt: at(23, 59) }], busyUntil: at(23) }))).toEqual([]);
  });

  it('纪念日当天正好在试炼：走完再说；走完已经第二天了就不补', () => {
    const milestone = { dateKey: '2026-12-21', days: 100, label: '一百天' } as PushInput['milestone'];
    expect(planAssistantPush(input({ milestone, busyUntil: at(17) }))[0]).toMatchObject({ kind: 'milestone', at: at(17, 10) });
    expect(planAssistantPush(input({ milestone, busyUntil: at(23) }))).toEqual([]);
  });
});
