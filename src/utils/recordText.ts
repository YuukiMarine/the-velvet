/**
 * App 自己写进记录里的那些话（「成就解锁: …」「逆流 知识 -1」「[同伴] …」）怎么跟着主题包换说法。
 *
 * 库里存的一直是原句：撤销、去重、认出「这条是解锁成就」都靠它，所以只在显示时换。按下面这几种写法把任务名、人名拆出来，
 * 句子去查文案表，拆出来的原样放回去。用户自己写的记录一个字不动。
 */
import { ACHIEVEMENTS, SKILLS } from '@/constants';
import { COOP_SHADOW_POOL } from '@/constants/coopShadowPool';
import { copyTable, copyText, wordsDiffer } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { TAROT_BY_ID } from '@/constants/tarot';
import type { Activity, ConfidantEvent } from '@/types';

const LINES = copyTable([
  '成就解锁: {0}',
  '技能解锁：{0}',
  '{0} 升级Lv.{1}',
  '{0} 精通 ★{1}',
  '逆流 {0} -1（连日无增长）',
  '试炼没走满 {0} -1（{1}：约好 {2} 分钟，走了 {3} 分钟）',
  '{0}（专注 {1} 分钟）',
  '完成任务: {0}',
  '命运加成: {0}',
  '完成小步: {0}（大事「{1}」第 {2}/{3} 步）',
  '大事收官: {0}（{1} 步全成）',
  '跨越了「{0}」',
  '实现了愿望「{0}」',
  '心相投资 · {0}',
  '[同伴] {0}：{1}',
  '与 @{0} 一起击败了 {1}',
  '使用面具{0}击败了{1}，{2}属性获得奖励',
  '击败了{0}，{1}属性获得奖励',
  '本周目标达成！{0} +{1}（奖励：{2}）',
  '本周目标达成！{0} +{1}',
  '你时隔 {0} 天重新叩响了靛蓝色房间的房门，第 {1} 次回到了更生的旅途上。',
]);
/** 填进句子里的、也是 App 自己起的名字：没写做什么时的「专注」，自带的成就、技能、共战影子 */
const NAMES = new Set([...copyTable(['专注', '自我投资', '反抗者']), ...ACHIEVEMENTS.map((a) => a.title), ...SKILLS.map((s) => s.name), ...COOP_SHADOW_POOL.flatMap((s) => s.names)]);

type Shape = [line: string, shape: RegExp];
const shapesOf = (lines: readonly string[]): Shape[] => lines.map((line) => [
  line, new RegExp(`^${line.split(/\{\d\}/).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('([\\s\\S]+?)')}$`),
]);
const restate = (text: string, shapes: Shape[], word: (s: string) => string): string => {
  for (const [line, shape] of shapes) {
    const m = shape.exec(text);
    if (m) return copyFill(line, ...m.slice(1).map(word));
  }
  return text;
};

const RECORD = shapesOf(LINES);
export function recordTextOf(a: Pick<Activity, 'description' | 'category' | 'method' | 'trial'>): string {
  if (!wordsDiffer() || (!a.category && !a.trial && a.method === 'local')) return a.description;
  return restate(a.description, RECORD, (s) => (NAMES.has(s) ? copyText(s) : s));
}

/** 同伴往来里 App 自己记的那几种；互动的解读、初遇那句是馆长现写的，不动 */
const EVENTS: Partial<Record<ConfidantEvent['type'], Shape[]>> = {
  level_up: shapesOf(copyTable(['亲密度到达 Lv.{0}'])),
  buff_unlocked: shapesOf(copyTable(['解锁「{0}」：{1}'])),
  item_used: shapesOf(copyTable(['{0} 在战斗中施以援手：{1}'])),
  archived: shapesOf(copyTable(['你将这段关系暂时收进了抽屉'])),
  decay: shapesOf(copyTable(['已有 {0} 天未与 {1} 互动，羁绊悄然褪色'])),
  star_shift: shapesOf(copyTable(['以当前状态重新落墨 —— {0}', '以当前状态重新落墨'])),
  bound: shapesOf(copyTable(['重新缔结 COOP · 塔罗换成「{0}」', '重新缔结 COOP · 两张塔罗再次互相照亮'])),
};
/** 能力是「牌名 + 的指引」这样拼出来的：牌名和说明分开查 */
const PERKS = shapesOf(copyTable([
  '{0}的指引', '{0}的慰藉', '{0}的共鸣', '{0}的余韵',
  '每天首次为「{0}」加点时，额外 +{1} 点（乘区外，每日一次）', '战斗中使用一次，恢复 {0}% 最大 HP（每 {1} 天限一次）',
  '「{0}」属性技能永久 +{1} 点固定伤害', '战斗中使用一次，恢复 {0} 点 SP（每 {1} 天限一次）',
]));
const CARDS = new Set(Object.values(TAROT_BY_ID).map((c) => c.name));
const cardWord = (s: string): string => (CARDS.has(s) ? copyText(s) : s);
export function eventTextOf(e: Pick<ConfidantEvent, 'type' | 'narrative'>): string | undefined {
  const shapes = EVENTS[e.type];
  if (!e.narrative || !shapes || !wordsDiffer()) return e.narrative;
  return restate(e.narrative, shapes, (s) => restate(cardWord(s), PERKS, cardWord));
}
