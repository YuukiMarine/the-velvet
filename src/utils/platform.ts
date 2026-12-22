/**
 * 这是什么设备、怎么打开的（纯判断，不碰 DOM）。
 *
 * 「独立窗口」和「iOS」要分开问（第 39 批）：安卓壳子铺满屏幕之后（第 29 批沉浸式），系统 WebView 会把自己报成
 * display-mode: fullscreen——它的判据只是「占满了整块屏幕」。以前这里只问是不是独立窗口，就把安卓 App、
 * 安卓装成的 PWA 都当成 iOS 桌面版，底栏给系统三键留的那一条被改成 0，三个键正好压在「首页 / 行动 / 菜单」上。
 */

const ua = (): string => (typeof navigator === 'undefined' ? '' : navigator.userAgent || '');

/** iPad。iPadOS 13 起默认冒充 Mac，靠触摸点数认出来 */
export const isIPadDevice = (): boolean =>
  typeof navigator !== 'undefined' && (/iPad/.test(ua()) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

/** iPhone / iPad / iPod */
export const isIOSDevice = (): boolean => /iPhone|iPod/.test(ua()) || isIPadDevice();

export const isAndroidDevice = (): boolean => /Android/i.test(ua());

/** 不在浏览器标签页里：装到桌面 / 主屏打开的，或者占满整屏的壳子 */
export const isStandaloneWindow = (): boolean =>
  typeof window !== 'undefined' && (
    window.matchMedia('(display-mode: standalone)').matches
    || window.matchMedia('(display-mode: fullscreen)').matches
    || window.matchMedia('(display-mode: window-controls-overlay)').matches
    || window.matchMedia('(display-mode: minimal-ui)').matches
    || (navigator as Navigator & { standalone?: boolean }).standalone === true
  );

/** iPhone / iPad 上从主屏打开的网页版：系统自己给底部那条横线让位，底栏不用再留 */
export const isIosStandalone = (): boolean => isIOSDevice() && isStandaloneWindow();
