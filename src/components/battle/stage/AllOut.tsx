/**
 * 总攻击的伤害特效（12-31 作者：给它一个特别的）。分两下：
 *   AllOutRush   拔河一结束：黑影定在当中，九刀从各个方向斩过去，一刀比一刀急，最后一刀劈满整屏，正好换成「总攻击」定格（cheer/Finish）
 *   AllOutBurst  回到战场、旁白念到伤害那一句：影子身上炸开一圈，数字放到最大，台面跟着晃
 * 连斩整个画在一块画布上：斩痕、碎片、速度线再多也只占一层。颜色在 all-out.css，粉皮、夜间、主题包改那几个变量就行。
 */
import { useEffect, useRef, useState } from 'react';
import { foeShape } from './Foe';
import './all-out.css';

export const RUSH_MS = 760;
/** 每一刀：从哪个角度、离正中偏多少 */
const CUTS: [deg: number, off: number][] = [[-34, -18], [26, 34], [-66, 12], [8, -44], [57, 22], [-14, 50], [78, -30], [-46, -8], [20, 6]];
const START = CUTS.map((_, i) => 50 + i * 62 - i * i * 1.4), LIFE = 190, LAST = 590;
const rand = (n: number) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const out = (p: number) => 1 - (1 - p) ** 3;

export const AllOutRush = ({ level }: { level: number }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current, c = el?.getContext('2d');
    if (!el || !c) return;
    const css = getComputedStyle(el), v = (n: string) => css.getPropertyValue(n).trim(), bg = v('--ao-bg'), low = v('--ao-low'), ink = v('--ao-ink'), edge = v('--ao-edge'), hot = v('--ao-hot'), cut = v('--ao-cut'), last = v('--ao-last');
    const W = el.clientWidth, H = el.clientHeight, D = Math.min(2, window.devicePixelRatio || 1), U = Math.min(W / 390, H / 700), cx = W / 2, cy = H * 0.45, far = Math.hypot(W, H);
    el.width = Math.round(W * D); el.height = Math.round(H * D);
    const foe = foeShape(level), t0 = performance.now();
    /** 两头尖、中间鼓的一道：沿 x 轴，从 a 到 b，半宽 w */
    const blade = (a: number, b: number, w: number, fill: string) => { c.fillStyle = fill; c.beginPath(); c.moveTo(a, 0); c.quadraticCurveTo(a + (b - a) * 0.45, -w, b, 0); c.quadraticCurveTo(a + (b - a) * 0.55, w, a, 0); c.fill(); };
    let raf = 0;
    const draw = (now: number) => {
      const t = Math.min(RUSH_MS, now - t0), beat = Math.floor(t / 48);
      c.setTransform(D, 0, 0, D, 0, 0); c.globalAlpha = 1; c.fillStyle = bg; c.fillRect(0, 0, W, H);
      // 速度线：从四边往当中收，两三帧换一批
      c.save(); c.translate(cx, cy); c.fillStyle = low;
      for (let i = 0; i < 30; i++) { const a = (i / 30) * Math.PI * 2 + rand(beat * 31 + i) * 0.16, r = (150 + rand(beat * 17 + i * 3) * 130) * U, w = 0.012 + rand(i * 7 + beat) * 0.03; c.beginPath(); c.moveTo(Math.cos(a) * r, Math.sin(a) * r); c.lineTo(Math.cos(a - w) * far, Math.sin(a - w) * far); c.lineTo(Math.cos(a + w) * far, Math.sin(a + w) * far); c.fill(); }
      c.restore();
      // 正在斩的是第几刀：影子往刀的反方向错一下
      const on = START.reduce((n, s, i) => (t >= s ? i : n), -1), since = on < 0 ? 1 : Math.min(1, (t - START[on]) / 70), kick = on < 0 ? 0 : (1 - since) * 15 * U, turn = on < 0 ? 0 : (CUTS[on][0] * Math.PI) / 180;
      c.save(); c.translate(cx - Math.sin(turn) * kick, cy + Math.cos(turn) * kick); c.scale(1.12 * U * (1 + (1 - since) * 0.04), 1.12 * U * (1 + (1 - since) * 0.04)); c.translate(-130, -130);
      c.lineJoin = 'round'; c.strokeStyle = edge; c.lineWidth = 11; c.stroke(foe); c.fillStyle = on >= 6 ? hot : ink; /* 只变一次色：每刀都变会闪眼 */ c.fill(foe); c.restore();
      // 一刀一刀，带着崩出来的碎片
      CUTS.forEach(([deg, off], i) => {
        const p = (t - START[i]) / LIFE;
        if (p <= 0 || p >= 1) return;
        const L = (i % 2 ? 330 : 400) * U, run = out(Math.min(1, p * 2.6)), thin = 1 - p * p;
        c.save(); c.translate(cx, cy); c.rotate((deg * Math.PI) / 180); c.translate(0, off * U);
        blade(-L, -L + 2 * L * run, 24 * U * thin, hot); blade(-L * 0.94, -L * 0.94 + 1.88 * L * run, 11 * U * thin, cut); c.restore();
        c.save(); c.translate(cx, cy); c.globalAlpha = Math.min(1, (1 - p) * 2.4);
        for (let k = 0; k < 7; k++) { const a = rand(i * 13 + k) * Math.PI * 2, d = (34 + 210 * out(p) * (0.5 + rand(i * 5 + k * 3) * 0.7)) * U, r = (5 + rand(i + k * 9) * 11) * U, q = a + p * 5; c.fillStyle = k % 3 ? hot : cut; c.beginPath(); for (let n = 0; n < 3; n++) { const b = q + n * 2.2 + rand(k + n) * 0.5; c.lineTo(Math.cos(a) * d + Math.cos(b) * r, Math.sin(a) * d + Math.sin(b) * r); } c.fill(); }
        c.restore();
      });
      // 最后一刀：从左下到右上，劈开以后越张越宽，盖满整屏
      if (t > LAST) { const p = (t - LAST) / (RUSH_MS - LAST), run = out(Math.min(1, p * 2.4)), w = Math.max(0, p - 0.28) / 0.72; c.save(); c.translate(cx, cy); c.rotate(-0.62); blade(-far, -far + 2 * far * run, 34 * U + far * 1.5 * w * w, last); if (w < 0.5) blade(-far, -far + 2 * far * run, 12 * U, cut); c.restore(); }
      if (t < RUSH_MS) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [level]);
  return <canvas ref={ref} aria-hidden className="ao-rush" />;
};

const RAYS = Array.from({ length: 12 }, (_, i) => `rotate(${i * 30 + (i % 2) * 7}) scale(${i % 2 ? 0.72 : 1})`);
/** 影子身上炸开的那一下；n 变一次放一遍 */
export const AllOutBurst = ({ n }: { n: number }) => {
  const [seen] = useState(n);
  if (n === seen) return null;
  return (
    <svg key={n} aria-hidden className="ao-burst" viewBox="-200 -200 400 400" fill="none" overflow="visible">
      <circle className="ring" r="150" /><circle className="ring2" r="150" />
      <g className="rays">{RAYS.map((d) => <path key={d} d="M0-34 13-96 0-196-13-96Z" transform={d} />)}</g>
      <path className="star" d="M0-112 26-46 96-76 58-16 128 6 56 26 84 92 20 50 0 126-20 50-84 92-56 26-128 6-58-16-96-76-26-46Z" /><path className="core" d="M0-66 15-27 56-45 34-9 75 4 33 15 49 54 12 29 0 74-12 29-49 54-33 15-75 4-34-9-56-45-15-27Z" />
      <path className="slash a" d="M-210 118Q-20-6 214-132 30 24-210 118Z" /><path className="slash b" d="M-198-96Q10-20 206 102-20 12-198-96Z" />
    </svg>
  );
};
