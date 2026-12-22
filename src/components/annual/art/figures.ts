/**
 * 三张会动的图（第 38 批 bb）：五项长成的形状（一个月一圈）、一天 24 小时的刻度盘、水灯。
 * 三个世界各画各的，数字都从 YearModel 来。
 */
import { type YearModel, grownAt, reach } from './model';
import { type Ctx, type Paint, type Pt, SANS_FONT, TAU, clamp, disc, easeIO, glow, poly, rgba, rr, spark, starPts } from './kit';
import type { Scene } from './scene';

export const GROW_X = 195;
export const GROW_R = 122;
const axis = (i: number): number => -Math.PI / 2 + (i * TAU) / 5;
const sum = (xs: readonly number[]): number => xs.reduce((s, x) => s + x, 0);

// 黄：一颗磨圆了的胖五角星（第 38 批 bb 补；原来是五片花瓣，五项差得一多就歪成一块姜）
const STAR_R = 138, STAR_EDGE = 5.5;
/** 底子占几成：再偏科也还是一颗星，哪个角长照样看得出来 */
const STAR_BASE = 0.58;
/** 长到第 m 个月时五个角各多长：大小跟着总数走，长短跟着各项走 */
export function starTips(M: YearModel, m: number): number[] {
  const v = M.attrs.map(a => (M.rings ? grownAt(a, m) : a.v * clamp(m / 12))), all = sum(M.attrs.map(a => a.v)), g = all ? Math.sqrt(clamp(sum(v) / all)) : 0;
  return v.map(x => STAR_BASE * STAR_R * g + reach(M, x, (1 - STAR_BASE) * STAR_R));
}

export type GrowStyle =
  | { kind: 'sea'; ink: Paint; line: Paint; fill: Paint; glow: Paint; soft?: boolean }
  | { kind: 'tv'; pa: string; pb: string; edge: string; core: string; spark: string }
  | { kind: 'red'; edge: string; paper: string; pa: string };

/** 每个月一圈，从里往外；S.growM 是长到第几个月（小数） */
export function growth(c: Ctx, M: YearModel, S: Scene, t: number, st: GrowStyle): void {
  if (S.growA <= 0 || !M.attrs.length) return;
  const at = clamp(S.growM, 0, 12), first = M.firstRing, last = Math.max(first, M.lastRing), n = M.attrs.length;
  const shape = (m: number): Pt[] => M.attrs.map((a, i) => { const r = reach(M, grownAt(a, m), GROW_R); return [Math.cos(axis(i)) * r, Math.sin(axis(i)) * r] as const; });
  c.save();
  c.globalAlpha *= S.growA;
  c.translate(GROW_X, S.gy);
  c.scale(S.gk, S.gk);
  if (st.kind === 'sea') {
    c.strokeStyle = rgba(st.line, 0.16); c.lineWidth = 1;
    for (let i = 0; i < n; i++) { c.beginPath(); c.moveTo(0, 0); c.lineTo(Math.cos(axis(i)) * GROW_R * 1.04, Math.sin(axis(i)) * GROW_R * 1.04); c.stroke(); }
    const cur = shape(at), g = c.createRadialGradient(0, 0, 0, 0, 0, GROW_R);
    g.addColorStop(0, rgba(st.fill, 0.05)); g.addColorStop(1, rgba(st.fill, 0.42));
    poly(c, cur); c.fillStyle = g; c.fill();
    c.lineJoin = 'round';
    for (let m = last - 1; m >= first; m--) { // 里头那些圈：越往外越清楚；最里面那圈单独提亮——就是从它长起来的
      if (m > at) continue;
      poly(c, shape(m));
      if (m === first) { c.fillStyle = rgba(st.ink, 0.2); c.fill(); }
      c.strokeStyle = m === first ? rgba(st.ink, 0.9) : rgba(st.line, 0.2 + 0.36 * (m / 12));
      c.lineWidth = m === first ? 1.5 : 0.9;
      c.stroke();
    }
    poly(c, cur); c.strokeStyle = rgba(st.ink); c.lineWidth = 2.4; c.stroke();
    cur.forEach(([x, y], i) => {
      glow(c, x, y, 24, st.glow, 0.7);
      if (st.soft) { c.fillStyle = rgba(st.ink); disc(c, x, y, 5.4 + 0.5 * Math.sin(t * 1.6 + i)); }
      else spark(c, x, y, 11 + 2 * Math.sin(t * 1.6 + i), rgba(st.ink), 0.26);
    });
  } else if (st.kind === 'tv') { // 一圈一个月，黄橙相间；边转边长，长好了停正
    const from = M.rings ? first - 1 : 0, p = clamp((at - from) / Math.max(1, last - from));
    if (p > 0) {
      let tips = starTips(M, at);
      const big = sum(tips) / n / STAR_R, edge = STAR_EDGE * (0.4 + 0.6 * big);
      c.save();
      c.rotate(-0.7 * Math.pow(1 - p, 2.2));
      c.lineJoin = 'round'; c.fillStyle = c.strokeStyle = st.edge; c.lineWidth = edge * 2;
      c.save(); c.translate(8 * big, 10 * big); fatStar(c, tips); c.fill(); c.stroke(); c.restore(); // 硬影子
      fatStar(c, tips); c.stroke();
      for (let m = last; m >= first; m--) {
        if (at < m - 1) continue;
        // 扣过点数的月份可能比上个月小一点：里圈不许伸到外圈外面去
        const lim = tips;
        tips = starTips(M, Math.min(m, at)).map((x, i) => Math.min(x, lim[i]));
        fatStar(c, tips);
        c.fillStyle = (last - m) % 2 ? st.pb : st.pa;
        c.fill();
      }
      fatStar(c, M.attrs.map(() => 31 * clamp(p * 2.4)), 4); c.lineWidth = 8 * clamp(p * 2.4); c.stroke(); c.fillStyle = st.core; c.fill();
      c.restore();
      const pop = clamp((p - 0.9) * 10);
      if (pop > 0) { // 小闪带一圈黑边：底下一半是蓝天、一半是白云，光有奶油色在云上看不见
        c.lineJoin = 'round'; c.strokeStyle = st.edge; c.lineWidth = 5;
        for (const [a, r, s] of TWINKLES) { const x = Math.cos(a) * STAR_R * r, y = Math.sin(a) * STAR_R * r, q = s * pop * (0.86 + 0.18 * Math.sin(t * 2.6 + a * 3)); spark(c, x, y, q, st.spark, 0.34); c.stroke(); c.fill(); }
      }
    }
  } else { // 五角星：五个尖长短不一；一圈一圈红白相间，最里面那颗是黑的
    const star = (m: number, k: number): Pt[] => {
      const tips = M.attrs.map(a => Math.max(7, reach(M, grownAt(a, m), GROW_R)) * k), inner = (tips.reduce((x, y) => x + y, 0) / n) * 0.46;
      return starPts(tips, inner);
    };
    if (at > 0) {
      for (const [k, col] of [[1.19, st.edge], [1.1, st.paper]] as const) { poly(c, star(at, k)); c.fillStyle = col; c.fill(); }
      for (let m = last; m >= first; m--) {
        if (at < m - 1) continue;
        poly(c, star(Math.min(m, at), 1));
        c.fillStyle = m === first ? st.edge : (m - first) % 2 ? st.pa : st.paper;
        c.fill();
      }
    }
  }
  c.restore();
}
/** 星旁边的小闪：都落在两个角中间的空档里（方向、离多远、多大） */
const TWINKLES: readonly (readonly [number, number, number])[] = [[-1.02, 0.9, 13], [4.17, 0.86, 8], [0.4, 0.98, 9], [2.78, 0.96, 12]];
/** 胖五角星，尖和凹处都磨圆。凹进去的地方跟着两边的尖走：哪个角长，根上也跟着宽一点 */
function fatStar(c: Ctx, tips: readonly number[], round = 1.1 + (9 * sum(tips)) / tips.length / STAR_R): void {
  const avg = sum(tips) / tips.length, p: Pt[] = [];
  tips.forEach((x, i) => {
    const a = axis(i), b = a + TAU / 10, q = 0.54 * (avg / 2 + (x + tips[(i + 1) % tips.length]) / 4);
    p.push([Math.cos(a) * x, Math.sin(a) * x], [Math.cos(b) * q, Math.sin(b) * q]);
  });
  const n = p.length, half = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], from = half(p[n - 1], p[0]);
  c.beginPath(); c.moveTo(from[0], from[1]);
  p.forEach((q, i) => { // 从一条边的中点拐到下一条边的中点；圆角大不过半条边
    const o = p[(i + n - 1) % n], e = p[(i + 1) % n], z = half(q, e), ax = o[0] - q[0], ay = o[1] - q[1], bx = e[0] - q[0], by = e[1] - q[1], la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
    const turn = Math.acos(clamp((ax * bx + ay * by) / (la * lb || 1), -1, 1)) / 2;
    c.arcTo(q[0], q[1], z[0], z[1], Math.min(i % 2 ? round * 1.7 : round, Math.min(la, lb) * 0.46 * Math.tan(turn)));
    c.lineTo(z[0], z[1]);
  });
  c.closePath();
}
/** 第 i 项最后长到哪（往外再推 extra）；坐标是相对圆心的 */
export function growTip(M: YearModel, i: number, extra: number, kind: GrowStyle['kind']): Pt {
  // 星的尖磨圆了要短一截，黑边又补回来一点：看到的尖比算出来的短 7
  const r = (kind === 'tv' ? starTips(M, 12)[i] - 7 : reach(M, M.attrs[i].v, GROW_R) * (kind === 'red' ? 1.19 : 1)) + extra;
  return [Math.cos(axis(i)) * r, Math.sin(axis(i)) * r];
}

export type DialStyle =
  | { kind: 'sea'; ink: Paint; key: Paint; lab: Paint }
  | { kind: 'n'; ink: Paint; lab: Paint }
  | { kind: 'tv'; key: string; hot: string; edge: string; dot: string; lab: Paint }
  | { kind: 'red'; key: string; ink: string; hot: string; lab: Paint };

/** 一天 24 小时，各专心了多久；坐得最稳的那个钟头最亮。r0 = 内圈半径，len = 最长那根 */
export function dial(c: Ctx, M: YearModel, S: Scene, st: DialStyle, r0: number, len: number, labR: number): void {
  if (S.dialA <= 0) return;
  const mx = Math.max(1, ...M.hours), best = M.bestHour ?? M.hours.indexOf(Math.max(...M.hours));
  const long = (v: number) => (v ? 9 + (len * v) / mx : 3);
  c.save();
  c.globalAlpha *= S.dialA;
  c.translate(GROW_X, S.dy);
  c.scale(S.dk, S.dk);
  M.hours.forEach((v, h) => {
    const p = easeIO(clamp(S.dialT * 1.9 - h * 0.037)), q = long(v) * p, top = h === best && v > 0;
    c.save();
    c.rotate((h / 24) * TAU);
    if (st.kind === 'sea') {
      poly(c, [[-2.5, -r0], [6.5, -r0 - 2], [3.5, -r0 - q], [-5.5, -r0 - q + 2]]);
      c.fillStyle = v ? rgba(top ? st.ink : st.key, top ? 1 : 0.42 + 0.5 * (v / mx)) : rgba(st.ink, 0.25);
      c.fill();
    } else if (st.kind === 'n') {
      c.fillStyle = rgba(st.ink, top ? 1 : v ? 0.34 + 0.4 * (v / mx) : 0.2);
      rr(c, -4, -r0 - q, 8, q, 4); c.fill();
    } else if (st.kind === 'tv') {
      const w = 9.5;
      if (v) { c.fillStyle = st.edge; rr(c, -w / 2 - 3, -r0 - q - 3, w + 6, q + 10, 7); c.fill(); }
      c.fillStyle = v ? (top ? st.hot : st.key) : st.dot;
      rr(c, -w / 2, -r0 - q, w, q, 5); c.fill();
    } else if (v) {
      const w = 17;
      poly(c, [[-w / 2, -r0 + 6], [w / 2, -r0 + 6], [w * 0.16 * ((h % 3) - 1), -r0 - q * 1.04 - 3]]);
      c.fillStyle = top ? st.hot : h % 2 ? st.key : st.ink;
      c.fill();
    }
    c.restore();
  });
  c.fillStyle = rgba(st.lab, 0.85); c.font = `800 12px ${SANS_FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const h of [0, 6, 12, 18]) { const a = -Math.PI / 2 + (h / 24) * TAU, r = r0 + long(M.hours[h]) + labR; c.fillText(String(h), Math.cos(a) * r, Math.sin(a) * r); }
  c.restore();
}

export interface LampStyle { lamp: Paint; la: Paint; lb: Paint; dead: Paint; wood: Paint }
/** 每盏灯放在哪：离岸的横位、往下多少、多大 */
const LAMPS: readonly (readonly [number, number, number])[] = [[62, 30, 0.82], [142, 62, 1.02], [236, 34, 0.86], [318, 74, 1.12], [196, 118, 1.3], [352, 22, 0.66]];
export const LAMP_MAX = LAMPS.length;
/** 水灯：等到的事一件一盏；还在等的那件也有一盏，没点亮 */
export function lamps(c: Ctx, S: Scene, t: number, hy: number, lit: number, waiting: boolean, st: LampStyle): void {
  if (S.lampA <= 0) return;
  const on = Math.min(lit, waiting ? LAMP_MAX - 1 : LAMP_MAX), n = on + (waiting ? 1 : 0);
  // 灯少的时候往中间放，别都挤在左边
  const pick = n >= 5 ? [0, 1, 2, 3, 4, 5] : n === 4 ? [1, 2, 3, 0] : n === 3 ? [1, 3, 2] : n === 2 ? [1, 3] : [4];
  c.save();
  c.globalAlpha *= S.lampA;
  for (let i = 0; i < n; i++) {
    const [x, y0, k0] = LAMPS[pick[i]], k = k0 * (0.4 + 0.6 * S.lampK), dy = y0 * S.lampK, bright = i < on, p = clamp(S.lampT * 1.6 - i * 0.12);
    if (p <= 0) continue;
    const e = 1 - Math.pow(1 - p, 3), w = 23 * k, h = 27 * k;
    c.save();
    c.translate(x + (1 - e) * 260 + Math.sin(t * 0.5 + i) * 5, hy + dy + Math.sin(t * 1.1 + i * 1.7) * 2.2);
    c.rotate(Math.sin(t * 0.9 + i) * 0.03);
    if (bright) {
      glow(c, 0, -h * 0.5, 62 * k, st.lamp, 0.55);
      for (let y = 4; y < 46 * k; y += 4) { const ww = w * (0.8 + 0.2 * Math.sin(y + t * 3)); c.fillStyle = rgba(st.lamp, 0.34 * (1 - y / (46 * k))); c.fillRect(-ww / 2 + Math.sin(y * 0.5 + t * 2.4) * 2, y, ww, 2.6); }
    }
    const lg = c.createLinearGradient(0, -h, 0, 0);
    lg.addColorStop(0, bright ? rgba(st.la) : rgba(st.dead, 0.5)); lg.addColorStop(1, bright ? rgba(st.lb) : rgba(st.dead, 0.28));
    c.fillStyle = lg;
    poly(c, [[-w * 0.38, -h], [w * 0.38, -h], [w * 0.5, 0], [-w * 0.5, 0]]); c.fill();
    c.fillStyle = rgba(st.wood); c.fillRect(-w * 0.62, -1, w * 1.24, 3.4 * k);
    c.restore();
  }
  c.restore();
}
