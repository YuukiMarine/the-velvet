import { describe, expect, it } from 'vitest';
import type { Todo, TodoCompletion } from '@/types';
import { stuckLongTerm, todoCount, todoDoneText, todoPaidSince, todoPoints, todoTarget } from '@/utils/todoCount';

const todo = (o: Partial<Todo> = {}): Todo => ({
  id: 't', title: '读完 3 本书', attribute: 'knowledge', points: 3, frequency: 'count', targetCount: 3, isLongTerm: true,
  isActive: true, createdAt: new Date('2026-12-01T08:00:00'), ...o,
});
const rows = (...x: Array<[string, number]>): TodoCompletion[] => x.map(([date, count], i) => ({ id: `c${i}`, todoId: 't', date, count }));
const done = (day: string, title = '读完 3 本书') => ({ method: 'todo' as const, description: todoDoneText(title), date: new Date(`${day}T21:00:00`) });

describe('勾到第几次、够了没有', () => {
  it('计次任务只数那一天；长期任务所有天加起来', () => {
    const r = rows(['2026-12-20', 1], ['2026-12-21', 2]);
    expect(todoCount(todo({ isLongTerm: false }), r, '2026-12-21')).toBe(2);
    expect(todoCount(todo({ isLongTerm: false }), r, '2026-12-22')).toBe(0);
    expect(todoCount(todo(), r, '2026-12-22')).toBe(3);
  });
  it('只有计次任务看目标次数；没填当 1', () => {
    expect([todoTarget(todo()), todoTarget(todo({ frequency: 'single' })), todoTarget(todo({ targetCount: undefined })), todoTarget(undefined)]).toEqual([3, 1, 1, 1]);
  });
  it('点数 = 主属性 + 副奖励，落在同一项上的加起来', () => {
    expect(todoPoints(todo({ extraBoosts: [{ attribute: 'charm', points: 1 }, { attribute: 'knowledge', points: 2 }] })))
      .toEqual({ knowledge: 5, guts: 0, dexterity: 0, kindness: 0, charm: 1 });
  });
});

describe('早就做满、却没算完成的长期任务', () => {
  it('分几天做满的：没给过点，算在最后一次勾的那天', () => {
    expect(stuckLongTerm([todo()], rows(['2026-12-20', 1], ['2026-12-22', 1], ['2026-12-21', 1]), []))
      .toEqual([{ todo: todo(), day: '2026-12-22', paid: false }]);
  });
  it('一天之内做满的：老版本当场给过点，只差收走', () => {
    expect(stuckLongTerm([todo()], rows(['2026-12-20', 3]), [])[0].paid).toBe(true);
  });
  it('已经记过「完成任务」的（给了点、没来得及收走就被杀）不再给', () => {
    expect(stuckLongTerm([todo()], rows(['2026-12-20', 2], ['2026-12-22', 1]), [done('2026-12-22')])[0].paid).toBe(true);
    // 更早一轮同名的那条不算数
    expect(stuckLongTerm([todo()], rows(['2026-12-20', 2], ['2026-12-22', 1]), [done('2026-12-01')])[0].paid).toBe(false);
  });
  it('没做满的、收起来了的、不是长期的、别的任务的勾，都不碰', () => {
    const full = rows(['2026-12-20', 2], ['2026-12-22', 1]);
    expect(stuckLongTerm([todo()], rows(['2026-12-20', 2]), [])).toEqual([]);
    expect(stuckLongTerm([todo({ isActive: false, archivedAt: new Date() })], full, [])).toEqual([]);
    expect(stuckLongTerm([todo({ isLongTerm: false })], full, [])).toEqual([]);
    expect(stuckLongTerm([todo({ id: 'x' })], full, [])).toEqual([]);
  });
  it('认记录只认那天及之后的、待办记下的、逐字一样的', () => {
    const t = todo();
    expect(todoPaidSince(t, [done('2026-12-22')], '2026-12-22')).toBe(true);
    expect(todoPaidSince(t, [done('2026-12-21')], '2026-12-22')).toBe(false);
    expect(todoPaidSince(t, [done('2026-12-22', '读完 3 本书啦')], '2026-12-22')).toBe(false);
    expect(todoPaidSince(t, [{ ...done('2026-12-22'), method: 'local' }], '2026-12-22')).toBe(false);
  });
});
