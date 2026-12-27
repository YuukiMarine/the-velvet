/**
 * 底栏切页的「浪」。这里只管形状，时间在 PageWave.tsx。分两半：
 *   盖 —— 从手指底下铺满整屏。画成一张贴图，交给合成器自己放大，页面在排版也不会停；
 *   开 —— 新页已经换好了，从同一个点打开，洞边就是新页的边。
 * 中间那一刻整屏是这个频道的底色：旧页先撤、新页再上，屏上始终只有一张页在画（12-27 真机录像：两张页叠着画，手机的画布内存不够，切完会露出旧页）。
 *
 * 三个频道照的都是原作自己切画面的那几帧（官方预告片逐帧对的）：
 *   蓝 —— P3R 的水：青、蓝、深蓝三层平涂的边，洞边一道细细的白沫，只带一两个气泡（12-27 按作者的意思去掉了一圈泡沫团，P3R 平时的动效很清爽）；
 *   黄 —— P4R 换出场的人（91.70 秒）：整块黄圆先撑开，正中开洞，黄里夹一道带白边的红圈，洞里先蒙一层黄；
 *   红 —— P5R 的星（14.62 秒）：网点白星叠大红星，几笔甩出去的白漆，星心翻开就是新画面。
 * 自定义皮没有原作，用主题色画一道干净的双环。
 *
 * 先快后慢（12-27 作者定的）：盖得又急又短，打开时一下就露出大半，剩下的都在收尾。
 */
import { NEEDLES, PAINT, RED, STAR, turned, type Pt } from '@/components/p5r/burst';

export type WaveSkin = 'p3' | 'p4' | 'p5' | 'p0';
type Ctx = CanvasRenderingContext2D;

export const COVER_MS: Record<WaveSkin, number> = { p3: 130, p4: 120, p5: 130, p0: 120 };
export const OPEN_MS: Record<WaveSkin, number> = { p3: 270, p4: 250, p5: 250, p0: 240 };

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

/** 洞的轮廓。圆的两种给半径就够，水和星是一圈点。都以落点为原点 */
export const holeShape = (skin: WaveSkin, k: number, R: number): { r: number; pts: Pt[] | null } => {
  const r = holeR(skin, k, R);
  return { r, pts: skin === 'p3' ? water(k, r) : skin === 'p5' ? turned(STAR, r) : null };
};

/** 盖的那张贴图里，正中实心的部分占半径的几成。贴图放到这么大，实心就够到最远的屏角 */
export const CORE: Record<WaveSkin, number> = { p3: 0.72, p4: 0.93, p5: 0.5, p0: 0.8 };
/** 贴图要摆多大（边长）。起伏最瘪的地方也得够到 */
export const coverSpan = (skin: WaveSkin, R: number): number => Math.ceil((2 * R * 1.06) / CORE[skin]);

// ── 画 ────────────────────────────────────────────────────────────────────

export interface WaveInk { a: string; b: string; c: string; d: string; e: string; /** 盖满时整屏的颜色，就是这个频道的底色 */ f: string }
/** 当前皮的颜料。蓝 / 粉 / 夜间写在 sea.css，自定义跟主题色 */
export const waveInk = (skin: WaveSkin, el: Element = document.documentElement): WaveInk => {
  const css = getComputedStyle(el), v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  if (skin === 'p3') return { a: v('--sea-foam', '#b8fbff'), b: v('--sea-0', '#21e2ff'), c: v('--sea-1', '#0fa3f2'), d: v('--sea-3', '#0834c4'), e: v('--sea-core', '#ffffff'), f: v('--sea-bed-mid', '#0a2cb6') };
  if (skin === 'p4') return { a: v('--p4-iris', '#fff200'), b: v('--p4-iris-lit', '#ffff3c'), c: '#e60000', d: v('--p4-iris-film', 'rgba(205, 212, 0, .34)'), e: '#ffffff', f: v('--p4-iris', '#fff200') };
  if (skin === 'p5') return { a: '#fbfaf6', b: '#e6002d', c: '#0b0a0b', d: '#17161a', e: '#ffffff', f: '#0b0a0b' };
  const main = v('--color-primary', '#6366f1'), stage = document.querySelector('[data-app-stage]'), bed = stage ? getComputedStyle(stage).backgroundColor : '';
  return { a: main, b: v('--cl-cyan', v('--color-primary-light', '#a5b4fc')), c: main, d: main, e: '#ffffff', f: !bed || bed === 'transparent' || bed === 'rgba(0, 0, 0, 0)' ? '#f9fafb' : bed };
};

const band = (ctx: Ctx, inner: number, outer: number) => { if (outer <= inner) return; ctx.beginPath(); ctx.arc(0, 0, outer, 0, TAU); if (inner > 0) { ctx.moveTo(inner, 0); ctx.arc(0, 0, inner, 0, TAU, true); } ctx.fill(); };

const paintWater = (ctx: Ctx, ink: WaveInk, k: number, r: number, u: number) => {
  // 洞外是满屏的水，越靠洞边越亮：深蓝 → 蓝 → 青
  const b = 58 * u * clamp(k * 4) * (1 - 0.45 * clamp((k - 0.5) / 0.5)), layer = (fill: string, d: number, lag: number) => { ctx.fillStyle = fill; ctx.beginPath(); soft(ctx, water(k + lag, r + b * d)); ctx.fill(); };
  layer(ink.c, 1, 0.3); layer(ink.b, 0.42, 0.12);
  ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); soft(ctx, water(k, r)); ctx.fill(); ctx.restore();
  // 洞边一道细白沫
  if (r > 6 * u) { ctx.strokeStyle = ink.a; ctx.lineWidth = 3 * u; ctx.lineJoin = 'round'; ctx.beginPath(); soft(ctx, water(k, r)); ctx.stroke(); }
  for (const d of BUBBLES) {
    const f = d.r * u * clamp(k * 5) * (1 - clamp((k - 0.4) / 0.35)), go = r + b + (14 + 60 * d.go * clamp(k * 1.6)) * u; if (f < 0.8) continue;
    const x = Math.cos(d.q) * go, y = Math.sin(d.q) * go;
    ctx.strokeStyle = ink.a; ctx.lineWidth = Math.max(1.4, f * 0.2); ctx.beginPath(); ctx.arc(x, y, f, 0, TAU); ctx.stroke();
  }
};

const RAYS: ReadonlyArray<readonly [number, number]> = [[-1.92, 1], [-2.85, 0.86], [-0.62, 1.1], [-1.3, 0.72]];
const paintIris = (ctx: Ctx, ink: WaveInk, k: number, r: number, u: number) => {
  const grow = clamp(k * 5), red = r + (34 + 40 * grow) * u;
  ctx.fillStyle = ink.e; band(ctx, red, red + 25 * u * grow); ctx.fillStyle = ink.c; band(ctx, red, red + 21 * u * grow);
  ctx.fillStyle = ink.b; band(ctx, r, r + 24 * u * (0.4 + 0.6 * grow));
  ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); ctx.restore();
  // 洞里靠边那一道还蒙着黄
  ctx.fillStyle = ink.d; band(ctx, Math.max(0, r - 62 * u * grow), r);
  // 从落点射出去的几根细线
  const far = clamp(1 - (k - 0.3) / 0.35);
  if (far > 0) for (const [q, len] of RAYS) {
    const a = (26 + 420 * k) * u * len, z = a + (70 + 240 * k) * u * len, c = Math.cos(q), w = Math.sin(q);
    ctx.lineCap = 'round'; ctx.lineWidth = 2.6 * u * far; ctx.strokeStyle = r > a ? ink.b : '#ffb000'; ctx.beginPath(); ctx.moveTo(c * a, w * a); ctx.lineTo(c * z, w * z); ctx.stroke();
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

/** 打开到这一刻的样子。画布已经清空、原点已经挪到落点；W、H 是整屏，ox、oy 是落点 */
export const paintOpen = (ctx: Ctx, skin: WaveSkin, ink: WaveInk, k: number, R: number, u: number, W: number, H: number, ox: number, oy: number) => {
  const r = holeR(skin, k, R);
  ctx.fillStyle = ink.f; ctx.fillRect(-ox, -oy, W, H);
  if (skin === 'p3') paintWater(ctx, ink, k, r, u);
  else if (skin === 'p4') paintIris(ctx, ink, k, r, u);
  else if (skin === 'p5') paintStar(ctx, ink, k, r, u);
  else { paintRings(ctx, ink, k, r, u); ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); ctx.restore(); }
};

/**
 * 盖的那张贴图，边长 side，原点在正中。最外面是起头的边，正中 CORE 以内全是底色。
 * 底色上再压几道淡纹：盖满以后贴图还在慢慢放大，纹跟着往外荡，等新页那一小会不是一块死的颜色。
 */
export const paintCover = (ctx: Ctx, skin: WaveSkin, ink: WaveInk, side: number) => {
  const o = side / 2;
  if (skin === 'p3') { const pool = (fill: string, d: number, lag: number) => { ctx.fillStyle = fill; ctx.beginPath(); soft(ctx, water(lag, o * d)); ctx.fill(); }; pool(ink.a, 0.94, 0); pool(ink.b, 0.91, 0.1); pool(ink.c, 0.85, 0.5); pool(ink.f, 0.785, 0.2);
    ctx.lineJoin = 'round'; ctx.strokeStyle = ink.c; for (const [d, w, a, lag] of [[0.6, 0.05, 0.42, 0.9], [0.46, 0.022, 0.5, 1.4], [0.33, 0.04, 0.36, 2.1], [0.2, 0.016, 0.5, 2.8], [0.1, 0.02, 0.4, 3.5]]) { ctx.globalAlpha = a; ctx.lineWidth = o * w; ctx.beginPath(); soft(ctx, water(lag, o * d)); ctx.stroke(); }
    ctx.globalAlpha = 1; }
  else if (skin === 'p4') { ctx.fillStyle = ink.b; band(ctx, 0, o * 0.995); ctx.fillStyle = ink.f; band(ctx, 0, o * 0.955);
    // 原作黄里夹的那道带白边的红圈
    ctx.fillStyle = ink.e; band(ctx, o * 0.545, o * 0.6); ctx.fillStyle = ink.c; band(ctx, o * 0.553, o * 0.592); ctx.fillStyle = ink.b; band(ctx, o * 0.4, o * 0.46); band(ctx, o * 0.2, o * 0.23); }
  else if (skin === 'p5') {
    // 和原作一样，几层星叠着往外炸；星的凹口够不到屏角，正中垫一块实心的
    ctx.fillStyle = ink.c; ctx.beginPath(); poly(ctx, turned(STAR, o * 0.99, -6)); ctx.fill();
    ctx.fillStyle = halftone(ctx, ink.a, '#1a191c', 2.1); ctx.beginPath(); poly(ctx, turned(STAR, o * 0.93, 3)); ctx.fill();
    ctx.fillStyle = halftone(ctx, ink.b, '#a80020', 3); ctx.beginPath(); poly(ctx, turned(STAR, o * 0.86, -4)); ctx.fill();
    ctx.fillStyle = ink.f; ctx.beginPath(); poly(ctx, turned(STAR, o * 0.78, 2)); ctx.fill(); band(ctx, 0, o * 0.53);
    ctx.lineJoin = 'miter'; ctx.strokeStyle = '#6a0014'; for (const [d, w, turn] of [[0.62, 0.034, -8], [0.4, 0.014, 5], [0.26, 0.03, -3], [0.13, 0.01, 9]]) { ctx.lineWidth = o * w; ctx.beginPath(); poly(ctx, turned(STAR, o * d, turn)); ctx.stroke(); }
  } else { ctx.globalAlpha = 0.32; ctx.fillStyle = ink.a; band(ctx, o * 0.93, o * 0.99); ctx.globalAlpha = 1; band(ctx, 0, o * 0.9); ctx.fillStyle = ink.f; band(ctx, 0, o * 0.84); ctx.globalAlpha = 0.14; ctx.fillStyle = ink.a; band(ctx, o * 0.5, o * 0.53); band(ctx, o * 0.26, o * 0.28); ctx.globalAlpha = 1; }
};
