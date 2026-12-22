/**
 * 城的骨架（第 38 批 bb）：十二栋楼 = 十二个月，每扇窗 = 一天。
 * 海边的城（蓝 / 粉 / 自定义）、老街（黄）、剪影（红）共用这一套摆法，只是楼的样子各画各的。
 * 相邻两个月的窗子首尾相接：没断过的那段能连成一条不抬笔的线。
 */
import type { YearModel } from './model';
import { type Ctx, type View, W, clamp, lerp, rng } from './kit';

export interface Win {
  i: number; m: number; d: number;
  x: number; y: number; w: number; h: number; cx: number; cy: number;
  on: boolean; lv: number;
  /** 0–1 的固定随机数：谁先灭、谁偏白、闪得快慢 */
  k: number;
  shape: string;
}
export interface House { m: number; x: number; w: number; h: number; cols: number; rows: number; pitch: number; top: string; win: string; wall: number; cx: number; k: number; side: number; sd: number }
export interface Town {
  bs: House[];
  ws: Win[];
  /** 按「先画两边、后画中间」排好的 */
  order: House[];
  /** 没断过的那段（按日子的顺序）和起止日序；没有就是空的、-1 / -2 */
  streak: Win[]; sa: number; sb: number;
  night: Win | null;
}
export interface Plot { cols: number; top: string; win?: string; wall?: number; gap?: number }
interface TownRule {
  /** 一列窗多宽、两边留多少、一楼多高、顶上留多少 */
  cp: number; pad: number; base: number; crown: number;
  seed: number;
  /** 一层多高：列数、这个月记得多不多（0–1）、有没有记录 */
  pitch: (cols: number, k: number, has: boolean) => number;
  win: (pitch: number, shape: string) => readonly [number, number];
  /** 窗在格子里往下挪多少 */
  drop: number;
}

/** 透视的中线 */
const VX = W / 2;

export function layTown(M: YearModel, plots: readonly Plot[], R: TownRule): Town {
  const r = rng(R.seed), maxRec = Math.max(1, ...M.rec), bs: House[] = [], ws: Win[] = [];
  const tot = plots.reduce((s, p) => s + p.cols * R.cp + R.pad * 2 + (p.gap ?? 0), 0);
  let x = (W - tot) / 2, idx = 0;
  for (let m = 0; m < 12; m++) {
    const p = plots[m], w = p.cols * R.cp + R.pad * 2, rows = Math.ceil(31 / p.cols);
    x += p.gap ?? 0;
    const pitch = R.pitch(p.cols, M.rec[m] / maxRec, M.rec[m] > 0), h = R.base + rows * pitch + 4.5, cx = x + w / 2;
    const win = p.win ?? 'sq';
    bs.push({ m, x, w, h, cols: p.cols, rows, pitch, top: p.top, win, wall: p.wall ?? 0, cx, k: r(), side: cx < VX ? 1 : -1, sd: clamp(Math.abs(cx - VX) / VX) * 8 + 1.2 });
    const [ww, wh] = R.win(pitch, win);
    for (let d = 0; d < M.dim[m]; d++) {
      const row = Math.floor(d / p.cols), c0 = d % p.cols, col = row % 2 ? p.cols - 1 - c0 : c0;
      const line = m % 2 === 0 ? rows - 1 - row : row; // 单月从下往上、双月从上往下
      const wx = x + R.pad + col * R.cp + (R.cp - ww) / 2, wy = -h + R.crown + line * pitch + (pitch - wh) / 2 + R.drop, day = M.days[idx];
      ws.push({ i: idx, m, d: d + 1, x: wx, y: wy, w: ww, h: wh, cx: wx + ww / 2, cy: wy + wh / 2, on: day.on, lv: day.lv, k: r(), shape: win });
      idx++;
    }
    x += w;
  }
  const sa = M.streak?.a ?? -1, sb = M.streak?.b ?? -2;
  return {
    bs, ws, sa, sb,
    order: [...bs].sort((p, q) => Math.abs(q.cx - VX) - Math.abs(p.cx - VX)),
    streak: ws.filter(w => w.i >= sa && w.i <= sb),
    night: M.night === null ? null : ws[M.night],
  };
}

/** 楼一栋栋长出来：每栋还沉在地下多少（长完了返回 null） */
export function sunkOf(T: Town, rise: number, overshoot: number, extra: number): number[] | null {
  if (rise >= 12.6) return null;
  const back = (q: number) => { const x = clamp(q) - 1; return 1 + (overshoot + 1) * x * x * x + overshoot * x * x; };
  return T.bs.map(b => (1 - back((rise - b.m * 0.95) / 1.4)) * (b.h + extra));
}

/** 这扇窗这会儿亮不亮（0–1）：点到哪天了、夜深了灭到几成、只留那一段亮着 */
export function litOf(T: Town, w: Win, S: { lit: number; off: number; dim: number }, keep: number): { a: number; fresh: number; inS: boolean; isN: boolean } {
  const inS = w.i >= T.sa && w.i <= T.sb, isN = w === T.night;
  let a = w.on && w.i < S.lit ? 1 : 0;
  const fresh = a ? clamp(1 - (S.lit - w.i) / 9) : 0;
  if (a && S.off > 0 && !isN && w.k < S.off) a = 0;
  if (a && S.dim > 0 && !inS) a *= 1 - keep * S.dim;
  return { a, fresh, inS, isN };
}

/** 没断过的那条线：连到第 n 扇窗 */
export function thread(c: Ctx, T: Town, n: number, a: number, st: { col: string; glow: string; w: number; gw: number }): void {
  if (n <= 0 || a <= 0 || !T.streak.length) return;
  const s = T.streak, k = Math.floor(n);
  c.save();
  c.globalAlpha *= a;
  c.beginPath();
  s.slice(0, Math.max(1, k)).forEach((w, i) => (i ? c.lineTo(w.cx, w.cy) : c.moveTo(w.cx, w.cy)));
  if (k < s.length && k > 0) { const p = s[k - 1], q = s[k], f = n - k; c.lineTo(lerp(p.cx, q.cx, f), lerp(p.cy, q.cy, f)); }
  c.lineJoin = 'round'; c.lineCap = 'round';
  c.strokeStyle = st.glow; c.lineWidth = st.gw; c.stroke();
  c.strokeStyle = st.col; c.lineWidth = st.w; c.stroke();
  c.restore();
}

/** 版面坐标里这座城画到哪儿（地面、海堤、电线要一直铺到屏幕边上） */
export const townSpan = (V: View, S: { sx: number; tcx: number; tz: number }): readonly [number, number] => [(V.L - S.sx) / S.tz + S.tcx - 12, (V.R - S.sx) / S.tz + S.tcx + 12];

/** 画面上一块字占的地方：左右边界、字的下沿。屋顶不许顶到它 */
export interface TextBox { x0: number; x1: number; y: number }
/** 这座城最多能放多大：从 max 往下试，直到每栋楼（连屋顶上的零碎）都碰不到字 */
export function fitTown(T: Town, tops: (b: House) => number, ground: number, boxes: readonly TextBox[], max: number, cam: (tz: number) => { tcx: number; sx: number }): { tz: number; tcx: number; sx: number } {
  let tz = max;
  for (; tz > 0.6; tz -= 0.02) {
    const { tcx, sx } = cam(tz), z = tz;
    const ok = T.bs.every(b => {
      const l = sx + (b.x - tcx) * z, r = l + b.w * z, top = ground - (b.h + tops(b)) * z;
      return boxes.every(k => r < k.x0 || l > k.x1 || top >= k.y);
    });
    if (ok) break;
  }
  return { tz, ...cam(tz) };
}
/** 「没断过的一段」：把那一段放大，整段都在画面里，尽量靠右（左上是大数字） */
export function streakCam(T: Town): { max: number; cam: (tz: number) => { tcx: number; sx: number } } {
  if (!T.streak.length) return { max: 1, cam: () => ({ tcx: VX, sx: VX }) };
  const xs = T.streak.map(w => w.cx), x0 = Math.min(...xs) - 6, x1 = Math.max(...xs) + 6, tcx = (x0 + x1) / 2;
  return {
    max: clamp((W - 24) / (x1 - x0), 1, 1.85),
    cam: tz => { const half = ((x1 - x0) * tz) / 2 + 18; return { tcx, sx: half >= VX ? VX : clamp(286, half, W - half) }; },
  };
}
