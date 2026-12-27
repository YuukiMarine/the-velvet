/**
 * 底栏切页的圆环：长什么样、多大、多快。只管形状，不管谁来放（PageSwitcher.tsx）。
 *
 * 四个频道照的都是原作自己切画面的那几帧（官方预告片逐帧对的）：
 *   蓝 —— P3R 的水：青、蓝、深蓝三层平涂的边各起伏各的，最前面一道细细的白沫，只带两个气泡；
 *   黄 —— P4R 换出场的人（91.70 秒）：整块黄圆先撑开，正中开洞，黄里夹一道带白边的红圈，洞里先蒙一层黄；
 *   红 —— P5R 的星（14.62 秒）：网点白星叠大红星，外面一颗细白线的星、几笔甩出去的白漆，星心翻开就是新画面。
 * 自定义皮没有原作，用主题色画一道干净的双环。
 *
 * **环走的时候谁都不重画**（12-27）。以前是一张整屏画布一帧一帧画环、新页的裁切边跟着一帧一帧改，等于整页每帧重画一遍，
 * 走完撤裁切又重画一遍——手机的画布内存一紧，没画完的格子就露出旧页。现在环拆成几块（ringPieces），每块画好一次，
 * 之后只放大；新页外面套一个窗（lensOf），窗放大、里头反着缩小，页自己一动不动。
 *
 * 先快后慢（12-27 作者定的）：手指一落就冲出去，快到屏边才缓下来。
 */
import { NEEDLES, PAINT, RED, STAR, turned, type Pt } from '@/components/p5r/burst';

export type WaveSkin = 'p3' | 'p4' | 'p5' | 'p0';
type Ctx = CanvasRenderingContext2D;

export const WAVE_MS: Record<WaveSkin, number> = { p3: 360, p4: 330, p5: 330, p0: 340 };

const TAU = Math.PI * 2;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
/** 水边走顺滑的弧，不是一段段折线 */
const soft = (ctx: Ctx, pts: readonly Pt[]) => { const n = pts.length, m = (i: number): Pt => { const a = pts[i % n], b = pts[(i + 1) % n]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }; ctx.moveTo(...m(0)); for (let i = 1; i <= n; i++) ctx.quadraticCurveTo(pts[i % n][0], pts[i % n][1], ...m(i)); ctx.closePath(); };
const poly = (ctx: Ctx, pts: readonly Pt[]) => { pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
const disc = (ctx: Ctx, r: number) => { ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill(); };
/** 一道环：外沿 1，内沿 inner */
const hoop = (ctx: Ctx, r: number, inner: number) => { ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.moveTo(r * inner, 0); ctx.arc(0, 0, r * inner, 0, TAU, true); ctx.fill(); };

/** 洞有多大（0 → 1）。起步最快，一路慢下来；数字越大冲得越猛、尾巴越长 */
const RUSH: Record<WaveSkin, number> = { p3: 2.3, p4: 2.6, p5: 2.8, p0: 2.4 };
export const waveEase = (skin: WaveSkin, k: number): number => 1 - (1 - clamp(k)) ** RUSH[skin];

// ── 蓝：水的轮廓 ───────────────────────────────────────────────────────────

const RIM = 72;
const SWELL: readonly Pt[] = Array.from({ length: RIM }, (_, i) => { const q = (i / RIM) * TAU; return [Math.cos(q), Math.sin(q)] as const; });
/** 浪头不是正圆：几道大起伏叠在一起，chop 是再加一层小碎浪 */
const water = (r: number, lag = 0, chop = 0): Pt[] => SWELL.map(([c, s], i) => {
  const q = (i / RIM) * TAU, d = r * (1 + 0.034 * Math.sin(q * 3 + 1.2 + lag * 2) + 0.022 * Math.sin(q * 5 - 0.7 - lag * 3) + chop * (0.7 * Math.sin(q * 8 + 2.1 + lag * 6) + 0.3 * Math.sin(q * 13 - 1.1 - lag * 5)));
  return [c * d, s * d] as const;
});

// ── 新页的窗 ──────────────────────────────────────────────────────────────

/** 蓝的起伏最瘪的地方也要够到屏角 */
const SPARE: Record<WaveSkin, number> = { p3: 1.12, p4: 1.02, p5: 1.02, p0: 1.02 };
/** 这一刻的洞多大。R = 落点到最远屏角 */
export const holeR = (skin: WaveSkin, k: number, R: number): number => waveEase(skin, k) * R * SPARE[skin];

/** 看上去的洞，以落点为原点。圆的两种给半径就够，水和星是一圈点 */
export const holeShape = (skin: WaveSkin, k: number, R: number): { r: number; pts: Pt[] | null } => {
  const r = holeR(skin, k, R);
  return { r, pts: skin === 'p3' ? water(r) : skin === 'p5' ? turned(STAR, r) : null };
};

/** 蓝：窗是正圆，比水边最鼓的地方还大一点；起伏的水边画成一圈（SHORE），盖在窗沿上 */
const SHORE = 1.06;
/**
 * 窗怎么摆。正圆的窗摆成最后那么大、用圆角裁，显卡自己就能裁，一格都不用画。
 * 星要一张蒙版（蒙版也占画布内存，紧起来它先丢，整页就跟着没了）：摆成小的再放大，蒙版只画那么一小块。
 * half = 盒子边长的一半，base = 盒子原大时洞的半径，pts = 裁切的轮廓（盒子左上角是原点）
 */
export const lensOf = (skin: WaveSkin, R: number): { half: number; base: number; pts: Pt[] | null } => {
  if (skin !== 'p5') { const base = R * SPARE[skin]; return { half: base * (skin === 'p3' ? SHORE : 1), base, pts: null }; }
  const base = 130, half = 424;
  return { half, base, pts: turned(STAR, base).map(([x, y]) => [x + half, y + half] as const) };
};

// ── 颜料 ──────────────────────────────────────────────────────────────────

export interface WaveInk { a: string; b: string; c: string; d: string; e: string }
/** 当前皮的颜料。蓝 / 粉 / 夜间写在 sea.css，黄的夜间写在 page-switcher.css，自定义跟主题色 */
export const waveInk = (skin: WaveSkin, el: Element = document.documentElement): WaveInk => {
  const css = getComputedStyle(el), v = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  if (skin === 'p3') return { a: v('--sea-foam', '#b8fbff'), b: v('--sea-0', '#21e2ff'), c: v('--sea-1', '#0fa3f2'), d: v('--sea-3', '#0834c4'), e: v('--sea-core', '#ffffff') };
  if (skin === 'p4') return { a: v('--p4-iris', '#fff200'), b: v('--p4-iris-lit', '#ffff3c'), c: '#e60000', d: v('--p4-iris-film', 'rgba(205, 212, 0, .34)'), e: '#ffffff' };
  if (skin === 'p5') return { a: '#fbfaf6', b: '#e6002d', c: '#0b0a0b', d: '#17161a', e: '#ffffff' };
  const main = v('--color-primary', '#6366f1');
  return { a: main, b: v('--cl-cyan', v('--color-primary-light', '#a5b4fc')), c: main, d: main, e: '#ffffff' };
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

// ── 环的几块 ──────────────────────────────────────────────────────────────

/** 这一刻：k = 走到几成，r = 洞多大，u = 笔画粗细（390 宽的手机是 1），R = 落点到最远屏角 */
export interface RingMoment { k: number; r: number; u: number; R: number }
export interface RingPiece {
  /** 画一次。原点在正中，n = 图里「1」是多少像素 */
  draw: (ctx: Ctx, ink: WaveInk, n: number) => void;
  /** 图从中心往外伸多远（以「1」为单位） */
  reach: number;
  /** 图的边长（像素） */
  side: number;
  /** 此刻「1」该多大（屏幕像素）。0 = 这会儿不出现 */
  size: (m: RingMoment) => number;
  turn?: (m: RingMoment) => number;
  fade?: (m: RingMoment) => number;
  /** 离落点多远（屏幕像素） */
  off?: (m: RingMoment) => Pt;
  /** 盖在新页上面的（洞里那层没退干净的颜色、射出去的细线）；其余的垫在新页底下 */
  over?: boolean;
}

/** 蓝：水环多宽。起头薄，一冲出去就有大半个手掌，快到边上又薄下去 */
const waterBand = ({ k, u }: RingMoment) => (18 + 74 * clamp(k * 2.6) ** 0.8) * u * (1 - 0.35 * clamp((k - 0.6) / 0.4));
const wet = ({ r, u }: RingMoment) => clamp(r / (16 * u));
const pool = (ink: keyof WaveInk, of: (m: RingMoment) => number, lag: number, chop: number): RingPiece => ({
  draw: (ctx, c, n) => { ctx.fillStyle = c[ink]; ctx.beginPath(); soft(ctx, water(n, lag, chop)); ctx.fill(); }, reach: 1.1, side: 560, size: (m) => m.r + waterBand(m) * of(m),
});
/** 两个气泡：角度、大小、甩多远 */
const bubble = (q: number, big: number, go: number): RingPiece => ({
  draw: (ctx, c, n) => { ctx.strokeStyle = c.a; ctx.lineWidth = n * 0.2; ctx.beginPath(); ctx.arc(0, 0, n, 0, TAU); ctx.stroke(); ctx.fillStyle = c.e; ctx.beginPath(); ctx.arc(-n * 0.36, -n * 0.4, n * 0.2, 0, TAU); ctx.fill(); },
  reach: 1.2, side: 72, size: ({ k, u }) => { const f = big * u * clamp(k * 5) * (1 - clamp((k - 0.55) / 0.4)); return f < 0.8 ? 0 : f; },
  off: (m) => { const d = m.r + waterBand(m) + (16 + 74 * go * clamp(m.k * 1.6)) * m.u; return [Math.cos(q) * d, Math.sin(q) * d]; },
});

const RAYS: ReadonlyArray<readonly [number, number]> = [[-1.92, 1], [-2.85, 0.86], [-0.62, 1.1], [-1.3, 0.72]];
const grow4 = ({ k }: RingMoment) => clamp(k * 5);
/** 黄圆的外沿跑在前头：洞走到一半，整屏已经是黄的 */
const irisOut = ({ k, u, R }: RingMoment) => Math.max(30 * u, R * 1.04 * (1 - (1 - clamp(k * 2.4 + 0.05)) ** 2.4));
/** 黄里那道带白边的红圈，内沿在哪。外面的黄还没跑过去就先不画 */
const redAt = (m: RingMoment) => m.r + (34 + 40 * grow4(m)) * m.u;
const redOut = (m: RingMoment, wide: number) => (redAt(m) + 26 * m.u < irisOut(m) ? redAt(m) + wide * m.u * grow4(m) : 0);
const plate = (ink: keyof WaveInk, size: (m: RingMoment) => number): RingPiece => ({ draw: (ctx, c, n) => { ctx.fillStyle = c[ink]; disc(ctx, n); }, reach: 1.01, side: 480, size });

/** 红：从手指底下那颗小星接着长，先鼓起来，再跟着星心一起往外冲。晃动照原作，一格停两帧 */
const starS = ({ k, r, u }: RingMoment) => r + (13 + 20 * Math.sin(Math.PI * clamp(k * 4))) * u * (1 - clamp((k - 0.12) / 0.2));
const lean = ({ k }: RingMoment) => [0, 4, -3, 2, -2][Math.floor(k * 5) % 5];

const PIECES: Record<WaveSkin, readonly RingPiece[]> = {
  p3: [
    { ...pool('d', () => 1, 0, 0.012), fade: () => 0.24, off: ({ u }) => [1.5 * u, 5 * u] },
    pool('a', () => 1, 0, 0.012), pool('b', () => 0.91, 0.08, 0.01), pool('c', (m) => 0.66 * wet(m), 0.5, 0.006), pool('d', (m) => 0.36 * wet(m), 0.2, 0.004),
    // 水边：外沿盖住窗沿，接着深蓝那层；边上一道细白线，里头一层没退干净的水
    { draw: (ctx, c, n) => {
      ctx.fillStyle = c.d; ctx.beginPath(); ctx.arc(0, 0, n * (SHORE + 0.016), 0, TAU); soft(ctx, [...water(n)].reverse()); ctx.fill();
      ctx.globalAlpha = 0.2; ctx.beginPath(); soft(ctx, water(n)); soft(ctx, [...water(n * 0.93, 0.5)].reverse()); ctx.fill();
      ctx.globalAlpha = 1; ctx.strokeStyle = c.a; ctx.lineWidth = n * 0.009; ctx.lineJoin = 'round'; ctx.beginPath(); soft(ctx, water(n)); ctx.stroke();
    }, reach: 1.1, side: 640, size: (m) => m.r, over: true },
    bubble(-1.08, 11, 1), bubble(-1.86, 6.5, 0.62),
  ],
  p4: [
    plate('a', irisOut), plate('e', (m) => redOut(m, 25)), plate('c', (m) => redOut(m, 21)), plate('a', (m) => (redOut(m, 1) ? redAt(m) : 0)),
    plate('b', (m) => Math.min(irisOut(m), m.r + 24 * m.u * (0.4 + 0.6 * grow4(m)))),
    { draw: (ctx, c, n) => { ctx.fillStyle = c.d; hoop(ctx, n, 0.88); }, reach: 1.01, side: 560, size: (m) => m.r, over: true },
    // 从落点射出去的几根细线
    { draw: (ctx, c, n) => { ctx.lineCap = 'round'; ctx.lineWidth = n * 0.011; for (const [q, len] of RAYS) { const x = Math.cos(q) * len * n, y = Math.sin(q) * len * n; ctx.strokeStyle = c.b; ctx.beginPath(); ctx.moveTo(x * 0.52, y * 0.52); ctx.lineTo(x, y); ctx.stroke(); } }, reach: 1.16, side: 480, size: ({ k, u }) => (96 + 660 * k) * u, fade: ({ k }) => clamp(1 - (k - 0.3) / 0.35), over: true },
  ],
  p5: [
    { draw: (ctx, c, n) => { ctx.fillStyle = c.c; ctx.beginPath(); poly(ctx, turned(STAR, n * 2.34, -6)); ctx.fill(); ctx.strokeStyle = c.e; ctx.lineWidth = n * 0.018; ctx.beginPath(); poly(ctx, turned(STAR, n * 2.14, -6)); ctx.stroke(); }, reach: 6.1, side: 800, size: starS, turn: (m) => lean(m) * 0.6 },
    { draw: (ctx, c, n) => { ctx.fillStyle = halftone(ctx, c.b, '#a80020', 3); ctx.beginPath(); poly(ctx, turned(RED, n * 0.82)); ctx.fill(); }, reach: 6.6, side: 800, size: starS, turn: lean },
    { draw: (ctx, c, n) => { ctx.fillStyle = halftone(ctx, c.a, '#1a191c', 1.5); ctx.beginPath(); for (const p of PAINT) poly(ctx, turned(p, n)); ctx.fill(); ctx.strokeStyle = c.a; ctx.lineWidth = n * 0.012; ctx.beginPath(); const pins = turned(NEEDLES, n); for (let i = 0; i < pins.length; i += 2) { ctx.moveTo(pins[i][0], pins[i][1]); ctx.lineTo(pins[i + 1][0], pins[i + 1][1]); } ctx.stroke(); }, reach: 8.6, side: 800, size: (m) => starS(m) * (0.86 + 0.5 * m.k), turn: lean },
    { draw: (ctx, c, n) => { ctx.fillStyle = c.c; ctx.beginPath(); poly(ctx, turned(STAR, n)); ctx.fill(); }, reach: 2.6, side: 600, size: (m) => starS(m) + 15 * m.u },
    { draw: (ctx, c, n) => { ctx.fillStyle = halftone(ctx, c.a, '#1a191c', 2.1); ctx.beginPath(); poly(ctx, turned(STAR, n)); ctx.fill(); }, reach: 2.6, side: 600, size: (m) => starS(m) + 11 * m.u },
  ],
  p0: [
    { draw: (ctx, c, n) => { ctx.globalAlpha = 0.32; ctx.fillStyle = c.a; hoop(ctx, n, 0.945); }, reach: 1.01, side: 640, size: ({ k, r, u }) => r + 52 * u * (0.62 + 0.38 * clamp(k * 4)) },
    plate('a', ({ k, r, u }) => r + 22 * u * (0.62 + 0.38 * clamp(k * 4))), plate('e', ({ r, u }) => r + 4 * u),
  ],
};
/** 从底下往上叠的顺序 */
export const ringPieces = (skin: WaveSkin): readonly RingPiece[] => PIECES[skin];

/** 手指底下先溅起的那一小朵：点下去当场就有，新页备好了环再冲出去。原点在正中 */
export const DROP = 132;
export const paintDrop = (ctx: Ctx, skin: WaveSkin, ink: WaveInk, u: number) => {
  if (skin === 'p3') {
    const splash = (d: number, lag: number) => { ctx.beginPath(); soft(ctx, water(d * u, lag, 0.05)); ctx.fill(); };
    ctx.fillStyle = ink.a; splash(25, 0); ctx.fillStyle = ink.b; splash(21.5, 0.1); ctx.fillStyle = ink.c; splash(15, 0.6); ctx.fillStyle = ink.d; splash(8, 0.3);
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
    ctx.globalAlpha = 0.28; ctx.fillStyle = ink.a; disc(ctx, 34 * u); ctx.globalAlpha = 1; hoop(ctx, 24 * u, 17 / 24);
  }
};
