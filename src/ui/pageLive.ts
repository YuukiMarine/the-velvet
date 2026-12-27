/**
 * 这一页是不是正在屏上。底栏那几页常驻（transition/PageSwitcher.tsx）：离开以后不拆，只是收起来，
 * 所以「挂载」不再等于「用户来看了」，「卸载」也不再等于「用户走了」。
 *   usePageLive()      收起来时 false：循环动画、定时器用它停
 *   usePageShown(fn)   每次上屏跑一次（第一次也算），下屏时跑它返回的清理：标已读、刷新、复位一类放这里，别放挂载里
 *   usePageDialog(on)  页里的弹层用：人一走就收，那一页随后重搭一份
 *   PageStale          这一页留着的样子不能再给人看了：下次来之前重搭一份（等多少毫秒再拆）
 * 不在换页器里的（外壳、测试）一直当作在屏上。
 */
import { createContext, useContext, useEffect, useRef } from 'react';

export const PageLive = createContext(true);
export const usePageLive = (): boolean => useContext(PageLive);
export const PageStale = createContext<((wait: number) => void) | null>(null);

export const usePageShown = (fn: () => void | (() => void)): void => {
  const live = usePageLive(), run = useRef(fn);
  run.current = fn;
  useEffect(() => (live ? run.current() : undefined), [live]);
};

/** 弹窗里点了「去设置」、点了通知：人已经到别的页，挂在 body 上的弹层得跟着收，不能压在新的一页上。回来时也不该还开着，所以整页重搭 */
export const usePageDialog = (open: boolean): boolean => {
  const live = usePageLive(), stale = useContext(PageStale);
  useEffect(() => { if (open && !live) stale?.(450); }, [open, live, stale]);
  return open && live;
};
