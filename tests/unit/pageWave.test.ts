import { describe, expect, it } from 'vitest';
import { WAVE_MS, waveClip, waveEase, type WaveSkin } from '@/components/transition/pageWave';

/**
 * 底栏切页那道浪推着新页露出来：走完时新页必须盖满整块屏，起步时必须一点不露。
 * 盖不满的话，收尾撤掉裁切的那一帧屏角会突然跳一下。
 */
const SKINS: WaveSkin[] = ['p3', 'p4', 'p5', 'p0'];
const SCREENS: Array<[number, number]> = [[320, 568], [390, 844], [768, 1024], [844, 390]];

const inside = (clip: string, x: number, y: number): boolean => {
  const circle = clip.match(/^circle\(([\d.-]+)px at ([\d.-]+)px ([\d.-]+)px\)$/);
  if (circle) { const [r, cx, cy] = circle.slice(1).map(Number); return Math.hypot(x - cx, y - cy) <= r; }
  const pts = clip.replace(/^polygon\(|\)$/g, '').split(',').map((p) => p.trim().split(' ').map(parseFloat));
  let hit = false;
  pts.forEach(([ax, ay], i) => { const [bx, by] = pts[(i + pts.length - 1) % pts.length]; if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit; });
  return hit;
};
const reach = (ox: number, oy: number, w: number, h: number) => Math.hypot(Math.max(ox, w - ox), Math.max(oy, h - oy));

describe('底栏切页的浪', () => {
  it.each(SKINS)('%s：走完时新页盖满整块屏，从哪一格点起都一样', (skin) => {
    for (const [w, h] of SCREENS) for (const at of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const ox = w * at, oy = h - 40, clip = waveClip(skin, 1, ox, oy, reach(ox, oy, w, h));
      for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h], [w / 2, 0], [0, h / 2], [w, h / 2]]) expect(inside(clip, x, y), `${w}×${h} 从 ${ox} 点起，漏了 ${x},${y}`).toBe(true);
    }
  });

  it.each(SKINS)('%s：起步时新页一点不露，之后只会越露越多', (skin) => {
    expect(waveEase(skin, 0)).toBe(0);
    expect(waveEase(skin, 1)).toBe(1);
    const steps = Array.from({ length: 41 }, (_, i) => waveEase(skin, i / 40));
    steps.forEach((v, i) => { expect(Number.isFinite(v)).toBe(true); if (i) expect(v).toBeGreaterThan(steps[i - 1]); });
    expect(waveClip(skin, 0.5, 100, 700, 800)).not.toMatch(/NaN|Infinity/);
  });

  it('人等得起：没有一道超过半秒', () => {
    for (const skin of SKINS) expect(WAVE_MS[skin]).toBeLessThanOrEqual(500);
  });
});
