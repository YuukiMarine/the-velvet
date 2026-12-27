import { describe, expect, it } from 'vitest';
import { holeR, holeShape, lensOf, ringPieces, WAVE_MS, waveEase, type WaveSkin } from '@/components/transition/pageWave';
import { bring, pageKey, swap, type Page } from '@/components/transition/PageSwitcher';

/**
 * 底栏切页：新页在一个窗里，窗跟着环放大。
 * 开不满的话，收尾那一帧屏角会突然跳一下。
 */
const SKINS: WaveSkin[] = ['p3', 'p4', 'p5', 'p0'];
const SCREENS: Array<[number, number]> = [[320, 568], [440, 700], [390, 844], [768, 1024], [844, 390], [1280, 800]];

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

  it.each(SKINS)('%s：窗跟着洞一起放大，走到底正好把整块屏让出来', (skin) => {
    for (const [w, h] of SCREENS) for (const at of [0.1, 0.5, 0.9]) {
      const ox = w * at, oy = h - 40, R = reach(ox, oy, w, h), { half, base, pts } = lensOf(skin, R), s = holeR(skin, 1, R) / base;
      for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) {
        const dx = (x - ox) / s, dy = (y - oy) / s;
        expect(pts ? inside(pts, dx + half, dy + half) : Math.hypot(dx, dy) <= half, `${w}×${h} 从 ${ox} 点起，窗没到 ${x},${y}`).toBe(true);
      }
    }
  });

  it.each(SKINS)('%s：环的每一块从头到尾都量得出大小，图不至于糊', (skin) => {
    const R = 820;
    for (const p of ringPieces(skin)) for (let i = 0; i <= 20; i++) {
      const k = i / 20, m = { k, r: holeR(skin, k, R), u: 1.13, R }, size = p.size(m);
      expect(Number.isFinite(size) && size >= 0, `${skin} 第 ${i} 步`).toBe(true);
      if (p.off) p.off(m).forEach((n) => expect(Number.isFinite(n)).toBe(true));
      if (p.fade) expect(p.fade(m)).toBeGreaterThanOrEqual(0);
    }
  });

  it.each(SKINS)('%s：起步时新页一点不露，之后只会越露越多', (skin) => {
    expect(waveEase(skin, 0)).toBe(0);
    expect(waveEase(skin, 1)).toBe(1);
    const steps = Array.from({ length: 41 }, (_, i) => waveEase(skin, i / 40));
    steps.forEach((v, i) => { expect(Number.isFinite(v)).toBe(true); if (i) expect(v).toBeGreaterThan(steps[i - 1]); });
  });

  it.each(SKINS)('%s：先快后慢，头三分之一就露出大半，走完不超过 0.36 秒', (skin) => {
    const speed = Array.from({ length: 20 }, (_, i) => waveEase(skin, (i + 1) / 20) - waveEase(skin, i / 20));
    speed.forEach((v, i) => { if (i) expect(v).toBeLessThan(speed[i - 1]); });
    expect(waveEase(skin, 1 / 3)).toBeGreaterThan(0.55);
    expect(WAVE_MS[skin]).toBeLessThanOrEqual(360);
  });
});

describe('换页：底栏那几页常驻', () => {
  const page = (id: string) => ({ key: pageKey(id), id }), at = (pages: Page[]) => pages.map((p) => `${p.key}:${p.place}`).join(' ');
  const HOME: Page[] = [{ ...page('dashboard'), place: 'live' }, { ...page('actions'), place: 'rest' }, { ...page('menu'), place: 'warm' }];

  it('任务、记录、行动是同一页', () => expect(['todos', 'activities', 'actions', 'menu'].map(pageKey)).toEqual(['actions', 'actions', 'actions', 'menu']));
  it('走环：旧页留在底下，新页摆上来，别的不动', () => expect(at(bring(HOME, 'dashboard', page('actions')))).toBe('dashboard:old actions:next menu:warm'));
  it('走完：新页上屏，旧页收起来但不拆', () => expect(at(swap(bring(HOME, 'dashboard', page('actions')), page('actions')))).toBe('dashboard:rest actions:live menu:warm'));
  it('走到一半又点了别处：先当场走完，再走下一圈', () => {
    const mid = swap(bring(HOME, 'dashboard', page('actions')), page('actions'));
    expect(at(bring(mid, 'actions', page('menu')))).toBe('dashboard:rest actions:old menu:next');
  });
  it('进菜单里的子页：子页现搭，常驻的收起来；离开就拆', () => {
    const inside = swap(HOME, page('settings'));
    expect(at(inside)).toBe('dashboard:rest actions:rest menu:warm settings:live');
    expect(at(swap(inside, page('menu')))).toBe('dashboard:rest actions:rest menu:live');
  });
  it('位置从来不换：换了位置，浏览器会把整页重新挂一遍', () => expect(bring(HOME, 'dashboard', page('menu')).map((p) => p.key)).toEqual(['dashboard', 'actions', 'menu']));
  it('当场换到备好的页才重放入场，别的页不跟着放', () => {
    const next = swap(swap(HOME, page('settings')), page('menu'), false, true);
    expect(next.find((p) => p.key === 'menu')?.again).toBe(true);
    expect(next.filter((p) => p.key !== 'menu').some((p) => p.again)).toBe(false);
  });
});
