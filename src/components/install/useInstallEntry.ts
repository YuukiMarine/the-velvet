/** 设置里「添加到桌面」那一行（第 39 批 g）：新旧两版设置页共用。App 里、已经从桌面打开的，没有这一行（返回 null） */
import { fireInstallPrompt, inBrowserTab, installWay, openInstallSheet, useInstall } from '@/utils/installPrompt';
import { installTitle } from './installGuide';

// @copy
export function useInstallEntry(): { title: string; action: string; run: () => void } | null {
  const canPrompt = useInstall(s => s.canPrompt);
  if (!inBrowserTab()) return null;
  const way = installWay(canPrompt);
  return {
    title: installTitle(way),
    action: way === 'prompt' ? '安装' : way === 'inapp' ? '怎么换' : '怎么加',
    run: () => {
      void (async () => {
        if (way === 'prompt' && (await fireInstallPrompt()) !== 'gone') return;
        openInstallSheet('settings');
      })();
    },
  };
}
