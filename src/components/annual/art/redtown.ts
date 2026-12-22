/** 剪影的城（第 38 批 bb，红色皮肤）：十二块黑纸板，窗子是白的，屋顶斜着剪 */
import type { YearModel } from './model';
import { type Ctx, type View, W, glow, mix, poly, rgba, rng } from './kit';
import type { Scene } from './scene';
import { type House, type Town, type Win, litOf, sunkOf, thread, townSpan } from './town';

const ROOFS = ['tank', 'mast', 'slope', 'box', 'flat'];
const TOP_H: Record<string, number> = { tank: 11, mast: 22, slope: 14, box: 9, flat: 5 };
export const redTop = (b: House): number => TOP_H[b.top] ?? 5;

export function makeRedTown(M: YearModel): Town {
  const x0 = 13, gap = 3.2, bw = (W - 26 - gap * 11) / 12, r = rng(99), max = Math.max(1, ...M.rec), bs: House[] = [], ws: Win[] = [];
  let idx = 0;
  for (let m = 0; m < 12; m++) {
    const h = 84 + (M.rec[m] / max) * 92, x = x0 + m * (bw + gap), pad = 2.9, gw = 1.7, ww = (bw - pad * 2 - gw * 3) / 4, pitch = (h - 15) / 8, wh = Math.min(pitch - 2.2, 9.5);
    bs.push({ m, x, w: bw, h, cols: 4, rows: 8, pitch, top: ROOFS[Math.floor(r() * 5)], win: 'sq', wall: 0, cx: x + bw / 2, k: r(), side: 1, sd: 0 });
    for (let d = 0; d < M.dim[m]; d++) {
      const row = Math.floor(d / 4), c0 = d % 4, col = row % 2 ? 3 - c0 : c0, line = m % 2 === 0 ? 7 - row : row;
      const wx = x + pad + col * (ww + gw), wy = -h + 9 + line * pitch, day = M.days[idx];
      ws.push({ i: idx, m, d: d + 1, x: wx, y: wy, w: ww, h: wh, cx: wx + ww / 2, cy: wy + wh / 2, on: day.on, lv: day.lv, k: r(), shape: 'sq' });
      idx++;
    }
  }
  const sa = M.streak?.a ?? -1, sb = M.streak?.b ?? -2;
  return { bs, ws, order: bs, sa, sb, streak: ws.filter(w => w.i >= sa && w.i <= sb), night: M.night === null ? null : ws[M.night] };
}
/** 两头再剪几块矮的，接到画面边上 */
const SIDES = (() => { const r = rng(43), a: Array<readonly [number, number, number, number]> = []; for (let i = 0; i < 26; i++) { const w = 20 + r() * 16, h = 40 + r() * 62, j = (r() - 0.5) * 9; a.push([10 - 3.2 - (i + 1) * 31, w, h, j], [W - 10 + 3.2 + i * 31, w, h, -j]); } return a; })();

export interface RedTownPal { body: string; side: string; off: string; on: string; hot: string; thread: string; halo: string }
export function drawRedTown(c: Ctx, T: Town, S: Scene, P: RedTownPal, V: View): void {
  const [x0, x1] = townSpan(V, S), sunk = sunkOf(T, S.rise, 1.2, 28);
  c.save();
  c.beginPath(); c.rect(x0, -460, x1 - x0, 461); c.clip();
  c.fillStyle = P.side;
  for (const [x, w, h, j] of SIDES) { if (x + w < x0 || x > x1) continue; poly(c, [[x, 1], [x, -h + j], [x + w, -h - j], [x + w, 1]]); c.fill(); }
  c.fillStyle = P.body;
  for (const b of T.bs) {
    const j = (b.k - 0.5) * 9, y = -b.h;
    c.save();
    if (sunk) c.translate(0, sunk[b.m]);
    poly(c, [[b.x - 0.6, 1], [b.x - 0.4, y + j], [b.x + b.w + 0.6, y - j], [b.x + b.w + 0.4, 1]]); c.fill();
    if (b.top === 'tank') c.fillRect(b.cx - 5, y - 6, 9, 9);
    if (b.top === 'mast') { c.fillRect(b.cx + 4, y - 17, 1.3, 20); c.fillRect(b.cx + 1, y - 12, 7, 1.1); }
    if (b.top === 'slope') { poly(c, [[b.x, y + 3], [b.x + b.w, y - 9], [b.x + b.w, y + 3]]); c.fill(); }
    if (b.top === 'box') c.fillRect(b.x + 3, y - 4, b.w * 0.45, 8);
    c.restore();
  }
  let cm = -1;
  c.save();
  for (const w of T.ws) {
    if (sunk && w.m !== cm) { cm = w.m; c.restore(); c.save(); c.translate(0, sunk[cm]); }
    const { a, fresh, inS, isN } = litOf(T, w, S, 0.86);
    if (a <= 0.02) { c.fillStyle = P.off; c.fillRect(w.x, w.y, w.w, w.h); continue; }
    if (fresh > 0.05) glow(c, w.cx, w.cy, 5 + 9 * fresh, P.halo, 0.75);
    else if (isN && S.glow > 0) glow(c, w.cx, w.cy, 26 * S.glow, P.halo, 0.75);
    c.fillStyle = rgba(fresh > 0 ? mix(P.on, P.hot, fresh) : inS && S.dim > 0 ? mix(P.on, P.hot, S.dim) : P.on, a);
    c.fillRect(w.x, w.y, w.w, w.h);
  }
  c.restore();
  c.restore();
  thread(c, T, S.th, S.tha, { col: P.thread, glow: 'rgba(0,0,0,0)', w: 2.6, gw: 0.1 });
}
