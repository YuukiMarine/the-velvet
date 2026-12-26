/**
 * 靛蓝色房间那条走廊。照的是 P3R 走进天鹅绒房间的过场（玩家录像的定格，量过门的四个角、地上光的走向和颜色）：
 * 漆黑的靛色里一扇扇白门立在两边，镜头斜着往前冲、一路打滚；每扇门把一块蓝光斜斜地铺到对面，两块光叠着的地方变成青的；
 * 墙脚四道蓝线，最粗的一道贴地；尽头一面雕花的铁格子墙，正中一扇门。原作门边站着人，这里换成我们的玻璃蝶，它在前头领路。
 * 是真的三维：每一帧把门、光、墙脚线投到画面上，近处切掉镜头后面的部分。只管画，不管时间从哪来。
 */
import { BODY, FORE, HIND } from '@/components/hero/Butterfly';

type Ctx = CanvasRenderingContext2D;
type V3 = readonly [x: number, y: number, z: number];
type V2 = [number, number];

export const TINT = { night: '#0b0529', line: '#2433ff', beam: [22, 104, 230] as const, door: '#ffffff', iron: '#2446d6', fly: ['#6f9bff', '#3d63ff', '#2a45ff', '#2233f0', '#1a24c8'] };

/** 两边的门：离中线多远、半宽、多高、第一对在哪、隔多远、几对；尽头那面墙在哪 */
const SIDE = 1.32, HALF = 0.44, TALL = 2.6, FIRST = 1.7, GAP = 2.7, PAIRS = 5, WALL = 3.3, END = FIRST + GAP * PAIRS + 2.6;
const EYE = 1.02, FOCAL = 330, NEAR = 0.16;

/** 关键帧之间走一条单调的曲线：不在每个关键帧上停一下 */
const curve = (keys: ReadonlyArray<readonly [number, number]>) => {
  const n = keys.length, d = keys.slice(1).map(([t, v], i) => (v - keys[i][1]) / (t - keys[i][0]));
  const m = keys.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i])));
  return (t: number) => {
    if (t <= keys[0][0]) return keys[0][1]; if (t >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0; while (t > keys[i + 1][0]) i++;
    const [t0, a] = keys[i], [t1, b] = keys[i + 1], h = t1 - t0, x = (t - t0) / h, x2 = x * x, x3 = x2 * x;
    return a * (2 * x3 - 3 * x2 + 1) + m[i] * h * (x3 - 2 * x2 + x) + b * (3 * x2 - 2 * x3) + m[i + 1] * h * (x3 - x2);
  };
};
/** 镜头走到哪、滚了多少度、往下看几度 */
const dolly = curve([[0, -0.6], [420, 2.6], [900, 8.6], [1330, 14.3], [1620, 15.6], [2060, END - 0.2]]);
const roll = curve([[0, 13], [420, 9], [980, -11], [1330, -13], [1700, -10], [2060, 0]]);
const tip = curve([[0, 6], [900, 4], [1500, 2], [2060, 0]]);

/** 尽头那面铁格子墙的一格（120 × 240），也铺在名字后面 */
const coil = (cx: number, cy: number, r: number, from: number, turns: number) => Array.from({ length: 20 }, (_, i) => { const t = i / 19, a = from + t * turns * Math.PI * 2, q = r * (1 - 0.8 * t); return `${i ? 'L' : 'M'}${(cx + Math.cos(a) * q).toFixed(1)} ${(cy + Math.sin(a) * q).toFixed(1)}`; }).join('');
export const LATTICE = [
  'M4 0V240M10 0V240M110 0V240M116 0V240', 'M10 0L60 60 110 0M10 120L60 60 110 120M10 120L60 180 110 120M10 240L60 180 110 240', 'M60 0V34M60 86V154M60 206V240',
  'M60 34L74 60 60 86 46 60ZM60 154L74 180 60 206 46 180Z', 'M60 96A24 24 0 1 1 59.900 96ZM60 104A16 16 0 1 1 59.900 104Z', 'M60 106L64 116 74 120 64 124 60 134 56 124 46 120 56 116Z',
  coil(28, 60, 13, 0, 1.3), coil(92, 60, 13, Math.PI, -1.3), coil(28, 180, 13, 0, 1.3), coil(92, 180, 13, Math.PI, -1.3), coil(24, 100, 9, Math.PI, 1.1), coil(96, 100, 9, 0, -1.1), coil(24, 140, 9, Math.PI, -1.1), coil(96, 140, 9, 0, 1.1),
].join('');

interface Cam { z: number; c: number; s: number; pc: number; ps: number }
const see = (cam: Cam, [x, y, z]: V3): V3 => { const Y = y - EYE, Z = z - cam.z; return [x, Y * cam.pc + Z * cam.ps, Z * cam.pc - Y * cam.ps]; };
const shot = (cam: Cam, [x, y, z]: V3): V2 => { const X = (FOCAL * x) / z, Y = (-FOCAL * y) / z; return [X * cam.c - Y * cam.s, X * cam.s + Y * cam.c]; };
/** 投一个面：镜头后面的部分沿近处那一刀切掉 */
const face = (cam: Cam, pts: V3[]): V2[] => {
  const v = pts.map((p) => see(cam, p)), out: V3[] = [];
  v.forEach((a, i) => { const b = v[(i + 1) % v.length], ia = a[2] >= NEAR, ib = b[2] >= NEAR; if (ia) out.push(a); if (ia !== ib) { const k = (NEAR - a[2]) / (b[2] - a[2]); out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, NEAR]); } });
  return out.map((p) => shot(cam, p));
};
const trace = (ctx: Ctx, p: V2[]) => { p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };

let wings: { fore: Path2D[]; hind: Path2D[]; body: Path2D } | null = null;
/** 平涂的蝴蝶：open 是翅膀张开多少；tones 从亮到暗五档 */
export const paintFly = (ctx: Ctx, x: number, y: number, size: number, open: number, turn: number, tones: readonly string[]) => {
  wings ??= { fore: [FORE.sil, ...FORE.planes.map(([, d]) => d)].map((d) => new Path2D(d)), hind: [HIND.sil, ...HIND.planes.map(([, d]) => d)].map((d) => new Path2D(d)), body: new Path2D(BODY) };
  const at = (k: string) => tones['abcde'.indexOf(k)];
  ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.scale(size / 440, size / 440);
  for (const side of [-1, 1]) {
    ctx.save(); ctx.scale(side * open, 1);
    ctx.fillStyle = at(HIND.base); ctx.fill(wings.hind[0]); HIND.planes.forEach(([k], i) => { ctx.fillStyle = at(k); ctx.fill(wings!.hind[i + 1]); });
    ctx.fillStyle = at(FORE.base); ctx.fill(wings.fore[0]); FORE.planes.forEach(([k], i) => { ctx.fillStyle = at(k); ctx.fill(wings!.fore[i + 1]); });
    ctx.restore();
  }
  ctx.fillStyle = tones[4]; ctx.fill(wings.body); ctx.restore();
};

let iron: Path2D | null = null;
const rgba = ([r, g, b]: readonly [number, number, number], a: number) => `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
const clamp = (x: number) => Math.min(1, Math.max(0, x));

/** 走到第 ms 毫秒的样子。原点在画面正中，一格 = 稿子一像素 */
export const paintCorridor = (ctx: Ctx, ms: number, w: number, h: number) => {
  const a = (roll(ms) * Math.PI) / 180, p = (tip(ms) * Math.PI) / 180, cam: Cam = { z: dolly(ms), c: Math.cos(a), s: Math.sin(a), pc: Math.cos(p), ps: Math.sin(p) };
  ctx.fillStyle = TINT.night; ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.save(); ctx.translate(0, -34);
  // 尽头那面墙：越近越看得清，四周化进黑里
  const left = END - cam.z, k = FOCAL / Math.max(0.2, left), [wx, wy] = shot(cam, see(cam, [0, 0, END]));
  if (left > 0.25) {
    ctx.save(); ctx.translate(wx, wy); ctx.rotate(a);
    const glow = clamp((ms - 380) / 900);
    if (glow > 0) {
      const wide = 4.6 * k, high = 5.2 * k; iron ??= new Path2D(LATTICE);
      ctx.save(); ctx.beginPath(); ctx.rect(-wide, -high, wide * 2, high); ctx.clip();
      const unit = (1.5 * k) / 120; ctx.strokeStyle = TINT.iron; ctx.globalAlpha = 0.72 * glow; ctx.lineWidth = Math.max(1.5, 0.95 / unit);
      if (unit > 0.2) for (let i = -3; i < 3; i++) for (let j = 1; j <= 2; j++) { const cx = (i + 0.5) * 120 * unit, cy = -(j - 0.5) * 240 * unit, far = Math.hypot(120, 240) * unit * 0.6, d = Math.hypot(wx + cx * cam.c - cy * cam.s, wy + cx * cam.s + cy * cam.c - 34); if (d - far > Math.hypot(w, h) / 2) continue; ctx.save(); ctx.scale(unit, unit); ctx.translate(i * 120, -j * 240); ctx.stroke(iron); ctx.restore(); }
      ctx.globalAlpha = 1; const g = ctx.createRadialGradient(0, -1.9 * k, 0.4 * k, 0, -1.9 * k, 3.4 * k); g.addColorStop(0, 'rgba(11, 5, 41, 0)'); g.addColorStop(1, TINT.night); ctx.fillStyle = g; ctx.fillRect(-wide - 2, -high - 2, wide * 2 + 4, high + 2); ctx.restore();
      ctx.strokeStyle = TINT.line; ctx.globalAlpha = 0.75 * glow; ctx.lineWidth = Math.max(0.8, 0.018 * k); ctx.beginPath(); ctx.moveTo(-WALL * k, 0); ctx.lineTo(WALL * k, 0); ctx.stroke(); ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
  // 墙脚四道线
  ctx.fillStyle = TINT.line;
  for (const s of [-1, 1]) for (const [y0, y1] of [[0, 0.17], [0.3, 0.39], [0.5, 0.55], [0.66, 0.69]]) { ctx.beginPath(); trace(ctx, face(cam, [[s * WALL, y0, cam.z - 1], [s * WALL, y1, cam.z - 1], [s * WALL, y1, END], [s * WALL, y0, END]])); ctx.fill(); }
  // 地上的光：叠在一起的地方自己就变青
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  for (let i = PAIRS - 1; i >= 0; i--) {
    const z = FIRST + GAP * i; if (z + HALF < cam.z - 3.4) continue;
    const far = clamp(1.15 - (z - cam.z) / 15);
    for (const s of [-1, 1]) {
      const quad: V3[] = [[s * SIDE, 0, z + HALF], [s * SIDE, 0, z - HALF], [-s * (SIDE + 2.5), 0, z - HALF - 2.7], [-s * (SIDE + 2.5), 0, z + HALF - 1.1]], q = face(cam, quad); if (q.length < 3) continue;
      const from = see(cam, [s * SIDE, 0, z]), to = see(cam, [-s * (SIDE + 1.6), 0, z - 1.3]);
      if (from[2] > NEAR && to[2] > NEAR && z - cam.z < 8) { const [x0, y0] = shot(cam, from), [x1, y1] = shot(cam, to), g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, rgba(TINT.beam, 0.96 * far)); g.addColorStop(0.62, rgba(TINT.beam, 0.86 * far)); g.addColorStop(1, rgba(TINT.beam, 0.12 * far)); ctx.fillStyle = g; } else ctx.fillStyle = rgba(TINT.beam, 0.8 * far);
      ctx.beginPath(); trace(ctx, q); ctx.fill();
    }
  }
  ctx.restore();
  // 尽头那扇门和它铺到脚下的光
  if (left > 0.05) {
    const lit = clamp((ms - 60) / 500), near = clamp((ms - 1050) / 380);
    if (near > 0) { ctx.fillStyle = `rgba(20, 119, 249, ${near.toFixed(3)})`; ctx.beginPath(); trace(ctx, face(cam, [[-0.66, 0, END], [0.66, 0, END], [1.75, 0, cam.z - 1], [-0.95, 0, cam.z - 1]])); ctx.fill(); }
    ctx.globalAlpha = lit; ctx.fillStyle = '#dfe4ff'; ctx.beginPath(); trace(ctx, face(cam, [[-0.66, 0, END], [0.66, 0, END], [0.66, TALL, END], [-0.66, TALL, END]])); ctx.fill(); ctx.globalAlpha = 1;
  }
  const flap = () => 0.55 + 0.45 * Math.cos(ms / 46);
  const lead = clamp((ms - 1500) / 520), fly: V3 = [0.3 * Math.sin(ms / 260) * (1 - lead) - 0.92 * clamp((ms - 1000) / 380) * (1 - lead), 1.32 + 0.16 * Math.sin(ms / 170), Math.min(END - 0.25 + lead * 0.6, cam.z + 3.1 + 0.4 * Math.sin(ms / 330))];
  const drawFly = () => { const v = see(cam, fly); if (v[2] < 0.4 || lead >= 1) return; const [x, y] = shot(cam, v); ctx.globalAlpha = clamp(ms / 200) * clamp((1 - lead) / 0.35); paintFly(ctx, x, y, (FOCAL * 0.62 * (1 - lead * 0.5)) / v[2], flap(), a * 0.6 + 0.12 * Math.sin(ms / 210), TINT.fly); ctx.globalAlpha = 1; };
  let flown = false;
  // 两边的门，远的先画；蝴蝶按远近插在中间
  ctx.fillStyle = TINT.door;
  for (let i = PAIRS - 1; i >= 0; i--) {
    const z = FIRST + GAP * i; if (!flown && z < fly[2]) { flown = true; drawFly(); ctx.fillStyle = TINT.door; }
    if (z + HALF < cam.z + NEAR) continue;
    for (const s of [-1, 1]) { ctx.beginPath(); trace(ctx, face(cam, [[s * SIDE, 0, z - HALF], [s * SIDE, 0, z + HALF], [s * SIDE, TALL, z + HALF], [s * SIDE, TALL, z - HALF]])); ctx.fill(); }
  }
  if (!flown) drawFly();
  ctx.restore();
};
