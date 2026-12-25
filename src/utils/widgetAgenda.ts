/**
 * 「清单」小组件某一天的内容（V2.7；第 38 批 jj 起能在桌面上勾）。纯函数、不碰 store——快照通道（widgetSnapshot.ts）
 * 一 import 就会打开数据库，这一段单独放出来，单测可以直接喂数据。
 *
 * 【和首页同一个数】今天已经做完、收走了的不重复任务也算在「3/5」里（首页就是这么数的）。
 * 以前这里只数还挂着的：做完一件，桌面上是 2/4，首页是 3/5。
 *
 * 【桌面上勾的】原生那边把还没入账的勾叠在这份清单上（VelvetSnapshot.java / .swift），所以每条带着编号，
 * 还要说清它是哪一种：once 做完就收走，昨天在桌面上勾的、今天不该再出现；long 每天的次数加在一起算。
 */
import { trialDayKey as dayKeyOf } from '@/utils/trial';
import { pactTodayView } from '@/utils/pactLogic';
import { todoCount, todoTarget } from '@/utils/todoCount';
import { countsSteps } from '@/utils/health';
import type { CoopPact, Todo, TodoCompletion } from '@/types';

/** 一天最多带几条没做完的：最高的一块（4×5）也就画得下这么多 */
const ITEMS_MAX = 12;
/** 今天做完的，带几条名字（没做完的少，纸上空着的地方才画） */
const DONE_MAX = 6;
/** 标题在快照里先粗截一刀；组件绘制时还会按实际像素宽度再截 */
export const AGENDA_TITLE_MAX = 24;

/** 按字符（码点）截断：按 UTF-16 单位截会把 emoji 劈成两半，iOS 那边整份 JSON 都解析不了 */
export const cut = (s: string, n: number): string => Array.from(s).slice(0, n).join('');

/** 「清单」组件的一行未完成任务 */
export interface WidgetAgendaItem {
  /** 任务编号：在桌面上勾的时候，原生记下的就是它 */
  id: string;
  title: string;
  /** App 内「⭐ 重要」旗标——组件侧画琥珀高亮 */
  important?: boolean;
  /** 计次任务的当前值 / 目标值（单次任务恒 0/1，组件不画） */
  count: number;
  target: number;
  /** 做完就收走的（不重复的任务） */
  once?: boolean;
  /** 长期任务：count 是所有天加起来的 */
  long?: boolean;
  /** 截止日 YYYY-MM-DD（v2）；daysLeft = 距截止几天（0=今天截止，负=已逾期） */
  deadline?: string;
  daysLeft?: number;
  /** 数步数的（第 38 批 kk）：走够了自己会勾上，到点的提醒不把它算进「还有 N 件」 */
  auto?: boolean;
  /** 一起进步：和谁、Ta 做完没有；nudged = Ta 今天催过你 */
  with?: string;
  nudged?: boolean;
}

/** 最紧迫的一件 BIG DEAL（未收官里截止日最近的） */
export interface WidgetAgendaDeal {
  title: string;
  /** 步骤进度 */
  done: number;
  total: number;
  /** 距截止还有几天（0=今天截止，负=已过期）；null = 没设截止日 */
  daysLeft: number | null;
  /** 倒计时进度 0-100：立项日 → 截止日已流逝的时间占比；null = 没设截止日 */
  timeUsed: number | null;
}

/**
 * 「清单」组件（V2.7）：未完成任务明细 + BIG DEAL 倒计时。
 * 唯一带任务标题的字段——隐私口径见 widgetSnapshot 文件头的 V2.7 例外说明。
 */
export interface WidgetAgenda {
  items: WidgetAgendaItem[];
  /** 未完成任务总数（可能多于 items 长度，组件写「还剩 N 件」用） */
  left: number;
  /** 其中有几件是数步数的：left 减去它 = 到点提醒说的「还有 N 件」（没有就不写） */
  auto?: number;
  /** 今天做完的名字，刚做完的在前（只有今天那份有） */
  done: string[];
  deal: WidgetAgendaDeal | null;
}

export interface AgendaInput {
  todos: readonly Todo[];
  /** 一条任务自己的完成记录 */
  rowsOf: (todoId: string) => ReadonlyArray<Pick<TodoCompletion, 'date' | 'count'>>;
  pacts: readonly CoopPact[];
  /** 看哪一天；today = 现在是哪一天（YYYY-MM-DD） */
  day: string;
  today: string;
  /** 今天这条任务是几点做完的（ms）；不知道就 0。只用来给「做完的」排先后 */
  doneAt?: (t: Todo) => number;
}

const DAY_MS = 86400000;
const midnightOf = (key: string): number => new Date(key + 'T00:00:00').getTime();
export const daysBetween = (fromKey: string, toKey: string): number => Math.round((midnightOf(toKey) - midnightOf(fromKey)) / DAY_MS);

/**
 * 截止日排序（用户批注：多条截止日要有取舍规则）：
 * 重要 → 逾期 / 今天截止 → 三天内 → 其余按剩余天数（没截止日的排最后），同档保持原顺序。
 */
export function agendaRank(it: { important?: boolean; daysLeft?: number }): number {
  const d = it.daysLeft;
  const tier = d === undefined ? 3 : d <= 0 ? 0 : d <= 3 ? 1 : 2;
  // 同档内按剩余天数升序：逾期越久越靠前，然后今天截止，然后剩得少的
  const within = d === undefined ? 99 : Math.max(-49, Math.min(49, d)) + 49;
  return (it.important ? 0 : 1) * 1000 + tier * 100 + within;
}

/** 那天该做的（与首页今日任务同一套过滤，只是日子可以指定） */
function onList(t: Todo, day: string, weekday: number): boolean {
  return !t.isBigDeal && (!t.startDate || t.startDate <= day) && (!t.weekdays?.length || t.weekdays.includes(weekday));
}

/** 一起进步那一句，写在它自己那行右边 @copy */
function withLine(t: Todo, pacts: readonly CoopPact[], day: string): Pick<WidgetAgendaItem, 'with' | 'nudged'> {
  if (!t.pact) return {};
  const name = cut(t.pact.partnerName, 8), gap = /[\u2e80-\u9fff]$/.test(name) ? '' : ' ';
  const p = pacts.find(x => x.id === t.pact!.id && x.status === 'active');
  const v = p ? pactTodayView(p, p.fromId === t.pact.partnerId ? p.toId : p.fromId, day) : null;
  return v?.nudgedMe ? { with: `${name}${gap}催你了`, nudged: true } : { with: v?.theirsDone ? `${name}${gap}已完成` : `与 ${name}` };
}

/** 未收官的里挑最紧迫的一件——截止日最近优先，没设截止日的排后，再按立项先后 */
function dealOn(todos: readonly Todo[], day: string): WidgetAgendaDeal | null {
  const d0 = todos
    .filter(t => t.isBigDeal && t.isActive && !t.archivedAt && !t.clearedActivityId)
    .sort((a, b) => {
      const da = a.deadline ?? '9999-99-99', db = b.deadline ?? '9999-99-99';
      return da !== db ? (da < db ? -1 : 1) : new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    })[0];
  if (!d0) return null;
  const steps = d0.steps ?? [];
  let daysLeft: number | null = null, timeUsed: number | null = null;
  if (d0.deadline) {
    daysLeft = daysBetween(day, d0.deadline);
    // 倒计时进度：立项日 → 截止日已流逝比例。当天立项当天截止按用满算
    const born = dayKeyOf(d0.createdAt), span = daysBetween(born, d0.deadline);
    timeUsed = span <= 0 ? 100 : Math.max(0, Math.min(100, Math.round(daysBetween(born, day) / span * 100)));
  }
  return { title: cut(d0.title, AGENDA_TITLE_MAX), done: steps.filter(st => st.done).length, total: steps.length, daysLeft, timeUsed };
}

/** 完成记录按任务分好（一条条任务去全表里找，任务一多就慢了） */
export function rowsByTodo(completions: readonly TodoCompletion[]): (todoId: string) => TodoCompletion[] {
  const rows = new Map<string, TodoCompletion[]>();
  for (const c of completions) {
    const list = rows.get(c.todoId);
    if (list) list.push(c); else rows.set(c.todoId, [c]);
  }
  return id => rows.get(id) ?? [];
}

/** 从今天起往后 days 天，每天还剩几件：到点的提醒照它说。数步数的不算——人已经走够了，App 没打开就还没勾上，催错了更烦人 */
export function agendaLeftAhead(todos: readonly Todo[], completions: readonly TodoCompletion[], now: Date, days: number): number[] {
  const rowsOf = rowsByTodo(completions), today = dayKeyOf(now), hands = todos.filter(t => !countsSteps(t));
  return Array.from({ length: days }, (_, i) => buildAgendaDay({
    todos: hands, rowsOf, pacts: [], day: dayKeyOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)), today,
  }).agenda.left);
}

/** 某一天的清单和「做完几件 / 一共几件」 */
export function buildAgendaDay({ todos, rowsOf, pacts, day, today, doneAt }: AgendaInput): { todos: { done: number; total: number }; agenda: WidgetAgenda } {
  const weekday = new Date(day + 'T00:00:00').getDay();
  const open: Array<{ t: Todo; count: number; target: number; daysLeft?: number }> = [];
  const done: Todo[] = [];
  for (const t of todos) {
    if (!onList(t, day, weekday)) continue;
    const target = todoTarget(t), count = todoCount(t, rowsOf(t.id), day);
    if (t.isActive && !t.archivedAt) {
      if (count >= target) done.push(t);
      else open.push({ t, count, target, ...(t.deadline ? { daysLeft: daysBetween(day, t.deadline) } : {}) });
    } else if (day === today && !t.isActive && t.archivedAt && count >= target && dayKeyOf(t.archivedAt) === today) {
      done.push(t); // 今天做完、收走了
    }
  }
  // 没做完的：重要 → 逾期 / 今天截止 → 三天内 → 其余（与首页排序同口径）
  open.sort((a, b) => agendaRank({ important: a.t.important, daysLeft: a.daysLeft }) - agendaRank({ important: b.t.important, daysLeft: b.daysLeft }));
  const at = new Map(done.map(t => [t.id, doneAt?.(t) ?? 0])), auto = open.filter(o => countsSteps(o.t)).length;
  return {
    todos: { done: done.length, total: done.length + open.length },
    agenda: {
      items: open.slice(0, ITEMS_MAX).map(({ t, count, target, daysLeft }) => ({
        id: t.id,
        title: cut(t.title, AGENDA_TITLE_MAX),
        ...(t.important ? { important: true } : {}),
        count, target,
        ...(t.isLongTerm ? { long: true } : !t.repeatDaily ? { once: true } : {}),
        ...(countsSteps(t) ? { auto: true } : {}),
        ...(t.deadline ? { deadline: t.deadline, daysLeft } : {}),
        ...withLine(t, pacts, day),
      })),
      left: open.length,
      ...(auto ? { auto } : {}),
      done: day === today ? done.sort((a, b) => at.get(b.id)! - at.get(a.id)!).slice(0, DONE_MAX).map(t => cut(t.title, AGENDA_TITLE_MAX)) : [],
      deal: dealOn(todos, day),
    },
  };
}
