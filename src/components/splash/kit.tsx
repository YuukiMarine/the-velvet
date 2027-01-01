/**
 * 四套开场动画共用的底子。
 *
 * 开屏这几秒主线程正忙着读库、挂首页，JS 逐帧动画会一顿一顿的，所以四套全是 CSS 动画、只动 transform 和 opacity，
 * 主线程堵死也照样走。时间都写成 --at（第几毫秒开始）和 --for（走多久），由 splash.css 统一乘上快慢档。
 * 走完、或者点一下，就进 App。lite = 上次启动没走完、或者系统开了「减弱动态效果」：不闪不冲，只把名字亮出来。
 */
import { useCallback, useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { useStage } from '@/components/title/useStage';
import { copyText, latinName } from '@/i18n/core';
import { emOf, fold, wordEm } from '@/components/cheer/fit';
import './splash.css';

export interface SplashProps { onComplete: () => void; /** 快慢档：1 = 普通 */ s: number; lite?: boolean }

const LITE_MS = 1500;

export const Splash = ({ name, ms, s, lite, onComplete, children, style }: SplashProps & { name: string; /** 普通档一共多少毫秒 */ ms: number; children: ReactNode; style?: CSSProperties }) => {
  const { u } = useStage(), end = useRef(onComplete), over = useRef(false);
  end.current = onComplete;
  const finish = useCallback(() => { if (over.current) return; over.current = true; end.current(); }, []);
  useEffect(() => { const id = window.setTimeout(finish, lite ? LITE_MS * Math.min(1, s) : ms * s); return () => clearTimeout(id); }, [finish, lite, ms, s]);
  return (
    <div data-splash={name} data-lite={lite || undefined} className="fixed inset-0 z-50 overflow-hidden spl" style={{ '--s': s, '--u': `${u}px`, ...style } as CSSProperties} onClick={finish}>
      {children}
    </div>
  );
};

/** 几毫秒开始、走多久 */
export const T = (at: number, dur?: number, more?: Record<string, string | number>): CSSProperties => ({ '--at': at, ...(dur === undefined ? null : { '--for': dur }), ...more }) as CSSProperties;

export interface NameRow { text: string; px: number; /** 这一行多宽（稿子像素） */ w: number }
/** App 的名字怎么排成一块大标：三个字以内一行，再长折成两行，各行按自己的字数撑满 room（稿子像素），不超过 cap。主题包可能换成很长的名字。latin = 一个字母占几个字宽 */
export const bigRows = (room: number, cap: [number, number], latin = 0.62): NameRow[] => {
  const name = copyText('靛蓝色房间'), rows = emOf(name, 0.62) > 3 ? fold(name, 0.62) ?? [name] : [name];
  return rows.map((text, i) => { const em = Math.max(1, emOf(text, latin)), px = Math.floor(Math.min(cap[i] ?? cap[0], room / em)); return { text, px, w: px * em }; });
};
/** 第二行往右错开多少：原本错 want，放不下就少错一点 */
export const nudge = (row: NameRow, room: number, want: number): number => Math.max(0, Math.min(want, room - row.w));
/** 名字下面那行拉丁字：放不下就先收字距再缩字 */
export const latinLine = (room: number, size: number, gap: number): { text: string; style: CSSProperties } => {
  const text = latinName().toUpperCase(), n = text.length, em = wordEm(text), g = Math.max(0.02, Math.min(gap, (room / size - em) / n)), px = Math.min(size, room / (em + g * n));
  return { text, style: { letterSpacing: `${g.toFixed(3)}em`, fontSize: `calc(var(--u) * ${px.toFixed(1)})` } };
};

/** 稿子坐标的一层：390 宽、原点在屏幕正中，跟着 --u 缩放，四周都不裁 */
export const Sheet = ({ children, className, style }: { children: ReactNode; className?: string; style?: CSSProperties }) => (
  <svg aria-hidden viewBox="-195 -422 390 844" overflow="visible" fill="none" className={`spl-sheet ${className ?? ''}`} style={style}>{children}</svg>
);

/**
 * 东西太多（几百片碎块、一屋子星）不适合一个个挂 DOM 的，画在一张整屏画布上。
 * 走时跟着这张画布自己身上的一段空动画（.spl-clock）读，所以和旁边的 CSS 动画永远是同一个钟。
 * paint 收到的坐标系：原点在屏幕正中，一格 = 稿子一像素；ms 已经除掉快慢档。
 */
export const Ink = ({ until, s, paint, fine = 1.5, hold = false, rest, watch, className, style }: { /** 画到第几毫秒 */ until: number; s: number; /** 最细画到一格几个像素 */ fine?: number; /** 画完停在最后一格，不撤 */ hold?: boolean; /** 画完撤走以后原地铺什么颜色：后面那层晚到一拍，也不会露出最底下的黑 */ rest?: string; /** 从第几毫秒起盯着跟不跟得上：一连四帧都超过 24 毫秒，就退回 2 倍，只退一次。不给就一直按 fine 画 */ watch?: number; paint: (ctx: CanvasRenderingContext2D, ms: number, w: number, h: number) => void; className?: string; style?: CSSProperties }) => {
  const ref = useRef<HTMLCanvasElement>(null), draw = useRef(paint);
  draw.current = paint;
  useEffect(() => {
    const c = ref.current, ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const full = window.devicePixelRatio || 1, W = c.clientWidth, H = c.clientHeight, u = parseFloat(getComputedStyle(c).getPropertyValue('--u')) || 1, born = performance.now();
    let dpr = 0, beat = 0, slow = 0;
    const size = (k: number) => { if (k === dpr) return; dpr = k; c.width = Math.round(W * k); c.height = Math.round(H * k); };
    size(Math.min(full, fine));
    const clock = c.getAnimations?.()[0];
    let raf = 0, last = -1;
    const frame = (at?: number) => {
      const now = (clock ? Number(clock.currentTime ?? 0) : performance.now() - born) / s;
      if (at !== undefined && watch !== undefined && dpr > 2) { slow = beat && now >= watch && at - beat > 24 && at - beat < 400 ? slow + 1 : 0; beat = at; if (slow === 4) { size(2); last = -1; } }
      if (now !== last) {
        last = now;
        // 最后停住的那一格要看上一秒多，补成和屏幕一样细
        if (hold && now >= until) size(Math.min(full, 3));
        ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, c.width, c.height);
        if (now < until || hold) { ctx.setTransform(dpr * u, 0, 0, dpr * u, c.width / 2, c.height / 2); draw.current(ctx, hold ? Math.min(now, until) : now, W / u, H / u); }
      }
      if (now < until || clock?.playState === 'paused') raf = requestAnimationFrame(frame); else if (!hold) { if (rest) c.style.background = rest; c.width = c.height = 0; } // 画完了，那一屏的内存还回去
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [until, s, fine, hold, rest, watch]);
  return <canvas ref={ref} aria-hidden className={`spl-full spl-a spl-clock ${className ?? ''}`} style={{ width: '100%', height: '100%', ...T(0, until), ...style }} />;
};

/** 不动的底图：画一次就停在那儿，要动就动整张（一张位图比几百个 DOM 便宜得多）。坐标系同 Ink */
export const Still = ({ paint, className, style }: { paint: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; className?: string; style?: CSSProperties }) => {
  const ref = useRef<HTMLCanvasElement>(null), draw = useRef(paint);
  useEffect(() => {
    const c = ref.current, ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), W = c.clientWidth, H = c.clientHeight, u = parseFloat(getComputedStyle(c).getPropertyValue('--u')) || 1;
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    ctx.setTransform(dpr * u, 0, 0, dpr * u, c.width / 2, c.height / 2); draw.current(ctx, W / u, H / u);
  }, []);
  return <canvas ref={ref} aria-hidden className={`spl-full ${className ?? ''}`} style={{ width: '100%', height: '100%', ...style }} />;
};
