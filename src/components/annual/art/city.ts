/**
 * 海边的城（第 38 批 bb，蓝 / 粉 / 自定义）：远山 → 两排远楼 → 摩天轮 → 十二栋楼 → 树 → 海堤和路灯 → 沿着路走的猫。
 * 十二个月十二种楼，宽窄高矮错开；楼越高，那个月记得越多。
 */
import type { YearModel } from './model';
import { type Ctx, type Paint, type RGB, type View, TAU, W, catPath, clamp, disc, glow, lerp, mix, poly, rgba, rng, rr, walker } from './kit';
import type { Scene } from './scene';
import { type House, type Plot, type Town, type Win, layTown, litOf, sunkOf, thread, townSpan } from './town';

const BASE = 15, CP = 6.7, PAD = 3.1;
const PLOTS: readonly Plot[] = [
  { cols: 4, top: 'tank', win: 'pair' }, { cols: 3, top: 'spire', win: 'slit', gap: 1.4 }, { cols: 5, top: 'flat', win: 'wide' }, { cols: 4, top: 'slant', win: 'pair', gap: 2.6 },
  { cols: 3, top: 'mast', win: 'pair', gap: 0.6 }, { cols: 4, top: 'round', win: 'pair' }, { cols: 5, top: 'frame', win: 'wide', gap: 2.2 }, { cols: 3, top: 'tower', win: 'slit' },
  { cols: 4, top: 'deco', win: 'pair', gap: 1.6 }, { cols: 5, top: 'sign', win: 'wide' }, { cols: 3, top: 'sail', win: 'pair', gap: 2.4 }, { cols: 4, top: 'garden', win: 'pair', gap: 0.8 },
];
/** 屋顶上的零碎有多高（推近镜头时要算进去） */
const TOP_H: Record<string, number> = { spire: 36, slant: 17, mast: 26, round: 20, frame: 11, tower: 39, deco: 29, sign: 24, sail: 25, garden: 10, tank: 19, flat: 17 };
export const cityTop = (b: House): number => TOP_H[b.top] ?? 10;

export function makeCity(M: YearModel): Town {
  return layTown(M, PLOTS, {
    cp: CP, pad: PAD, base: BASE, crown: 5, seed: 41, drop: -1,
    pitch: (cols, k, has) => (cols === 3 ? 11.4 : cols === 4 ? 12.6 : 12) * (has ? 0.74 + 0.36 * k : 0.6),
    win: (pitch, shape) => [shape === 'wide' ? 5.2 : 4.7, Math.min(pitch - 4.4, 8.6)],
  });
}

/** 这座城的配色：跟着天色走（见 sea.ts cityPal） */
export interface CityPal {
  hill: string; far2: string; far1: string; dot2: string; dot1: string;
  top: RGB; top2: RGB; bot: string; roof: string; sideL: string; sideL2: string; sideD: string; sideD2: string; sideW: string;
  line: string; rim: string; shop: string; shop0: string; quay: string; quay2: string; rail: string; pole: string;
  wheel: string; wheelLeg: string; cabin: string; cabin2: string; warm: string; board: string; neon: string; neonG: string;
  off: string; on: Paint; on2: Paint; hot: Paint; sOn: Paint; halo: string; haze: RGB; hazeA: number; tree: string; cat: string;
  thread: string; threadG: string;
  /** 1 = 夜里（路灯、航标灯亮着），0 = 天亮了 */
  lampA: number;
}

interface FarHouse { x: number; w: number; h: number; t: number; k: number; dots: Array<readonly [number, number, number]> }
const rowOf = (seed: number, h0: number, h1: number, w0: number, w1: number, from = -14, to = W + 14): FarHouse[] => {
  const r = rng(seed), out: FarHouse[] = [];
  let x = from;
  while (x < to) {
    const w = w0 + r() * (w1 - w0), h = h0 + Math.pow(r(), 1.5) * (h1 - h0);
    out.push({ x, w, h, t: Math.floor(r() * 5), k: r(), dots: Array.from({ length: 5 }, () => [r(), r(), r()] as const) });
    x += w + r() * 5 - 1;
  }
  return out;
};
/** 中间是正对着的那一片；两边越往外越矮，宽屏和拉远的时候才看得见 */
const FAR2 = [...rowOf(5, 40, 112, 10, 24, -760, -18), ...rowOf(8, 58, 168, 9, 22), ...rowOf(6, 40, 112, 10, 24, W + 18, W + 760)];
const FAR1 = [...rowOf(29, 26, 74, 14, 30, -760, -18), ...rowOf(23, 34, 118, 14, 30), ...rowOf(31, 26, 74, 14, 30, W + 18, W + 760)];
const TREES = (() => { const r = rng(17), a: Array<readonly [number, number, number]> = []; for (let x = -760; x < W + 760; x += 6 + r() * 9) a.push([x, 2.8 + r() * 3.2, r()]); return a; })();

/** 窗子外面那一圈柔光：先画好一小张，用的时候贴（一扇一扇现算渐变太慢） */
const SOFT = new Map<string, HTMLCanvasElement>();
function softOf(col: string): HTMLCanvasElement {
  const had = SOFT.get(col);
  if (had) return had;
  const n = document.createElement('canvas');
  n.width = n.height = 48;
  const g = n.getContext('2d')!, q = g.createRadialGradient(24, 24, 4, 24, 24, 24);
  q.addColorStop(0, rgba(col, 0.75)); q.addColorStop(0.45, rgba(col, 0.32)); q.addColorStop(1, rgba(col, 0));
  g.fillStyle = q;
  g.fillRect(0, 0, 48, 48);
  SOFT.set(col, n);
  return n;
}

function farRow(c: Ctx, all: FarHouse[], x0: number, x1: number, col: string, dot: string, density: number, shift: number): void {
  const row = all.filter(b => b.x + b.w > x0 && b.x < x1);
  c.fillStyle = col;
  for (const b of row) {
    const y = -b.h - 6 + shift;
    c.fillRect(b.x, y, b.w, b.h + 8);
    if (b.t === 1) c.fillRect(b.x + b.w / 2 - 0.5, y - 12 - b.k * 9, 1, 14 + b.k * 9);
    if (b.t === 2) { poly(c, [[b.x, y + 0.4], [b.x + b.w, y - 7], [b.x + b.w, y + 0.4]]); c.fill(); }
    if (b.t === 3) c.fillRect(b.x + 2, y - 4, b.w * 0.55, 5);
  }
  c.fillStyle = dot;
  for (const b of row) for (const [dx, dy, dk] of b.dots) if (dk < density) c.fillRect(b.x + 2 + dx * (b.w - 5), -b.h - 2 + dy * (b.h - 18) + shift, 1.3, 1.9);
}

/** 摩天轮：在楼后面慢慢转 */
function wheel(c: Ctx, x: number, y: number, R: number, P: CityPal, t: number): void {
  c.save();
  c.translate(x, y);
  c.strokeStyle = P.wheelLeg; c.lineWidth = 1.6;
  c.beginPath(); c.moveTo(-R * 0.5, -y); c.lineTo(0, 0); c.lineTo(R * 0.5, -y); c.stroke();
  c.rotate(t * 0.06);
  c.strokeStyle = P.wheel; c.lineWidth = 0.6;
  c.beginPath();
  for (let i = 0; i < 12; i++) { const a = (i * TAU) / 12; c.moveTo(0, 0); c.lineTo(Math.cos(a) * R, Math.sin(a) * R); }
  c.stroke();
  c.lineWidth = 3; c.strokeStyle = P.neonG; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.stroke();
  c.lineWidth = 1; c.strokeStyle = P.wheel; c.beginPath(); c.arc(0, 0, R, 0, TAU); c.stroke();
  c.save(); c.globalAlpha *= 0.5; c.beginPath(); c.arc(0, 0, R * 0.84, 0, TAU); c.stroke(); c.restore();
  for (let i = 0; i < 12; i++) { const a = (i * TAU) / 12; c.fillStyle = i % 3 ? P.cabin : P.cabin2; disc(c, Math.cos(a) * (R + 0.6), Math.sin(a) * (R + 0.6), 2); }
  c.fillStyle = P.wheel; disc(c, 0, 0, 2.2);
  c.restore();
}

/** 楼顶：剪影，加一道受光的边 */
function roof(c: Ctx, b: House, P: CityPal, t: number): void {
  const { x, w, cx } = b, y = -b.h;
  c.fillStyle = P.roof;
  const box = (dx: number, dy: number, bw: number, bh: number) => { c.fillRect(x + dx, y - dy - bh, bw, bh); c.save(); c.fillStyle = P.rim; c.fillRect(x + dx, y - dy - bh, bw, 0.8); c.restore(); };
  const beacon = (px: number, py: number, ph: number) => {
    const q = (0.35 + 0.65 * Math.max(0, Math.sin(t * 2.2 + ph))) * P.lampA;
    glow(c, px, py, 6, [255, 96, 96], 0.75 * q);
    c.fillStyle = `rgba(255,170,160,${q})`; disc(c, px, py, 1);
    c.fillStyle = P.roof;
  };
  const neon = (path: () => void) => { c.save(); c.lineCap = 'round'; c.strokeStyle = P.neonG; c.lineWidth = 3.4; path(); c.stroke(); c.strokeStyle = P.neon; c.lineWidth = 1; path(); c.stroke(); c.restore(); };
  switch (b.top) {
    case 'spire':
      box(3, 0, w - 6, 8); box(6.5, 8, w - 13, 7);
      poly(c, [[cx - 1.5, y - 15], [cx, y - 36], [cx + 1.5, y - 15]]); c.fill();
      beacon(cx, y - 36, 1);
      break;
    case 'slant':
      poly(c, [[x, y + 0.5], [x, y - 3], [x + w, y - 17], [x + w, y + 0.5]]); c.fill();
      neon(() => { c.beginPath(); c.moveTo(x + 0.6, y - 3); c.lineTo(x + w - 0.6, y - 17); });
      break;
    case 'mast':
      box(2, 0, w * 0.5, 5);
      c.fillRect(x + w - 7, y - 26, 1.5, 26); c.fillRect(x + w - 10.5, y - 19, 8.5, 1); c.fillRect(x + w - 9.5, y - 14, 6.5, 1); c.fillRect(x + w - 13, y - 12, 1.1, 12);
      beacon(x + w - 6.2, y - 26, 2.4);
      break;
    case 'round':
      c.beginPath(); c.ellipse(cx, y + 0.6, w / 2, 12.5, 0, Math.PI, 0); c.fill();
      c.save(); c.strokeStyle = P.rim; c.lineWidth = 0.9;
      c.beginPath(); c.ellipse(cx, y + 0.6, w / 2 - 0.4, 12.2, 0, Math.PI, 0); c.stroke();
      c.globalAlpha *= 0.5;
      for (const q of [0.62, 0.3]) { c.beginPath(); c.ellipse(cx, y + 0.6, (w / 2) * q, 12.2, 0, Math.PI, 0); c.stroke(); }
      c.restore();
      c.fillRect(cx - 0.6, y - 20, 1.2, 9);
      break;
    case 'frame':
      for (let i = 0; i < 6; i++) c.fillRect(x + 1.2 + i * ((w - 3.4) / 5), y - 9, 1, 9.5);
      c.fillRect(x + 0.6, y - 10.4, w - 1.2, 1.9);
      c.save(); c.fillStyle = P.rim; c.fillRect(x + 0.6, y - 10.4, w - 1.2, 0.8); c.restore();
      box(6, 0, 11, 5);
      break;
    case 'tower':
      poly(c, [[x + 1, y + 0.5], [x + 4.6, y - 9], [x + w - 4.6, y - 9], [x + w - 1, y + 0.5]]); c.fill();
      rr(c, cx - 7.6, y - 14, 15.2, 4.4, 2.2); c.fill();
      c.save(); c.fillStyle = P.warm; c.fillRect(cx - 6, y - 12.6, 12, 1.5); c.restore();
      c.fillRect(cx - 1.5, y - 25, 3, 12); c.fillRect(cx - 3.6, y - 26, 7.2, 1.4);
      poly(c, [[cx - 0.9, y - 26], [cx, y - 39], [cx + 0.9, y - 26]]); c.fill();
      beacon(cx, y - 39, 0);
      break;
    case 'deco':
      box(2, 0, w - 4, 4); box(5, 4, w - 10, 4);
      poly(c, [[cx - 9, y - 8], [cx, y - 22], [cx + 9, y - 8]]); c.fill();
      c.save(); c.fillStyle = P.sideL; poly(c, [[cx, y - 22], [cx + 9, y - 8], [cx, y - 8]]); c.fill(); c.restore();
      c.fillRect(cx - 0.5, y - 29, 1, 8);
      break;
    case 'sign': // 楼顶的霓虹猫：软件自己的标记
      box(3, 0, 8, 5);
      for (const q of [10, 20, 30]) c.fillRect(x + q, y - 6, 1, 6.5);
      c.save();
      c.fillStyle = P.board; rr(c, x + 6, y - 24, w - 12, 18.5, 1.5); c.fill();
      c.translate(cx - 8.4, y - 23.4); c.scale(0.7, 0.7);
      c.globalAlpha *= 0.35 + 0.65 * P.lampA;
      c.strokeStyle = P.neonG; c.lineWidth = 4.4; c.stroke(catPath());
      c.strokeStyle = P.neon; c.lineWidth = 1.5; c.stroke(catPath());
      c.restore();
      break;
    case 'sail':
      c.beginPath(); c.moveTo(x, y + 0.5); c.lineTo(x, y - 25); c.quadraticCurveTo(x + w * 0.86, y - 21, x + w, y + 0.5); c.closePath(); c.fill();
      neon(() => { c.beginPath(); c.moveTo(x + 0.6, y - 25); c.quadraticCurveTo(x + w * 0.86, y - 21, x + w - 0.5, y); });
      break;
    case 'garden':
      c.fillRect(x, y - 2, w, 2.4);
      for (const [q, R] of [[4, 3.2], [9.5, 4.2], [15, 3]]) disc(c, x + q, y - R - 0.6, R);
      c.fillRect(x + w - 11, y - 8.5, 1, 8.5); c.fillRect(x + w - 3, y - 8.5, 1, 8.5); c.fillRect(x + w - 12.4, y - 9.6, 11.8, 1.6);
      break;
    case 'tank':
      box(3, 0, 9, 6);
      c.fillRect(x + w - 12, y - 6, 1, 6.5); c.fillRect(x + w - 5, y - 6, 1, 6.5);
      rr(c, x + w - 13.4, y - 14.5, 11, 9, 1.6); c.fill();
      poly(c, [[x + w - 14.2, y - 14], [x + w - 7.9, y - 18.4], [x + w - 1.6, y - 14]]); c.fill();
      break;
    default:
      box(4, 0, 12, 7); box(19, 0, 5, 4); box(26, 0, 5, 4); c.fillRect(x + 9, y - 17, 1, 10);
  }
}

function house(c: Ctx, b: House, P: CityPal, t: number): void {
  // 侧面：左半边的楼看得见右墙，右半边的看得见左墙
  const sx = b.side > 0 ? b.x + b.w : b.x, s2 = sx + b.side * b.sd, hb = b.h * (1 - 0.0075 * b.sd);
  poly(c, [[sx, 1], [sx, -b.h], [s2, -hb], [s2, 1]]);
  const sg = c.createLinearGradient(0, -b.h, 0, 0);
  sg.addColorStop(0, b.side > 0 ? P.sideL : P.sideD); sg.addColorStop(1, b.side > 0 ? P.sideL2 : P.sideD2);
  c.fillStyle = sg; c.fill();
  if (b.sd > 3.4) { c.fillStyle = P.sideW; for (let i = 0; i < b.rows; i++) c.fillRect(sx + b.side * (b.sd * 0.5) - 0.9, -b.h + 7 + i * b.pitch, 1.8, b.pitch - 5); }
  const g = c.createLinearGradient(0, -b.h, 0, 0);
  g.addColorStop(0, rgba(mix(P.top, P.top2, b.k))); g.addColorStop(1, P.bot);
  c.fillStyle = g; c.fillRect(b.x, -b.h, b.w, b.h + 1);
  c.fillStyle = P.line;
  if (b.win === 'wide') for (let i = 1; i < b.rows; i++) c.fillRect(b.x, -b.h + 4.2 + i * b.pitch, b.w, 0.7);
  else for (let q = 1; q < b.cols; q++) c.fillRect(b.x + PAD + q * CP - 0.35, -b.h + 3, 0.7, b.h - BASE - 2);
  c.fillStyle = P.rim; c.fillRect(b.x, -b.h, b.w, 0.9); c.fillRect(b.side > 0 ? b.x + b.w - 0.7 : b.x, -b.h, 0.7, b.h);
  // 一楼的店面
  const n = Math.max(3, Math.round((b.w - 5) / 6.4)), q = (b.w - 5) / n;
  for (let i = 0; i < n; i++) { c.fillStyle = (i * 7 + b.m * 5) % 4 === 0 ? P.shop0 : P.shop; c.fillRect(b.x + 2.5 + i * q + 0.5, -BASE + 3.4, q - 1, 6.4); }
  c.fillStyle = P.rim; c.fillRect(b.x + 1.4, -BASE + 1.6, b.w - 2.8, 1);
  roof(c, b, P, t);
}
function pane(c: Ctx, w: Win): void {
  if (w.shape === 'pair') { const q = (w.w - 0.9) / 2; c.fillRect(w.x, w.y, q, w.h); c.fillRect(w.x + q + 0.9, w.y, q, w.h); }
  else if (w.shape === 'slit') { const q = (w.w - 1.6) / 3; for (let i = 0; i < 3; i++) c.fillRect(w.x + i * (q + 0.8), w.y, q, w.h); }
  else c.fillRect(w.x, w.y + w.h * 0.14, w.w, w.h * 0.72);
}

/** 画整座城。原点 = 海平线，坐标已经按镜头变换好；P 是按这会儿的天色算出来的颜色 */
export function drawCity(c: Ctx, city: Town, M: YearModel, S: Scene, t: number, P: CityPal, V: View, lite: boolean): void {
  const [x0, x1] = townSpan(V, S), sunk = sunkOf(city, S.rise, 1.2, 56), days = M.days.length;
  c.save();
  c.beginPath(); c.rect(x0, -460, x1 - x0, 461); c.clip();
  // 远处：一道山、两排楼、摩天轮
  const up = sunk ? clamp(S.rise / 5) : 1;
  c.save();
  c.globalAlpha *= up;
  c.fillStyle = P.hill;
  c.beginPath(); c.moveTo(x0, 2);
  for (let x = x0; x < x1 + 16; x += 16) c.lineTo(x, -66 - 29 * Math.cos((x - 10) * 0.0165) - 5 * Math.sin(x * 0.047));
  c.lineTo(x1 + 16, 2);
  c.closePath(); c.fill();
  farRow(c, FAR2, x0, x1, P.far2, P.dot2, 0.75, (1 - up) * 26);
  wheel(c, 84, -112 + (1 - up) * 60, 31, P, t);
  farRow(c, FAR1, x0, x1, P.far1, P.dot1, 0.6, (1 - up) * 40);
  c.restore();
  for (const b of city.order) { c.save(); if (sunk) c.translate(0, sunk[b.m]); house(c, b, P, t); c.restore(); }
  // 窗
  const night = 1 - S.day, soft = softOf(P.halo);
  let cm = -1;
  c.save();
  for (const w of city.ws) {
    if (sunk && w.m !== cm) { cm = w.m; c.restore(); c.save(); c.translate(0, sunk[cm]); }
    const { a, fresh, inS, isN } = litOf(city, w, S, 0.86);
    if (a <= 0.02) { c.fillStyle = P.off; pane(c, w); continue; }
    if (fresh > 0.05) glow(c, w.cx, w.cy, 5 + 9 * fresh, P.halo, 0.8);
    else if (isN && S.glow > 0) glow(c, w.cx, w.cy, 30 * S.glow, P.halo, 0.8);
    else if (night > 0.1 && !lite) { const ga = c.globalAlpha; c.globalAlpha = ga * 0.42 * a * night; c.drawImage(soft, w.x - 4.5, w.y - 4.5, w.w + 9, w.h + 9); c.globalAlpha = ga; }
    const col = fresh > 0 ? mix(P.on, P.hot, fresh) : inS && S.dim > 0 ? mix(P.on, P.sOn, S.dim) : w.k < 0.16 ? P.on2 : P.on;
    c.fillStyle = rgba(col, a * (0.62 + 0.38 * w.lv) * (0.92 + 0.08 * Math.sin(t * (1.2 + w.k * 2) + w.k * 40)));
    pane(c, w);
  }
  c.restore();
  // 贴着水面的雾，把楼脚和海接起来
  const hz = c.createLinearGradient(0, -64, 0, 0);
  hz.addColorStop(0, rgba(P.haze, 0)); hz.addColorStop(1, rgba(P.haze, P.hazeA));
  c.fillStyle = hz; c.fillRect(x0, -64, x1 - x0, 65);
  c.fillStyle = P.tree;
  for (const [x, r0, k] of TREES) { if (x < x0 - 8 || x > x1 + 8) continue; disc(c, x, -5 - r0 * 0.7, r0); if (k > 0.5) disc(c, x + r0 * 0.9, -4 - r0 * 0.4, r0 * 0.7); }
  c.restore();
  // 海堤：一道路，十二盏路灯。走到哪个月，来过的那个月就亮
  c.fillStyle = P.quay; c.fillRect(x0, -5, x1 - x0, 6);
  c.fillStyle = P.quay2; c.fillRect(x0, -5, x1 - x0, 1.6);
  c.fillStyle = P.rail; c.fillRect(x0, -9.2, x1 - x0, 0.6);
  for (let x = Math.ceil(x0 / 7) * 7; x < x1; x += 7) c.fillRect(x, -9.2, 0.6, 4.4);
  const nowM = (S.lit / days) * 12, la = P.lampA * (1 - 0.92 * S.off);
  for (const b of city.bs) {
    const x = b.x + b.w - 1.5, on = M.visit[b.m] > 0 ? clamp((nowM - b.m - 0.55) * 3) * la : 0;
    c.fillStyle = P.pole; c.fillRect(x - 0.5, -21, 1, 16.4); c.fillRect(x - 0.5, -21, 5, 0.9); c.fillRect(x + 2.6, -21.4, 3, 1.5);
    if (on <= 0.02) continue;
    glow(c, x + 4, -19, 13, P.halo, 0.85 * on, 0.35);
    poly(c, [[x + 2.8, -19.6], [x + 5.2, -19.6], [x + 11, -5], [x - 3, -5]]);
    const lg = c.createLinearGradient(0, -19, 0, -5);
    lg.addColorStop(0, rgba(P.halo, 0.42 * on)); lg.addColorStop(1, rgba(P.halo, 0.05 * on));
    c.fillStyle = lg; c.fill();
    c.fillStyle = rgba(P.hot, on); c.fillRect(x + 2.7, -20, 2.8, 1.1);
  }
  walker(c, lerp(-6, W - 24, clamp(S.lit / days)), -5.2, t, S.lit > 0.5 && S.lit < days - 0.5, P.cat, S.cat, 1);
  thread(c, city, S.th, S.tha, { col: P.thread, glow: P.threadG, w: 1.5, gw: 4.4 });
}
