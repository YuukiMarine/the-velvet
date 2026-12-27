/**
 * 底栏切页的「浪」：从手指按下的地方炸开，浪的内边就是新页的边。这里只管形状，不管时间。
 *
 * 三个频道照的都是原作自己切画面的那几帧（官方预告片逐帧对的）：
 *   蓝 —— P3R 的水：青、蓝、深蓝三层平涂的边各起伏各的，最前面一道细细的白沫，只带一两个气泡（12-27 按作者的意思去掉了一圈泡沫团，P3R 平时的动效很清爽）；
 *   黄 —— P4R 换出场的人（91.70 秒）：整块黄圆先撑开，正中开洞，黄里夹一道带白边的红圈，洞里先蒙一层黄；
 *   红 —— P5R 的星（14.62 秒）：网点白星叠大红星，外面一颗细白线的星、几笔甩出去的白漆，星心翻开就是新画面。
 * 自定义皮没有原作，用主题色画一道干净的双环。
 *
 * 先快后慢（12-27 作者定的）：手指一落浪就冲出去，快到屏边才缓下来。原作这一下 0.2 秒上下，这里 0.32～0.36 秒，后半段都在收尾。
 */
import { NEEDLES, PAINT, RED, STAR, turned, type Pt } from '@/components/p5r/burst';

export type WaveSkin = 'p3' | 'p4' | 'p5' | 'p0';
type Ctx = CanvasRenderingContext2D;

export const WAVE_MS: Record<WaveSkin, number> = { p3: 360, p4: 330, p5: 330, p0: 340 };

const TAU = Math.PI * 2;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** 水边走顺滑的弧，不是一段段折线 */
const soft = (ctx: Ctx, pts: readonly Pt[]) => { const n = pts.length, m = (i: number): Pt => { const a = pts[i % n], b = pts[(i + 1) % n]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }; ctx.moveTo(...m(0)); for (let i = 1; i <= n; i++) ctx.quadraticCurveTo(...pts[i % n], ...m(i)); ctx.closePath(); };
const poly = (ctx: Ctx, pts: readonly Pt[]) => { pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };

/** 新页那个洞有多大（0 → 1）。起步最快，一路慢下来；数字越大冲得越猛、尾巴越长 */
const RUSH: Record<WaveSkin, number> = { p3: 2.3, p4: 2.6, p5: 2.8, p0: 2.4 };
export const waveEase = (skin: WaveSkin, k: number): number => 1 - (1 - clamp(k)) ** RUSH[skin];

// ── 蓝：水的轮廓 ───────────────────────────────────────────────────────────

const RIM = 72;
const SWELL: readonly Pt[] = Array.from({ length: RIM }, (_, i) => { const q = (i / RIM) * TAU; return [Math.cos(q), Math.sin(q)] as const; });
/** 浪头不是正圆：几道大起伏叠在一起，chop 是再加一层小碎浪 */
const swell = (i: number, k: number, chop = 0) => {
  const q = (i / RIM) * TAU;
  return 1 + 0.034 * Math.sin(q * 3 + 1.2 + k * 2) + 0.022 * Math.sin(q * 5 - 0.7 - k * 3) + chop * (0.7 * Math.sin(q * 8 + 2.1 + k * 6) + 0.3 * Math.sin(q * 13 - 1.1 - k * 5));
};
const water = (k: number, r: number, chop = 0): Pt[] => SWELL.map(([c, s], i) => { const d = r * swell(i, k, chop); return [c * d, s * d] as const; });
/** 两个气泡：角度、大小、甩多远 */
const BUBBLES = [{ q: -1.08, r: 11, go: 1 }, { q: -1.86, r: 6.5, go: 0.62 }] as const;

// ── 新页的边 ──────────────────────────────────────────────────────────────

/** 蓝的起伏最瘪的地方也要够到屏角 */
const SPARE: Record<WaveSkin, number> = { p3: 1.12, p4: 1.02, p5: 1.02, p0: 1.02 };
const holeR = (skin: WaveSkin, k: number, R: number) => waveEase(skin, k) * R * SPARE[skin];

/** 新页这一刻该露出多少。x、y 是落点在那一页自己坐标系里的位置，R 是落点到最远屏角的距离 */
export const waveClip = (skin: WaveSkin, k: number, x: number, y: number, R: number): string => {
  const r = holeR(skin, k, R);
  if (skin === 'p4' || skin === 'p0') return `circle(${r.toFixed(1)}px at ${x}px ${y}px)`;
  const pts = skin === 'p3' ? water(k, r) : turned(STAR, r);
  return `polygon(${pts.map(([a, b]) => `${(x + a).toFixed(1)}px ${(y + b).toFixed(1)}px`).join(',')})`;
};

// ── 画 ────────────────────────────────────────────────────────────────────

export interface WaveInk { a: string; b: string; c: string; d: string; e: string }
/** 当前皮的颜料。蓝 / 粉 / 夜间写在 sea.css，自定义跟主题色 */
export const waveInk = (skin: WaveSkin, el: Element = document.documentElement): WaveInk => {
  const css = getComputedStyle(el), v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  if (skin === 'p3') return { a: v('--sea-foam', '#b8fbff'), b: v('--sea-0', '#21e2ff'), c: v('--sea-1', '#0fa3f2'), d: v('--sea-3', '#0834c4'), e: v('--sea-core', '#ffffff') };
  if (skin === 'p4') return { a: v('--p4-iris', '#fff200'), b: v('--p4-iris-lit', '#ffff3c'), c: '#e60000', d: v('--p4-iris-film', 'rgba(205, 212, 0, .34)'), e: '#ffffff' };
  if (skin === 'p5') return { a: '#fbfaf6', b: '#e6002d', c: '#0b0a0b', d: '#17161a', e: '#ffffff' };
  const main = v('--color-primary', '#6366f1');
  return { a: main, b: v('--cl-cyan', v('--color-primary-light', '#a5b4fc')), c: main, d: main, e: '#ffffff' };
};

const band = (ctx: Ctx, inner: number, outer: number) => { if (outer <= inner) return; ctx.beginPath(); ctx.arc(0, 0, outer, 0, TAU); if (inner > 0) { ctx.moveTo(inner, 0); ctx.arc(0, 0, inner, 0, TAU, true); } ctx.fill(); };

const paintWater = (ctx: Ctx, ink: WaveInk, k: number, r: number, u: number) => {
  // 起头薄，一冲出去就有大半个手掌高，快到边上又薄下去
  const b = (18 + 74 * clamp(k * 2.6) ** 0.8) * u * (1 - 0.35 * clamp((k - 0.6) / 0.4)), wet = clamp(r / (16 * u)), R = r + b;
  const layer = (fill: string, d: number, lag: number, chop: number) => { ctx.fillStyle = fill; ctx.beginPath(); soft(ctx, water(k + lag, r + b * d, (chop * u * 5) / Math.max(R, 60 * u))); ctx.fill(); };
  ctx.save(); ctx.translate(1.5 * u, 5 * u); layer('rgba(4, 30, 84, .26)', 1, 0, 1); ctx.restore();
  layer(ink.a, 1, 0, 1); // 最前面那道白沫，只有细细一条
  layer(ink.b, 0.91, 0.08, 0.8);
  if (wet > 0) { layer(ink.c, 0.66 * wet, 0.5, 0.5); layer(ink.d, 0.36 * wet, 0.2, 0.3); }
  // 掏洞，露出新页
  ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); soft(ctx, water(k, r)); ctx.fill(); ctx.restore();
  // 洞边上一道细白线，再往里一层没退干净的水
  if (wet > 0) {
    const to = r - 34 * u * clamp(k * 2.6);
    if (to > 0) { ctx.globalAlpha = 0.2; ctx.fillStyle = ink.d; ctx.beginPath(); soft(ctx, water(k, r)); soft(ctx, water(k + 0.5, to).reverse()); ctx.fill(); ctx.globalAlpha = 1; }
    ctx.strokeStyle = ink.a; ctx.lineWidth = 2.2 * u * wet; ctx.lineJoin = 'round'; ctx.beginPath(); soft(ctx, water(k, r)); ctx.stroke();
  }
  for (const d of BUBBLES) {
    const f = d.r * u * clamp(k * 5) * (1 - clamp((k - 0.55) / 0.4)), go = R + (16 + 74 * d.go * clamp(k * 1.6)) * u; if (f < 0.8) continue;
    const x = Math.cos(d.q) * go, y = Math.sin(d.q) * go;
    ctx.strokeStyle = ink.a; ctx.lineWidth = Math.max(1.4, f * 0.2); ctx.beginPath(); ctx.arc(x, y, f, 0, TAU); ctx.stroke();
    ctx.fillStyle = ink.e; ctx.beginPath(); ctx.arc(x - f * 0.36, y - f * 0.4, f * 0.2, 0, TAU); ctx.fill();
  }
};

const RAYS: ReadonlyArray<readonly [number, number]> = [[-1.92, 1], [-2.85, 0.86], [-0.62, 1.1], [-1.3, 0.72]];
const paintIris = (ctx: Ctx, ink: WaveInk, k: number, r: number, u: number, R: number) => {
  // 黄圆的外沿跑在前头：洞走到一半，整屏已经是黄的
  const out = Math.max(30 * u, R * 1.04 * (1 - (1 - clamp(k * 2.4 + 0.05)) ** 2.4)), grow = clamp(k * 5);
  ctx.fillStyle = ink.a; band(ctx, r, out);
  const red = r + (34 + 40 * grow) * u;
  if (red + 26 * u < out) { ctx.fillStyle = ink.e; band(ctx, red, red + 25 * u * grow); ctx.fillStyle = ink.c; band(ctx, red, red + 21 * u * grow); }
  ctx.fillStyle = ink.b; band(ctx, r, Math.min(out, r + 24 * u * (0.4 + 0.6 * grow)));
  // 洞里靠边那一道还蒙着黄
  ctx.fillStyle = ink.d; band(ctx, Math.max(0, r - 62 * u * grow), r);
  // 从落点射出去的几根细线：在洞里是亮黄，压在黄上是橙
  const far = clamp(1 - (k - 0.3) / 0.35);
  if (far > 0) for (const [q, len] of RAYS) {
    const a = (26 + 420 * k) * u * len, z = a + (70 + 240 * k) * u * len, c = Math.cos(q), s = Math.sin(q);
    ctx.lineCap = 'round'; ctx.lineWidth = 2.6 * u * far;
    ctx.strokeStyle = '#ffb000'; ctx.beginPath(); ctx.moveTo(c * a, s * a); ctx.lineTo(c * z, s * z); ctx.stroke();
    if (r > a) { ctx.strokeStyle = ink.b; ctx.beginPath(); ctx.moveTo(c * a, s * a); ctx.lineTo(c * Math.min(z, r), s * Math.min(z, r)); ctx.stroke(); }
  }
};

/** 网点。每种底色一张 8×8 的小图，拼着用 */
const dots = new Map<string, CanvasPattern | null>();
const halftone = (ctx: Ctx, base: string, dot: string, size: number): CanvasPattern | string => {
  const key = `${base}|${dot}|${size}`;
  if (!dots.has(key)) {
    const c = document.createElement('canvas'), n = 16; c.width = c.height = n;
    const g = c.getContext('2d');
    if (g) { g.fillStyle = base; g.fillRect(0, 0, n, n); g.fillStyle = dot; for (const [x, y] of [[4, 4], [12, 12]]) { g.beginPath(); g.arc(x, y, size, 0, TAU); g.fill(); } }
    dots.set(key, g ? ctx.createPattern(c, 'repeat') : null);
  }
  return dots.get(key) ?? base;
};

const paintStar = (ctx: Ctx, ink: WaveInk, k: number, r: number, u: number) => {
  // 从手指底下那颗小星接着长：先鼓起来，再跟着星心一起往外冲。晃动照原作，一格停两帧
  const s = r + (13 + 20 * Math.sin(Math.PI * clamp(k * 4))) * u * (1 - clamp((k - 0.12) / 0.2)), lean = [0, 4, -3, 2, -2][Math.floor(k * 5) % 5];
  ctx.fillStyle = ink.c; ctx.beginPath(); poly(ctx, turned(STAR, s * 2.34, -6 + lean * 0.6)); ctx.fill();
  ctx.strokeStyle = ink.e; ctx.lineWidth = 2.2 * u; ctx.beginPath(); poly(ctx, turned(STAR, s * 2.14, -6 + lean * 0.6)); ctx.stroke();
  ctx.fillStyle = halftone(ctx, ink.b, '#a80020', 3); ctx.beginPath(); poly(ctx, turned(RED, s * 0.82, lean)); ctx.fill();
  ctx.fillStyle = halftone(ctx, ink.a, '#1a191c', 1.5); const throwS = s * (0.86 + 0.5 * k); ctx.beginPath(); for (const p of PAINT) poly(ctx, turned(p, throwS, lean)); ctx.fill();
  ctx.strokeStyle = ink.a; ctx.lineWidth = 1.6 * u; ctx.beginPath(); const pins = turned(NEEDLES, throwS, lean); for (let i = 0; i < pins.length; i += 2) { ctx.moveTo(pins[i][0], pins[i][1]); ctx.lineTo(pins[i + 1][0], pins[i + 1][1]); } ctx.stroke();
  ctx.fillStyle = ink.c; ctx.beginPath(); poly(ctx, turned(STAR, s + 15 * u)); ctx.fill();
  ctx.fillStyle = halftone(ctx, ink.a, '#1a191c', 2.1); ctx.beginPath(); poly(ctx, turned(STAR, s + 11 * u)); ctx.fill();
  ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); poly(ctx, turned(STAR, r)); ctx.fill(); ctx.restore();
};

const paintRings = (ctx: Ctx, ink: WaveInk, k: number, r: number, u: number) => {
  const grow = 0.62 + 0.38 * clamp(k * 4);
  ctx.globalAlpha = 0.32; ctx.fillStyle = ink.a; band(ctx, r + 30 * u * grow, r + 52 * u * grow);
  ctx.globalAlpha = 1; band(ctx, r, r + 22 * u * grow);
  ctx.fillStyle = ink.e; band(ctx, r, r + 4 * u);
};

/** 画这一刻的浪。画布已经清空、原点已经挪到落点 */
export const paintWave = (ctx: Ctx, skin: WaveSkin, ink: WaveInk, k: number, R: number, u: number) => {
  const r = holeR(skin, k, R);
  if (skin === 'p3') paintWater(ctx, ink, k, r, u);
  else if (skin === 'p4') paintIris(ctx, ink, k, r, u, R);
  else if (skin === 'p5') paintStar(ctx, ink, k, r, u);
  else paintRings(ctx, ink, k, r, u);
};

/** 手指底下先溅起的那一小朵（新页还在排版时就靠它回应手指）。原点在正中 */
export const paintDrop = (ctx: Ctx, skin: WaveSkin, ink: WaveInk, u: number) => {
  if (skin === 'p3') {
    const pool = (d: number, lag: number) => { ctx.beginPath(); soft(ctx, water(lag, d * u, 0.05)); ctx.fill(); };
    ctx.fillStyle = ink.a; pool(25, 0); ctx.fillStyle = ink.b; pool(21.5, 0.1); ctx.fillStyle = ink.c; pool(15, 0.6); ctx.fillStyle = ink.d; pool(8, 0.3);
    ctx.strokeStyle = ink.a; ctx.lineWidth = 1.8 * u; ctx.beginPath(); ctx.arc(20 * u, -30 * u, 6 * u, 0, TAU); ctx.stroke();
  } else if (skin === 'p4') {
    const star = (R: number, w: number) => { const q = R * w; ctx.beginPath(); ctx.moveTo(0, -R); ctx.quadraticCurveTo(q, -q, R, 0); ctx.quadraticCurveTo(q, q, 0, R); ctx.quadraticCurveTo(-q, q, -R, 0); ctx.quadraticCurveTo(-q, -q, 0, -R); ctx.fill(); };
    ctx.strokeStyle = ink.b; ctx.lineWidth = 2.4 * u; ctx.lineCap = 'round';
    for (const [q, len] of RAYS) { ctx.beginPath(); ctx.moveTo(Math.cos(q) * 26 * u, Math.sin(q) * 26 * u); ctx.lineTo(Math.cos(q) * 58 * u * len, Math.sin(q) * 58 * u * len); ctx.stroke(); }
    ctx.fillStyle = '#3a3300'; star(44 * u, 0.2); ctx.fillStyle = ink.b; star(39 * u, 0.19); ctx.fillStyle = ink.e; star(20 * u, 0.16);
  } else if (skin === 'p5') {
    ctx.fillStyle = ink.c; ctx.beginPath(); poly(ctx, turned(STAR, 25 * u, -6)); ctx.fill();
    ctx.fillStyle = halftone(ctx, ink.b, '#a80020', 3); ctx.beginPath(); poly(ctx, turned(STAR, 22 * u, -6)); ctx.fill();
    ctx.fillStyle = ink.c; ctx.beginPath(); poly(ctx, turned(STAR, 15.5 * u, 3)); ctx.fill();
    ctx.fillStyle = halftone(ctx, ink.a, '#1a191c', 2.1); ctx.beginPath(); poly(ctx, turned(STAR, 13 * u, 3)); ctx.fill();
  } else {
    ctx.globalAlpha = 0.28; ctx.fillStyle = ink.a; band(ctx, 0, 34 * u); ctx.globalAlpha = 1; band(ctx, 17 * u, 24 * u);
  }
};
