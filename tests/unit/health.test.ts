import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  STEP_GOAL, WORKOUT_KINDS, autoKey, dayWord, fmtMeters, fmtMinutes, healthHints, kindName, lastWorkoutToday, matchTodo, mergeTwins, progressLook, pruneMarks, speaksOf, stepTodosDue, whenWord, workoutKey, workoutPoints,
  type HealthReading, type HintInput, type Workout,
} from '@/utils/health';
import { clampGoal } from '@/utils/healthPrefs';
import { cleanReading } from '@/utils/nativeHealth';
import { DEFAULT_KEYWORD_RULES } from '@/constants';
import type { Activity, Todo, TodoCompletion } from '@/types';

/** 步数和运动（第 38 批 kk）：手机记到的，怎么变成首页问的那一句 */
const NOW = new Date(2026, 11, 23, 9, 30); // 周三
const T = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
let n = 0;
const run = (o: Partial<Workout> = {}): Workout => ({ id: `W-${++n}-aaaaaaaaaaaa`, kind: 'run', from: T(23, 7), to: T(23, 7, 31), minutes: 31, meters: 5210, ...o });
const act = (description: string, d: number, o: Partial<Activity> = {}): Activity => ({
  id: `a${++n}`, userId: 'u', date: new Date(2026, 11, d, 12), description, pointsAwarded: { knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0 }, method: 'local', ...o,
});
const todo = (title: string, o: Partial<Todo> = {}): Todo => ({
  id: `t${++n}`, title, attribute: 'dexterity', points: 2, frequency: 'single', repeatDaily: true, isActive: true, createdAt: new Date(2026, 11, 1), ...o,
});
const walk = (o: Partial<Todo> = {}) => todo('多走走', { stepGoal: 8000, points: 1, ...o });
const done = (t: Todo, day: number, count = 1): TodoCompletion => ({ id: `c${++n}`, todoId: t.id, date: `2026-12-${day}`, count });
const ask = (reading: Partial<HealthReading>, o: Partial<HintInput> = {}) => healthHints({
  reading: { steps: {}, workouts: [], ...reading }, goal: 8000, workouts: true, since: '2026-12-01', now: NOW, activities: [], todos: [], completions: [], rules: DEFAULT_KEYWORD_RULES, marks: {}, ...o,
});
const said = (list: ReturnType<typeof ask>) => list.map(h => [h.head.join(' '), h.note, h.todo?.title ?? '']);

describe('步数：昨天够了才说', () => {
  it('昨天够了目标：说清多少步、为什么问、加几点，算在昨天的最后', () => {
    const [h, ...rest] = ask({ steps: { '2026-12-22': 9214, '2026-12-23': 12000 } });
    expect(rest).toEqual([]);
    expect(h).toEqual({
      id: 'steps:2026-12-22', kind: 'steps', day: '2026-12-22', at: T(22, 23, 59), keys: ['steps:2026-12-22'],
      head: ['昨天走了', '9,214', '步'], note: '够 8,000 步了', text: '走了 9,214 步', points: { knowledge: 0, guts: 0, dexterity: 1, kindness: 0, charm: 0 },
    });
  });

  it('差一步也不说；目标自己能调；今天的还在走，不说', () => {
    expect(ask({ steps: { '2026-12-22': 7999, '2026-12-23': 20000 } })).toEqual([]);
    expect(said(ask({ steps: { '2026-12-22': 7999 } }, { goal: 6000 }))).toEqual([['昨天走了 7,999 步', '够 6,000 步了', '']]);
  });

  it('最多往前补三天，近的在前；刚打开开关时只从昨天算起', () => {
    const steps = { '2026-12-19': 9000, '2026-12-20': 9001, '2026-12-21': 9002, '2026-12-22': 9003 };
    expect(ask({ steps }).map(h => h.head[0])).toEqual(['昨天走了', '前天走了', '周日走了']);
    expect(ask({ steps }, { since: '2026-12-22' })).toHaveLength(1);
  });

  it('记过了、点过叉的不再说；换一台手机记的也认得；那天自己写过步数的不说', () => {
    const steps = { '2026-12-22': 9214 };
    expect(ask({ steps }, { marks: { 'steps:2026-12-22': 1 } })).toEqual([]);
    expect(ask({ steps }, { activities: [act('走了 9,100 步', 22, { fromHealth: ['steps:2026-12-22'] })] })).toEqual([]);
    for (const t of ['今天走了一万步', '走了 9000 多步', '步数 9,214']) expect(ask({ steps }, { activities: [act(t, 22)] })).toEqual([]);
    expect(ask({ steps }, { activities: [act('一步一步来', 22)] })).toHaveLength(1);
    expect(ask({ steps }, { activities: [act('走了 9000 多步', 21)] })).toHaveLength(1);
  });

  it('有数步数的任务管着那天：由它来说；不是那天的任务不算', () => {
    const steps = { '2026-12-22': 9214 }; // 周二
    expect(ask({ steps }, { todos: [walk()] })).toEqual([]);
    expect(ask({ steps }, { todos: [walk({ stepGoal: 12000 })] })).toEqual([]);
    const once = walk({ repeatDaily: false, isActive: false, archivedAt: new Date(2026, 11, 22) });
    expect(ask({ steps }, { todos: [once], completions: [done(once, 22)] })).toEqual([]);
    for (const o of [{ weekdays: [3] }, { startDate: '2026-12-23' }, { createdAt: NOW }, { isActive: false }]) expect(ask({ steps }, { todos: [walk(o)] })).toHaveLength(1);
  });
});

describe('运动', () => {
  it('今早跑的：多远、多久，照「跑步」那条规则给点，算在跑完那一刻', () => {
    const w = run(), [h] = ask({ workouts: [w] });
    expect(h).toMatchObject({ id: 'run:2026-12-23', day: '2026-12-23', at: w.to, keys: [workoutKey(w.id)], head: ['跑步', '5.2', '公里'], note: '31 分钟', text: '跑步 5.2 公里，31 分钟' });
    expect(h.points.dexterity).toBe(2);
  });

  it('没有距离的说多久；前两天的说什么时候', () => {
    expect(said(ask({ workouts: [
      run({ kind: 'yoga', meters: undefined, minutes: 42, from: T(22, 20), to: T(22, 20, 42) }), run({ kind: 'ride', meters: 8300, minutes: 95, from: T(21, 15), to: T(21, 16, 35) }),
    ] }))).toEqual([['瑜伽 42 分钟', '昨晚', ''], ['骑行 8.3 公里', '前天 1 小时 35 分', '']]);
  });

  it('不满十分钟的不说；关掉「运动也算」就都不说', () => {
    expect(ask({ workouts: [run({ minutes: 9 })] })).toEqual([]);
    expect(ask({ workouts: [run()] }, { workouts: false })).toEqual([]);
  });

  it('同一天同一类合成一条；早上那次记过了，晚上又跑一次照样问', () => {
    const am = run(), pm = run({ from: T(23, 8), to: T(23, 8, 20), minutes: 20, meters: 3000 });
    const [h, ...rest] = ask({ workouts: [am, pm] });
    expect([rest.length, h.text, h.keys, h.at]).toEqual([0, '跑步 8.2 公里，51 分钟', [am, pm].map(w => workoutKey(w.id)), pm.to]);
    const later = ask({ workouts: [am, pm] }, { activities: [act('跑步 5.2 公里，31 分钟', 23, { fromHealth: [workoutKey(am.id)] })] });
    expect(later.map(x => x.text)).toEqual(['跑步 3 公里，20 分钟']);
  });

  it('手表和别的 App 各记了一遍：只算一次，两份都算处理过', () => {
    const watch = run(), app = run({ from: T(23, 7, 1), to: T(23, 7, 33), minutes: 32, meters: undefined }), vague = run({ kind: 'other', from: T(23, 6, 58), to: T(23, 7, 30), minutes: 32 });
    const [h, ...rest] = ask({ workouts: [app, vague, watch] });
    expect([rest.length, h.text]).toEqual([0, '跑步 5.2 公里，31 分钟']);
    expect([...h.keys].sort()).toEqual([watch, app, vague].map(w => workoutKey(w.id)).sort());
    for (const w of [watch, app, vague]) expect(ask({ workouts: [app, vague, watch] }, { marks: { [workoutKey(w.id)]: 1 } })).toEqual([]);
    expect(mergeTwins([run(), run({ from: T(23, 7, 30), to: T(23, 8), minutes: 30 })])).toHaveLength(2); // 挨着的两段是两次
  });

  it('半夜出去跑的算昨晚，记在昨天的最后', () => {
    const [h] = ask({ workouts: [run({ from: T(22, 23, 40), to: T(23, 0, 15), minutes: 35 })] });
    expect([h.day, h.at, h.note]).toEqual(['2026-12-22', T(22, 23, 59), '昨晚 35 分钟']);
  });

  it('那天自己已经写过、做完过、对着它试炼过的不问；写的是别的照样问', () => {
    for (const t of ['夜跑 3 圈', '完成任务: 晨跑', '跑了5公里', '逆境试炼「跑步」25 分钟']) expect(ask({ workouts: [run()] }, { activities: [act(t, 23)] })).toEqual([]);
    expect(ask({ workouts: [run()] }, { activities: [act('买了双跑步鞋', 23), act('骑车上班', 23), act('跑步', 22), act('跑步 升级', 23, { category: 'level_up' })] })).toHaveLength(1);
  });

  it('加几点：照用户改过的规则；没有对应的词按「运动」；都删光了灵巧 +1', () => {
    expect(workoutPoints('ride', DEFAULT_KEYWORD_RULES).dexterity).toBe(2);
    expect(workoutPoints('ride', [{ keywords: ['骑行'], attribute: 'guts', points: 3 }, ...DEFAULT_KEYWORD_RULES])).toMatchObject({ guts: 3, dexterity: 0 });
    expect(workoutPoints('run', [])).toMatchObject({ dexterity: 1 });
  });

  it('昨天的步数在最前，然后是今天的运动、昨天的运动、更早的', () => {
    const list = ask({ steps: { '2026-12-22': 9000, '2026-12-21': 9000 }, workouts: [run({ kind: 'swim', meters: 800, from: T(22, 19), to: T(22, 19, 40), minutes: 40 }), run()] });
    expect(list.map(h => h.id)).toEqual(['steps:2026-12-22', 'run:2026-12-23', 'swim:2026-12-22', 'steps:2026-12-21']);
  });
});

describe('正好有这么一条任务', () => {
  it('对得上、那天该做、再勾一下就做完：勾掉它', () => {
    const t = todo('晨跑'), loose = todo('运动一下');
    expect(said(ask({ workouts: [run()] }, { todos: [loose, t] }))).toEqual([['跑步 5.2 公里', '31 分钟', '晨跑']]);
    expect(matchTodo('ride', '2026-12-23', [t, loose], [])?.title).toBe('运动一下');
  });

  it('昨晚跑的，对的是昨天那份', () => {
    const t = todo('夜跑'), w = run({ from: T(22, 20), to: T(22, 20, 30) });
    expect(ask({ workouts: [w] }, { todos: [t] })[0].todo?.title).toBe('夜跑');
    expect(ask({ workouts: [w] }, { todos: [t], completions: [done(t, 22)] })[0].todo).toBeUndefined();
    expect(ask({ workouts: [w] }, { todos: [t], completions: [done(t, 23)] })[0].todo?.title).toBe('夜跑');
  });

  it('不是去动一动的、还差好几次的、大事、收起来的、数步数的都不碰', () => {
    for (const t of [
      todo('买跑步鞋'), todo('洗运动服'), todo('看篮球赛'), todo('续费健身会员'), todo('跑步', { frequency: 'count', targetCount: 3 }), todo('跑步', { isBigDeal: true }), todo('跑步', { isActive: false }),
      todo('跑步 8000 步', { stepGoal: 8000 }), todo('跑步', { weekdays: [1] }),
    ]) expect(matchTodo('run', '2026-12-23', [t], []), t.title).toBeUndefined();
    const last = todo('跑步 3 次', { frequency: 'count', targetCount: 3, isLongTerm: true, repeatDaily: false });
    expect(matchTodo('run', '2026-12-23', [last], [done(last, 20, 2)])?.id).toBe(last.id);
  });

  it('继续、坚持这些说法不挡', () => {
    for (const s of ['坚持锻炼 30 分钟', '继续跑步', '跑 5 公里', '跑个步']) expect(matchTodo('run', '2026-12-23', [todo(s)], []), s).toBeDefined();
  });
});

describe('数步数的任务：走够了自己勾上', () => {
  const due = (steps: Record<string, number>, o: Partial<HintInput>) => stepTodosDue({ reading: { steps, workouts: [] }, since: '2026-12-01', now: NOW, todos: [], completions: [], marks: {}, ...o }).map(x => [x.todo.title, x.day]);
  it('今天的、前几天没来得及勾的，都补上；勾过的、没走够的、撤销过的不碰', () => {
    const t = walk(), steps = { '2026-12-20': 9000, '2026-12-21': 7000, '2026-12-22': 8000, '2026-12-23': 8001 };
    expect(due(steps, { todos: [t] })).toEqual([['多走走', '2026-12-20'], ['多走走', '2026-12-22'], ['多走走', '2026-12-23']]);
    expect(due(steps, { todos: [t], completions: [done(t, 22)], marks: { [autoKey(t.id, '2026-12-23')]: 1 } })).toEqual([['多走走', '2026-12-20']]);
    expect(due(steps, { todos: [t], since: '2026-12-23' })).toEqual([['多走走', '2026-12-23']]);
  });
  it('不重复的只勾一次；没建之前、没到日子的不算；不数步数的不碰', () => {
    const steps = { '2026-12-21': 9000, '2026-12-22': 9000, '2026-12-23': 9000 };
    expect(due(steps, { todos: [walk({ repeatDaily: false })] })).toEqual([['多走走', '2026-12-21']]);
    expect(due(steps, { todos: [walk({ createdAt: new Date(2026, 11, 22, 20) })] }).map(x => x[1])).toEqual(['2026-12-22', '2026-12-23']);
    expect(due(steps, { todos: [walk({ weekdays: [2] })] }).map(x => x[1])).toEqual(['2026-12-22']);
    expect(due(steps, { todos: [walk({ stepGoal: undefined })] })).toEqual([]);
  });
});

describe('字怎么写', () => {
  it('距离、时长、日子', () => {
    expect([812, 994, 995, 1000, 5210, 42195].map(m => fmtMeters(m).join(' '))).toEqual(['810 米', '990 米', '1 公里', '1 公里', '5.2 公里', '42.2 公里']);
    expect([42, 60, 90, 120, 200].map(fmtMinutes)).toEqual(['42 分钟', '60 分钟', '1 小时 30 分', '2 小时', '3 小时 20 分']);
    expect(['2026-12-23', '2026-12-22', '2026-12-21', '2026-12-20', '2026-12-17', '2026-12-16', '2026-12-02'].map(d => dayWord(d, NOW))).toEqual(['今天', '昨天', '前天', '周日', '周四', '12 月 16 日', '12 月 2 日']);
    expect([T(23, 7), T(23, 12), T(23, 20), T(22, 7), T(22, 14), T(22, 23), T(22, 2), T(20, 9)].map(t => whenWord(t, NOW))).toEqual(['今早', '今天中午', '今晚', '昨天早上', '昨天下午', '昨晚', '昨天凌晨', '周日']);
  });
  it('清单上的进度：数步数的写走了多少，读不到就只写目标；条不会比勾过的还短', () => {
    expect(progressLook(walk(), { count: 0, target: 1 }, 6204)).toEqual({ text: '6,204/8,000', part: 6204 / 8000 });
    expect(progressLook(walk(), { count: 0, target: 1 }, 9000)).toEqual({ text: '9,000/8,000', part: 1 });
    expect(progressLook(walk(), { count: 0, target: 1 }, null)).toEqual({ text: '8,000 步', part: 0 });
    expect(progressLook(walk(), { count: 1, target: 1 }, 300).part).toBe(1); // 自己直接勾掉的
    expect(progressLook(todo('喝水'), { count: 3, target: 8 }, 6204)).toEqual({ text: '3/8', part: 3 / 8 });
  });
  it('设置页上给他看的是今天最近一次', () => {
    const late = run({ from: T(23, 8), to: T(23, 9) });
    expect(lastWorkoutToday({ steps: {}, workouts: [late, run(), run({ from: T(22, 8), to: T(22, 9) })] }, NOW)?.id).toBe(late.id);
    expect(lastWorkoutToday({ steps: {}, workouts: [] }, NOW)).toBeNull();
  });
  it('每一类自己的名字，自己认得出（记下「瑜伽 42 分钟」之后，换台手机不再问一遍）', () => {
    for (const k of WORKOUT_KINDS) if (k !== 'other') expect(speaksOf(`${kindName(k)} 42 分钟`, k, false), k).toBe(true);
    expect(speaksOf('运动 42 分钟', 'other', true)).toBe(true);
  });
  it('iPhone 那边报的名字，这边都认得；一类都没漏', () => {
    const src = readFileSync('ios/App/App/VelvetHealthPlugin.swift', 'utf8');
    const said = [...src.slice(src.indexOf('func kind(')).matchAll(/return "(\w+)"/g)].map(m => m[1]);
    expect([...said].sort()).toEqual([...WORKOUT_KINDS].sort());
  });
  it('原生回来的收成规矩的样子：缺胳膊少腿的丢掉，不认识的当「运动」', () => {
    expect(cleanReading({
      steps: [{ day: '2026-12-22', n: 9214.4 }, { day: 'x', n: 1 }, null, { day: '2026-12-23', n: 'a' }],
      workouts: [
        { id: 'a', kind: 'run', from: 1000, to: 1861000, minutes: 31, meters: 5210.4 }, { id: 'b', kind: 'quidditch', from: 1000, to: 601000 },
        { id: '', kind: 'run', from: 1, to: 2 }, { id: 'c', kind: 'run', from: 5, to: 5 }, null,
      ],
    })).toEqual({
      steps: { '2026-12-22': 9214, '2026-12-23': 0 },
      workouts: [{ id: 'a', kind: 'run', from: 1000, to: 1861000, minutes: 31, meters: 5210 }, { id: 'b', kind: 'other', from: 1000, to: 601000, minutes: 10 }],
    });
    expect(cleanReading(undefined)).toEqual({ steps: {}, workouts: [] });
  });
  it('步数目标收在能调的范围里，按一千一档', () => {
    expect([8400, 300, 99999, NaN, '8000', undefined].map(clampGoal)).toEqual([8000, STEP_GOAL.min, STEP_GOAL.max, STEP_GOAL.initial, STEP_GOAL.initial, STEP_GOAL.initial]);
  });
  it('两周前处理过的不用再记着', () => {
    expect(pruneMarks({ a: T(1, 0), b: T(20, 0) }, NOW.getTime())).toEqual({ b: T(20, 0) });
  });
});
