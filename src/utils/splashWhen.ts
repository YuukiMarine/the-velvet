/**
 * 开屏什么时候放：每次打开 / 每天第一次 / 不放。
 * 「今天放过没有」记在本机，不跟设置走云同步——换一台设备，那台的第一次照样要放。
 */
import type { SplashWhen } from '@/types';

const KEY = 'velvet:splash.day';

/** 这次启动放不放。「每天第一次」要放的话顺手记下今天 */
export const splashDue = (when: SplashWhen | undefined, now = new Date()): boolean => {
  if (when === 'never') return false;
  if (when !== 'daily') return true;
  try {
    const today = now.toDateString();
    if (localStorage.getItem(KEY) === today) return false;
    localStorage.setItem(KEY, today);
  } catch { /* 记不下来就当每次都是第一次 */ }
  return true;
};
