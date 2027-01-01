/**
 * 「月历」小组件的按日数字（第 38 批 g）。
 * 原生侧（VelvetSnapshot.java / .swift）按「下标 0 = 1 号、长度 = 当月天数、ym 对得上才标」来读，
 * 这里把这几条约定钉住。
 */
import { describe, it, expect } from 'vitest';
import { buildWidgetMonth } from '@/utils/widgetMonth';

const todo = (deadline: string | undefined, over: Partial<{ isActive: boolean; archivedAt: unknown }> = {}) =>
  ({ deadline, isActive: true, archivedAt: undefined, ...over });

describe('buildWidgetMonth', () => {
  it('长度 = 当月天数，下标 0 = 1 号', () => {
    const counts = new Map([['2026-12-01', 3], ['2026-12-19', 2], ['2026-12-31', 5]]);
    const m = buildWidgetMonth(new Date(2026, 11, 19), counts, []);
    expect(m.ym).toBe('2026-12');
    expect(m.rec).toHaveLength(31);
    expect(m.due).toHaveLength(31);
    expect(m.rec[0]).toBe(3);
    expect(m.rec[18]).toBe(2);
    expect(m.rec[30]).toBe(5);
    expect(m.rec.reduce((a, b) => a + b, 0)).toBe(10);
  });

  it('各种月长：平年 / 闰年二月、小月', () => {
    expect(buildWidgetMonth(new Date(2026, 1, 10), new Map(), []).rec).toHaveLength(28);
    expect(buildWidgetMonth(new Date(2028, 1, 10), new Map(), []).rec).toHaveLength(29);
    expect(buildWidgetMonth(new Date(2026, 3, 30), new Map(), []).rec).toHaveLength(30);
    expect(buildWidgetMonth(new Date(2026, 1, 10), new Map(), []).ym).toBe('2026-02');
  });

  it('只数这个月的记录：上个月、下个月、去年同月都不串进来', () => {
    const counts = new Map([['2026-11-30', 9], ['2027-01-01', 9], ['2025-12-19', 9], ['2026-12-19', 1]]);
    const m = buildWidgetMonth(new Date(2026, 11, 1), counts, []);
    expect(m.rec.reduce((a, b) => a + b, 0)).toBe(1);
    expect(m.rec[18]).toBe(1);
  });

  it('截止日：进行中、未归档、落在这个月的才算，同一天可以叠加', () => {
    const m = buildWidgetMonth(new Date(2026, 11, 19), new Map(), [
      todo('2026-12-22'),
      todo('2026-12-22'),
      todo('2026-12-31'),
      todo('2026-12-24', { isActive: false }),          // 已完成 / 停用
      todo('2026-12-25', { archivedAt: new Date() }),   // 已归档
      todo('2026-11-30'),                               // 上个月
      todo('2027-01-01'),                               // 下个月
      todo(undefined),                                  // 没设截止日
    ]);
    expect(m.due[21]).toBe(2);
    expect(m.due[30]).toBe(1);
    expect(m.due[23]).toBe(0);
    expect(m.due[24]).toBe(0);
    expect(m.due.reduce((a, b) => a + b, 0)).toBe(3);
  });

  it('月底的「明日预演」带的是下个月（含跨年）', () => {
    const counts = new Map([['2026-12-31', 4]]);
    const todos = [todo('2026-12-31'), todo('2027-01-03')];
    const next = buildWidgetMonth(new Date(2027, 0, 1), counts, todos);
    expect(next.ym).toBe('2027-01');
    expect(next.rec.every(n => n === 0)).toBe(true);
    expect(next.due[2]).toBe(1);
    expect(next.due.reduce((a, b) => a + b, 0)).toBe(1);
  });

  it('脏数据不带歪整个月：格式不对的截止日、越界的日、负的条数', () => {
    const m = buildWidgetMonth(new Date(2026, 1, 10), new Map([['2026-02-03', -2]]), [
      todo('2026-02-30'),        // 二月没有 30 号
      todo('2026-02-00'),
      todo('2026-2-5'),
      todo('20260205'),
      todo('2026-02-xx'),
      todo(''),
      todo('2026-02-05T08:00'),  // 带了时间也认日期那一段
    ]);
    expect(m.rec[2]).toBe(0);
    expect(m.due.reduce((a, b) => a + b, 0)).toBe(1);
    expect(m.due[4]).toBe(1);
  });

  it('产物能原样过 JSON（原生侧拿到的就是这个形状）', () => {
    const m = buildWidgetMonth(new Date(2026, 11, 19), new Map([['2026-12-19', 2]]), [todo('2026-12-22')]);
    const back = JSON.parse(JSON.stringify(m));
    expect(back).toEqual(m);
    expect(Object.keys(back).sort()).toEqual(['due', 'rec', 'share', 'star', 'ym']);
    expect(back.rec.every((n: unknown) => Number.isInteger(n))).toBe(true);
  });

  it('点数占几成、哪天要紧：只数这个月的，没传就全是 0、没有星', () => {
    const counts = new Map([['2026-12-01', 1], ['2026-12-19', 2]]);
    const points = new Map([['2026-12-01', 3], ['2026-12-19', 12], ['2026-11-30', 99]]);
    const m = buildWidgetMonth(new Date(2026, 11, 19), counts, [], { points, stars: new Set(['2026-12-24', '2026-12-05', '2027-01-02']) });
    expect(m.share).toHaveLength(31);
    expect([m.share[0], m.share[18], m.share[1]]).toEqual([25, 100, 0]);
    expect(m.star).toEqual([5, 24]);
    const bare = buildWidgetMonth(new Date(2026, 11, 19), counts, []);
    expect(Math.max(...bare.share)).toBe(0);
    expect(bare.star).toEqual([]);
  });
});
