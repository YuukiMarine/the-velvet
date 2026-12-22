/**
 * 黄：午夜电视（第 38 批 bb）。关了灯的房间 → 钻进屏幕 → 一个频道一个频道地放。
 * S.ch 是正在放的那一台：room 房间 / town 老街 / cloud 天空 / rays 放射线 / replay 回放 / leader 老片头 / weather 天气 / vhs 录像带。
 */
import type { YearModel } from './model';
import { type Ctx, type Paint, type View, BLACK_FONT, SANS_FONT, TAU, W, clamp, disc, glow, mix, rgba, rng, rr, slab, spark } from './kit';
import type { Scene } from './scene';
import { drawStreet, makeStreet, streetPal, type StreetPal } from './street';
import { dial, growth } from './figures';
import type { Painter, PaintCtx } from './painter';

const K = '#131313', YL = '#ffd900', OR = '#f9a11b', CR = '#fff6d0', BL = '#1b66d9';

/** 雪花：四小张随机点，平铺着轮流放 */
let grains: HTMLCanvasElement[] | null = null;
function makeGrains(): HTMLCanvasElement[] {
  return [0, 1, 2, 3].map(s => {
    const n = document.createElement('canvas');
    n.width = n.height = 128;
    const g = n.getContext('2d')!, im = g.createImageData(128, 128), r = rng(91 + s * 17);
    for (let i = 0; i < im.data.length; i += 4) { const v = r() < 0.5 ? r() * 60 : 120 + r() * 135; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
    g.putImageData(im, 0, 0);
    return n;
  });
}
function snow(c: Ctx, t: number, a: number, x: number, y: number, w: number, h: number, k = 1): void {
  if (a <= 0) return;
  const f = Math.floor(t * 18), n = (grains ??= makeGrains())[f % 4], s = 128 * k;
  c.save();
  c.globalAlpha *= a;
  c.beginPath(); c.rect(x, y, w, h); c.clip();
  c.imageSmoothingEnabled = false;
  for (let yy = y - ((f * 37) % 60); yy < y + h; yy += s) for (let xx = x - ((f * 53) % 60); xx < x + w; xx += s) c.drawImage(n, xx, yy, s, s);
  c.restore();
}
function scan(c: Ctx, a: number, x: number, y: number, w: number, h: number): void { c.fillStyle = `rgba(0,0,0,${a})`; for (let i = y; i < y + h; i += 3) c.fillRect(x, i, w, 1); }
function flower(c: Ctx, x: number, y: number, r: number, rot: number, col: string, core: string): void {
  c.save(); c.translate(x, y); c.rotate(rot); c.fillStyle = col;
  for (let i = 0; i < 6; i++) { c.rotate(TAU / 6); c.beginPath(); c.ellipse(0, -r * 0.62, r * 0.25, r * 0.4, 0, 0, TAU); c.fill(); }
  c.fillStyle = core; disc(c, 0, 0, r * 0.3);
  c.restore();
}
function rays(c: Ctx, x: number, y: number, rot: number, n: number, col: string, R: number): void {
  c.save(); c.translate(x, y); c.rotate(rot);
  const q = R * Math.tan(TAU / n / 4);
  for (let i = 0; i < n; i++) { c.rotate(TAU / n); slab(c, [[0, 0], [-q, -R], [q, -R]], col); }
  c.restore();
}
function bars(c: Ctx, x: number, y: number, w: number, h: number): void {
  ['#fff6d0', '#ffd900', '#36c0d8', '#4fae4a', '#e0508e', '#d8391f', '#1b66d9'].forEach((k, i) => { c.fillStyle = k; c.fillRect(x + (w * i) / 7, y, w / 7 + 0.6, h * 0.72); });
  c.fillStyle = K; c.fillRect(x, y + h * 0.72, w, h * 0.28);
  c.fillStyle = CR; c.fillRect(x + w * 0.16, y + h * 0.72, w * 0.18, h * 0.28);
  c.fillStyle = BL; c.fillRect(x, y + h * 0.72, w * 0.16, h * 0.28);
}

export function tvPainter(M: YearModel, sky: HTMLImageElement | null): Painter {
  const street = makeStreet(M), year = String(M.year).split('');
  let pal: { m: number; P: StreetPal } | null = null;

  function draw({ c, S, t, V }: PaintCtx): void {
    const w = V.R - V.L, h = V.B - V.T, far = Math.max(900, w);
    const fill = (col: string) => { c.fillStyle = col; c.fillRect(V.L, V.T, w, h); };
    switch (S.ch) {
      case 'town': town(c, S, t, V); break;
      case 'cloud': {
        fill('#2f86ea');
        const iw = sky?.naturalWidth ?? 0, ih = sky?.naturalHeight ?? 0;
        if (sky && iw && ih) { // 只画看得见的那一块：整张贴上去在旧手机上太费
          const s = Math.max((w + 130) / iw, (h * 1.12) / ih), sw = w / s, sh = h / s, x = (iw - sw) / 2 - (Math.sin(t * 0.05) * 60) / s, y = clamp((ih - sh) / 2 - S.skyUp / s, 0, ih - sh);
          c.drawImage(sky, clamp(x, 0, iw - sw), y, sw, sh, V.L, V.T, w, h);
        }
        if (S.sunA > 0) { c.globalAlpha = S.sunA; flower(c, 330, 96, 60, t * 0.12, CR, OR); c.globalAlpha = 1; }
        break;
      }
      case 'rays': fill(YL); rays(c, 195, S.ry, t * 0.045, 16, 'rgba(249,161,27,.34)', far); flower(c, 366, V.B - 32, 62, -t * 0.1, 'rgba(255,246,208,.62)', OR); flower(c, 376, 176, 40, t * 0.14, 'rgba(255,246,208,.62)', OR); break;
      case 'replay': {
        fill(OR);
        const o = (t * 14) % 78, slope = (300 * h) / 844;
        for (let x = V.L - 78; x < V.R + slope + 78; x += 78) slab(c, [[x + o, V.T], [x + 39 + o, V.T], [x + 39 + o - slope, V.B], [x + o - slope, V.B]], YL);
        break;
      }
      case 'leader': leader(c, S, t, V); break;
      case 'weather': weather(c, S, t, V); break;
      case 'vhs': {
        const g = c.createLinearGradient(0, V.T, 0, V.B);
        g.addColorStop(0, '#221a0c'); g.addColorStop(1, '#0c0904');
        c.fillStyle = g; c.fillRect(V.L, V.T, w, h);
        snow(c, t, 0.05 + 0.3 * S.x1, V.L, V.T, w, h);
        if (S.x1 > 0.02) for (let i = 0; i < 5; i++) { const y = V.T + ((t * 420 + i * 190) % (h + 80)) - 40; c.fillStyle = `rgba(255,246,208,${0.16 * S.x1})`; c.fillRect(V.L, y, w, 9); c.fillStyle = `rgba(0,0,0,${0.35 * S.x1})`; c.fillRect(V.L, y + 9, w, 4); }
        scan(c, 0.16, V.L, V.T, w, h);
        break;
      }
      default: room(c, S, t, V);
    }
    growth(c, M, S, t, { kind: 'tv', pa: YL, pb: OR, edge: K, core: '#e0461f', spark: CR });
    if (S.dialA > 0) { c.save(); c.translate(195, S.dy); c.scale(S.dk, S.dk); c.fillStyle = K; disc(c, 0, 0, 84); c.fillStyle = CR; disc(c, 0, 0, 76); c.restore(); }
    dial(c, M, S, { kind: 'tv', key: OR, hot: '#e0461f', edge: K, dot: 'rgba(19,19,19,.3)', lab: K }, 92, 60, 19);
  }

  /** 关了灯的房间，一台电视；tvz = 1 时屏幕铺满 */
  function room(c: Ctx, S: Scene, t: number, V: View): void {
    const g = c.createRadialGradient(195, S.tvc - 10, 20, 195, S.tvc - 10, Math.max(560, (V.R - V.L) * 0.6));
    g.addColorStop(0, '#42350f'); g.addColorStop(0.5, '#1f180a'); g.addColorStop(1, '#0f0b04');
    c.fillStyle = g; c.fillRect(V.L, V.T, V.R - V.L, V.B - V.T);
    [340, 270, 200].forEach((r, i) => { c.strokeStyle = `rgba(249,161,27,${0.06 + 0.03 * i})`; c.lineWidth = 34; c.beginPath(); c.arc(195, S.tvc, r + Math.sin(t * 0.6 + i) * 4, 0, TAU); c.stroke(); });
    const grow = Math.max(3.6, ((V.R - V.L) / W) * 3.6), k = Math.pow(S.tvz, 2.2) * grow + S.tvk, tw = 330, th = 268, iw = tw - 28, ih = th - 28;
    c.save();
    c.translate(195, S.tvc); c.scale(k, k); c.translate(0, S.tvy);
    // 天线、光晕、外壳
    c.strokeStyle = CR; c.lineCap = 'round'; c.lineWidth = 6;
    c.beginPath(); c.moveTo(-6, -th / 2); c.lineTo(-52, -th / 2 - 44); c.moveTo(8, -th / 2); c.lineTo(40, -th / 2 - 48); c.stroke();
    c.fillStyle = YL; disc(c, -52, -th / 2 - 44, 8); disc(c, 40, -th / 2 - 48, 8);
    glow(c, 0, 0, 300, [255, 217, 80], 0.35 * S.tvon);
    c.fillStyle = CR; rr(c, -tw / 2, -th / 2, tw, th, 46); c.fill(); c.fillRect(-90, th / 2 - 4, 26, 20); c.fillRect(64, th / 2 - 4, 26, 20);
    c.save();
    rr(c, -iw / 2, -ih / 2, iw, ih, 34); c.clip();
    c.fillStyle = '#0b0905'; c.fillRect(-iw / 2, -ih / 2, iw, ih);
    const on = S.tvon;
    if (on > 0) {
      c.save();
      c.scale(clamp(on * 2.4), on < 0.5 ? 0.012 : clamp((on - 0.5) * 2, 0.012, 1));
      bars(c, -iw / 2, -ih / 2, iw, ih);
      snow(c, t, 0.75 * clamp(1 - S.tvp * 1.6), -iw / 2, -ih / 2, iw, ih);
      if (on < 0.98) { c.fillStyle = `rgba(255,255,255,${1 - on})`; c.fillRect(-iw / 2, -ih / 2, iw, ih); }
      c.restore();
    }
    if (S.tvp > 0) {
      c.save();
      c.globalAlpha *= clamp(S.tvp);
      c.fillStyle = YL; c.fillRect(-iw / 2, -ih / 2, iw, ih);
      rays(c, 0, 10, t * 0.05, 14, 'rgba(249,161,27,.42)', 300);
      c.restore();
      c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.font = `900 112px ${BLACK_FONT}`;
      year.forEach((d, i) => {
        const p = S[`d${i}` as 'd0'];
        if (p <= 0) return;
        c.save();
        c.translate(-99 + i * 66, 48); c.scale(p, p); c.rotate((i % 2 ? 1 : -1) * 0.035);
        c.fillStyle = CR; c.fillText(d, 5, 5); c.fillStyle = K; c.fillText(d, 0, 0);
        c.restore();
      });
    }
    scan(c, 0.09, -iw / 2, -ih / 2, iw, ih);
    c.restore();
    c.restore();
  }

  /** 傍晚的街；mid = 1 时整个入夜 */
  function town(c: Ctx, S: Scene, t: number, V: View): void {
    const m = S.mid, base = S.sy - S.tcy * S.tz, w = V.R - V.L;
    const cols = [[YL, '#0d0b1e'], ['#ffc81a', '#15122c'], [OR, '#1d1838'], ['#f58a16', '#262048']].map(([a, b]) => mix(a, b, m));
    const cx = 236, cy = Math.min(V.B, base) - 60;
    c.fillStyle = rgba(cols[0]); c.fillRect(V.L, V.T, w, V.B - V.T);
    [430, 330, 236].forEach((r, i) => { c.fillStyle = rgba(cols[i + 1]); disc(c, cx, cy, r + Math.sin(t * 0.7 + i) * 5); });
    if (m < 1) { c.globalAlpha = 1 - m; c.fillStyle = CR; disc(c, cx, cy - 10, 112); c.globalAlpha = 1; }
    if (m > 0) {
      c.globalAlpha = m;
      c.fillStyle = CR; disc(c, 322, 118, 34); c.fillStyle = rgba(cols[0]); disc(c, 308, 108, 30);
      ([[352, 262, 9], [98, 70, 5], [230, 90, 6], [366, 318, 5], [250, 352, 5], [306, 338, 4], [-120, 160, 7], [-260, 280, 5], [520, 180, 6], [640, 90, 8]] as const).forEach(([x, y, r], i) => spark(c, x, y, r * (0.8 + 0.2 * Math.sin(t * 2 + i)), YL));
      c.globalAlpha = 1;
    }
    if (!pal || pal.m !== m) pal = { m, P: streetPal(m) };
    c.save();
    c.translate(S.sx, S.sy); c.scale(S.tz, S.tz); c.translate(-S.tcx, -S.tcy);
    drawStreet(c, street, M, S, t, pal.P, V);
    c.restore();
    c.fillStyle = K; c.fillRect(V.L, base - 0.5, w, Math.max(0, V.B - base) + 1);
    c.fillStyle = rgba(mix(YL, '#4a4272', m)); c.fillRect(V.L, base, w, 3);
    if (S.mlabel > 0) {
      c.save();
      c.globalAlpha = S.mlabel; c.fillStyle = CR; c.font = `900 11px ${SANS_FONT}`; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
      for (const b of street.bs) c.fillText(String(b.m + 1), S.sx + (b.cx - S.tcx) * S.tz, base + 18);
      c.restore();
    }
    if (S.night1 > 0 && street.night) { // 只剩那一盏的时候，路面上映着它
      c.save();
      c.beginPath(); c.rect(V.L, base + 3, w, 60); c.clip();
      glow(c, S.sx + (street.night.cx - S.tcx) * S.tz, base + 4, 70, [255, 228, 92], 0.42 * S.night1);
      c.restore();
    }
    if (S.snowA > 0) { snow(c, t, S.snowA * 0.045, V.L, V.T, w, V.B - V.T); scan(c, 0.07 * S.snowA, V.L, V.T, w, V.B - V.T); }
  }

  /** 老片头的倒数：3、2、1 */
  function leader(c: Ctx, S: Scene, t: number, V: View): void {
    const x = 195, y = S.ly, n = S.cnt, live = n > 0.001, f = 1 - (n - Math.floor(n - 1e-6)), w = V.R - V.L, h = V.B - V.T;
    c.fillStyle = '#efe3b6'; c.fillRect(V.L, V.T, w, h);
    if (live) { c.fillStyle = 'rgba(19,19,19,.16)'; c.beginPath(); c.moveTo(x, y); c.arc(x, y, Math.max(760, w), -Math.PI / 2, -Math.PI / 2 + f * TAU); c.closePath(); c.fill(); }
    c.strokeStyle = `rgba(19,19,19,${live ? 0.75 : 0.13})`; c.lineWidth = 2;
    c.beginPath(); c.moveTo(x, V.T); c.lineTo(x, V.B); c.moveTo(V.L, y); c.lineTo(V.R, y); c.stroke();
    for (const r of [150, 128]) { c.beginPath(); c.arc(x, y, r, 0, TAU); c.stroke(); }
    if (live) { c.fillStyle = K; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `900 210px ${BLACK_FONT}`; c.fillText(String(Math.ceil(n - 1e-6)), x, y + 10); c.textBaseline = 'alphabetic'; }
    const r = rng(3 + Math.floor(t * 8));
    c.fillStyle = 'rgba(19,19,19,.35)';
    for (let i = 0; i < 7; i++) c.fillRect(V.L + r() * w, V.T + r() * h, 1 + r() * 1.6, 1 + r() * 7);
  }

  /** 天气频道：下雨、下雪、出太阳各一张图 */
  function weather(c: Ctx, S: Scene, t: number, V: View): void {
    const w = V.R - V.L, h = V.B - V.T, g = c.createLinearGradient(0, V.T, 0, V.B);
    g.addColorStop(0, '#12479f'); g.addColorStop(1, '#0b2f73');
    c.fillStyle = g; c.fillRect(V.L, V.T, w, h);
    c.fillStyle = 'rgba(255,255,255,.05)'; for (let y = V.T + 20; y < V.B; y += 100) c.fillRect(V.L, y, w, 50);
    const cloud = (x: number, y: number, k: number, col: Paint | string) => { c.fillStyle = col as string; disc(c, x, y, 34 * k); disc(c, x + 42 * k, y - 20 * k, 44 * k); disc(c, x + 92 * k, y - 4 * k, 36 * k); rr(c, x - 34 * k, y - 2 * k, 162 * k, 36 * k, 18 * k); c.fill(); };
    const n = Math.round(74 * Math.min(2.4, w / W)), r = rng(31);
    if (S.sunA > 0) { c.save(); c.globalAlpha = S.sunA; flower(c, 318, 146, 78, t * 0.14, YL, OR); c.restore(); }
    if (S.rain > 0) {
      c.save(); c.lineCap = 'round'; c.lineWidth = 3;
      for (let i = 0; i < n; i++) { const sp = 480 + r() * 260, x0 = V.L + r() * (w + 120), y0 = r() * h, l = 20 + r() * 22, y = V.T + ((y0 + t * sp) % (h + 80)) - 40; c.strokeStyle = `rgba(190,220,255,${(0.22 + 0.36 * r()) * S.rain})`; c.beginPath(); c.moveTo(x0 - y * 0.1, y); c.lineTo(x0 - y * 0.1 + l * 0.16, y - l); c.stroke(); }
      c.restore();
    }
    if (S.snow > 0) for (let i = 0; i < n; i++) { const x0 = r() * w, y0 = r() * h, k = 3 + r() * 3.4, y = V.T + ((y0 + t * (30 + k * 7)) % (h + 30)) - 15; spark(c, V.L + ((x0 + Math.sin(t * 0.8 + i) * 18 + w) % w), y, k * 1.6, `rgba(255,255,255,${0.75 * S.snow})`, 0.36); }
    if (S.sunA < 1) { c.save(); c.globalAlpha = 1 - S.sunA; cloud(238 + Math.sin(t * 0.4) * 8, 146, 1.05, CR); c.restore(); }
    cloud(-34 + Math.sin(t * 0.33 + 2) * 8, 96, 0.8, 'rgba(255,246,208,.28)');
  }

  /** 换台：一阵压暗的雪花 + 一道细亮线（不整屏打白，夜里不刺眼） */
  function over(c: Ctx, p: number, V: View, t: number): void {
    const a = p < 0.36 ? p / 0.36 : 1 - (p - 0.36) / 0.44, k = clamp(a * 2.2), w = V.R - V.L, h = V.B - V.T, mid = V.T + h / 2;
    c.fillStyle = `rgba(16,13,6,${k})`; c.fillRect(V.L, V.T, w, h);
    snow(c, t, k * 0.42, V.L, V.T, w, h, 1.6);
    const q = clamp((p - 0.16) / 0.3);
    if (q > 0 && q < 1) {
      const z = 3 + 60 * Math.sin(q * Math.PI), g = c.createLinearGradient(0, mid - z, 0, mid + z);
      g.addColorStop(0, 'rgba(255,217,0,0)'); g.addColorStop(0.5, `rgba(255,240,170,${0.85 * Math.sin(q * Math.PI)})`); g.addColorStop(1, 'rgba(255,217,0,0)');
      c.fillStyle = g; c.fillRect(V.L, mid - z, w, z * 2);
    }
    scan(c, 0.2 * k, V.L, V.T, w, h);
  }
  return { draw, over, town: street };
}
