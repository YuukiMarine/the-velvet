/**
 * 步数和运动：这台手机上的开关，和「哪些读数处理过了」（第 38 批 kk）。
 *
 * 都只放在本机：不进应用设置（那一行会跟着云同步走，另一台手机不一定有计步、也不一定给过权限），不进备份。
 * 处理过 = 记下了 / 勾掉了 / 点过叉 / 数步数的任务那天替他勾过了。记下以后又删了的，也不回头再问。
 * 单独一个文件、不碰 store：store 勾任务时也要来记一笔。
 */
import { STEP_GOAL, pruneMarks, sinceDay } from '@/utils/health';

export interface HealthPrefs {
  on: boolean;
  /** 一天走到多少步才问 */
  goal: number;
  /** 运动也算（iPhone） */
  workouts: boolean;
  /** 从哪天起算：打开开关的前一天。以前的不翻旧账 */
  since: string;
}

const PREFS_KEY = 'velvet:health.v1';
/** 清空数据时一并清掉（localCaches）：那几条记录没了，再问一次才对 */
export const HEALTH_MARKS_KEY = 'velvet:healthMarks.v1';

const read = (key: string): Record<string, unknown> => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {};
  } catch { return {}; }
};
const write = (key: string, v: unknown): void => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* 存不下：这一次照样算数，下次再问一遍 */ } };

/** 步数目标收在能调的范围里，按档取整 */
export const clampGoal = (n: unknown): number =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(STEP_GOAL.max, Math.max(STEP_GOAL.min, Math.round(n / STEP_GOAL.step) * STEP_GOAL.step)) : STEP_GOAL.initial;

export function readHealthPrefs(now = new Date()): HealthPrefs {
  const p = read(PREFS_KEY);
  return {
    on: p.on === true,
    goal: clampGoal(p.goal),
    workouts: p.workouts !== false,
    since: typeof p.since === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(p.since) ? p.since : sinceDay(now),
  };
}
export const writeHealthPrefs = (p: HealthPrefs): void => write(PREFS_KEY, p);

export function readHealthMarks(now = Date.now()): Record<string, number> {
  const all = read(HEALTH_MARKS_KEY);
  return pruneMarks(Object.fromEntries(Object.entries(all).filter((e): e is [string, number] => typeof e[1] === 'number')), now);
}

const listeners = new Set<() => void>();
/** 处理过的变了（healthRun 听着，首页那张卡跟着换） */
export const onHealthMarks = (cb: () => void): void => { listeners.add(cb); };
function save(marks: Record<string, number>): void {
  write(HEALTH_MARKS_KEY, marks);
  listeners.forEach(cb => cb());
}
export function markHealth(keys: readonly string[], now = Date.now()): void {
  if (keys.length) save({ ...readHealthMarks(now), ...Object.fromEntries(keys.map(k => [k, now])) });
}
export function unmarkHealth(keys: readonly string[]): void {
  save(Object.fromEntries(Object.entries(readHealthMarks()).filter(([k]) => !keys.includes(k))));
}
