/**
 * 成就名单怎么排、每条叫什么。界面在 AchievementsTab.tsx，进度的算法在 utils/achievements.ts。
 */
import { HIDDEN_ACHIEVEMENT_IDS, SEALED_ACHIEVEMENT_IDS } from '@/constants';
import { t } from '@/i18n/core';
import type { CopyKey } from '@/i18n/zh-CN';
import type { Achievement } from '@/types';
import type { DeedCounter } from '@/utils/achievements';
import { awardTitleOf, awardWhyOf } from '@/utils/builtinText';

type Kind = Achievement['condition']['type'];

/** 行首那一小格写的是哪一类。属性等级写属性自己的名字，不在这张表里 */
const KIND: Record<Exclude<Kind, 'attribute_level'>, CopyKey> = {
  consecutive_days: 'award.kind.streak', total_points: 'award.kind.points', keyword_match: 'award.kind.word', all_attributes_max: 'award.kind.all', todo_completions: 'award.kind.todo',
  weekly_goal_completions: 'award.kind.week', shadow_defeats: 'award.kind.battle', battle_feat: 'award.kind.battle', confidants_at_level: 'award.kind.bond', days_since_first_record: 'award.kind.days', starter_done: 'award.kind.start', quests_claimed: 'award.kind.quest',
};

export const isCustomAward = (a: Pick<Achievement, 'id'>): boolean => a.id.startsWith('custom_');
/** 自带的领走以后就定下来了；终极和隐藏的始终不给改（隐藏的一打开编辑就露名字了） */
export const canEditAward = (a: Achievement): boolean => !SEALED_ACHIEVEMENT_IDS.has(a.id) && (isCustomAward(a) || !a.unlocked);

export interface Award {
  a: Achievement;
  /** 到几了（不超过要的数；拿到手的就是满的，连续天数后来断了也不倒退）、要几 */ n: number; goal: number;
  /** 隐藏成就没领之前：名字、条件、进度都不露 */ masked: boolean;
  title: string; why: string; icon: string; kind: string;
}

export const toAward = (a: Achievement, count: DeedCounter, names: Record<string, string>): Award => {
  const c = a.condition, goal = Math.max(1, c.value), masked = HIDDEN_ACHIEVEMENT_IDS.has(a.id) && !a.unlocked;
  return {
    a, goal, masked, n: a.unlocked ? goal : Math.min(count(c), goal),
    title: masked ? '？？？' : awardTitleOf(a), why: masked ? t('award.hidden') : awardWhyOf(a, names), icon: masked ? '❓' : a.icon,
    kind: masked ? t('award.kind.hidden') : c.type === 'attribute_level' ? names[c.attribute ?? ''] ?? t('award.kind.points') : t(KIND[c.type]),
  };
};

/** 自己写的成就，说明是随手写的，条件另外说清楚；自带的说明本身就是条件 */
export const condText = (a: Achievement, names: Record<string, string>): string | null => {
  const c = a.condition, n = c.value;
  switch (c.type) {
    case 'total_points': return t('award.cond.points', { n });
    case 'consecutive_days': return t('award.cond.streak', { n });
    case 'attribute_level': return t('award.cond.level', { attr: names[c.attribute ?? ''] ?? '', n });
    case 'keyword_match': return t('award.cond.word', { words: (c.keywords ?? []).join('、'), n });
    case 'todo_completions': return t('award.cond.todo', { n });
    default: return null;
  }
};

/** 关键字那一格照原样留着用户打的字，存的时候再拆：中英文的逗号、顿号、分号、换行都算隔开，重复的只留一个 */
export const wordsOf = (text: string): string[] => [...new Set(text.split(/[,，、;；\n]/).map((x) => x.trim()).filter(Boolean))];

/**
 * 三段：可以领的；还没到的，离得近的在前（不羁之心压在后面，隐藏成就在最末）；拿到手的，新的在前。
 * 同一项属性的几档成就各占一行，不再叠成一张要横着翻的卡：后一档在哪、差多少，一眼看得到。
 */
export const sortAwards = (list: Award[]): { ready: Award[]; open: Award[]; got: Award[] } => {
  const ready = list.filter((x) => !x.a.unlocked && x.n >= x.goal);
  const late = (x: Award) => (x.masked ? 2 : x.a.id === 'wild_heart' ? 1 : 0);
  const open = list.filter((x) => !x.a.unlocked && x.n < x.goal).sort((x, y) => late(x) - late(y) || y.n / y.goal - x.n / x.goal || x.goal - x.n - (y.goal - y.n));
  const when = (x: Award) => (x.a.unlockedDate ? new Date(x.a.unlockedDate).getTime() : 0);
  const got = list.filter((x) => x.a.unlocked).sort((x, y) => when(y) - when(x));
  return { ready, open, got };
};
