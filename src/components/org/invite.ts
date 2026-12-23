/** 邀请码往外发：先走系统的分享面板，没有就抄到剪贴板 */
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import type { OrgView } from '@/types';

export async function toClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch { return false; }
}

/** 分享出去了就不用再说什么（返回空串）；退回复制时，返回要告诉用户的那句 */
export async function shareInvite({ org }: OrgView): Promise<string> {
  const text = copyFill('来「{0}」一起吧：打开靛蓝色房间 → 羁绊 → 点标题切到「组织」→ 输入邀请码 {1}', org.name, org.inviteCode), title = copyFill('加入「{0}」', org.name);
  try {
    const { Capacitor } = await import('@capacitor/core');
    if (Capacitor.isNativePlatform()) {
      const { Share } = await import('@capacitor/share');
      await Share.share({ title, text, dialogTitle: copyText('把邀请码发给朋友') });
      return '';
    }
    if (typeof navigator.share === 'function') { await navigator.share({ title, text }); return ''; }
  } catch { /* 用户取消分享面板也会走到这里：退回复制 */ }
  return (await toClipboard(text)) ? copyText('邀请语已复制，发给朋友吧') : copyText('没复制成，手动抄一下邀请码吧');
}
