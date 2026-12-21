import { useEffect, useState } from 'react';

export interface KeyboardInset {
  /** 可见区域顶边离页面顶边多远（WebKit 自己滚过文档时 > 0） */
  top: number;
  /** 键盘盖住了底下多少 */
  inset: number;
  /** 键盘之上还剩多高 */
  height: number;
}

/**
 * 系统键盘盖住了多少（按 visualViewport 算；没弹键盘、或者浏览器会自己缩小页面时是 null）。
 *
 * 从 SheetModal 里拆出来的（第 38 批 s）：第 22 批在 iPhone 13 模拟器上测过，iOS 的键盘不会缩小 WKWebView，只是盖在网页上，
 * WebKit 也**不会**为 fixed 抽屉里的输入框滚文档——底部的抽屉和弹层就整个压在键盘底下。
 * 用它的一方按 inset 给遮罩容器加底部留白，面板贴着键盘顶边；遮罩本身仍铺满整屏。
 */
export function useKeyboardInset(active: boolean): KeyboardInset | null {
  const [kb, setKb] = useState<KeyboardInset | null>(null);
  useEffect(() => {
    if (!active) { setKb(null); return; }
    const v = window.visualViewport;
    if (!v) return;
    const update = () => {
      const inset = Math.round(window.innerHeight - v.height - v.offsetTop);
      setKb(inset > 48 ? { top: Math.max(0, Math.round(v.offsetTop)), inset, height: Math.round(v.height) } : null);
    };
    v.addEventListener('resize', update);
    v.addEventListener('scroll', update);
    update();
    return () => { v.removeEventListener('resize', update); v.removeEventListener('scroll', update); };
  }, [active]);
  return kb;
}

/**
 * 系统键盘收掉时让输入框一起失焦（第 38 批 s）。
 * iOS 收键盘就等于失焦；安卓按返回键收键盘，输入框还拿着焦点——记账表单正等着它失焦才把自带的数字键盘升回来。
 * 判断：开着的这段时间里可见高度先矮下去、又长回来一大截 = 键盘收了。
 */
export function useBlurOnKeyboardHide(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const v = window.visualViewport;
    const height = () => Math.round(v ? v.height : window.innerHeight);
    let low = height();
    const on = () => {
      const now = height();
      if (now < low) low = now;
      else if (now - low > 120) { low = now; (document.activeElement as HTMLElement | null)?.blur?.(); }
    };
    const target: Pick<Window, 'addEventListener' | 'removeEventListener'> | VisualViewport = v ?? window;
    target.addEventListener('resize', on);
    return () => target.removeEventListener('resize', on);
  }, [active]);
}
