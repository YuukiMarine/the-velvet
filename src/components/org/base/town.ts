/**
 * 蓝频道据点那张俯瞰图里的楼（P3R 的 TOWNMAP）：一格一格按固定的种子排出来，每次打开都一样。
 * 镜头是真透视：地上一点 (X, Z) 投到 390 宽的稿子上，越远越小；楼转了个角度，看得见两面墙。
 */
export type P = readonly [number, number];
/** 地平线、镜头远近：y = HZ + K / Z */
const HZ = 34, K = 286, F = 390, YAW = (27 * Math.PI) / 180, C = Math.cos(YAW), S = Math.sin(YAW);
export const rng = (seed: number) => { let s = seed; return () => (s = (s * 48271) % 2147483647) / 2147483647; };
const n = (v: number) => String(Math.round(v * 10) / 10);
export const shape = (pts: readonly P[]) => `M${pts.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z`;
const zOf = (y: number) => K / (y - HZ);
const put = (X: number, Z: number, h = 0): P => [195 + (X * F) / Z, HZ + (K - h * F) / Z];

/** 一栋楼：脚下中点在稿子上的 (x, y)，a / b 是两边的一半、h 是高，都按稿子上的像素给 */
export const box = (x: number, y: number, a: number, b: number, h: number) => {
  const Z = zOf(y), k = Z / F, X = (x - 195) * k, A = a * k, B = b * k, H = h * k;
  const c = ([u, v]: P, up = 0) => put(X + u * C - v * S, Z + u * S + v * C, up);
  const near: P = [-A, -B], right: P = [A, -B], far: P = [A, B], left: P = [-A, B];
  return { top: [c(near, H), c(right, H), c(far, H), c(left, H)], left: [c(left, H), c(near, H), c(near), c(left)], right: [c(near, H), c(right, H), c(right), c(near)] } as Record<'top' | 'left' | 'right', P[]>;
};
const mix = (a: P, b: P, t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** 一面墙上的窗：cols × rows 个小格 */
export const panes = ([a, b, c, d]: readonly P[], cols: number, rows: number, pad = 0.12, gap = 0.3) => {
  let out = '';
  for (let r = 0; r < rows; r++) for (let i = 0; i < cols; i++) {
    const at = (u: number, v: number) => mix(mix(a, b, u), mix(d, c, u), v), u0 = pad + ((1 - pad * 2) * (i + gap / 2)) / cols, u1 = pad + ((1 - pad * 2) * (i + 1 - gap / 2)) / cols, v0 = pad + ((1 - pad * 2) * (r + gap / 2)) / rows, v1 = pad + ((1 - pad * 2) * (r + 1 - gap / 2)) / rows;
    out += shape([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)]);
  }
  return out;
};

export interface Row { t: [string, string]; l: [string, string]; r: [string, string]; w: string }
/** 一排楼：同一排的互相不挡，合成几条路径画，前后两排按远近叠 */
const row = (y: number, from: number, to: number, w: number, tall: [number, number], rnd: () => number, ok: (x: number, y: number, w: number) => boolean): Row => {
  const out: Row = { t: ['', ''], l: ['', ''], r: ['', ''], w: '' };
  for (let x = from + rnd() * w; x < to;) {
    const a = w * (0.32 + rnd() * 0.24), b = w * (0.3 + rnd() * 0.24), dy = (rnd() - 0.5) * w * 0.4, k = rnd(), h = w * (tall[0] + (tall[1] - tall[0]) * k * k), tint = rnd() < 0.6 ? 0 : 1;
    if (ok(x, y + dy, w) && rnd() > 0.06) {
      const f = box(x, y + dy, a, b, h);
      out.t[tint] += shape(f.top); out.l[tint] += shape(f.left); out.r[tint] += shape(f.right);
      if (w > 10 && rnd() < 0.62) out.w += panes(rnd() < 0.5 ? f.left : f.right, 3, Math.max(2, Math.round(h / 3.4)));
    }
    x += w * (0.98 + rnd() * 0.5);
  }
  return out;
};

const inside = (poly: readonly P[], x: number, y: number) => {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [x1, y1] = poly[i], [x2, y2] = poly[j];
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) hit = !hit;
  }
  return hit;
};
const away = (line: readonly P[], x: number, y: number) => Math.min(...line.slice(1).map(([x2, y2], i) => {
  const [x1, y1] = line[i], dx = x2 - x1, dy = y2 - y1, t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - x1 - t * dx, (y - y1 - t * dy) * 1.6);
}));

/** 人工岛的岸线 */
export const ISLE: readonly P[] = [[86, 182], [104, 160], [148, 150], [196, 143], [240, 147], [288, 139], [334, 143], [380, 152], [414, 170], [428, 196], [462, 206], [470, 230], [438, 238], [446, 258], [404, 270], [384, 292], [342, 302], [318, 320], [250, 326], [188, 320], [150, 302], [118, 292], [102, 268], [78, 256], [86, 228], [70, 208]];
/** 对岸：从左下的港口一直连到右边天边 */
export const SHORE: readonly P[] = [[-340, 330], [-150, 306], [-92, 262], [-44, 244], [-24, 206], [4, 190], [18, 160], [46, 146], [66, 126], [96, 121], [120, 108], [150, 113], [176, 104], [214, 95], [262, 99], [300, 113], [345, 119], [372, 105], [420, 101], [470, 113], [560, 105], [640, 119], [760, 108]];
/** 高架：从对岸拐过来，横穿整座岛 */
export const RAIL: readonly P[] = [[-60, 116], [30, 122], [56, 134], [66, 150], [88, 164], [128, 180], [152, 214], [196, 240], [262, 258], [330, 284], [372, 318]];

/** 远处那一大片：一条 240 宽的带子，横着接几遍 */
export const FAR: Row[] = (() => {
  const r = rng(4107), out: Row[] = [];
  for (let y = 47; y < 118; y += 2.6 + (y - 44) * 0.055) out.push(row(y, 0, 236, 3.4 + (y - 44) * 0.1, [0.35, y < 62 ? 1.1 : 1.9], r, () => true));
  return out;
})();
/** 左手边那片岸上的楼（宽屏才看得全） */
export const SIDE: Row[] = (() => {
  const r = rng(733), out: Row[] = [], land = [...SHORE.slice(1, 11), [120, 60], [-400, 60], [-400, 330]] as P[];
  for (let y = 122; y < 248; y += 8 + (y - 120) * 0.05) out.push(row(y, -340, 96, 11 + (y - 120) * 0.07, [0.45, 1.8], r, (x, v, w) => inside(land, x + w, v) && inside(land, x + w, v - w * 0.4) && away(RAIL, x, v) > w * 0.6));
  return out;
})();
/** 岛上的楼。让开据点门口、高架和几处地标 */
export const NEAR: Row[] = (() => {
  const r = rng(20090420), out: Row[] = [];
  const free = (x: number, y: number, w: number) => inside(ISLE, x, y - w * 0.3) && inside(ISLE, x - w * 0.7, y) && inside(ISLE, x + w * 0.7, y + w * 0.3)
    && away(RAIL, x, y) > w * 0.62 && Math.hypot((x - 196) / 40, (y - 208) / 20) > 1 && Math.hypot((x - 356) / 50, (y - 194) / 24) > 1 && Math.hypot((x - 252) / 26, (y - 170) / 13) > 1 && Math.hypot((x - 304) / 26, (y - 163) / 11) > 1 && Math.hypot((x - 276) / 34, (y - 276) / 22) > 1 && Math.hypot((x - 226) / 26, (y - 258) / 12) > 1;
  for (let y = 152; y < 316; y += 7 + (y - 150) * 0.055) out.push(row(y, 72, 470, 11.5 + (y - 150) * 0.07, [0.45, 1.7], r, free));
  return out;
})();
