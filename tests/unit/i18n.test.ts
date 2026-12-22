/** 文案出口：占位符、复数、品牌词替换、主题包优先级 */
import { afterEach, describe, expect, it } from 'vitest';
import { formatCopy, placeholdersOf } from '@/i18n/format';
import { copyText, fitName, latinName, setPackCopy, swapTerms, t, term } from '@/i18n/core';
import { TERMS } from '@/i18n/terms';
import { zhCN } from '@/i18n/zh-CN';
import { en } from '@/i18n/en';
import { __copyFill } from '@/i18n/source';

afterEach(() => setPackCopy(null));
const wear = (p: Partial<{ terms: Record<string, string>; messages: Record<string, string>; source: Record<string, string> }>) => setPackCopy({ terms: {}, messages: {}, source: {}, ...p });

describe('文案格式', () => {
  it('填值；没给的值原样留着，好发现', () => {
    expect(formatCopy('{name}，等级 {lv}', { name: '有里', lv: 20 })).toBe('有里，等级 20');
    expect(formatCopy('还差 {n} 点')).toBe('还差 {n} 点');
  });
  it('复数按语言选，=0 优先，# 换成数', () => {
    const s = '{n, plural, =0 {none} one {# day} other {# days}}';
    expect([0, 1, 2].map((n) => formatCopy(s, { n }, { locale: 'en' }))).toEqual(['none', '1 day', '2 days']);
    expect(formatCopy('{n, plural, one {# 天} other {# 天}}', { n: 1 }, { locale: 'zh-CN' })).toBe('1 天');
  });
  it('填进去的值里带花括号，不会被当成模板再算一遍', () => {
    expect(formatCopy('{name} 的留言', { name: '{@app.name}{n}' }, { term: () => '错' })).toBe('{@app.name}{n} 的留言');
  });
  it('括号没配对也不会卡住', () => { expect(formatCopy('剩 {n', { n: 3 })).toBe('剩 {n'); });
  it('数占位符：品牌词不算，复数只算那个量', () => {
    expect(placeholdersOf('{b} {a} {a} {@shadow} {n, plural, one {# x {y}} other {# z}}')).toEqual(['a', 'b', 'n']);
  });
});

describe('品牌词替换', () => {
  it('长的先换，换过的不再换第二遍', () => {
    expect(swapTerms('逆境试炼和逆影', [['逆境试炼', '一炷香'], ['逆影', '逆境试炼']])).toBe('一炷香和逆境试炼');
    expect(swapTerms('AB', [['A', 'B'], ['B', 'C']])).toBe('BC');
  });
  it('没装主题包：原样返回同一个字符串', () => {
    const s = '逆影战场';
    expect(copyText(s)).toBe(s);
  });
  it('整句替换优先于换词；填进去的名字不受影响', () => {
    wear({ terms: { shadow: '夜雾', companion: '同路人' }, source: { '逆影来了': '起雾了' } });
    expect(copyText('逆影来了')).toBe('起雾了');
    expect(copyText('逆影战场')).toBe('夜雾战场');
    expect(__copyFill('同伴 {0} 写的信', '逆影爱好者')).toBe('同路人 逆影爱好者 写的信');
  });
  it('译文可以调换占位符的顺序', () => {
    wear({ source: { '第 {0} 条：{1}': '{1}（第 {0} 条）' } });
    expect(__copyFill('第 {0} 条：{1}', 3, '早起')).toBe('早起（第 3 条）');
  });
  it('按 id 取的文案里引用品牌词，跟着换', () => {
    expect(t('menu.battle.name')).toBe('逆影战场');
    wear({ terms: { shadow: '夜雾', 'app.latin': 'PAPER LANTERN' }, messages: { 'menu.goal': '进度 {n}%' } });
    expect(t('menu.battle.name')).toBe('夜雾战场');
    expect(t('menu.goal', { n: 40 })).toBe('进度 40%');
    expect(latinName(false)).toBe('Paper Lantern');
    expect(term('nope')).toBeUndefined();
  });
  it('名字变长，标题跟着缩；变短不放大', () => {
    expect(fitName('纸灯笼', '靛蓝色房间')).toBe(1);
    expect(fitName('一个特别特别长的名字', '靛蓝色房间')).toBeCloseTo(0.5);
    expect(fitName('', '靛蓝色房间')).toBe(1);
  });
});

describe('词典', () => {
  it('中文基准里引用的品牌词都存在', () => {
    for (const [k, v] of Object.entries(zhCN)) for (const m of v.matchAll(/\{@([a-z.]+)\}/g)) expect(TERMS[m[1]], `${k} 引用了 ${m[1]}`).toBeDefined();
  });
  it('英文的占位符和中文一致', () => {
    for (const [k, v] of Object.entries(en)) expect(placeholdersOf(v as string), k).toEqual(placeholdersOf(zhCN[k as keyof typeof zhCN]));
  });
});
