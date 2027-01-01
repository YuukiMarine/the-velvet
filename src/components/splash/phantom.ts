/**
 * 「红黑剪报风」里大块的东西，全画在一张画布上：炸开的星、三个特写、往外冲的白光、字卡的红底、弧、四排楼、黑裂片。
 * 名字、预告函、星芒这些小件还是 DOM（SplashP5.tsx）。为什么要画在画布上，见 midnight.ts 开头：
 * 这些一层层挂着合起来有 60 屏，手机的显存装不下，黑裂片和楼会只画出一截。
 *
 * 坐标：原点在屏幕正中，一格 = 稿子一像素（390×844）；w、h 是这块屏幕有多少格，px = 屏幕上一像素合几格。
 */
import { NEEDLES, PAINT, RED, STAR, type Pt } from '@/components/p5r/burst';
import { ARCS, CITY, GROUND, SKY, TOWER, type Block } from './city';
import { bezier, lay, mix, part, type Sheets } from './midnight';

type Ctx = CanvasRenderingContext2D;
/** 切到字卡的时候；最后一样东西落定的时候（这以后画布停在那一格） */
export const PHANTOM_CARD = 905;
export const PHANTOM_END = 1480;
const RAD = Math.PI / 180, U = 56;
const shape = (p: readonly Pt[], k: number) => `M${p.map(([x, y]) => `${(x * k).toFixed(1)} ${(y * k).toFixed(1)}`).join('L')}Z`;
const pins = (p: readonly Pt[], k: number) => Array.from({ length: p.length / 2 }, (_, i) => `M${(p[i * 2][0] * k).toFixed(1)} ${(p[i * 2][1] * k).toFixed(1)}L${(p[i * 2 + 1][0] * k).toFixed(1)} ${(p[i * 2 + 1][1] * k).toFixed(1)}`).join('');
/** 三个特写：标志的笔画大得只看得见一角。[粗线…]，都是满屏白 */
const CUTS: Array<{ d: string; w: number }[]> = [
  [{ d: 'M-260-330L300 390 M-240 190L240-290 M60 440L230-120', w: 52 }, { d: 'M-120-420A330 330 0 0 1 150 260', w: 15 }, { d: 'M-230-40L230 20', w: 22 }],
  [{ d: 'M-90-460L250 470 M260-420L-60 470', w: 74 }, { d: 'M-240-120L240-10 M-240 90L240 0', w: 26 }],
  [{ d: 'M-250 70C-250-330 90-420 130-60 160 210-40 330-250 250', w: 46 }, { d: 'M-230 440L240-430 M-40-440L240 330', w: 60 }],
];
/** 往外冲的白光：一圈长短不一的楔子 */
const RUSH = Array.from({ length: 22 }, (_, i) => { const a = (i / 22) * Math.PI * 2 + (i % 3) * 0.07, w = 0.02 + ((i * 7) % 5) * 0.011, r = 150 + ((i * 13) % 7) * 26, c = (q: number, d: number) => `${(Math.cos(q) * d).toFixed(0)} ${(Math.sin(q) * d).toFixed(0)}`; return `M${c(a, r)}L${c(a - w, 760)}L${c(a + w, 760)}Z`; }).join('');
const SLAB = 'M-1200 509L-104 74L-150 44L70-92L46-118L1200-689V-258L120 66L164 92L-46 176L-28 206L-1200 659Z', CRACK = 'M-1200 501L-92 82 M1200-681L30-124';
/** 一排楼：什么时候顶上来、楼脚底下的地、三档墙色、暗面、窗子 */
const ROWS: Array<{ at: number; list: Block[]; foot: number; tones: string[]; dark: string; glass: string; tower?: true }> = [
  { at: 960, list: CITY.far, foot: GROUND.far, tones: ['#f4f1ea', '#dcd8d0', '#ffffff'], dark: '#8f8b85', glass: '#a9a59e', tower: true }, { at: 1030, list: CITY.mid, foot: GROUND.mid, tones: ['#8b8781', '#6d6964', '#a8a49d'], dark: '#34323a', glass: '#e8e4dc' },
  { at: 1090, list: CITY.near, foot: GROUND.near, tones: ['#45424a', '#2f2d33', '#5b5860'], dark: '#121115', glass: '#c9c5bd' }, { at: 1150, list: CITY.edge, foot: GROUND.edge, tones: ['#1b1a1e', '#141316', '#232127'], dark: '#050506', glass: '#5f5b66' },
];

const SLAM = bezier(0.7, 0, 1, 0.5), BURST = bezier(0.2, 0.6, 0.4, 1), SLIDE = bezier(0.1, 0.9, 0.2, 1.12), ARC = bezier(0.1, 0.8, 0.2, 1), RISE = bezier(0.12, 0.9, 0.25, 1.12);

/** 网点：一小格画细一点再缩着铺，边才是圆的。gap = 隔多远，dot = 点多大，turn = 转多少度 */
const dots = (gap: number, dot: number, ink: string, ground: string) => {
  const c = document.createElement('canvas'), n = 36; c.width = c.height = n; const g = c.getContext('2d'); if (!g) return null;
  g.fillStyle = ground; g.fillRect(0, 0, n, n); g.fillStyle = ink; g.beginPath(); g.arc(n / 2, n / 2, (dot / gap) * n, 0, 7); g.fill(); return { c, k: gap / n };
};
type Dots = ReturnType<typeof dots>;
export interface Kit { sheets: Sheets; star: Path2D; big: Path2D; paint: Path2D[]; pins: Path2D; cuts: Array<{ d: Path2D; w: number }[]>; rush: Path2D; slab: Path2D; crack: Path2D; tower: Path2D; rows: Array<Array<{ side: Path2D; wall: Path2D; glass: Path2D; tone: string }>>; ink: Dots; red: Dots; light: Dots; hot: Dots }
export const makeKit = (): Kit => {
  const P = (d: string) => new Path2D(d);
  return {
    sheets: new Map(), star: P(shape(STAR, U)), big: P(shape(RED, U)), paint: PAINT.map((p) => P(shape(p, U))), pins: P(pins(NEEDLES, U)), cuts: CUTS.map((c) => c.map((l) => ({ d: P(l.d), w: l.w }))), rush: P(RUSH), slab: P(SLAB), crack: P(CRACK), tower: P(TOWER),
    rows: ROWS.map((r) => r.list.map((b) => ({ side: P(b.side), wall: P(b.front + b.top), glass: P(b.glass), tone: r.tones[b.tone] }))),
    ink: dots(7, 1.14, '#2b2a2f', '#0d0c0e'), red: dots(9, 1.59, '#a10018', '#cf0021'), light: dots(9, 1.9, '#17161a', '#fbfaf6'), hot: dots(9, 1.7, '#8f0019', '#e6002d'),
  };
};
/** 用网点当颜料。z = 一格合几格；turn = 歪多少度（跟着图形一起动）；x、y = 从哪个角起铺 */
const fillDots = (g: Ctx, d: Dots, flat: string, z: number, turn = 0, x = 0, y = 0): string | CanvasPattern => {
  const p = d && g.createPattern(d.c, 'repeat'); if (!p || !p.setTransform) return flat;
  const k = d.k * z, c = Math.cos(turn * RAD) * k, s = Math.sin(turn * RAD) * k; p.setTransform(new DOMMatrix([c, s, -s, c, x, y])); return p;
};

/** 一格一格硬跳的：[从几成起, 放大, 转几度] */
const jump = (k: ReadonlyArray<readonly [number, number, number]>, t: number): readonly [number, number, number] => { let a = k[0]; for (const b of k) if (t >= b[0]) a = b; return a; };
const POP = [[0.01, 0.4, -14], [0.45, 1.12, 4], [1, 1, 0]] as const, THROWN = [[0.01, 0.7, 5], [0.22, 0.94, -3], [0.44, 1.02, 0], [0.66, 1.1, 2], [1, 1.22, -1]] as const;

type Jump = ReadonlyArray<readonly [number, number, number]>;
/** 炸开的几样：什么时候开始、走多久、怎么跳、画什么（先后就是上下） */
const BITS: Array<[number, number, Jump, (g: Ctx, s: Kit) => void]> = [
  [66, 90, POP, (g, s) => { g.fillStyle = fillDots(g, s.hot, '#e6002d', 1, 45); g.fill(s.big); }],
  [132, 400, THROWN, (g, s) => { g.fillStyle = fillDots(g, s.light, '#fbfaf6', 1, 45); s.paint.forEach((p) => g.fill(p)); g.strokeStyle = '#fbfaf6'; g.lineWidth = 2; g.stroke(s.pins); }],
  [200, 90, POP, (g, s) => { g.strokeStyle = '#fff'; g.lineWidth = 1.2; g.stroke(s.star); }],
  [0, 90, POP, (g, s) => { g.fillStyle = fillDots(g, s.light, '#fbfaf6', 1, 45); g.fill(s.star); }],
];
const burst = (g: Ctx, ms: number, w: number, h: number, s: Kit, px: number) => {
  // 原作一格停几帧：每样东西跳到第几格没变，整张就不用重画
  const at = BITS.map(([t0, dur, keys]) => { const t = part(ms, t0, dur); return ms < t0 || t < keys[0][0] ? null : jump(keys, t); });
  lay(g, s.sheets, `炸${at.map((k) => (k ? k.join(',') : '')).join('|')}`, (o) => {
    o.fillStyle = fillDots(o, s.ink, '#0d0c0e', px, 0, -w / 2, -h / 2); o.fillRect(-w / 2, -h / 2, w, h); o.translate(0, -20);
    BITS.forEach(([, , , draw], i) => { const k = at[i]; if (!k) return; o.save(); o.scale(k[1], k[1]); o.rotate(k[2] * RAD); draw(o, s); o.restore(); });
  }, []);
  if (ms >= 300) { const t = SLAM(part(ms, 360, 200)), k = mix(1, 12, t); g.save(); g.translate(0, -20); g.scale(k, k); g.rotate(9 * t * RAD); g.fillStyle = '#0b0a0b'; g.fill(s.star); g.restore(); }
};
/** 红底特写，三个硬切；再往外一冲 */
const close = (g: Ctx, ms: number, w: number, h: number, s: Kit, px: number) => {
  lay(g, s.sheets, 'red', (o) => { o.fillStyle = fillDots(o, s.red, '#cf0021', px, 0, -w / 2, -h / 2); o.fillRect(-w / 2, -h / 2, w, h); }, []); g.strokeStyle = '#fff';
  const i = Math.floor((ms - 540) / 95);
  if (i < 3) { const t = part(ms, 540 + i * 95, 95), k = mix(1.1, 1, t); g.save(); g.scale(k, k); g.rotate(-1.5 * (1 - t) * RAD); for (const l of s.cuts[i]) { [2.3, 1.9, 1.55, 1.25].forEach((z, j) => { g.globalAlpha = 0.08 + j * 0.05; g.lineWidth = l.w * z; g.stroke(l.d); }); g.globalAlpha = 1; g.lineWidth = l.w; g.stroke(l.d); } g.restore(); return; }
  const t = part(ms, 825, 240), k = mix(0.5, 2.6, BURST(t)); g.save(); g.globalAlpha = t < 0.01 ? BURST(t / 0.01) : t < 0.6 ? 1 : 1 - BURST((t - 0.6) / 0.4); g.scale(k, k); g.fillStyle = '#fff'; g.fill(s.rush); g.restore();
};
/** 字卡的底：红、弧、四排楼先后顶上来（冲过头一点再坐回去）、一道黑裂片 */
const card = (g: Ctx, ms: number, w: number, h: number, s: Kit) => {
  if (ms >= 1330 && ms < 1365) { g.fillStyle = '#fff'; g.fillRect(-w / 2, -h / 2, w, h); }
  else lay(g, s.sheets, 'card', (o) => { o.save(); o.translate(0, -h * 0.04); o.scale(w * 1.2, h * 0.74); const c = o.createRadialGradient(0, 0, 0, 0, 0, 1); c.addColorStop(0, '#ee0a24'); c.addColorStop(0.52, '#d80019'); c.addColorStop(1, '#8e0010'); o.fillStyle = c; o.fillRect(-1, -1, 2, 2); o.restore(); }, []);
  // 弧是一整组一起透的，所以一条条直接按自己的深浅画（互不重叠）
  const a = mix(0.7, 1, ARC(part(ms, 1000, 260))); g.save(); g.translate(0, SKY * (1 - a)); g.scale(a, a); g.strokeStyle = '#0b0a0b'; ARCS.forEach((r, i) => { g.globalAlpha = 0.9 - i * 0.17; g.lineWidth = 24 - i * 2; g.beginPath(); g.arc(0, SKY, r, 0, Math.PI * 2); g.stroke(); }); g.restore();
  ROWS.forEach((r, i) => {
    const y = 330 * (1 - RISE(part(ms, r.at, 300))); g.save(); g.translate(0, y); g.fillStyle = r.dark; g.beginPath(); g.arc(0, SKY, r.foot, 0, Math.PI * 2); g.fill(); g.lineJoin = 'round'; g.strokeStyle = '#0b0a0b'; g.lineWidth = 1.6;
    for (const b of s.rows[i]) { g.fillStyle = r.dark; g.fill(b.side); g.fillStyle = b.tone; g.fill(b.wall); g.stroke(b.wall); g.fillStyle = r.glass; g.fill(b.glass); }
    if (r.tower) { g.lineJoin = 'miter'; g.fillStyle = '#1b1a1d'; g.fill(s.tower); g.strokeStyle = '#f4f1ea'; g.lineWidth = 1.5; g.stroke(s.tower); }
    g.restore();
  });
  const t = 1 - SLIDE(part(ms, 905, 150)); g.save(); g.translate(-1100 * t, 440 * t); g.fillStyle = '#0b0a0b'; g.fill(s.slab); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke(s.crack); g.restore();
};
export const paintPhantom = (g: Ctx, ms: number, w: number, h: number, s: Kit, px: number) => { if (ms < 540) burst(g, ms, w, h, s, px); else if (ms < PHANTOM_CARD) close(g, ms, w, h, s, px); else card(g, ms, w, h, s); };
