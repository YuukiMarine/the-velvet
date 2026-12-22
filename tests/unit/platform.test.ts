/**
 * 设备与打开方式的判断（第 39 批）。
 * 出过的事：安卓 App 铺满全屏后系统 WebView 自称 display-mode: fullscreen，被当成「iOS 桌面版」，
 * 底栏给三键留的高度变成 0，三个系统键压在底栏的字上。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isAndroidDevice, isIOSDevice, isIosStandalone, isStandaloneWindow } from '@/utils/platform';

const UA = {
  androidShell: 'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36',
  androidChrome: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
};

/** mode = 系统报的 display-mode */
function device(userAgent: string, mode: string, nav: Record<string, unknown> = {}) {
  vi.stubGlobal('navigator', { userAgent, platform: '', maxTouchPoints: 5, ...nav });
  vi.stubGlobal('window', { matchMedia: (q: string) => ({ matches: q === `(display-mode: ${mode})` }) });
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('只有 iPhone / iPad 从主屏打开才算 iOS 桌面版', () => {
  it('安卓 App：WebView 占满全屏、自称 fullscreen，也不算', () => {
    device(UA.androidShell, 'fullscreen');
    expect(isStandaloneWindow()).toBe(true);
    expect(isIosStandalone()).toBe(false);
    expect(isAndroidDevice()).toBe(true);
  });

  it('安卓浏览器装到桌面的版本（standalone / fullscreen）也不算', () => {
    for (const mode of ['standalone', 'fullscreen', 'minimal-ui']) {
      device(UA.androidChrome, mode);
      expect(isIosStandalone(), mode).toBe(false);
    }
  });

  it('iPhone 从主屏打开：算；在 Safari 标签页里：不算', () => {
    device(UA.iphone, 'standalone');
    expect(isIosStandalone()).toBe(true);
    device(UA.iphone, 'browser', { standalone: false });
    expect(isIosStandalone()).toBe(false);
  });

  it('老 iOS 只给 navigator.standalone，也认', () => {
    device(UA.iphone, 'browser', { standalone: true });
    expect(isIosStandalone()).toBe(true);
  });

  it('iPad 默认冒充 Mac：靠触摸点数认出来，真 Mac 不会被认错', () => {
    device(UA.mac, 'standalone', { platform: 'MacIntel', maxTouchPoints: 5 });
    expect(isIOSDevice()).toBe(true);
    expect(isIosStandalone()).toBe(true);
    device(UA.mac, 'standalone', { platform: 'MacIntel', maxTouchPoints: 0 });
    expect(isIOSDevice()).toBe(false);
    expect(isIosStandalone()).toBe(false);
  });
});
