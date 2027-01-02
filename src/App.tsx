import { useEffect, useLayoutEffect, useState, useRef, useCallback, useMemo, useSyncExternalStore, lazy, Suspense } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CrossIcon } from '@/components/icons';
import { Mark } from '@/ui/Mark';
import { useAppStore, toLocalDateKey } from '@/store';
import { useCloudStore } from '@/store/cloud';
import { readLastSync, trySyncInBackground, tryCatchUp, beginBoot, noteBootLoaded } from '@/services/sync';
import { pb as pbClient } from '@/services/pocketbase';
import { SyncHost } from '@/components/sync/SyncHost';
import { Sidebar, BottomNav } from '@/components/Navigation';
import { useUnlocksHeld } from '@/ui/unlockHold';
// 欢迎页 / 黑猫窗 / 回归面板改按需分包（第 4 轮，主包瘦身）：都不在首屏关键路径上
const WelcomeModal = lazy(() => import('@/components/WelcomeModal').then(m => ({ default: m.WelcomeModal })));
import { AchievementUnlockModal, LevelUpModal, SkillUnlockModal } from '@/components/cheer/shows';
import { SplashScreen } from '@/components/SplashScreen';
import type { SplashScreenProps } from '@/components/SplashScreen';
import type { ReturnPayload, Settings } from '@/types';
import { resolveBottomNav } from '@/utils/bottomNav';
import { ACHIEVEMENT_UNLOCK_LINES, DEFAULT_ACHIEVEMENT_UNLOCK_LINES } from '@/constants';
import { db } from '@/db';
// 首页三个频道变体：中性/黄用这份（也是 default 路由的兜底，故静态），
// 蓝/红各有一份 1:1 重绘稿——**一次会话只可能用到其中一份**，全静态导入等于
// 让每个用户都下载并解析另外两套自己永远看不到的首页（v2.6.5 性能整改 C10）。
import { Dashboard } from '@/pages/Dashboard';
// P3R（蓝主题）页面变体：p3-redraw 设计稿 1:1（channel==='p3' 时替换默认形态）
const DashboardP3 = lazy(() => import('@/pages/p3/DashboardP3').then(m => ({ default: m.DashboardP3 })));
// P5R（红主题）页面变体：P5UI 设计稿 1:1（channel==='p5' 时替换默认形态）
const DashboardP5 = lazy(() => import('@/pages/p5/DashboardP5').then(m => ({ default: m.DashboardP5 })));
import { PackTrialBar } from '@/components/themepack/PackTrialBar';
import { packStage, usePack, usePackForm, usePackImage } from '@/themepack/runtime';
import { SlotScope } from '@/themepack/SlotScope';
import { useShellChannel, useUiChannel } from '@/ui/useUiChannel';
import { syncDarkClass, themeToChannel } from '@/ui/channel';
import './components/classic/classic.css';
import { getLayoutModeVersion, isPhoneLayout, subscribeLayoutMode } from '@/ui/layoutMode';
const Achievements = lazy(() => import('@/pages/Achievements').then(m => ({ default: m.Achievements })));
const Statistics = lazy(() => import('@/pages/Statistics').then(m => ({ default: m.Statistics })));
const Settings = lazy(() => import('@/pages/Settings').then(m => ({ default: m.Settings })));
const SettingsHub = lazy(() => import('@/pages/settings/SettingsHub').then(m => ({ default: m.SettingsHub })));
// 行动页（任务+记录合并，v2.5 五格 IA）；旧 'todos'/'activities' 路由也映射到它（见 renderPage）
const Actions = lazy(() => import('@/pages/Actions').then(m => ({ default: m.Actions })));
const Astrology = lazy(() => import('@/pages/Astrology').then(m => ({ default: m.Astrology })));
const Cooperation = lazy(() => import('@/pages/Cooperation').then(m => ({ default: m.Cooperation })));
const Hideout = lazy(() => import('@/pages/Hideout').then(m => ({ default: m.Hideout })));
// 菜单宫格页（v2.5 五格 IA）：activities / settings / achievements 等入口收纳于此
const Menu = lazy(() => import('@/pages/Menu').then(m => ({ default: m.Menu })));
// 账号与数据页（设置拆解 PR）：「数据管理 + 云同步」从 Settings 迁出，入口在菜单宫格
const Account = lazy(() => import('@/pages/Account').then(m => ({ default: m.Account })));
// 心相记账页（F5）
const Ledger = lazy(() => import('@/pages/Ledger').then(m => ({ default: m.Ledger })));
// 逆境试炼（番茄钟，第 38 批 m）
const Trial = lazy(() => import('@/pages/Trial').then(m => ({ default: m.Trial })));
const BattleArena = lazy(() => import('@/components/battle/BattleArena').then(m => ({ default: m.BattleArena })));
import { OrphanImagesPrompt } from '@/components/OrphanImagesPrompt';
import { TrialStripFloat } from '@/components/trial/TrialStrip';
import { BigDealClearCutIn } from '@/components/bigdeal/BigDealClearCutIn';
import { sweepDanmakuApprovals } from '@/services/danmakuWatch';
// 第 38 批 bb：年终总结的开场从首页、成长总结、归档、「信写好了」都能放，挂在最外层，换页不断
const AnnualShowHost = lazy(() => import('@/components/annual/AnnualShowHost'));
const ReturnPanel = lazy(() => import('@/components/return/ReturnPanel').then(m => ({ default: m.ReturnPanel })));
import { WishProgressCutIn } from '@/components/wish/WishProgressCutIn';
import { OrgCelebrationCutIn } from '@/components/org/OrgCelebrationCutIn';
import { WishProposalDialog } from '@/components/wish/WishProposalDialog';
// F6 黑猫对话窗（portal 到 body 的全屏 overlay；入口在 Sidebar / BottomNav 中央 ◈）
const NavigatorWindow = lazy(() => import('@/components/navigator/NavigatorWindow').then(m => ({ default: m.NavigatorWindow })));
import { primeCurrentTheme } from '@/utils/feedback';
import { usesNewSettingsUi } from '@/utils/settingsUi';
import { bootStage, bootDone, getBootInfo, ackBootFailures, collectBootDiagnostics } from '@/utils/bootGuard';
import { splashDue } from '@/utils/splashWhen';
import { noteBootColor } from '@/utils/bootColor';
import { initBgm, unlockBgm } from '@/utils/bgm';
import { PWAUpdateToast } from '@/components/PWAUpdateToast';
import { InstallNudge } from '@/components/install/InstallNudge';
import { GuideDock } from '@/components/guide/GuideDock';
import { ActDock } from '@/components/flow/ActDock';
import { VoiceDock } from '@/components/themepack/VoiceDock';
import { getFlow, useFlow } from '@/flow';
import { goPage, pageOpen } from '@/flow/acts';
import { AIJobsBanner } from '@/components/AIJobsBanner';
import { useAnnualShow } from '@/utils/annualShow';
import { setBarStyle } from '@/utils/nativeBars';
import { initNativeCalendar } from '@/utils/nativeCalendar';
import { initKeepAlive } from '@/utils/nativeKeepAlive';
import { initSystemAudio } from '@/utils/nativeAudio';
import { CallingCardCutIn } from '@/components/callingCard/CallingCardCutIn';
import { isNative } from '@/utils/native';
import { isIosStandalone, isStandaloneWindow } from '@/utils/platform';
import { warmDisplayFontShards } from '@/utils/fontWarmup';
import { checkForUpdate } from '@/utils/appUpdate';
import { tryHandleBack } from '@/utils/useBackHandler';
import { initBoldnessRuntime, schedulePerfSample, setStillByPace, setStraightenMode } from '@/utils/boldness';
import { setPace } from '@/utils/motion';
import { TransitionLayer } from '@/components/transition/HeavyTransition';
import { MenuPass } from '@/components/transition/MenuPass';
import { PageArrived, PageSwitcher } from '@/components/transition/PageSwitcher';
import { P4StageDecor } from '@/ui/p4Kit';
import { awardTitleOf, skillNameOf } from '@/utils/builtinText';
import { useCopyVersion } from '@/i18n/core';

/** 这次启动放不放开屏：只问一次。「每天第一次」问的时候就把今天记下了，再问一遍会变成不放 */
let dueNow: boolean | undefined;

/**
 * 「加载中」页（第 12 轮）：初始化实测 0.03～0.14s，平时根本来不及看见；只有初始化比开屏动画还慢
 * （升级后第一次建表、安卓旧进程还占着数据库、数据特别多的机器）才轮到它。600ms 内完成就什么都不画——
 * 一闪而过的字比空白更扎眼；超过才出圈，并写明在等什么。
 */
function BootLoading() {
  const [show, setShow] = useState(false);
  // 看门狗（紧急修复 #1）：20 秒还没读完就给出路——重新加载 / 复制诊断信息
  const [stuck, setStuck] = useState(false);
  const [copied, setCopied] = useState<null | boolean>(null);
  useEffect(() => {
    const t = window.setTimeout(() => setShow(true), 600);
    const t2 = window.setTimeout(() => setStuck(true), 15000); // 第 22 批：20 → 15 秒
    return () => { window.clearTimeout(t); window.clearTimeout(t2); };
  }, []);
  const copy = async () => {
    try {
      const d = await collectBootDiagnostics();
      await navigator.clipboard.writeText(JSON.stringify(d, null, 1));
      setCopied(true);
    } catch { setCopied(false); }
  };
  return (
    <div className="min-h-screen flex items-center justify-center boot-wait">
      {show && (
        <div className="text-center px-6">
          <i aria-hidden className="boot-mark" />
          <p>正在读取本地数据…</p>
          {stuck && (
            <div className="mt-5 text-xs text-gray-500 dark:text-gray-400 space-y-3" data-testid="boot-stuck">
              <p>等了 15 秒还没读完。多半是上次没关干净，本地数据库还被占着，重新加载一般就好。</p>
              <div className="flex gap-2 justify-center">
                <button onClick={() => window.location.reload()} className="px-3 py-1.5 rounded-lg bg-blue-500 text-white font-semibold">重新加载</button>
                <button onClick={() => void copy()} className="px-3 py-1.5 rounded-lg bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-200 font-semibold">
                  {copied === true ? '已复制，发给开发者' : copied === false ? '复制失败' : '复制诊断信息'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** lazy 页分包没到时的占位：首页变体留白；其它页 400ms 内到了也不闪字 */
function LazyFallback({ blank }: { blank: boolean }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (blank) return;
    const t = window.setTimeout(() => setShow(true), 400);
    return () => window.clearTimeout(t);
  }, [blank]);
  return show ? <div className="flex items-center justify-center h-64 text-gray-400">加载中…</div> : <div className="h-64" />;
}

/**
 * 页面分包预热清单，分**烫**与**温**两档。
 *
 * 这些页走 lazy()，chunk 直到首次导航才开始下载——用户感知就是"第一次点进某个页
 * 要顿一下、先闪一下『加载中…』"。这里把同样的动态 import 再列一份：Vite 对同一
 * 模块说明符的 import() 是同一个 chunk，预热完 lazy() 的 promise 立刻 resolve，
 * 导航零等待。
 *
 * ── 烫：底部导航的三个去处 ──────────────────────────────
 * 底部栏上那三格（出厂是 行动 / 羁绊 / 菜单，用户可以在设置里换，见 utils/bottomNav）是用户离开首页的
 * **高频落点**，等空闲再取来不及（用户上报：切页时闪到了"正在加载"）。开屏一结束就连着取，
 * 不走 requestIdleCallback——闲不闲不重要，这三个反正一定会用到，早取早完事。
 * 最多三个：烫档要赶在帧率采样窗之前跑完（见下面预热 effect 的说明），不能因为换了栏就多取。
 *
 * ── 温：其余的页 ────────────────────────────────────
 * 进这些页至少要多点一步，用户对"第一次进去顿一下"的容忍度高得多。
 * 保持原来的节奏：空闲时一次一个，不和首屏抢主线程。
 */
const PAGE_CHUNKS: Record<string, () => Promise<unknown>> = {
  actions: () => import('@/pages/Actions'),
  menu: () => import('@/pages/Menu'),
  cooperation: () => import('@/pages/Cooperation'),
  statistics: () => import('@/pages/Statistics'),
  astrology: () => import('@/pages/Astrology'),
  ledger: () => import('@/pages/Ledger'),
  trial: () => import('@/pages/Trial'),
  account: () => import('@/pages/Account'),
  // 设置页有新旧两套，取用户现在用的那一套
  settings: () => (usesNewSettingsUi(useAppStore.getState().settings) ? import('@/pages/settings/SettingsHub') : import('@/pages/Settings')),
  achievements: () => import('@/pages/Achievements'),
  battle: () => import('@/components/battle/BattleArena'),
};
/** 温档的先后（没放上底部栏的才轮得到）：出厂三格在前——被换下去的页多半还是常去 */
const WARM_ORDER = ['actions', 'menu', 'cooperation', 'statistics', 'astrology', 'ledger', 'trial', 'account', 'settings', 'achievements', 'battle'];

/** 这一次开机的烫 / 温两张清单：烫 = 底部栏上的三个去处（「任务」「记录」两格都落在行动页，算一个） */
function preheatPlan(settings: Settings): { hot: Array<() => Promise<unknown>>; warm: Array<() => Promise<unknown>> } {
  const hotIds: string[] = [];
  for (const id of resolveBottomNav(settings)) {
    const page = id === 'todos' || id === 'activities' ? 'actions' : id;
    if (PAGE_CHUNKS[page] && !hotIds.includes(page)) hotIds.push(page);
  }
  return {
    hot: hotIds.map(id => PAGE_CHUNKS[id]),
    warm: WARM_ORDER.filter(id => !hotIds.includes(id)).map(id => PAGE_CHUNKS[id]),
  };
}

/**
 * 首页变体的**即时**预热（与上面那份空闲预热不同）。
 *
 * 首页是落地页，不能等空闲——但也不该三份全打进主包。折中：知道频道的那一刻
 * 立刻取对应那一份。开屏动画有 2.6s，本地读一个 chunk 远用不了那么久，
 * 用户看到的仍是「开屏结束即首页」。切主题也会走这里，提前把新皮取好。
 */
const DASHBOARD_CHUNK: Record<string, (() => Promise<unknown>) | undefined> = {
  p3: () => import('@/pages/p3/DashboardP3'),
  p5: () => import('@/pages/p5/DashboardP5'),
};

const onIdle = (cb: () => void, timeout = 2000) => {
  const w = window as Window & { requestIdleCallback?: (cb: IdleRequestCallback, o?: { timeout: number }) => number };
  if (typeof w.requestIdleCallback === 'function') return w.requestIdleCallback(cb, { timeout });
  return window.setTimeout(cb, 200);
};

/**
 * 刷新登录被拒到底算不算「登录失效」（第 31 批）：401 算；403 只有 PocketBase 自己回的（带 JSON 错误说明）才算——
 * 线路上的 CDN / 防火墙拦截也会回 403（HTML 页面，SDK 解析不出说明），以前一并当成登录失效把人登出了。
 */
function isAuthRejected(err: { status?: number; response?: { message?: unknown } } | undefined): boolean {
  if (err?.status === 401) return true;
  if (err?.status === 403) return typeof err.response?.message === 'string' && err.response.message.length > 0;
  return false;
}

/** 这几样里有一样换了就加一 */
const useRev = (now: readonly unknown[]): number => {
  const seen = useRef({ was: now, n: 0 });
  if (now.some((x, i) => x !== seen.current.was[i])) seen.current = { was: now, n: seen.current.n + 1 };
  return seen.current.n;
};

/** 真有画面的页名。别的（旧版本留下的 'terminal' 之类）一律算首页：首页常驻着，不能在它旁边再搭一张 */
const PAGES = new Set(['dashboard', 'actions', 'todos', 'activities', 'achievements', 'statistics', 'settings', 'battle', 'astrology', 'cooperation', 'hideout', 'menu', 'account', 'ledger', 'trial']);

/** 蓝频道的系统栏颜色：顶上接水面那一档，底下接底栏。直接读 p3r/sea.css 的变量，粉、夜间、主题包换色都跟着 */
const seaStage = () => {
  const css = getComputedStyle(document.documentElement), v = (name: string, or: string) => css.getPropertyValue(name).trim() || or;
  return { color: v('--sea-bed-top', '#1c6be8'), bar: v('--sea-bed-bar', '#050f66') };
};

function App() {
  /**
   * 逐字段订阅（v2.6.5 性能整改 A2）。
   *
   * 这里原本是一句无选择器的 `useAppStore()`：zustand 于是把**整个 state 对象**
   * 当订阅目标，任何一次 set() 都让 App 重渲染——而 App 是全站的根，它一动，
   * 侧栏、底导、当前页全部跟着 reconcile。记一笔账、勾一个任务、
   * 同步落库、逆流衰减……每一下都是一次全树重算。
   *
   * 拆开之后每个订阅各自用 Object.is 比对：动作（initializeApp/setXxx）是建 store
   * 时定死的引用，永远相等；currentPage / modalBlocker 是标量；只有 user / settings
   * 这两个对象在各自被写时才触发，这是应该的。
   */
  // 换了主题包的文案或界面语言：正开着的那一页也当场换
  const copyRev = useCopyVersion();
  const currentPage = useAppStore(s => s.currentPage);
  const initializeApp = useAppStore(s => s.initializeApp);
  const user = useAppStore(s => s.user);
  const settings = useAppStore(s => s.settings);
  const modalBlocker = useAppStore(s => s.modalBlocker), unlocksHeld = useUnlocksHeld();
  /** 解锁画面先等等：手头的弹窗没关，或者战斗、战利品、领奖屏还没收完 */
  const unlocksWait = modalBlocker || unlocksHeld;
  const annualShow = useAnnualShow(s => !!s.stage);
  const levelUpNotification = useAppStore(s => s.levelUpNotification);
  const setLevelUpNotification = useAppStore(s => s.setLevelUpNotification);
  const achievementNotification = useAppStore(s => s.achievementNotification);
  const setAchievementNotification = useAppStore(s => s.setAchievementNotification);
  const skillNotification = useAppStore(s => s.skillNotification);
  const setSkillNotification = useAppStore(s => s.setSkillNotification);
  // P3R 页面变体分流：蓝主题 → p3-redraw 设计稿形态
  const uiChannel = useUiChannel();
  // 主题包：底色、底图、首页版式都由它给；没用包时全是空的，下面走原来的分支
  const pack = usePack();
  const homeForm = usePackForm('home');
  const shell = useShellChannel(), homeChannel = homeForm ? themeToChannel(homeForm) : shell;
  const packDark = settings.darkMode && uiChannel !== 'p5';
  const stage = pack ? packStage(packDark) : null;
  // 蓝频道（蓝 / 粉，和借它打底的主题包）的页面是一片深海（p3r/sea.css 的 .sea-bed）：系统栏、过场露出来的底都跟着它，不再是白的
  const sea = uiChannel === 'p3';
  const stageColor = stage?.color, stageBar = stage?.bar ?? (sea ? 'var(--sea-bed-bar, #050f66)' : uiChannel === 'p5' ? '#000000' : undefined), stageDark = stage?.dark ?? (sea ? true : undefined);
  const stageLight = usePackImage('stage.light'), stageNight = usePackImage('stage.dark');
  const stageImage = packDark ? stageNight ?? stageLight : stageLight ?? stageNight;
  // 底图、底色哪一样变了，常驻的几页才跟着重铺一次
  const groundRev = useRev([settings.backgroundImage, settings.backgroundOpacity, stageImage, stage?.color]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showSplash, setShowSplash] = useState(true);
  // 启动看门狗（紧急修复 #1）：连续两次没走完 → 安全模式（轻开屏、不预热）+ 首页横幅可复制诊断
  const bootInfo = useMemo(() => getBootInfo(), []);
  const [bootNotice, setBootNotice] = useState(() => getBootInfo().safeMode);
  const [bootCopied, setBootCopied] = useState<null | boolean>(null);
  const [splashPrefs, setSplashPrefs] = useState<Pick<SplashScreenProps, 'splashStyle' | 'splashSpeed'> | null>(null);
  const primedRef = useRef(false);
  // 记录上次打开时的日期，用于检测隔天回来
  const lastDateRef = useRef(toLocalDateKey());
  /** 上次续期登录的时间：回前台每 6 小时最多续一次（以前只在冷启动续，App 常驻后台一两周就过期、同步悄悄空转） */
  const lastAuthRefreshRef = useRef(Date.now());
  // Android 返回键：双击退出提示
  const [showBackToast, setShowBackToast] = useState(false);
  const lastBackPressRef = useRef(0);
  const backToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // 旧版密码重置邮件兜底：过去的 PB 默认模板会生成
  // `https://the-velvet.com/_/#/auth/confirm-password-reset/TOKEN` 形式的链接。
  // 迁移到 /reset-password 之后这些旧邮件点进来会落到 SPA fallback，
  // 进入主 App 看起来"啥也没发生"。这里做一次启动检测 → 显示顶部横幅提示。
  // token 在 hash 里，nginx 看不见无法重定向，所以兜底只能做到"告知并引导"。
  const [staleResetNotice, setStaleResetNotice] = useState(false);
  useEffect(() => {
    try {
      const path = window.location.pathname;
      const hash = window.location.hash;
      if (path.startsWith('/_/') && /confirm-password-reset/i.test(hash)) {
        setStaleResetNotice(true);
        // 清理 URL，避免用户刷新后再次看到同一条提示
        window.history.replaceState(null, '', '/');
      }
    } catch { /* SSR / 异常环境直接忽略 */ }
  }, []);

  // 首页变体即时预热：频道一确定就取那一份（见 DASHBOARD_CHUNK）。
  // 放在所有提前 return 之上——开屏期间正是最该预热的时候。
  useEffect(() => { if (bootInfo.safeMode) return; void DASHBOARD_CHUNK[homeChannel]?.(); }, [homeChannel, bootInfo.safeMode]);

  // 快速预加载开屏动画设置，确保 splash 使用用户选中的样式
  useEffect(() => {
    bootStage('splash');
    db.settings.get('default').then(s => {
      // 设置里关掉了、或者选了「每天第一次」而今天已经放过：直接进门
      const due = (dueNow ??= splashDue(s?.splashWhen));
      // 诊断里能看出卡在哪一套开屏（第 22 批）
      bootStage(`splash:${due ? s?.splashStyle ?? 'velvet' : 'off'}`);
      if (!due) setShowSplash(false);
      if (s) setSplashPrefs({ splashStyle: s.splashStyle, splashSpeed: s.splashSpeed });
      else setSplashPrefs({});
    }).catch(() => { bootStage('splash:settings-failed'); setSplashPrefs({}); });
  }, []);

  useEffect(() => {
    const init = async () => {
      try {
        setIsLoading(true);
        setError(null);
        // 第 38 批 i：开机的同时去看一眼云端有没有别的设备的新内容（不挡下面的读库；没登录 / 离线 / 刚看过什么都不发）。
        // 开机尾巴里会自动改数据的那几步（清扫、同伴每日维护、委托自动领取）会等它一下，跑在拉下来的新数据上——
        // 见 services/sync 的 beginBoot。安全模式不看云端（启动看门狗已经判定开机有问题，少一步是一步）
        beginBoot({ skipCatchUp: bootInfo.safeMode });
        // 首屏必需的那一截：用户 / 设置 / 核心表 / 今日塔罗（实测 0.03～0.14s）；其余见下面 finishBoot
        bootStage('init');
        await initializeApp({ deferTail: true });
        // 任务×终端二合一（TASKS_MERGE_PRD 批1）：一次性数据迁移（内部防重入，已迁则瞬时返回）。
        // 失败不阻塞启动：按根逐个迁移天然可重入，下次启动续跑
        try {
          bootStage('migrate');
          await useAppStore.getState().runTasksMergeMigration();
        } catch (e) {
          console.warn('[velvet] tasks-merge migration failed; will retry next boot', e);
        }
      } catch (err) {
        console.error('App initialization error:', err);
        setError(err instanceof Error ? err.message : '初始化失败');
      } finally {
        setIsLoading(false);
        // 首屏那一截读完了（成功失败都要报）：等着落库的同步可以写了
        noteBootLoaded();
      }
      // 首屏之后的尾巴（第 12 轮）：命运 / 长占 / 宣告卡清扫 / 同伴维护 / 谏言 / 记账 / 愿望——
      // 以前全串在「加载中」页后面等，现在首页先画、它们在后台接着读；通知排程等它们到齐再排
      try {
        bootStage('tail');
        await useAppStore.getState().finishBoot();
      } catch (e) {
        console.warn('[velvet] boot tail failed', e);
      }
      void useAppStore.getState().syncNotifications(); // F2a：启动后排程本地通知
      // 第 38 批 i：开机时没看成云端的（安全模式 / 节流内）这里再试一次：有别处的新内容、且本机那张表没动过才拉；不挡启动、内部节流
      void tryCatchUp();
      // 第 29 批 · 原生桥：日历闹钟能力 / AI 后台续命（网页版与旧包都静默）；安卓沉浸式 inset 挪到了 main.tsx 最前面（第 33 批）
      void initNativeCalendar();
      initKeepAlive();
      initSystemAudio();
      // 第 27 批 ⑤：上次没写完就被关掉的区层 / 伪神显形，按盘上的材料接回内存（战场页会提示「让它说完」）
      void import('@/utils/revealJobs').then(m => m.restoreRevealJobs());
      // 自动撰写上一期总结（v2.7.0.6，默认开）：新周期第一次打开时后台补写，写好后各渠道提醒一次
      void import('@/utils/autoSummary').then(m => m.maybeAutoWriteSummaries());
      // 没打开 App 时做的（通知栏里写的、桌面上勾的）：算进来；早就做满却没算完成的长期任务：补上（第 38 批 ii / jj）
      void import('@/utils/outside').then(m => m.openOutside());
      // 逆境试炼（第 38 批 m）：上次没走完的那一场接回来；App 关着的时候到点了的，这里按到点那一刻结算
      void import('@/utils/trialRun').then(m => { m.hydrateTrial(); return import('@/utils/trialSound'); }).then(m => m.initTrialSound());
    };

    init();
  }, [initializeApp]);

  // 打开先到哪页（第 51 批 d，用法里排的）：只管刚开机、还停在首页的这一次；点通知、点小组件进来的听它们的
  const began = useRef(false);
  useLayoutEffect(() => {
    if (began.current || isLoading || !user) return;
    began.current = true;
    const to = getFlow().start, st = useAppStore.getState();
    if (to !== 'dashboard' && st.currentPage === 'dashboard' && pageOpen(to, st.settings)) goPage(to);
  }, [isLoading, user]);

  /**
   * 页面分包预热。两条时间线，都锚在**开屏结束**那一刻（本 effect 的 showSplash 闸）。
   *
   * 烫档（底部栏上的三个去处，出厂是行动/羁绊/菜单）：立刻起跑、连着取，不等空闲。
   * 温档：5200ms 之后再空闲逐个取。
   *
   * 为什么温档要压到 5200ms —— 预热不只是下载：import() 还要在主线程 compile +
   * 执行模块顶层，单个 chunk 的编译**不可打断**（Cooperation 连带 404K 图表库，
   * 低端安卓上是个 100~300ms 的 long task）。而 boldness 的首开帧率采样窗就在
   * 开屏结束之后不远，采到的低帧率若其实是预热造成的，会被写成**永久** D0 标记，
   * 且「校直模式」开关撤不掉（boldness.ts 的单向闸）——中端机被无辜降级。
   * 烫档同样绕开采样窗：它跑在窗口**之前**（配套把 SAMPLE_SETTLE_MS 抬到 3000ms，
   * 见 boldness.ts），温档跑在窗口**之后**，采样窗夹在两者中间的安静地带。
   */
  useEffect(() => {
    if (isLoading || showSplash || !user || bootInfo.safeMode) return;
    let cancelled = false;
    // 清单按这一刻的底部栏定（之后在设置里换了栏不重排：换上来的页第一次点进去照常按需加载）
    const plan = preheatPlan(useAppStore.getState().settings);

    // 烫：连着取，取完一个立刻取下一个
    let h = 0;
    const hot = () => {
      if (cancelled || h >= plan.hot.length) return;
      plan.hot[h++]()
        .catch(() => { /* 预热失败不影响真正导航时的重试 */ })
        .then(() => { if (!cancelled) hot(); });
    };
    hot();

    // 温：等采样窗过去，再空闲逐个取
    let w = 0;
    const warm = () => {
      if (cancelled || w >= plan.warm.length) return;
      plan.warm[w++]()
        .catch(() => { /* 同上 */ })
        .then(() => { if (!cancelled) onIdle(warm); });
    };
    const kick = window.setTimeout(() => onIdle(warm), 5200);
    return () => { cancelled = true; clearTimeout(kick); };
  }, [isLoading, showSplash, user]);

  // 订阅云端登录状态变化（PocketBase token 刷新 / 登出）
  useEffect(() => {
    const unsub = useCloudStore.getState().initAuthListener();
    return unsub;
  }, []);

  // 登录状态切换时拉 / 清 social 数据（好友 + 通知）
  useEffect(() => {
    // 退订句柄（第 31 批：以前写成 promise 里 return，effect 清理时拿不到，开发模式下会订两份）
    let unsub: (() => void) | undefined;
    let cancelled = false;
    import('@/services/social').then(({ loadSocial, resetSocial }) => {
      if (cancelled) return;
      let isLogged = useCloudStore.getState().cloudUser !== null;
      if (isLogged) void loadSocial({ force: true });
      unsub = useCloudStore.subscribe((state) => {
        const nowLogged = state.cloudUser !== null;
        if (nowLogged === isLogged) return;
        isLogged = nowLogged;
        if (nowLogged) {
          void loadSocial({ force: true });
        } else {
          resetSocial();
        }
      });
    });
    return () => { cancelled = true; unsub?.(); };
  }, []);

  // 启动时若已有有效 token，静默刷新一次以延长有效期（避免每次进入都要重登）
  // 刷新失败（token 过期 / 服务端拒绝）→ 清除本地 token，用户下次再登录
  useEffect(() => {
    const client = pbClient;
    if (!client || !client.authStore.isValid) return;
    client
      .collection('users')
      .authRefresh()
      .catch((err: { status?: number; response?: { message?: unknown } }) => {
        // 只有服务端明确说 token 无效才清；离线（status 0）、服务端抖（5xx）不该把人登出
        if (isAuthRejected(err)) client.authStore.clear();
      });
  }, []);

  // 点了通知栏上走着的试炼倒计时（安卓前台服务那一条，不走下面的本地通知插件，第 38 批 x）
  useEffect(() => {
    void import('@/utils/trialNative').then((m) => m.onTrialOpen(() => useAppStore.getState().setCurrentPage('trial')));
  }, []);

  // 安卓常驻那条通知（第 38 批 ii）：按了「开始试炼」「助手」直接到那儿，「记一句」刚写下就来收；切回来时看看桌面上勾过没有（jj）
  useEffect(() => { if (isNative()) void import('@/utils/outside').then((m) => m.initOutside()); }, []);

  // 在桌面的「月历」组件上点了某一天：翻到记录页、日历选中那天（第 38 批 hh）
  useEffect(() => {
    if (!isNative()) return;
    let stop: (() => void) | undefined;
    let gone = false;
    void import('@/utils/deepLink')
      .then((m) => m.listenDayLinks((day) => {
        const st = useAppStore.getState();
        st.setActivitiesCalendarDay(day);
        st.setActionsSubTab('activities');
        st.setCurrentPage('actions');
        // 助手窗口盖在所有页面上面：上次没关的话，那天就被挡住了
        void import('@/store/navigator').then((n) => { const nav = n.useNavigatorStore.getState(); if (nav.isOpen) nav.close(); });
      }))
      .then((off) => { if (gone) off(); else stop = off; })
      .catch(() => { /* 插件不可用：点哪天都只是打开 App */ });
    return () => { gone = true; stop?.(); };
  }, []);

  // 点开通知：「成长总结写好了」直达那一份；一起进步的去首页 / 羁绊页（v2.7.0.6；仅原生平台有本地通知）
  useEffect(() => {
    if (!isNative()) return;
    let remove: (() => void) | undefined;
    void import('@capacitor/local-notifications').then(async ({ LocalNotifications }) => {
      const h = await LocalNotifications.addListener('localNotificationActionPerformed', (evt) => {
        const extra = evt.notification?.extra as { content?: string; summaryId?: string; key?: string; ref?: string | null } | undefined;
        // AI 后台任务写好了（第 27 批）：直达那个弹层
        if (extra?.content === 'aijob') {
          void import('@/utils/aiJobs').then((m) => m.openAIJobFromNotification(extra));
          return;
        }
        // 逆境试炼到点 / 休息结束（第 38 批 m）：去试炼页，回到前台的那一下它自己会结算
        if (extra?.content === 'trial') {
          useAppStore.getState().setCurrentPage('trial');
          return;
        }
        // 助手找你（第二批 C）：直接打开助手窗口，第一句就是要说的那件事
        if (extra?.content === 'assistant') {
          void import('@/store/navigator').then((m) => m.useNavigatorStore.getState().open());
          return;
        }
        // 一起进步（v2.7.0.6）：约好的事 / 被催了 → 首页的任务条；邀请 → 羁绊页
        if (extra?.content === 'together' || extra?.content === 'bond') {
          useAppStore.getState().setCurrentPage(extra.content === 'bond' ? 'cooperation' : 'dashboard');
          return;
        }
        if (extra?.content !== 'summary') return;
        const st = useAppStore.getState();
        void import('@/utils/reportNotice').then(({ requestOpenSummary }) => {
          requestOpenSummary(extra.summaryId);
          st.setActionsSubTab('activities');
          st.setCurrentPage('actions');
        });
      });
      remove = () => { void h.remove(); };
    }).catch(() => { /* 插件不可用：点通知就只是打开 App */ });
    return () => remove?.();
  }, []);

  // 恢复上次同步时间 + 监听切到后台时静默同步（只动变了的表，见 services/sync 的 trySyncInBackground）
  useEffect(() => {
    const last = readLastSync();
    if (last) useCloudStore.getState().setLastSyncAt(last);

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        // 切到后台：静默同步（本机的新改动推上去、云端别处的新内容拉下来；失败不扰民）
        void trySyncInBackground();
        // 桌面组件也趁这一下刷成最新（第 5 轮：以前切后台不推，组件停在进 App 前的样子）
        void import('@/utils/widgetSnapshot').then(m => m.pushWidgetSnapshotNow());
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    // 页面关闭前尝试一次（best-effort，浏览器可能不会等待异步完成）
    window.addEventListener('pagehide', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onVisibility);
    };
  }, []);

  // 切回前台时检查日期是否推进，若推进则重载数据（修复隔天打开不刷新）
  useEffect(() => {
    const { loadData, loadDailyDivination, sweepExpiredReadings, sweepCallingCards, syncNotifications } = useAppStore.getState();

    const handleVisibilityChange = async () => {
      if (document.visibilityState !== 'visible') return;
      const client = pbClient;
      if (client?.authStore.isValid && Date.now() - lastAuthRefreshRef.current > 6 * 3600_000) {
        lastAuthRefreshRef.current = Date.now();
        client.collection('users').authRefresh().catch((err: { status?: number; response?: { message?: unknown } }) => {
          if (isAuthRejected(err)) client.authStore.clear();
        });
      }
      // 切回前台顺手刷新 social（好友 + 通知）；30 秒节流在 loadSocial 内部已做
      if (useCloudStore.getState().cloudUser) {
        import('@/services/social').then(({ loadSocial }) => {
          void loadSocial();
        });
      }
      const today = toLocalDateKey();
      if (today !== lastDateRef.current) {
        lastDateRef.current = today;
        // 第 38 批 i：跨日的重载 / 清扫会动本机数据——先追平云端（限时 1.5 秒；没有别的设备在用时内部一小时才看一次），
        // 让它们跑在新数据上，别拿旧数据又改一遍
        await Promise.race([tryCatchUp({ fresh: true }), new Promise<void>(r => setTimeout(r, 1500))]);
        await loadData();
        await loadDailyDivination(); // 换日后重置今日塔罗状态
        await sweepExpiredReadings();
        // 跨日：扫一遍宣告卡，把跨过 targetDate 的自动归档（→ Dashboard 会触发 cut-in）
        await sweepCallingCards();
      }
      // F2a：每次切回前台重排本地通知，保持「快照」新鲜（条件已满足的提醒自然不再排程）
      void syncNotifications();
      // 第 38 批 i：切回前台也追平一次云端（另一台设备刚用过的话，这里把它的新内容接过来；内部节流）
      void tryCatchUp();
      // 跨周 / 跨月时 App 可能一直在后台没被杀：切回前台也检查一次要不要补写上一期总结
      void import('@/utils/autoSummary').then(m => m.maybeAutoWriteSummaries());
      // FS4 短期 C 路线：没有厂商推送通道，「你的弹幕过审了」靠开 App 时自查
      // （danmaku 集合刻意匿名，服务端根本不知道该推给谁）
      void sweepDanmakuApprovals();
      // 回归面板（§12）：也要挂在切回前台上——App 一直没被杀、只是在后台放了十天，
      // 这种情况冷启动那条 effect 永远不会再跑，只有这里能接住
      void useAppStore.getState().markAppOpened().then(p => { if (p) setReturnPayload(p); });
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    // 冷启动也扫一次：visibilitychange 只在"切回来"时触发，第一次打开不会响
    void sweepDanmakuApprovals();
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  // ── Android 返回键：分层处理 ───────────────────────────────
  // 优先级：
  //   1. 有注册的 back handler（Modal / 临时页）→ 关闭最顶层
  //   2. 当前 currentPage 不是 dashboard → 回到 dashboard
  //   3. 已经在 dashboard → "再次点击回到现实"，2 秒内再按则退出
  useEffect(() => {
    if (!isNative()) return; // 仅在原生平台生效

    let pluginListener: { remove: () => void } | null = null;

    const setup = async () => {
      const { App: CapApp } = await import('@capacitor/app');
      pluginListener = await CapApp.addListener('backButton', () => {
        // 步骤 1：交给栈顶注册的 back handler（BattleModal / VictoryModal 等）
        if (tryHandleBack()) return;

        // 步骤 2：非 dashboard 页 → 返回 dashboard
        // 例外：宫格子页（成就 / 统计 / 战场 / 设置 / 账号与数据）的入口都在「菜单」宫格
        // （v2.5 五格 IA），系统返回与 UI 返回必须同走菜单，避免「界面返回去菜单、系统返回
        // 去首页」的分裂。即便首页 widget 也能直达战场/统计，宫格化后这些页的归属是菜单。
        // menu 页本身不设特例：落入下方默认分支回 dashboard
        const store = useAppStore.getState();
        const gridSubPages = ['achievements', 'statistics', 'battle', 'settings', 'account', 'ledger', 'trial'];
        if (gridSubPages.includes(store.currentPage)) {
          store.setCurrentPage('menu');
          return;
        }
        // 据点页（第 7 轮）从羁绊页进，系统返回也回羁绊页
        if (store.currentPage === 'hideout') {
          store.setCurrentPage('cooperation');
          return;
        }
        if (store.currentPage !== 'dashboard') {
          store.setCurrentPage('dashboard');
          return;
        }

        // 步骤 3：dashboard 上执行双击退出
        const now = Date.now();
        const DOUBLE_PRESS_MS = 2000;
        if (now - lastBackPressRef.current < DOUBLE_PRESS_MS) {
          if (backToastTimerRef.current) clearTimeout(backToastTimerRef.current);
          setShowBackToast(false);
          CapApp.exitApp();
        } else {
          lastBackPressRef.current = now;
          setShowBackToast(true);
          if (backToastTimerRef.current) clearTimeout(backToastTimerRef.current);
          backToastTimerRef.current = setTimeout(() => {
            setShowBackToast(false);
            lastBackPressRef.current = 0;
          }, DOUBLE_PRESS_MS);
        }
      });
    };

    setup();

    return () => {
      pluginListener?.remove();
      if (backToastTimerRef.current) clearTimeout(backToastTimerRef.current);
    };
  }, []);

  // 斜界系统：大胆度拨盘运行时——恢复低帧率永久降级 flag（幂等）
  useEffect(() => {
    initBoldnessRuntime();
  }, []);

  // 首开帧率采样推迟到开屏动画结束后：采样窗口若撞上 splash 粒子循环
  // 会把启动期掉帧误判成永久降级（boldness.ts 文件头「采样时机」）
  useEffect(() => {
    if (showSplash) return;
    schedulePerfSample();
    // 在线版本核验（第 12 轮）：开屏结束 8 秒后查一次（24 小时一次、离线跳过、失败静默），不跟首屏抢
    const t = window.setTimeout(() => void checkForUpdate(), 8000);
    return () => window.clearTimeout(t);
  }, [showSplash]);

  // 「校直模式」→ <html data-boldness>；perf 永久降级优先级更高（boldness.ts 内保证）
  useEffect(() => {
    setStraightenMode(!!settings.straightenMode);
  }, [settings.straightenMode]);
  // 快慢（第 51 批 d，用法里的 pace）：弹簧、换页、弹窗跟着它；0 = 点了就到，走没有动画的那条路
  const { pace } = useFlow();
  useLayoutEffect(() => { setPace(pace || 1); setStillByPace(pace === 0); }, [pace]);

  // 同步 dark class 到 <html> 元素，使 index.css 中 html.dark 选择器可控制
  // body 的背景色 —— 修复 iOS PWA standalone 模式下安全区白色条带。
  // 经 syncDarkClass 闸门：红频道（P5）铁律不响应夜间，依赖里挂 theme 是因为
  // 切进/切出红主题时 .dark 要跟着摘/还（data-ui-channel 由 store 写点先行更新）。
  // 还在读库的时候 settings 是内存里的默认值（白天），按它摘掉 .dark 会先闪一下白：这时听 <html> 上已经挂好的
  useEffect(() => {
    if (!isLoading) syncDarkClass(settings.darkMode);
  }, [isLoading, settings.darkMode, user?.theme, uiChannel]);

  // iOS PWA standalone has its own safe-area handling. Mark it from JS because
  // display-mode media queries are not reliable across all iOS 26 PWA launches.
  // 只认 iOS（第 39 批）：安卓壳子的 WebView 也会自称全屏，套上这组样式底栏就不给系统三键让位了，见 utils/platform
  useEffect(() => {
    if (isIosStandalone()) {
      document.documentElement.dataset.iosStandalone = 'true';
    } else {
      delete document.documentElement.dataset.iosStandalone;
    }
  }, []);

  // 标题字分片预热（仅原生壳，开屏期间后台拉全）：见 fontWarmup.ts 头注释
  useEffect(() => {
    warmDisplayFontShards();
  }, []);

  // 同步主题色到三个地方：
  //   1. <meta name="theme-color"> —— 旧版 iOS / Android Chrome 顶部状态栏 tint
  //   2. <html> 和 <body> 的 background-color —— iOS 26 Safari 双指缩放时
  //      暴露的 HTML 区域；以及当 fixed sampler 取色不到时的 fallback
  //   3. iOS PWA standalone 模式下的安全区背景
  //
  // 双指缩放白条的解释：
  //   · 缩放时，"左右白边" = 浏览器 chrome（视口外），iOS 26 从最近 fixed 元素采样 → 我们的 1px sampler 起作用 ✓
  //   · "上下白边" = HTML/Body 自身的 background-color（属于内容缩放范围内的部分）
  //   · index.css 里 html/body 的 bg-color 是写死的 #f9fafb / #111827，不会跟自定义主题色变
  //   · 所以这里用 JS 在运行时动态覆盖，让上下也响应主题
  // 左侧栏开关 / 转屏会改「是不是手机布局」，下面的安全区着色要跟着重算（第 20 批）
  const layoutVersion = useSyncExternalStore(subscribeLayoutMode, getLayoutModeVersion);
  useEffect(() => {
    const night = isLoading ? document.documentElement.classList.contains('dark') : !!settings.darkMode;
    let color = night ? '#111827' : '#f9fafb';
    if (user?.theme === 'custom' && settings.customThemeColor) {
      color = settings.customThemeColor;
    }
    // P4 黄频道（p4-redraw）：舞台就是高饱和黄平面，html/body 同步染黄防缩放白条
    if (uiChannel === 'p4') {
      color = '#ffd900';
    }
    // 红频道的页面是黑的：系统栏、下拉回弹露出来的底也是黑的
    if (uiChannel === 'p5') color = '#000000';
    if (stageColor) color = stageColor;
    const water = sea && !stageColor ? seaStage() : null;
    if (water) color = water.color;
    // iOS standalone + 移动端：html/body 是系统安全区（状态栏/Home Bar）的着色来源，
    // 用中性面色而非主题色，避免顶/底被主题色染出「彩条」——用户真机手改口径
    const isStandalone = isStandaloneWindow();
    const isMobile = isPhoneLayout(); // 手机布局：窗口窄，或宽屏但关了左侧栏（第 20 批，原来是 max-width: 767px）
    const systemAreaColor = isStandalone && isMobile
      ? water?.bar ?? stageBar ?? (night ? '#111827' : '#ffffff')
      : color;
    const meta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null;
    if (meta) meta.content = color;
    document.documentElement.style.backgroundColor = systemAreaColor;
    document.body.style.backgroundColor = systemAreaColor;
    // 安卓沉浸式（第 29 批）：状态栏 / 导航栏图标明暗跟着舞台底色——红频道是黑舞台、黄频道永远是亮的、其余看夜间
    const darkStage = stageDark ?? (uiChannel === 'p5' || (uiChannel !== 'p4' && night));
    setBarStyle(darkStage, darkStage);
  }, [isLoading, settings.darkMode, settings.customThemeColor, user?.theme, uiChannel, layoutVersion, stageColor, stageBar, stageDark, sea]);

  // 在首次用户交互时预加载当前主题音效，之后所有点击都是零延迟播放
  useEffect(() => {
    const handleFirstInteraction = () => {
      if (primedRef.current) return;
      primedRef.current = true;
      primeCurrentTheme();
      unlockBgm(); // 导入音乐：首次手势后才允许出声
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
    };
    window.addEventListener('pointerdown', handleFirstInteraction, { passive: true });
    window.addEventListener('keydown', handleFirstInteraction, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstInteraction);
      window.removeEventListener('keydown', handleFirstInteraction);
    };
  }, []);

  // 稳定的回调引用，防止 Android 返回键等触发的 re-render 导致开屏动画定时器重启
  const handleSplashComplete = useCallback(() => setShowSplash(false), []);
  // 开屏走了，底下那张纸换回自己皮肤的颜色（index.html 在第一帧之前换上的）
  useLayoutEffect(() => { if (!showSplash) document.documentElement.removeAttribute('data-boot'); }, [showSplash]);
  // 下次打开时，开屏挂上来之前先铺什么颜色
  const nextStyle = useAppStore((s) => s.settings.splashStyle), nextWhen = useAppStore((s) => s.settings.splashWhen);
  useEffect(() => { if (!isLoading && user) noteBootColor(nextStyle, nextWhen); }, [isLoading, user, nextStyle, nextWhen]);

  // ── 回归面板（PRD_V2.6 §12）────────────────────────────────
  // 触发时机刻意压到「开屏结束 + 数据加载完 + 有档案」之后：
  // 这个面板要说的是"你不在的 N 天里，你的◯◯还是 Lv.X"，
  // 数据没就位就弹，那句话会变成一句空话。
  const [returnPayload, setReturnPayload] = useState<ReturnPayload | null>(null);
  useEffect(() => {
    if (showSplash || isLoading || !user) return;
    let cancelled = false;
    void useAppStore.getState().markAppOpened().then(p => {
      if (!cancelled && p) setReturnPayload(p);
    });
    return () => { cancelled = true; };
  }, [showSplash, isLoading, user]);

  // 首页画出来了 → 这一次启动算完成（看门狗 failures 清零）
  useEffect(() => {
    if (!isLoading && !showSplash) { bootDone(); initBgm(); }
  }, [isLoading, showSplash]);

  if (showSplash) {
    if (!splashPrefs) return null; // 等待开屏设置加载
    return <SplashScreen isVisible={showSplash} onComplete={handleSplashComplete} splashStyle={splashPrefs.splashStyle} splashSpeed={splashPrefs.splashSpeed} reduced={bootInfo.safeMode || bootInfo.lightSplash} />;
  }

  if (isLoading) return <BootLoading />;

  if (error) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 flex items-center justify-center">
        <div className="text-center p-8 bg-white dark:bg-gray-800 rounded-lg shadow-lg">
          <h2 className="text-2xl font-bold text-red-600 mb-4">出错了</h2>
          <p className="text-gray-600 dark:text-gray-400 mb-4">{error}</p>
          <button 
            onClick={() => window.location.reload()}
            className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600"
          >
            重新加载
          </button>
        </div>
      </div>
    );
  }

  // 每块屏底下铺的那层（页是透明的，底和装饰都在它下面）。外壳自己也铺一样的颜色：开机、系统栏底下露出来的就是它
  //   蓝 / 粉：页面自己铺深海底，这里给同一片水的中间色
  //   黄：舞台平面直接铺 --ui-bg（p4-redraw 定稿），夜里走 --p4-stage 的紫。用户放了背景图就让位，不然这层不透明的黄会把图整块盖没
  //   红：页面自己铺纯黑舞台（P5RPage），底下也是黑——露底的时候不会泛一下浅灰（第 33 批）；放了背景图也还是黑，红频道的字全是白的
  const groundClass = sea ? '' : 'bg-gray-50 dark:bg-gray-900';
  const groundStyle: CSSProperties | undefined = sea ? { background: 'var(--sea-bed-mid, #0a2cb6)' } : stage ? { background: stage.color }
    : uiChannel === 'p4' && !settings.backgroundImage ? { background: 'var(--p4-stage, var(--ui-bg, #ffd900))' } : uiChannel === 'p5' ? { background: '#000000' } : undefined;
  // 背景图开着：三个频道的页面壳都要给它让位
  const bgImageOn = !!settings.backgroundImage;
  const bgImageLayer = bgImageOn ? (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 bg-cover bg-center bg-no-repeat"
      style={{
        backgroundImage: `url(${settings.backgroundImage})`,
        opacity: settings.backgroundOpacity ?? 0.3,
      }}
    />
  ) : stageImage ? (
    // 主题包带的底图；用户自己放了背景图就用用户的
    // 从顶上对齐：屏幕矮的裁掉底下，包里画在顶上的灯、招牌都还在
    <div aria-hidden className="pointer-events-none fixed inset-0 bg-cover bg-top bg-no-repeat" style={{ backgroundImage: `url(${stageImage})` }} />
  ) : null;
  /** lazy 页的统一外壳。首页变体走 lazyPage(..., true)：预热基本保证它已就绪，
   *  真没就绪也不该闪一行「加载中…」在落地页上，留白比字更安静。 */
  const lazyPage = (node: ReactNode, blank = false) => (
    <Suspense fallback={<LazyFallback blank={blank} />}>
      {node}
      <PageArrived />
    </Suspense>
  );
  const home = <><Dashboard /><PageArrived /></>;
  const renderPage = (page: string) => {
    switch (page) {
      case 'dashboard':
        return (
          <SlotScope slot="home">
            {homeChannel === 'p3' ? lazyPage(<DashboardP3 />, true)
              : homeChannel === 'p5' ? lazyPage(<DashboardP5 />, true)
                : home}
          </SlotScope>
        );
      // 'todos'/'activities' 是合并前的旧路由 id：散落的 setCurrentPage('todos') 调用点
      // （问候卡提示条等）继续可用，Actions 内部会按旧 id 落到对应子页并归一为 'actions'
      case 'actions':
      case 'todos':
      case 'activities':
        return lazyPage(<Actions />);
      case 'achievements':
        return lazyPage(<Achievements />);
      case 'statistics':
        return lazyPage(<Statistics />);
      case 'settings':
        // 第 30 批：新版宫格设置页；「使用旧版设置」开着才回到竖排手风琴
        return lazyPage(usesNewSettingsUi(settings) ? <SettingsHub /> : <Settings />);
      case 'battle':
        return lazyPage(<BattleArena />);
      case 'astrology':
        return lazyPage(<Astrology />);
      case 'cooperation':
        return lazyPage(<Cooperation />);
      case 'hideout':
        return lazyPage(<Hideout />);
      case 'menu':
        return lazyPage(<Menu />);
      case 'account':
        return lazyPage(<Account />);
      case 'ledger':
        return lazyPage(<Ledger />);
      case 'trial':
        return lazyPage(<Trial />);
      default:
        return home;
    }
  };

  return (
    // 红频道（P5）不响应夜间：这层局部 dark 作用域与 <html> 的 .dark 同一口径闸门
    <div className={`min-h-screen ${settings.darkMode && uiChannel !== 'p5' ? 'dark' : ''}`}>
      {/* Android 返回键双击退出 Toast */}
      <AnimatePresence>
        {showBackToast && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            transition={{ duration: 0.22 }}
            // 居中用 motion 的 x：写成 Tailwind 的 -translate-x-1/2 会被它自己的内联 transform 顶掉，整条偏到右边去（2.8.6）
            style={{ x: '-50%' }}
            className="fixed bottom-[calc(8rem+var(--bottom-nav-safe-height,0px)+var(--trial-strip-h,0px))] left-1/2 z-[200] pointer-events-none"
          >
            <div className="bg-gray-900/95 dark:bg-gray-100/95 text-white dark:text-gray-900 text-sm font-semibold px-5 py-3 rounded-2xl shadow-xl whitespace-nowrap">
              再次点击回到现实
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 启动看门狗横幅（紧急修复 #1）：连续两次开屏没走完就重启了——这次安全模式进来，让用户把诊断信息复制给我们 */}
      <AnimatePresence>
        {bootNotice && (
          <motion.div
            initial={{ opacity: 0, y: -16, x: '-50%' }}
            animate={{ opacity: 1, y: 0, x: '-50%' }}
            exit={{ opacity: 0, y: -12, x: '-50%' }}
            transition={{ duration: 0.22 }}
            // 居中靠 Framer 的 x: -50%——它写的内联 transform 会盖掉 Tailwind 的 -translate-x-1/2（横幅整条被顶到右半屏）
            className="fixed left-1/2 z-[210] max-w-md w-[calc(100%-2rem)]"
            style={{ top: 'calc(1rem + var(--app-safe-top))' }}
            role="alert"
            data-testid="boot-notice"
          >
            <div className="flex items-start gap-3 px-4 py-3 rounded-2xl bg-slate-800/95 text-white shadow-xl">
              <Mark name="buoy" size={22} />
              <div className="flex-1 text-xs leading-relaxed">
                <div className="font-semibold mb-0.5">上次打开没走完就重新开始了（连续 {bootInfo.failures} 次）</div>
                <div className="opacity-90">
                  这次用轻量模式进来（开屏不放动画、不预热）。如果反复出现，点下面把诊断信息复制给我们：里面只有机型、系统和各表的条数，没有记录内容。
                </div>
                <button
                  onClick={() => { void (async () => { try { const d = await collectBootDiagnostics(); await navigator.clipboard.writeText(JSON.stringify(d, null, 1)); setBootCopied(true); } catch { setBootCopied(false); } })(); }}
                  className="mt-2 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 font-semibold"
                >
                  {bootCopied === true ? '已复制，粘贴给开发者即可' : bootCopied === false ? '复制失败，可截图这条' : '复制诊断信息'}
                </button>
              </div>
              <button
                onClick={() => { ackBootFailures(); setBootNotice(false); }}
                aria-label="关闭提示"
                className="w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-sm flex-shrink-0"
              >
                <CrossIcon className="h-3 w-3" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 旧版重置密码邮件链接的兜底提示（PB 模板迁移前发出、未点击的链接会落到这里） */}
      <AnimatePresence>
        {staleResetNotice && (
          <motion.div
            initial={{ opacity: 0, y: -16, x: '-50%' }}
            animate={{ opacity: 1, y: 0, x: '-50%' }}
            exit={{ opacity: 0, y: -12, x: '-50%' }}
            transition={{ duration: 0.22 }}
            // 居中靠 Framer 的 x: -50%——它写的内联 transform 会盖掉 Tailwind 的 -translate-x-1/2（横幅整条被顶到右半屏）
            className="fixed left-1/2 z-[210] max-w-md w-[calc(100%-2rem)]"
            style={{ top: 'calc(1rem + var(--app-safe-top))' }}
            role="alert"
          >
            <div className="flex items-start gap-3 px-4 py-3 rounded-2xl bg-amber-500/95 text-white shadow-xl">
              <Mark name="warn" size={22} />
              <div className="flex-1 text-xs leading-relaxed">
                <div className="font-semibold mb-0.5">这条密码重置链接不能用了</div>
                <div className="opacity-90">
                  重置密码换了新页面。到登录弹窗点「忘记密码」重新收一封邮件，点邮件里的按钮就行。
                </div>
              </div>
              <button
                onClick={() => setStaleResetNotice(false)}
                aria-label="关闭提示"
                className="w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-sm flex-shrink-0"
              >
                <CrossIcon className="h-3 w-3" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

        {/* iOS 26 Safari "Liquid Glass" 工具栏取色源 ────────────────────────
            Apple 在 iOS 26 移除了 <meta name="theme-color"> 的支持，改成
            "采集页面顶部最近 fixed/sticky 元素的 background-color" 作为
            浏览器顶部状态栏 / 底部地址栏的 tint。这里挂一个 1px 高度的
            fixed top-0 元素专门当采样源，背景色跟随 darkMode 和 custom
            主题色变化。z-index 在内容(10) 之下，
            视觉上几乎不可见，仅供 Safari 取色。 */}
        <div
          aria-hidden
          className="fixed left-0 right-0 pointer-events-none"
          style={{
            top: 0,
            height: '1px',
            zIndex: 1,
            backgroundColor: stageBar ?? (settings.darkMode ? '#111827' : '#ffffff'),
          }}
        />
        {/* 同样为底部地址栏 / Tab 栏 tint 提供一个采样源（兜底，防止 Safari
            优先采到 BottomNav 的半透明色后产生灰条）。位置紧贴底部。 */}
        <div
          aria-hidden
          className="fixed left-0 right-0 pointer-events-none"
          style={{
            bottom: 0,
            height: '1px',
            zIndex: 1,
            backgroundColor: stageBar ?? (settings.darkMode ? '#111827' : '#ffffff'),
          }}
        />

        <div
          className={`min-h-screen relative ${groundClass}`}
          data-app-stage
          style={groundStyle}
        >
        <div className="relative z-10">
          <Suspense fallback={null}><WelcomeModal /></Suspense>
          
          {user && (
            <>
              <SlotScope slot="nav">
                <Sidebar />
                <BottomNav />
              </SlotScope>
              {/* F6 黑猫：窗口本体挂一次（portal 到 body），Sidebar/BottomNav 只负责 open() */}
              <Suspense fallback={null}><NavigatorWindow /></Suspense>
              {/* 第 27 批：AI 后台任务横幅（正在写 / 写好了），portal 到 body */}
              <AIJobsBanner />
              {annualShow && <Suspense fallback={null}><AnnualShowHost /></Suspense>}
              {/* 第 38 批 v：试炼在走、人不在试炼页——手机上底栏上沿多一条（BottomNav 里），左侧栏布局没有底栏，浮在右下角（portal 到 body） */}
              <TrialStripFloat />

              <main>
                <PageSwitcher
                  // 试炼关掉了（设置 → 玩法）还留在那页 / 被旧入口带过来：也回首页
                  current={PAGES.has(currentPage) && !(currentPage === 'trial' && settings.trialEnabled === false) ? currentPage : 'dashboard'} render={renderPage} ahead={!bootInfo.safeMode}
                  version={[homeChannel, usesNewSettingsUi(settings), settings.trialEnabled !== false, uiChannel, groundRev, copyRev].join('|')}
                  groundClass={groundClass} groundStyle={groundStyle}
                  ground={<>
                    {bgImageLayer}
                    {/* P4 黄舞台背景装饰：巨型橙弧环 + 大花剪影 + 四角星，缓解纯黄大面积平铺 */}
                    {uiChannel === 'p4' && !bgImageOn && <P4StageDecor />}
                  </>}
                  // 页外面那一圈留白：
                  //   - 上：1rem + 安全区。桌面 / 安卓老机型安全区是 0，就是原来的 1rem；有刘海的机器页面标题不会钻到「12:25 信号 电池」底下。
                  //     左侧栏布局（宽屏且没关侧栏，wide: 变体）用 wide:pt-8 覆盖成 2rem
                  //   - 下：正好是底栏的高度（--page-foot，见 index.css：底栏 + Home Bar + 错位补偿 + 试炼那一条）
                  // 横向的出血装饰（红的斜块、黄的头图）用负偏移探出屏缘，屏里再套一层 overflow-x: clip 裁掉（PageSwitcher 里写着），整页就不会被往左划出一条空白
                  pad="wide:ml-60 px-4 wide:px-8 pt-[calc(1rem+var(--app-safe-top))] wide:pt-8 pb-[var(--page-foot)]"
                />
              </main>

              {/* 升级 → 成就 → 技能，一次只出一张 */}
              <LevelUpModal data={unlocksWait ? null : levelUpNotification} onClose={() => setLevelUpNotification(null)} />
              <AchievementUnlockModal
                isOpen={!!achievementNotification && !unlocksWait && !levelUpNotification}
                id={achievementNotification?.id}
                achievementTitle={achievementNotification ? awardTitleOf(achievementNotification) : ''}
                lines={achievementNotification ? ACHIEVEMENT_UNLOCK_LINES[achievementNotification.id] ?? DEFAULT_ACHIEVEMENT_UNLOCK_LINES : undefined}
                onClose={() => setAchievementNotification(null)}
              />
              <SkillUnlockModal
                isOpen={!!skillNotification && !unlocksWait && !levelUpNotification && !achievementNotification}
                skillName={skillNotification ? skillNameOf(skillNotification) : ''}
                onClose={() => setSkillNotification(null)}
              />

               {/* PWA 新版本更新提示。
                   **原生容器里不挂**——useRegisterSW 是在组件里跑的，不渲染即不注册。
                   Capacitor 的 androidScheme:'https' 让 WebView 从 https://localhost 加载，
                   Service Worker 在那里是会正常注册的。于是装了新 APK 之后：
                   新 sw.js 的预缓存清单变了 → 新 SW 进 waiting → registerType:'prompt'
                   弹出「有新版本可用 · 立即更新」，而在此之前**旧 SW 仍在供旧资源**。
                   用户刚更新完 App 却被告知有新版本、且实际跑的还是上一版 JS——
                   这条链在原生里只会添乱，安装包本来就是整包替换。 */}
               {!isNative() && <PWAUpdateToast />}
               {/* 第 39 批 g：在浏览器里开着的，提一句「添加到桌面」（主要是 iPhone）；步骤抽屉也挂在这里 */}
               {!isNative() && <InstallNudge />}
               {/* 第 48 批 c：桌面小组件、小窍门、软件简介、这一版多了什么，和高亮着带人走一遍的那一层 */}
               <GuideDock />
               {/* 第 51 批 d：写记录、加任务、记账三张表单，哪一页都能弹 */}
               <ActDock />
               {/* 第 51 批 e：主题包带的一整套说法，逐样问要不要 */}
               <VoiceDock />
            </>
          )}

          {/* 主题包试穿：换上之后倒数 15 秒，不点「保留」就换回去（portal 到 body） */}
          <PackTrialBar />
          {/* 云同步：合好了顶上说一句；真要问的和「同步记录」是面板（第 38 批 gg）。欢迎页上登录也要看得见，所以挂在最外层 */}
          <SyncHost />
          {/* dev 临时件已随收官下架（2026-08-01 用户口径）；斜界调参（SlantTuner）仍在
              components/dev/ 备查。星形撕页演示与原语样品间连同其专属库
              （StarTearOverlay/motifs）已删（v2.7 审计：生产零引用，星形技法在
              HeavyTransition 另有实现，starPath.ts 为存活的共用层） */}
          {/* P8.2 重转场演出层：订阅 transitionDirector，轮盘跳转/仪式点经此播频道幕布 */}
          <TransitionLayer />
          <MenuPass />
          {/* 宣告 · 达成 全屏结算屏：放在 App 顶层是为了"完成最后一项 todo 时立即弹出"，
              即便用户当时不在 Dashboard 也能看到 */}
          <GlobalCallingCardCutIn />
          {/* BIG DEAL 收官结算屏（批4）：collapseBigDeal 落库后全局弹出，不依赖当前页面 */}
          <BigDealClearCutIn />
          {/* 导入主备份后「记录已不存在的配图」询问窗：导入会切回首页，只能挂顶层 */}
          <OrphanImagesPrompt />
          {/* 愿望进度（PRD_V2.6 §8）：任务完成后的「又近了多少」弹窗 +
              黑猫在谈话里提议改数值的确认卡。两者都可能在任意页面触发，故挂顶层 */}
          <WishProgressCutIn />
          <WishProposalDialog />
          {/* 组织（第 8 轮）：作战达成 / 据点升级的庆祝卡——对账时在任意页面都可能发现，故挂顶层 */}
          <OrgCelebrationCutIn />
          {/* 回归面板（PRD_V2.6 §12）：离开 ≥7 天后的第一次打开 */}
          {returnPayload && (
            <Suspense fallback={null}>
              <ReturnPanel payload={returnPayload} onClose={() => setReturnPayload(null)} />
            </Suspense>
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * 全局宣告·达成结算屏：渲染在 App 顶层，确保用户在任何页面完成最后一项关联待办时
 * 都能立即看到 cut-in，不需要先回到 Dashboard。
 *
 * 选择策略：
 *   - 取最早 archivedAt 的"已归档但 cutInShown=false"那张卡
 *   - 关闭时调 markCallingCardCutInShown，下一张自然顶上来
 */
const GlobalCallingCardCutIn = () => {
  const callingCards = useAppStore(s => s.callingCards);
  const pending = callingCards
    .filter(c => c.archived && c.cutInShown === false)
    .sort((a, b) => {
      const ta = a.archivedAt ? new Date(a.archivedAt).getTime() : 0;
      const tb = b.archivedAt ? new Date(b.archivedAt).getTime() : 0;
      return ta - tb;
    })[0] ?? null;

  const [activeId, setActiveId] = useState<string | null>(null);
  // 当队首切换时（新归档进入 / 当前一张关闭）把 activeId 同步到队首
  useEffect(() => {
    if (pending && pending.id !== activeId) setActiveId(pending.id);
    if (!pending && activeId) setActiveId(null);
  }, [pending, activeId]);

  return (
    <CallingCardCutIn
      card={pending}
      onClose={() => {
        // markCallingCardCutInShown 在 CutIn 内部已调用；这里只是触发 state 切换
        setActiveId(null);
      }}
    />
  );
};

export default App;
