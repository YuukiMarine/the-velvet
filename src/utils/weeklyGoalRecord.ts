/**
 * 「本周目标达成」那条记录上的字（第 38 批 y）。
 *
 * V2.8.0 起有一段时间这句话写坏了：设了奖励文案的，历史里留下的是「本周目标达成！奖知识 +7{goal.reward}）」——
 * 花括号里该填的奖励没填进去。新的照这里写；旧的开机时按那一周的目标补回来（只认写坏过的，别的一个字不动）。
 */
import type { Activity, WeeklyGoal } from '@/types';

export const weeklyGoalRecordText = (attrName: string, points: number, reward?: string): string =>
  `本周目标达成！${attrName} +${points}${reward?.trim() ? `（奖励：${reward.trim()}）` : ''}`;

const BROKEN = '{goal.reward}）';
/** 记录和「达成」是同一下写的，前后差不了一分钟 */
const SAME_MOMENT_MS = 60_000;

/** 写坏过的 → 补好的那一句；没写坏的返回 null。找不到那一周的目标（删掉了）就只去掉那截花括号 */
export function repairedGoalText(a: Pick<Activity, 'category' | 'description' | 'date'>, goals: readonly WeeklyGoal[]): string | null {
  if (a.category !== 'weekly_goal' || !a.description.includes(BROKEN)) return null;
  const head = a.description.split(BROKEN).join('').replace(/^本周目标达成！奖/, '本周目标达成！');
  const at = new Date(a.date).getTime();
  const goal = goals.find((g) => g.completedAt && Math.abs(new Date(g.completedAt).getTime() - at) <= SAME_MOMENT_MS);
  return goal?.reward.trim() ? `${head}（奖励：${goal.reward.trim()}）` : head;
}
