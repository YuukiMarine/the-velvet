/**
 * useRowSwipe — 列表里「往左滑露出按钮」（第 38 批 s）。
 *
 * 一张列表只挂一份监听，不给每一行挂（一个月一两百行，老手机扛不住），位移也直接写到元素上、不走 React。
 * 只认手指：鼠标用户点开那一行，里面就有同样的按钮。同时只开一行；点别处先合上，不会误点进别的账。
 *
 * 结构：<div {...swipe.bind}> … <div data-swipe="128"><div class="acts">按钮</div><button data-face>内容</button></div>
 * data-swipe = 往左能拉开多少像素。
 */
import { useCallback, useRef, type MouseEvent, type PointerEvent } from 'react';

interface Drag { face: HTMLElement; width: number; x: number; y: number; base: number; dx: number; t: number; on: boolean }

const place = (face: HTMLElement, x: number, animate: boolean) => {
  face.style.transition = animate ? 'transform 0.2s cubic-bezier(0.2, 0.8, 0.2, 1)' : 'none';
  face.style.transform = x ? `translate3d(${x}px, 0, 0)` : '';
  // 按钮平时是藏着的（样式里等合上的动画走完才真的藏）
  const row = face.parentElement;
  if (x) row?.setAttribute('data-sliding', ''); else row?.removeAttribute('data-sliding');
};

export function useRowSwipe() {
  const drag = useRef<Drag | null>(null);
  const open = useRef<HTMLElement | null>(null);
  /** 这次触摸已经用掉了（滑过 / 用来合上），后面那下 click 不算点 */
  const eat = useRef(false);

  const close = useCallback(() => {
    if (open.current) place(open.current, 0, true);
    open.current = null;
  }, []);

  const end = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d?.on) return;
    eat.current = true;
    const x = d.base + d.dx;
    const flick = d.dx / Math.max(1, e.timeStamp - d.t); // 像素 / 毫秒
    const stay = e.type !== 'pointercancel' && (flick < -0.4 || (flick < 0.4 && x < -d.width * 0.45));
    place(d.face, stay ? -d.width : 0, true);
    open.current = stay ? d.face : null;
  };

  return {
    /** 合上开着的那一行 */
    close,
    bind: {
      onPointerDown: (e: PointerEvent) => {
        eat.current = false;
        drag.current = null;
        if (e.pointerType === 'mouse' || !e.isPrimary) return;
        const target = e.target as Element;
        const row = target.closest<HTMLElement>('[data-swipe]');
        const face = row?.querySelector<HTMLElement>('[data-face]') ?? null;
        if (open.current && open.current !== face) { close(); eat.current = true; return; }
        if (!row || !face || !face.contains(target)) return;
        drag.current = { face, width: Number(row.dataset.swipe) || 128, x: e.clientX, y: e.clientY, base: open.current === face ? -(Number(row.dataset.swipe) || 128) : 0, dx: 0, t: e.timeStamp, on: false };
      },
      onPointerMove: (e: PointerEvent) => {
        const d = drag.current;
        if (!d) return;
        d.dx = e.clientX - d.x;
        if (!d.on) {
          const dy = Math.abs(e.clientY - d.y);
          if (Math.abs(d.dx) < 8 && dy < 8) return;
          // 先往哪边走就算哪边：竖着走是在翻页；合着的行往右拉没有东西
          if (dy >= Math.abs(d.dx) || (d.base === 0 && d.dx > 0)) { drag.current = null; return; }
          d.on = true;
          d.face.setPointerCapture?.(e.pointerId);
        }
        const x = Math.min(0, d.base + d.dx);
        // 拉过头：越拉越沉
        place(d.face, x < -d.width ? -d.width + (x + d.width) * 0.25 : x, false);
      },
      onPointerUp: end,
      onPointerCancel: end,
      onClickCapture: (e: MouseEvent) => {
        const inActs = !!(e.target as Element).closest('.acts');
        if (eat.current && !inActs) { eat.current = false; e.preventDefault(); e.stopPropagation(); return; }
        // 开着的那一行：点它自己 = 合上
        if (open.current && !inActs) { close(); e.preventDefault(); e.stopPropagation(); }
      },
    },
  };
}
