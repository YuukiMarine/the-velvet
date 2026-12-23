/**
 * 关键词加分（设置 → 玩法 →「记录里出现关键词就自动加分」）。
 * 记录抽屉里的「分析关键词」和通知栏里「记一句」写下的（第 38 批 ii）用同一套算法。
 */
import type { AttributeId, KeywordRule } from '@/types';

/** 一条规则里命中哪个词都只算一次；几条规则给同一项的加在一起 */
export function pointsByKeywords(text: string, rules: readonly KeywordRule[]): Record<AttributeId, number> {
  const points: Record<AttributeId, number> = { knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0 };
  for (const r of rules) if (r.keywords.some(k => text.includes(k))) points[r.attribute] += r.points;
  return points;
}
