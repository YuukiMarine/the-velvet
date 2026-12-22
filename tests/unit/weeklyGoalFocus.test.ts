import { describe, expect, it, vi } from 'vitest';
import type { WeeklyGoal } from '@/types';

vi.mock('@/store', () => ({ toLocalDateKey: () => '2026-12-21' }));

import {
  ALL_GOAL_TYPES, GOAL_TYPE_DESCS, GOAL_TYPE_LABELS, PRESET_GOAL_TYPES, goalRange, goalTypesFor, goalUnitLabel, makeDefaultItem,
} from '@/components/weeklyGoal/weeklyGoalShared';
import { repairedGoalText, weeklyGoalRecordText } from '@/utils/weeklyGoalRecord';

/** 本周目标加「专注时长」、「达成」那句话写坏过的补回来（第 38 批 y） */
describe('本周目标：专注时长', () => {
  it('列得出来、不会先替他勾上（选中的每一项都做到才算达成）', () => {
    expect(ALL_GOAL_TYPES).toContain('focus_minutes');
    expect(PRESET_GOAL_TYPES).toEqual(['activity_count', 'todo_count', 'attr_points', 'total_points']);
    for (const t of ALL_GOAL_TYPES) expect([GOAL_TYPE_LABELS[t], GOAL_TYPE_DESCS[t], makeDefaultItem(t).target > 0]).toEqual([expect.any(String), expect.any(String), true]);
  });

  it('按一个番茄一格走；默认值正好落在格子上', () => {
    const r = goalRange('focus_minutes');
    expect(r.step).toBe(25);
    expect(makeDefaultItem('focus_minutes').target % r.step).toBe(0);
    expect(goalRange('todo_count')).toEqual({ min: 1, max: 999, step: 1 });
    expect([goalUnitLabel('focus_minutes'), goalUnitLabel('attr_points')]).toEqual(['目标（分钟）', '目标']);
  });

  it('试炼整个关掉的人看不到它；这周已经定了的还列着，不然去不掉', () => {
    expect(goalTypesFor(true, [])).toEqual(ALL_GOAL_TYPES);
    expect(goalTypesFor(false, [])).toEqual(PRESET_GOAL_TYPES);
    expect(goalTypesFor(false, [makeDefaultItem('focus_minutes')])).toContain('focus_minutes');
  });
});

describe('「本周目标达成」那条记录', () => {
  const goal = (completedAt: string, reward: string): WeeklyGoal => ({
    id: completedAt, weekStart: '2026-12-14', weekEnd: '2026-12-20', goals: [], reward, completed: true, completedAt: new Date(completedAt), createdAt: new Date('2026-12-14T09:00:00'),
  });
  const rec = (description: string) => ({ description, date: new Date('2026-12-19T20:00:05'), category: 'weekly_goal' as const });

  it('新写的：奖励填得进去，没设奖励就不带括号', () => {
    expect(weeklyGoalRecordText('知识', 7, '吃火锅')).toBe('本周目标达成！知识 +7（奖励：吃火锅）');
    expect(weeklyGoalRecordText('知识', 5, '  ')).toBe('本周目标达成！知识 +5');
    expect(weeklyGoalRecordText('知识', 5)).toBe('本周目标达成！知识 +5');
  });

  it('写坏过的：照那一周的目标补回来（按达成的时刻认）', () => {
    const goals = [goal('2026-12-12T20:00:00', '看电影'), goal('2026-12-19T20:00:04', '吃火锅')];
    expect(repairedGoalText(rec('本周目标达成！奖知识 +7{goal.reward}）'), goals)).toBe('本周目标达成！知识 +7（奖励：吃火锅）');
    // 那一周的目标删掉了：只去掉那截花括号
    expect(repairedGoalText(rec('本周目标达成！奖知识 +7{goal.reward}）'), [])).toBe('本周目标达成！知识 +7');
    // 从备份 / 云端读回来的时刻是字符串也认
    const fromJson = JSON.parse(JSON.stringify(goals)) as WeeklyGoal[];
    expect(repairedGoalText(rec('本周目标达成！奖知识 +7{goal.reward}）'), fromJson)).toBe('本周目标达成！知识 +7（奖励：吃火锅）');
  });

  it('没写坏的、自己写了这几个字的：一个字不动；补过的不会再补一遍', () => {
    const goals = [goal('2026-12-19T20:00:04', '吃火锅')];
    expect(repairedGoalText(rec('本周目标达成！奖知识 +7'), goals)).toBeNull();
    expect(repairedGoalText({ ...rec('今天研究了 {goal.reward}）'), category: undefined }, goals)).toBeNull();
    const fixed = repairedGoalText(rec('本周目标达成！奖知识 +7{goal.reward}）'), goals)!;
    expect(repairedGoalText(rec(fixed), goals)).toBeNull();
  });
});
