/**
 * 用画布逐帧画的两块转场幕布。
 *   P4：四角星从正中炸开，黑、天空、黄三圈依次撑满 → 换页 → 黄幕正中再开一颗星，露出新页（官方预告片 107.2–107.5 秒那一下）；
 *   P3：水柱从上砸下来灌满 → 换页 → 水从中间裂开、流走（主菜单打开的那一下）。
 * 换页只发生在「盖满」那一帧画出来之后；揭开的计时从换页完成后的第一帧重新算，新页挂得慢也不会把揭开的动画吃掉。
 */
import { useEffect, useRef } from 'react';
import { zClass } from '@/utils/zIndex';
import { drawSplash, splashInk } from '@/components/p3r/splash';

interface ActProps { midpoint: () => void; onDone: () => void }
type Paint = (ctx: CanvasRenderingContext2D, w: number, h: number, k: number) => void;

const Curtain = ({ midpoint, onDone, cover, open, coverMs, openMs }: ActProps & { cover: Paint; open: Paint; coverMs: number; openMs: number }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const box = useRef({ midpoint, onDone, cover, open });
  useEffect(() => {
    const el = ref.current, ctx = el?.getContext('2d'), { midpoint: swap, onDone: end, cover: paintCover, open: paintOpen } = box.current;
    let swapped = false, over = false;
    const finish = () => { if (over) return; over = true; if (!swapped) { swapped = true; swap(); } end(); };
    if (!el || !ctx) { finish(); return; }
    const w = window.innerWidth, h = window.innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
    let raf = 0, t0 = 0, held = 0;
    const frame = (now: number) => {
      t0 ||= now;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const k = Math.min(1, (now - t0) / (swapped ? openMs : coverMs));
      if (!swapped) {
        paintCover(ctx, w, h, k);
        // 盖满的那一帧先交出去，下一帧才换页
        if (k >= 1 && ++held > 1) { swapped = true; t0 = 0; swap(); }
      } else {
        if (k >= 1) { finish(); return; }
        paintOpen(ctx, w, h, k);
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    // 页面切到后台时画布帧会停：到点还没走完就直接收场，绝不把页面压在幕布下面
    const guard = window.setTimeout(finish, coverMs + openMs + 1600);
    return () => { cancelAnimationFrame(raf); clearTimeout(guard); };
  }, [coverMs, openMs]);
  return <canvas ref={ref} aria-hidden className={`fixed inset-0 h-full w-full ${zClass.transition} pointer-events-auto`} />;
};

// ── P4 四角星 ─────────────────────────────────────────────────────────────

const WAIST = 0.14;
const star = (ctx: CanvasRenderingContext2D, cx: number, cy: number, R: number) => {
  const q = R * WAIST;
  ctx.moveTo(cx, cy - R);
  ctx.quadraticCurveTo(cx + q, cy - q, cx + R, cy); ctx.quadraticCurveTo(cx + q, cy + q, cx, cy + R);
  ctx.quadraticCurveTo(cx - q, cy + q, cx - R, cy); ctx.quadraticCurveTo(cx - q, cy - q, cx, cy - R);
};
/** 星的四条边是往里凹的，盖住屏角要的半径比屏幕大得多；按腰最细的方向反推 */
const fullR = (w: number, h: number) => {
  for (let t = 0.02; t < 0.98; t += 0.005) {
    const x = t * t + 2 * t * (1 - t) * WAIST, y = (1 - t) ** 2 + 2 * t * (1 - t) * WAIST;
    if (x / y >= w / h) return Math.max(w / 2 / x, h / 2 / y) * 1.06;
  }
  return Math.max(w, h) * 4;
};
/** 越长越快：前半程只有掌心大，后半程一下撑满 */
const boom = (k: number) => Math.min(1, Math.max(0, k)) ** 2.7;

let sky: HTMLImageElement | null = null;
const skyPaint = (ctx: CanvasRenderingContext2D, w: number, h: number) => {
  if (!sky) { sky = new Image(); sky.src = '/assets/terminal/p4-cloud-sky-480.webp'; }
  ctx.fillStyle = '#13b9f7'; ctx.fill();
  if (!sky.complete || !sky.naturalWidth) return;
  ctx.save(); ctx.clip();
  const s = Math.max(w / sky.naturalWidth, h / sky.naturalHeight);
  ctx.drawImage(sky, (w - sky.naturalWidth * s) / 2, (h - sky.naturalHeight * s) / 2, sky.naturalWidth * s, sky.naturalHeight * s);
  ctx.restore();
};

export const IrisAct = (p: ActProps) => {
  const yellow = useRef(getComputedStyle(document.documentElement).getPropertyValue('--p4-iris').trim() || '#fff200').current;
  const ring: Paint = (ctx, w, h, k) => {
    const R = fullR(w, h);
    ctx.fillStyle = '#0b0608'; ctx.beginPath(); star(ctx, w / 2, h / 2, R * boom(k * 1.36)); ctx.fill();
    ctx.beginPath(); star(ctx, w / 2, h / 2, R * boom(k * 1.36 - 0.16)); skyPaint(ctx, w, h);
    ctx.fillStyle = yellow; ctx.beginPath(); star(ctx, w / 2, h / 2, R * boom(k * 1.36 - 0.36)); ctx.fill();
  };
  const hole: Paint = (ctx, w, h, k) => {
    const R = fullR(w, h);
    ctx.fillStyle = yellow; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff'; ctx.beginPath(); star(ctx, w / 2, h / 2, R * 1.15 * boom(k * 1.3) * 1.08 + 5); ctx.fill();
    ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); star(ctx, w / 2, h / 2, R * 1.15 * boom(k * 1.3)); ctx.fill(); ctx.restore();
  };
  return <Curtain {...p} cover={ring} open={hole} coverMs={330} openMs={330} />;
};

// ── P3 水花 ───────────────────────────────────────────────────────────────

export const SplashAct = (p: ActProps) => {
  const ink = useRef(splashInk()).current;
  const deep = useRef(getComputedStyle(document.documentElement).getPropertyValue('--sea-3').trim() || '#0a4bd6').current;
  /** 底下跟着灌下来的那层海：水柱后面先是深的，前沿齐着水花走 */
  const flood: Paint = (ctx, w, h, k) => {
    const y = h * Math.min(1, k * 1.5) ** 1.4 * 1.15;
    ctx.fillStyle = deep; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w, 0); ctx.lineTo(w, y * 0.86);
    ctx.quadraticCurveTo(w * 0.75, y * 1.1, w * 0.5, y); ctx.quadraticCurveTo(w * 0.25, y * 1.12, 0, y * 0.88); ctx.closePath(); ctx.fill();
    drawSplash(ctx, w, h, 0.06 + k * 0.5, ink, true);
    if (k >= 1) { ctx.fillStyle = ink.foam; ctx.fillRect(0, 0, w, h); }
    else if (k > 0.72) { ctx.globalAlpha = (k - 0.72) / 0.28; ctx.fillStyle = ink.foam; ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1; }
  };
  const part: Paint = (ctx, w, h, k) => {
    const a = Math.max(0, 1 - k * 2.6);
    if (a > 0) { ctx.globalAlpha = a; ctx.fillStyle = ink.foam; ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1; }
    drawSplash(ctx, w, h, 0.34 + k * 0.66, ink);
  };
  return <Curtain {...p} cover={flood} open={part} coverMs={290} openMs={420} />;
};
