/**
 * overlayPause — 「有弹层盖着」的全局计数。
 *
 * 抽屉 / 弹窗开着的时候，底下那一屏压得很暗，还在一帧帧动就是白耗电（助手眨眼、菜单里会动的几样都听它）；
 * 组织的庆祝卡也靠它排队，等弹层都关了再出来。
 */
import { useContext, useEffect, useState } from 'react';
import { PageStale, usePageLive } from '@/ui/pageLive';

let openCount = 0;
const listeners = new Set<() => void>();
const notify = () => { for (const l of listeners) l(); };

/**
 * 弹层组件里挂一次：open 期间计数 +1（卸载 / 关闭自动 -1）。
 * 页里的整屏演出开着、人却到别的页去了：它挂在 body 上不会跟着页收起来，让那一页重搭，它就一起没了（抽屉和确认框自己会收，见 usePageDialog）。
 */
export function useOverlayPresence(open: boolean): void {
  const live = usePageLive(), stale = useContext(PageStale);
  useEffect(() => { if (open && !live) stale?.(0); }, [open, live, stale]);
  useEffect(() => {
    if (!open) return;
    openCount++;
    notify();
    return () => {
      openCount--;
      notify();
    };
  }, [open]);
}

/** 当前是否有任何弹层开着 */
export function useAnyOverlayOpen(): boolean {
  const [v, setV] = useState(openCount > 0);
  useEffect(() => {
    const l = () => setV(openCount > 0);
    listeners.add(l);
    l();
    return () => { listeners.delete(l); };
  }, []);
  return v;
}

/** 非 React 场合读一眼（测试 / 调试） */
export const overlayOpenCount = (): number => openCount;
