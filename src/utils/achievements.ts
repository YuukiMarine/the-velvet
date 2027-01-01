/**
 * 一条成就做到哪了、一个技能能不能领。全站只有这一份算法：成就页画进度、菜单角标、记完一笔的「有新解锁」、
 * 真正领取时的复核都走它。以前四处各抄一份，哪处漏写一种条件，就变成「写着已达成，点了没反应」。
 */
import type { Achievement, Attribute, Skill } from '@/types';
import { calcMaxStreak, daysSinceFirstRecord, streakDates } from './streak';

type Condition = Achievement['condition'];

export interface Deeds {
  attributes: readonly Pick<Attribute, 'id' | 'level' | 'points'>[];
  /** 全部记录。只有连续天数和「第一条到今天」用得上，那两类都没在等就可以给空的 */
  activities: readonly { date: string | Date; backfilled?: boolean }[];
  todoCompletions: readonly { count: number }[];
  weeklyGoals: readonly { completed?: boolean }[];
  confidants: readonly { intimacy: number; archivedAt?: unknown }[];
  /** 击败过多少只、立过哪些战功 */ shadows: number; feats: readonly string[];
  /** 领过多少张委托 */ quests: number;
  /** 上手四件事做成了几件 */ starter: number;
}

/** 数出一条条件现在到几了。要扫全部记录的两种只算一次，用到才算 */
export const deedCounter = (d: Deeds) => {
  let streak: number | undefined, days: number | undefined;
  const dates = () => streakDates([...d.activities]);
  return (c: Condition): number => {
    switch (c.type) {
      case 'consecutive_days': return (streak ??= calcMaxStreak(dates()));
      case 'days_since_first_record': return (days ??= daysSinceFirstRecord(dates()));
      case 'total_points': return d.attributes.reduce((n, a) => n + (a.points ?? 0), 0);
      case 'attribute_level': return d.attributes.find((a) => a.id === c.attribute)?.level ?? 0;
      case 'all_attributes_max': return d.attributes.filter((a) => a.level >= c.value).length;
      case 'keyword_match': return c.currentProgress ?? 0;
      case 'todo_completions': return d.todoCompletions.reduce((n, x) => n + x.count, 0);
      case 'weekly_goal_completions': return d.weeklyGoals.filter((g) => g.completed).length;
      case 'confidants_at_level': return d.confidants.filter((x) => !x.archivedAt && x.intimacy >= (c.minLevel ?? 1)).length;
      case 'shadow_defeats': return d.shadows;
      case 'battle_feat': return c.feat && d.feats.includes(c.feat) ? 1 : 0;
      case 'quests_claimed': return d.quests;
      case 'starter_done': return d.starter;
      // 新加了条件却忘了写在这里，类型检查当场报错
      default: { const missed: never = c.type; return missed; }
    }
  };
};
export type DeedCounter = ReturnType<typeof deedCounter>;

/** 够数了、还没领 */
export const isReady = (a: Pick<Achievement, 'unlocked' | 'condition'>, count: DeedCounter): boolean => !a.unlocked && count(a.condition) >= a.condition.value;

/** 赐福是用户自己开关的，不算「待领取」 */
export const isBlessing = (s: Pick<Skill, 'id'>): boolean => s.id.startsWith('blessing_');
/** 等级到了、还没领的技能 */
export const isSkillReady = (s: Pick<Skill, 'id' | 'unlocked' | 'requiredAttribute' | 'requiredLevel'>, attributes: Deeds['attributes']): boolean =>
  !s.unlocked && !isBlessing(s) && (attributes.find((a) => a.id === s.requiredAttribute)?.level ?? 0) >= s.requiredLevel;
