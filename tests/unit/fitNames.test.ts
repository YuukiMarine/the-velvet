import { describe, expect, it } from 'vitest';
import { fitPx, fold, trim, twoLines } from '@/components/cheer/fit';

/** 属性名是用户自己起的（最多十几个字），要写进行首四十来像素宽的小格里 */
const cell = { width: 33, size: 12.5, min: 9.5, two: 11, latin: 0.66 };

describe('小格子里的名字', () => {
  it('短名字一行，照原来的字号', () => {
    expect(twoLines('知识', cell)).toEqual({ px: 12.5, rows: ['知识'] });
    expect(twoLines('行动力', cell)).toEqual({ px: 11, rows: ['行动力'] });
  });
  it('放不下折成两行，折在「与」后面，字不小过下限', () => {
    expect(twoLines('学识与思考', cell)?.rows).toEqual(['学识与', '思考']);
    expect(twoLines('Deep Work', cell)?.rows).toEqual(['Deep', 'Work']);
    for (const name of ['沟通表达', '执行力与自律', 'AI 能力']) expect(twoLines(name, cell)!.px).toBeGreaterThanOrEqual(cell.min);
  });
  it('两行也写不清楚的交回去另想办法，不会缩成一条看不清的线', () => {
    for (const name of ['手工与编程能力', 'Craftsmanship', '一二三四五六七八九十十一']) expect(twoLines(name, cell)).toBeNull();
  });
  it('折行不丢字；一个长单词折不了', () => {
    for (const name of ['与人为善的温柔', '勇气与面对困难', '学识与思考']) expect(fold(name)!.join('')).toBe(name);
    expect(fold('Communication')).toBeNull();
  });
  it('截断带上三点，不超过给的宽度', () => {
    expect(trim('知识', 5)).toBe('知识');
    expect(trim('一二三四五六七', 5)).toBe('一二三四…');
  });
  it('空名字不会算出无穷大的字号', () => {
    expect(fitPx('', 40, 16)).toBe(16);
    expect(twoLines('', cell)).toEqual({ px: 12.5, rows: [''] });
  });
});
