/** 设置页内部导航（宫格 ⇄ 子页）：子页里的「前往 AI 服务」之类走这里 */
import { createContext, useContext, useEffect, useRef } from 'react';
import { useAppStore } from '@/store';
import { askSettingsSection, onSettingsAsk, takeSettingsSection } from '@/utils/settingsUi';

export type SettingsSectionId = 'appearance' | 'display' | 'ai' | 'summary' | 'assistant' | 'notifications' | 'growth' | 'play' | 'flow';

export interface SettingsNav {
  /** 打开某个分区；aiJump = 顺手把 AI 服务的连接卡展开；row = 滚到并闪一下某行 */
  open: (id: SettingsSectionId, opts?: { aiJump?: boolean; row?: string }) => void;
  /** 当前是否带着「展开连接卡」的意图进 AI 服务 */
  aiJump: boolean;
}

/** 别的页面想让人直接停在某一区（没配 AI → AI 服务）：先记下（utils/settingsUi），设置页挂上来时自己翻到那里 */
export const openSettingsAt = (id: SettingsSectionId): void => { askSettingsSection(id); useAppStore.getState().setCurrentPage('settings'); };
/** 设置页两种排法共用：挂上来看一眼有没有人点名 */
export const useAskedSection = (open: SettingsNav['open']): void => {
  const go = useRef(open);
  go.current = open;
  useEffect(() => {
    const look = () => { const id = takeSettingsSection(); if (id) go.current(id, { aiJump: id === 'ai' }); };
    look();
    return onSettingsAsk(look);
  }, []);
};

export const SettingsNavContext = createContext<SettingsNav>({ open: () => {}, aiJump: false });
export const useSettingsNav = (): SettingsNav => useContext(SettingsNavContext);
