/** 「这一版多了什么」弹不弹（第 48 批 c）：每台设备每个版本一次。写了什么在 constants/whatsNew */
import { NEWS, NEWS_MAX, type NewsItem } from '@/constants/whatsNew';
import { useAppStore } from '@/store';
import { isPhoneLayout } from '@/ui/layoutMode';
import { CURRENT_VERSION } from './appUpdate';

const KEY = 'velvet:newsSeen.v1';
const read = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
export const markNewsSeen = (version = CURRENT_VERSION): void => { try { localStorage.setItem(KEY, version); } catch { /* 记不住就下次再说一遍 */ } };

/** 这一版写了的、这台设备用得上的，最多三件 */
export const newsNow = (version = CURRENT_VERSION): NewsItem[] => {
  const fits = (w: NewsItem['when']) => w === 'phone' ? isPhoneLayout() : w === 'themed' ? useAppStore.getState().user?.theme !== 'custom' : true;
  return (NEWS.find((n) => n.version === version)?.items ?? []).filter((x) => fits(x.when)).slice(0, NEWS_MAX);
};
export const newsDue = (version = CURRENT_VERSION): boolean => !!useAppStore.getState().user && read() !== version && newsNow(version).length > 0;
