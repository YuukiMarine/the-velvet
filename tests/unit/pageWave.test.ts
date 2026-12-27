import { describe, expect, it } from 'vitest';
import { COVER_MS, CORE, coverSpan, holeShape, OPEN_MS, paintCover, waveEase, type WaveInk, type WaveSkin } from '@/components/transition/pageWave';
import { pageKey, retarget } from '@/components/transition/PageSwitcher';

/**
 * 底栏切页：先盖满、换页、再打开。
 * 盖不满的话，换页那一下屏角会露馅；开不满的话，收尾那一帧屏角会突然跳一下。
 */
const SKINS: WaveSkin[] = ['p3', 'p4', 'p5', 'p0'];
const SCREENS: Array<[number, number]> = [[320, 568], [440, 700], [390, 844], [768, 1024], [844, 390], [1280, 800]];
const INK: WaveInk = { a: 'a', b: 'b', c: 'c', d: 'd', e: 'e', f: 'bed' };

const inside = (pts: ReadonlyArray<readonly [number, number]>, x: number, y: number): boolean => {
  let hit = false;
  pts.forEach(([ax, ay], i) => { const [bx, by] = pts[(i + pts.length - 1) % pts.length]; if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit; });
  return hit;
};
const reach = (ox: number, oy: number, w: number, h: number) => Math.hypot(Math.max(ox, w - ox), Math.max(oy, h - oy));

describe('底栏切页的浪', () => {
  it.each(SKINS)('%s：打开到底时新页露全了，从哪一格点起都一样', (skin) => {
    for (const [w, h] of SCREENS) for (const at of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const ox = w * at, oy = h - 40, { r, pts } = holeShape(skin, 1, reach(ox, oy, w, h));
      for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h], [w / 2, 0], [0, h / 2], [w, h / 2]]) expect(pts ? inside(pts, x - ox, y - oy) : Math.hypot(x - ox, y - oy) <= r, `${w}×${h} 从 ${ox} 点起，漏了 ${x},${y}`).toBe(true);
    }
  });

  it.each(SKINS)('%s：盖满时正中那块实心够到最远的屏角', (skin) => {
    // 贴图放到原大时，实心的半径要比落点到屏角还大一点
    for (const R of [600, 820, 1400]) expect((coverSpan(skin, R) / 2) * CORE[skin]).toBeGreaterThan(R * 1.03);
    // 实心的范围真有 CORE 说的那么大：记下用底色填过的轮廓，量它最瘪的地方
    const side = 900, solid: number[] = []; let path: Array<[number, number]> = [], arc = 0;
    const ctx = new Proxy({ fillStyle: '' as unknown, globalAlpha: 1 } as Record<string, unknown>, {
      get: (t, k: string) => k in t ? t[k] : k === 'createPattern' ? () => null : (...a: number[]) => {
        if (k === 'beginPath') { path = []; arc = 0; } else if (k === 'moveTo' || k === 'lineTo') path.push([a[0], a[1]]); else if (k === 'quadraticCurveTo') path.push([a[2], a[3]]); else if (k === 'arc') arc = Math.max(arc, a[2]);
        else if (k === 'fill' && t.fillStyle === 'bed' && t.globalAlpha === 1) solid.push(arc || Math.min(...path.map(([x, y]) => Math.hypot(x, y))));
      },
      set: (t, k: string, v) => { t[k] = v; return true; },
    }) as unknown as CanvasRenderingContext2D;
    const doc = globalThis.document; (globalThis as unknown as { document: unknown }).document = { createElement: () => ({ getContext: () => null }) };
    try { paintCover(ctx, skin, INK, side); } finally { (globalThis as unknown as { document: unknown }).document = doc; }
    expect(Math.max(...solid)).toBeGreaterThanOrEqual((side / 2) * CORE[skin]);
  });

  it.each(SKINS)('%s：起步时新页一点不露，之后只会越露越多', (skin) => {
    expect(waveEase(skin, 0)).toBe(0);
    expect(waveEase(skin, 1)).toBe(1);
    const steps = Array.from({ length: 41 }, (_, i) => waveEase(skin, i / 40));
    steps.forEach((v, i) => { expect(Number.isFinite(v)).toBe(true); if (i) expect(v).toBeGreaterThan(steps[i - 1]); });
  });

  it.each(SKINS)('%s：先快后慢，头三分之一就露出大半，盖和开加起来不超过 0.42 秒', (skin) => {
    const speed = Array.from({ length: 20 }, (_, i) => waveEase(skin, (i + 1) / 20) - waveEase(skin, i / 20));
    speed.forEach((v, i) => { if (i) expect(v).toBeLessThan(speed[i - 1]); });
    expect(waveEase(skin, 1 / 3)).toBeGreaterThan(0.55);
    expect(COVER_MS[skin] + OPEN_MS[skin]).toBeLessThanOrEqual(420);
  });
});

describe('换页：屏上始终只有一张', () => {
  const A = { key: 'dashboard', id: 'dashboard' }, B = { key: 'actions', id: 'activities' }, C = { key: 'menu', id: 'menu' };
  it('要去的那张备在底下，屏上那张不动', () => expect(retarget({ live: A, next: null }, B)).toEqual({ live: A, next: B }));
  it('换到一半又点了别处：底下换成新要去的，屏上还是原来那张', () => expect(retarget({ live: A, next: B }, C)).toEqual({ live: A, next: C }));
  it('换到一半又点回来：底下那张不要了', () => expect(retarget({ live: A, next: B }, A)).toEqual({ live: A, next: null }));
  it('任务、记录、行动是同一页，互相切不算换页', () => {
    expect(['todos', 'activities', 'actions', 'menu'].map(pageKey)).toEqual(['actions', 'actions', 'actions', 'menu']);
    expect(retarget({ live: B, next: null }, { key: 'actions', id: 'todos' })).toEqual({ live: { key: 'actions', id: 'todos' }, next: null });
  });
});
