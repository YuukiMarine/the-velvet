/**
 * 桌面组件带进来的链接（第 38 批 hh）。
 *
 * 只有一种：velvet://day/YYYY-MM-DD —— 在「月历」组件上点了哪天。
 *   · 安卓：组件发的是指名给本 App 的 intent（VelvetWidgetCalendar.openDay），没有登记 velvet 这个协议，
 *     别的 App、网页都唤不起来；
 *   · iOS：组件里的 Link 由系统直接交给所属的 App；Info.plist 里也登记了这个协议，
 *     就算是别处唤起来的，下面也只认「翻到哪一天」这一种，做不了别的事。
 *
 * 【两条来路，同一次点击只跳一次】
 * App 已经开着时走 appUrlOpen 事件；安卓冷启动也走它（Capacitor 会把事件留到网页来监听为止）。
 * iOS 冷启动时这个事件可能早于插件就绪而丢掉，只能再用 getLaunchUrl 补拿——但它在进程活着期间一直
 * 返回最后那个地址，网页自己重载一次又会拿到，所以把处理过的地址记在 sessionStorage 里，补拿时跳过。
 */
import { Capacitor } from '@capacitor/core';

const SEEN_KEY = 'velvet.link.seen';
/** 事件和补拿可能前后脚各来一次：同一个地址隔这么久以内只算一回 */
const TWICE_MS = 1500;

/** 链接里点的是哪一天；不是这种链接、或日期不存在（2 月 30 日之类）就是 null */
export function dayOfLink(url: string | null | undefined): string | null {
  const m = /^velvet:\/\/day\/(\d{4})-(\d{2})-(\d{2})$/i.exec((url ?? '').trim());
  if (!m) return null;
  const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  const t = new Date(y, mo - 1, d);
  return t.getFullYear() === y && t.getMonth() === mo - 1 && t.getDate() === d ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

const seen = (): string => { try { return sessionStorage.getItem(SEEN_KEY) ?? ''; } catch { return ''; } };
const remember = (url: string): void => { try { sessionStorage.setItem(SEEN_KEY, url); } catch { /* 记不住：最多重载后多跳一次 */ } };

/** 听着：在月历组件上点了某一天就回调。返回停止监听 */
export async function listenDayLinks(open: (day: string) => void): Promise<() => void> {
  const { App } = await import('@capacitor/app');
  let last = { url: '', at: 0 };
  const take = (url: string) => {
    const day = dayOfLink(url);
    if (!day) return;
    const now = Date.now();
    if (url === last.url && now - last.at < TWICE_MS) return;
    last = { url, at: now };
    remember(url);
    open(day);
  };
  const handle = await App.addListener('appUrlOpen', (e) => take(e.url));
  if (Capacitor.getPlatform() === 'ios') {
    const url = await App.getLaunchUrl().then((r) => r?.url ?? '', () => '');
    if (url && url !== seen()) take(url);
  }
  return () => { void handle.remove(); };
}
