/**
 * 哪些事不能告诉 AI、也不能发给别人（第 38 批 kk）。
 *
 * 苹果的规矩（developer.apple.com/documentation/healthkit/protecting-user-privacy）：从「健康」里知道的事，
 * **就算用户同意也不能给第三方，除非对方也是做健康的**。给我们写总结、解牌、当助手的 AI 服务商不是，据点里的同伴也不是。
 * 安卓的读数不经过「健康」，也照这一套来——换台手机口径就变了，更说不清。
 *
 * 所以：由读数记下的记录（Activity.fromHealth），凡是要写进提示词、发到据点的地方，一律先过 forOthers / forAI。
 * 数步数的任务（Todo.stepGoal）本身是用户自己写的，可以说有这么一条；走到了多少、勾上了没有是读数告诉我们的，不能说。
 *
 * 可以照旧说的只有合在一起、看不出是哪条的数：五项的点数和等级、本周目标走到哪、哪几天有记录、一共记了多少条——
 * 那些不提就成了说错话（昨天明明记了，助手却说「昨天空着」）。
 * tests/unit/healthPrivacy.test.ts 拿一条带记号的记录把所有拼提示词的入口跑一遍；新写一处提示词，要给它也补上。
 */
import type { Activity, Todo, TodoCompletion } from '@/types';

export const isHealthBorn = (a: Pick<Activity, 'fromHealth'>): boolean => !!a.fromHealth?.length;

/** 可以给 AI、给别人看的那些记录 */
export const forOthers = <T extends Pick<Activity, 'fromHealth'>>(list: readonly T[]): T[] => list.filter(a => !isHealthBorn(a));

/** 数步数的任务：进度和做完没有，不能说 */
export const hidesProgress = (t: Pick<Todo, 'stepGoal'> | undefined): boolean => (t?.stepGoal ?? 0) > 0;

/** 可以给 AI 看的完成记录：数步数那几条的去掉 */
export function completionsForOthers<T extends Pick<TodoCompletion, 'todoId'>>(rows: readonly T[], todos: ReadonlyArray<Pick<Todo, 'id' | 'stepGoal'>>): T[] {
  const hidden = new Set(todos.filter(hidesProgress).map(t => t.id));
  return hidden.size ? rows.filter(r => !hidden.has(r.todoId)) : [...rows];
}

interface Seen {
  activities: Activity[];
  todos: Todo[];
  todoCompletions: TodoCompletion[];
  getDueTodosToday: () => Todo[];
}

/** 一份状态对一份（zustand 每次改动都换新对象，旧的自己会被回收） */
const views = new WeakMap<object, object>();

/**
 * 给 AI 看的那份状态：手机记的记录、数步数的任务连同它们的完成记录都不在里面，别的原样。
 * 拼提示词的地方一律 `const s = forAI(useAppStore.getState())`；没用过「步数和运动」的人拿到的就是原来那份。
 */
export function forAI<S extends Seen>(state: S): S {
  const had = views.get(state) as S | undefined;
  if (had) return had;
  const hidden = new Set(state.todos.filter(hidesProgress).map(t => t.id));
  const born = state.activities.some(isHealthBorn);
  const view: S = !born && !hidden.size ? state : {
    ...state,
    activities: born ? forOthers(state.activities) : state.activities,
    todos: hidden.size ? state.todos.filter(t => !hidden.has(t.id)) : state.todos,
    todoCompletions: hidden.size ? state.todoCompletions.filter(c => !hidden.has(c.todoId)) : state.todoCompletions,
    getDueTodosToday: () => state.getDueTodosToday().filter(t => !hidesProgress(t)),
  };
  views.set(state, view);
  return view;
}

/** 数步数、还在清单里的那几条的名字（名字是用户自己写的，可以说；让助手别再建一条一样的） */
export const stepTitles = (todos: readonly Todo[]): string[] =>
  todos.filter(t => hidesProgress(t) && t.isActive && !t.archivedAt).map(t => `「${t.title.trim().slice(0, 30)}」`);

const LATELY_MS = 30 * 86400_000;

/**
 * 说给助手听：哪些事它看不到。不说的话，它会照着手里那份缺了几条的记录说「你昨天没运动吧」，
 * 或者催一条早就自己勾上了的任务。没有这样的事就给空串。
 */
export function unseenNote(state: Pick<Seen, 'activities' | 'todos'>, now: number = Date.now()): string {
  const titles = stepTitles(state.todos);
  const lately = state.activities.some(a => isHealthBorn(a) && now - new Date(a.date).getTime() < LATELY_MS);
  if (!titles.length && !lately) return '';
  return [
    '【你看不到的】',
    titles.length ? `数步数的任务${titles.slice(0, 4).join('')}：走够了手机会替他勾上。走了多少、勾上没有你都看不到，别问、别催、也别再建一条；他要改，请他去任务页。` : '',
    `手机替他记的步数和运动不会拿给你看：他说起就接着聊，问你就照实说看不到、在「行动」里能翻到，别猜他动没动。`,
  ].filter(Boolean).join('');
}
