import { useSyncExternalStore } from 'react';

/**
 * 标题画面这块舞台有多大（CSS 像素）和样稿比例 u（390 宽上的 1 像素）。
 * 弹出键盘会把窗口压矮，这时候画面不能跟着重排——正在打字、宽度又没变，就还按原来的高度算（各张图拿 h 当最小高度，盖在抽屉后面也不跳）。
 */
export interface Stage { w: number; h: number; u: number }
let last: Stage = { w: 0, h: 0, u: 1 };
const read = (): Stage => {
  const w = window.innerWidth, h = window.innerHeight, typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? '');
  if (w === last.w && (h === last.h || (typing && h < last.h))) return last;
  // 屏幕再宽也只放大到 460；矮屏（横过来、小手机）按高度收
  last = { w, h, u: Math.min(Math.min(w, 460) / 390, h / 660) };
  return last;
};
const listen = (cb: () => void) => { window.addEventListener('resize', cb); return () => window.removeEventListener('resize', cb); };
export const useStage = (): Stage => useSyncExternalStore(listen, read);
