/**
 * 今天该出现在首页的任务（四套首页共用一份，以前每张首页各抄一遍）。
 *
 * 口径：启用 + 今天是它的星期几 + 启用日到了；今天刚做完就归档的也留着，免得一勾就从眼前消失。
 *
 * BIG DEAL **必须留在这个列表里**：排序把它顶到最前，页面再把它换成聚合卡（PRD_V2.6 §2.1 / 反馈 §9）。
 * 曾经在这里把它滤掉过，于是排序是死代码、聚合卡永远进不去——用户那句「反正就是没看到」说的就是它。
 * 完成计数要另行排除它（它逐子步推进，不是勾一下完成的），见 tickableOf。
 */
import type { Todo } from '@/types';
import { dateKeyOf } from '@/utils/onThisDay';
import { compareTodos } from '@/utils/todoOrder';

export const todayTodosOf = (todos: Todo[], countOf: (id: string) => number, now: Date): Todo[] => {
  const weekday = now.getDay();
  const todayKey = dateKeyOf(now);
  return todos.filter((todo) => {
    const matchesWeekday = !todo.weekdays || todo.weekdays.length === 0 || todo.weekdays.includes(weekday);
    // 未来启用日期的任务今天不显示
    if (todo.startDate && todo.startDate > todayKey) return false;
    if (todo.isActive && matchesWeekday) return true;
    if (!todo.isActive && todo.archivedAt && matchesWeekday && dateKeyOf(new Date(todo.archivedAt)) === todayKey) {
      return countOf(todo.id) >= (todo.frequency === 'count' ? (todo.targetCount || 1) : 1);
    }
    return false;
    // BIG DEAL 恒在最上，其次重要；同一层里按用户在任务页挪过的先后（第 31 批，与任务页共用）
  }).sort(compareTodos);
};

/** 「N/M」只统计**可勾选**的普通任务：BIG DEAL 算进分母，这个比值永远到不了头 */
export const tickableOf = (todayTodos: Todo[]): Todo[] => todayTodos.filter((t) => !t.isBigDeal);
