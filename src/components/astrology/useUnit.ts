import { useSyncExternalStore } from 'react';

/** 样稿（390 宽）上的 1 像素。屏幕再宽也只放大到 460，横过来拿的矮屏再收一截 */
const unit = () => (Math.min(window.innerWidth, 460) / 390) * (window.innerHeight < 560 ? 0.82 : 1);
const onResize = (cb: () => void) => { window.addEventListener('resize', cb); return () => window.removeEventListener('resize', cb); };
export const useUnit = () => useSyncExternalStore(onResize, unit);
