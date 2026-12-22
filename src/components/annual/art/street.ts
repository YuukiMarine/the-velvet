/**
 * 一条老街（第 38 批 bb，黄色皮肤）：山 → 电线杆 → 十二间房子 → 店面 → 路灯 → 猫。
 * 十二个月十二种屋顶：山墙、阶梯、晾衣绳、钟楼、水箱、电影院招牌、冒烟的烟囱……每扇窗是一天。
 */
import type { YearModel } from './model';
import { type Ctx, type RGB, type View, TAU, W, catPath, clamp, disc, glow, hex, lerp, mix, poly, rgba, rr, walker } from './kit';
import type { Scene } from './scene';
import { type House, type Plot, type Town, type Win, layTown, litOf, sunkOf, thread, townSpan } from './town';

const BASE = 19, CP = 5.35, PAD = 2.6;
const PLOTS: readonly Plot[] = [
  { cols: 5, top: 'gable', win: 'sq', wall: 0 }, { cols: 4, top: 'step', win: 'arch', wall: 1 }, { cols: 6, top: 'laundry', win: 'sq', wall: 2 }, { cols: 5, top: 'bell', win: 'sq', wall: 3 },
  { cols: 4, top: 'clock', win: 'arch', wall: 4 }, { cols: 5, top: 'mansard', win: 'sq', wall: 0 }, { cols: 6, top: 'saw', win: 'sq', wall: 1 }, { cols: 5, top: 'tank', win: 'sq', wall: 3 },
  { cols: 4, top: 'step', win: 'sq', wall: 2 }, { cols: 6, top: 'cinema', win: 'sq', wall: 4 }, { cols: 5, top: 'gable2', win: 'arch', wall: 1 }, { cols: 4, top: 'chimney', win: 'sq', wall: 0 },
];
const WALL = ['#a5371e', '#1b6a69', '#2b211a', '#c65a13', '#2a3a78'];
const TOP_H: Record<string, number> = { gable: 19, gable2: 15, step: 19, bell: 20, mansard: 19, saw: 11, clock: 45, tank: 26, cinema: 25, laundry: 15, chimney: 44 };
export const streetTop = (b: House): number => TOP_H[b.top] ?? 10;
export const makeStreet = (M: YearModel): Town => layTown(M, PLOTS, {
  cp: CP, pad: PAD, base: BASE, crown: 3.4, seed: 57, drop: 0,
  pitch: (cols, k, has) => (cols === 4 ? 14 : cols === 5 ? 14.6 : 15.2) * (has ? 0.76 + 0.32 * k : 0.62),
  win: pitch => [4, Math.min(pitch - 4.6, 8.8)],
});

export interface StreetPal {
  wall: (i: number) => string; awn: (i: number) => string; shade: string; roof: string; roof2: string; trim: string; face: string; accent: string; sign: string; bulb: string; bulb0: string;
  smoke: RGB; hill2: string; hill1: string; wire: string; shopBg: string; glass: string; off: string; offC: RGB; onC: RGB; onC2: RGB; on: string; halo: string; walk: string; pole: string; globe: RGB; cat: string; thread: string; threadG: string;
}
/** m = 0 傍晚，1 半夜 */
export function streetPal(m: number): StreetPal {
  const N = '#17142f', AW = ['#d8391f', '#1b66d9', '#2f8f4e', '#e0508e'];
  const q = (a: string, k = 0.72) => rgba(mix(a, N, m * k)), qm = (a: string, k = 0.72) => mix(a, N, m * k);
  return {
    wall: i => q(WALL[i], 0.66), awn: i => q(AW[i % 4], 0.6), shade: 'rgba(0,0,0,.16)', roof: q('#1a130e'), roof2: q('#3a2417'), trim: q('#fff0c0', 0.68), face: q('#fff6d0', 0.5), accent: q('#1b66d9', 0.6), sign: q('#d8391f', 0.6), bulb: q('#fffbe0', 0.4), bulb0: q('#f9a11b', 0.6),
    smoke: qm('#fff6d0', 0.6), hill2: rgba(mix('#f5971c', '#2e2752', m)), hill1: rgba(mix('#dd6a12', '#231d42', m)), wire: q('#2a1c10', 0.5), shopBg: q('#1f1712'), glass: q('#ffd861', 0.8), off: q('#1a120c', 0.4), offC: [26, 18, 12], onC: hex('#ffe45c'), onC2: hex('#fff6d0'), on: q('#ffe45c', 0.84), halo: '#ffe27a',
    walk: q('#fff0c0', 0.74), pole: q('#1a130e', 0.4), globe: qm('#cdb98a', 0.5), cat: '#0e0a07', thread: '#ffffff', threadG: 'rgba(27,102,217,.95)',
  };
}
/** 电线杆：一百三十来步一根，一直排到画面外 */
const POLES: readonly (readonly [number, number])[] = Array.from({ length: 13 }, (_, i) => [-717 + i * 130.4, 146 + ((i * 5) % 11)] as const);
const BIRDS: readonly (readonly [number, number, number])[] = [[104, -133, 0], [111, -132.6, 1], [246, -135, 0]];
/** 街两头的房子：不是这一年的，关着灯，把街一直接到画面边上 */
const SIDES: readonly House[] = (() => {
  const out: House[] = [], order = [3, 9, 0, 6, 10, 2, 7, 5, 11, 8, 4, 1, 3, 9, 0, 6, 10, 2, 7, 5];
  const mk = (i: number, x: number): House => { const p = PLOTS[order[i]], rows = 5, pitch = 11 + ((i * 7) % 4), w = p.cols * CP + PAD * 2; return { m: i % 12, x, w, h: BASE + rows * pitch + 4, cols: p.cols, rows, pitch, top: p.top === 'cinema' || p.top === 'clock' ? 'mansard' : p.top, win: p.win ?? 'sq', wall: ((p.wall ?? 0) + 2) % 5, cx: x + w / 2, k: 0.4, side: 1, sd: 0 }; };
  const tot = PLOTS.reduce((s, p) => s + p.cols * CP + PAD * 2, 0);
  let l = (W - tot) / 2 - 5, r = (W + tot) / 2 + 5;
  for (let i = 0; i < 20; i++) { const a = mk(i, 0); l -= a.w; out.push({ ...a, x: l, cx: l + a.w / 2 }); const b = mk(19 - i, r); out.push(b); r += b.w; }
  return out;
})();

function roof(c: Ctx, b: House, P: StreetPal, t: number): void {
  const { x, w, cx } = b, y = -b.h, F = (col: string) => { c.fillStyle = col; }, body = P.wall(b.wall);
  const shape = (...pts: Array<[number, number]>) => { poly(c, pts); c.fill(); };
  const cornice = () => { F(P.trim); c.fillRect(x - 0.56, y - 1.4, w + 1.12, 2); };
  switch (b.top) {
    case 'gable':
      F(P.roof); shape([x - 2.4, y + 0.6], [cx, y - 19], [x + w + 2.4, y + 0.6]);
      F(body); shape([x + 3.4, y + 0.6], [cx, y - 13.4], [x + w - 3.4, y + 0.6]);
      F(P.trim); disc(c, cx, y - 5, 2.7); F(P.on); disc(c, cx, y - 5, 1.7);
      F(P.roof); c.fillRect(x + w - 9, y - 17, 4, 10); F(P.trim); c.fillRect(x + w - 9.8, y - 17.8, 5.6, 1.6);
      break;
    case 'gable2':
      F(P.roof2); shape([x - 2.2, y + 0.6], [x + 3.5, y - 13], [x + w - 3.5, y - 13], [x + w + 2.2, y + 0.6]);
      F(P.trim); c.fillRect(x + 3, y - 14.2, w - 6, 1.6);
      for (const q of [0.27, 0.73]) { const dx = x + w * q; F(P.trim); shape([dx - 4.4, y - 7.2], [dx, y - 12.2], [dx + 4.4, y - 7.2]); F(body); c.fillRect(dx - 3, y - 7.6, 6, 6.8); F(P.on); c.fillRect(dx - 1.6, y - 6, 3.2, 4); }
      break;
    case 'step': {
      const n = 4, wide = (i: number) => w * (1 - i * 0.24);
      F(body); for (let i = 0; i < n; i++) c.fillRect(cx - wide(i) / 2, y - (i + 1) * 4.4, wide(i), 4.8);
      F(P.trim);
      for (let i = 0; i < n; i++) {
        const q = wide(i), q2 = i === n - 1 ? 0 : wide(i + 1), ty = y - (i + 1) * 4.4 - 0.9;
        if (q2) { c.fillRect(cx - q / 2 - 0.5, ty, (q - q2) / 2 + 0.5, 1.4); c.fillRect(cx + q2 / 2, ty, (q - q2) / 2 + 0.5, 1.4); } else c.fillRect(cx - q / 2 - 0.5, ty, q + 1, 1.4);
      }
      disc(c, cx, y - 8.6, 2.4); F(P.on); disc(c, cx, y - 8.6, 1.5);
      break;
    }
    case 'bell': {
      const curve = (close: boolean) => {
        c.beginPath(); c.moveTo(x, y + 0.5);
        c.bezierCurveTo(x + w * 0.05, y - 8, x + w * 0.22, y - 6, x + w * 0.26, y - 13); c.bezierCurveTo(x + w * 0.3, y - 20, x + w * 0.7, y - 20, x + w * 0.74, y - 13); c.bezierCurveTo(x + w * 0.78, y - 6, x + w * 0.95, y - 8, x + w, y + 0.5);
        if (close) c.closePath();
      };
      F(body); curve(true); c.fill();
      c.strokeStyle = P.trim; c.lineWidth = 1.5; c.lineJoin = 'round'; curve(false); c.stroke();
      F(P.on); rr(c, cx - 2.2, y - 11.6, 4.4, 6.6, 2.2); c.fill();
      break;
    }
    case 'mansard':
      F(P.roof2); shape([x - 1.4, y + 0.6], [x + 3, y - 11], [x + w - 3, y - 11], [x + w + 1.4, y + 0.6]);
      F(P.trim); c.fillRect(x + 2.4, y - 12, w - 4.8, 1.5);
      for (const q of [0.22, 0.5, 0.78]) { const dx = x + w * q; F(P.trim); rr(c, dx - 2.7, y - 8.8, 5.4, 7, 2.4); c.fill(); F(P.on); rr(c, dx - 1.6, y - 7.6, 3.2, 5.2, 1.6); c.fill(); }
      F(P.roof); c.fillRect(x + 5, y - 19, 3.6, 8);
      break;
    case 'saw': {
      const q = w / 3;
      F(P.roof2); for (let i = 0; i < 3; i++) shape([x + i * q, y + 0.6], [x + i * q, y - 11], [x + (i + 1) * q, y + 0.6]);
      F(P.on); for (let i = 0; i < 3; i++) c.fillRect(x + i * q, y - 9.4, 1.7, 7.4);
      cornice();
      break;
    }
    case 'clock': {
      F(body); c.fillRect(cx - 9, y - 22, 18, 23); cornice();
      F(P.trim); c.fillRect(cx - 10, y - 23, 20, 1.8);
      F(P.roof2); shape([cx - 11, y - 23], [cx, y - 39], [cx + 11, y - 23]);
      F(P.trim); disc(c, cx, y - 13, 6.8); F(P.face); disc(c, cx, y - 13, 5.4);
      const a1 = t * 0.5 - Math.PI / 2, a2 = t * 0.042 - 2.4;
      c.strokeStyle = P.roof; c.lineCap = 'round'; c.lineWidth = 1.1;
      c.beginPath(); c.moveTo(cx, y - 13); c.lineTo(cx + Math.cos(a1) * 4.2, y - 13 + Math.sin(a1) * 4.2); c.moveTo(cx, y - 13); c.lineTo(cx + Math.cos(a2) * 2.7, y - 13 + Math.sin(a2) * 2.7); c.stroke();
      F(P.roof); c.fillRect(cx - 0.6, y - 45, 1.2, 7);
      break;
    }
    case 'tank':
      cornice();
      F(P.roof); c.fillRect(x + 5, y - 9, 1.4, 9); c.fillRect(x + 14.6, y - 9, 1.4, 9); c.fillRect(x + 4, y - 9.6, 13, 1.4);
      F(P.accent); rr(c, x + 3.6, y - 21, 13.8, 12, 2); c.fill(); F(P.trim); c.fillRect(x + 3.6, y - 16.4, 13.8, 2.2);
      F(P.roof); shape([x + 2.6, y - 20.4], [x + 10.5, y - 26], [x + 18.4, y - 20.4]);
      c.fillRect(x + w - 8, y - 18, 1.1, 18); c.fillRect(x + w - 12, y - 17, 9, 1); c.fillRect(x + w - 11, y - 13.6, 7, 1);
      break;
    case 'cinema': // 电影院：招牌上是软件自己的标记
      cornice();
      F(P.roof); for (const q of [6, w - 7]) c.fillRect(x + q, y - 8, 1.4, 8);
      F(P.sign); rr(c, x + 1.5, y - 25, w - 3, 18, 2.6); c.fill(); F(P.trim); rr(c, x + 3, y - 23.5, w - 6, 15, 1.8); c.fill();
      F(P.sign); c.save(); c.translate(cx - 7.4, y - 23.2); c.scale(0.62, 0.62); c.fill(catPath()); c.restore();
      for (const q of [-11.5, 11.5]) { c.beginPath(); for (let k = 0; k < 10; k++) { const a = (k * TAU) / 10 - Math.PI / 2, d = k % 2 ? 1.3 : 3; c.lineTo(cx + q + Math.cos(a) * d, y - 16 + Math.sin(a) * d); } c.closePath(); c.fill(); }
      for (let i = 0; i < 9; i++) { F((Math.floor(t * 3) + i) % 2 ? P.bulb : P.bulb0); disc(c, x + 3.4 + (i * (w - 6.8)) / 8, y - 24.3, 0.8); }
      break;
    case 'laundry':
      cornice();
      F(P.roof); for (const q of [4, w - 5]) c.fillRect(x + q, y - 15, 1.1, 15);
      c.strokeStyle = P.roof; c.lineWidth = 0.6; c.beginPath(); c.moveTo(x + 4.5, y - 14); c.quadraticCurveTo(cx, y - 11.4, x + w - 4.5, y - 14); c.stroke();
      ([[0.2, 5, P.trim, 7], [0.4, 4.4, P.accent, 6], [0.58, 5.4, P.sign, 7.6], [0.78, 4.4, P.trim, 6]] as const).forEach(([q, ww, col, hh], i) => { const sx = x + w * q, sw = Math.sin(t * 1.8 + i * 0.9) * 1.1; F(col); shape([sx - ww / 2, y - 13], [sx + ww / 2, y - 13], [sx + ww / 2 + sw, y - 13 + hh], [sx - ww / 2 + sw, y - 13 + hh]); });
      break;
    default: // 烟囱
      F(P.roof2); shape([x - 2, y + 0.6], [x + 2, y - 9], [x + w - 2, y - 9], [x + w + 2, y + 0.6]);
      F(P.trim); c.fillRect(x + 1.4, y - 10, w - 2.8, 1.5);
      F(P.wall(0)); shape([cx + 1, y - 9], [cx + 2, y - 38], [cx + 7, y - 38], [cx + 8, y - 9]);
      F(P.trim); c.fillRect(cx + 1.4, y - 39.2, 6.2, 1.8); c.fillRect(cx + 1.7, y - 32, 5.6, 2.2);
      for (let i = 0; i < 3; i++) { const q = (t * 0.22 + i / 3) % 1; F(rgba(P.smoke, 0.75 * (1 - q))); disc(c, cx + 4.5 + q * 10 + Math.sin(t + i) * 1.4, y - 42 - q * 15, 2 + q * 3.6); }
  }
}
function house(c: Ctx, b: House, P: StreetPal, t: number): void {
  roof(c, b, P, t);
  c.fillStyle = P.wall(b.wall); c.fillRect(b.x, -b.h, b.w, b.h + 1);
  c.fillStyle = P.shade; c.fillRect(b.x + b.w - 2, -b.h, 2, b.h);
  if (b.top === 'step' || b.top === 'gable' || b.top === 'mansard') { c.fillStyle = P.trim; c.fillRect(b.x, -b.h + 0.4, b.w, 1.1); }
  // 店面：门、橱窗、雨棚
  const gy = -BASE + 2.4, dw = 5.2, dx = b.m % 2 ? b.x + 2.4 : b.x + b.w - 2.4 - dw, gx = b.m % 2 ? dx + dw + 1.6 : b.x + 2.4, gw = b.w - 4.8 - dw - 1.6;
  c.fillStyle = P.shopBg; c.fillRect(b.x, gy, b.w, BASE - 2);
  c.fillStyle = P.glass; c.fillRect(gx, gy + 6.2, gw, 7.4); c.fillRect(dx, gy + 5.6, dw, 11.4);
  c.fillStyle = P.shopBg; c.fillRect(gx + gw / 2 - 0.5, gy + 6.2, 1, 7.4); c.fillRect(dx + dw - 1.8, gy + 11, 0.9, 1.6);
  const n = Math.round(b.w / 4.4), q = (b.w + 2) / n;
  for (let i = 0; i < n; i++) {
    const ax = b.x - 1 + i * q;
    c.fillStyle = i % 2 ? P.trim : P.awn(b.m);
    c.beginPath(); c.moveTo(ax + 0.4, gy); c.lineTo(ax + q + 0.4, gy); c.lineTo(ax + q, gy + 4); c.arc(ax + q / 2, gy + 4, q / 2, 0, Math.PI); c.closePath(); c.fill();
  }
}
function pane(c: Ctx, w: Win): void {
  if (w.shape !== 'arch') { c.fillRect(w.x, w.y, w.w, w.h); return; }
  c.beginPath(); c.moveTo(w.x, w.y + w.h); c.lineTo(w.x, w.y + w.w / 2); c.arc(w.cx, w.y + w.w / 2, w.w / 2, Math.PI, 0); c.lineTo(w.x + w.w, w.y + w.h); c.closePath(); c.fill();
}

export function drawStreet(c: Ctx, st: Town, M: YearModel, S: Scene, t: number, P: StreetPal, V: View): void {
  const [x0, x1] = townSpan(V, S), sunk = sunkOf(st, S.rise, 1.7, 52), days = M.days.length;
  c.save();
  c.beginPath(); c.rect(x0, -460, x1 - x0, 461); c.clip();
  // 山
  c.fillStyle = P.hill2;
  c.beginPath(); c.moveTo(x0, 2);
  for (let x = x0; x < x1 + 14; x += 14) c.lineTo(x, -140 - 42 * Math.cos((x + 18) * 0.0172) - 11 * Math.sin(x * 0.037));
  c.lineTo(x1 + 14, 2); c.closePath(); c.fill();
  c.fillStyle = P.hill1;
  c.beginPath(); c.moveTo(x0 - 30, 2);
  for (let i = Math.floor((x0 + 250) / 22) - 1; -250 + i * 22 < x1 + 30; i++) { const x = -250 + i * 22; c.arc(x, -112 - 32 * Math.cos((x - 60) * 0.0165) - 7 * Math.sin(i * 1.3), 15, Math.PI, 0); }
  c.lineTo(x1 + 40, 2); c.closePath(); c.fill();
  // 电线杆、电线、几只鸟
  c.strokeStyle = P.wire; c.fillStyle = P.wire; c.lineWidth = 0.7;
  for (let i = 0; i < POLES.length - 1; i++) {
    const [px, h0] = POLES[i], [qx, h1] = POLES[i + 1];
    if (qx < x0 - 20 || px > x1 + 20) continue;
    ([[-6, 4], [0, 4], [6, 4], [-4, 12]] as const).forEach(([o, d], k) => { c.beginPath(); c.moveTo(px + o, -h0 + d); c.quadraticCurveTo((px + qx) / 2, -(h0 + h1) / 2 + 20 + k * 1.6 + Math.sin(t * 0.8 + i) * 0.8, qx + o, -h1 + d); c.stroke(); });
  }
  for (const [x, h] of POLES) { if (x < x0 - 20 || x > x1 + 20) continue; c.fillRect(x - 1.1, -h, 2.2, h); c.fillRect(x - 8, -h + 3, 16, 1.5); c.fillRect(x - 6, -h + 11, 12, 1.3); c.fillRect(x + 1.4, -h + 15, 4.4, 7); }
  for (const [x, y, f] of BIRDS) { c.beginPath(); c.ellipse(x, y - 1.6, 2.2, 1.5, -0.4, 0, TAU); c.fill(); disc(c, x + (f ? -1.7 : 1.7), y - 3, 1); }
  // 房子
  for (const b of SIDES) {
    if (b.x + b.w < x0 - 4 || b.x > x1 + 4) continue;
    house(c, b, P, t);
    c.fillStyle = P.off;
    for (let i = 0; i < b.rows; i++) for (let j = 0; j < b.cols; j++) c.fillRect(b.x + PAD + j * CP + 0.7, -b.h + 5 + i * b.pitch, 4, 7);
  }
  for (const b of st.bs) { c.save(); if (sunk) c.translate(0, sunk[b.m]); house(c, b, P, t); c.restore(); }
  // 窗
  let cm = -1;
  c.save();
  for (const w of st.ws) {
    if (sunk && w.m !== cm) { cm = w.m; c.restore(); c.save(); c.translate(0, sunk[cm]); }
    const { a, fresh, inS, isN } = litOf(st, w, S, 0.8);
    c.fillStyle = P.off; pane(c, w);
    if (a <= 0.02) continue;
    if (fresh > 0.05) glow(c, w.cx, w.cy, 5 + 9 * fresh, P.halo, 0.85);
    else if (isN && S.glow > 0) glow(c, w.cx, w.cy, 28 * S.glow, P.halo, 0.85);
    c.fillStyle = rgba(fresh > 0 ? mix(P.onC, '#ffffff', fresh) : inS && S.dim > 0 ? mix(P.onC, '#fff8cc', S.dim) : w.k < 0.2 ? P.onC2 : P.onC, a);
    pane(c, w);
    c.fillStyle = rgba(P.offC, 0.55 * a); c.fillRect(w.cx - 0.3, w.y, 0.6, w.h);
  }
  c.restore();
  c.restore();
  // 路和路灯：走到哪个月，来过的那个月就亮
  c.fillStyle = P.walk; c.fillRect(x0, -2.4, x1 - x0, 3.4);
  const nowM = (S.lit / days) * 12, la = 1 - 0.95 * S.off;
  for (const b of st.bs) {
    const x = b.x + b.w, on = M.visit[b.m] > 0 ? clamp((nowM - b.m - 0.55) * 3) * la : 0;
    c.fillStyle = P.pole; c.fillRect(x - 0.7, -25, 1.4, 23); c.fillRect(x - 2.2, -3.6, 4.4, 1.6);
    if (on > 0.02) glow(c, x, -27.6, 15, P.halo, 0.95 * on, 0.34);
    c.fillStyle = rgba(on > 0.02 ? mix(P.globe, '#ffffff', on) : P.globe); disc(c, x, -27.6, 3);
    c.fillStyle = P.pole; c.fillRect(x - 1.8, -25.4, 3.6, 1.2);
  }
  walker(c, lerp(-6, W - 26, clamp(S.lit / days)), -2.6, t, S.lit > 0.5 && S.lit < days - 0.5, P.cat, S.cat, 1.15);
  thread(c, st, S.th, S.tha, { col: P.thread, glow: P.threadG, w: 1.7, gw: 3.8 });
}
