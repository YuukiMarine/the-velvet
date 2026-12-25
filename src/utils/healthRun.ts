/**
 * 步数和运动（第 38 批 kk）：读数进来、首页问一句、记下、数步数的任务自己勾上。规则在 utils/health，这里只管接线。
 *
 * 读数只在内存里：开 App、回前台时现读，不落库、不同步。落到本机的只有开关和「处理过哪些」（healthPrefs）。
 * 记下来的那条是普通记录，打着 fromHealth 的记号跟着云同步走，不给 AI 看（healthBorn）。
 *
 * 【记在哪天】步数记在那天的最后，运动记在做完的那一刻，塔罗加成也按那天算。前几天的算补记：点数照给，不补连续天数。
 */
import { useMemo } from 'react';
import { create } from 'zustand';
import { v5 as uuidv5 } from 'uuid';
import { db } from '@/db';
import { useAppStore } from '@/store';
import { catchUpFirst } from '@/services/sync';
import { showLkToast } from '@/components/ledger/ui/toast';
import { trialDayKey as dayKeyOf } from '@/utils/trial';
import { HEALTH_BACK_DAYS, autoKey, commas, countsSteps, healthHints, lastMoment, sinceDay, stepTodosDue, type HealthHint, type HealthReading } from '@/utils/health';
import { clampGoal, markHealth, onHealthMarks, readHealthMarks, readHealthPrefs, unmarkHealth, writeHealthPrefs, type HealthPrefs } from '@/utils/healthPrefs';
import { healthDevice, healthSupported, readHealth, turnHealth, type HealthDevice } from '@/utils/nativeHealth';
import type { AttributeId, Todo } from '@/types';

interface HealthLive extends HealthPrefs {
  /** 这台手机数得了什么；null = 没有这一样（网页、老安装包），或者还没问过 */
  device: HealthDevice | null;
  /** 最近一次读到的；没读过、没读成是 null */
  reading: HealthReading | null;
  readAt: number;
  marks: Record<string, number>;
}
export const useHealth = create<HealthLive>(() => ({ ...readHealthPrefs(), device: null, reading: null, readAt: 0, marks: readHealthMarks() }));
onHealthMarks(() => useHealth.setState({ marks: readHealthMarks() }));

const savePrefs = (p: Partial<HealthPrefs>): void => {
  const { on, goal, workouts, since } = { ...useHealth.getState(), ...p };
  writeHealthPrefs({ on, goal, workouts, since });
  useHealth.setState({ on, goal, workouts, since });
};

/** App 一挂上问一次：这台手机有没有这一样 */
export async function bootHealth(): Promise<void> {
  if (!healthSupported()) return;
  const device = await healthDevice();
  useHealth.setState({ device });
  if (device?.counting && !useHealth.getState().on) void turnHealth(false); // 网页这头清过数据，原生那头还在数：停下
}

let reading: Promise<void> | null = null;
/** 现读一遍。同时来几个只读一次；关着不读 */
export function refreshHealth(): Promise<void> {
  if (!useHealth.getState().on || !healthSupported()) return Promise.resolve();
  reading ??= readHealth(HEALTH_BACK_DAYS + 1)
    .then(r => { if (useHealth.getState().on) useHealth.setState({ reading: r, readAt: Date.now() }); })
    .finally(() => { reading = null; });
  return reading;
}

/** 拨开关。开：先要权限，没给就还是关着（返回之后的样子，卡片照着说缺什么） */
export async function setHealthOn(on: boolean): Promise<HealthDevice | null> {
  const device = await turnHealth(on) ?? useHealth.getState().device;
  useHealth.setState({ device });
  if (on && (!device?.able || device.denied)) return device;
  savePrefs(on ? { on, since: sinceDay(new Date()) } : { on });
  if (on) await refreshHealth(); else useHealth.setState({ reading: null, readAt: 0 });
  return device;
}
export const setHealthGoal = (goal: number): void => savePrefs({ goal: clampGoal(goal) });
export const setHealthWorkouts = (workouts: boolean): void => savePrefs({ workouts });

// ── 首页问的那一句 ────────────────────────────────────────────────

const hintsNow = (): HealthHint[] => {
  const { on, goal, workouts, since, reading: r, marks } = useHealth.getState(), app = useAppStore.getState();
  return !on || !r || !app.user ? [] : healthHints({
    reading: r, goal, workouts, since, marks, now: new Date(),
    activities: app.activities, todos: app.todos, completions: app.todoCompletions, rules: app.settings.keywordRules,
  });
};
export function useHealthHints(): HealthHint[] {
  const live = useHealth(), activities = useAppStore(s => s.activities), todos = useAppStore(s => s.todos), completions = useAppStore(s => s.todoCompletions);
  const rules = useAppStore(s => s.settings.keywordRules), user = useAppStore(s => s.user);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- hintsNow 现取这几样的当前值，这里只管什么时候重算
  return useMemo(hintsNow, [live, activities, todos, completions, rules, user]);
}

/** 记下的那条：撤回时用 */
export interface HintDone {
  hint: HealthHint;
  activityId: string;
  /** 勾掉的是哪条任务 */
  ticked?: string;
  unlockHints: { achievements: number; skills: number };
}
/** 自己改过的：写了什么、给几点 */
export interface HintEdit { text: string; points: Record<string, number>; important?: boolean; wishId?: string }

const isLate = (day: string): boolean => day !== dayKeyOf(new Date());
const doing = new Set<string>();

/**
 * 记下 / 勾掉。先记上「处理过」再动手，免得勾完那一瞬间又冒出来问；没成就擦掉，还在那儿等着。
 * 勾任务是用户自己说「这件做了」，和在首页勾一样，不打记号；时刻不带读数里的（几点跑完的），今天的就是现在，前几天的记在那天最后。
 */
export async function acceptHint(hint: HealthHint, edit?: HintEdit): Promise<HintDone | null> {
  if (doing.has(hint.id)) return null;
  doing.add(hint.id);
  const app = useAppStore.getState(), late = isLate(hint.day) ? { backfilled: true } : {};
  try {
    markHealth(hint.keys);
    if (hint.todo && !edit) {
      const r = await app.completeTodo(hint.todo.id, isLate(hint.day) ? { at: new Date(lastMoment(hint.day)), ...late } : undefined);
      return r ? { hint, ticked: hint.todo.id, ...r } : null; // null = 在别处刚勾掉了
    }
    const r = await app.addActivity(edit?.text ?? hint.text, edit?.points ?? hint.points, 'local', {
      date: new Date(hint.at), onTheSpot: true, fromHealth: hint.keys, important: edit?.important, wishId: edit?.wishId, ...late,
    });
    return { hint, ...r };
  } catch (e) {
    unmarkHealth(hint.keys);
    throw e;
  } finally { doing.delete(hint.id); }
}
export const skipHint = (hint: HealthHint): void => markHealth(hint.keys);
export const unskipHint = (hint: HealthHint): void => unmarkHealth(hint.keys);
export async function undoHint(d: HintDone): Promise<void> {
  await useAppStore.getState().deleteActivity(d.activityId, d.ticked ? { ofTodo: d.ticked } : undefined);
  unmarkHealth(d.hint.keys);
}

// ── 数步数的任务 ──────────────────────────────────────────────────

export interface Walked { title: string; goal: number; day: string; activityId: string }
/** 两台手机各勾了一遍的话，同步之后也还是同一条 */
const NS = '0d5b7f7a-3a64-4a55-8a53-3d0b1f5e9c21';
const CATCH_UP_MS = 2500;

/** 走够了的勾上（今天的，和前几天没打开 App 的）。先读一遍步数；outside 收 App 外面做的时一道来 */
export async function takeSteps(): Promise<Walked[]> {
  await refreshHealth();
  const due = () => {
    const { reading: r, since, marks, on } = useHealth.getState(), { todos, todoCompletions } = useAppStore.getState();
    return on && r ? stepTodosDue({ reading: r, since, marks, todos, completions: todoCompletions, now: new Date() }) : [];
  };
  if (!due().length) return [];
  await catchUpFirst(CATCH_UP_MS); // 别的设备上已经勾过的，先接过来
  const out: Walked[] = [];
  for (const { todo, day } of due()) {
    const key = autoKey(todo.id, day), id = uuidv5(key, NS);
    if (await db.activities.get(id)) { markHealth([key]); continue; }
    const r = await useAppStore.getState().completeTodo(todo.id, { id, ...(isLate(day) ? { at: new Date(lastMoment(day)), backfilled: true } : {}) });
    if (r) out.push({ title: todo.title, goal: todo.stepGoal!, day, activityId: id });
  }
  return out;
}

/** 今天到现在走了几步；没开、没读到是 null */
export function useStepsToday(): number | null {
  return useHealth(s => (s.on && s.reading ? s.reading.steps[dayKeyOf(new Date())] ?? null : null));
}

/** 在首页点了数步数的任务：还没走够的，先说一声，不当场勾掉。true = 说了，这一下不算 @copy */
export function holdStepTick(todo: Todo): boolean {
  if (!countsSteps(todo)) return false;
  const { on, reading: r } = useHealth.getState(), n = on ? r?.steps[dayKeyOf(new Date())] ?? 0 : 0;
  if (!n || n >= todo.stepGoal!) return false; // 读不到就听他的
  showLkToast({
    text: `现在 ${commas(n)} 步\n走到 ${commas(todo.stepGoal!)} 会自己勾上`, icon: 'flag',
    action: { label: '直接勾掉', run: () => useAppStore.getState().completeTodo(todo.id) },
  });
  return true;
}

export const pointsOf = (p: Record<AttributeId, number>, names: Record<string, string>): string =>
  (Object.keys(p) as AttributeId[]).filter(k => p[k] > 0).map(k => `${names[k]} +${p[k]}`).join('，');
