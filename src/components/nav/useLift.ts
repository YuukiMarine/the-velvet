/**
 * 「按住拿起来」：一块区域里带 data-lift 的东西能拖（第 38 批 ee，换底部栏用）。
 *
 * 手指：按住 hold 毫秒才拿起来，没拿起来之前照常滚页面、照常算点一下；hold = 0 时一动就拿（弹窗里不用滚）。
 * 鼠标：挪开几像素就拿。
 * 触摸走 touch 事件：手指滑出去了，事件还跟着原来那块，老 WebView 也稳。touchmove 常年挂着（不 passive），
 * 拿起来以后才拦滚动——等拿起来再挂，Chrome 不一定认。
 */
import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

export interface LiftPoint { x: number; y: number }
export interface LiftHandlers {
  onLift: (key: string, el: HTMLElement, at: LiftPoint, touch: boolean) => void;
  onMove: (at: LiftPoint) => void;
  /** moved：拿起来以后挪动过；cancelled：被打断（来电、切走、Esc） */
  onDrop: (at: LiftPoint, moved: boolean, cancelled: boolean) => void;
}

const SLOP = 8, MOUSE_SLOP = 4;

export function useLift(ref: RefObject<HTMLElement>, hold: number, handlers: LiftHandlers): void {
  const h = useRef(handlers);
  h.current = handlers;
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    let src: HTMLElement | null = null, key = '', touch: number | null = null, timer = 0, lifted = false, moved = false, swallow = -1e9;
    let start: LiftPoint = { x: 0, y: 0 }, last = start;

    const begin = (target: EventTarget | null, at: LiftPoint): boolean => {
      const el = target instanceof Element ? target.closest<HTMLElement>('[data-lift]') : null;
      if (!el || !root.contains(el)) return false;
      src = el; key = el.dataset.lift ?? ''; start = last = at; lifted = moved = false;
      return true;
    };
    const lift = (byTouch: boolean) => { window.clearTimeout(timer); if (!src || lifted) return; lifted = true; h.current.onLift(key, src, last, byTouch); };
    const finish = (cancelled: boolean) => {
      window.clearTimeout(timer);
      const was = lifted;
      src = null; touch = null; lifted = false;
      if (was) { swallow = performance.now(); h.current.onDrop(last, moved, cancelled); }
    };
    const move = (at: LiftPoint) => {
      last = at;
      if (Math.abs(at.x - start.x) + Math.abs(at.y - start.y) > SLOP) moved = true;
      h.current.onMove(at);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length > 1) { if (src) finish(true); return; }
      const t = e.changedTouches[0];
      if (!begin(e.target, { x: t.clientX, y: t.clientY })) return;
      touch = t.identifier;
      if (hold > 0) timer = window.setTimeout(() => lift(true), hold);
    };
    const onTouchMove = (e: TouchEvent) => {
      if (touch === null) return;
      const t = Array.from(e.changedTouches).find(x => x.identifier === touch);
      if (!t) return;
      const at = { x: t.clientX, y: t.clientY }, far = Math.hypot(at.x - start.x, at.y - start.y) > SLOP;
      if (!lifted) {
        last = at;
        if (hold === 0) { if (e.cancelable) e.preventDefault(); if (far) { lift(true); move(at); } }
        // 还没拿起来就划开了：他是在滚页面
        else if (far) { window.clearTimeout(timer); src = null; touch = null; }
        return;
      }
      if (e.cancelable) e.preventDefault();
      move(at);
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (touch === null || !Array.from(e.changedTouches).some(x => x.identifier === touch)) return;
      if (lifted && e.cancelable) e.preventDefault(); // 不再补一次点击
      finish(false);
    };
    const onTouchCancel = () => { if (src) finish(true); };

    const onMouseDown = (e: MouseEvent) => { if (e.button === 0 && touch === null) begin(e.target, { x: e.clientX, y: e.clientY }); };
    const onMouseMove = (e: MouseEvent) => {
      if (!src || touch !== null) return;
      if (e.buttons === 0) { finish(true); return; } // 在窗口外面松的手
      const at = { x: e.clientX, y: e.clientY };
      if (!lifted) { if (Math.hypot(at.x - start.x, at.y - start.y) <= MOUSE_SLOP) return; last = at; lift(false); }
      move(at);
    };
    const onMouseUp = () => { if (src && touch === null) finish(false); };
    const onKey = (e: KeyboardEvent) => { if (lifted && e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); finish(true); } };
    const onAway = () => { if (src) finish(true); };
    const onHide = () => { if (document.hidden) onAway(); };
    // 鼠标拖完在原地松手，浏览器还会补一次点击：吃掉
    const onClick = (e: MouseEvent) => { if (performance.now() - swallow < 300) { e.stopPropagation(); e.preventDefault(); } };

    root.addEventListener('touchstart', onTouchStart, { passive: true });
    root.addEventListener('touchmove', onTouchMove, { passive: false });
    root.addEventListener('touchend', onTouchEnd, { passive: false });
    root.addEventListener('touchcancel', onTouchCancel);
    root.addEventListener('mousedown', onMouseDown);
    root.addEventListener('click', onClick, true);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', onAway);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.clearTimeout(timer);
      root.removeEventListener('touchstart', onTouchStart);
      root.removeEventListener('touchmove', onTouchMove);
      root.removeEventListener('touchend', onTouchEnd);
      root.removeEventListener('touchcancel', onTouchCancel);
      root.removeEventListener('mousedown', onMouseDown);
      root.removeEventListener('click', onClick, true);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('blur', onAway);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [ref, hold]);
}
