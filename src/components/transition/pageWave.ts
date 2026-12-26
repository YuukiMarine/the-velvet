/**
 * 底栏切页的「浪」：从手指按下的地方炸开，浪的内边就是新页的边。这里只管形状，不管时间。
 *
 * 三个频道照的都是原作自己切画面的那几帧（官方预告片逐帧对的）：
 *   蓝 —— P3R 打开主菜单（39.95 秒）：一圈挤在一起的泡沫往外拱，后面跟着青、深蓝的水，四周甩出水珠和水圈；
 *   黄 —— P4R 换出场的人（91.70 秒）：整块黄圆先撑开，正中开洞，黄里夹一道带白边的红圈，洞里先蒙一层黄；
 *   红 —— P5R 的星（14.62 秒）：网点白星叠大红星，外面一颗细白线的星、几笔甩出去的白漆，星心翻开就是新画面。
 * 自定义皮没有原作，用主题色画一道干净的双环。
 *
 * 原作里这一下只有 0.2 秒上下；手机上人要跟得住手，放到 0.4～0.5 秒。
 */
import { seededRand } from './starPath';

export type WaveSkin = 'p3' | 'p4' | 'p5' | 'p0';
type Ctx = CanvasRenderingContext2D;
type Pt = readonly [number, number];

export const WAVE_MS: Record<WaveSkin, number> = { p3: 500, p4: 430, p5: 440, p0: 460 };

const TAU = Math.PI * 2;
const clamp = (x: number) => Math.min(1, Math.max(0, x));
const poly = (ctx: Ctx, pts: readonly Pt[]) => { pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };

/** 新页那个洞有多大（0 → 1）。蓝和自定义：先慢后快，像一滴水落下去才荡开；黄照原作冲得最快；红越冲越快 */
export const waveEase = (skin: WaveSkin, k: number): number => {
  const x = clamp(k);
  if (skin === 'p4') return 1 - (1 - x) ** 1.7;
  const a = x ** 1.7;
  return a / (a + (1 - x) ** 1.15);
};

// ── 蓝：泡沫的轮廓 ─────────────────────────────────────────────────────────

const RIM = 56;
const SWELL: readonly Pt[] = Array.from({ length: RIM }, (_, i) => { const q = (i / RIM) * TAU; return [Math.cos(q), Math.sin(q)] as const; });
/** 浪头不是正圆：几道慢慢转的起伏叠在一起 */
const swell = (i: number, k: number) => {
  const q = (i / RIM) * TAU;
  return 1 + 0.036 * Math.sin(q * 3 + 1.2 + k * 2) + 0.026 * Math.sin(q * 5 - 0.7 - k * 3) + 0.016 * Math.sin(q * 9 + 2.1 + k * 4);
};
const water = (k: number, r: number): Pt[] => SWELL.map(([c, s], i) => { const d = r * swell(i, k); return [c * d, s * d] as const; });

/** 拱在浪头上的泡沫团：角度、大小（以 u 计）、往外探多少 */
const PUFFS = Array.from({ length: 48 }, (_, i) => ({ q: ((i + (seededRand(i + 3) - 0.5) * 0.9) / 48) * TAU, r: 10 + seededRand(i + 41) ** 1.7 * 34, out: seededRand(i + 77) * 14 - 3 }));
const CURLS = Array.from({ length: 34 }, (_, i) => ({ q: ((i + (seededRand(i + 9) - 0.5) * 0.8) / 34) * TAU, r: 4 + seededRand(i + 53) ** 1.6 * 13 }));
const DROPS = Array.from({ length: 30 }, (_, i) => ({ q: seededRand(i + 211) * TAU, r: 2.4 + seededRand(i + 307) ** 2 * 9, go: 0.35 + seededRand(i + 401) * 0.9, ring: seededRand(i + 503) > 0.62 }));

// ── 红：照原作那颗星量的，以白星最浅的那个凹角为 1 ─────────────────────────

const unit = (pts: readonly Pt[]): Pt[] => pts.map(([x, y]) => [x / 65, y / 65] as const);
/** 白星，也就是新页的洞 */
const STAR = unit([[-30, -135], [17, -63], [130, -110], [83, -30], [163, 33], [57, 45], [53, 128], [-12, 68], [-158, 137], [-83, 40], [-158, -38], [-60, -53]]);
const RED = unit([[-42, -338], [58, -130], [392, -243], [88, -15], [490, 150], [85, 90], [132, 361], [-15, 117], [-369, 374], [-150, 20], [-430, -210], [-80, -90]]);
/** 甩出去的白漆：原作里描下来的四种笔触，都摆成朝右，用的时候再转过去。[笔触, 自己原来的朝向] */
const STROKE = ([
  [[[-160, -81], [-230, -106], [-280, -131], [-320, -143], [-365, -221], [-375, -201], [-400, -241], [-410, -211], [-455, -191], [-410, -176], [-400, -146], [-340, -126], [-270, -91]], -159.6],
  [[[45, -83], [110, -148], [305, -275], [324, -262], [230, -191], [170, -151], [110, -121]], -34.4],
  [[[195, -8], [230, -14], [433, -14], [452, 20], [433, 59], [360, 54], [270, 34], [220, 14]], 6.5],
  [[[-140, 27], [-230, 64], [-310, 79], [-390, 114], [-375, 139], [-450, 149], [-410, 164], [-450, 194], [-360, 184], [-380, 233], [-305, 189], [-290, 149], [-230, 99]], 156],
] as const).map(([pts, deg]) => turned(unit(pts), 1, -deg));
/** 每一笔：哪种笔触、甩向哪、多长、多胖。底栏在屏幕最底下，看得见的多是朝上的，所以上半边排得密 */
const PAINT = ([[0, -160, 1, 0.8], [3, 154, 1, 0.8], [1, -34, 1, 0.8], [2, 6, 1, 0.8], [1, 30, 0.9, 0.6], [3, 52, 0.7, 0.7], [0, -121, 0.92, 0.55], [1, -99, 1.12, 0.42], [3, -79, 0.86, 0.42], [2, -58, 1.05, 0.3]] as const)
  .map(([i, deg, long, fat]) => turned(STROKE[i].map(([x, y]) => [x * long, y * fat] as const), 1, deg));
const NEEDLES = unit([[-80, -131], [-130, -221], [36, -190], [52, -262], [260, -52], [410, -92], [-262, -52], [-420, -70], [20, 190], [34, 286], [96, 176], [150, 300]]);
function turned(pts: readonly Pt[], s: number, deg = 0): Pt[] { const c = Math.cos((deg * Math.PI) / 180) * s, n = Math.sin((deg * Math.PI) / 180) * s; return pts.map(([x, y]) => [x * c - y * n, x * n + y * c] as const); }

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
  return { a: main, b: v('--color-primary-light', '#a5b4fc'), c: main, d: main, e: '#ffffff' };
};

const band = (ctx: Ctx, inner: number, outer: number) => { if (outer <= inner) return; ctx.beginPath(); ctx.arc(0, 0, outer, 0, TAU); if (inner > 0) { ctx.moveTo(inner, 0); ctx.arc(0, 0, inner, 0, TAU, true); } ctx.fill(); };

const paintWater = (ctx: Ctx, ink: WaveInk, k: number, r: number, u: number) => {
  // 浪越走越厚：起头是手指底下一小圈，走到半路有大半个手掌高
  const grow = 0.42 + 0.58 * clamp(k * 1.9) ** 0.8, b = (20 + 84 * grow) * u * grow, few = clamp(r / (90 * u));
  const at = (q: number, d: number): Pt => { const e = d * swell(Math.round((q / TAU) * RIM) % RIM, k); return [Math.cos(q) * e, Math.sin(q) * e]; };
  const dot = (x: number, y: number, f: number) => { ctx.moveTo(x + f, y); ctx.arc(x, y, f, 0, TAU); };
  /** 轮廓 + 一圈泡沫团，合成一块。圈还小的时候只留一半，不然挤成一坨 */
  const crest = (d: number, fat: number) => {
    ctx.beginPath(); poly(ctx, water(k, r + d));
    PUFFS.forEach((p, i) => { const f = p.r * u * grow * (i % 2 ? 0.35 + 0.65 * few : 1) + fat; const [x, y] = at(p.q, r + b * 0.84 + p.out * u * grow); dot(x, y, f); });
    ctx.fill();
  };
  ctx.fillStyle = 'rgba(4, 30, 84, .3)'; ctx.save(); ctx.translate(2 * u, 6 * u); crest(b * 0.9 + 3 * u, 3 * u); ctx.restore();
  ctx.fillStyle = ink.c; crest(b * 0.9 + 2.6 * u, 2.6 * u);
  ctx.fillStyle = ink.a; crest(b * 0.9, 0);
  // 大团子左上角的一块全白
  ctx.fillStyle = ink.e; ctx.beginPath();
  PUFFS.forEach((p, i) => { if (p.r < 19 || (i % 2 && few < 1)) return; const f = p.r * u * grow * 0.52, [x, y] = at(p.q, r + b * 0.84 + p.out * u * grow); dot(x - f * 0.4, y - f * 0.55, f); });
  ctx.fill();
  // 泡沫后面的水：青 → 蓝 → 深蓝，越靠新页越深，三条边各起伏各的，看着才像在翻
  const wet = clamp(r / (16 * u));
  if (wet > 0) for (const [fill, lag, d] of [[ink.b, 0.4, 0.62], [ink.c, 0.9, 0.47], [ink.d, 0.2, 0.3]] as const) { ctx.fillStyle = fill; ctx.beginPath(); poly(ctx, water(k + lag, r + b * d * wet)); ctx.fill(); }
  // 掏洞，露出新页
  ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); poly(ctx, water(k, r)); ctx.fill(); ctx.restore();
  // 洞里靠边还蒙着一层没退干净的水
  if (wet > 0) for (const [d, a] of [[54, 0.2], [24, 0.24]] as const) { const to = r - d * u * grow; if (to <= 0) continue; ctx.globalAlpha = a; ctx.fillStyle = ink.d; ctx.beginPath(); poly(ctx, water(k, r)); poly(ctx, water(k + 0.5, to).reverse()); ctx.fill(); ctx.globalAlpha = 1; }
  // 洞边上挂着的小泡沫，压住新页那条硬边
  if (wet > 0) { ctx.fillStyle = ink.a; ctx.beginPath(); CURLS.forEach((p, i) => { const f = p.r * u * grow * wet * (i % 2 ? few : 1); if (f < 0.6) return; const [x, y] = at((p.q + k) % TAU, r + 1.5 * u); dot(x, y, f); }); ctx.fill(); }
  // 甩出去的水珠和水圈
  const fly = clamp(k * 1.5), left = 1 - clamp((k - 0.6) / 0.4);
  for (const d of DROPS) {
    const f = d.r * u * (0.5 + 0.5 * grow) * (0.4 + 0.6 * left); if (f < 0.6) continue;
    const go = r + b + (12 + 128 * d.go * fly) * u, x = Math.cos(d.q) * go, y = Math.sin(d.q) * go;
    ctx.beginPath(); ctx.ellipse(x, y, f * 1.25, f, d.q, 0, TAU);
    if (d.ring) { ctx.strokeStyle = ink.a; ctx.lineWidth = Math.max(1.4, f * 0.34); ctx.stroke(); } else { ctx.fillStyle = ink.c; ctx.fill(); ctx.beginPath(); ctx.ellipse(x - f * 0.12, y - f * 0.16, f * 0.94, f * 0.7, d.q, 0, TAU); ctx.fillStyle = ink.a; ctx.fill(); }
  }
};

const RAYS: ReadonlyArray<readonly [number, number]> = [[-1.92, 1], [-2.85, 0.86], [-0.62, 1.1], [-1.3, 0.72]];
const paintIris = (ctx: Ctx, ink: WaveInk, k: number, r: number, u: number, R: number) => {
  // 黄圆的外沿跑在前头：洞走到一半，整屏已经是黄的
  const out = Math.max(30 * u, R * 1.04 * (1 - (1 - clamp(k * 2.1 + 0.03)) ** 1.6)), grow = clamp(k * 3.4);
  ctx.fillStyle = ink.a; band(ctx, r, out);
  const red = r + (34 + 40 * grow) * u;
  if (red + 26 * u < out) { ctx.fillStyle = ink.e; band(ctx, red, red + 25 * u * grow); ctx.fillStyle = ink.c; band(ctx, red, red + 21 * u * grow); }
  ctx.fillStyle = ink.b; band(ctx, r, Math.min(out, r + 24 * u * (0.4 + 0.6 * grow)));
  // 洞里靠边那一道还蒙着黄
  ctx.fillStyle = ink.d; band(ctx, Math.max(0, r - 62 * u * grow), r);
  // 从落点射出去的几根细线：在洞里是亮黄，压在黄上是橙
  const far = clamp(1 - (k - 0.45) / 0.35);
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
  const s = r + (13 + 24 * Math.sin(Math.PI * clamp(k * 2.2))) * u * (1 - clamp((k - 0.3) / 0.3)), lean = [0, 4, -3, 2, -2][Math.floor(k * 7) % 5];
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
  const grow = 0.62 + 0.38 * clamp(k * 3);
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
    const blobs = Array.from({ length: 9 }, (_, i) => { const q = (i / 9) * TAU + seededRand(i + 5) * 0.5, d = (9 + seededRand(i + 15) * 13) * u; return [Math.cos(q) * d, Math.sin(q) * d, (7 + seededRand(i + 25) * 9) * u] as const; });
    for (const [fill, fat] of [[ink.c, 2.2 * u], [ink.a, 0]] as const) { ctx.fillStyle = fill; ctx.beginPath(); for (const [x, y, f] of blobs) { ctx.moveTo(x + f + fat, y); ctx.arc(x, y, f + fat, 0, TAU); } ctx.fill(); }
    ctx.fillStyle = ink.e; ctx.beginPath(); ctx.arc(-3 * u, -4 * u, 9 * u, 0, TAU); ctx.fill();
    for (let i = 0; i < 10; i++) { const q = (i / 10) * TAU + 0.3, d = (34 + seededRand(i + 61) * 18) * u, f = (1.6 + seededRand(i + 71) * 3.4) * u; ctx.fillStyle = i % 3 ? ink.a : ink.c; ctx.beginPath(); ctx.arc(Math.cos(q) * d, Math.sin(q) * d, f, 0, TAU); ctx.fill(); }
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
