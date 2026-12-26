import { beforeEach, describe, expect, it, vi } from 'vitest';
import { daysAround, yearShare } from '@/components/splash/day';
import { spread, SUIT, type Suit } from '@/components/astrology/pips';
import { DAY_OPTIONS, SPLASH_OPTIONS } from '@/pages/settings/pickers';
import { SPLASH_LABEL } from '@/pages/settings/meta';
import { noteSky, skyToday } from '@/utils/lastSky';
import { splashDue } from '@/utils/splashWhen';

const box = new Map<string, string>();
beforeEach(() => { box.clear(); vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); } }); });

describe('开屏什么时候放', () => {
  const noon = new Date(2026, 11, 27, 12), night = new Date(2026, 11, 27, 23, 59), next = new Date(2026, 11, 28, 0, 1);
  it('没选过就每次都放，选了不放就都不放', () => {
    expect([splashDue(undefined, noon), splashDue('always', noon), splashDue('always', noon), splashDue('never', noon)]).toEqual([true, true, true, false]);
  });
  it('每天第一次：当天只放一回，过了零点又放', () => {
    expect([splashDue('daily', noon), splashDue('daily', noon), splashDue('daily', night), splashDue('daily', next), splashDue('daily', next)]).toEqual([true, false, false, true, false]);
  });
  it('存不进本机就当每次都是第一次，不会一直不放', () => {
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); } });
    expect([splashDue('daily', noon), splashDue('daily', noon)]).toEqual([true, true]);
  });
});

describe('日期动画用的日子', () => {
  it('跨月跨年都对', () => {
    expect(daysAround(new Date(2026, 11, 31, 23, 30), -1, 2).map((r) => [r.j, r.n, r.w])).toEqual([[-1, 30, 3], [0, 31, 4], [1, 1, 5], [2, 2, 6]]);
    expect(daysAround(new Date(2028, 1, 28), 0, 2).map((r) => r.n)).toEqual([28, 29, 1]);
  });
  it('今年过了多少：元旦一整天是 1/365，除夕是满的，闰年按 366 天', () => {
    expect(yearShare(new Date(2026, 0, 1))).toBeCloseTo(1 / 365, 6);
    expect(yearShare(new Date(2026, 11, 31, 23))).toBe(1);
    expect(yearShare(new Date(2028, 1, 29))).toBeCloseTo(60 / 366, 6);
  });
  it('天色只认今天取到的', () => {
    const at = new Date(2026, 11, 27, 9);
    expect(skyToday(at)).toBeNull();
    noteSky('heavy-rain', at.getTime());
    expect(skyToday(new Date(2026, 11, 27, 22))).toBe('rain');
    expect(skyToday(new Date(2026, 11, 28, 1))).toBeNull();
    noteSky('unknown', at.getTime());
    expect(skyToday(at)).toBeNull();
  });
});

describe('小牌怎么摆', () => {
  const suits = Object.keys(SUIT) as Suit[];
  it.each(suits)('%s：几点就是几件，都在牌面里、不压到牌名', (suit) => {
    for (let n = 1; n <= 10; n++) {
      const p = spread(suit, n);
      expect(p).toHaveLength(n);
      for (const q of p) { expect(q.x).toBeGreaterThan(20); expect(q.x).toBeLessThan(180); expect(q.y).toBeGreaterThan(50); expect(q.y).toBeLessThan(232); expect(q.k).toBeGreaterThan(0.3); }
      expect(new Set(p.map((q) => `${q.x.toFixed(1)} ${q.y.toFixed(1)} ${q.r}`)).size).toBe(n);
    }
  });
});

describe('设置里挑得到的开屏', () => {
  it('三套开场、三套日期，每套都有名字，没有重的', () => {
    const all = [...SPLASH_OPTIONS, ...DAY_OPTIONS].map((o) => o.value);
    expect([SPLASH_OPTIONS.length, DAY_OPTIONS.length, new Set(all).size]).toEqual([3, 3, 6]);
    expect(Object.keys(SPLASH_LABEL).sort()).toEqual([...all].sort());
  });
});
