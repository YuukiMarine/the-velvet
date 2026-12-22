/**
 * 菜单页要显示的「自己的状态 / 目标」。三个频道的主菜单各自画，这里只负责取数。
 * 目标只给百分比，名字不在菜单上出现（点开资料卡才看得到）。
 */
import { useAppStore } from '@/store';
import { liveStatus, type StatusPreset } from '@/constants/profileStatus';
import { buildGoalSnapshot, goalPercent } from '@/utils/profilePresence';

/** 自己的状态预设与目标百分比；都跟着 store 刷新 */
export function useMyPresence(): { preset: StatusPreset | null; pct: number | null } {
  const profileStatus = useAppStore(s => s.settings.profileStatus);
  const profileGoal = useAppStore(s => s.settings.profileGoal);
  // 订阅这几样：宣告卡本身、待办与完成记录（「按待办」的宣告卡进度从这儿算）
  useAppStore(s => s.callingCards);
  useAppStore(s => s.todos);
  useAppStore(s => s.todoCompletions);
  const goal = profileGoal ? buildGoalSnapshot(useAppStore.getState()) : null;
  return { preset: liveStatus(profileStatus), pct: goal ? goalPercent(goal) : null };
}
