/**
 * 蓝 / 粉 / 自定义：一整夜的海（第 38 批 bb）。傍晚 → 入夜 → 影时间 → 深夜 → 快天亮 → 天亮，十二页是同一个晚上。
 * 天色是十八个数，换页时一起慢慢变；海面上的倒影是把岸上那一截翻过来一条一条贴的。
 */
import type { YearModel } from './model';
import { type Ctx, type MoonPal, type RGB, type View, BLACK_FONT, SANS_FONT, TAU, W, clamp, disc, easeIO, hex, lerp, mix, moon, poly, rain, rgba, rings, rng, rr, slab, snowfall, stars } from './kit';
import type { Scene, SceneBit, SceneKey } from './scene';
import { type CityPal, drawCity, makeCity } from './city';
import { type LampStyle, dial, growth, lamps } from './figures';
import type { Painter, PaintCtx } from './painter';

export type SeaSkin = 'p3' | 'pink' | 'n';
export type SkyName = 'dusk' | 'night' | 'dark' | 'deep' | 'rain' | 'pre' | 'dawn';

/** 每个时刻六个颜色：天顶、天中、天低、天边、海近岸、海底 */
const SKY: Record<SeaSkin, Record<SkyName, readonly string[]>> = {
  p3: {
    dusk: ['#08226a', '#1552c6', '#3f9fe0', '#c9f1fb', '#1f6fbd', '#061a48'],
    night: ['#020917', '#061c3d', '#0c355e', '#1a6b8d', '#0c3a5a', '#020912'],
    dark: ['#000a09', '#032420', '#08443b', '#1d8a70', '#0a3d35', '#000807'],
    deep: ['#030a22', '#0a1c4e', '#153678', '#2a63a8', '#10346a', '#030b20'],
    rain: ['#0a1626', '#162b45', '#2b4d6c', '#557f9c', '#284862', '#0a1826'],
    pre: ['#0b1a4a', '#26408c', '#7486c8', '#f3c3ad', '#5b76b8', '#101c46'],
    dawn: ['#6cc4ef', '#a9e1f8', '#e2f7fd', '#fff4da', '#bfe8f6', '#6fbfe2'],
  },
  pink: {
    dusk: ['#4a0f3f', '#a82a72', '#f07aa6', '#ffe3d6', '#b83a78', '#320a2c'],
    night: ['#10030c', '#30092a', '#571546', '#96356a', '#4a1239', '#0d0209'],
    dark: ['#0c0210', '#2a0b36', '#551c5c', '#b04a8c', '#45154a', '#0a020c'],
    deep: ['#1a0524', '#451050', '#7a2670', '#c05a92', '#5e1c5a', '#160420'],
    rain: ['#1d0f1e', '#3c213c', '#694060', '#a87490', '#573552', '#1c0f1c'],
    pre: ['#2c0f45', '#733076', '#d87ca0', '#ffd2b4', '#a85488', '#280d38'],
    dawn: ['#ffb1cf', '#ffd3e2', '#fff0f3', '#fff6de', '#ffd9e4', '#f59dc0'],
  },
  n: {
    dusk: ['#10214f', '#2c55b8', '#7ba2ee', '#ffe9d2', '#3f66b4', '#0c1838'],
    night: ['#070b17', '#101c38', '#1b3159', '#38609a', '#1a3057', '#060a14'],
    dark: ['#04060d', '#0a1226', '#132444', '#2a4f8c', '#11203f', '#03050a'],
    deep: ['#070d1f', '#13244e', '#234487', '#4a7ac4', '#1c376c', '#060c1c'],
    rain: ['#121823', '#232f42', '#3e5069', '#75899f', '#364659', '#111722'],
    pre: ['#14224c', '#3c5596', '#93a4d4', '#ffd3b0', '#6d82b8', '#131d3c'],
    dawn: ['#8fbdf5', '#c0dafb', '#ecf4ff', '#fff3df', '#cfe2fa', '#86b3ea'],
  },
};
export interface SeaCol { key: string; ice: string; star: string; stroke: string; lamp: string; hot: string; thread: string; moon: MoonPal; tb: readonly [string, string]; off: string }
export const SEA_COL: Record<SeaSkin, SeaCol> = {
  p3: { key: '#35d1e8', ice: '#f3fbff', star: '#dff6ff', stroke: '#9fe9f6', lamp: '#ffd98a', hot: '#ffffff', thread: '#7ff0ff', moon: { glow: '#b9f2ea', a: '#fbfdec', b: '#c9ece2', dark: '#0d3147', mare: '#8cc9c6' }, tb: ['#0c2f52', '#04142a'], off: 'rgba(150,205,240,.15)' },
  pink: { key: '#ff8cc0', ice: '#fff5fa', star: '#ffe6f2', stroke: '#ffc2dc', lamp: '#ffd98a', hot: '#ffffff', thread: '#ffc4e0', moon: { glow: '#ffcfe4', a: '#fffaf0', b: '#ffcfe0', dark: '#43143a', mare: '#d890b0' }, tb: ['#4a123c', '#1c0618'], off: 'rgba(255,190,220,.14)' },
  n: { key: '#ffffff', ice: '#ffffff', star: '#ffffff', stroke: '#d5e2ff', lamp: '#ffd694', hot: '#ffffff', thread: '#ffffff', moon: { glow: '#ffffff', a: '#ffffff', b: '#dfe4f2', dark: '#1c2947', mare: '#b4bdd8' }, tb: ['#1c3158', '#0a1226'], off: 'rgba(200,218,255,.14)' },
};
/** 某个时刻的天色拆成十八个旋钮 */
export function skyKeys(skin: SeaSkin, name: SkyName): SceneBit {
  const o: SceneBit = {};
  SKY[skin][name].forEach((h, i) => hex(h).forEach((v, j) => { o[`k${i * 3 + j}` as 'k0'] = v; }));
  return o;
}

const GLINT = (() => { const r = rng(12); return Array.from({ length: 230 }, () => ({ x: r(), y: r(), w: 0.3 + r() * 0.9, p: r() * TAU, s: 0.4 + r() * 1.2 })); })();

/** 城的配色：跟着天色走；day = 1 天亮了，楼是浅的、灯都关了 */
function cityPal(C: SeaCol, k: (i: number) => RGB, day: number): CityPal {
  const n = 1 - day;
  const f1 = mix(mix(C.tb[0], k(2), 0.3), mix(k(2), k(1), 0.55), day), f2 = mix(mix(C.tb[0], k(2), 0.52), mix(k(2), k(1), 0.35), day), bot = mix(mix(C.tb[1], k(2), 0.2), mix(k(2), k(4), 0.6), day);
  const sL = mix(mix(f1, k(3), 0.36), mix(k(2), k(3), 0.6), day), sD = mix(f1, mix(k(0), k(1), day), 0.5);
  return {
    hill: rgba(mix(k(2), k(3), 0.16), 0.75), far2: rgba(mix(k(2), k(3), 0.34), 0.62), far1: rgba(mix(mix(k(1), k(2), 0.8), k(3), 0.1), 0.94),
    dot2: rgba(C.ice, 0.3 * n), dot1: rgba(C.lamp, 0.42 * n),
    top: f1, top2: f2, bot: rgba(bot), roof: rgba(mix(f1, f2, 0.5)),
    sideL: rgba(sL), sideL2: rgba(mix(sL, bot, 0.62)), sideD: rgba(sD), sideD2: rgba(mix(sD, bot, 0.5)), sideW: rgba(C.ice, 0.07 + 0.05 * day),
    line: rgba(k(0), 0.2 * n + 0.06), rim: rgba(C.stroke, 0.42 + 0.3 * day), shop: rgba(C.lamp, 0.12 + 0.6 * n), shop0: rgba(C.ice, 0.1 + 0.12 * n),
    quay: rgba(mix(mix(C.tb[1], k(0), 0.3), k(2), 0.5 * day)), quay2: rgba(mix(mix(C.tb[1], k(2), 0.42), k(3), 0.4 * day)), rail: rgba(C.stroke, 0.55), pole: rgba(mix(C.tb[1], k(2), 0.3 + 0.2 * day)),
    wheel: rgba(mix(C.stroke, k(3), 0.35), 0.62), wheelLeg: rgba(mix(k(2), k(3), 0.3), 0.8), cabin: rgba(C.lamp, 0.35 + 0.6 * n), cabin2: rgba(C.key, 0.9),
    warm: rgba(C.lamp, 0.8 * n + 0.2), board: rgba(mix(C.tb[1], k(0), 0.4), 0.9), neon: rgba(C.key, 0.5 + 0.5 * n), neonG: rgba(C.key, 0.26 * n),
    off: day > 0.5 ? rgba(k(0), 0.3) : C.off, on: hex(C.lamp), on2: hex(C.ice), hot: C.hot, sOn: '#fff3c4', halo: '#ffd98c',
    haze: mix(k(3), k(2), 0.35), hazeA: 0.34, tree: rgba(mix(mix(C.tb[1], k(1), 0.35), k(2), 0.35 * day + 0.06)), cat: rgba(mix(C.tb[1], '#000000', 0.45)),
    thread: C.thread, threadG: rgba(C.thread, 0.26), lampA: n,
  };
}

/** 水灯的颜色 */
const lampStyle = (C: SeaCol): LampStyle => ({ lamp: '#ffcf7a', la: '#fff0bd', lb: '#ffb347', dead: C.stroke, wood: '#2a1b12' });

export function seaPainter(M: YearModel, skin: SeaSkin, lampsOf: { lit: number; waiting: boolean }): Painter {
  const C = SEA_COL[skin], city = makeCity(M), LS = lampStyle(C), year = String(M.year), soft = skin === 'n';
  let mirror: HTMLCanvasElement | null = null;

  function draw({ c, S, t, V, px, lite }: PaintCtx): void {
    const k = (i: number): RGB => [S[`k${i * 3}` as SceneKey], S[`k${i * 3 + 1}` as SceneKey], S[`k${i * 3 + 2}` as SceneKey]];
    const wide = V.R - V.L, hy = S.sy - S.tcy * S.tz; // 海平线
    // 天
    const g = c.createLinearGradient(0, Math.min(V.T, hy - 844), 0, Math.max(60, hy));
    g.addColorStop(0, rgba(k(0))); g.addColorStop(0.45, rgba(k(1))); g.addColorStop(0.82, rgba(k(2))); g.addColorStop(1, rgba(k(3)));
    c.fillStyle = g; c.fillRect(V.L, V.T, wide, Math.max(0, Math.min(V.B, hy) - V.T + 1));
    stars(c, V, t, S.stars, (hy - 500) * 0.35, C.star, hy - 20);
    if (S.sun > 0) {
      const y = hy - S.sunY, sg = c.createRadialGradient(S.sunX, y, 0, S.sunX, y, 250);
      sg.addColorStop(0, `rgba(255,250,226,${0.95 * S.sun})`); sg.addColorStop(0.2, `rgba(255,240,200,${0.6 * S.sun})`); sg.addColorStop(1, 'rgba(255,236,200,0)');
      c.fillStyle = sg; c.fillRect(V.L, V.T, wide, hy - V.T);
      c.fillStyle = `rgba(255,253,240,${S.sun})`; disc(c, S.sunX, y, S.sunR);
    }
    moon(c, S.mx, S.my, S.mr, S.mf, -24, C.moon, S.ma);
    // 斜着的光：只有蓝 / 粉有，这套皮肤的骨架就是斜线
    if (!soft && S.shard > 0) {
      const q = Math.sin(t * 0.22) * 18, bot = Math.min(V.B, hy), f = wide / W;
      ([[-60, 92, 0.055], [90, 34, 0.07], [168, 150, 0.04], [360, 60, 0.05]] as const).forEach(([x, w, a], i) => {
        const o = V.L + x * f + q * (i % 2 ? 1 : -0.7);
        slab(c, [[o + 190, V.T], [o + 190 + w, V.T], [o + w - 40, bot], [o - 40, bot]], rgba(C.stroke, a * S.shard));
      });
    }
    // 对岸
    if (hy < V.B + 260 && S.town > 0) {
      c.save();
      c.globalAlpha = S.town;
      c.translate(S.sx, S.sy); c.scale(S.tz, S.tz); c.translate(-S.tcx, -S.tcy);
      drawCity(c, city, M, S, t, cityPal(C, k, S.day), V, lite);
      c.restore();
    }
    // 从水里升起来的年份
    if (S.y0 > 0) {
      const fs = soft ? 148 : 158, adv = fs * (soft ? 0.585 : 0.56), x0 = W / 2 - adv * 2 + (soft ? 0 : -13);
      c.save();
      c.beginPath(); c.rect(V.L, V.T, wide, hy - V.T); c.clip();
      c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.font = `900 ${fs}px ${BLACK_FONT}`;
      year.split('').forEach((d, i) => {
        const p = S[`d${i}` as 'd0'];
        c.save();
        c.translate(x0 + i * adv, hy + 3 + (1 - p) * fs * 0.95 + (p >= 0.99 ? Math.sin(t * 1.1 + i * 0.8) * 1.6 : 0));
        if (!soft) c.transform(1, 0, -0.17, 1, 0, 0);
        const lg = c.createLinearGradient(0, -fs * 0.8, 0, 0);
        lg.addColorStop(0, '#ffffff'); lg.addColorStop(0.62, '#ffffff'); lg.addColorStop(1, rgba(mix(C.ice, k(3), 0.75)));
        c.fillStyle = lg; c.globalAlpha = S.y0; c.fillText(d, 0, 0);
        c.restore();
      });
      c.restore();
    }
    if (hy < V.B) water(c, S, t, hy, k, V, px, lite);
    if (S.mlabel > 0 && S.town > 0) {
      c.save();
      c.globalAlpha = S.mlabel; c.fillStyle = rgba(C.ice); c.font = `800 10.5px ${SANS_FONT}`; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
      for (const b of city.bs) c.fillText(String(b.m + 1), S.sx + (b.cx - S.tcx) * S.tz, hy + 15);
      c.restore();
    }
    if (S.rain > 0) { if (hy < V.B) rings(c, V, t, S.rain, C.ice, hy + 14, V.B); rain(c, V, t, S.rain, C.ice); }
    snowfall(c, V, t, S.snow, C.ice);
    growth(c, M, S, t, { kind: 'sea', ink: C.ice, line: C.stroke, fill: soft ? '#9db8ff' : C.key, glow: C.key, soft });
    dial(c, M, S, soft ? { kind: 'n', ink: '#ffffff', lab: '#ffffff' } : { kind: 'sea', ink: C.ice, key: C.key, lab: C.ice }, 90, 62, 15);
    lamps(c, S, t, hy, lampsOf.lit, lampsOf.waiting, LS);
  }

  function water(c: Ctx, S: Scene, t: number, hy0: number, k: (i: number) => RGB, V: View, px: number, lite: boolean): void {
    const cv = c.canvas, wide = V.R - V.L, hy = V.T + Math.round((hy0 - V.T) * px) / px, deep = V.B - hy;
    const g = c.createLinearGradient(0, hy, 0, V.B);
    g.addColorStop(0, rgba(k(4))); g.addColorStop(1, rgba(k(5)));
    c.fillStyle = g; c.fillRect(V.L, hy, wide, deep);
    // 倒影：岸上那一截先整块抄一份小的（只抄一次），再从小的里一条一条翻下来，左右晃
    const step = lite ? 4 : 2, maxD = Math.min(deep, 250), top = Math.max(V.T, hy - maxD * 1.02), mh = Math.ceil(hy - top), mw = Math.ceil(wide);
    if (mh > 4 && S.mirror > 0) {
      const m = (mirror ??= document.createElement('canvas'));
      if (m.width !== mw || m.height !== 256) { m.width = mw; m.height = 256; }
      const mc = m.getContext('2d');
      if (mc) {
        mc.globalCompositeOperation = 'copy';
        mc.drawImage(cv, 0, Math.round((top - V.T) * px), cv.width, mh * px, 0, 0, mw, mh);
        c.save();
        c.globalCompositeOperation = 'lighter';
        for (let y = 0; y < maxD; y += step) {
          const src = mh - (y + step) * 1.02;
          if (src < 0) break;
          const f = 1 - y / maxD, dx = Math.sin(y * 0.42 - t * 2.1) * (0.6 + y * 0.035) + Math.sin(y * 0.13 + t * 1.3) * (y * 0.02), a = 0.5 * f * f * S.mirror;
          if (a < 0.012) break;
          c.globalAlpha = a;
          c.drawImage(m, 0, Math.round(src), mw, step, V.L + dx - 14, hy + y, mw + 28, step);
        }
        c.restore();
      }
    }
    const g2 = c.createLinearGradient(0, hy, 0, V.B);
    g2.addColorStop(0, rgba(k(4), 0.1)); g2.addColorStop(0.5, rgba(k(5), 0.42)); g2.addColorStop(1, rgba(k(5), 0.8));
    c.fillStyle = g2; c.fillRect(V.L, hy, wide, deep);
    // 岸线 + 水面的光
    c.fillStyle = rgba(C.ice, 0.5); c.fillRect(V.L, hy - 0.4, wide, 0.9);
    const lit = S.sun > 0.2, lx = lit ? S.sunX : S.mx, la = lit ? S.sun * 0.9 : S.ma * 0.6, n = Math.round(90 * Math.min(2.5, wide / W));
    for (let i = 0; i < n; i++) {
      const q = GLINT[i], d = q.y * q.y, y = hy + 6 + d * deep, near = 0.4 + d * 1.6, w = (10 + 46 * q.w) * near * 0.7, tw = 0.5 + 0.5 * Math.sin(t * q.s + q.p), beam = i < 90 && q.x < 0.55;
      const x = beam ? lx + (q.x / 0.55 - 0.5) * (40 + d * 190) : V.L + q.x * wide;
      c.fillStyle = rgba(C.stroke, (beam ? 0.55 * la : 0.14) * tw * (0.4 + 0.6 * (1 - d)));
      if (soft) { rr(c, x - w / 2, y, w, 1.6 * near, 1); c.fill(); }
      else { poly(c, [[x - w / 2 + 3, y], [x + w / 2, y], [x + w / 2 - 3, y + 1.7 * near], [x - w / 2, y + 1.7 * near]]); c.fill(); }
    }
    // 只剩那一盏的时候，水里有它长长的影子
    if (S.night1 > 0 && city.night) {
      const x = S.sx + (city.night.cx - S.tcx) * S.tz, l = c.createLinearGradient(0, hy, 0, hy + 170);
      l.addColorStop(0, `rgba(255,222,150,${0.55 * S.night1})`); l.addColorStop(1, 'rgba(255,222,150,0)');
      c.fillStyle = l;
      for (let y = 0; y < 170; y += 5) { const ww = 3.5 + y * 0.07 + Math.sin(y * 0.5 - t * 3) * 1.6; c.fillRect(x - ww / 2 + Math.sin(y * 0.3 + t * 2) * (1 + y * 0.03), hy + y, ww, 3.2); }
    }
  }

  /** 蓝 / 粉换章：三条斜带扫过去。青一道、白一条细边，最后由深色盖住——夜里换页不会整屏闪白 */
  function wipe(c: Ctx, p: number, V: View): void {
    const sl = 150, w = V.R - V.L + 2 * sl + 20, x0 = V.R + 20, x1 = V.L - w - sl - 20;
    const deep = skin === 'pink' ? '#2a0620' : '#04123a';
    ([[C.key, 0, 0], [C.ice, 0.085, 16], [deep, 0.085, 0]] as const).forEach(([col, d, grow]) => {
      const x = lerp(x0, x1, easeIO(clamp((p - d) / 0.9)));
      slab(c, [[x + sl - grow, V.T], [x + sl + w, V.T], [x + w, V.B], [x - grow, V.B]], col);
    });
  }
  /** 自定义：不甩斜带，压暗再亮回来 */
  function fade(c: Ctx, p: number, V: View): void {
    c.fillStyle = `rgba(5,9,20,${p < 0.5 ? easeIO(p * 2) : easeIO((1 - p) * 2)})`;
    c.fillRect(V.L, V.T, V.R - V.L, V.B - V.T);
  }
  return { draw, over: soft ? (c, p, V) => fade(c, p, V) : (c, p, V) => wipe(c, p, V), town: city };
}
