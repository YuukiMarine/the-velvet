/**
 * 「添加到桌面」（第 39 批 g）：该怎么装、什么时候提、步骤里写什么。
 * 要紧的两件：iPhone 上从主屏幕打开的是另一份存储，有档案的人步骤里必须先导出备份；App 和从桌面打开的一律不提。
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  inAppName, inBrowserTab, installWay, isSeparateStorageApp, noteNudged, nudgeable, nudgeDue, readNudge, startsEmpty, stopNudging,
  type InstallWay,
} from '@/utils/installPrompt';
import { installSteps, installTitle, nudgeCopy, placeOf, welcomeInstallCopy, type GuideContext, type StepPart } from '@/components/install/installGuide';

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const DROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko)';
const iphone = { platform: 'iPhone', maxTouchPoints: 5 };
const ipad = { platform: 'MacIntel', maxTouchPoints: 5 };
const mac = { platform: 'MacIntel', maxTouchPoints: 0 };

const CASES: Array<[string, string, Record<string, unknown>, boolean, InstallWay]> = [
  // iOS 26 起系统版本号冻在 18_6，只有 Version/ 是真的
  ['iPhone · Safari 26', `${IOS} Version/26.0 Mobile/15E148 Safari/604.1`, iphone, false, 'ios-safari'],
  ['iPhone · Safari 18', `${IOS} Version/18.6 Mobile/15E148 Safari/604.1`, iphone, false, 'ios-safari-old'],
  ['iPad 冒充 Mac · Safari 26', `${MAC} Version/26.1 Safari/605.1.15`, ipad, false, 'ipad-safari'],
  ['iPad 冒充 Mac · Safari 17', `${MAC} Version/17.4 Safari/605.1.15`, ipad, false, 'ipad-safari-old'],
  ['iPhone · Chrome', `${IOS} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`, iphone, false, 'ios-chrome'],
  ['iPhone · Edge', `${IOS} Version/18.0 EdgiOS/143.0 Mobile/15E148 Safari/605.1.15`, iphone, false, 'ios-other'],
  ['iPhone · 夸克', `${IOS} Mobile/15E148 Quark/6.1.0 Mobile`, iphone, false, 'ios-other'],
  ['iPhone · QQ 浏览器（不是 QQ）', `${IOS} Version/18.0 MQQBrowser/15.1 Mobile/15E148 Safari/604.1`, iphone, false, 'ios-other'],
  ['iPhone · 微信', `${IOS} Mobile/15E148 MicroMessenger/8.0.60(0x18003c2f) NetType/WIFI Language/zh_CN`, iphone, false, 'inapp'],
  ['iPhone · 认不出的 App', `${IOS} Mobile/15E148`, iphone, false, 'inapp'],
  ['Mac · Safari 18', `${MAC} Version/18.5 Safari/605.1.15`, mac, false, 'mac-safari'],
  ['Mac · Safari 16（还没有程序坞那一项）', `${MAC} Version/16.6 Safari/605.1.15`, mac, false, 'desktop-other'],
  ['安卓 · Chrome 给了安装事件', `${DROID} Chrome/143.0.0.0 Mobile Safari/537.36`, {}, true, 'prompt'],
  ['安卓 · Chrome 没给（装过了 / 不支持）', `${DROID} Chrome/143.0.0.0 Mobile Safari/537.36`, {}, false, 'android-menu'],
  ['安卓 · 微信', `${DROID} Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 XWEB/1160117 MMWEBSDK/20240404 MicroMessenger/8.0.49`, {}, false, 'inapp'],
  ['安卓 · 别的 App 里的网页', 'Mozilla/5.0 (Linux; Android 14; Pixel 7 Build/UQ1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36', {}, false, 'inapp'],
  ['电脑 · Edge 给了安装事件', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0', {}, true, 'prompt'],
  ['电脑 · Chrome 没给', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', {}, false, 'desktop-chromium'],
  ['电脑 · Firefox', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:145.0) Gecko/20100101 Firefox/145.0', {}, false, 'desktop-other'],
];

/** mode = 系统报的 display-mode */
function device(userAgent: string, nav: Record<string, unknown> = {}, mode = 'browser') {
  vi.stubGlobal('navigator', { userAgent, platform: '', maxTouchPoints: 0, ...nav });
  vi.stubGlobal('window', { matchMedia: (q: string) => ({ matches: q === `(display-mode: ${mode})` }) });
}

function memoryStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  vi.stubGlobal('localStorage', { getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = v; } });
  return data;
}

afterEach(() => { vi.unstubAllGlobals(); });

const text = (parts: StepPart[] = []): string => parts.map(p => (typeof p === 'string' ? p : `[${p.icon}]`)).join('');
const ctx = (over: Partial<GuideContext> & { way: InstallWay }): GuideContext => ({ ios: true, app: null, hasArchive: false, loggedIn: false, localOnly: [], ...over });

describe('这台机器该怎么装', () => {
  it.each(CASES)('%s', (_name, ua, nav, canPrompt, want) => {
    device(ua, nav);
    expect(installWay(canPrompt)).toBe(want);
  });

  it('微信里的网页认得出是微信；企业微信也带微信的字样，要分开；QQ 浏览器不是 QQ', () => {
    device(`${IOS} Mobile/15E148 MicroMessenger/8.0.60`, iphone);
    expect(inAppName()).toBe('微信');
    device(`${IOS} Mobile/15E148 wxwork/4.1 MicroMessenger/7.0.1`, iphone);
    expect(inAppName()).toBe('企业微信');
    device(`${IOS} Mobile/15E148 QQ/9.1.0 V1_IPH_SQ_9.1.0_1_APP_A`, iphone);
    expect(inAppName()).toBe('QQ');
    device(`${IOS} Version/18.0 MQQBrowser/15.1 Mobile/15E148 Safari/604.1`, iphone);
    expect(inAppName()).toBeNull();
  });

  it('装完是空的：iPhone / iPad 全部、Mac 的 Safari、别的 App 里的网页', () => {
    const ways = [...new Set(CASES.map(c => c[4]))];
    expect(ways.filter(w => !startsEmpty(w)).sort()).toEqual(['android-menu', 'desktop-chromium', 'desktop-other', 'prompt']);
    // 要自己去菜单里找的几种不主动提
    expect(ways.filter(w => !nudgeable(w)).sort()).toEqual(['android-menu', 'desktop-chromium', 'desktop-other', 'mac-safari']);
  });
});

describe('已经从桌面打开的不提', () => {
  const safari = `${IOS} Version/26.0 Mobile/15E148 Safari/604.1`;
  it('标签页里才有这回事', () => {
    device(safari, { ...iphone, standalone: false });
    expect(inBrowserTab()).toBe(true);
    expect(isSeparateStorageApp()).toBe(false);
  });

  it('iPhone 从主屏幕打开：不提，但要告诉他记录从哪接回来', () => {
    device(safari, { ...iphone, standalone: true }, 'standalone');
    expect(inBrowserTab()).toBe(false);
    expect(isSeparateStorageApp()).toBe(true);
  });

  it('安卓 / 电脑装好的和浏览器是同一份数据：不提，也不用搬', () => {
    device(`${DROID} Chrome/143.0.0.0 Mobile Safari/537.36`, {}, 'standalone');
    expect(inBrowserTab()).toBe(false);
    expect(isSeparateStorageApp()).toBe(false);
    device(`${MAC} Chrome/143.0.0.0 Safari/537.36`, mac, 'standalone');
    expect(isSeparateStorageApp()).toBe(false);
  });

  it('Mac 上 Safari 加到程序坞的，也是另一份', () => {
    device(`${MAC} Version/18.5 Safari/605.1.15`, mac, 'standalone');
    expect(isSeparateStorageApp()).toBe(true);
  });
});

describe('最多提三次：马上、隔 3 天、隔 14 天', () => {
  const DAY = 86_400_000;
  const t0 = 1_800_000_000_000;
  it('按次数拉开', () => {
    expect(nudgeDue(null, t0)).toBe(true);
    expect(nudgeDue({ n: 1, at: t0 }, t0 + 2 * DAY)).toBe(false);
    expect(nudgeDue({ n: 1, at: t0 }, t0 + 3 * DAY)).toBe(true);
    expect(nudgeDue({ n: 2, at: t0 }, t0 + 13 * DAY)).toBe(false);
    expect(nudgeDue({ n: 2, at: t0 }, t0 + 14 * DAY)).toBe(true);
    expect(nudgeDue({ n: 3, at: t0 }, t0 + 400 * DAY)).toBe(false);
    expect(nudgeDue({ n: 1, at: t0, off: true }, t0 + 400 * DAY)).toBe(false);
  });

  it('记在本机：提一次加一；说了别再提就不再提', () => {
    memoryStorage();
    expect(readNudge()).toBeNull();
    noteNudged(t0);
    noteNudged(t0 + 3 * DAY);
    expect(readNudge()).toEqual({ n: 2, at: t0 + 3 * DAY, off: false });
    stopNudging();
    expect(nudgeDue(readNudge(), Date.now() + 400 * DAY)).toBe(false);
  });

  it('存坏了当没提过；连存都存不了（无痕）也不报错', () => {
    memoryStorage({ 'velvet:installNudge.v1': '{坏的' });
    expect(readNudge()).toBeNull();
    memoryStorage({ 'velvet:installNudge.v1': '{"n":"x"}' });
    expect(readNudge()).toEqual({ n: 0, at: 0, off: false });
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } });
    expect(readNudge()).toBeNull();
    expect(() => noteNudged()).not.toThrow();
  });
});

describe('步骤', () => {
  const ALL: InstallWay[] = ['prompt', 'ios-safari', 'ios-safari-old', 'ipad-safari', 'ipad-safari-old', 'ios-chrome', 'ios-other', 'inapp', 'mac-safari', 'android-menu', 'desktop-chromium', 'desktop-other'];

  it('每一种都有步骤、有标题', () => {
    for (const way of ALL) {
      const steps = installSteps(ctx({ way }));
      expect(steps.length, way).toBeGreaterThan(0);
      expect(new Set(steps.map(s => s.id)).size, way).toBe(steps.length);
      expect(steps.every(s => text(s.parts).length > 2), way).toBe(true);
      expect(installTitle(way).length, way).toBeGreaterThan(3);
    }
  });

  it('iPhone：新版 Safari 先点「…」，旧版在底栏正中间；都落到「添加到主屏幕」', () => {
    const now = installSteps(ctx({ way: 'ios-safari' }));
    expect(text(now[0].parts)).toBe('点地址栏右边的[dots]，再点[share]共享');
    expect(text(now[1].parts)).toContain('添加到主屏幕');
    expect(text(now[2].note)).toContain('作为网页 App 打开');
    const old = installSteps(ctx({ way: 'ios-safari-old' }));
    expect(text(old[0].parts)).toBe('点屏幕底下正中间的[share]');
    expect(old.map(s => text(s.parts) + text(s.note)).join()).not.toContain('作为网页 App 打开');
  });

  it('已经有档案：先导出备份，最后回来选它；还没建档的没有这两步', () => {
    const steps = installSteps(ctx({ way: 'ios-safari', hasArchive: true }));
    expect(steps.map(s => s.id)).toEqual(['carry', 'menu', 'add', 'confirm', 'open']);
    expect(steps[0].action).toBe('backup');
    expect(text(steps[0].note)).toBe('主屏幕上的是单独一份，第一次打开是空的');
    expect(text(steps[4].parts)).toBe('从主屏幕打开，点「搬过来」选备份');
    expect(steps[4].note).toBeUndefined();
    expect(installSteps(ctx({ way: 'ios-safari' })).map(s => s.id)).toEqual(['menu', 'add', 'confirm']);
  });

  it('登录了云端：说清楚哪些光登录拉不回来', () => {
    const some = installSteps(ctx({ way: 'ios-safari', hasArchive: true, loggedIn: true, localOnly: ['记账', '愿望'] }));
    expect(text(some[some.length - 1].note)).toBe('直接登录同一个账号也行，不过记账、愿望没上云，要靠备份带过去');
    const none = installSteps(ctx({ way: 'ios-safari', hasArchive: true, loggedIn: true }));
    expect(text(none[none.length - 1].note)).toBe('直接登录同一个账号也行');
  });

  it('微信里下不了文件：改成复制备份、到那边粘贴', () => {
    const steps = installSteps(ctx({ way: 'inapp', app: '微信', hasArchive: true }));
    expect(steps[0].action).toBe('copyBackup');
    expect(text(steps[0].note)).toContain('只存在微信里');
    expect(text(steps[steps.length - 1].parts)).toContain('粘贴');
    expect(text(installSteps(ctx({ way: 'inapp', ios: false }))[1].parts)).not.toContain('Safari');
  });

  it('安卓、电脑装完还是同一份数据：没有搬家那两步', () => {
    for (const way of ['prompt', 'android-menu', 'desktop-chromium', 'desktop-other'] as const) {
      expect(installSteps(ctx({ way, ios: false, hasArchive: true })).some(s => s.action), way).toBe(false);
    }
  });
});

describe('小卡和设置里的字', () => {
  it('iPhone：说好处，也说记录要自己带过去；不拿「会清掉记录」吓人（那条规矩过时了）', () => {
    for (const way of ['ios-safari', 'ios-safari-old', 'ipad-safari', 'ios-chrome', 'ios-other'] as const) {
      const { title, body } = nudgeCopy(way, null, true);
      expect(title, way).toBe('放到主屏幕上用');
      expect(body, way).toContain('记录要带过去');
      expect(body, way).not.toMatch(/清掉|清空|7 天|一周/);
    }
  });

  it('安卓和电脑：说清楚记录还是这一份', () => {
    expect(nudgeCopy('prompt', null, true)).toMatchObject({ title: '放到桌面上用', action: '添加' });
    expect(nudgeCopy('prompt', null, false)).toMatchObject({ title: '装到桌面', action: '安装' });
    expect(nudgeCopy('prompt', null, true).body).toContain('还是这一份');
  });

  it('叫法跟着地方走：主屏幕 / 程序坞 / 桌面', () => {
    expect(placeOf('ios-chrome')).toBe('主屏幕');
    expect(placeOf('mac-safari')).toBe('程序坞');
    expect(placeOf('prompt')).toBe('桌面');
    expect(installTitle('mac-safari')).toBe('添加到程序坞');
    expect(installTitle('inapp')).toBe('换浏览器打开');
  });

  it('在哪个 App 里开的，认得出就写名字，认不出也读得通', () => {
    expect(nudgeCopy('inapp', '微信', true).body).toBe('现在是在微信里开的网页，记录也只存在微信里。');
    expect(nudgeCopy('inapp', null, true).body).toBe('现在是在别的 App 里开的网页，换个地方打开就看不到这里的记录。');
    expect(welcomeInstallCopy('inapp', '微信').body).toBe('在微信里建的档，换个地方就看不到了。');
    expect(welcomeInstallCopy('inapp', '微信').title).toBe('先换浏览器打开');
    // 浏览器里打开的那条只有正文和按钮，没有标题（审文案时定的）
    expect(welcomeInstallCopy('ios-safari', null)).toEqual({ body: '在浏览器里建的档，从主屏幕打开看不到。', action: '怎么加' });
  });
});
