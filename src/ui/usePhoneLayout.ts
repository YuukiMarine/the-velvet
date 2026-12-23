import { useSyncExternalStore } from 'react';
import { isPhoneLayout, subscribeLayoutMode } from '@/ui/layoutMode';

/** 现在是不是手机布局（有底栏）；开关左侧栏、转屏时跟着变 */
export const usePhoneLayout = (): boolean => useSyncExternalStore(subscribeLayoutMode, isPhoneLayout, () => true);
