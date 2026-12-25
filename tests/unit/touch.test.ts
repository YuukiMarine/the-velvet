/** 「最后一次真改动是什么时候」（第 38 批 gg）：哪些算改过、哪些不算 */
import { describe, expect, it } from 'vitest';
import { touchOf } from '@/db/touch';

const NOW = 1_800_000_000_000;
const quiet = new Set(['touchedAt', 'weather']);
const D = new Date('2026-12-01T00:00:00.000Z');

describe('touchOf', () => {
  it('真的变了：盖上这一刻', () => {
    expect(touchOf(quiet, { title: '夜跑' }, { id: 't', title: '晨跑' }, NOW)).toEqual({ touchedAt: NOW });
    expect(touchOf(quiet, { 'steps.0.done': true }, { steps: [{ done: false }] }, NOW)).toEqual({ touchedAt: NOW });
    expect(touchOf(quiet, { note: undefined }, { note: '有字' }, NOW)).toEqual({ touchedAt: NOW });
  });
  it('整行原样写回来（数组、日期 Dexie 总会列出来）：不算', () => {
    expect(touchOf(quiet, { createdAt: new Date(D), tags: ['a'] }, { createdAt: D, tags: ['a'], touchedAt: 5 }, NOW)).toBeUndefined();
  });
  it('只动了只留本机的字段：不算', () => {
    expect(touchOf(quiet, { weather: { temp: 3 } }, { id: 'a' }, NOW)).toBeUndefined();
    expect(touchOf(quiet, { 'weather.temp': 3 }, { id: 'a', weather: { temp: 2 } }, NOW)).toBeUndefined();
  });
  it('写回来的那份没带时间 / 带的是旧的：库里那个留着', () => {
    expect(touchOf(quiet, { touchedAt: undefined }, { id: 'a', touchedAt: 5 }, NOW)).toEqual({ touchedAt: 5 });
    expect(touchOf(quiet, { touchedAt: 3, title: 'x' }, { id: 'a', title: 'x', touchedAt: 5 }, NOW)).toEqual({ touchedAt: 5 });
  });
});
