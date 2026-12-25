/**
 * 步数和运动（第 38 批 kk）：手机记到的，怎么变成首页问的那一句。纯函数，不碰 store、不碰原生。
 *
 * 【步数】只说已经过完的日子——数字不会再变；够了自己定的目标才说，最多往前看 3 天。
 * 【运动】（只有 iPhone 读得到）满 10 分钟的，同一天同一类合成一条；步行不单说，和步数是一回事。
 *   加几点走用户自己的关键词规则，和自己写「跑步」一样。
 * 【不说第二遍】记下了、勾掉了、点过叉的，都按读数自己的编号记着；那天自己已经写过「跑步」、做完过「晨跑」的，也不再问。
 * 【正好有这么一条任务】那天该做、还没做，又对得上（晨跑 ↔ 跑步）：勾掉它，不另记一条。
 *
 * 读数只留在这台手机上，由它们记下的那几条不给 AI 看：见 utils/healthBorn。
 */
import { copyTable, copyText } from '@/i18n/core';
import { trialDayKey as dayKeyOf } from '@/utils/trial';
import { pointsByKeywords } from '@/utils/keywordPoints';
import { todoCount, todoTarget } from '@/utils/todoCount';
import type { Activity, AttributeId, KeywordRule, Todo, TodoCompletion } from '@/types';

/** 往前看几天 */
export const HEALTH_BACK_DAYS = 3;
/** 运动满几分钟才算 */
export const WORKOUT_MIN = 10;
export const STEP_GOAL = { initial: 8000, min: 1000, max: 50000, step: 1000 } as const;

/** 各类运动：叫什么、哪些说法算它。iPhone 那边按这几个名字报（VelvetHealthPlugin.swift） */
const KINDS = copyTable({
  run: ['跑步', /跑步|[晨夜慢长]跑|跑[个了]?(?:一圈|圈|步)|马拉松|跑了?\s*[\d一二三四五六七八九十半]/],
  ride: ['骑行', /骑行|骑车|单车|自行车|骑了/],
  swim: ['游泳', /游泳|蛙泳|自由泳|游了/],
  yoga: ['瑜伽', /瑜[伽珈]/],
  strength: ['力量训练', /力量|[举撸]铁|器械|哑铃|杠铃|深蹲|卧推|硬拉/],
  hiit: ['间歇训练', /hiit|tabata|间歇|燃脂|有氧/i],
  row: ['划船', /划船/],
  elliptical: ['椭圆机', /椭圆机|有氧/],
  stairs: ['爬楼', /爬楼|楼梯机/],
  rope: ['跳绳', /跳绳/],
  dance: ['跳舞', /跳舞|舞蹈|练舞|街舞|芭蕾|广场舞/],
  pilates: ['普拉提', /普拉提/],
  stretch: ['拉伸', /拉伸|柔韧/],
  hike: ['徒步', /徒步|爬山|登山|远足/],
  climb: ['攀岩', /攀岩|抱石/],
  basketball: ['打篮球', /篮球/],
  football: ['踢足球', /足球|踢球/],
  badminton: ['打羽毛球', /羽毛球/],
  pingpong: ['打乒乓球', /乒乓/],
  tennis: ['打网球', /网球/],
  volleyball: ['打排球', /排球/],
  ski: ['滑雪', /滑雪/],
  skate: ['滑冰', /滑冰|溜冰|轮滑|滑板/],
  martial: ['练搏击', /拳击|搏击|散打|泰拳|柔道|武术|跆拳道/],
  taichi: ['打太极', /太极/],
  golf: ['打高尔夫', /高尔夫/],
  wheelchair: ['轮椅行进', /轮椅/],
  other: ['运动', /(?!)/],
} as const satisfies Record<string, readonly [string, RegExp]>);
export type WorkoutKind = keyof typeof KINDS;
export const WORKOUT_KINDS = Object.keys(KINDS) as WorkoutKind[];
/** 泛泛的说法：哪类运动都对得上 */
const ANY = /运动|锻炼|健身/;
/** 说的不是去动一动，是围着它转的事：买跑鞋、洗运动服、看球赛 */
const AROUND = /[买洗退看修订办写查]|鞋|服|衣|裤|票|[球比]赛|充值|续费|会员|教程|视频/;

export interface Workout {
  id: string;
  kind: WorkoutKind;
  /** 起止（ms） */
  from: number;
  to: number;
  minutes: number;
  /** 走了多远（米）；没有距离的运动没有 */
  meters?: number;
}

export interface HealthReading {
  /** 每天几步（YYYY-MM-DD → 步数）；读不到的日子没有这一格 */
  steps: Record<string, number>;
  workouts: Workout[];
}

export interface HealthHint {
  /** 这一行是哪一条：steps:2026-12-22 / run:2026-12-22 */
  id: string;
  kind: 'steps' | WorkoutKind;
  /** 算在哪天、哪一刻 */
  day: string;
  at: number;
  /** 盖住了哪几样读数：记下、勾掉、不要了，都记在它们名下 */
  keys: string[];
  /** 「昨天走了」「9,214」「步」；没有距离的运动是「瑜伽」「42」「分钟」 */
  head: readonly [string, string, string];
  /** 数字后面补一句：「够 8,000 步了」「昨晚 42 分钟」；没什么好补的是空的 */
  note: string;
  /** 记下来写的那句 */
  text: string;
  points: Record<AttributeId, number>;
  /** 那天正好有这么一条任务 */
  todo?: { id: string; title: string };
}

/** 6204 → 6,204 */
export const commas = (n: number): string => String(Math.round(n)).replace(/\B(?=(?:\d{3})+$)/g, ',');
const dayBefore = (now: Date, n: number): string => dayKeyOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));

/** 5.2 公里 / 800 米 @copy */
export function fmtMeters(m: number): readonly [string, string] {
  if (m < 995) return [String(Math.round(m / 10) * 10), '米'];
  return [(m / 1000).toFixed(1).replace(/\.0$/, ''), '公里'];
}
// @copy
export const fmtMinutes = (min: number): string => (min < 90 ? `${min} 分钟` : `${Math.floor(min / 60)} 小时${min % 60 ? ` ${min % 60} 分` : ''}`);

/** 是这七天里的哪天：0 = 今天、1 = 昨天；更早的没有 */
const daysAgo = (day: string, now: Date) => [0, 1, 2, 3, 4, 5, 6].find(n => dayBefore(now, n) === day);
/** 哪天：昨天 / 前天 / 周六；一星期以前的说日子 @copy */
export function dayWord(day: string, now: Date): string {
  const i = daysAgo(day, now), [y, m, d] = day.split('-').map(Number);
  if (i === undefined) return `${m} 月 ${d} 日`;
  return ['今天', '昨天', '前天'][i] ?? ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(y, m - 1, d).getDay()];
}
/** 界面上折行时，数字和它的单位不拆开 */
export const tight = (s: string): string => s.replace(/ /g, '\u00a0');

/** 哪天的什么时候：今早 / 昨晚 / 前天 @copy */
export function whenWord(at: number, now: Date): string {
  const key = dayKeyOf(new Date(at)), n = daysAgo(key, now), h = new Date(at).getHours();
  if (n !== 0 && n !== 1) return dayWord(key, now);
  if (h >= 18) return n ? '昨晚' : '今晚';
  if (h >= 5 && h < 11) return n ? '昨天早上' : '今早';
  return `${dayWord(key, now)}${h < 5 ? '凌晨' : h < 13 ? '中午' : '下午'}`;
}

export const kindName = (k: WorkoutKind): string => copyText(KINDS[k][0]);
export const isWorkoutKind = (k: unknown): k is WorkoutKind => typeof k === 'string' && Object.prototype.hasOwnProperty.call(KINDS, k);

/** 这句话说的是不是这类运动。loose = 泛泛的「运动」「健身」也算 */
export const speaksOf = (text: string, kind: WorkoutKind, loose: boolean): boolean =>
  !AROUND.test(text) && (KINDS[kind][1].test(text) || (loose && ANY.test(text)));

/** 自己写过那天走了多少步 */
const speaksOfSteps = (text: string): boolean => /\d[\d,，]*\s*[多几]?\s*步|步数|万步/.test(text);

/** 照用户的关键词规则给点；这类运动没有对应的词，就按「运动」；「运动」也删掉了的，灵巧 +1 */
export function workoutPoints(kind: WorkoutKind, rules: readonly KeywordRule[]): Record<AttributeId, number> {
  for (const word of [KINDS[kind][0], '运动', '健身']) { // 规则里写的是原来那几个词，换了主题包也按它找
    const p = pointsByKeywords(word, rules);
    if (Object.values(p).some(v => v > 0)) return p;
  }
  return STEP_POINTS;
}
export const STEP_POINTS: Record<AttributeId, number> = { knowledge: 0, guts: 0, dexterity: 1, kindness: 0, charm: 0 };

export const stepsKey = (day: string): string => `steps:${day}`;
/** 运动自己的编号很长，取头一段就认得出（只在这几天里比） */
export const workoutKey = (id: string): string => `w:${id.replace(/-/g, '').slice(0, 12).toLowerCase()}`;
/** 数步数的任务，哪天自己勾过了 */
export const autoKey = (todoId: string, day: string): string => `todo:${todoId}:${day}`;

/** 算在开始那天（半夜出去跑的算昨晚，和逆境试炼一个规矩）；记在做完的那一刻，过了零点的记在那天的最后 */
const dayOf = (w: Workout): string => dayKeyOf(new Date(w.from));
export const lastMoment = (day: string): number => new Date(`${day}T23:59:00`).getTime();

const lap = (a: Workout, b: Workout): number => Math.min(a.to, b.to) - Math.max(a.from, b.from);
/**
 * 同一次运动，手表记了一遍、别的 App 又往「健康」里写了一遍：时间大半重着的只留一份（有距离的优先，再看谁长）。
 * 说不清是什么运动的（other）让着说得清的。返回留下的，和各自盖住的编号。
 */
export function mergeTwins(list: readonly Workout[]): Array<Workout & { ids: string[] }> {
  const rank = (w: Workout) => (w.kind === 'other' ? 0 : 1e9) + (w.meters ? 1e6 : 0) + w.minutes;
  const kept: Array<Workout & { ids: string[] }> = [];
  for (const w of [...list].sort((a, b) => rank(b) - rank(a) || a.from - b.from)) {
    const twin = kept.find(k => (k.kind === w.kind || w.kind === 'other') && lap(k, w) > Math.min(k.to - k.from, w.to - w.from) * 0.5);
    if (twin) twin.ids.push(w.id); else kept.push({ ...w, ids: [w.id] });
  }
  return kept.sort((a, b) => a.from - b.from);
}

/** 数步数的任务：走到 stepGoal 自己勾上 */
export const countsSteps = (t: Pick<Todo, 'stepGoal'> | undefined): boolean => (t?.stepGoal ?? 0) > 0;

/** 任务行上的进度：数步数的按步数走，这台设备读不到就只说要走到多少；别的按次数 */
export function progressLook(t: Pick<Todo, 'stepGoal'>, p: { count: number; target: number }, steps: number | null): { text: string; part: number } {
  const part = Math.min(1, p.count / p.target);
  if (!countsSteps(t)) return { text: `${p.count}/${p.target}`, part };
  const goal = t.stepGoal!;
  return steps === null ? { text: `${commas(goal)} 步`, part } : { text: `${commas(steps)}/${commas(goal)}`, part: Math.max(part, Math.min(1, steps / goal)) };
}

/** 那天该做这条吗（不管做完没有） */
const dueOn = (t: Todo, day: string): boolean =>
  !t.isBigDeal && dayKeyOf(t.createdAt) <= day && (!t.startDate || t.startDate <= day) && (!t.weekdays?.length || t.weekdays.includes(new Date(`${day}T12:00:00`).getDay()));
const openOn = (t: Todo, day: string): boolean => t.isActive && !t.archivedAt && dueOn(t, day);

export interface HintInput {
  reading: HealthReading;
  goal: number;
  /** 运动也算 */
  workouts: boolean;
  /** 从哪天起算（打开开关的前一天）：刚打开时不翻旧账 */
  since: string;
  now: Date;
  activities: readonly Activity[];
  todos: readonly Todo[];
  completions: readonly TodoCompletion[];
  rules: readonly KeywordRule[];
  /** 这台手机上处理过的 */
  marks: Readonly<Record<string, number>>;
}

/** 首页该问的那几句，要紧的在前 */
export function healthHints(i: HintInput): HealthHint[] {
  const { now, reading } = i;
  const today = dayKeyOf(now);
  const days = Array.from({ length: HEALTH_BACK_DAYS + 1 }, (_, n) => dayBefore(now, n)).filter(d => d >= i.since);
  // 那几天自己写过、做完过什么；手机记下的那几条盖住了哪些读数
  const own = new Map<string, string[]>(), taken = new Set(Object.keys(i.marks));
  for (const a of i.activities) {
    for (const k of a.fromHealth ?? []) taken.add(k);
    const day = dayKeyOf(a.date);
    if (a.category || a.fromHealth || !days.includes(day)) continue;
    const list = own.get(day);
    if (list) list.push(a.description); else own.set(day, [a.description]);
  }
  const wrote = (day: string, test: (text: string) => boolean): boolean => !!own.get(day)?.some(test);
  const out: Array<HealthHint & { rank: number }> = [];

  for (const [n, day] of days.entries()) {
    if (day === today) continue; // 今天还在走
    const steps = Math.round(reading.steps[day] ?? 0);
    if (steps < i.goal || taken.has(stepsKey(day)) || wrote(day, speaksOfSteps)) continue;
    // 那天有数步数的任务：由它来说，不单提
    if (i.todos.some(t => countsSteps(t) && (openOn(t, day) || i.completions.some(c => c.todoId === t.id && c.date === day)))) continue;
    // @copy
    out.push({
      id: stepsKey(day), kind: 'steps', day, at: lastMoment(day), keys: [stepsKey(day)],
      head: [`${dayWord(day, now)}走了`, commas(steps), '步'], note: `够 ${commas(i.goal)} 步了`, text: `走了 ${commas(steps)} 步`,
      points: STEP_POINTS, rank: n === 1 ? 0 : n * 10 + 5,
    });
  }

  if (i.workouts) {
    const fresh = mergeTwins(reading.workouts).filter(w => w.minutes >= WORKOUT_MIN && days.includes(dayOf(w)) && !w.ids.some(id => taken.has(workoutKey(id))));
    const groups = new Map<string, typeof fresh>();
    for (const w of fresh) {
      const id = `${w.kind}:${dayOf(w)}`;
      const g = groups.get(id);
      if (g) g.push(w); else groups.set(id, [w]);
    }
    for (const [id, g] of groups) {
      const kind = g[0].kind, last = g[g.length - 1], day = dayOf(last), at = dayKeyOf(new Date(last.to)) === day ? last.to : lastMoment(day);
      if (wrote(day, text => speaksOf(text, kind, kind === 'other'))) continue;
      const minutes = g.reduce((n, w) => n + w.minutes, 0), meters = g.reduce((n, w) => n + (w.meters ?? 0), 0);
      const far = meters >= 50 ? fmtMeters(meters) : null, name = kindName(kind), long = fmtMinutes(minutes);
      const when = day === today ? '' : whenWord(at, now);
      const todo = matchTodo(kind, day, i.todos, i.completions);
      const m = /^(\S+) (.+)$/.exec(long) ?? ['', long, ''];
      out.push({
        id, kind, day, at, keys: g.flatMap(w => w.ids.map(workoutKey)),
        head: far ? [name, far[0], far[1]] : [name, m[1], m[2]],
        note: far ? (when ? `${when} ${long}` : long) : when,
        text: far ? `${name} ${far[0]} ${far[1]}，${long}` : `${name} ${long}`,
        points: workoutPoints(kind, i.rules),
        ...(todo ? { todo: { id: todo.id, title: todo.title } } : {}),
        rank: days.indexOf(day) * 10 + 1,
      });
    }
  }
  return out.sort((a, b) => a.rank - b.rank || b.at - a.at).map(({ rank: _rank, ...h }) => h);
}

/** 那天该做、还没做、再勾一下就做完，又对得上的任务：说得准的（晨跑）在泛泛的（运动一下）前面 */
export function matchTodo(kind: WorkoutKind, day: string, todos: readonly Todo[], completions: readonly TodoCompletion[]): Todo | undefined {
  const can = todos.filter(t => openOn(t, day) && !countsSteps(t) && todoTarget(t) - todoCount(t, completions.filter(c => c.todoId === t.id), day) === 1);
  return can.find(t => speaksOf(t.title, kind, false)) ?? can.find(t => speaksOf(t.title, kind, true));
}

/** 走够了、还没勾上的「数步数」任务。一天只替他勾一次：撤销了的不再勾回去 */
export function stepTodosDue(i: Pick<HintInput, 'reading' | 'since' | 'now' | 'todos' | 'completions' | 'marks'>): Array<{ todo: Todo; day: string }> {
  const out: Array<{ todo: Todo; day: string }> = [];
  for (const todo of i.todos) {
    if (!countsSteps(todo) || !todo.isActive || todo.archivedAt) continue;
    const rows = i.completions.filter(c => c.todoId === todo.id);
    for (let n = HEALTH_BACK_DAYS; n >= 0; n--) {
      const day = dayBefore(i.now, n);
      if (day < i.since || !dueOn(todo, day) || i.marks[autoKey(todo.id, day)]) continue;
      if (todoCount(todo, rows, day) >= todoTarget(todo) || (i.reading.steps[day] ?? 0) < todo.stepGoal!) continue;
      out.push({ todo, day });
      if (!todo.repeatDaily) break; // 做完一次就收走了
    }
  }
  return out;
}

/** 今天的运动里最近的一次：设置页上给他看读到了什么 */
export function lastWorkoutToday(r: HealthReading, now: Date): Workout | null {
  const today = dayKeyOf(now), list = mergeTwins(r.workouts).filter(w => dayOf(w) === today);
  return list[list.length - 1] ?? null;
}

/** 14 天前处理过的不用再记着：最多只往回看 3 天 */
export function pruneMarks(marks: Readonly<Record<string, number>>, now: number): Record<string, number> {
  return Object.fromEntries(Object.entries(marks).filter(([, at]) => now - at < 14 * 86400000));
}

/** 打开开关那一刻定下的「从哪天起算」：昨天 */
export const sinceDay = (now: Date): string => dayBefore(now, 1);
