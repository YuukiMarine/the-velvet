/**
 * unlockHold — 解锁画面（升级、成就、技能）先等一等。
 *
 * 打完首领那一下成就就到手了，解锁画面和战利品是同一层，会盖在还没翻的牌上面。战斗、翻战利品、领奖屏开着的时候
 * 各自占一个名额，都收了才轮到解锁画面；消息本来就在仓库里排着队，晚一点弹不会丢。
 */
import { useEffect, useSyncExternalStore } from 'react';

let held = 0;
const listeners = new Set<() => void>();
const change = (d: number) => { held += d; for (const l of listeners) l(); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** 这一段别弹解锁画面：open 期间占一个名额，关掉 / 卸载自动还 */
export function useUnlockHold(open: boolean): void {
  useEffect(() => {
    if (!open) return;
    change(1);
    return () => change(-1);
  }, [open]);
}

/** 现在有没有人占着 */
export const useUnlocksHeld = (): boolean => useSyncExternalStore(subscribe, () => held > 0);
