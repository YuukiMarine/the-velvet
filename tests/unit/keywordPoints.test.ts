import { describe, expect, it } from 'vitest';
import { pointsByKeywords } from '@/utils/keywordPoints';
import type { KeywordRule } from '@/types';

const RULES: KeywordRule[] = [
  { keywords: ['看书', '学习'], attribute: 'knowledge', points: 2 },
  { keywords: ['跑步'], attribute: 'guts', points: 1 },
  { keywords: ['读完'], attribute: 'knowledge', points: 1 },
];

describe('关键词加分', () => {
  it('一条规则命中几个词都只算一次，几条规则给同一项的加起来', () => {
    expect(pointsByKeywords('看书学习，把那本读完了', RULES)).toEqual({ knowledge: 3, guts: 0, dexterity: 0, kindness: 0, charm: 0 });
  });
  it('一个都没命中是全 0，不是空的', () => {
    expect(pointsByKeywords('睡了一觉', RULES)).toEqual({ knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0 });
    expect(pointsByKeywords('跑步', [])).toMatchObject({ guts: 0 });
  });
});
