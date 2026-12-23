/**
 * 左右划换一页（月历换月、目标换面、技能换属性）。只看抬手时划了多远，不跟手，所以里面的按钮照常点得动；
 * 真划过去的那一下不再当成点击。只认手指，鼠标用旁边的按钮。容器自己加 touch-action: pan-y。
 */
import { useRef } from 'react';
import type { MouseEvent, PointerEvent } from 'react';

export const useFlick = (onFlick: (/** 往左划 = 下一页 = 1 */ way: 1 | -1) => void) => {
  const from = useRef<{ x: number; y: number } | null>(null), eaten = useRef(false);
  return {
    onPointerDown: (e: PointerEvent) => { eaten.current = false; from.current = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY }; },
    onPointerUp: (e: PointerEvent) => {
      const a = from.current; from.current = null;
      if (!a) return;
      const dx = e.clientX - a.x, dy = e.clientY - a.y;
      if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.6) { eaten.current = true; onFlick(dx < 0 ? 1 : -1); }
    },
    onPointerCancel: () => { from.current = null; },
    onClickCapture: (e: MouseEvent) => { if (eaten.current) { eaten.current = false; e.preventDefault(); e.stopPropagation(); } },
  };
};
