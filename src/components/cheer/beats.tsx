/**
 * 庆祝画面里一笔带过、又大又碎的那些：碎片、网点、圆环。每个频道一块画布，碎片再多也只占一层。
 * 都画在文字底下。时间从画面打开算起，坐标是 390×844 的稿子；关掉动效时什么都不画。
 */
import { Paint, easeOut, span, type Pen } from '@/ui/Paint';

const rand = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const wipe = ({ c, x0, y0, x1, y1 }: Pen) => c.clearRect(x0, y0, x1 - x0, y1 - y0);
/** 第二下重音落在这一刻（motion.css 里星章、蹦字、蝴蝶落脚都对着它） */
export const SECOND = 1080;

/** 红：一刀划过去，碎纸片崩开，数字砸下来的地方炸一圈网点；星章盖上去时再迸几道 */
export const Rip5 = ({ stamp = true }: { stamp?: boolean }) => (
  <Paint draw={(pen, t) => {
    const { c, x0, x1, ink } = pen, red = ink('--p5-red-lit', '#e4001b');
    wipe(pen);
    if (t < 260) { // 一刀：头先到，尾巴追上来
      const a = easeOut(t / 120), b = easeOut((t - 90) / 150), X = (p: number) => x0 - 60 + (x1 - x0 + 120) * p, Y = (x: number) => 560 - (x + 60) * 0.56;
      if (b < 1) for (const [w, d, color] of [[34, 10, red], [26, 0, '#000']] as const) { const p = X(b), q = X(a), m = (p + q) / 2; c.fillStyle = color; c.beginPath(); c.moveTo(p, Y(p) + d); c.lineTo(m - 30, Y(m) - w + d); c.lineTo(m + 4, Y(m) - w * 0.7 + d); c.lineTo(q, Y(q) + d); c.lineTo(m + 46, Y(m) + w * 0.8 + d); c.lineTo(m + 8, Y(m) + w + d); c.closePath(); c.fill(); }
    }
    const fly = span(t, 110, 760); // 碎纸片
    if (fly > 0 && fly < 1) for (let i = 0; i < 20; i++) {
      const way = (i / 20) * Math.PI * 2 + rand(i) * 0.5, far = 60 + easeOut(fly, 2.4) * (150 + rand(i + 9) * 330), r = (7 + rand(i + 20) * 17) * (1 - fly ** 3), q = way + fly * (rand(i + 5) - 0.5) * 11;
      c.save(); c.translate(140 + Math.cos(way) * far, 440 + Math.sin(way) * far * 0.92 + fly * fly * 90); c.rotate(q); c.beginPath(); c.moveTo(-r, r * 0.5); c.lineTo(r * 1.3, r * 0.2); c.lineTo(-r * 0.1, -r); c.closePath();
      c.fillStyle = i % 3 === 0 ? '#fff' : i % 3 === 1 ? red : '#000'; c.fill(); if (i % 3 === 2) { c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke(); } c.restore();
    }
    const ring = span(t, 190, 560); // 砸中的那一圈网点
    if (ring > 0 && ring < 1) { c.fillStyle = '#fff'; for (let k = 0; k < 4; k++) { const r = 96 + easeOut(ring) * 170 + k * 17, n = 34 + k * 5, s = (8 - k * 1.5) * (1 - ring); if (s > 0.3) for (let i = 0; i < n; i++) { const a = ((i + (k % 2) / 2) / n) * Math.PI * 2; c.beginPath(); c.arc(120 + Math.cos(a) * r, 430 + Math.sin(a) * r, s, 0, 7); c.fill(); } } }
    const hit = span(t, SECOND + 60, SECOND + 330); // 星章
    if (stamp && hit > 0 && hit < 1) for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2 + 0.2, from = 62 + easeOut(hit) * 40, to = from + (1 - hit) * (i % 2 ? 62 : 38), w = 0.055 * (1 - hit); c.fillStyle = i % 2 ? '#fff' : red; c.beginPath(); c.moveTo(304 + Math.cos(a - w) * from, 376 + Math.sin(a - w) * from); c.lineTo(304 + Math.cos(a) * to, 376 + Math.sin(a) * to); c.lineTo(304 + Math.cos(a + w) * from, 376 + Math.sin(a + w) * from); c.closePath(); c.fill(); }
    return t < SECOND + 400;
  }} />
);

/** 蓝：蝴蝶落脚的地方荡开两圈。就两圈，别的不加 */
export const Ripple3 = ({ x, y }: { x: number; y: number }) => (
  <Paint draw={(pen, t) => {
    const { c, ink } = pen; wipe(pen);
    for (const late of [0, 190]) { const p = span(t, SECOND + 330 + late, SECOND + 1180 + late); if (p <= 0 || p >= 1) continue; c.globalAlpha = 1 - p; c.strokeStyle = ink(late ? '--ch3-cyan' : '--ch3-band'); c.lineWidth = 3.5 * (1 - p) + 0.6; c.beginPath(); c.ellipse(x, y, 16 + easeOut(p) * 92, (16 + easeOut(p) * 92) * 0.42, -0.17, 0, 7); c.stroke(); }
    return t < SECOND + 1500;
  }} />
);

/** 黄：字蹦起来那一下，从它身上推出去两个圆角方框（电视机的形状），彩纸片跟着崩 */
export const Pop4 = ({ x, y }: { x: number; y: number }) => (
  <Paint draw={(pen, t) => {
    const { c, ink } = pen; wipe(pen);
    for (const [late, color] of [[0, '--ch4-pipe-2'], [90, '--ch4-lime']] as const) {
      const p = span(t, SECOND + late, SECOND + 480 + late); if (p <= 0 || p >= 1) continue;
      const w = 90 + easeOut(p) * 250, h = w * 0.72, q = Math.min(w, h) * 0.26; c.save(); c.translate(x, y); c.rotate(-0.33); c.strokeStyle = ink(color); c.lineWidth = 15 * (1 - p); c.beginPath(); c.moveTo(-w + q, -h); c.arcTo(w, -h, w, h, q); c.arcTo(w, h, -w, h, q); c.arcTo(-w, h, -w, -h, q); c.arcTo(-w, -h, w, -h, q); c.closePath(); c.stroke(); c.restore();
    }
    const p = span(t, SECOND, SECOND + 620);
    if (p > 0 && p < 1) for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2 + rand(i) * 0.4, d = 50 + easeOut(p) * (120 + rand(i + 3) * 150), s = 11 * (1 - p * p); c.save(); c.translate(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.8 + p * p * 60); c.rotate(a + p * 6); c.fillStyle = ink(['--ch4-cy', '--ch4-lime', '--ch4-pk', '--ch4-pipe-2'][i % 4]); c.fillRect(-s / 2, -s / 2, s, s * 0.8); c.restore(); }
    return t < SECOND + 720;
  }} />
);
