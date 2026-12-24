import { toLocalDateKey } from '@/store';
import { AttributeId, WeeklyGoalItem, WeeklyGoalType } from '@/types';

// ── Helper: 本周周一/周日 ──────────────────────────────────
export function getCurrentWeekRange() {
  const now = new Date();
  const day = now.getDay(); // 0=Sun
  const diffMon = day === 0 ? -6 : 1 - day;
  const mon = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffMon);
  const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
  return { weekStart: toLocalDateKey(mon), weekEnd: toLocalDateKey(sun) };
}

// 与 Todos.tsx 同源，刻意小量复制避免页面↔组件反向依赖
export const ATTR_IDS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];
// @copy
export const GOAL_TYPE_LABELS: Record<WeeklyGoalType, string> = {
  activity_count: '活动次数',
  todo_count: '任务完成',
  attr_points: '属性点数',
  total_points: '全属性点数',
  focus_minutes: '专注时长',
};
// @copy
export const GOAL_TYPE_DESCS: Record<WeeklyGoalType, string> = {
  activity_count: '完成指定属性的记录次数',
  todo_count: '完成任务的次数',
  attr_points: '获得指定属性的点数',
  total_points: '所有属性的总获得点数',
  focus_minutes: '在逆境试炼里专注的分钟数',
};
export const ALL_GOAL_TYPES: WeeklyGoalType[] = ['activity_count', 'todo_count', 'attr_points', 'total_points', 'focus_minutes'];
/** 头一次设目标时先勾上的几项。专注时长不在里面：选中的每一项都做到才算达成，这一项要用试炼的人自己勾 */
export const PRESET_GOAL_TYPES: WeeklyGoalType[] = ['activity_count', 'todo_count', 'attr_points', 'total_points'];
/** 设目标时列哪几项：试炼整个关掉的人看不到「专注时长」；已经定进这周的还列着，不然去不掉 */
export const goalTypesFor = (trialOn: boolean, current: readonly WeeklyGoalItem[]): WeeklyGoalType[] =>
  ALL_GOAL_TYPES.filter(t => t !== 'focus_minutes' || trialOn || current.some(g => g.type === t));
/** 步进器一格走多少、能定到多少：专注按一个番茄（25 分钟）走 */
export const goalRange = (type: WeeklyGoalType): { min: number; max: number; step: number } =>
  type === 'focus_minutes' ? { min: 25, max: 3000, step: 25 } : { min: 1, max: 999, step: 1 };
/** 步进器左边那两个字 @copy */
export const goalUnitLabel = (type: WeeklyGoalType): string => (type === 'focus_minutes' ? '目标（分钟）' : '目标');
const DEFAULT_TARGETS: Record<WeeklyGoalType, number> = {
  activity_count: 6,
  todo_count: 10,
  attr_points: 15,
  total_points: 36,
  focus_minutes: 150,
};

// Default goal items template (will be filtered by selection)
export const makeDefaultItem = (type: WeeklyGoalType): WeeklyGoalItem => ({
  type,
  attribute: (type === 'activity_count' || type === 'attr_points') ? 'knowledge' : undefined,
  target: DEFAULT_TARGETS[type],
  current: 0,
});
