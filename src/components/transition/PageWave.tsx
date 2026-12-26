/**
 * 底栏切页的浪（形状见 pageWave.ts）。
 *
 * 顺序：手指一落，落点上先溅起一小朵（CSS 动画，新页正在排版、主线程没空也照样动）→ 当场换页，旧页留着垫底
 * → 新页画出第一帧后来领这道浪（App.tsx 的 PageShell）→ 同一个循环里推着「新页露出多少」和「浪画到哪」一起走，两条边永远对得上。
 * 没有新页来领（同一页里换子页）就自己走完。
 */
import { useEffect, useLayoutEffect, useRef } from 'react';
import { _offerPageWave } from '@/ui/transitionDirector';
import { zClass } from '@/utils/zIndex';
import { paintDrop, paintWave, waveClip, waveInk, WAVE_MS, type WaveSkin } from './pageWave';
import './page-wave.css';

const DROP = 132;
/** 等新页来领的最长时间。App.tsx 那边 500 毫秒一定会动手，这里再宽一点 */
const PATIENCE = 620;

export const PageWave = ({ midpoint, onDone, origin, skin }: { midpoint: () => void; onDone: () => void; origin?: { x: number; y: number }; skin: WaveSkin }) => {
  const box = useRef<HTMLDivElement>(null), sheet = useRef<HTMLCanvasElement>(null), drop = useRef<HTMLCanvasElement>(null);
  const w = window.innerWidth, h = window.innerHeight, x = origin?.x ?? w / 2, y = origin?.y ?? h - 40;
  const act = useRef({ midpoint, onDone, x, y, skin });
  /** 长短边的比例决定笔画粗细，390 宽的手机是 1 */
  const u = Math.min(1.5, Math.max(0.8, Math.min(w, h) / 390)), unit = useRef(u).current;

  useLayoutEffect(() => {
    const c = drop.current, ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), size = DROP * unit;
    c.width = c.height = Math.round(size * dpr); c.style.width = c.style.height = `${size}px`;
    ctx.setTransform(dpr, 0, 0, dpr, (size / 2) * dpr, (size / 2) * dpr);
    paintDrop(ctx, act.current.skin, waveInk(act.current.skin), unit);
  }, [unit]);

  useEffect(() => {
    const { midpoint: swap, onDone: end, x: ox, y: oy, skin: form } = act.current, ms = WAVE_MS[form];
    const c = sheet.current, ctx = c?.getContext('2d');
    let raf = 0, guard = 0, live = true, ran = false;
    const finish = () => { if (!live) return; live = false; cancelAnimationFrame(raf); clearTimeout(guard); end(); };
    /** 推着浪走。page 是新页那一层（没有就只画浪）；px、py 是落点在那一层自己坐标系里的位置 */
    const run = (page: HTMLElement | null, px = 0, py = 0) => {
      ran = true; clearTimeout(guard);
      let el = page;
      if (!c || !ctx || !live) { finish(); return { ms: 0, stop: () => { el = null; } }; }
      const W = c.clientWidth || window.innerWidth, H = c.clientHeight || window.innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const R = Math.hypot(Math.max(ox, W - ox), Math.max(oy, H - oy)), ink = waveInk(form);
      c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
      box.current?.setAttribute('data-go', '');
      let t0 = 0;
      const frame = (now: number) => {
        t0 ||= now;
        const k = Math.min(1, (now - t0) / ms);
        if (el) el.style.clipPath = waveClip(form, k, px, py, R);
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height);
        if (k >= 1) { finish(); return; }
        ctx.setTransform(dpr, 0, 0, dpr, ox * dpr, oy * dpr);
        paintWave(ctx, form, ink, k, R, unit);
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      // 切到后台时画布帧会停，到点就收
      guard = window.setTimeout(finish, ms + 900);
      return { ms, stop: () => { el = null; } };
    };
    const withdraw = _offerPageWave({ run });
    guard = window.setTimeout(() => { if (!ran) run(null); }, PATIENCE);
    swap();
    return () => { live = false; withdraw(); cancelAnimationFrame(raf); clearTimeout(guard); };
  }, [unit]);

  return (
    <div ref={box} aria-hidden data-wave={skin} className={`fixed inset-0 ${zClass.transition} pointer-events-none overflow-hidden`}>
      <canvas ref={drop} className="pwave-drop" style={{ left: x, top: y }} />
      <canvas ref={sheet} className="absolute inset-0 h-full w-full" />
    </div>
  );
};
