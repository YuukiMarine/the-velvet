/** 用户自己点的一次同步（第 38 批 gg）：成了由 SyncHost 说一声；没成的说原因、给一个「再试」 */
import { showLkToast } from '@/components/ledger/ui/toast';
import { copyTable, copyText } from '@/i18n/core';
import { syncNow, syncOnLogin } from '@/services/sync';

// @copy
export async function runSync(): Promise<boolean> {
  try {
    await syncNow();
    return true;
  } catch (e) {
    console.error('[velvet-sync] sync failed:', e);
    const why = e instanceof Error ? e.message : '';
    // 长的（哪张表没传上去、服务器回了什么）写在账号页那张卡里，这里一行放不下
    showLkToast({ text: why && why.length <= 16 ? `没同步成：${why}` : '没同步成，原因写在账号页', icon: 'alert', action: { label: '再试', run: runSync } });
    return false;
  }
}

const SAID = copyTable({ pulled: '云端的档案拿下来了', pushed: '这台的都传上去了', synced: '和云端合好了' } as const);
/** 登录成功以后（账号页 / 欢迎页共用）：先同步一次。要用户选的（两份档案）sync 自己会弹面板 @copy */
export async function afterLogin(): Promise<void> {
  try {
    const r = await syncOnLogin();
    if (r in SAID) showLkToast({ text: copyText(SAID[r as keyof typeof SAID]), icon: 'okc' });
  } catch (e) {
    console.error('[velvet-sync] first sync after login failed:', e);
    showLkToast({ text: '登录好了，但还没同步成', icon: 'alert', action: { label: '再试', run: runSync } });
  }
}
