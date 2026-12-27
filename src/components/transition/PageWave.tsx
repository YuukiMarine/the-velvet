/**
 * 底栏切页的浪（形状见 pageWave.ts，换页见 PageSwitcher.tsx）。
 *
 * 手指一落，贴图从落点放大到盖满整屏：只动 transform，走合成器，新页在排版、主线程没空也照样动
 * → 盖满以后换页的人把旧页撤掉、新页换上来，等它画好 → 从同一个点打开。
 * 没有人来领（同一页里换子页、动效降级）就自己打开。
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { _offerPageWave } from '@/ui/transitionDirector';
import { zClass } from '@/utils/zIndex';
import { COVER_MS, coverSpan, OPEN_MS, paintCover, paintOpen, waveInk, type WaveSkin } from './pageWave';
import './page-wave.css';

/** 贴图的边长。放大时在动，糊一点看不出来；再大手机上一笔就要画好几毫秒 */
const TEX = 900;
/** 盖满以后最多等新页这么久，到点不管来没来都打开 */
const PATIENCE = 900;

export const PageWave = ({ midpoint, onDone, origin, skin }: { midpoint: () => void; onDone: () => void; origin?: { x: number; y: number }; skin: WaveSkin }) => {
  const disc = useRef<HTMLCanvasElement>(null), sheet = useRef<HTMLCanvasElement>(null);
  const w = window.innerWidth, h = window.innerHeight, x = origin?.x ?? w / 2, y = origin?.y ?? h - 40;
  /** u = 笔画粗细，390 宽的手机是 1；R = 落点到最远屏角 */
  const act = useRef({ midpoint, onDone, x, y, w, h, skin, u: Math.min(1.5, Math.max(0.8, Math.min(w, h) / 390)), R: Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) }).current;
  const span = coverSpan(act.skin, act.R);

  useLayoutEffect(() => {
    const c = disc.current, ctx = c?.getContext('2d'), s = sheet.current;
    // 打开用的那张画布先备好，到时候不用现分内存
    if (s) { const dpr = Math.min(window.devicePixelRatio || 1, 1.5); s.width = Math.round(act.w * dpr); s.height = Math.round(act.h * dpr); }
    if (!c || !ctx) return;
    c.width = c.height = TEX; ctx.translate(TEX / 2, TEX / 2);
    paintCover(ctx, act.skin, waveInk(act.skin), TEX);
  }, [act]);

  useEffect(() => {
    let live = true, claimed = false, opened = false, raf = 0, timer = 0, late = 0, go = 0;
    const c = sheet.current, ctx = c?.getContext('2d'), ms = COVER_MS[act.skin];
    const finish = () => { if (!live) return; live = false; cancelAnimationFrame(raf); clearTimeout(timer); clearTimeout(late); act.onDone(); };
    const open = () => {
      if (opened || !live) return;
      opened = true; clearTimeout(late);
      if (!c || !ctx) { finish(); return; }
      const ink = waveInk(act.skin), long = OPEN_MS[act.skin], sx = c.width / act.w;
      let at = 0, last = 0;
      const frame = (now: number) => {
        // 一帧最多算走了两帧的路：中途卡一下是顿一顿，不是跳过去一截
        at += last ? Math.min(34, now - last) : 0; last = now;
        const k = Math.min(1, at / long);
        if (k >= 1) { finish(); return; }
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height); ctx.setTransform(sx, 0, 0, sx, act.x * sx, act.y * sx);
        paintOpen(ctx, act.skin, ink, k, act.R, act.u, act.w, act.h, act.x, act.y);
        if (disc.current) disc.current.style.display = 'none';
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      // 切到后台时画布帧会停，到点就收
      late = window.setTimeout(finish, long + 1200);
    };
    let full!: () => void;
    const covered = new Promise<void>((r) => { full = r; });
    const withdraw = _offerPageWave({ covered, claim: () => { claimed = true; }, open });
    const filled = () => { if (!live || opened) return; full(); if (!claimed) open(); else late = window.setTimeout(open, PATIENCE); };
    // 以合成器上那段动画真的走到了为准：主线程堵着的时候两边的表会差出一截。盖满以后它还在慢慢放大（页面没好之前不是一块死颜色）
    const run = disc.current?.getAnimations?.()[0];
    const check = () => { const at = run ? Number(run.currentTime ?? 0) : ms; if (at < ms) timer = window.setTimeout(check, ms - at + 4); else filled(); };
    timer = window.setTimeout(check, ms + 4);
    // 先让起头那一帧上屏，再去换页：新页排版要几十毫秒，压在前面手指就等不到回应
    raf = requestAnimationFrame(() => { raf = 0; go = window.setTimeout(() => { if (live) act.midpoint(); }, 0); });
    return () => { live = false; full(); withdraw(); cancelAnimationFrame(raf); clearTimeout(timer); clearTimeout(late); clearTimeout(go); };
  }, [act]);

  return (
    <div aria-hidden data-wave={skin} className={`fixed inset-0 ${zClass.wave} pointer-events-none overflow-hidden`}>
      <canvas ref={sheet} className="absolute inset-0 h-full w-full" />
      <canvas ref={disc} className="pwave-disc" style={{ left: x - span / 2, top: y - span / 2, width: span, height: span, animationDuration: `${COVER_MS[skin] * 4}ms` }} />
    </div>
  );
};
