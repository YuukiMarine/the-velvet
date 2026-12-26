/**
 * 蓝频道标题画面的教室：一间真的按尺寸（米）摆出来的房间，用原作那个机位投影成平面色块。
 * 机位是从 P3R 标题画面反推的——两组平行线的灭点在 (1784, 500) 和 (-515, 494)（1920×1080 的画面），
 * 算出来视野 82°、镜头朝窗户偏 36.8°、眼睛离地 1.2 米。手机上是同一个机位裁成竖的，宽屏就是原作的取景。
 * 窗是真的洞：天空和云是底下另一层，会慢慢走。地上、桌上的光斑也是照窗格投下来算的。
 */
type V3 = readonly [number, number, number];
type P2 = [number, number];
/** 画布多大、焦距、镜头轴落在哪、地平线在哪（像素） */
export interface Cam { w: number; h: number; f: number; ax: number; hy: number }
/** 一块色：tone 对应 title-p3.css 里的 .t3-<tone>；w 有值就是描线 */
export interface Face { tone: string; d: string; w?: number }

const EYE = 1.2, CX = 4.46, YAW = (36.8 * Math.PI) / 180, SIN = Math.sin(YAW), COS = Math.cos(YAW), NEAR = 0.3;

export const camOf = (w: number, h: number): Cam => {
  const wide = Math.min(1, Math.max(0, (w / h - 0.6) / 0.9));
  return { w, h, f: Math.min(1.413 * w, (0.653 + 0.367 * wide) * h), ax: (0.667 - 0.167 * wide) * w, hy: 0.462 * h };
};

/** 房间 → 镜头坐标：往右、往深、比眼睛高多少 */
const eye = ([x, y, z]: V3): V3 => [COS * (x - CX) + SIN * z, SIN * (CX - x) + COS * z, y - EYE];
const shoot = (c: Cam, [r, d, u]: V3): P2 => [c.ax + (c.f * r) / d, c.hy - (c.f * u) / d];
/** 伸到镜头背后的部分切掉 */
const near = (poly: V3[]): V3[] => poly.flatMap((a, i) => {
  const b = poly[(i + 1) % poly.length], out: V3[] = a[1] >= NEAR ? [a] : [];
  if ((a[1] >= NEAR) !== (b[1] >= NEAR)) { const t = (NEAR - a[1]) / (b[1] - a[1]); out.push([a[0] + (b[0] - a[0]) * t, NEAR, a[2] + (b[2] - a[2]) * t]); }
  return out;
});
const pts = (c: Cam, poly: V3[]): P2[] => near(poly.map(eye)).map((p) => shoot(c, p));
const n = (v: number) => String(Math.round(Math.max(-4000, Math.min(6000, v)) * 10) / 10);
const draw = (p: P2[], open = false) => (p.length < 2 ? '' : `M${p.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}${open ? '' : 'Z'}`);

/** 地上的平面图形（x, z）裁进一个凸多边形：光斑落在桌面上用 */
const cut = (subject: P2[], clip: P2[]): P2[] => {
  const turn = Math.sign(clip.reduce((s, [x, y], i) => { const [a, b] = clip[(i + 1) % clip.length]; return s + x * b - a * y; }, 0));
  return clip.reduce<P2[]>((poly, [ax, ay], i) => {
    const [bx, by] = clip[(i + 1) % clip.length], side = ([x, y]: P2) => turn * ((bx - ax) * (y - ay) - (by - ay) * (x - ax));
    return poly.flatMap((p, k) => {
      const q = poly[(k + 1) % poly.length], sp = side(p), sq = side(q), out: P2[] = sp >= 0 ? [p] : [];
      if (sp * sq < 0) out.push([p[0] + ((q[0] - p[0]) * sp) / (sp - sq), p[1] + ((q[1] - p[1]) * sp) / (sp - sq)]);
      return out;
    });
  }, subject);
};

// ── 尺寸（米）────────────────────────────────────────────
const TOP = 3.72, SILL = 0.82, BAR = 2.3, FRONT = 12.6, WIDE = 10;
/** 两排窗，每排几格（沿墙的起止） */
const BAYS: Array<Array<[number, number]>> = [
  [[-2.6, -1.2], [-1.1, 0.3], [0.4, 1.76], [1.86, 3.14], [3.24, 4.52], [4.62, 5.7]],
  [[8.5, 9.8], [9.9, 11.2], [11.3, 12.2]],
];
const HEADS: Array<[number, number]> = [[SILL, BAR - 0.06], [BAR + 0.08, 3.27]];
const PANES = BAYS.flat().flatMap(([a, b]) => HEADS.map(([lo, hi]) => ({ a, b, lo, hi })));
/** 太阳：往屋里走 1 米，落 .58 米、往前偏 .3 米 */
const FALL = 0.58, SLIP = 0.3;
const beam = ({ a, b, lo, hi }: (typeof PANES)[number], h: number): P2[] => { const x0 = (lo - h) / FALL, x1 = (hi - h) / FALL; return [[x0, a + x0 * SLIP], [x1, a + x1 * SLIP], [x1, b + x1 * SLIP], [x0, b + x0 * SLIP]]; };

const DESK = 0.72, HALF = 0.41;
/** 桌面缺一角（原作就是这种 L 形的桌子）；人坐在 z 小的那一边 */
const topOf = (x: number, z: number): P2[] => [[x - HALF, z - 0.26], [x - HALF, z + 0.32], [x + HALF, z + 0.32], [x + HALF, z - 0.4], [x + 0.06, z - 0.4], [x + 0.02, z - 0.28]];
const at = (h: number) => ([x, z]: P2): V3 => [x, h, z];

/** 最近那张桌子：玻璃蝶停在它上面 */
export const HERO: P2 = [2.95, 1.2];
const DESKS: P2[] = [];
for (const z of [9.6, 8.2, 6.8, 5.4, 4, 2.6, 1.2]) for (const x of [1.3, 2.95, 4.6, 6.25, 7.9]) DESKS.push([x, z]);

const desk = (c: Cam, [x, z]: P2): Face[] => {
  const top = topOf(x, z), out: Face[] = [], [r, d] = eye([x, DESK, z]);
  if (d < 0.75 || Math.abs(c.ax + (c.f * r) / d - c.w / 2) > c.w / 2 + (c.f * 0.9) / d) return out;
  const leg = Math.max(1, (c.f * 0.024) / d), push = (tone: string, path: string, w?: number) => { if (path) out.push({ tone, d: path, w }); };
  // 桌子
  push('leg', top.filter((_, i) => i !== 4 && i !== 5).map(([px, pz]) => draw(pts(c, [[px * 0.96 + x * 0.04, DESK - 0.03, pz], [px * 0.96 + x * 0.04, 0, pz]]), true)).join(''), leg);
  push('under', draw(pts(c, [[x - 0.26, DESK - 0.03, z - 0.18], [x + 0.28, DESK - 0.03, z - 0.18], [x + 0.28, DESK - 0.13, z - 0.18], [x - 0.26, DESK - 0.13, z - 0.18]])) + draw(pts(c, [[x + 0.28, DESK - 0.03, z - 0.18], [x + 0.28, DESK - 0.03, z + 0.24], [x + 0.28, DESK - 0.13, z + 0.24], [x + 0.28, DESK - 0.13, z - 0.18]])));
  push('edge', draw(pts(c, top.map(at(DESK - 0.03)))) + top.map((p, i) => { const q = top[(i + 1) % top.length]; return draw(pts(c, [at(DESK)(p), at(DESK)(q), at(DESK - 0.03)(q), at(DESK - 0.03)(p)])); }).join(''));
  push('top', draw(pts(c, top.map(at(DESK)))));
  push('sun', PANES.map((p) => { const lit = cut(top, beam(p, DESK)); return lit.length > 2 ? draw(pts(c, lit.map(at(DESK)))) : ''; }).join(''));
  // 椅子：退在后面一点，靠背对着镜头
  const s = z - 0.62, back: V3[] = [[x - 0.19, 0.8, s - 0.2], [x - 0.17, 0.85, s - 0.2], [x - 0.11, 0.87, s - 0.2], [x + 0.11, 0.87, s - 0.2], [x + 0.17, 0.85, s - 0.2], [x + 0.19, 0.8, s - 0.2], [x + 0.17, 0.68, s - 0.18], [x - 0.17, 0.68, s - 0.18]];
  if (eye([x, 0, s - 0.2])[1] < 0.7) return out;
  push('chair', [[-0.17, -0.17], [0.17, -0.17], [0.19, 0.17], [-0.19, 0.17]].map(([a, b]) => draw(pts(c, [[x + a, 0.42, s + b], [x + a * 1.12, 0, s + b * 1.12]]), true)).join('') + [-0.17, 0.17].map((a) => draw(pts(c, [[x + a, 0.42, s - 0.17], [x + a, 0.84, s - 0.2]]), true)).join(''), leg);
  push('seat', draw(pts(c, [[x - 0.19, 0.44, s - 0.17], [x - 0.2, 0.44, s + 0.2], [x + 0.2, 0.44, s + 0.2], [x + 0.19, 0.44, s - 0.17]])));
  push('back', draw(pts(c, back)));
  return out;
};

export interface Room { shell: Face[]; floor: Face[]; desks: Face[]; hero: Face[] }

export const roomOf = (c: Cam): Room => {
  const wall = (x: number, y0: number, y1: number, a: number, b: number) => draw(pts(c, [[x, y0, a], [x, y1, a], [x, y1, b], [x, y0, b]]));
  const holes = PANES.map((p) => wall(0, p.lo, p.hi, p.a, p.b)).join('');
  // 窗洞有厚度：看得见的是远的那一侧、窗台、上沿
  const reveal = (tone: string, f: (p: (typeof PANES)[number]) => V3[]): Face => ({ tone, d: PANES.map((p) => draw(pts(c, f(p)))).join('') });
  const T = 0.13;
  const folds = (a: number, b: number, k: number, x: number) => Array.from({ length: k }, (_, i) => { const w = (b - a) / k; return wall(x, 0.62, 3.6, a + i * w, a + i * w + w * 0.46); }).join('');
  const lamps = [1.5, 5, 8.5].flatMap((z) => [2.2, 5.6].map((x) => draw(pts(c, [[x, TOP - 0.02, z], [x + 0.34, TOP - 0.02, z], [x + 0.34, TOP - 0.02, z + 1.5], [x, TOP - 0.02, z + 1.5]])))).join('');
  const shell: Face[] = [
    { tone: 'ceil', d: draw(pts(c, [[0, TOP, -4], [WIDE, TOP, -4], [WIDE, TOP, FRONT], [0, TOP, FRONT]])) },
    { tone: 'seam', d: Array.from({ length: 9 }, (_, i) => draw(pts(c, [[0, TOP, 1.4 * i + 0.4], [WIDE, TOP, 1.4 * i + 0.4]]), true)).join('') + [1.6, 3.2, 4.8, 6.4].map((x) => draw(pts(c, [[x, TOP, 0.2], [x, TOP, FRONT]]), true)).join(''), w: 1 },
    { tone: 'lamp', d: lamps },
    { tone: 'front', d: draw(pts(c, [[0, 0, FRONT], [0, TOP, FRONT], [WIDE, TOP, FRONT], [WIDE, 0, FRONT]])) },
    { tone: 'board', d: draw(pts(c, [[1.9, 0.95, FRONT], [1.9, 2.5, FRONT], [8.6, 2.5, FRONT], [8.6, 0.95, FRONT]])) },
    { tone: 'rail', d: draw(pts(c, [[1.8, 2.5, FRONT], [1.8, 2.66, FRONT], [8.7, 2.66, FRONT], [8.7, 2.5, FRONT]])) + draw(pts(c, [[1.8, 0.86, FRONT], [1.8, 0.95, FRONT], [8.7, 0.95, FRONT], [8.7, 0.86, FRONT]])) },
    { tone: 'wall', d: wall(0, 0, TOP, -4, FRONT) + holes },
    reveal('far', (p) => [[0, p.lo, p.b], [0, p.hi, p.b], [-T, p.hi, p.b], [-T, p.lo, p.b]]),
    reveal('sill', (p) => [[0, p.lo, p.a], [0, p.lo, p.b], [-T, p.lo, p.b], [-T, p.lo, p.a]]),
    reveal('lintel', (p) => [[0, p.hi, p.a], [0, p.hi, p.b], [-T, p.hi, p.b], [-T, p.hi, p.a]]),
    // 推拉窗：下面那排每格中间还有一道
    { tone: 'sash', d: BAYS.flat().map(([a, b]) => { const m = a + (b - a) * 0.68; return wall(-T, SILL, BAR - 0.06, m, m + 0.05) + wall(-T, SILL, SILL + 0.05, a, b); }).join('') },
    { tone: 'ledge', d: BAYS.map((bay) => { const a = bay[0][0], b = bay[bay.length - 1][1]; return draw(pts(c, [[0, SILL, a], [0.1, SILL, a], [0.1, SILL, b], [0, SILL, b]])) + draw(pts(c, [[0.1, SILL, a], [0.1, SILL, b], [0.1, SILL - 0.05, b], [0.1, SILL - 0.05, a]])); }).join('') },
    { tone: 'base', d: wall(0, 0, 0.12, -4, FRONT) },
    // 两排窗之间的柱子，比墙突出一截；两边各挂一道窗帘
    { tone: 'pier', d: wall(0.32, 0, TOP, 6.7, 7.9) }, { tone: 'pier2', d: draw(pts(c, [[0, 0, 6.7], [0, TOP, 6.7], [0.32, TOP, 6.7], [0.32, 0, 6.7]])) },
  ];
  const cloth: Face[] = [{ tone: 'cloth', d: wall(0.14, 0.62, 3.6, 5.52, 6.62) }, { tone: 'fold', d: folds(5.52, 6.62, 6, 0.15) }, { tone: 'cloth', d: wall(0.14, 0.62, 3.6, 7.95, 8.6) }, { tone: 'fold', d: folds(7.95, 8.6, 4, 0.15) }];
  // 地：九十公分一格，两色相间
  const T9 = 0.92, dark: string[] = [], grout: string[] = [];
  for (let i = -1; i < 12; i++) for (let k = -2; k < 14; k++) if ((i + k) % 2 === 0) dark.push(draw(pts(c, [[i * T9, 0, k * T9], [(i + 1) * T9, 0, k * T9], [(i + 1) * T9, 0, (k + 1) * T9], [i * T9, 0, (k + 1) * T9]])));
  for (let i = 0; i < 12; i++) grout.push(draw(pts(c, [[i * T9, 0, -2], [i * T9, 0, FRONT]]), true));
  for (let k = -1; k < 14; k++) grout.push(draw(pts(c, [[0, 0, k * T9], [WIDE, 0, k * T9]]), true));
  const floor: Face[] = [
    { tone: 'tile', d: draw(pts(c, [[0, 0, -4], [WIDE, 0, -4], [WIDE, 0, FRONT], [0, 0, FRONT]])) },
    { tone: 'tile2', d: dark.join('') },
    { tone: 'beam', d: PANES.map((p) => draw(pts(c, cut([[0, -4], [WIDE, -4], [WIDE, FRONT], [0, FRONT]], beam(p, 0)).map(at(0))))).join('') },
    // 桌子挡住的光：桌面沿着光的方向落到地上
    { tone: 'shade', d: DESKS.map(([x, z]) => draw(pts(c, topOf(x + DESK / FALL, z + (DESK / FALL) * SLIP).map(at(0))))).join('') },
    { tone: 'grout', d: grout.join(''), w: Math.max(1, c.f / 640) },
  ];
  return { shell: [...shell, ...cloth], floor, desks: DESKS.filter((p) => p[0] !== HERO[0] || p[1] !== HERO[1]).flatMap((p) => desk(c, p)), hero: desk(c, HERO) };
};

/** 桌面上的一点落在屏幕哪里、那儿的一米有多少像素：摆契约书和蝴蝶用 */
export const spot = (c: Cam, x: number, z: number, y = DESK): { x: number; y: number; m: number } => { const e = eye([x, y, z]), [px, py] = shoot(c, e); return { x: px, y: py, m: c.f / e[1] }; };
/** 桌面上的一块东西（x, z 平面上的多边形，抬高 y 米） */
export const flat = (c: Cam, poly: P2[], y = DESK): string => draw(pts(c, poly.map(at(y))));
export const solid = (c: Cam, poly: V3[]): string => draw(pts(c, poly));
