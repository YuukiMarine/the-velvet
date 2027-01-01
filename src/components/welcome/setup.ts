/**
 * 推荐设置（第 48 批 c，建档最后一步）：先替人开好的几样，进来以后当场生效。
 * 每天提醒要系统点头：只有装在手机里的才列，不给权限就老实关着，设置里随时能再开。
 */
import { openSettingsAt } from '@/pages/settings/nav';
import { DEFAULT_NOTIF_SLOTS, useAppStore } from '@/store';
import { notifPlatformSupported, requestNotifPermission } from '@/utils/notifications';

export type SetupId = 'remind' | 'splash' | 'battle' | 'ai';
export type Setup = Record<SetupId, boolean>;
export const SETUP_DEFAULT: Setup = { remind: true, splash: true, battle: true, ai: false };
export const setupRows = (): SetupId[] => (['remind', 'splash', 'battle', 'ai'] as const).filter((x) => x !== 'remind' || notifPlatformSupported());

export async function applySetup(pick: Setup): Promise<void> {
  const { updateSettings } = useAppStore.getState();
  await updateSettings({ ...(pick.splash ? {} : { splashWhen: 'never' as const }), ...(pick.battle ? {} : { battleEnabled: false }) });
  if (pick.remind && notifPlatformSupported()) {
    const ok = await requestNotifPermission().catch(() => 'denied');
    if (ok === 'granted') await updateSettings({ notificationsEnabled: true, notificationSlots: useAppStore.getState().settings.notificationSlots ?? DEFAULT_NOTIF_SLOTS });
  }
  if (pick.ai) openSettingsAt('ai');
}
