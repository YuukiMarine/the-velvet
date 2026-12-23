/**
 * 「清单」小组件某一天的内容（第 38 批 jj）。原生侧（VelvetSnapshot.java / .swift）把桌面上勾的叠在这上面，
 * 数字得和首页今日任务同一个，每条是哪一种（once / long）也得说对。
 */
import { describe, expect, it } from 'vitest';
import type { CoopPact, Todo, TodoCompletion } from '@/types';
import { agendaLeftAhead, buildAgendaDay } from '@/utils/widgetAgenda';

const TODAY = '2026-12-22', NEXT = '2026-12-23'; // 周二、周三
let n = 0;
const todo = (title: string, o: Partial<Todo> = {}): Todo => ({
  id: `t${++n}`, title, attribute: 'knowledge', points: 1, frequency: 'single', repeatDaily: true, isActive: true, createdAt: new Date('2026-12-01T08:00:00'), ...o,
});
const day = (todos: Todo[], done: Array<[Todo, string, number]> = [], over: { day?: string; pacts?: CoopPact[]; doneAt?: (t: Todo) => number } = {}) => {
  const rows: TodoCompletion[] = done.map(([t, date, count], i) => ({ id: `c${i}`, todoId: t.id, date, count }));
  return buildAgendaDay({ todos, rowsOf: id => rows.filter(r => r.todoId === id), pacts: [], day: TODAY, today: TODAY, ...over });
};

describe('桌面清单：和首页同一个数', () => {
  it('今天做完、收走了的不重复任务也算；昨天收走的、没做完就收起来的不算', () => {
    const a = todo('晨跑'), b = todo('背单词');
    const once = todo('寄快递', { repeatDaily: false, isActive: false, archivedAt: new Date('2026-12-22T09:00:00') });
    const old = todo('昨天的', { repeatDaily: false, isActive: false, archivedAt: new Date('2026-12-21T09:00:00') });
    const put = todo('不想做了', { repeatDaily: false, isActive: false, archivedAt: new Date('2026-12-22T09:00:00') });
    const r = day([a, b, once, old, put], [[a, TODAY, 1], [once, TODAY, 1], [old, '2026-12-21', 1]]);
    expect(r.todos).toEqual({ done: 2, total: 3 });
    expect(r.agenda.items.map(i => i.title)).toEqual(['背单词']);
    expect(r.agenda.left).toBe(1);
  });
  it('没到启用日的、不是这一天的、大事都不在里面', () => {
    const r = day([todo('明天才开始', { startDate: NEXT }), todo('周三的', { weekdays: [3] }), todo('周二的', { weekdays: [2] }), todo('大事', { isBigDeal: true })]);
    expect(r.agenda.items.map(i => i.title)).toEqual(['周二的']);
    expect(r.agenda.deal?.title).toBe('大事');
  });
  it('刚做完的名字在前，最多 6 个；往后几天没有', () => {
    const t = Array.from({ length: 8 }, (_, i) => todo(`第${i}件`)), done = t.map((x): [Todo, string, number] => [x, TODAY, 1]);
    const at = (x: Todo) => t.indexOf(x) * 1000;
    expect(day(t, done, { doneAt: at }).agenda.done).toEqual(['第7件', '第6件', '第5件', '第4件', '第3件', '第2件']);
    expect(day(t, done, { day: NEXT, doneAt: at }).agenda.done).toEqual([]);
  });
});

describe('桌面清单：往后几天', () => {
  it('每天的从零起，长期的接着今天的数', () => {
    const cups = todo('喝水', { frequency: 'count', targetCount: 8 }), book = todo('读完 5 本书', { frequency: 'count', targetCount: 5, isLongTerm: true, repeatDaily: false });
    const r = day([cups, book], [[cups, TODAY, 3], [book, '2026-12-20', 1], [book, TODAY, 1]], { day: NEXT });
    expect(r.agenda.items.map(i => [i.title, i.count, i.target, i.once, i.long])).toEqual([['喝水', 0, 8, undefined, undefined], ['读完 5 本书', 2, 5, undefined, true]]);
    expect(r.todos).toEqual({ done: 0, total: 2 });
  });
  it('做完就收走的打个记号；截止日按那一天算还剩几天', () => {
    const it0 = day([todo('寄快递', { repeatDaily: false, deadline: '2026-12-24' })], [], { day: NEXT }).agenda.items[0];
    expect([it0.once, it0.daysLeft]).toEqual([true, 1]);
  });
  it('大事的倒计时也跟着那一天走', () => {
    const deal = todo('论文', { isBigDeal: true, createdAt: new Date('2026-12-12T08:00:00'), deadline: '2027-01-01', steps: [{ id: 's', title: '开头', done: true }, { id: 'e', title: '结尾', done: false }] as Todo['steps'] });
    expect([TODAY, NEXT].map(d => day([deal], [], { day: d }).agenda.deal)).toEqual([
      { title: '论文', done: 1, total: 2, daysLeft: 10, timeUsed: 50 }, { title: '论文', done: 1, total: 2, daysLeft: 9, timeUsed: 55 },
    ]);
  });
});

describe('桌面清单：排序和一起进步', () => {
  it('重要的、快到期的在前；最多带 12 条，剩下的只报数', () => {
    const t = [todo('普通'), todo('后天截止', { deadline: '2026-12-24' }), todo('重要', { important: true }), ...Array.from({ length: 12 }, (_, i) => todo(`凑${i}`))];
    const r = day(t);
    expect(r.agenda.items.slice(0, 3).map(i => i.title)).toEqual(['重要', '后天截止', '普通']);
    expect([r.agenda.items.length, r.agenda.left]).toEqual([12, 15]);
  });
  it('和谁一起、Ta 做完没有、催没催，写在自己那一行；催只算当天', () => {
    const t = todo('背单词', { pact: { id: 'p1', partnerId: 'u2', partnerName: '林夏', kind: 'daily' } });
    const p = { id: 'p1', kind: 'daily', status: 'active', fromId: 'me', toId: 'u2', doneFrom: [], doneTo: [TODAY] } as unknown as CoopPact;
    const line = (pacts: CoopPact[], d = TODAY) => { const i = day([t], [], { pacts, day: d }).agenda.items[0]; return [i.with, i.nudged]; };
    expect(line([])).toEqual(['与 林夏', undefined]);
    expect(line([p])).toEqual(['林夏已完成', undefined]);
    expect(line([{ ...p, nudgeToDay: TODAY }])).toEqual(['林夏催你了', true]);
    expect(line([{ ...p, nudgeToDay: TODAY }], NEXT)).toEqual(['与 林夏', undefined]);
  });
});

describe('到点的提醒说的件数', () => {
  it('哪天说哪天的，和首页同一个数：不是今天的、大事不算，今天做完的不重复任务明天也不在了', () => {
    const run = todo('晨跑'), post = todo('寄快递', { repeatDaily: false });
    const list = [run, post, todo('周四的', { weekdays: [4] }), todo('后天开始', { startDate: '2026-12-24' }), todo('大事', { isBigDeal: true })];
    const now = new Date('2026-12-22T10:00:00'); // 周二
    expect(agendaLeftAhead(list, [], now, 4)).toEqual([2, 2, 4, 3]);
    expect(agendaLeftAhead(list, [{ id: 'c', todoId: run.id, date: TODAY, count: 1 }], now, 2)).toEqual([1, 2]);
    expect(agendaLeftAhead([], [], now, 3)).toEqual([0, 0, 0]);
  });
  it('数步数的不催：走够了自己会勾上。清单里照样有它，也能手动勾', () => {
    const walk = todo('多走走', { stepGoal: 8000 }), run = todo('晨跑'), now = new Date('2026-12-22T10:00:00');
    expect(agendaLeftAhead([walk, run], [], now, 2)).toEqual([1, 1]);
    const a = day([walk, run]).agenda;
    expect([a.left, a.auto, a.items.map(i => !!i.auto)]).toEqual([2, 1, [true, false]]);
    expect(day([run]).agenda).not.toHaveProperty('auto');
    expect(day([walk, run], [[walk, TODAY, 1]]).agenda).not.toHaveProperty('auto');
  });
});
