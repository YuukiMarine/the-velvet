/**
 * 自带的成就和技能给人看的名字、说明。
 *
 * 库里存的是建档那天写进去的句子（属性名已经换成用户自己起的），主题包要换的是表里原来那句。所以按 id 找回原句：
 * 存着的和原句对得上，就查文案表、再填上属性名；对不上（用户改过，或者让 AI 按属性名重新起过），照存着的显示。
 */
import { ACHIEVEMENTS, DEFAULT_ATTRIBUTE_NAMES, SKILLS } from '@/constants';
import { copyTable, copyText, t } from '@/i18n/core';
import type { Achievement, AttributeId, Skill } from '@/types';

type Names = Partial<Record<string, string>>;

const AWARDS = new Map<string, (typeof ACHIEVEMENTS)[number]>(ACHIEVEMENTS.map((a) => [a.id, a]));
const GIFTS = new Map<string, (typeof SKILLS)[number]>(SKILLS.map((s) => [s.id, s]));

/** 建档时送的那条技能 */
export const BLESSING_NAME = copyTable('馆长的赐福');

/** 句子里默认的属性名换成用户起的。包里的句子也要留着默认的那个词，这里才认得出该填在哪 */
const named = (text: string, id: AttributeId | undefined, names: Names): string =>
  id ? text.split(DEFAULT_ATTRIBUTE_NAMES[id]).join(names[id]?.trim() || DEFAULT_ATTRIBUTE_NAMES[id]) : text;

export const awardTitleOf = (a: Pick<Achievement, 'id' | 'title'>): string => (AWARDS.get(a.id)?.title === a.title ? copyText(a.title) : a.title);

export const awardWhyOf = (a: Pick<Achievement, 'id' | 'description'>, names: Names): string => {
  const own = AWARDS.get(a.id);
  if (!own) return a.description;
  const attr = 'attribute' in own.condition ? own.condition.attribute : undefined;
  return a.description === named(own.description, attr, names) ? named(copyText(own.description), attr, names) : a.description;
};

/** 技能的效果按数据现写：改了属性的名字，这里跟着改 */
export const skillEffectOf = (s: Pick<Skill, 'flatBonus' | 'bonusMultiplier' | 'description'>, attr: string): string =>
  s.flatBonus ? t('skill.effect.flat', { attr, n: s.flatBonus }) : s.bonusMultiplier ? t('skill.effect.mult', { attr, n: Math.round((s.bonusMultiplier - 1) * 100) }) : s.description;

export const skillNameOf = (s: Pick<Skill, 'id' | 'name'>): string =>
  GIFTS.get(s.id)?.name === s.name || (s.id.startsWith('blessing_') && s.name === BLESSING_NAME) ? copyText(s.name) : s.name;
