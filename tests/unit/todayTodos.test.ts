/** 首页「今天的任务」：四套首页共用的那份筛选 */
import { describe, expect, it } from 'vitest';
import type { Todo } from '@/types';
import { tickableOf, todayTodosOf } from '@/utils/todayTodos';

// 2026-08-05 是星期三
const NOW = new Date(2026, 7, 5, 9, 0, 0);
const todo = (patch: Partial<Todo>): Todo => ({
  id: patch.title ?? 't', title: 't', attribute: 'knowledge', points: 1, isActive: true, frequency: 'daily', createdAt: new Date(2026, 6, 1), ...patch,
}) as Todo;
const names = (list: Todo[]) => list.map((x) => x.title).sort();

describe('今天的任务', () => {
  it('星期几、启用日期', () => {
    const list = [
      todo({ title: '每天' }), todo({ title: '周三', weekdays: [3] }), todo({ title: '周四', weekdays: [4] }), todo({ title: '空的星期 = 每天', weekdays: [] }),
      todo({ title: '今天开始', startDate: '2026-08-05' }), todo({ title: '明天开始', startDate: '2026-08-06' }), todo({ title: '停用', isActive: false }),
    ];
    expect(names(todayTodosOf(list, () => 0, NOW))).toEqual(['今天开始', '周三', '每天', '空的星期 = 每天'].sort());
  });
  it('今天刚做完归档的还留着，昨天的不留', () => {
    const done = todo({ title: '刚做完', isActive: false, archivedAt: new Date(2026, 7, 5, 8) });
    const old = todo({ title: '昨天做完', isActive: false, archivedAt: new Date(2026, 7, 4, 8) });
    const dropped = todo({ title: '没做完就归档', isActive: false, archivedAt: new Date(2026, 7, 5, 8) });
    expect(names(todayTodosOf([done, old, dropped], (id) => (id === '没做完就归档' ? 0 : 1), NOW))).toEqual(['刚做完']);
  });
  it('计数任务要满次数才算做完', () => {
    const t = todo({ title: '喝水', isActive: false, frequency: 'count', targetCount: 3, archivedAt: new Date(2026, 7, 5, 8) } as Partial<Todo>);
    expect(todayTodosOf([t], () => 2, NOW)).toHaveLength(0);
    expect(todayTodosOf([t], () => 3, NOW)).toHaveLength(1);
  });
  it('BIG DEAL 留在列表里、排最前，但不进「N/M」', () => {
    const list = todayTodosOf([todo({ title: '普通' }), todo({ title: '大事', isBigDeal: true } as Partial<Todo>)], () => 0, NOW);
    expect(list.map((x) => x.title)).toEqual(['大事', '普通']);
    expect(tickableOf(list).map((x) => x.title)).toEqual(['普通']);
  });
});
