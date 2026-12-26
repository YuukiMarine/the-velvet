/**
 * 红色日期动画背后的整座城。照 P5R 日历页的画法：鱼眼镜头从楼顶上往下看，地面鼓成一个球，楼一圈一圈往外张开，
 * 全是黑、灰、白的平涂加墨线，近的暗、远的白，天边一排白楼。
 * 真的是个小星球：楼摆在球面上，算一遍透视再从远到近涂。楼按固定种子排，每次都一样；画一次就当底图用。
 * 坐标：原点在画面正中，一格 = 稿子一像素。
 */
import { seededRand } from '@/components/transition/starPath';

type P2 = [number, number];
/** 镜头离地多高（球的半径是 1）、往下压多少、多长的焦距、整个画面往下挪多少 */
const LIFT = 0.4, PITCH = 1.12, F = 450, DOWN = 22, SP = Math.sin(PITCH), CP = Math.cos(PITCH), EYE = 1 + LIFT;
/** 球面上一点 → 画面。u 往右、v 往前（弧度），r 离球心多远；第三个数是离镜头多远 */
const spot = (u: number, v: number, r: number): [number, number, number] => {
  const x = r * Math.sin(u), y = r * Math.cos(u) * Math.cos(v) - EYE, z = r * Math.cos(u) * Math.sin(v), Z = Math.max(0.02, z * CP - y * SP), Y = y * CP + z * SP;
  return [(F * x) / Z, (-F * Y) / Z + DOWN, Math.hypot(x, y, z)];
};
/** 球心在画面上的位置：天上一圈圈的弧绕着它 */
export const CORE = (F * CP) / SP + DOWN;
/** 地平线：往 a 方向看过去（0 = 正前方）那一点 */
const rim = (a: number): P2 => { const s = Math.sqrt(1 - 1 / EYE ** 2), d = 1 / EYE, up = -s, x = d * Math.sin(a), z = d * Math.cos(a), t = Math.sqrt(EYE ** 2 - 1), Z = (z * CP - up * SP) * t, Y = (up * CP + z * SP) * t; return [(F * x * t) / Math.max(0.05, Z), (-F * Y) / Math.max(0.05, Z) + DOWN]; };
export const HORIZON = rim(0)[1];

interface Tower { u0: number; u1: number; v0: number; v1: number; /** 从哪儿起、到哪儿顶（离球心） */ low: number; top: number; far: number; seed: number }
const LOT = 0.058, STREET = 0.02, NEAR = -7, DEEP = 17, SIDEWAYS = 17;
/** 第 i 块地从哪儿开始：每五块空一条街 */
const lot = (i: number) => i * LOT + Math.floor(i / 5) * STREET;
/** 站在镜头这儿，球面上这一点露没露出来（差一点点的也算：后面的高楼会从地平线上冒头） */
const over = (u: number, v: number) => EYE * Math.cos(u) * Math.cos(v) - 1 > -0.13;
const TOWN: Tower[] = (() => {
  const out: Tower[] = [];
  for (let j = NEAR; j < DEEP; j++) for (let i = -SIDEWAYS; i < SIDEWAYS; i++) {
    const s = (i + 40) * 31.7 + (j + 20) * 7.13, f = (k: number) => seededRand(s + k * 1.91), v = lot(j), u = lot(i) + f(3) * 0.006;
    if (!over(u, v)) continue;
    const w = LOT * (0.84 + f(1) * 0.16), d = LOT * (0.8 + f(2) * 0.18), tall = f(4) ** 2.2;
    out.push({ u0: u, u1: u + w, v0: v, v1: v + d, low: 1, top: 1 + (v > 0.62 ? 0.045 + tall * 0.17 : v > 0.3 ? 0.03 + tall * 0.15 : 0.026 + tall * 0.08), far: 0, seed: s });
  }
  for (const t of out) t.far = spot((t.u0 + t.u1) / 2, (t.v0 + t.v1) / 2, 1)[2];
  return out.sort((a, b) => b.far - a.far);
})();

const mix = (a: number[], b: number[], t: number) => `rgb(${a.map((x, i) => Math.round(x + (b[i] - x) * t)).join(' ')})`;
/** 一面墙从近到远是什么颜色：[离镜头多远, 颜色] */
const ramp = (stops: Array<[number, number[]]>) => (d: number) => { let i = 1; while (i < stops.length - 1 && d > stops[i][0]) i++; const [a, x] = stops[i - 1], [b, y] = stops[i]; return mix(x, y, Math.min(1, Math.max(0, (d - a) / (b - a)))); };
const ROOF = ramp([[0.42, [128, 126, 129]], [0.6, [176, 173, 172]], [0.82, [228, 225, 220]], [1, [255, 254, 251]]]);
const FACE = ramp([[0.42, [62, 60, 65]], [0.62, [104, 102, 105]], [0.84, [168, 165, 162]], [1, [238, 235, 229]]]);
const SIDE = ramp([[0.42, [11, 10, 13]], [0.66, [22, 21, 25]], [0.86, [92, 90, 91]], [1, [206, 202, 195]]]);
const INK = ramp([[0.42, [6, 5, 8]], [0.8, [22, 21, 25]], [1, [150, 146, 141]]]);

type Quad = readonly (readonly [number, number, number])[];
const lay = (ctx: CanvasRenderingContext2D, q: Quad) => { ctx.beginPath(); q.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
/** 墙上第 (s, t) 处：s 从左到右、t 从下到上 */
const on = (q: Quad, s: number, t: number): P2 => { const a = [q[0][0] + (q[1][0] - q[0][0]) * s, q[0][1] + (q[1][1] - q[0][1]) * s], b = [q[3][0] + (q[2][0] - q[3][0]) * s, q[3][1] + (q[2][1] - q[3][1]) * s]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
const strip = (ctx: CanvasRenderingContext2D, q: Quad, s0: number, s1: number, t0: number, t1: number) => { const p = [on(q, s0, t0), on(q, s1, t0), on(q, s1, t1), on(q, s0, t1)]; ctx.moveTo(...p[0]); for (let i = 1; i < 4; i++) ctx.lineTo(...p[i]); ctx.closePath(); };

/** 看得见的那几面：正面（朝着镜头）、侧面、屋顶 */
const walls = (t: Tower) => {
  const box = (u: number, v: number, r: number) => spot(u, v, r), um = (t.u0 + t.u1) / 2, right = um < 0;
  const u = right ? t.u1 : t.u0, front: Quad = [box(t.u0, t.v0, t.low), box(t.u1, t.v0, t.low), box(t.u1, t.v0, t.top), box(t.u0, t.v0, t.top)];
  const side: Quad = right ? [box(u, t.v0, t.low), box(u, t.v1, t.low), box(u, t.v1, t.top), box(u, t.v0, t.top)] : [box(u, t.v1, t.low), box(u, t.v0, t.low), box(u, t.v0, t.top), box(u, t.v1, t.top)];
  const roof: Quad = [box(t.u0, t.v0, t.top), box(t.u1, t.v0, t.top), box(t.u1, t.v1, t.top), box(t.u0, t.v1, t.top)];
  return { front, side, roof, /** 走到镜头底下以后，正面就看不见了 */ faces: t.v0 > 0 };
};
const seen = (q: Quad, w: number, h: number) => q.some(([x, y]) => Math.abs(x) < w / 2 + 40 && Math.abs(y) < h / 2 + 40);

const ground = (ctx: CanvasRenderingContext2D, h: number) => { ctx.beginPath(); for (let i = -30; i <= 30; i++) { const [x, y] = rim(i * 0.05); if (i === -30) ctx.moveTo(x, y); else ctx.lineTo(x, y); } const [x] = rim(1.5); ctx.lineTo(x, h); ctx.lineTo(-x, h); ctx.closePath(); };

/** 电视塔：两条往上收的弧线，黑的，横着几道白 */
const mast = (ctx: CanvasRenderingContext2D, u: number, v: number, top: number, wide: number, dark: string, lit: string) => {
  const half = (k: number) => wide * (1 - k) ** 2.1 + 0.0016, N = 16, L = Array.from({ length: N + 1 }, (_, i) => spot(u - half(i / N), v, 1 + (top - 1) * (i / N))), R = Array.from({ length: N + 1 }, (_, i) => spot(u + half(i / N), v, 1 + (top - 1) * (i / N)));
  lay(ctx, [...L, ...R.reverse()]); ctx.fillStyle = dark; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = lit; ctx.stroke(); R.reverse();
  ctx.beginPath(); for (let i = 0; i < 11; i++) { ctx.moveTo(L[i][0], L[i][1]); ctx.lineTo(R[i + 1][0], R[i + 1][1]); ctx.moveTo(R[i][0], R[i][1]); ctx.lineTo(L[i + 1][0], L[i + 1][1]); } ctx.lineWidth = 0.7; ctx.stroke();
  for (const k of [0.36, 0.62]) { const a = spot(u - half(k) - 0.006, v, 1 + (top - 1) * k), b = spot(u + half(k) + 0.006, v, 1 + (top - 1) * k); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineWidth = 4; ctx.strokeStyle = dark; ctx.stroke(); ctx.lineWidth = 1.4; ctx.strokeStyle = lit; ctx.stroke(); }
};

/** 白天的城 */
export const paintTown = (ctx: CanvasRenderingContext2D, w: number, h: number): void => {
  ctx.lineJoin = 'round';
  const g = ctx.createLinearGradient(0, HORIZON, 0, h / 2); g.addColorStop(0, '#d9d5cf'); g.addColorStop(0.22, '#8b888a'); g.addColorStop(0.55, '#3b393e'); g.addColorStop(1, '#17161a');
  ground(ctx, h); ctx.fillStyle = g; ctx.fill();
  // 街上的分道线
  ctx.strokeStyle = 'rgba(255, 255, 255, .5)'; ctx.setLineDash([7, 6]);
  for (let i = -15; i <= 15; i += 5) { ctx.beginPath(); for (let v = -0.42; v < 0.7; v += 0.04) { const p = spot(lot(i) - STREET / 2, v, 1); if (v < -0.41) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]); } ctx.lineWidth = 1.2; ctx.stroke(); }
  ctx.setLineDash([]);
  let masts = false;
  for (const t of TOWN) {
    // 两座塔插在远处那几排楼中间
    if (!masts && t.far < 0.93) { masts = true; mast(ctx, 0.3, 0.6, 1.36, 0.045, '#1a191d', '#e9e6df'); mast(ctx, -0.36, 0.66, 1.3, 0.02, '#c9c5be', '#ffffff'); }
    const { front, side, roof, faces } = walls(t), f = (k: number) => seededRand(t.seed + k * 2.37);
    if (!seen(roof, w, h) && !seen(front, w, h)) continue;
    ctx.lineWidth = t.far > 0.86 ? 0.7 : 1.1; ctx.strokeStyle = INK(t.far);
    lay(ctx, side); ctx.fillStyle = SIDE(t.far); ctx.fill(); ctx.stroke();
    // 侧面压黑，几笔白线提一下
    if (t.far < 0.82 && f(5) > 0.45) { ctx.beginPath(); for (let i = 1; i < 6; i++) strip(ctx, side, 0.12, 0.88, i / 6 - 0.02, i / 6 + 0.02); ctx.fillStyle = 'rgba(214, 210, 203, .5)'; ctx.fill(); }
    if (faces) {
      lay(ctx, front); ctx.fillStyle = FACE(t.far); ctx.fill(); ctx.stroke();
      const rows = Math.min(12, Math.max(2, Math.round((t.top - 1) / 0.016))), cols = 3 + Math.floor(f(6) * 3); ctx.beginPath();
      if (f(7) > 0.5) for (let y = 0; y < rows; y++) strip(ctx, front, 0.1, 0.9, (y + 0.3) / (rows + 0.4), (y + 0.72) / (rows + 0.4));
      else for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (seededRand(t.seed + y * 5.1 + x * 1.7) > 0.25) strip(ctx, front, (x + 0.22) / cols, (x + 0.78) / cols, (y + 0.3) / (rows + 0.4), (y + 0.78) / (rows + 0.4));
      ctx.fillStyle = t.far > 0.8 ? 'rgba(255, 255, 255, .62)' : f(8) > 0.4 ? 'rgba(10, 9, 12, .72)' : 'rgba(236, 232, 224, .66)'; ctx.fill();
    }
    lay(ctx, roof); ctx.fillStyle = ROOF(t.far); ctx.fill(); ctx.stroke();
    // 屋顶上的东西：水箱、一排空调、停机坪、几笔墨线
    if (t.far > 0.84) continue;
    const k = f(9), um = t.u0 + (t.u1 - t.u0) * (0.16 + f(10) * 0.4), vm = t.v0 + (t.v1 - t.v0) * (0.2 + f(11) * 0.34);
    if (k > 0.55) {
      const b = walls({ ...t, u0: um, u1: um + LOT * 0.3, v0: vm, v1: vm + LOT * 0.28, low: t.top, top: t.top + 0.009 + f(12) * 0.012 });
      for (const [q, c] of [[b.side, SIDE(t.far)], [b.front, FACE(t.far)], [b.roof, ROOF(Math.min(1, t.far + 0.16))]] as const) { lay(ctx, q); ctx.fillStyle = c; ctx.fill(); ctx.stroke(); }
    } else if (k > 0.3) { ctx.beginPath(); for (let i = 0; i < 4; i++) strip(ctx, roof, 0.14 + i * 0.19, 0.25 + i * 0.19, 0.2, 0.44); ctx.fillStyle = FACE(t.far); ctx.fill(); ctx.stroke(); }
    else if (k > 0.265) { ctx.beginPath(); strip(ctx, roof, 0.3, 0.37, 0.26, 0.74); strip(ctx, roof, 0.62, 0.69, 0.26, 0.74); strip(ctx, roof, 0.37, 0.62, 0.46, 0.54); ctx.fillStyle = 'rgba(255, 255, 255, .78)'; ctx.fill(); }
    ctx.beginPath(); strip(ctx, roof, 0.06, 0.94, 0.05, 0.085); ctx.fillStyle = 'rgba(8, 7, 10, .5)'; ctx.fill();
  }
};

/** 夜里：整座城压暗以后，窗子还亮着几点，高楼顶上一闪一闪的红灯 */
export const paintNight = (ctx: CanvasRenderingContext2D, w: number, h: number): void => {
  for (let i = 0; i < 90; i++) { const x = (seededRand(i * 3.1 + 0.7) - 0.5) * w, y = -h / 2 + seededRand(i * 5.3 + 1.9) * (HORIZON - 40 + h / 2), r = 0.5 + seededRand(i * 7.7) ** 3 * 1.4; ctx.fillStyle = i % 7 ? 'rgba(255, 255, 255, .8)' : 'rgba(186, 172, 255, .9)'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }
  for (const t of TOWN) {
    const { front, roof, faces } = walls(t); if (!seen(roof, w, h) && !seen(front, w, h)) continue;
    const f = (k: number) => seededRand(t.seed + k * 4.11);
    if (faces) { ctx.beginPath(); for (let i = 0; i < 5; i++) if (f(i) > 0.5) { const x = 0.12 + f(i + 9) * 0.66, y = 0.1 + f(i + 19) * 0.74; strip(ctx, front, x, x + 0.16, y, y + 0.07); } ctx.fillStyle = f(30) > 0.3 ? 'rgba(255, 236, 190, .92)' : 'rgba(178, 214, 255, .9)'; ctx.fill(); }
    if (f(31) > 0.8) { const [x, y] = roof[f(32) > 0.5 ? 2 : 3]; ctx.fillStyle = 'rgba(255, 24, 24, .28)'; ctx.beginPath(); ctx.arc(x, y, 5.5, 0, 7); ctx.fill(); ctx.fillStyle = '#ff2a20'; ctx.beginPath(); ctx.arc(x, y, 1.9, 0, 7); ctx.fill(); }
  }
};
