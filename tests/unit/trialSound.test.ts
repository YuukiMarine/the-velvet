import { describe, expect, it } from 'vitest';
import { TRIAL_NOISES, newFocusRun, nextTrack, pauseRun, soundPlanOf, type TrialSound } from '@/utils/trial';
import { renderNoise, synthNoise } from '@/utils/noise';

const MIN = 60_000;
const T0 = new Date(2026, 11, 22, 10, 0, 0).getTime();
const RAIN: TrialSound = { kind: 'noise', id: 'rain' };
const run = (rounds = 1) => newFocusRun({ id: 'r1', label: '写周报', attribute: 'dexterity', mode: 'countdown', minutes: 25, rounds, now: T0 });

describe('音律什么时候响', () => {
  it('没在试炼：不响，首页的背景音乐照旧', () => {
    expect(soundPlanOf(null, RAIN, T0)).toEqual({ sound: null, hush: false, next: null });
  });
  it('试炼中：响选的那一种，首页让位，到点那一刻再看一眼', () => {
    expect(soundPlanOf(run(), RAIN, T0 + MIN)).toEqual({ sound: RAIN, hush: true, next: T0 + 25 * MIN });
  });
  it('没选音律：试炼中就是安静的', () => {
    expect(soundPlanOf(run(), null, T0 + MIN)).toMatchObject({ sound: null, hush: true });
  });
  it('暂停：不响，首页也不趁机响起来', () => {
    expect(soundPlanOf(pauseRun(run(), T0 + 5 * MIN), RAIN, T0 + 6 * MIN)).toEqual({ sound: null, hush: true, next: null });
  });
  it('一轮连着几场，人不在也按钟点走：到点停、歇完接着响、全走完就停', () => {
    const r = run(2);
    expect(soundPlanOf(r, RAIN, T0 + 26 * MIN)).toEqual({ sound: null, hush: false, next: T0 + 30 * MIN });
    expect(soundPlanOf(r, RAIN, T0 + 31 * MIN)).toEqual({ sound: RAIN, hush: true, next: T0 + 55 * MIN });
    expect(soundPlanOf(r, RAIN, T0 + 56 * MIN)).toEqual({ sound: null, hush: false, next: null });
  });
});

describe('全部轮着放', () => {
  it('一首接一首，到头从头来', () => {
    expect(nextTrack(['a', 'b', 'c'], null, [])).toBe('a');
    expect(nextTrack(['a', 'b', 'c'], 'a', [])).toBe('b');
    expect(nextTrack(['a', 'b', 'c'], 'c', [])).toBe('a');
  });
  it('放不出来的跳过；刚才那首被删了就从头；一首能放的都没有就停', () => {
    expect(nextTrack(['a', 'b', 'c'], 'a', ['b'])).toBe('c');
    expect(nextTrack(['a', 'b'], '删掉的', [])).toBe('a');
    expect(nextTrack(['a'], 'a', [])).toBe('a');
    expect(nextTrack(['a', 'b'], 'a', ['a', 'b'])).toBeNull();
    expect(nextTrack([], null, [])).toBeNull();
  });
});

describe.each(TRIAL_NOISES)('白噪音 · %s', (kind) => {
  const loops = renderNoise(kind);
  const chans = loops.flatMap((l) => [l.left, l.right]);
  const rms = (a: Float32Array) => { let s = 0; for (const v of a) s += v * v; return Math.sqrt(s / a.length); };

  it('每个采样都是正常的数，叠起来也不会破音', () => {
    let peak = 0;
    for (const c of chans) for (const v of c) { if (!Number.isFinite(v)) throw new Error('有坏数'); }
    // 两圈叠在一起最冒尖的那一下
    for (const side of ['left', 'right'] as const) peak = Math.max(peak, loops.reduce((s, l) => s + l[side].reduce((m, v) => Math.max(m, Math.abs(v)), 0), 0));
    expect(peak).toBeLessThan(1.15);
    expect(peak).toBeGreaterThan(0.15);
  });
  it('首尾接得上：循环点上那一跳不比平常大', () => {
    for (const c of chans) {
      let s = 0;
      for (let i = 1; i < c.length; i++) s += (c[i] - c[i - 1]) ** 2;
      expect(Math.abs(c[0] - c[c.length - 1])).toBeLessThan(Math.sqrt(s / c.length) * 5 + 1e-4);
    }
  });
  it('左右耳是两路声音；没有直流', () => {
    const { left, right } = loops[0];
    let dot = 0, mean = 0;
    for (let i = 0; i < left.length; i++) { dot += left[i] * right[i]; mean += left[i]; }
    expect(Math.abs(dot / left.length / (rms(left) * rms(right)))).toBeLessThan(0.2);
    expect(Math.abs(mean / left.length)).toBeLessThan(0.004);
  });
  it('两圈长短错开；每次算出来都一样；切成很多片算', () => {
    const sec = loops.map((l) => l.left.length / l.rate);
    expect(sec[0] % sec[1]).not.toBe(0);
    expect(sec[1] % sec[0]).not.toBe(0);
    const it2 = synthNoise(kind);
    let slices = 0, again = it2.next();
    while (!again.done) { slices += 1; again = it2.next(); }
    expect(slices).toBeGreaterThan(6);
    expect(again.value[0].left.slice(0, 200)).toEqual(loops[0].left.slice(0, 200));
  });
});
