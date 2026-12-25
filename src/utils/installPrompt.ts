/**
 * 「添加到桌面」（第 39 批 g）：网页版在浏览器里开着时，怎么装、什么时候提、浏览器给的安装事件。
 *
 * 主要是给 iPhone 提的：它没有安装框，要自己去「共享」里找，不说就没人知道能装。
 *   · 从主屏幕打开的是**另一份存储**，标签页里的记录不会跟过去，第一次打开是空的。
 *     所以新来的人要在建档之前就说（WelcomeModal），有记录的人第一步是导出备份，
 *     从主屏幕第一次打开时还要告诉他数据从哪接回来（也在 WelcomeModal）。
 *   · 持久化存储（store 启动时申请的 navigator.storage.persist）在 iPhone 上基本只批给从主屏幕打开的。
 * 安卓 / 电脑上的 Chrome、Edge 装完和浏览器共用一份数据，点一下就装好，没有上面两件事。
 *
 * 别拿「一周没打开，Safari 就把记录清掉」当理由：那是 2020 年的规矩。WebKit 2024-02 起普通访问放宽到
 * 30 个上网日（7 天只留给从跟踪链接跳进来的），2026-12-10 又加了一版整个不清的（还标着实验）。
 * 查法：WebKit 源码 ResourceLoadStatisticsStore::shouldRemoveAllButCookiesFor；它的说明页还写着 7 天，没跟上。
 *
 * 这里只有判断和状态；步骤的字在 components/install/installGuide.ts，长相在同目录的组件里。
 */
import { create } from 'zustand';
import { isNative } from '@/utils/native';
import { isAndroidDevice, isIOSDevice, isIPadDevice, isStandaloneWindow } from '@/utils/platform';

export type InstallWay =
  /** 浏览器给过安装事件：点一下就弹系统的安装框 */
  | 'prompt'
  /** iPhone 的 Safari 26 起：共享收进了地址栏右边的「…」 */
  | 'ios-safari'
  /** iPhone 的 Safari 18 及以前：共享在底栏正中间 */
  | 'ios-safari-old'
  | 'ipad-safari'
  | 'ipad-safari-old'
  | 'ios-chrome'
  /** iPhone 上别的浏览器：有的有「添加到主屏幕」，有的没有 */
  | 'ios-other'
  /** 微信、QQ 这些 App 里点开的网页：装不了，要先换浏览器 */
  | 'inapp'
  /** Mac 的 Safari 17 起：文件 → 添加到程序坞 */
  | 'mac-safari'
  /** 安卓浏览器、没给安装事件：自己去菜单里找 */
  | 'android-menu'
  /** 电脑上的 Chrome / Edge、没给安装事件（多半是装过了） */
  | 'desktop-chromium'
  /** 电脑上别的浏览器：装不了 */
  | 'desktop-other';

const ua = (): string => (typeof navigator === 'undefined' ? '' : navigator.userAgent || '');

/** 在哪个 App 里开的网页。企业微信也带 MicroMessenger，要排在微信前面；QQ 浏览器（MQQBrowser）不是 QQ @copy */
const IN_APP: ReadonlyArray<readonly [RegExp, string]> = [
  [/wxwork/i, '企业微信'],
  [/MicroMessenger/i, '微信'],
  [/\bQQ\/\d/, 'QQ'],
  [/Weibo/i, '微博'],
  [/DingTalk/i, '钉钉'],
  [/Feishu|Lark/i, '飞书'],
  [/AlipayClient/i, '支付宝'],
  [/aweme/i, '抖音'],
  [/xhsdiscover|XiaoHongShu/i, '小红书'],
  [/BiliApp/i, 'B 站'],
  [/ZhihuHybrid/i, '知乎'],
  [/baiduboxapp/i, '百度'],
];

/** 微信、QQ 之类 App 里点开的网页是哪家的；认不出、或者根本不是，返回 null */
export const inAppName = (): string | null => IN_APP.find(([re]) => re.test(ua()))?.[1] ?? null;

const IOS_OTHER = /EdgiOS|FxiOS|Focus\/|OPiOS|OPT\/|DuckDuckGo|Ddg\/|UCBrowser|Quark|MQQBrowser|baidubrowser|SogouMobileBrowser|QHBrowser|MiuiBrowser/i;

/** Safari 的大版本号。iOS 26 起系统版本号被冻在 18_6，只有 Version/ 还是真的 */
const safariMajor = (): number => Number(/Version\/(\d+)/.exec(ua())?.[1] ?? 0);

/** 这台设备、这个浏览器该怎么装。canPrompt = 浏览器给过安装事件 */
export function installWay(canPrompt: boolean): InstallWay {
  const s = ua();
  if (inAppName()) return 'inapp';
  if (isIOSDevice()) {
    if (/CriOS/.test(s)) return 'ios-chrome';
    if (IOS_OTHER.test(s)) return 'ios-other';
    // 真浏览器的 UA 都以 Safari/ 收尾；没有的就是某个 App 里嵌的网页
    if (!/Safari\//.test(s)) return 'inapp';
    const modern = safariMajor() >= 26;
    if (isIPadDevice()) return modern ? 'ipad-safari' : 'ipad-safari-old';
    return modern ? 'ios-safari' : 'ios-safari-old';
  }
  if (canPrompt) return 'prompt';
  if (isAndroidDevice()) return /; wv\)/.test(s) ? 'inapp' : 'android-menu';
  if (/OpenHarmony/.test(s)) return 'android-menu';
  if (/Chrome\//.test(s)) return 'desktop-chromium';
  if (/Macintosh/.test(s) && /Safari\//.test(s) && safariMajor() >= 17) return 'mac-safari';
  return 'desktop-other';
}

/** 装完是单独一份存储、记录要自己带过去的几种（换浏览器打开也一样） */
export const startsEmpty = (way: InstallWay): boolean => /^(ios|ipad|mac)-/.test(way) || way === 'inapp';

/** 会不会主动提。菜单里自己找的那几种不提：多半装不出真正的应用，或者已经装过了；设置里还能看到 */
export const nudgeable = (way: InstallWay): boolean => way === 'prompt' || way === 'inapp' || /^(ios|ipad)-/.test(way);

/** 网页版、在浏览器里开着（不是 App，也不是从桌面打开的）：才有「添加到桌面」这回事 */
export const inBrowserTab = (): boolean => typeof window !== 'undefined' && !isNative() && !isStandaloneWindow();

/** 从主屏幕 / 程序坞打开的网页版，和浏览器里不是同一份数据（iPhone、iPad、Mac 的 Safari） */
export const isSeparateStorageApp = (): boolean =>
  !isNative() && isStandaloneWindow() && (isIOSDevice() || (/Macintosh/.test(ua()) && !/Chrome\//.test(ua())));

// ── 提醒的节奏：第一次马上提，关掉以后隔 3 天、再隔 14 天，然后不再提 ──────────────

const NUDGE_KEY = 'velvet:installNudge.v1';
const DAY = 86_400_000;
/** 第 n+1 次提之前要隔几天 */
export const NUDGE_GAPS = [0, 3, 14] as const;

export interface NudgeRecord {
  /** 提过几次 */
  n: number;
  /** 上次什么时候 */
  at: number;
  /** 说了别再提 / 已经装好了 */
  off?: boolean;
}

export function nudgeDue(rec: NudgeRecord | null, now: number): boolean {
  if (!rec) return true;
  if (rec.off || rec.n >= NUDGE_GAPS.length) return false;
  return now - rec.at >= NUDGE_GAPS[rec.n] * DAY;
}

export function readNudge(): NudgeRecord | null {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(NUDGE_KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return null;
    const { n, at, off } = raw as Partial<NudgeRecord>;
    return { n: Number.isFinite(n) ? Number(n) : 0, at: Number.isFinite(at) ? Number(at) : 0, off: off === true };
  } catch {
    return null;
  }
}

const writeNudge = (rec: NudgeRecord): void => {
  try { localStorage.setItem(NUDGE_KEY, JSON.stringify(rec)); } catch { /* 存不下：这次开着的期间不会再提，下次再说 */ }
};

/** 提了一次 */
export const noteNudged = (now = Date.now()): void => writeNudge({ n: (readNudge()?.n ?? 0) + 1, at: now });

/** 以后都不提了（用户说的，或者已经装好） */
export const stopNudging = (): void => writeNudge({ n: readNudge()?.n ?? 0, at: Date.now(), off: true });

// ── 浏览器的安装事件（Chromium 系）──────────────────────────────────────────

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<unknown>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: BeforeInstallPromptEvent | null = null;

interface InstallState {
  /** 手里有一个还没用的安装事件 */
  canPrompt: boolean;
  /** 步骤抽屉：从哪打开的；null = 没开 */
  sheet: 'nudge' | 'settings' | null;
}
export const useInstall = create<InstallState>(() => ({ canPrompt: false, sheet: null }));

export const openInstallSheet = (from: 'nudge' | 'settings'): void => useInstall.setState({ sheet: from });
export const closeInstallSheet = (): void => useInstall.setState({ sheet: null });

/** 启动时挂一次（main.tsx）：事件来得早，等首页画完再听就错过了 */
export function initInstallPrompt(): void {
  if (typeof window === 'undefined' || isNative()) return;
  // 就是从桌面打开的：Chromium 和浏览器共用这份记录，标签页那边以后不用再提。
  // 不看 fullscreen——电脑上按 F11 也是它
  const app = window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: window-controls-overlay)').matches;
  if (app) stopNudging();
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // 安卓 Chrome 自带的那条横条不弹，用我们自己的
    deferred = e as BeforeInstallPromptEvent;
    useInstall.setState({ canPrompt: true });
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    useInstall.setState({ canPrompt: false, sheet: null });
    stopNudging();
  });
}

/** 弹系统的安装框。一个事件只能用一次；没有可用的返回 'gone'（调用方改给步骤） */
export async function fireInstallPrompt(): Promise<'accepted' | 'dismissed' | 'gone'> {
  const e = deferred;
  if (!e) return 'gone';
  deferred = null;
  useInstall.setState({ canPrompt: false });
  try {
    await e.prompt();
    const { outcome } = await e.userChoice;
    // 不等 appinstalled：有的浏览器装完不发
    if (outcome === 'accepted') stopNudging();
    return outcome;
  } catch {
    return 'gone';
  }
}
