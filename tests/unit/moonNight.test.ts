/** 月历上的月亮说的话：日子数得对，只说跟这个人有关的 */
import { describe, expect, it } from 'vitest';
import { moonName, moonSay } from '@/utils/moonNight';
import { moonMarkOf, type MoonMark } from '@/utils/moonPhase';

const NONE = { battle: false, org: false, coop: false }, ALL = { battle: true, org: true, coop: true };
/** 从 2026 年 12 月起的 60 天里，每个月相日是第几天（跑测试的机器在哪个时区都一样算） */
const MARKS = Array.from({ length: 60 }, (_, i) => { const x = new Date(2026, 11, 1 + i); return { i, at: { y: x.getFullYear(), m: x.getMonth(), d: x.getDate() }, k: moonMarkOf(x.getFullYear(), x.getMonth(), x.getDate()) }; }).filter((x): x is typeof x & { k: MoonMark } => !!x.k);
const first = (k: MoonMark) => MARKS.find((x) => x.k === k)!;

describe('月历上的月亮', () => {
  it('下弦、新月、上弦、满月轮着来，隔七八天一个', () => {
    expect(MARKS.slice(0, 5).map((x) => x.k)).toEqual(['last', 'new', 'first', 'full', 'last']);
    MARKS.slice(1).forEach((x, n) => expect([7, 8]).toContain(x.i - MARKS[n].i));
  });
  it('弦月是数日子用的', () => {
    const half = first('first'), full = first('full'), last = first('last'), dark = first('new');
    expect(moonSay('first', half.at, ALL)).toEqual([`离满月还有 ${full.i - half.i} 天`]);
    expect(moonSay('last', last.at, ALL)).toEqual([`离新月还有 ${dark.i - last.i} 天`]);
  });
  it('满月说三件事，新月只说羁绊之影', () => {
    expect(moonSay('full', first('full').at, ALL)).toHaveLength(3);
    expect(moonSay('new', first('new').at, ALL)).toEqual(['羁绊：18:00 起，羁绊之影会来找你们']);
  });
  it('没有的东西不提', () => {
    expect(moonSay('full', first('full').at, { ...NONE, org: true })).toEqual(['组织：满月团战，前一晚到后一晚都能出手']);
    const [only, ...rest] = moonSay('full', first('full').at, NONE);
    expect(rest).toEqual([]); expect(only).toContain('COOP'); expect(only).not.toMatch(/心魔|团战/);
  });
  it('名字有长有短', () => { expect([moonName('first'), moonName('first', true), moonName('full', true)]).toEqual(['上弦月', '上弦', '满月']); });
});
