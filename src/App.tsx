import { useEffect, useLayoutEffect, useState, useRef, useCallback, useMemo, useSyncExternalStore, lazy, Suspense } from 'react';
import type { ReactNode } from 'react';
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
import { initBgm, unlockBgm } from '@/utils/bgm';
import { BackgroundAnimation } from '@/components/BackgroundAnimation';
import { PWAUpdateToast } from '@/components/PWAUpdateToast';
import { InstallNudge } from '@/components/install/InstallNudge';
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
import { initBoldnessRuntime, schedulePerfSample, setStraightenMode, useBoldness } from '@/utils/boldness';
import { TransitionLayer } from '@/components/transition/HeavyTransition';
import { MenuPass } from '@/components/transition/MenuPass';
import { consumePendingCircleReveal, consumeCurtainMidpoint, cutAtMenu, takePageWave } from '@/ui/transitionDirector';
import { P4StageDecor } from '@/ui/p4Kit';
import { bgAnimStyles } from '@/ui/bgAnim';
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

function App() {
  /**
   * 逐字段订阅（v2.6.5 性能整改 A2）。
   *
   * 这里原本是一句无选择器的 `useAppStore()`：zustand 于是把**整个 state 对象**
   * 当订阅目标，任何一次 set() 都让 App 重渲染——而 App 是全站的根，它一动，
   * 侧栏、底导、当前页、背景动画层全部跟着 reconcile。记一笔账、勾一个任务、
   * 同步落库、逆流衰减……每一下都是一次全树重算。
   *
   * 拆开之后每个订阅各自用 Object.is 比对：动作（initializeApp/setXxx）是建 store
   * 时定死的引用，永远相等；currentPage / modalBlocker 是标量；只有 user / settings
   * 这两个对象在各自被写时才触发，这是应该的。
   */
  // 换了主题包的文案或界面语言：正开着的那一页也当场换
  useCopyVersion();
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
  const stageColor = stage?.color, stageBar = stage?.bar, stageDark = stage?.dark;
  const stageLight = usePackImage('stage.light'), stageNight = usePackImage('stage.dark');
  const stageImage = packDark ? stageNight ?? stageLight : stageLight ?? stageNight;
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
    if (stageColor) color = stageColor;
    // iOS standalone + 移动端：html/body 是系统安全区（状态栏/Home Bar）的着色来源，
    // 用中性面色而非主题色，避免顶/底被主题色染出「彩条」——用户真机手改口径
    const isStandalone = isStandaloneWindow();
    const isMobile = isPhoneLayout(); // 手机布局：窗口窄，或宽屏但关了左侧栏（第 20 批，原来是 max-width: 767px）
    const systemAreaColor = isStandalone && isMobile
      ? stageBar ?? (night ? '#111827' : '#ffffff')
      : color;
    const meta = document.querySelector('meta[name="theme-color"]') as HTMLMetaElement | null;
    if (meta) meta.content = color;
    document.documentElement.style.backgroundColor = systemAreaColor;
    document.body.style.backgroundColor = systemAreaColor;
    // 安卓沉浸式（第 29 批）：状态栏 / 导航栏图标明暗跟着舞台底色——红频道是黑舞台、黄频道永远是亮的、其余看夜间
    const darkStage = stageDark ?? (uiChannel === 'p5' || (uiChannel !== 'p4' && night));
    setBarStyle(darkStage, darkStage);
  }, [isLoading, settings.darkMode, settings.customThemeColor, user?.theme, uiChannel, layoutVersion, stageColor, stageBar, stageDark]);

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

  // 背景动画是否开着——口径收在 ui/bgAnim.ts（含 P5 的"默认不开"闸）。
  // 擦除垫底层也按它决定是否复刻，两边必须同源，否则切页时会一层在画一层不画。
  // **必须 useMemo**：BackgroundAnimation 是 memo 化的，styles 是数组 prop，
  // 每次渲染新建一个引用就会把那道 memo 边界原地打穿（v2.6.5 性能整改）。
  // ⚠️ 必须待在**所有提前 return 之上**——下面 showSplash / isLoading / error
  //    三处会直接 return，hook 写在它们后面就会出现「渲染次数不同、hook 数量不同」，
  //    React 直接抛 Rendered more hooks than during the previous render。
  // 首页画出来了 → 这一次启动算完成（看门狗 failures 清零）
  useEffect(() => {
    if (!isLoading && !showSplash) { bootDone(); initBgm(); }
  }, [isLoading, showSplash]);

  const bgAnimStyleList = useMemo(
    () => bgAnimStyles(settings, user?.theme),
    [settings.backgroundImage, settings.backgroundAnimation, settings.p5BgAnimOptIn, user?.theme, settings],
  );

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

  const bgAnimOn = bgAnimStyleList.length > 0;
  // 背景图开着：三个频道的页面壳都要给它让位，擦除垫底层也要把它复刻一份
  const bgImageOn = !!settings.backgroundImage;
  const bgImageLayer = bgImageOn ? (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 bg-cover bg-center bg-no-repeat"
      style={{
        backgroundImage: `url(${settings.backgroundImage})`,
        backgroundSize: settings.backgroundOrientation === 'landscape' ? '100% auto' : 'auto 100%',
        opacity: settings.backgroundOpacity ?? 0.3,
      }}
    />
  ) : stageImage ? (
    // 主题包带的底图；用户自己放了背景图就用用户的
    <div aria-hidden className="pointer-events-none fixed inset-0 bg-cover bg-center bg-no-repeat" style={{ backgroundImage: `url(${stageImage})` }} />
  ) : null;
  /** lazy 页的统一外壳。首页变体走 lazyPage(..., true)：预热基本保证它已就绪，
   *  真没就绪也不该闪一行「加载中…」在落地页上，留白比字更安静。 */
  const lazyPage = (node: ReactNode, blank = false) => (
    <Suspense fallback={<LazyFallback blank={blank} />}>
      {node}
    </Suspense>
  );
  const renderPage = (page: string) => {
    switch (page) {
      case 'dashboard':
        return (
          <SlotScope slot="home">
            {homeChannel === 'p3' ? lazyPage(<DashboardP3 />, true)
              : homeChannel === 'p5' ? lazyPage(<DashboardP5 />, true)
                : <Dashboard />}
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
        // 试炼关掉了（设置 → 玩法）还留在这页 / 被旧入口带过来：回首页
        return settings.trialEnabled === false ? <Dashboard /> : lazyPage(<Trial />);
      case 'terminal':
        // F3 终端已并入任务系统（TASKS_MERGE_PRD）：旧跳转一律落回首页
        return <Dashboard />;
      default:
        return <Dashboard />;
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
            主题色变化。z-index 介于 BackgroundAnimation(0) 和内容(10) 之间，
            视觉上几乎不可见，仅供 Safari 取色。 */}
        <div
          aria-hidden
          className="fixed left-0 right-0 pointer-events-none"
          style={{
            top: 0,
            height: '1px',
            zIndex: 1,
            backgroundColor: stage?.bar ?? (settings.darkMode ? '#111827' : '#ffffff'),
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
            backgroundColor: stage?.bar ?? (settings.darkMode ? '#111827' : '#ffffff'),
          }}
        />

        <div
          className="min-h-screen bg-gray-50 dark:bg-gray-900 relative"
          // 擦除垫底层的取色锚点：PageShell 开擦时直接量这个节点的计算色当垫底色，
          // 夜间频道毯式规则怎么翻（蓝→靛/黄→紫），垫底就跟着是什么，永不脱钩
          data-app-stage
          // P4 黄频道：舞台平面直接铺 --ui-bg（p4-redraw 定稿），暗色也保持黄
          // 用户自定义了背景图时让位——这层不透明黄会把图整块盖没（"背景图片没反应"）
          // 舞台底走 --p4-stage（夜间=紫），fallback 到 --ui-bg（白天=黄，黄同时兼任强调色）
          // 红频道：页面自己铺不透明的纯黑舞台（P5RPage），App 根也跟着黑——转场 / 安卓状态栏底下那条一旦露底，
          // 露出来的不再是一块浅灰（第 33 批：切页时顶条先泛白再变黑）。开了背景图时页面让位，图的下面仍然是黑：
          // 红频道的字直接写在页面上、全是白的，垫浅灰就看不见了。开了背景动画的不动（P5RPage 会盖一层暗幕）
          style={stage ? { background: stage.color } : uiChannel === 'p4' && !settings.backgroundImage
            ? { background: 'var(--p4-stage, var(--ui-bg, #ffd900))' }
            : uiChannel === 'p5' && !bgAnimOn ? { background: '#000000' } : undefined}
        >
          {/* 背景图片（与擦除垫底层复刻的是同一个节点，见 bgImageLayer） */}
          {bgImageLayer}

          {/* 背景动画（无背景图时，优先于纹理；红频道默认不开，见 ui/bgAnim.ts） */}
          {bgAnimOn && (
            // 用独立 will-change 容器包裹，使背景动画层与页面切换（AnimatePresence）
            // 产生的 stacking context 完全隔离，避免页面转场时背景闪烁
            // 不写 will-change：这个 wrapper 自身没有 transform 动画，钉一次纯属白占
            // 一层后备存储；BackgroundAnimation 根上的 translateZ(0) 已经完成提升
            <div data-bg-anim style={{ isolation: 'isolate', position: 'fixed', inset: 0, zIndex: 0 }}>
              <BackgroundAnimation
                styles={bgAnimStyleList}
                darkMode={settings.darkMode}
              />
            </div>
          )}

          {/* 「装饰纹理」（无背景图无动画时铺的 24px 点阵）已下架 —— 用户口径「没啥用」。
              它是全屏一张 24px 平铺渐变，四个频道各自的舞台装饰早就把这层盖过去了。 */}

          {/* P4 黄舞台背景装饰：巨型橙弧环 + 大花剪影 + 四角星，缓解纯黄大面积平铺 */}
          {uiChannel === 'p4' && !bgImageOn && <P4StageDecor />}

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

              <main
                // 顶部 padding 用 calc(1rem + var(--app-safe-top)) 保证：
                //   - 桌面 / Android：env() 为 0，退化为 1rem（=原 p-4 行为）
                //   - iOS PWA / viewport-fit=cover：自动加上状态栏 / Dynamic Island 的高度，
                //     防止页面标题钻到"12:25 信号 电池"这条原生 UI 下面。
                //   - 左侧栏布局（宽屏且没关侧栏，wide: 变体）用 wide:pt-8 覆盖为 2rem，安全区为 0 时无副作用。
                // 底部 padding 精确匹配 BottomNav 高度（4rem 图标区 + home-indicator 安全区），
                // 避免 iPhone home bar 设备上出现多余的灰色空白条。
                // --bottom-nav-overhang 是 BottomNav 运行时实测写入的错位补偿：常规平台恒为
                // 0px（此式与改动前逐像素相同），只有 iOS PWA 的 100vh/内缩视口错位才 > 0。
                // --trial-strip-h 是底栏上沿那条试炼（TrialStrip）的高度，没有试炼在走就是 0；宽屏浮在右下角，走 --trial-float-h。
                className="wide:ml-60 px-4 wide:px-8 pt-[calc(1rem+var(--app-safe-top))] wide:pt-8 pb-[var(--page-foot)]"
                // 横向兜底：页面的出血装饰（P5 的红斜块、P4 的头图 bleed）用负偏移探出屏缘，
                // 这些绝对定位层会把 shell 的 scrollWidth 撑大，用户就能把整页往左划出 70~90px 空白。
                // overflow-x:clip 只裁不滚——不建立滚动容器，不影响 sticky，也不影响页内自己的横滑组件。
                // 裁切发生在 main 的 padding box（含 px-4），所以 -mx-4 这类"贴到屏缘"的满幅设计不受影响。
                style={{ overflowX: 'clip', overflowY: 'visible' }}
              >
                {/* 页面双缓冲切换：水波纹导航=旧页垫底+新页圆形擦除（页对页，无背景闪白）；
                    普通导航=交叉淡化 */}
                <PageSwitcher
                  current={currentPage}
                  // 与 App 根的舞台底色同源（黄频道走 --ui-bg，其余走 gray-50 / gray-900）
                  // 背景图开着时黄频道不能再垫不透明黄：擦除瞬间一块黄盖住背景图
                  // 再消失，就是"蒙版闪烁"（垫底层里已复刻了 bgImageLayer，用中性底即可）
                  stageBg={
                    stage ? stage.color : uiChannel === 'p4' && !bgImageOn
                      ? 'var(--p4-stage, var(--ui-bg, #ffd900))'
                      : uiChannel === 'p5' && !bgAnimOn ? '#000000'
                      : settings.darkMode ? '#111827' : '#f9fafb'
                  }
                  // 擦除垫底层要把**所有全局背景层**都复刻一份，否则垫层期间它们被盖成
                  // 纯色、垫层一卸又跳回来——这就是"切页时背景动画闪一下"的全部原因
                  // （P4StageDecor 早就这么做了，背景动画一直漏在外面）。
                  stageDecor={
                    (uiChannel === 'p4' || bgAnimOn || bgImageLayer) ? (
                      <>
                        {uiChannel === 'p4' && !bgImageOn && <P4StageDecor />}
                        {/* 复刻份原样跟着活层跑，**不冻结**。相位靠 BackgroundAnimation 里
                            的 -sync 负 delay 对齐，两份逐帧同相，垫层卸载无痕。
                            v2.6.5 曾为省帧预算把它冻住（先摘 animation、后改 paused），
                            两版都被用户判为"切页闪一下 / 顿一下再跳"，已撤回：
                            那 420ms 的帧预算不值得拿每次切页都看得见的闪烁去换。 */}
                        {bgAnimOn && <BackgroundAnimation styles={bgAnimStyleList} darkMode={settings.darkMode} />}
                        {bgImageLayer}
                      </>
                    ) : undefined
                  }
                  render={renderPage}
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
 * 水波纹转场配套（P8.4）：页面双缓冲切换器。
 * 水波纹导航（800ms 内登记过原点）：旧页**原样垫底**，新页以点击点为圆心经扩散
 * 圆形蒙版直接擦出来——页对页擦除，中间不露背景（用户口径：不要白色遮罩）。
 * 普通导航：旧页快速淡出 + 新页自身入场动画（原交叉淡化口径）。
 * 擦除完旧页出栈、clip 撤为 none：clip-path 会给 fixed 子孙创建 containing block
 * （P3RPage 的水面底就是 fixed inset-0），不撤会让页面背景错位。
 * 同实例约束：active→leaving 必须由同一个 PageShell 承载（换组件类型会 remount
 * 页面、on-mount 数据副作用重跑——逆流衰减等不可重放）。
 */
const PAGE_HOLD_MS = 520;
/** 换栈前一刻 #root 的真实 scrollTop（PageSwitcher 在 setStack 之前记）：离场页冻结几何用它，不用换栈 commit 里被钳过的那个 */
let swapScrollTop = 0;
/** 圆形揭示时长（原生 CSS transition 驱动，见 PageShell 内注释） */
// 只在没有浪可领时用（见 PageShell 的 start）；浪自己的时长在 transition/pageWave.ts。
const REVEAL_MS = 540;
/** 擦除在途时旧页出栈 / 强制淡出的兜底：启动保险丝 500 + 擦除 540 + 收尾 40 + 余量（只兜「擦完的回调永远不来」） */
const WIPE_PRUNE_FALLBACK_MS = 1150;
/** 旧路由 id todos/activities 与 actions 同页，归一避免瞬间误 remount */
const normPageKey = (id: string) => (id === 'todos' || id === 'activities' ? 'actions' : id);

const PageShell = ({ leaving, coveredByWipe, cut, stageBg, stageDecor, onRevealed, children }: {
  leaving: boolean; coveredByWipe: boolean; cut?: boolean; stageBg: string; stageDecor?: ReactNode; onRevealed?: () => void; children: ReactNode;
}) => {
  // D0（reduced-motion / 校直 / 低帧永久降级）：圆形揭示是装饰动效，按降级铁律直出
  // ——origin 置 null 走普通淡切路径（与 TransitionLayer 拒接波纹演出同一口径，
  // 否则 D0 用户只剩一个没有波纹陪衬的裸 clip 扩散，观感是"莫名其妙的圆"）
  const bold = useBoldness();
  const [origin] = useState(() => (bold ? consumePendingCircleReveal() : null)); // 入场时查询一次（读取不清除，StrictMode 双挂载安全）
  // 「当场换页」只管进场这一下：过了就把 data-cut 撤掉，别把这一页以后切标签时的淡入淡出也按死
  const [cutting, setCutting] = useState(!!cut);
  useEffect(() => {
    if (!cutting) return;
    const id = window.setTimeout(() => setCutting(false), 700);
    return () => clearTimeout(id);
  }, [cutting]);
  // 垫底色以 App 根的**实际计算色**为准：夜间频道毯式规则会把根的 dark:bg-gray-900
  // 翻成频道色（蓝→靛/黄→紫），stageBg 里写死的 #111827 与之差一档——垫层一卸就是
  // 一次底色跳变，即夜间开背景动画/背景图时的"切页背景闪烁"。量不到再退回 stageBg。
  const [measuredBg] = useState(() => {
    if (!origin) return null;
    const el = document.querySelector('[data-app-stage]');
    const c = el ? getComputedStyle(el).backgroundColor : '';
    return c && c !== 'transparent' && c !== 'rgba(0, 0, 0, 0)' ? c : null;
  });
  /**
   * 圆形揭示改三相：pending（新页隐藏，等首帧画完）→ revealing（圆扩散中）→ done。
   *
   * 为什么不再挂载即开擦：clip 动画在低端机上切页那一刻会被新页挂载/布局整段饿死，
   * 等主线程空出来时进度已 ≥1，蒙版从半截跳到消失（用户上报「圆圈扩散到屏幕一半
   * 就消失」，3:4 低端机稳定复现）。现在先把挂载成本付掉（双 rAF = 首帧已上屏），
   * 再开 0.46s 的擦除，全程都有帧可画。
   *
   * 坐标系：clip-path 画在**本元素**的 border box 里，而点击原点是视口坐标——开擦前
   * 量一次自身 rect 做换算（main 的 padding 普通机型 16px，iOS 刘海机安全区 ~60px）。
   *
   * 驱动改原生 CSS transition、完成判定改定时器（v2.7.1，用户上报「蒙版一闪而过/
   * 圆心和波纹圆环对不上」的根因）：此前 clip 走 framer 的 animate 插值 +
   * onAnimationComplete 收尾，但该回调**分不清完成的是哪段动画**——挂载期 pending
   * 目标那个零时长动画的完成回调若迟到落在 revealing 相内，守卫照样放行，蒙版开擦
   * 即被掐成 'none'（本机日志实锤：complete 的 def 还是 pending 值、phase 已是
   * revealing）。CSS transition 起终点写死同一个本地圆心，半径是唯一变化量，圆心
   * 恒定；时长已知，定时器收尾没有回调歧义。clip 样式全程手写在 el.style 上，
   * React/framer 不参与（framer 只管这层的 opacity，按属性写入，互不相扰）。
   */
  const shellRef = useRef<HTMLDivElement>(null);
  /** 擦除垫底层：高度在开擦前手写补到视口底，见下方 start() 注释 */
  const backingRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<'pending' | 'revealing' | 'done'>(origin ? 'pending' : 'done');
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const stopWave = useRef<(() => void) | null>(null);
  const onRevealedRef = useRef(onRevealed);
  onRevealedRef.current = onRevealed;
  // 首帧即隐藏：paint 前把 r=0 的 clip 写上（r=0 全裁，位置无关紧要）。不写进 JSX
  // style——那样每次 re-render 都会把手写的 transition 中间值冲掉
  useLayoutEffect(() => {
    if (origin && shellRef.current) shellRef.current.style.clipPath = 'circle(0px at 0px 0px)';
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!origin) return;
    let doneTimer = 0;
    let started = false;
    const start = () => {
      const el = shellRef.current;
      if (started || phaseRef.current !== 'pending' || !el) return;
      started = true;
      const rect = el.getBoundingClientRect();
      // 半径按**视口**几何算（原点到最远屏角 ×1.1 吸收换算与安全区余量），圆画在本元素坐标系
      const R = Math.ceil(Math.hypot(
        Math.max(origin.x, window.innerWidth - origin.x),
        Math.max(origin.y, window.innerHeight - origin.y),
      ) * 1.1);
      const lx = Math.round(origin.x - rect.left);
      const ly = Math.round(origin.y - rect.top);
      if (import.meta.env.DEV) console.debug('[reveal] origin=', origin, 'rect=', { l: rect.left, t: rect.top }, 'local=', { lx, ly, R });
      /**
       * 垫底层补到视口底（v2.7.0.4，用户上报「羁绊页底部截断依旧」的真根因）。
       *
       * 垫层的 JSX 几何是 `top:-40 / bottom:0` —— 贴的是**壳的高度**，而壳只有内容
       * 那么高。空羁绊页（未添加同伴）整页只有 445px，视口 812px：擦除圆扫过
       * 「邀请第一位同伴」按钮下方那片空白时，圆内没有任何不透明垫底，直接看穿到
       * 还没出栈的旧页——就是那条横着的割裂线（下半截显示上一个页面），擦完旧页
       * 淡出才恢复正常。
       *
       * 补法：把垫层高度顶到**视口底**（innerHeight 而非 100vh：iOS 上后者含工具条，
       * 会多出一截）。用 height 而不是改 bottom —— top/height/bottom 同时非 auto 时
       * bottom 被忽略，React 仍原样管着 style 里的 bottom:0，两条通道不打架。
       * 过滚零风险：垫层文档坐标下缘 = 恰好 innerHeight（挂载时 scrollTop 已复位 0），
       * 而舞台本来就是 min-h-screen，滚动区一寸没长。
       */
      const backEl = backingRef.current;
      if (backEl) {
        backEl.style.height = `${Math.max(
          Math.ceil(rect.height) + 40,
          Math.ceil(window.innerHeight - rect.top) + 40,
        )}px`;
      }
      // 正常都有一道浪在等：它一边画自己、一边推着这一页露出来（transition/PageWave.tsx），两条边天然对齐。
      // 没有（浪已经自己走完了）才退回下面那个素圆
      const wave = takePageWave()?.run(el, lx, ly);
      let ms = REVEAL_MS;
      if (wave) {
        stopWave.current = wave.stop;
        ms = wave.ms;
      } else {
        el.style.transition = 'none';
        el.style.clipPath = `circle(0px at ${lx}px ${ly}px)`;
        // ⚠️ 这里不要加 will-change: clip-path（v2.7.0.2 加过、v2.7.0.3 撤回）：
        // 它把**整页**强提成一张巨型合成层，恰在挂载最忙的瞬间要求整层重栅格化，
        // 低端 GPU 来不及就闪未就绪的白 tile——用户复验「闪烁依旧」且形态是闪不是卡，
        // 该层嫌疑大于收益。不提层时 clip 过渡走主线程重绘：慢帧表现为擦得钝，不闪。
        void el.offsetWidth; // 强制 reflow 钉住起点，下一条赋值才会被当作 transition 终点
        el.style.transition = `clip-path ${REVEAL_MS}ms cubic-bezier(0.3, 0, 0.2, 1)`;
        el.style.clipPath = `circle(${R}px at ${lx}px ${ly}px)`;
      }
      setPhase('revealing');
      doneTimer = window.setTimeout(() => {
        if (phaseRef.current !== 'revealing') return;
        setPhase('done');
        onRevealedRef.current?.();
      }, ms + 40);
    };
    let r2 = 0;
    const r1 = requestAnimationFrame(() => { r2 = requestAnimationFrame(start); });
    // rAF 断供保险丝（后台化/个别 WebView 暂停 rAF）：500ms 内没开擦就强启，
    // 蒙版宁可少一段扩散，也绝不把新页锁在隐藏态
    const fuse = window.setTimeout(start, 500);
    return () => { cancelAnimationFrame(r1); cancelAnimationFrame(r2); clearTimeout(fuse); clearTimeout(doneTimer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // 连点保护：上一张还没擦完就被顶成 leaving 时立刻收掉它的圆蒙版，
  // 否则它会带着半截圆停在垫底层上，看起来就是"两个界面卡在一起"（用户上报）。
  useEffect(() => { if (leaving) { stopWave.current?.(); setPhase('done'); } }, [leaving]);
  // done 的样式收尾（定时器到点 / leaving 截断都汇到这里）：clip 撤干净——
  // clip-path 会给 fixed 子孙创建 containing block，不撤会让页面背景错位。
  // layout effect：连点截断的半圆必须在下一次 paint 前消失，不能多挂一帧
  useLayoutEffect(() => {
    if (phase !== 'done') return;
    stopWave.current?.(); // 浪手里还攥着这一层的话先松开，别在撤干净之后又写回去
    const el = shellRef.current;
    if (el) { el.style.transition = ''; el.style.clipPath = ''; }
  }, [phase]);
  /**
   * 变 leaving 时是否"原样垫底等着被擦掉"。
   *
   * ⚠️ 这里不能自己去问 consumePendingCircleReveal()——**有没有人来擦我，只有
   * PageSwitcher 知道**：连点时新页可能是被复活的旧实例（origin 是它上次挂载时的，
   * 不会再擦一次），此时若我还把 opacity 钉在 1 等擦除，就永远等不到，
   * 两张页面就都不透明地叠在一起（用户上报的"1 秒点 3~4 次出现两个页面"）。
   * 所以改由外部传 coveredByWipe。
   */
  const holdStatic = leaving && coveredByWipe;
  // 兜底：leaving 超过这个时长仍没被出栈（擦除没来 / prune 被连点冲掉），强制淡出。
  // 宁可少一次"垫底等擦除"的观感，也不能留一张不透明的旧页压在新页上。
  // 时长与 PageSwitcher 的出栈兜底同一口径（擦除在途 1150ms）：以前是 260ms，圆还没扩到屏顶旧页就开始淡，
  // 顶上那条（安卓沉浸式的状态栏底下，离圆心最远）先露出 App 舞台底色、擦到了才变回来——切页时顶条「刷新」一下（第 33 批）
  const [forceFade, setForceFade] = useState(false);
  useEffect(() => {
    if (!leaving) { setForceFade(false); return; }
    const t = setTimeout(() => setForceFade(true), WIPE_PRUNE_FALLBACK_MS);
    return () => clearTimeout(t);
  }, [leaving]);
  /**
   * 滚动复位 + 离场冻结（v2.7.0.2，用户上报「转场时上一个页面突然闪现一帧」的根因）。
   *
   * 旧做法是 PageSwitcher 里一个按 current 键控的 layout effect 复位 #root 滚动。
   * 但 current 变化的那次 commit 里**页面栈还没换**（栈更新在普通 effect 里，晚一拍）：
   * 于是存在整整一帧——旧页仍是场上唯一一页、却已被拽回 scrollTop 0，滚动过的页面
   * 就闪出一帧自己的顶部。桌面 Chrome 常把两次 commit 合进一次 paint 看不出来，
   * 安卓主线程慢、两次分开画，这一帧就露了（「安卓端比 chrome 更明显」的来源）。
   *
   * 现在两件事都搬进**换栈那次 commit**、由 PageShell 自理，并且靠兄弟间 layout effect
   * 的树序保证先后（离场页在栈数组前面，先执行）：
   *   ① 离场页：在滚动被复位**之前**量下 root.scrollTop，把自己钉在 top:-S ——
   *      absolute 化后展示的正是用户离开瞬间看到的那一屏，而不是页面顶部；
   *      擦除揭示的底衬内容从此也是对的（此前垫底的一直是旧页顶部）。
   *   ② 新页（挂载时 leaving=false）：复位 root.scrollTop。
   * 行动页子 tab 互切（todos⇄activities 同 key 同实例）leaving 不变，effect 不重跑，
   * 阅读位置照旧不被冲掉——与旧行为一致。复活（reviving，leaving→false）也走 ②。
   */
  /**
   * 离场冻结几何（v2.7.0.3 三稿）：离场瞬间量下壳的视口 rect（top/left/width），
   * fixed 壳就钉在这个几何上——像素级复刻用户离开时看到的画面。
   * 此前二稿用 fixed inset-x-0 top-0 + 内层 -frozenTop 位移：inset-x-0 是**视口**全宽，
   * 而壳原本活在 main 的 px-4 / safe-area padding / wide:ml-60 内容盒里——转场瞬间旧页
   * 变宽上移、内容重排，观感就是「切换时莫名其妙的缩放」（用户上报）。量 rect 发生在
   * 滚动复位之前（离场页 layout effect 树序先于新页，见下方注释），量到的正是离开
   * 瞬间的几何，frozenTop/内层位移机制随之整体退役。
   */
  /** 本壳左上角的视口坐标（滚动复位后量）：垫底层里装饰复刻份的锚点校正用，见下 */
  const [shellPos, setShellPos] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const root = document.getElementById('root');
    const el = shellRef.current;
    if (leaving) {
      // 冻结几何直接手写到 DOM，**不走 state**（v2.7.0.3 四稿）：此前 setFrozenRect 在
      // layout effect 里 setState，React 会在 paint 前同步再渲染一整轮——新页（P5 首页
      // 这类重树）被 double render，framer 的 stagger 入场起步被推后，再叠上圆擦的全页
      // 重绘，真机上入场块全程停在屏外等主线程（用户截图实锤「内容晚很多才出现」）。
      // 几何从 main 的 padding box 推导（壳的流内几何 ≡ main 内容盒：PageSwitcher 是
      // main 唯一子、壳是其首子），零样式还原、单次读取；React 不管理 top/left/width
      // 这几个键（style prop 从未含有），后续 re-render 不会清掉手写值。
      const main = document.querySelector('main');
      if (el) {
        if (main) {
          const r = main.getBoundingClientRect();
          const cs = getComputedStyle(main);
          const padL = parseFloat(cs.paddingLeft) || 0;
          // 滚动量用换栈前记下的 swapScrollTop，不用此刻的：本壳在这次 commit 里已经 fixed 出流，
          // main 里只剩刚挂上的新页（往往比旧页矮），滚动容器会把 scrollTop 钳到新上限（实测
          // 589 → 152，切到短页直接 → 0），此刻量到的 r.top 已经是钳过的——按它钉的旧页会在
          // 圆擦中途整页跳回自己的顶部（第 11 轮录屏实锤）。r.top + 当前 scrollTop 是 main 在
          // 滚动内容里的固定位置，减去用户离开时真正的滚动量，才是离开瞬间看到的那一屏。
          const scrollNow = root ? root.scrollTop : 0;
          el.style.top = `${r.top + scrollNow - swapScrollTop + (parseFloat(cs.paddingTop) || 0)}px`;
          el.style.left = `${r.left + padL}px`;
          el.style.width = `${main.clientWidth - padL - (parseFloat(cs.paddingRight) || 0)}px`;
        } else {
          el.style.top = '0px';
          el.style.left = '0px';
          el.style.width = '100vw';
        }
      }
    } else {
      if (el) {
        el.style.top = '';
        el.style.left = '';
        el.style.width = '';
      }
      if (root && root.scrollTop !== 0) root.scrollTop = 0;
      // 量壳位必须在滚动复位**之后**（同一 effect 保序）：壳的视口位置随滚动走
      if (origin && shellRef.current) {
        const r = shellRef.current.getBoundingClientRect();
        setShellPos({ x: r.left, y: r.top });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaving]);
  /**
   * 垫底层驻留淡出（v2.7.0.3，「切页闪烁」的收尾针）。
   *
   * 此前 done 的同一次 commit 里三件事同时发生：裁切撤除 + 垫底层卸载 + 旧页出栈。
   * 页面本体是透明的——垫层一卸，页面底下瞬间从「垫层里的复刻舞台」换成「活舞台」，
   * 复刻份与活层但凡有一点相位/颜色差（背景动画在低端机上会被卡出相位漂移），
   * 这一换就是一帧全屏闪变；旧页出栈的重排也恰好挤在同一帧。
   * 现在垫层在 done 后原样多驻留 200ms（旧页在它的不透明掩护下出栈），再用 240ms
   * 淡出——换底从一帧硬切变成软融，相位差被摊进渐变里。垫层 pointer-events-none
   * 且在页面内容之下（zIndex -1），驻留期间不挡任何交互。
   */
  const [backingFade, setBackingFade] = useState(false);
  const [backingGone, setBackingGone] = useState(false);
  useEffect(() => {
    if (!origin || backingGone) return;
    if (leaving) { setBackingGone(true); return; }
    if (phase !== 'done') return;
    const t1 = window.setTimeout(() => setBackingFade(true), 200);
    const t2 = window.setTimeout(() => setBackingGone(true), 480);
    return () => { clearTimeout(t1); clearTimeout(t2); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, leaving]);
  const masked = !!origin && !backingGone;
  return (
    <motion.div
      ref={shellRef}
      /**
       * 离场壳（v2.7.0.3 传染性过滚修复，二稿）：原先是 absolute + top:-frozenTop 的
       * **整页高**盒子——绝对定位元素的溢出计入 #root 的 scrollHeight，转场在途的
       * 520~1150ms 里滚动区被撑到旧页大小：切页后立刻快滑就滚进透明旧页的"空白区"，
       * 旧页出栈 scrollHeight 骤缩、滚动位置超界 = 弹回卡死，且每次切页都有窗口。
       * 一稿用 h-screen+overflow-hidden 裁切壳，过滚是治住了，但矩形硬裁把离场页的
       * 出血装饰切出一圈空白、长页离场画面被切成一屏（用户上报「外圈方形错误裁切/
       * 羁绊页下半方框」）。二稿改 **fixed**——fixed 脱离滚动布局、天然不计入
       * scrollHeight（过滚仍治），且完全不需要裁切；但 inset-x-0 是视口全宽，丢了
       * main 内容盒的 padding，旧页转场瞬间变宽上移（「莫名其妙的缩放」）。
       * 三稿：fixed + **离场瞬间的冻结几何**（四稿起由 layout effect 直接手写
       * top/left/width 到 DOM，不走 state，见上方 effect 注释）——壳钉在离开画面的
       * 原几何上，宽度/位置逐像素不变。
       * fixed 的包含块劫持在此无虞：本壳无 transform/clip-path（framer 只动 opacity），
       * 壳内旧页自己的 fixed 装饰仍相对视口，与原 absolute 时代行为一致。
       */
      className={leaving ? 'pointer-events-none fixed z-0' : 'relative z-[1]'}
      aria-hidden={leaving || undefined}
      // 从菜单当场换过来的：页自己那层淡入也免了（menu-pass.css），剪影扫过去后面就已经是整页
      data-cut={cutting || undefined}
      // clip-path 不在这里声明：蒙版全程由上方 effect 手写 el.style（原生 CSS
      // transition），JSX/framer 只碰 opacity——两条通道井水不犯河水
      animate={{ opacity: leaving && (!holdStatic || forceFade) ? 0 : 1 }}
      transition={{ opacity: { duration: 0.18 } }}
    >
      {/* 恒存直通层（避免 leaving 切换时子树 remount）：三稿后壳自身已钉在冻结几何上，
          此层不再承担位移 */}
      <div>
      {/* 擦除期给新页垫一层不透明舞台底。页面本体自己是透明的（底色由 App 根铺），
          不垫底的话圆内是"新页压在旧页上"的重影而不是擦除。
          垫层在 clip 之内（跟着圆一起长），所以不会出现整屏白幕；四周出血盖住 main
          的左右内边距与短页下方，避免边缘漏出旧页。
          stageDecor：把全局背景装饰层原样复刻一份进来。装饰是 fixed inset-0，两份
          落点完全重合——不复刻的话垫底层会把它盖成纯色，擦除结束垫层一卸，装饰"跳"
          回来就是用户看到的"背景错误闪烁"。 */}
      {masked && (
        <div
          ref={backingRef}
          aria-hidden
          className="pointer-events-none absolute"
          style={{
            // bottom 原是 -2000（盖住"比新页高的旧页从底部露出"）——离场壳改为视口高
            // 裁切壳后旧页永不超底，这 2000px 的向下出血反而成了转场期的过滚源
            //（absolute 溢出计入 scrollHeight），收敛到 0；左右/顶部出血照旧（顶部与
            // 横向溢出不产生滚动区，由 main 的 overflow-x:clip 兜横向）。
            // bottom:0 只是**下限**：短页（如空羁绊页 445px < 812px 视口）会在 start()
            // 里被手写 height 顶到视口底，否则圆擦扫过内容下方的空白就看穿到旧页
            //（用户上报的「邀请按钮正下方割裂」）——见 start() 内注释。
            left: -40, right: -40, top: -40, bottom: 0, zIndex: -1,
            background: measuredBg ?? stageBg,
            // 驻留淡出（见上方 backingFade 注释）：done 后 200ms 原样撑住、240ms 融走
            opacity: backingFade ? 0 : 1,
            transition: 'opacity 0.24s linear',
          }}
        >
          {/* 复刻装饰的锚点校正（v2.7.0.2g，黄主题残余闪烁的真根因与正解）：
              复刻份内部是 fixed inset-0，而揭示期间本壳带 clip-path——clip-path 会劫持
              fixed 后代的包含块：复刻份被错位锚在壳上（右移/下移一个页边距+页头的量），
              done 撤裁切的瞬间又跳回视口锚——巨弧/花剪影可见地跳一下。装饰本是全页一致
              的静态层，正解不是遮掩跳变（v2.7.0.2f 曾改成 done 即撤+淡入，用户裁决：
              「没必要加淡入，它们本来就不该动」），而是让复刻份**始终**与活装饰逐像素
              重合：套一层带 transform 的包装（任何非 none 的 transform 自身就是 fixed
              后代的包含块，裁切在与不在都轮不到壳），包装按量得的壳位反偏移、恰好铺满
              视口——复刻份与活装饰全程重合，垫底层怎么卸怎么淡都不可见。 */}
          {shellPos && (
            <div
              aria-hidden
              style={{
                position: 'absolute',
                left: 40 - shellPos.x,
                top: 40 - shellPos.y,
                width: '100vw',
                height: '100vh',
                transform: 'translate(0px)',
              }}
            >
              {stageDecor}
            </div>
          )}
        </div>
      )}
      {children}
      </div>
    </motion.div>
  );
};

const PageSwitcher = ({ current, stageBg, stageDecor, render }: {
  current: string; stageBg: string; stageDecor?: ReactNode; render: (page: string) => ReactNode;
}) => {
  /**
   * 页面栈。**每个 key 至多一条** —— 这是本组件最重要的不变量。
   *
   * 之前是"旧条目标 leaving + 直接 push 新条目"，来回快点同两个 tab 时
   * （1 秒 3~4 下，用户上报）栈会变成 [A, B] → [B, A] → [A, B]…：
   * React 按 key 复用实例并**交换顺序**，于是刚才那张 leaving 的被原地复活成 active，
   * 却带着上一次挂载的内部状态（origin/revealing 都是旧的、不会再擦一次），
   * 而新变 leaving 的那张又在 holdStatic 里等一个永远不来的擦除 —— 两张都不透明，叠住。
   *
   * 现在遇到"目标页已在栈里"就**原地复活**它（reviving=true 告诉即将离场的那张：
   * 别等擦除了，直接淡出），而不是再压一条同 key 的进来。
   */
  const [stack, setStack] = useState<Array<{ key: string; id: string; leaving: boolean; reviving: boolean; cut?: boolean }>>(() => [
    { key: normPageKey(current), id: current, leaving: false, reviving: false },
  ]);
  const lastKey = useRef(normPageKey(current));
  const pruneTimer = useRef<number | null>(null);
  const prune = useCallback(() => setStack((prev) => (prev.some((p) => p.leaving) ? prev.filter((p) => !p.leaving) : prev)), []);
  // 切页的滚动复位不在这里做了（v2.7.0.2）：按 current 键控会比换栈早一拍 commit，
  // 那一帧旧页还是唯一在场的页、却被拽回顶部——正是「转场时上一个页面闪一帧」。
  // 现在由 PageShell 在换栈 commit 内自理：离场页先量 scrollTop 冻结自身（top:-S），
  // 新页挂载再复位——见 PageShell 里 frozenTop 的注释。
  useEffect(() => {
    const key = normPageKey(current);
    // 本次 current 变化是否由幕布演出的 midpoint 引发（v2.7.0.2d 事件驱动标记，
    // 见 transitionDirector.consumeCurtainMidpoint 注释）：是 → **原子换页**，直接
    // 只留新页、不留 leaving 垫底。旧判据「幕布此刻是否正遮着屏」是定时窗口，
    // 本 effect 被卡到窗口外就退回旧页 0.18s 淡出——幕布已离场，半透明残影叠在
    // 新页上，正是「偶尔切页旧页闪一下」。标记不参与竞速：effect 多晚都消费得到。
    const from = lastKey.current;
    lastKey.current = key;
    // 第二种原子换页：进出菜单。两边都是满屏的大字，叠着淡 0.18s 就是一团糊；三作也都是一步换过去的
    const curtain = consumeCurtainMidpoint();
    const menuCut = !curtain && bold && from !== key && (from === 'menu' || key === 'menu') && !consumePendingCircleReveal() && cutAtMenu(from === 'menu');
    const atomicSwap = curtain || menuCut;
    // 换栈前记下真实滚动量（离场页冻结几何用；换栈 commit 里 scrollTop 会被新页高度钳住，见 PageShell）
    swapScrollTop = document.getElementById('root')?.scrollTop ?? 0;
    setStack((prev) => {
      const top = prev[prev.length - 1];
      // 同页（含 todos→actions 归一）：仅同步 id，保持实例
      if (top.key === key) return top.id === current ? prev : [...prev.slice(0, -1), { ...top, id: current }];
      if (atomicSwap) {
        // 目标页在栈里则复活其实例（保持内部状态），否则全新；其余全部立即出栈
        const existing = prev.find((p) => p.key === key);
        return [existing ? { ...existing, id: current, leaving: false, reviving: true } : { key, id: current, leaving: false, reviving: false, cut: menuCut && from === 'menu' }];
      }
      // 目标页仍在栈里（连点回头）：原地复活它，其余全部标 leaving 且不等擦除
      const existing = prev.find((p) => p.key === key);
      if (existing) {
        return [
          ...prev.filter((p) => p.key !== key).map((p) => ({ ...p, leaving: true, reviving: true })),
          { ...existing, id: current, leaving: false, reviving: true },
        ];
      }
      // 常规切页：清掉上一轮残留的 leaving，当前顶置为 leaving 垫底、新页压顶
      return [
        ...prev.filter((p) => !p.leaving).map((p) => ({ ...p, leaving: true, reviving: false })),
        { key, id: current, leaving: false, reviving: false },
      ];
    });
    // 兜底出栈（新页没有圆擦除时走这条）；有擦除时由 onRevealed 提前收。
    // ⚠️ 擦除在途时兜底必须让路（v2.7.0.2e）：擦除正常完成在 ~533ms（onRevealed 收），
    // 被卡时启动保险丝还能再推最多 500ms——而旧口径 520ms 的兜底会**先到**：旧页在
    // 圆还没扩满时被提前抽走，圆外区域闪一帧裸舞台底。黄主题的亮黄底 + 满屏字卡
    // 最放大这一闪（用户上报「小标题等元素闪、黄主题尤甚」的一份）。兜底只须兜
    //「onRevealed 永远不来」的病态场景，擦除在途时放到 1150ms（500+460+40+余量）之外。
    if (pruneTimer.current) clearTimeout(pruneTimer.current);
    const wipeInFlight = bold && !!consumePendingCircleReveal();
    pruneTimer.current = window.setTimeout(prune, wipeInFlight ? WIPE_PRUNE_FALLBACK_MS : PAGE_HOLD_MS);
    return () => {
      if (pruneTimer.current) clearTimeout(pruneTimer.current);
    };
  }, [current, prune]);
  // 本轮切页是否登记过水波纹原点：只在 current 变化时取一次快照，
  // 不要让每张 shell 各问一遍（各问各的会拿到不同答案，正是叠页的来源之一）。
  // D0 下 PageShell 不放圆擦除（见其 origin 初始化），这里同口径按"无擦除"走，
  // 否则旧页会垫底空等一个不会来的擦除（虽有 forceFade 兜底，但要等 1 秒多）
  const bold = useBoldness();
  const hasPendingWipe = bold && !!consumePendingCircleReveal();
  return (
    <div className="relative">
      {stack.map((p) => (
        <PageShell
          key={p.key}
          leaving={p.leaving}
          cut={p.cut}
          // 只有"新页确实会放圆形擦除"时，离场页才值得原样垫底等着被盖掉。
          // 复活场景（reviving）不会再擦一次 —— 必须直接淡出，否则两张页面都留在屏上。
          coveredByWipe={!p.reviving && hasPendingWipe}
          stageBg={stageBg}
          stageDecor={stageDecor}
          // 擦除一到位就把旧页出栈。原先固定等 PAGE_HOLD_MS(520ms)，比擦除(420ms)晚
          // 100ms——这段时间垫底层已卸、旧页还在，比新页高的部分就从底部露出来一帧
          //（用户上报的"转完后底部闪一下原来的界面"）。
          onRevealed={p.leaving ? undefined : prune}
        >
          {render(p.id)}
        </PageShell>
      ))}
    </div>
  );
};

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
