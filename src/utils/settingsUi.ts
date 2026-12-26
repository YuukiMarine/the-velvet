/**
 * 新版（宫格）设置页默认打开（12-26 作者定；第 30 批 b 起先只给自己打开的人用，因为当时教程视频还是竖版的）。
 * 「使用新版设置」关掉就回到竖排的旧设置页，选择记在 settings.newSettingsUi（随设置同步）——明确关过（false）的人不受影响。
 */
import type { Settings } from '@/types';
import type { SettingsSectionId } from '@/pages/settings/nav';

export const NEW_SETTINGS_UI_DEFAULT = true;

export const usesNewSettingsUi = (s: Pick<Settings, 'newSettingsUi'>): boolean => s.newSettingsUi ?? NEW_SETTINGS_UI_DEFAULT;

/**
 * 从别处直达设置的某一块（第 38 批 dd）：先记下要去哪，再切到设置页；新旧两版设置页挂上时各自来取，取一次就清。
 * 只记到下一次进设置为止——记在模块里，不进仓、不落盘。
 */
let wanted: SettingsSectionId | null = null;
export const askSettingsSection = (id: SettingsSectionId): void => { wanted = id; };
export const takeSettingsSection = (): SettingsSectionId | null => { const w = wanted; wanted = null; return w; };
