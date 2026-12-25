/**
 * 早就做满、却一直没算完成的长期任务（第 38 批 jj）：更新之后头一次打开时，补上点数、收进归档。
 *
 * 以前勾的时候只数当天：「读完 5 本书」分五天勾满，进度 5/5 却不给点、不收走，天天挂在今日任务里；
 * 一天之内勾满的给了点，也没收走。新勾的在 store.completeTodo 里就对了，这里只管以前留下的。
 * 算在最后一次勾的那天。记录的 id 由任务 id 推出来：两台设备各补一遍，同步之后也还是同一条。
 */
import { v5 as uuidv5 } from 'uuid';
import { db } from '@/db';
import { useAppStore } from '@/store';
import { stuckLongTerm, todoDoneText, todoPoints } from '@/utils/todoCount';

const NS = '6f0b2c1e-8d0a-4c55-9b7e-2a4f1d3c5e70';

/** 返回补了点数的那几条、各自记成了哪条记录（只是收走的不算） */
export async function settleStuckLongTerm(now = new Date()): Promise<Array<{ title: string; activityId: string }>> {
  const app = useAppStore.getState();
  if (!app.user) return [];
  const stuck = stuckLongTerm(app.todos, app.todoCompletions, app.activities);
  const paid: Array<{ title: string; activityId: string }> = [];
  for (const { todo, day, paid: done } of stuck) {
    const at = new Date(Math.min(now.getTime(), new Date(`${day}T12:00:00`).getTime()));
    const id = uuidv5(todo.id, NS);
    if (!done && !(await db.activities.get(id))) {
      await app.addActivity(todoDoneText(todo.title), todoPoints(todo), 'todo', { id, date: at, onTheSpot: true, important: !!todo.important, wishId: todo.wishId, skipLoad: true });
      paid.push({ title: todo.title, activityId: id });
    }
    await db.todos.update(todo.id, { isActive: false, archivedAt: at, completedAt: at });
  }
  if (stuck.length) await app.loadData();
  return paid;
}
