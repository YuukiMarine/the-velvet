import { useSyncExternalStore } from 'react';
import { isPhoneLayout, subscribeLayoutMode } from '@/ui/layoutMode';

/** 现在是不是手机布局（有底栏）；开关左侧栏、转屏时跟着变 */
export const usePhoneLayout = (): boolean => useSyncExternalStore(subscribeLayoutMode, isPhoneLayout, () => true);

/** 有侧栏、内容列还排得下左右两栏（平板竖着拿时排不下）；宽度和 tailwind 的 wide-lg 同一条线 */
const isRoomy = () => !isPhoneLayout() && window.innerWidth >= 1024;
export const useRoomyLayout = (): boolean => useSyncExternalStore(subscribeLayoutMode, isRoomy, () => false);
