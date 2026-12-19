/**
 * 记忆匹配用的「实词」分词（第 38 批）：只收对得上才说明问题的词，碎片和泛词不要。
 * 有分词器（Intl.Segmenter）和没有（老 WebView）两条路都测。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { contentTokens, queryChars, soloChars, tokenize } from '@/utils/textTokens';

describe('contentTokens（有分词器）', () => {
  it('词典里的词照收', () => {
    const t = contentTokens('我对象说地铁太挤了');
    expect(t).toContain('对象');
    expect(t).toContain('地铁');
    expect(contentTokens('用户对花生过敏')).toEqual(expect.arrayContaining(['花生', '过敏']));
  });

  it('带虚字的碎片不要：「喜欢的歌」不出「欢的」「的歌」', () => {
    const t = contentTokens('我喜欢的歌');
    expect(t).not.toContain('欢的');
    expect(t).not.toContain('的歌');
    expect(t).not.toContain('喜欢'); // 泛词
  });

  it('跨词的碎片不要：「明天面试好紧张」不出「天面」「试好」', () => {
    const t = contentTokens('明天面试好紧张');
    expect(t).toContain('面试');
    expect(t).not.toContain('天面');
    expect(t).not.toContain('试好');
    expect(contentTokens('我今天想吃面')).not.toContain('天想');
  });

  it('分词器不认识的生词靠连着的单字切出来', () => {
    expect(contentTokens('考研那事别提了')).toContain('考研');
    expect(contentTokens('陈奕迅新歌听了吗')).toEqual(expect.arrayContaining(['陈奕', '奕迅']));
    expect(contentTokens('团子今天又拆家了')).toEqual(expect.arrayContaining(['团子', '拆家']));
  });

  it('泛词、「词 + 助词」、数量 / 指代短语不要', () => {
    expect(contentTokens('那个怎么准备')).toEqual([]);
    const t = contentTokens('用户养了一只叫团子的猫');
    expect(t).toContain('团子');
    for (const junk of ['用户', '养了', '一只', '我的', '叫团']) expect(t).not.toContain(junk);
  });

  it('英文按整词、小写；纯数字三位起', () => {
    const t = contentTokens('iPhone 15 Pro 真贵');
    expect(t).toEqual(expect.arrayContaining(['iphone', 'pro']));
    expect(t).not.toContain('15');
    expect(contentTokens('今天996又加班')).toEqual(expect.arrayContaining(['996', '加班']));
  });

  it('空的、全是标点的：没有词', () => {
    expect(contentTokens('')).toEqual([]);
    expect(contentTokens('！！！…… ？')).toEqual([]);
    expect(contentTokens('嗯')).toEqual([]);
  });

  it('不出重复', () => {
    const t = contentTokens('面试面试还是面试');
    expect(new Set(t).size).toBe(t.length);
  });
});

describe('soloChars：独立成词的单字（只和单字线索词对）', () => {
  it('「我的猫」里的猫算；被分词器并进「猫叫」「我妈」的也算', () => {
    expect(soloChars('你还记得我的猫叫什么吗')).toContain('猫');
    expect(soloChars('我妈让我回家相亲')).toContain('妈');
  });
  it('别的词里的字不算：「面试」里的面、「大家」里的家', () => {
    expect(soloChars('明天面试好紧张')).toEqual([]);
    expect(soloChars('大家都很好')).not.toContain('家');
  });
  it('虚字、轻动词不算', () => {
    const s = soloChars('我想吃药了');
    for (const c of ['我', '想', '吃', '了']) expect(s).not.toContain(c);
    expect(s).toContain('药');
  });
});

describe('tokenize / queryChars（记录索引用的老规则，没有变）', () => {
  it('tokenize：词 + 二元组，去停用词', () => {
    const t = tokenize('今天去跑步了');
    expect(t).toContain('跑步');
    expect(t).not.toContain('今天');
  });
  it('queryChars：去掉停用字的实字', () => {
    expect(queryChars('减肥那事别提了')).toEqual(['减', '肥', '别', '提']);
  });
});

describe('没有分词器的老 WebView', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

  async function loadWithoutSegmenter() {
    vi.resetModules();
    vi.stubGlobal('Intl', { ...Intl, Segmenter: undefined });
    return import('@/utils/textTokens');
  }

  it('二元组是唯一的词源：「过敏 / 对象 / 地铁」这些带虚字的真词还在', async () => {
    const mod = await loadWithoutSegmenter();
    expect(mod.getSegmenter()).toBeNull();
    expect(mod.contentTokens('用户对花生过敏')).toEqual(expect.arrayContaining(['花生', '过敏']));
    expect(mod.contentTokens('我对象说地铁太挤了')).toEqual(expect.arrayContaining(['对象', '地铁']));
  });
  it('带句末助词 / 人称的碎片照样滤掉', async () => {
    const mod = await loadWithoutSegmenter();
    const t = mod.contentTokens('我喜欢的歌');
    for (const junk of ['我喜', '欢的', '的歌', '喜欢']) expect(t).not.toContain(junk);
  });
  it('英文、三位以上的数字照收；单字不取', async () => {
    const mod = await loadWithoutSegmenter();
    expect(mod.contentTokens('新买的iPhone很贵，又是996')).toEqual(expect.arrayContaining(['iphone', '996']));
    expect(mod.soloChars('我的猫叫什么')).toEqual([]);
  });
  it('两头用同一套切法，照样对得上', async () => {
    vi.resetModules();
    vi.stubGlobal('Intl', { ...Intl, Segmenter: undefined });
    const recall = await import('@/utils/navigatorRecall');
    const memo = { id: 'a', source: 'chat' as const, text: '用户对花生过敏', importance: 3, status: 'active' as const, createdAt: new Date('2026-12-01') };
    const other = { ...memo, id: 'b', text: '用户喜欢听陈奕迅的歌' };
    const idx = recall.buildMemoIndex([memo, other]);
    expect(recall.matchMemos(idx, '花生酱可以吃吗').map((m) => m.memo.id)).toEqual(['a']);
    expect(recall.matchMemos(idx, '我喜欢的歌').map((m) => m.memo.id)).toEqual([]);
  });
});
