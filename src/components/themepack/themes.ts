/** 自带的五套主题：叫什么、什么颜色、怎么换。设置页和主菜单的「主题」共用 */
import { useShallow } from 'zustand/react/shallow';
import { copyTable } from '@/i18n/core';
import { applyCustomThemeColor, useAppStore } from '@/store';
import { usePack } from '@/themepack/runtime';
import type { ThemeType } from '@/types';
import { triggerThemeSwitchFeedback } from '@/utils/feedback';

/** 颜色和 index.css 里各套的主色一致；自定义那套用用户自己挑的 */
export const THEMES: Array<{ value: ThemeType; label: string; color: string }> = copyTable([
  { value: 'blue', label: '蓝色', color: '#3B82F6' },
  { value: 'yellow', label: '黄色', color: '#F59E0B' },
  { value: 'red', label: '红色', color: '#EF4444' },
  { value: 'pink', label: '粉色', color: '#EC4899' },
  { value: 'custom', label: '自定义', color: '' },
]);
/** 自定义那套还没挑过颜色时先用这个 */
export const CUSTOM_HUE = '#1c1c1c';

export const useThemePick = () => {
  const { theme, own, setTheme, updateSettings } = useAppStore(useShallow((s) => ({ theme: s.user?.theme, own: s.settings.customThemeColor, setTheme: s.setTheme, updateSettings: s.updateSettings })));
  // 用着主题包时五套都不算选中：点其中一套 = 停用主题包
  const pack = usePack();
  const pick = (value: ThemeType, hue = own || CUSTOM_HUE) => {
    // 响的是被选中那套的切换声，不是当前主题的导航声
    triggerThemeSwitchFeedback(value);
    void setTheme(value);
    if (value !== 'custom') return;
    applyCustomThemeColor(hue);
    if (!own) void updateSettings({ customThemeColor: hue });
  };
  return { pack, theme, hueOf: (x: { color: string }) => x.color || own || CUSTOM_HUE, isOn: (value: ThemeType) => !pack && theme === value, pick };
};
