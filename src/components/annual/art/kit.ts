/**
 * 年终总结的画布零件（第 38 批 bb）：颜色、形状、月亮、星、雨——三个世界共用。
 * 全部现画，不带素材文件；不用 roundRect / filter 这些老 WebView 没有的接口。
 */
export type Ctx = CanvasRenderingContext2D;
export type RGB = readonly [number, number, number];
export type Paint = string | RGB;
export type Pt = readonly [number, number];

/** 版面的宽：所有坐标都按 390 宽的手机写，画的时候整体缩放 */
export const W = 390;
export const TAU = Math.PI * 2;

export const clamp = (x: number, a = 0, b = 1): number => (x < a ? a : x > b ? b : x);
/** 大概有几个字宽：汉字一格，数字字母半格多 */
export const ems = (s: string): number => [...s].reduce((n, c) => n + (/[\u2E80-\uFFFF]/.test(c) ? 1 : c === ' ' ? 0.28 : 0.6), 0);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const easeIO = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
/** 固定种子的随机数：同一片城、同一场雨，每次都长一样 */
export const rng = (seed: number) => { let s = seed; return (): number => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };

export const hex = (h: string): RGB => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
export const rgba = (c: Paint, a = 1): string => { const [r, g, b] = typeof c === 'string' ? hex(c) : c; return `rgba(${r | 0},${g | 0},${b | 0},${a})`; };
export const mix = (a: Paint, b: Paint, t: number): RGB => {
  const x = typeof a === 'string' ? hex(a) : a, y = typeof b === 'string' ? hex(b) : b;
  return [lerp(x[0], y[0], t), lerp(x[1], y[1], t), lerp(x[2], y[2], t)];
};

export function poly(c: Ctx, pts: readonly Pt[]): void {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
}
export function slab(c: Ctx, pts: readonly Pt[], col: string): void { poly(c, pts); c.fillStyle = col; c.fill(); }
/** 圆角矩形（canvas 自带的 roundRect 老 WebView 没有） */
export function rr(c: Ctx, x: number, y: number, w: number, h: number, r0: number): void {
  const r = Math.min(r0, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
export function disc(c: Ctx, x: number, y: number, r: number): void { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill(); }
/** 一团光：中间亮、边上化开 */
export function glow(c: Ctx, x: number, y: number, r: number, col: Paint, a: number, mid?: number): void {
  if (a <= 0 || r <= 0) return;
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(col, a));
  if (mid !== undefined) g.addColorStop(0.4, rgba(col, a * mid));
  g.addColorStop(1, rgba(col, 0));
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

// ── 视口：屏幕多大都按 390 宽的版面画 ─────────────────────────────────────

export interface View {
  /** 一格版面 = 多少屏幕像素 */
  s: number;
  /** 画面四边（版面坐标，原点在内容栏左上角；宽屏上 L 是负的） */
  L: number; R: number; T: number; B: number;
  /** 内容栏的高（不含刘海和底部小白条） */
  E: number;
  /** 比设计稿（844 高）高出多少：矮屏是负的，最矮 −124 */
  dk: number;
}
/** 手机按宽度铺满；矮屏按高度缩；宽屏内容栏居中、最多放大到 1.25（特别高的屏再多一点，免得中间空一大截） */
export function viewOf(vw: number, vh: number, safeTop = 0, safeBottom = 0): View {
  const inner = Math.max(320, vh - safeTop - safeBottom);
  const s = Math.max(0.4, Math.min(vw / W, inner / 720, Math.max(1.25, inner / 900)));
  const side = (vw / s - W) / 2, E = inner / s;
  return { s, L: -side, R: W + side, T: -safeTop / s, B: E + safeBottom / s, E, dk: E - 844 };
}

// ── 月亮（和试炼里是同一轮） ──────────────────────────────────────────────

export interface MoonPal { glow: string; a: string; b: string; dark: string; mare: string }
const CRATERS: readonly (readonly [number, number, number])[] = [[0.55, -0.32, 0.17], [0.72, 0.22, 0.12], [0.3, 0.56, 0.2], [0.28, -0.66, 0.09], [-0.42, -0.3, 0.2], [-0.2, 0.36, 0.26], [0.1, -0.1, 0.12], [-0.66, 0.2, 0.1]];
/** f：亮面比例 0（新月）～ 1（满月）；亮的一边朝右，tilt 度数 */
export function moon(c: Ctx, x: number, y: number, R: number, f: number, tilt: number, col: MoonPal, a = 1): void {
  if (a <= 0 || R <= 0) return;
  c.save();
  c.globalAlpha *= a;
  c.translate(x, y);
  const g = c.createRadialGradient(0, 0, R * 0.7, 0, 0, R * 2.1);
  g.addColorStop(0, rgba(col.glow, 0.42)); g.addColorStop(0.5, rgba(col.glow, 0.12)); g.addColorStop(1, rgba(col.glow, 0));
  c.fillStyle = g;
  c.fillRect(-R * 2.2, -R * 2.2, R * 4.4, R * 4.4);
  c.rotate((tilt * Math.PI) / 180);
  c.fillStyle = col.dark;
  disc(c, 0, 0, R);
  c.beginPath(); // 亮的那半
  if (f >= 0.999) c.arc(0, 0, R, 0, TAU);
  else { c.arc(0, 0, R, -Math.PI / 2, Math.PI / 2); c.ellipse(0, 0, Math.abs(1 - 2 * f) * R, R, 0, Math.PI / 2, -Math.PI / 2, f < 0.5); }
  const lg = c.createLinearGradient(R, -R, -R, R);
  lg.addColorStop(0, col.a); lg.addColorStop(1, col.b);
  c.fillStyle = lg;
  c.fill();
  c.clip();
  c.fillStyle = rgba(col.mare, 0.34);
  for (const [cx, cy, cr] of CRATERS) disc(c, cx * R, cy * R, cr * R);
  c.restore();
}

// ── 星、雨、雪 ───────────────────────────────────────────────────────────

const SKY_H = 1100, SKY_W = 1300;
const STARS = (() => { const r = rng(77); return Array.from({ length: 480 }, () => ({ x: r() * SKY_W, y: r() * SKY_H, r: 0.5 + r() * 1.25, o: 0.3 + r() * 0.65, p: r() * TAU, s: 0.6 + r() * 2 })); })();
/** dy：天跟着镜头往下走多少（星只画到 maxY 以上） */
export function stars(c: Ctx, V: View, t: number, a: number, dy: number, col: string, maxY: number): void {
  if (a <= 0) return;
  const span = Math.min(SKY_W, V.R - V.L);
  for (const s of STARS) {
    if (s.x > span) continue;
    let y = (s.y + dy) % SKY_H;
    if (y < 0) y += SKY_H;
    if (V.T + y > maxY) continue;
    c.fillStyle = rgba(col, a * s.o * (0.72 + 0.28 * Math.sin(t * s.s + s.p)));
    disc(c, V.L + s.x, V.T + y, s.r);
  }
}
const DROPS = (() => { const r = rng(31); return Array.from({ length: 170 }, () => ({ x: r(), y: r(), l: 14 + r() * 26, v: 620 + r() * 520, o: 0.18 + r() * 0.5, w: 0.7 + r() * 0.9 })); })();
export function rain(c: Ctx, V: View, t: number, a: number, col: string, slant = 0.16): void {
  if (a <= 0) return;
  c.lineCap = 'round';
  const w = V.R - V.L + 160, h = V.B - V.T;
  for (const d of DROPS) {
    const y = ((d.y * h + t * d.v) % (h + 60)) - 40, x = V.L - 40 + d.x * w - y * slant * 0.6;
    c.strokeStyle = rgba(col, a * d.o); c.lineWidth = d.w;
    c.beginPath(); c.moveTo(x, V.T + y); c.lineTo(x + d.l * slant, V.T + y - d.l); c.stroke();
  }
}
/** 雪：慢，左右飘 */
export function snowfall(c: Ctx, V: View, t: number, a: number, col: string): void {
  if (a <= 0) return;
  const w = V.R - V.L, h = V.B - V.T;
  for (const d of DROPS) {
    const y = ((d.y * h + t * (24 + d.v * 0.045)) % (h + 30)) - 15, x = V.L + ((d.x * w + Math.sin(t * 0.7 + d.x * 40) * 16 + w) % w);
    c.fillStyle = rgba(col, a * (0.35 + d.o * 0.8));
    disc(c, x, V.T + y, 1 + d.w * 1.3);
  }
}
/** 雨打在水面上的圈 */
export function rings(c: Ctx, V: View, t: number, a: number, col: string, y0: number, y1: number): void {
  if (a <= 0 || y1 <= y0) return;
  const r = rng(7), n = Math.round(34 * Math.min(2.4, (V.R - V.L) / W));
  for (let i = 0; i < n; i++) {
    const x = lerp(V.L, V.R, r()), y = lerp(y0, y1, r()), off = r() * 3, sp = 0.7 + r() * 0.6, q = ((t * sp + off) % 1.4) / 1.4, k = 0.4 + ((y - y0) / (y1 - y0)) * 1.1;
    c.strokeStyle = rgba(col, a * (1 - q) * 0.7); c.lineWidth = 0.9;
    c.beginPath(); c.ellipse(x, y, 3 + q * 26 * k, 1 + q * 7 * k, 0, 0, TAU); c.stroke();
  }
}
/** 五角星：五个尖各自多长 */
export function starPts(tips: readonly number[], inner: number): Pt[] {
  const p: Pt[] = [];
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * TAU) / 5, b = a + TAU / 10;
    p.push([Math.cos(a) * tips[i], Math.sin(a) * tips[i]], [Math.cos(b) * inner, Math.sin(b) * inner]);
  }
  return p;
}
/** 八个尖的小闪 */
export function spark(c: Ctx, x: number, y: number, r: number, col: string, inner = 0.3): void {
  c.fillStyle = col;
  c.beginPath();
  for (let k = 0; k < 8; k++) { const a = (k * TAU) / 8 - Math.PI / 2, q = k % 2 ? r * inner : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); }
  c.closePath();
  c.fill();
}

// ── 软件自己的标记：那张猫脸（和底栏同一条路径） ─────────────────────────

export const CAT_D = 'M4.5 9.5 3 3.5l5 3.2a7.6 7.6 0 0 1 8 0l5-3.2-1.5 6a8.4 8.4 0 0 1 1.5 4.9c0 4.6-3.9 7.6-9 7.6s-9-3-9-7.6c0-1.8.55-3.5 1.5-4.9Z';
let catShape: Path2D | null = null;
export const catPath = (): Path2D => (catShape ??= new Path2D(CAT_D));

/** 一只走路的猫：x 是前脚，y 是地面；walking = false 时坐着 */
export function walker(c: Ctx, x: number, y: number, t: number, walking: boolean, col: string, a: number, k: number): void {
  if (a <= 0) return;
  c.save();
  c.globalAlpha *= a;
  c.translate(x, y); c.scale(k, k);
  c.fillStyle = col; c.strokeStyle = col; c.lineCap = 'round'; c.lineJoin = 'round';
  if (walking) {
    const ph = t * 11, by = Math.sin(ph * 2) * 0.3;
    const leg = (px: number, o: number) => { const s = Math.sin(ph + o) * 2.6; c.lineWidth = 1.5; c.beginPath(); c.moveTo(px, -4.6); c.quadraticCurveTo(px + s * 0.3, -2.4, px + s, -0.7); c.stroke(); };
    leg(-10.4, 0); leg(-9, Math.PI); leg(-3.2, Math.PI * 0.8); leg(-1.8, Math.PI * 1.8);
    c.beginPath(); c.ellipse(-6.2, -6.1 + by, 5.9, 2.7, -0.03, 0, TAU); c.fill();
    c.lineWidth = 1.5; c.beginPath(); c.moveTo(-11.4, -6.8 + by); c.bezierCurveTo(-15, -8, -14.6, -12.4, -17 + Math.sin(ph * 0.5), -13.6); c.stroke();
    disc(c, 0.4, -9.4 + by, 2.9);
    poly(c, [[-2.1, -10.4 + by], [-1.6, -14.2 + by], [0.4, -11.9 + by]]); c.fill();
    poly(c, [[0.8, -12 + by], [2.9, -14 + by], [3.2, -10 + by]]); c.fill();
  } else {
    c.beginPath(); c.ellipse(-4, -3.9, 3.5, 4.2, 0, 0, TAU); c.fill();
    poly(c, [[-6.6, -0.3], [-0.4, -0.3], [-1.6, -6]]); c.fill();
    disc(c, -2.6, -9.4, 2.9);
    poly(c, [[-5.2, -10.4], [-4.8, -14.2], [-2.6, -11.9]]); c.fill();
    poly(c, [[-2.4, -12], [-0.3, -14.1], [0.2, -10]]); c.fill();
    c.lineWidth = 1.4; c.beginPath(); c.moveTo(-6.6, -1); c.bezierCurveTo(-10.4, -0.4, -11.4, -3, -9.8 + Math.sin(t * 1.4) * 0.6, -4.6); c.stroke();
  }
  c.restore();
}

export const BLACK_FONT = '"Noto Sans SC Black","Velvet Sans SC",sans-serif';
export const SANS_FONT = '"Velvet Sans SC",sans-serif';
export const SERIF_FONT = '"Velvet Serif SC","Velvet Sans SC",serif';
