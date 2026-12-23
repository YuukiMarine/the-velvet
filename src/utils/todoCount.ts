/**
 * 一条任务勾到第几次、够了没有（第 38 批 jj）。
 *
 * 计次任务数**那一天**的，长期任务数**所有天加起来**的。以前只有画进度的那处分得清，真正勾的时候一律只数当天：
 * 长期任务分几天做满，进度 3/3 却不算完成——不给点、不收走，天天挂着。现在画进度、勾、补发都从这里数。
 */
import { trialDayKey as dayKeyOf } from '@/utils/trial';
import type { Activity, AttributeId, Todo, TodoCompletion } from '@/types';

type Counted = Pick<Todo, 'frequency' | 'targetCount' | 'isLongTerm'>;
type Row = Pick<TodoCompletion, 'date' | 'count'>;

/** 要做几次才算完 */
export const todoTarget = (t: Counted | undefined): number => (t?.frequency === 'count' ? t.targetCount || 1 : 1);

/** 做了几次。rows = 这条任务自己的完成记录；day = 看哪一天 */
export function todoCount(t: Pick<Todo, 'isLongTerm'> | undefined, rows: readonly Row[], day: string): number {
  if (t?.isLongTerm) return rows.reduce((n, r) => n + r.count, 0);
  return rows.find(r => r.date === day)?.count ?? 0;
}

/** 做完给几点：主属性 + 副奖励 */
export function todoPoints(t: Pick<Todo, 'attribute' | 'points' | 'extraBoosts'>): Record<AttributeId, number> {
  const out: Record<AttributeId, number> = { knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0 };
  out[t.attribute] = t.points;
  for (const b of t.extraBoosts ?? []) out[b.attribute] = (out[b.attribute] || 0) + b.points;
  return out;
}

/** 做完一条任务记下的那句。撤销（undoTodayTodoCompletion / deleteActivity）按它逐字找回那条记录，改了会断撤销 */
export const todoDoneText = (title: string): string => `完成任务: ${title}`;

/** 那天（或之后）已经为它记过「完成任务」、给过点了 */
export const todoPaidSince = (t: Pick<Todo, 'title'>, activities: ReadonlyArray<Pick<Activity, 'method' | 'description' | 'date'>>, from: string): boolean =>
  activities.some(a => a.method === 'todo' && a.description === todoDoneText(t.title) && dayKeyOf(a.date) >= from);

/** 早就做满、却一直没算完成的长期任务 */
export interface StuckTodo {
  todo: Todo;
  /** 最后一次勾是哪天：点数和完成都算在这天 */
  day: string;
  /** 点数给过了，只差收走（以前一天之内做满的就是这样） */
  paid: boolean;
}

export function stuckLongTerm(
  todos: readonly Todo[],
  completions: readonly TodoCompletion[],
  activities: ReadonlyArray<Pick<Activity, 'method' | 'description' | 'date'>>,
): StuckTodo[] {
  const out: StuckTodo[] = [];
  for (const todo of todos) {
    if (!todo.isLongTerm || !todo.isActive || todo.archivedAt || todo.isBigDeal) continue;
    const rows = completions.filter(c => c.todoId === todo.id && c.count > 0);
    const target = todoTarget(todo);
    if (!rows.length || todoCount(todo, rows, '') < target) continue;
    const days = rows.map(r => r.date).sort();
    out.push({
      todo,
      day: days[days.length - 1],
      paid: rows.some(r => r.count >= target) || todoPaidSince(todo, activities, days[0]),
    });
  }
  return out;
}
