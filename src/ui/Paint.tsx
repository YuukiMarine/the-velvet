/**
 * 一整屏的画布，给演出里又大又多、每帧都在变的东西用（圆环、波纹、一层层往外冲的方框、斩痕）。
 * 用 svg / css 一样一层的话，每层都按整屏占显存，手机装不下就整块丢画面；画在这里再多也只有一层。
 *
 * 摆在 .ch-b 画板里：坐标就是稿子的 390×844，屏幕比稿子大的地方照样画得到（x0…x1、y0…y1 是屏幕边）。
 * draw 每帧叫一次，t 是挂上以后过了多少毫秒；返回 false = 画完了，停在这一帧。关了动效就直接画 still 那一刻。
 */
import { useEffect, useRef } from 'react';
import { useBoldness } from '@/utils/boldness';

export interface Pen {
  c: CanvasRenderingContext2D;
  /** 屏幕四边在稿子坐标里的位置 */
  x0: number; y0: number; x1: number; y1: number;
  /** 取一个颜色变量（写在这块画布或它外面的样式里） */
  ink: (name: string, fallback?: string) => string;
}
/** 清晰度最多两倍：都是平涂的色块，再高看不出来，只是白占 */
const MAX_DPR = 2;

export const Paint = ({ draw, className = '', still = 1e6 }: { draw: (pen: Pen, t: number) => boolean | void; className?: string; still?: number }) => {
  const ref = useRef<HTMLCanvasElement>(null), bold = useBoldness(), now = useRef(draw);
  now.current = draw;
  useEffect(() => {
    const el = ref.current, c = el?.getContext('2d');
    if (!el || !c || !el.offsetWidth) return;
    const box = el.getBoundingClientRect(), k = box.width / el.offsetWidth, d = Math.min(MAX_DPR, window.devicePixelRatio || 1) * k, css = getComputedStyle(el);
    const x0 = el.offsetLeft, y0 = el.offsetTop, kept = new Map<string, string>();
    el.width = Math.ceil(el.offsetWidth * d); el.height = Math.ceil(el.offsetHeight * d);
    const pen: Pen = {
      c, x0, y0, x1: x0 + el.offsetWidth, y1: y0 + el.offsetHeight,
      ink: (name, fallback = '#fff') => { let v = kept.get(name); if (v === undefined) kept.set(name, v = css.getPropertyValue(name).trim() || fallback); return v; },
    };
    const frame = (t: number) => { c.setTransform(d, 0, 0, d, -x0 * d, -y0 * d); c.globalAlpha = 1; return now.current(pen, t); };
    if (!bold) { frame(still); return; }
    const t0 = performance.now();
    let raf = 0;
    const loop = (at: number) => { if (frame(Math.max(0, at - t0)) !== false) raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [bold, still]);
  return <canvas ref={ref} aria-hidden className={`ch-paint ${className}`} />;
};

/** 出得快收得慢 */
export const easeOut = (p: number, n = 3): number => 1 - (1 - Math.min(1, Math.max(0, p))) ** n;
/** 从 a 到 b 走了几成，夹在 0…1 */
export const span = (t: number, a: number, b: number): number => Math.min(1, Math.max(0, (t - a) / (b - a)));
