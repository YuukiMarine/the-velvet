/** 开场的一泼水：挂上来播一次就停，不挡手指。形状和节奏见 splash.ts */
import { useEffect, useRef } from 'react';
import { drawSplash, splashInk } from './splash';

export const Splash = ({ ms = 720, className = '' }: { ms?: number; className?: string }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current, ctx = el?.getContext('2d');
    if (!el || !ctx) return;
    const w = el.clientWidth, h = el.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, 1.5), ink = splashInk(el);
    el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
    let raf = 0, t0 = 0;
    const frame = (now: number) => {
      t0 ||= now;
      const p = (now - t0) / ms;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (p >= 1) { el.width = 0; return; }
      // 第一帧就是半开的状态：原作里也是一上来就泼满了大半屏，不从零长出来
      drawSplash(ctx, w, h, 0.07 + p * 0.93, ink);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [ms]);
  return <canvas ref={ref} aria-hidden className={className} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />;
};
