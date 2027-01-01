/**
 * 「黄色警戒线」的前半段（0 → 1770 毫秒），全画在一张画布上：关了灯的屋子、亮起来的老电视、两道警戒带、
 * 四角星一圈黑一圈天空一圈黄地撑开、黄色的走廊和彩虹带、尽头扑过来的白光。只管画，不管时间从哪来（SplashP4 里跟着 Ink 的钟走）。
 *
 * 以前这一段是一层层会放大的 DOM。镜头要冲到 7 倍、四角星要撑到 22 倍，浏览器就按最大那一刻给每层备料，
 * 光四角星的窗口一张遮罩就有 64 屏大；手机给网页画面留的显存只有 20 屏左右，装不下的地方空着，走廊就会整条消失再回来。
 * 画在画布上，冲得再近也只占一屏。
 *
 * 坐标：原点在屏幕正中，一格 = 稿子一像素（390×844）；w、h 是这块屏幕有多少格。
 */
import { TV_CASE, TV_GLASS } from '@/components/hero/Telly';

type Ctx = CanvasRenderingContext2D;
type V = [number, number];
export const NIGHT_END = 1770;
/** 四条边往里凹的四角星，半径 100 */
export const STAR4 = 'M0-100Q13-13 100 0 13 13 0 100-13 13-100 0-13-13 0-100Z';

// ── 时间 ──────────────────────────────────────────────────────────────────

/** CSS 的 cubic-bezier。二分法解 x，画一帧用不了几次 */
export const bezier = (x1: number, y1: number, x2: number, y2: number) => (x: number): number => {
  if (x <= 0) return 0; if (x >= 1) return 1;
  const f = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  let lo = 0, hi = 1;
  for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (f(x1, x2, m) < x) lo = m; else hi = m; }
  return f(y1, y2, (lo + hi) / 2);
};
const SOFT = bezier(0.2, 0.8, 0.3, 1), LID = bezier(0.2, 0.8, 0.2, 1), DIVE = bezier(0.7, 0, 0.9, 0.5), SNAP = bezier(0.6, 0, 0.9, 0.5), IRIS = bezier(0.6, 0, 0.9, 0.6), RUN = bezier(0.3, 0, 0.9, 0.8), FLING = bezier(0.3, 0, 0.8, 0.7), EXIT = bezier(0.7, 0, 0.9, 0.4);
/** 从第 at 毫秒起走 dur 毫秒，走到几成 */
export const part = (ms: number, at: number, dur: number) => Math.min(1, Math.max(0, (ms - at) / dur));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** 一串 [几成, 值]，每两个之间各按 by 走一遍（CSS 关键帧就是这么算的） */
const keys = (k: ReadonlyArray<readonly [number, number]>, t: number, by: (x: number) => number) => { for (let i = 1; i < k.length; i++) if (t <= k[i][0]) return mix(k[i - 1][1], k[i][1], by((t - k[i - 1][0]) / (k[i][0] - k[i - 1][0]))); return k[k.length - 1][1]; };
const steps = (n: number) => (x: number) => Math.min(1, Math.floor(x * n + 1e-6) / n), FIVE = steps(5);
const RAD = Math.PI / 180;

// ── 走廊 ──────────────────────────────────────────────────────────────────
// 一格一格相似的「门框」，每格比前一格大同样的倍数，所以整张图从灭点往外放大就是一直往前跑，不用三维。

/** 每往里一格缩到几分之几；灭点在原点。离镜头最近那一格半宽 620、顶 -560、地 520 */
const STEP = 0.62, BAYS = 9, W = 620, UP = -560, LOW = 520;
const at = (d: number, x: number, y: number): V => { const k = STEP ** d; return [x * k, y * k]; };
const quad = (...p: V[]) => `M${p.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;
/** 墙上的一块：side -1 左 1 右；d0–d1 从第几格到第几格；y0–y1 墙的高度里从哪到哪（0 顶 1 地） */
const wall = (side: number, d0: number, d1: number, y0: number, y1: number) => { const y = (v: number) => UP + (LOW - UP) * v; return quad(at(d0, side * W, y(y0)), at(d1, side * W, y(y0)), at(d1, side * W, y(y1)), at(d0, side * W, y(y1))); };
const flat = (y: number, d0: number, d1: number, x0: number, x1: number) => quad(at(d0, x0 * W, y), at(d0, x1 * W, y), at(d1, x1 * W, y), at(d1, x0 * W, y));
const PAINT = { wl: '#ffd21f', wr: '#ffdc3c', top: '#f7bd10', low: '#ffcf1a', sky2: '#a6e2f2', door: '#ffe06a', sky: '#2fb4f2', cloud: '#f2fbff', bar: '#ffe05a', post: '#ffe25a', beam: '#e9ab06', lamp: '#fff9c9', sun: '#fff6b8' };
const bay = (d: number): Array<[keyof typeof PAINT, string]> => [
  ['wl', wall(-1, d, d + 1.02, 0, 1)], ['wr', wall(1, d, d + 1.02, 0, 1)], ['top', flat(UP, d, d + 1.02, -1, 1)], ['low', flat(LOW, d, d + 1.02, -1, 1)],
  // 左边是教室：上面一排小窗，下面拉门
  ['sky2', wall(-1, d + 0.1, d + 0.46, 0.13, 0.22) + wall(-1, d + 0.52, d + 0.86, 0.13, 0.22) + wall(-1, d + 0.1, d + 0.46, 0.28, 0.6)], ['door', wall(-1, d + 0.52, d + 0.86, 0.28, 1)], ['sky2', wall(-1, d + 0.58, d + 0.8, 0.33, 0.56)],
  // 右边对着外面：一整排大窗
  ['sky', wall(1, d + 0.08, d + 0.46, 0.14, 0.62) + wall(1, d + 0.52, d + 0.88, 0.14, 0.62)], ['cloud', wall(1, d + 0.08, d + 0.46, 0.4, 0.5) + wall(1, d + 0.52, d + 0.88, 0.34, 0.46)], ['bar', wall(1, d + 0.26, d + 0.275, 0.14, 0.62) + wall(1, d + 0.7, d + 0.715, 0.14, 0.62) + wall(1, d + 0.08, d + 0.88, 0.3, 0.312)],
  // 柱子、梁、灯、窗子投在地上的光
  ['post', wall(-1, d + 0.92, d + 1.02, 0, 1) + wall(1, d + 0.92, d + 1.02, 0, 1)], ['beam', flat(UP, d + 0.92, d + 1.02, -1, 1)], ['lamp', flat(UP, d + 0.36, d + 0.5, -0.2, 0.2)],
  ['sun', flat(LOW, d + 0.12, d + 0.44, -0.5, 0.02) + flat(LOW, d + 0.12, d + 0.44, 0.08, 0.6) + flat(LOW, d + 0.52, d + 0.84, -0.5, 0.02) + flat(LOW, d + 0.52, d + 0.84, 0.08, 0.6)],
];
/** 彩虹带：六道颜色挨着，越靠近镜头越宽。两条边各是一根曲线，正着走一遍、倒着走回来就是一道 */
const RAIN = ['#ff5470', '#ff9f2e', '#fff27a', '#8df26a', '#7fe0ff', '#cba4ff'];
const RIBS: Array<(i: number) => V[]> = [
  (i) => [[0, 1 + i * 0.4], [-50, -8 + i * 3], [-84, -52 + i * 8], [-170, -66 + i * 17], [-270, -84 + i * 27], [-390, -46 + i * 40], [-560, -96 + i * 58]],
  (i) => [[0, -2 + i * 0.4], [44, 4 + i * 3], [92, 34 + i * 10], [170, 46 + i * 20], [262, 58 + i * 30], [384, 44 + i * 42], [560, 74 + i * 60]],
];
const xy = ([x, y]: V) => `${x} ${y.toFixed(1)}`;
const stripe = (rib: (i: number) => V[], i: number) => { const a = rib(i), b = rib(i + 1.04); const out = ([x, y]: V) => `${x * 3} ${(y * 3).toFixed(1)}`; return `M${xy(a[0])}C${a.slice(1, 4).map(xy).join(' ')}C${a.slice(4).map(xy).join(' ')}L${out(a[6])}L${out(b[6])}L${xy(b[6])}C${xy(b[5])} ${xy(b[4])} ${xy(b[3])}C${xy(b[2])} ${xy(b[1])} ${xy(b[0])}Z`; };
/** 每条带子怎么甩：转多少度、多大 */
const SPIN: Array<{ turn: ReadonlyArray<readonly [number, number]>; size: ReadonlyArray<readonly [number, number]> }> = [
  { turn: [[0, 52], [0.45, -8], [1, -52]], size: [[0, 0.2], [0.45, 0.95], [1, 2.3]] }, { turn: [[0, -64], [0.5, 6], [1, 58]], size: [[0, 0.2], [0.5, 1.05], [1, 2.4]] },
];

/** 屏幕那块玻璃：左上角、宽高 */
const TX = -89 + 216 * 0.099, TY = -154 + 241.7 * 0.389, TW = 216 * 0.627, TH = 241.7 * 0.5;

// ── 一次备好的料 ──────────────────────────────────────────────────────────

/**
 * 不动的整屏底先画好一张，往后每帧整张搬过来：没有显卡帮忙的时候，铺一遍渐变要四五毫秒，搬一张不到一毫秒。
 * 在没有别的变形的时候叫它；画布换了大小会重画一张。used 给了就把别的都扔掉。
 */
export type Sheets = Map<string, HTMLCanvasElement>;
export const lay = (g: Ctx, sheets: Sheets, name: string, draw: (o: Ctx) => void, keep?: string[]) => {
  const key = `${name}@${g.canvas.width}`; let c = sheets.get(key);
  if (!c) { c = document.createElement('canvas'); c.width = g.canvas.width; c.height = g.canvas.height; const o = c.getContext('2d'); if (o) { o.setTransform(g.getTransform()); draw(o); } sheets.set(key, c); }
  if (keep) for (const k of sheets.keys()) if (k !== key && !keep.some((n) => k.startsWith(n + '@'))) sheets.delete(k);
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(c, 0, 0); g.restore();
};

/** 显像管的雪花：随机噪点，铺开了抖 */
export const noise = (w: number, h: number): HTMLCanvasElement | null => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); if (!g) return null;
  const d = g.createImageData(w, h); for (let i = 0; i < d.data.length; i += 4) { const v = Math.random(), k = v < 0.5 ? 0.16 + v * 0.7 : 0.5 + v * 0.5; d.data[i] = 226 * k; d.data[i + 1] = 232 * k; d.data[i + 2] = 58 * k; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0); return c;
};
/** 日期动画里那台小电视用的：一小张，当背景铺开 */
export const snow = () => { try { const c = noise(72, 72); return c ? `url(${c.toDataURL()})` : undefined; } catch { return undefined; } };
/** ⚠ 自己画：各家手机拿来顶这个字的字库不一样，有的是实心的、有的是彩色的 */
const sign = (g: CanvasRenderingContext2D, x: number, k: number) => {
  g.save(); g.translate(x, 4.2 * k); g.scale(k, k); g.lineJoin = g.lineCap = 'round'; g.lineWidth = 1.35;
  g.beginPath(); g.moveTo(6.7, 5.9); g.lineTo(12.5, 16.5); g.lineTo(0.9, 16.5); g.closePath(); g.moveTo(6.7, 9.6); g.lineTo(6.7, 12.6); g.stroke(); g.beginPath(); g.arc(6.7, 14.6, 0.85, 0, 7); g.fill(); g.restore();
  return 13.4 * k;
};
/**
 * 一条带字的底板先画好（画布上一个字一个字排太慢；要淡进来的时候，底和字也得一起淡）。
 * k = 一格几个像素；字距和 CSS 一样加在每个字后面；mid = 字居中，不给就从左边起头，铺到 w 为止
 */
const strip = (text: string, px: number, gap: number, k: number, w: number, h: number, ink: string, base: (g: CanvasRenderingContext2D) => void, mid = false) => {
  const c = document.createElement('canvas'), g = c.getContext('2d'); if (!g) return null;
  c.width = Math.ceil(w * k); c.height = Math.ceil(h * k); g.save(); g.scale(c.width / w, c.height / h); base(g); g.restore();
  g.font = `700 ${px * k}px "Velvet Yellow Number", "Velvet Sans SC", sans-serif`; g.fillStyle = g.strokeStyle = ink;
  const chars = Array.from(text.replace(/\ufe0e/g, '')), m = g.measureText('M'), up = m.fontBoundingBoxAscent ?? px * k * 0.9, down = m.fontBoundingBoxDescent ?? px * k * 0.25, y = (h * k - up - down) / 2 + up, wide = (ch: string) => (ch === '⚠' ? 13.4 * k : g.measureText(ch).width) + gap * px * k;
  let x = mid ? (c.width - chars.reduce((n, ch) => n + wide(ch), 0)) / 2 : 0;
  for (const ch of chars) { if (x >= c.width) break; if (ch === '⚠') sign(g, x, k); else g.fillText(ch, x, y); x += wide(ch); }
  return { c, w, h };
};
type Strip = NonNullable<ReturnType<typeof strip>>;
/** 走廊尽头那团光：70×78 的白块往外散开 14 格、再糊 30 格 */
const glow = () => {
  const c = document.createElement('canvas'); c.width = 190; c.height = 198; const g = c.getContext('2d'); if (!g) return null;
  g.shadowColor = '#fffbe0'; g.shadowBlur = 30; g.shadowOffsetX = 400; g.fillRect(46 - 400, 46, 98, 106); return c;
};

export interface Stuff { sheets: Sheets; veil: HTMLCanvasElement | null; bays: Array<Array<[string, Path2D]>>; ribs: Path2D[][]; star: Path2D; tv: Record<'hump' | 'feet' | 'body' | 'panel' | 'glass' | 'scan' | 'shine' | 'vents', Path2D>; snow: HTMLCanvasElement | null; glow: HTMLCanvasElement | null; word: Strip | null; tape: Strip | null }
/** 罩在屏幕玻璃上的：扫描线（按屏幕像素，一道压一道空两道）和四角压暗。先画好一张，跟着电视一起放大 */
const veil = (px: number, k: number) => {
  const c = document.createElement('canvas'), g = c.getContext('2d'); if (!g) return null;
  c.width = Math.ceil(TW * k); c.height = Math.ceil(TH * k); g.scale(c.width / TW, c.height / TH);
  g.fillStyle = 'rgba(20,24,0,.22)'; for (let y = TH - px; y > -px; y -= px * 3) g.fillRect(0, y, TW, px);
  pool(g, TW / 2, TH / 2, TW * 0.9, TH * 0.9, [[0.52, 'rgba(20,24,0,0)'], [1, 'rgba(20,24,0,.6)']], TW, TH); return c;
};
/** 字库还没到的时候先用后备的字，到了叫 letter 再画一遍。scale = 一格几个像素，px = 屏幕上一像素合几格 */
export const makeStuff = (tape: string, scale: number, px: number): { stuff: Stuff; letter: () => void } => {
  const P = (d: string) => new Path2D(d);
  const stuff: Stuff = {
    sheets: new Map(), veil: veil(px, scale * 2), bays: Array.from({ length: BAYS }, (_, i) => bay(i - 1).map(([c, d]) => [PAINT[c], P(d)])), ribs: RIBS.map((r) => RAIN.map((_, i) => P(stripe(r, i)))), star: P(STAR4),
    tv: {
      hump: P('M160 12C162-16 238-16 240 12Z'), feet: P('M66 284 46 318H72L104 284ZM334 284 354 318H328L296 284Z'), body: P(TV_CASE), panel: P('M306 34H362C368 34 371 38 371 44L366 256C366 262 362 266 356 266H306C311 190 311 110 306 34Z'),
      glass: P(TV_GLASS), scan: P(Array.from({ length: 11 }, (_, i) => `M20 ${46 + i * 21}H306`).join('')), shine: P('M54 42C96 37 128 36 160 36L96 74C72 88 50 96 40 98 40 70 40 46 54 42Z'), vents: P('M320 170H358M320 188H358M320 206H357M320 224H357M320 242H356'),
    },
    snow: noise(304, 270), glow: glow(), word: null, tape: null,
  };
  const letter = () => { 
    stuff.word = strip('MIDNIGHT CHANNEL', 9, 0.08, scale * 6, TW, 10.8, '#161703', (g) => { g.fillStyle = '#eaf23a'; g.fillRect(0, 0, TW, 10.8); }, true);
    // 上下各一道细线；带子往左滚，所以多备 200 来格
    stuff.tape = strip(tape, 15, 0.14, scale * 1.4, 1120, 32, '#14110a', (g) => { g.fillStyle = '#ffdf00'; g.fillRect(0, 0, 1120, 32); g.fillStyle = '#14110a'; g.fillRect(0, 2, 1120, 1.5); g.fillRect(0, 28.5, 1120, 1.5); });
  };
  letter();
  return { stuff, letter };
};

// ── 画 ────────────────────────────────────────────────────────────────────

/** 椭圆的渐变：rx、ry 是走到 1 的那一圈 */
const pool = (g: Ctx, x: number, y: number, rx: number, ry: number, stops: Array<[number, string]>, w: number, h: number) => {
  g.save(); g.translate(x, y); g.scale(rx, ry); const c = g.createRadialGradient(0, 0, 0, 0, 0, 1); for (const [k, v] of stops) c.addColorStop(k, v);
  g.fillStyle = c; g.fillRect(-w / rx, -h / ry, (w / rx) * 2, (h / ry) * 2); g.restore();
};
const K = 216 / 420; // 电视的稿子 420 宽，画面里 216
const telly = (g: Ctx, s: Stuff) => {
  const CASE = '#1b1712', FRAME = '#0c0a08', RIM = '#4c4a2a', t = s.tv;
  g.save(); g.translate(-89 + 10 * K, -154 + 150 * K); g.scale(K, K); g.lineCap = 'round';
  const line = (c: string, w: number, d: number[]) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(d[0], d[1]); g.lineTo(d[2], d[3]); g.stroke(); };
  const dot = (x: number, y: number, r: number, c: string) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  for (const [x, a] of [[186, -34], [214, 30]]) { g.save(); g.translate(x, -2); g.rotate(a * RAD); g.translate(-x, 2); line(CASE, 9, [x, -2, x, -128]); dot(x, -132, 11, CASE); line(RIM, 3, [x + 3, -20, x + 3, -118]); g.restore(); }
  g.fillStyle = CASE; g.fill(t.hump); g.fill(t.feet);
  for (const [dx, dy, c] of [[13, -9, '#6b6a34'], [8, -6, RIM], [0, 0, CASE]] as const) { g.save(); g.translate(dx, dy); g.fillStyle = c; g.fill(t.body); g.restore(); }
  g.fillStyle = '#0a0a07'; g.fill(t.panel);
  g.save(); g.clip(t.glass); g.fillStyle = '#0b0d06'; g.fillRect(20, 20, 286, 260); g.lineCap = 'butt'; g.strokeStyle = 'rgba(255,255,255,.28)'; g.lineWidth = 5; g.stroke(t.scan); g.fillStyle = 'rgba(255,255,255,.5)'; g.fill(t.shine); g.restore();
  g.lineCap = 'butt'; g.strokeStyle = FRAME; g.lineWidth = 9; g.stroke(t.glass); g.lineCap = 'round';
  dot(340, 74, 21, '#57532a'); line(CASE, 7, [340, 74, 350, 60]); dot(340, 126, 15, RIM); line(CASE, 6, [340, 126, 340, 116]); g.strokeStyle = CASE; g.lineWidth = 7; g.stroke(t.vents);
  g.restore();
};
const SHAKE: V[] = [[0, 0], [-0.06, 0.04], [0.05, -0.07], [-0.03, -0.04], [0.06, 0.06]];
const tube = (g: Ctx, ms: number, s: Stuff) => {
  g.save(); g.translate(TX, TY);
  const rx = TW * 0.12, ry = TH * 0.14; g.beginPath(); g.ellipse(rx, ry, rx, ry, 0, Math.PI, Math.PI * 1.5); g.ellipse(TW - rx, ry, rx, ry, 0, -Math.PI / 2, 0); g.ellipse(TW - rx, TH - ry, rx, ry, 0, 0, Math.PI / 2); g.ellipse(rx, TH - ry, rx, ry, 0, Math.PI / 2, Math.PI); g.closePath(); g.clip();
  g.fillStyle = '#6c7010'; g.fillRect(0, 0, TW, TH);
  if (s.snow) { const t = (ms % 160) / 40, i = Math.floor(t), q = Math.floor((t - i) * 4) / 4, a = SHAKE[i], b = SHAKE[i + 1]; g.imageSmoothingEnabled = false; g.drawImage(s.snow, TW * (-0.4 + mix(a[0], b[0], q) * 1.8), TH * (-0.4 + mix(a[1], b[1], q) * 1.8), TW * 1.8, TH * 1.8); g.imageSmoothingEnabled = true; }
  const on = part(ms, 180, 100);
  if (on > 0) { g.globalAlpha = SOFT(on); if (s.word) g.drawImage(s.word.c, 0, TH * 0.4, s.word.w, s.word.h); g.globalAlpha = 1; }
  if (s.veil) g.drawImage(s.veil, 0, 0, TW, TH);
  const lid = TH * 0.505 * (1 - LID(part(ms, 60, 140))); if (lid > 0) { g.fillStyle = '#0b0d06'; g.fillRect(0, 0, TW, lid); g.fillRect(0, TH - lid, TW, lid); }
  const b = part(ms, 20, 160); if (b < 1) { const wide = b < 0.4 ? SOFT(b / 0.4) : 1, k = b < 0.4 ? 0 : SOFT((b - 0.4) / 0.6), high = TH * 0.02 * mix(1, 8, k); g.globalAlpha = 1 - k; g.fillStyle = '#fdffd0'; g.fillRect((TW * (1 - wide)) / 2, TH * 0.5 - high / 2, TW * wide, high); g.globalAlpha = 1; }
  g.restore();
};
/** 两道警戒带：[中线离屏幕中间多远, 起头歪几度, 崩到哪, 崩到几度, 多大] */
const TAPES: Array<[number, number, V, number, number]> = [[-180, -9, [-260, -420], -38, 1.7], [134, 7, [300, 470], 36, 1.8]];
const tapes = (g: Ctx, ms: number, s: Stuff) => TAPES.forEach(([y, a0, [dx, dy], a1, big], n) => {
  const t = SNAP(part(ms, 440 + n * 30, 210)), k = mix(1, big, t), roll = mix(-40, -190, n ? 1 - part(ms, 0, 800) : part(ms, 0, 800));
  g.save(); g.translate(dx * t, y + dy * t); g.rotate(mix(a0, a1, t) * RAD); g.scale(k, k); g.globalAlpha = keys([[0, 0.16], [0.4, 0.9], [0.6, 0.5], [1, 1]], part(ms, 60, 220), FIVE);
  // 900 格长的一段窗口，长条在里面滚
  if (s.tape) { const q = s.tape.c.width / s.tape.w; g.drawImage(s.tape.c, -roll * q, 0, 900 * q, s.tape.c.height, -450, -16, 900, 32); }
  g.restore();
});
/** 窗外的雨——午夜频道只在下雨的半夜出现 */
const rain = (g: Ctx, ms: number, w: number, h: number) => {
  g.lineWidth = 1.1; g.lineCap = 'round';
  for (let i = 0; i < 90; i++) { const a = Math.sin(i * 91.7) * 43758.5, q = a - Math.floor(a), b = Math.sin(i * 47.3) * 24634.6, v = b - Math.floor(b), len = 34 + v * 60, y = ((q * h * 2 + ms * (1.05 + v * 0.8)) % (h + 160)) - h / 2 - 80, x = (v - 0.5) * w * 1.1 - y * 0.06; g.strokeStyle = `rgba(168, 196, 150, ${(0.1 + v * 0.26).toFixed(2)})`; g.beginPath(); g.moveTo(x, y); g.lineTo(x - len * 0.06, y + len); g.stroke(); }
};
const wallpaper = (g: Ctx, w: number, h: number) => pool(g, 0, h * 0.02, w * 0.7, h * 0.46, [[0, '#17210f'], [0.58, '#090d08'], [1, '#030503']], w, h);
/** 电视映在屋里的光 */
const shine = (g: Ctx) => { g.save(); g.beginPath(); g.rect(-310, -270, 620, 520); g.clip(); pool(g, 0, -10, 310, 260, [[0, 'rgba(226,246,60,.5)'], [0.52, 'rgba(186,220,40,.16)'], [1, 'rgba(160,200,40,0)']], 620, 520); g.restore(); };
const room = (g: Ctx, ms: number, w: number, h: number, s: Stuff) => {
  // 光闪的那一会儿分两张叠；亮定了就并成一张。雨在光底下，光只有淡淡一层，并了以后看不出来
  const lit = ms >= 280;
  if (lit) lay(g, s.sheets, 'lit', (o) => { wallpaper(o, w, h); shine(o); }, []); else lay(g, s.sheets, 'dark', (o) => wallpaper(o, w, h));
  if (ms < 760) rain(g, ms, w, h);
  if (!lit) { g.globalAlpha = keys([[0, 0], [0.4, 0.9], [0.6, 0.45], [1, 1]], part(ms, 60, 220), FIVE); if (g.globalAlpha > 0) lay(g, s.sheets, 'shine', shine); g.globalAlpha = 1; }
  const t = DIVE(part(ms, 420, 330)), k = mix(1, 7.4, t); g.save(); g.scale(k, k); g.rotate(-3 * t * RAD); telly(g, s); tube(g, ms, s); g.restore();
  tapes(g, ms, s);
};
const hall = (g: Ctx, ms: number, w: number, h: number, s: Stuff) => {
  g.fillStyle = '#ffc800'; g.fillRect(-w / 2, -h / 2, w, h);
  const t = RUN(part(ms, 800, 980)), k = mix(1, 6.77, t), far = Math.hypot(w, h) / 2;
  g.save(); g.scale(k, k); g.rotate(mix(-3, 3, t) * RAD);
  // 已经跑到镜头后面的那几格不画
  s.bays.forEach((b, i) => { if (Math.min(W, -UP, LOW) * STEP ** (i + 0.02) * k < far * 1.02) for (const [c, p] of b) { g.fillStyle = c; g.fill(p); } });
  g.restore();
  s.ribs.forEach((r, n) => { const q = part(ms, 840 + n * 50, 900); if (q <= 0) return; g.save(); g.globalAlpha = q < 0.1 ? FLING(q / 0.1) : 1; g.rotate(keys(SPIN[n].turn, q, FLING) * RAD); const z = keys(SPIN[n].size, q, FLING); g.scale(z, z); r.forEach((p, i) => { g.fillStyle = RAIN[i]; g.fill(p); }); g.restore(); });
  const e = mix(0.18, 16, EXIT(part(ms, 800, 960))); if (s.glow) g.drawImage(s.glow, -95 * e, -99 * e, 190 * e, 198 * e); g.fillStyle = '#fff'; g.fillRect(-35 * e, -39 * e, 70 * e, 78 * e);
  const f = SOFT(part(ms, 1480, 240)); if (f > 0) { g.globalAlpha = f; g.fillRect(-w / 2, -h / 2, w, h); g.globalAlpha = 1; }
};
/** 四角星要多大（半径，格）才盖得住 w × h 这块屏幕的四个角：角上那一点落在凹边上的时候算出来，再放宽两成（它还带一点歪） */
const cover = (w: number, h: number) => {
  const x = (t: number) => 0.26 * t * (1 - t) + t * t, y = (t: number) => (1 - t) ** 2 + 0.26 * t * (1 - t); let lo = 0, hi = 1;
  for (let i = 0; i < 18; i++) { const m = (lo + hi) / 2; if (x(m) / y(m) < w / h) lo = m; else hi = m; }
  return (w / 2 / x((lo + hi) / 2)) * 1.2;
};
const RINGS: Array<[number, string]> = [[660, '#0b0608'], [700, '#19b6f5'], [750, '#fff200']];
export const paintMidnight = (g: Ctx, ms: number, w: number, h: number, s: Stuff) => {
  if (ms >= 1035) { hall(g, ms, w, h, s); return; }
  const spin = (at: number) => { const t = IRIS(part(ms, at, 230)); return [22 * t, -12 * (1 - t) * RAD] as const; };
  // 黑的那颗还没盖满四个角：外面看得见屋子，星一颗颗叠上去，走廊从最里面那颗洞里透出来
  if (spin(660)[0] * 100 < cover(w, h)) {
    room(g, ms, w, h, s); for (const [at, c] of RINGS) { const [k, a] = spin(at); if (k <= 0) continue; g.save(); g.scale(k, k); g.rotate(a); g.fillStyle = c; g.fill(s.star); g.restore(); }
    if (ms > 805) { const r = mix(1, 2300, IRIS(part(ms, 805, 230))) / 100; g.save(); g.scale(r, r); g.clip(s.star); g.scale(1 / r, 1 / r); hall(g, ms, w, h, s); g.restore(); }
    return;
  }
  // 盖满了，屋子就看不见了。从里往外画：最里面是走廊，往外一圈圈盖上「中间挖掉一颗星」的整屏色（裁切最慢，不用它）
  s.sheets.clear();
  const open = ms > 805; if (open) hall(g, ms, w, h, s);
  const ring = (k: number, a: number, c: string) => { const p = new Path2D(); p.rect(-w / 2, -h / 2, w, h); p.addPath(s.star, { a: Math.cos(a) * k, b: Math.sin(a) * k, c: -Math.sin(a) * k, d: Math.cos(a) * k }); g.fillStyle = c; g.fill(p, 'evenodd'); };
  if (open) ring(mix(1, 2300, IRIS(part(ms, 805, 230))) / 100, 0, '#fff200'); else { g.fillStyle = '#fff200'; g.fillRect(-w / 2, -h / 2, w, h); }
  ring(...spin(750), '#19b6f5'); ring(...spin(700), '#0b0608'); ring(...spin(660), '#000');
};
