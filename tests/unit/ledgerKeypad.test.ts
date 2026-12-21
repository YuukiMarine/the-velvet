import { describe, expect, it } from 'vitest';
import { evalExpr, exprPreview, exprText, isPending, parseExpr, pressKey, settleExpr, toExpr, type KeypadKey } from '@/utils/ledgerKeypad';

const type = (keys: string, from = '') => [...keys].reduce((e, k) => pressKey(e, k as KeypadKey), from);

describe('数字键盘', () => {
  it('打数字：开头的 0 会被顶掉，最多九位整数', () => {
    expect(type('35')).toBe('35');
    expect(type('05')).toBe('5');
    expect(type('0')).toBe('0');
    expect(type('00')).toBe('0');
    expect(type('1234567890')).toBe('123456789');
  });

  it('小数：空着按点补 0，只认一个点，最多两位', () => {
    expect(type('.5')).toBe('0.5');
    expect(type('12.345')).toBe('12.34');
    expect(type('1.2.3')).toBe('1.23');
    expect(type('12.')).toBe('12.');
  });

  it('加减：开头不接号、连按两个号以后一个为准、「12.」接号去掉那个点', () => {
    expect(type('+5')).toBe('5');
    expect(type('28+7')).toBe('28+7');
    expect(type('28+-7')).toBe('28-7');
    expect(type('12.+3')).toBe('12+3');
    expect(type('1+.5')).toBe('1+0.5');
    expect(type('1+05')).toBe('1+5');
  });

  it('一串算式最多八个数', () => {
    const eight = '1+1+1+1+1+1+1+1';
    expect(type(eight)).toBe(eight);
    expect(type('+', eight)).toBe(eight);
  });

  it('退格一位一位退；清空一次清完', () => {
    expect(pressKey('28+7', 'back')).toBe('28+');
    expect(pressKey('28+', 'back')).toBe('28');
    expect(pressKey('', 'back')).toBe('');
    expect(pressKey('28+7', 'clear')).toBe('');
  });

  it('算出来：分位上不留浮点尾巴', () => {
    expect(evalExpr('28+7')).toBe(35);
    expect(evalExpr('0.1+0.2')).toBe(0.3);
    expect(evalExpr('100-35.5-4')).toBe(60.5);
    expect(evalExpr('35+')).toBe(35);
    expect(evalExpr('')).toBe(0);
  });

  it('「=」：正数才落成一个数，0 和负数交给界面提示', () => {
    expect(settleExpr('28+7')).toBe('35');
    expect(settleExpr('35+')).toBe('35');
    expect(settleExpr('8.1+0.4')).toBe('8.5');
    expect(settleExpr('5-8')).toBeNull();
    expect(settleExpr('5-5')).toBeNull();
  });

  it('有没算完的式子才把「完成」换成「=」', () => {
    expect(isPending('35')).toBe(false);
    expect(isPending('35+')).toBe(true);
    expect(isPending('35-2')).toBe(true);
    expect(isPending('')).toBe(false);
  });

  it('预览：两个数都打了才显示', () => {
    expect(exprPreview('28')).toBeNull();
    expect(exprPreview('28+')).toBeNull();
    expect(exprPreview('28+7')).toBe(35);
    expect(exprPreview('5-8')).toBe(-3);
  });

  it('显示：千分位只加在整数部分，减号用真减号', () => {
    expect(exprText('12000')).toBe('12,000');
    expect(exprText('1234.5')).toBe('1,234.5');
    expect(exprText('12.')).toBe('12.');
    expect(exprText('12000-350.25')).toBe('12,000−350.25');
    expect(exprText('')).toBe('');
  });

  it('粘贴 / 直接打字：货币符号、千分位、全角号、区域小数点都能认', () => {
    expect(parseExpr('￥1,234.50')).toBe('1234.50');
    expect(parseExpr('1,234,567')).toBe('1234567');
    expect(parseExpr('12,5')).toBe('12.5');
    expect(parseExpr('12。5')).toBe('12.5');
    expect(parseExpr('28 ＋ 7')).toBe('28+7');
    expect(parseExpr('100−35')).toBe('100-35');
    expect(parseExpr('-35')).toBe('35');
    expect(parseExpr('abc')).toBe('');
  });

  it('把存好的金额放回键盘', () => {
    expect(toExpr(35)).toBe('35');
    expect(toExpr(8.5)).toBe('8.5');
    expect(toExpr(8.25)).toBe('8.25');
    expect(toExpr(0)).toBe('');
    expect(toExpr(-3)).toBe('');
  });
});
