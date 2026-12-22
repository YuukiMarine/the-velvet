/**
 * 红：预告状 → 号外 → 证物（第 38 批 bb）。黑红白三块硬板，换页是一刀。
 * S.ch 是哪一版：card 预告状 / town 剪影城 / star 五角星 / burst 放射 / desk 桌面 / red 雨夜 / black 黑板 / paper 信。
 */
import type { YearModel } from './model';
import { type Ctx, type Pt, type View, BLACK_FONT, SANS_FONT, TAU, W, clamp, disc, easeIO, lerp, mix, poly, rgba, rng, slab, starPts } from './kit';
import type { Scene } from './scene';
import { type RedTownPal, drawRedTown, makeRedTown } from './redtown';
import { dial, growth } from './figures';
import type { Painter, PaintCtx } from './painter';

const R = '#c00008', RB = '#e4000c', RD = '#8b0004', K = '#070707', P = '#f0e9df', WH = '#f8f8f6';
/** 剪报字块：每个字一块，底色轮着来 */
const TILE: readonly (readonly [string, string])[] = [[WH, K], [K, WH], [R, WH], ['#7d776c', K], [P, R]];

/** 一片网点。手机上贴着屏幕边的那一头，宽屏上也接到屏幕边，不然就成了浮在中间的一块方的 */
function dots(c: Ctx, V: View, x: number, y: number, w: number, h: number, gap: number, r: number, col: string): void {
  const x1 = x + w >= W - 12 ? Math.max(x + w, V.R + gap) : x + w, x0 = x <= 8 ? x - Math.ceil(Math.max(0, x - V.L) / gap) * gap : x;
  c.fillStyle = col;
  c.beginPath();
  for (let i = 0; i * gap < h; i++) {
    const q = r * (0.35 + 0.65 * (1 - (i * gap) / h)), oy = y + i * gap;
    for (let ox = x0 + (i % 2 ? gap / 2 : 0); ox < x1; ox += gap) { c.moveTo(ox + q, oy); c.arc(ox, oy, q, 0, TAU); }
  }
  c.fill();
}
function star(c: Ctx, x: number, y: number, r: number, rot: number, fill: string | null, line?: string, lw = 0): void {
  c.save(); c.translate(x, y); c.rotate(rot);
  poly(c, starPts([r, r, r, r, r], r * 0.42));
  if (line) { c.lineJoin = 'miter'; c.lineWidth = lw * 2; c.strokeStyle = line; c.stroke(); }
  if (fill) { c.fillStyle = fill; c.fill(); }
  c.restore();
}
export function tile(c: Ctx, ch: string, x: number, y: number, w: number, h: number, k: number, rot: number, p = 1): void {
  if (p <= 0) return;
  const [bg, fg] = TILE[k % 5], j = rng(ch.charCodeAt(0) * 131 + k * 7 + 3), q = () => (j() - 0.5) * 7, s = 1 + (1 - p) * 1.2;
  c.save();
  c.translate(x + w / 2, y + h / 2); c.rotate(rot + (1 - p) * -0.7); c.scale(s, s); c.globalAlpha *= clamp(p * 3);
  const pts: Pt[] = [[-w / 2 + q(), -h / 2 + q()], [w / 2 + q(), -h / 2 + q()], [w / 2 + q(), h / 2 + q()], [-w / 2 + q(), h / 2 + q()]];
  slab(c, pts.map(([a, b]) => [a + 6, b + 7] as const), 'rgba(0,0,0,.55)');
  slab(c, pts, bg);
  if (bg === K) { c.strokeStyle = WH; c.lineWidth = 3; c.stroke(); }
  c.fillStyle = fg; c.font = `900 ${h * 0.86}px ${BLACK_FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(ch, 0, h * 0.035);
  c.restore();
}

export function redPainter(M: YearModel): Painter {
  const city = makeRedTown(M), year = String(M.year).split('');

  /** 一道斜着的硬边：a、b 是它在 390 宽版面左右两边（各出去 20）的高度，宽屏顺着原来的斜度接出去 */
  const edge = (V: View, a: number, b: number): readonly [Pt, Pt] => { const y = (x: number) => a + ((b - a) * (x + 20)) / (W + 40), l = V.L - 20, r = V.R + 20; return [[l, y(l)], [r, y(r)]]; };
  const above = (c: Ctx, V: View, a: number, b: number, col: string) => { const [p, q] = edge(V, a, b); slab(c, [[p[0], V.T - 10], [q[0], V.T - 10], q, p], col); };
  const below = (c: Ctx, V: View, a: number, b: number, col: string) => { const [p, q] = edge(V, a, b); slab(c, [p, q, [q[0], V.B + 20], [p[0], V.B + 20]], col); };
  const strip = (c: Ctx, V: View, a: number, b: number, thick: number, col: string) => { const [p, q] = edge(V, a, b); slab(c, [p, q, [q[0], q[1] + thick], [p[0], p[1] + thick]], col); };

  function draw({ c, S, t, V }: PaintCtx): void {
    const w = V.R - V.L, h = V.B - V.T, dk = V.dk, e = S.x1;
    const fill = (col: string) => { c.fillStyle = col; c.fillRect(V.L, V.T, w, h); };
    switch (S.ch) {
      case 'town': town(c, S, V); break;
      case 'star':
        fill(P); dots(c, V, 230, 60, 180, 240, 12, 3.6, 'rgba(192,0,8,.22)');
        above(c, V, 218, 128, K);
        below(c, V, lerp(V.B + 100, 588 + dk * 0.75, e), lerp(V.B + 20, 532 + dk * 0.75, e), R);
        below(c, V, lerp(V.B + 108, 596 + dk * 0.75, e), lerp(V.B + 28, 540 + dk * 0.75, e), K);
        break;
      case 'burst': {
        fill(R);
        const far = Math.max(900, w), q = far * 0.0606;
        c.save(); c.translate(195, S.ry); c.rotate(t * 0.03);
        for (let i = 0; i < 18; i++) { c.rotate(TAU / 18); slab(c, [[0, 0], [-q, -far], [q, -far]], i % 2 ? RD : R); }
        c.restore();
        below(c, V, 566 + dk * 0.7, 540 + dk * 0.7, K); above(c, V, 214, 150, K);
        dots(c, V, 260, 640 + dk * 0.8, 150, 210, 11, 2.8, 'rgba(248,248,246,.14)');
        if (S.dialA > 0) { c.fillStyle = K; c.beginPath(); for (let i = 0; i < 48; i++) { const a = (i / 48) * TAU, r = (i % 2 ? 88 : 79) * S.dk; c.lineTo(195 + Math.cos(a) * r, S.dy + Math.sin(a) * r); } c.closePath(); c.fill(); }
        break;
      }
      case 'desk': {
        fill(K);
        const r = V.R + 20, l = V.L - 20;
        slab(c, [[r, 300 - (240 * (r - 150)) / 260], [r, 300 + (220 * (r - 150)) / 260], [150, 300]], R);
        slab(c, [[l, 520 + dk * 0.7 + (l + 20) * 1.15], [l, V.B + 20], [280, V.B + 20]], RD);
        dots(c, V, 0, 90, 140, 190, 11, 2.8, 'rgba(248,248,246,.16)'); dots(c, V, 250, 620 + dk * 0.7, 150, 220, 11, 3, 'rgba(192,0,8,.6)');
        break;
      }
      case 'red': fill(R); above(c, V, 250, 176, K); below(c, V, 700 + dk * 0.9, 640 + dk * 0.9, K); dots(c, V, 230, 250, 190, 230, 12, 3.6, 'rgba(0,0,0,.26)'); break;
      case 'black': {
        fill(K);
        const r = V.R + 20;
        slab(c, [[250, V.T - 10], [r, V.T - 10], [r, 170 + ((r - 286) * 80) / 124], [286, 170]], RD);
        dots(c, V, 6, 620 + dk * 0.8, 190, 210, 11, 2.8, 'rgba(248,248,246,.13)');
        break;
      }
      case 'paper':
        fill(P); above(c, V, 262, 196, R); strip(c, V, 262, 196, 11, K); dots(c, V, 0, 560 + dk * 0.6, 400, 290, 13, 3.8, 'rgba(192,0,8,.15)');
        star(c, 338, 108, 46, 0.22 + Math.sin(t * 0.6) * 0.06, K); star(c, 338, 108, 31, 0.22 + Math.sin(t * 0.6) * 0.06, WH);
        break;
      default: { // 预告状
        fill(R); dots(c, V, 210, 0, 200, 210, 11, 3.4, 'rgba(0,0,0,.34)');
        above(c, V, lerp(-120, 330 + dk * 0.2, e), lerp(-200, 236 + dk * 0.2, e), K);
        below(c, V, lerp(V.B + 300, 560 + dk * 0.7, e), lerp(V.B + 200, 486 + dk * 0.7, e), K);
        dots(c, V, -4, 640 + dk * 0.8, 170, 210, 11, 2.6, 'rgba(248,248,246,.16)');
        star(c, 330, 474 + dk * (dk < 0 ? 0.38 : 0.6), 30 + 3 * Math.sin(t * 2), -0.2 + Math.sin(t * 0.7) * 0.1, WH, K, 6);
        ([[14, 330, 88, 132, 0, -0.06], [106, 316, 84, 138, 1, 0.05], [196, 330, 86, 130, 4, -0.03], [288, 312, 90, 142, 2, 0.06]] as const)
          .forEach(([x, y, tw, th, k, rot], i) => tile(c, year[i], x, y + dk * 0.35 + Math.sin(t * 1.3 + i) * 1.6, tw, th, k, rot, S[`d${i}` as 'd0']));
      }
    }
    if (S.rain > 0) {
      const r = rng(31), n = Math.round(120 * Math.min(2.4, w / W));
      c.lineCap = 'butt';
      for (let i = 0; i < n; i++) {
        const sp = 900 + r() * 700, x0 = V.L + r() * (w + 420), y0 = r() * h, l = 34 + r() * 80, y = V.T + ((y0 + t * sp) % (h + 160)) - 60, x = x0 - y * 0.42;
        c.strokeStyle = i % 6 === 0 ? `rgba(255,40,40,${0.8 * S.rain})` : `rgba(248,248,246,${(0.14 + 0.4 * r()) * S.rain})`; c.lineWidth = 1 + r() * 1.8;
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + l * 0.42, y - l); c.stroke();
      }
    }
    if (S.snow > 0) { // 碎纸片当雪
      const r = rng(37), n = Math.round(60 * Math.min(2.4, w / W));
      for (let i = 0; i < n; i++) { const x0 = r() * w, y0 = r() * h, q = 4 + r() * 6, y = V.T + ((y0 + t * (46 + q * 9)) % (h + 40)) - 20; c.save(); c.translate(V.L + ((x0 + Math.sin(t + i) * 22 + w) % w), y); c.rotate(t * (0.6 + r()) + i); c.fillStyle = rgba(i % 5 ? WH : RB, 0.85 * S.snow); c.fillRect(-q / 2, -q / 3, q, q * 0.66); c.restore(); }
    }
    growth(c, M, S, t, { kind: 'red', pa: R, edge: K, paper: WH });
    dial(c, M, S, { kind: 'red', key: K, ink: P, hot: WH, lab: WH }, 84, 92, 16);
  }

  const palOf = (m: number): RedTownPal => ({ body: m > 0.5 ? '#0c0c0c' : K, side: m > 0.5 ? '#101010' : 'rgba(7,7,7,.72)', off: m > 0.5 ? 'rgba(240,233,223,.07)' : 'rgba(240,233,223,.12)', on: P, hot: '#ffffff', thread: RB, halo: m > 0.5 ? '#ff3a30' : '#ffffff' });
  function town(c: Ctx, S: Scene, V: View): void {
    const m = S.mid, base = S.sy - S.tcy * S.tz, N = city.night, nx = N ? S.sx + (N.cx - S.tcx) * S.tz : 0, ny = N ? S.sy + (N.cy - S.tcy) * S.tz : 0;
    c.fillStyle = rgba(mix(R, '#050505', m)); c.fillRect(V.L, V.T, V.R - V.L, V.B - V.T);
    if (m < 1) { c.save(); c.globalAlpha = 1 - m; above(c, V, 178, 92, RD); c.fillStyle = RB; disc(c, 262, base - 150, 138); dots(c, V, 150, base - 270, 230, 230, 12, 3.4, 'rgba(0,0,0,.22)'); c.restore(); }
    if (m > 0) {
      c.save();
      c.globalAlpha = m;
      const r = V.R + 20;
      slab(c, [[236, V.T - 10], [r, V.T - 10], [r, 120 + ((r - 300) * 76) / 110], [300, 120]], RD);
      dots(c, V, 0, 240, 160, 170, 11, 2.4, 'rgba(248,248,246,.12)');
      if (N) { // 从那扇窗射出去的两道光，要一直射到屏幕外面
        const a = Math.max(1, (r - nx) / 230), b = Math.max(1, (nx - V.L + 20) / 230);
        c.globalAlpha = m * S.night1 * 0.9;
        slab(c, [[nx, ny], [nx + 230 * a, ny - 190 * a], [nx + 290 * a, ny - 90 * a]], 'rgba(192,0,8,.5)');
        slab(c, [[nx, ny], [nx - 260 * b, ny + 50 * b], [nx - 230 * b, ny + 130 * b]], 'rgba(192,0,8,.32)');
      }
      c.restore();
    }
    c.save();
    c.translate(S.sx, S.sy); c.scale(S.tz, S.tz); c.translate(-S.tcx, -S.tcy);
    drawRedTown(c, city, S, palOf(m), V);
    c.restore();
    c.fillStyle = K; c.fillRect(V.L, base, V.R - V.L, Math.max(0, V.B - base) + 20);
    slab(c, [[V.L - 20, base], [V.R + 20, base - 5], [V.R + 20, base + 1], [V.L - 20, base + 3]], m > 0.5 ? RD : P);
    if (S.night1 > 0 && N) { // 那扇窗外面套一个框
      const k = 1 + 1.8 * (1 - S.night1), x = S.sx + (N.x - S.tcx) * S.tz, y = S.sy + (N.y - S.tcy) * S.tz;
      c.save(); c.globalAlpha = S.night1; c.strokeStyle = WH; c.lineWidth = 2.4; c.strokeRect(x - 5 * k, y - 5 * k, N.w * S.tz + 10 * k, N.h * S.tz + 10 * k); c.restore();
    }
    if (S.mlabel > 0) {
      c.save();
      c.globalAlpha = S.mlabel; c.fillStyle = WH; c.font = `900 11px ${SANS_FONT}`; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
      for (const b of city.bs) c.fillText(String(b.m + 1), S.sx + (b.cx - S.tcx) * S.tz, base + 18);
      c.restore();
    }
  }

  /** 换页：白是一道窄边，红一刀，最后由黑盖住（不整屏打白），中间一颗星 */
  function over(c: Ctx, p: number, V: View): void {
    const cx = (V.L + V.R) / 2, cy = (V.T + V.B) / 2, D = Math.max(V.R - V.L, W), H = V.B - V.T;
    ([[WH, 0, -0.32, 120], [R, 0.05, 0.26, 0], [K, 0.13, -0.2, 0]] as const).forEach(([col, d, tilt, thin], i) => {
      const q = clamp((p - d) / 0.87);
      if (q <= 0 || q >= 1) return;
      const e = q < 0.5 ? 1 - Math.pow(1 - q * 2, 4) : 1, o = q > 0.5 ? Math.pow((q - 0.5) * 2, 3) : 0, L = thin || D * 1.7 + H * 0.2;
      const x0 = thin ? lerp(-D - 200, D + 200, easeIO(q)) : i % 2 === 0 ? lerp(-L - D / 2 - 200, -L / 2 - 60, e) + o * (L + D) : lerp(D / 2 + 200, -L / 2 - 60, e) - o * (L + D);
      c.save();
      c.translate(cx, cy); c.rotate(tilt);
      slab(c, [[x0, -H], [x0 + L + 120, -H], [x0 + L + 60, 0], [x0 + L + 130, H], [x0 - 40, H], [x0 + 30, 0]], col);
      c.restore();
    });
    const s = clamp((p - 0.3) / 0.42);
    if (s > 0 && s < 1) { star(c, cx, cy, 54 + s * 560, s * 1.1, null, R, 26 * (1 - s) + 3); star(c, cx, cy, 30 + s * 380, s * 1.1, null, WH, 9 * (1 - s) + 1.5); }
  }
  return { draw, over, town: city };
}
