/**
 * useTyping — 表单里有没有文字框正拿着焦点（第 38 批 s）。
 * 手机上点进备注，系统键盘会升起来：自带的数字键盘和底栏按钮先让位，离开文字框再回来。
 */
import { useRef, useState, type FocusEvent } from 'react';
import { useBlurOnKeyboardHide } from '@/utils/useKeyboardInset';

/** 手指操作的设备 */
export const isTouch = (): boolean => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;

const isText = (el: Element | null): boolean => el?.tagName === 'INPUT' && !el.hasAttribute('data-amount');

export function useTyping(active: boolean) {
  const [typing, setTyping] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const yielding = active && typing && isTouch();
  useBlurOnKeyboardHide(yielding);
  return {
    /** 现在该给系统键盘让位 */
    yielding,
    stop: () => setTyping(false),
    /** 展开到表单最外面那层上 */
    bind: {
      ref: box,
      onFocus: (e: FocusEvent) => { if (isText(e.target)) setTyping(true); },
      // 隔一拍再看：从一个文字框点到另一个，中间会有一瞬间谁都没拿着焦点
      onBlur: () => { window.setTimeout(() => { const a = document.activeElement; if (!(box.current?.contains(a) && isText(a))) setTyping(false); }, 60); },
    },
  };
}
