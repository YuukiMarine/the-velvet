/**
 * 「菜单」页 —— P5 式对角断层宫格（UI_DESIGN_BOLD_V2.5.md §5「菜单」行）。
 *
 * 斜界采用（全站第一个页面级使用者）：
 *   · 整页包 <PagePlane>（世界倾斜 var(--ui-axis)）；瓷砖**内容**包 <PlaneLevel>
 *     反制回正——瓷砖盒边缘随世界斜、字恒水平（护栏 §7.1）。
 *   · 一切裁切（出血巨数）只作用于 aria-hidden 的装饰盒；
 *     瓷砖本体恒为完整矩形 button（命中区铁律 §7.2）。shadow-sm 挂在
 *     button 上而非装饰盒：clip-path 会把整圈 box-shadow 裁没。
 *
 * 宫格几何：
 *   · 瓷砖是完整的圆角矩形（第 17 批去掉了左列右上 / 右列左下的切角：用户口径「切掉一个角不好看」）。
 *   · ⚠️ 曾经横贯宫格的「双描断层线」（atan2 量角 + --fault-angle）已于 FS2.2 下架：
 *     中性皮现在只服务 custom 主题，用户要的是干净方正，不要那条斜线。
 *
 * 过渡期瓷砖集合（行动/羁绊合并与终端/记账未上线，先收编现有页面）：
 *   · 「记录」：行动合并 PR 落地后此瓷砖移除；
 *   · 「占卜」：羁绊页合并后移入羁绊页。
 *
 * 设置拆解 PR 新增：
 *   · 「账号与数据」瓷砖 → 'account' 页（数据管理 + 云同步从 Settings 迁出）；
 *   · 「关于」入口 → 本页内 SheetModal，不跳页（原 Settings「关于」节迁来）。
 *     取舍：原定放右列末尾的小横条，但右列已是 4 块标准砖 vs 左列 hero+1 块
 *     （高度差 ≈140px），再追加横条会把缺口拉到 ≈200px——故改为跨两列的
 *     全宽矮条放宫格底部，且置于 gridRef 之外，断层线 atan2 几何不被拉长。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { motion, type Variants } from 'motion/react';
import { useAppStore } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import type { ThemeType } from '@/types';
import { PagePlane, PlaneLevel } from '@/components/PagePlane';
import { SheetModal } from '@/components/SheetModal';
import { UserProfileCard } from '@/components/UserProfileCard';
import { checkForUpdate, useAppUpdate, UPDATE_LINK } from '@/utils/appUpdate';
import { useMyPresence } from '@/components/profile/MenuPresence';
import { resolveLevelDifficulty, hardTagInk } from '@/utils/levelDifficulty';
import { TrophyIcon } from '@/components/Navigation';
import { isInShadowTime } from '@/constants';
import { calcCurrentStreak, streakDates } from '@/utils/streak';
import { triggerNavFeedback, triggerThemeSwitchFeedback } from '@/utils/feedback';
import { useBoldness } from '@/utils/boldness';
import { STAGGER, TAP, springSoft, fadeIn } from '@/utils/motion';
import { useUiChannel } from '@/ui/useUiChannel';
import { themeToChannel } from '@/ui/channel';
import { computeTotalLv } from '@/utils/lvTiers';
import { usePack, usePackForm } from '@/themepack/runtime';
import { SlotScope } from '@/themepack/SlotScope';
import { useT } from '@/i18n/core';
import type { CopyKey } from '@/i18n/zh-CN';
import type { MenuEntry } from './menu/types';
import { MenuP3 } from './menu/MenuP3';
import { MenuP4 } from './menu/MenuP4';
import { MenuP5 } from './menu/MenuP5';

// ── 图标（24px stroke 制式，与 Navigation.tsx 同一套 heroicons outline 风格）──

/** 催更 / 内测群（QQ 群号，用户定稿 v2.7） */
const QQ_GROUP = '1005276503';

const ChartIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" strokeWidth={1.8} stroke="currentColor" className="w-6 h-6">
    <path d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const BoltIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" strokeWidth={1.8} stroke="currentColor" className="w-6 h-6">
    <path d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const MoonIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" strokeWidth={1.8} stroke="currentColor" className="w-6 h-6">
    <path d="M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// 「主题」：调色板（heroicons swatch outline，24px stroke 1.8 制式）
const PaletteIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" strokeWidth={1.8} stroke="currentColor" className="w-6 h-6">
    <path d="M4.098 19.902a3.75 3.75 0 005.304 0l6.401-6.402M6.75 21A3.75 3.75 0 013 17.25V4.125C3 3.504 3.504 3 4.125 3h5.25c.621 0 1.125.504 1.125 1.125v4.072M6.75 21a3.75 3.75 0 003.75-3.75V8.197M6.75 21h13.125c.621 0 1.125-.504 1.125-1.125v-5.25c0-.621-.504-1.125-1.125-1.125h-4.072M10.5 8.197l2.88-2.88c.438-.439 1.15-.439 1.59 0l3.712 3.713c.44.44.44 1.152 0 1.59l-2.879 2.88M6.75 17.25h.008v.008H6.75v-.008z" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const GearIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" strokeWidth={1.8} stroke="currentColor" className="w-6 h-6">
    <path d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.281z" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// 「记账」：钱包（heroicons wallet outline，24px stroke 1.8 制式）
const WalletIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" strokeWidth={1.8} stroke="currentColor" className="w-6 h-6">
    <path d="M21 12a2.25 2.25 0 00-2.25-2.25H15a3 3 0 11-6 0H5.25A2.25 2.25 0 003 12m18 0v6a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 18v-6m18 0V9M3 12V9m18 0a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 9m18 0V6a2.25 2.25 0 00-2.25-2.25H5.25A2.25 2.25 0 003 6v3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// 「逆境试炼」：沙漏（24px stroke 1.8 制式，和底部栏那枚同形）
const HourglassIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" strokeWidth={1.8} stroke="currentColor" className="w-6 h-6">
    <path d="M6.5 3.5h11M6.5 20.5h11" strokeLinecap="round" />
    <path d="M7.5 3.5v2.6c0 1.6.8 3.1 2.2 4L12 12l2.3-1.9c1.4-.9 2.2-2.4 2.2-4V3.5M7.5 20.5v-2.6c0-1.6.8-3.1 2.2-4L12 12l2.3 1.9c1.4.9 2.2 2.4 2.2 4v2.6" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// 「关于」横条：信息圈（heroicons information-circle outline）；横条更矮故取 20px
const InfoIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" strokeWidth={1.8} stroke="currentColor" className="w-5 h-5">
    <path d="M11.25 11.25l.041-.02a.75.75 0 011.063.852l-.708 2.836a.75.75 0 001.063.853l.041-.021M21 12a9 9 0 11-18 0 9 9 0 0118 0zm-9-3.75h.008v.008H12v-.008z" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const ChevronRightIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" strokeWidth={1.8} stroke="currentColor" className="w-4 h-4">
    <path d="M8.25 4.5l7.5 7.5-7.5 7.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// ── 入场动效 ────────────────────────────────────────────────────────────────
// 手工 delay 而非 staggerParent：级联次序是「左1→右1→左2→右2…」的沿断层对角
// 穿插，与 DOM 顺序（先整列左、后整列右）不一致，staggerChildren 给不出这个序。
// 位移几何与 motion.ts 的 cardIn 同源（斜向入场签名）。
const tileIn: Variants = {
  hidden: { opacity: 0, x: -8, y: 8 },
  show: (order: number) => ({
    opacity: 1,
    x: 0,
    y: 0,
    transition: { ...springSoft, delay: order * STAGGER },
  }),
};

// ── 瓷砖 ────────────────────────────────────────────────────────────────────

interface TileProps {
  /** 对角级联序号（delay = order * STAGGER） */
  order: number;
  /** D0 时改播 fadeIn（无位移） */
  bold: boolean;
  hero?: boolean;
  label: string;
  ariaLabel: string;
  icon: ReactNode;
  /** PlaneLevel 内的真值小字（信息源与图形层解耦，护栏 §7.3） */
  sub?: ReactNode;
  /** 右上角徽章（自身需带 aria-hidden，真值并入 ariaLabel） */
  badge?: ReactNode;
  /** 注入装饰盒的出血图形：被 clip-path + overflow-hidden 裁切 */
  bleed?: ReactNode;
  onPress: () => void;
}

const Tile = ({ order, bold, hero, label, ariaLabel, icon, sub, badge, bleed, onPress }: TileProps) => {
  // 第 17 批：不再切角（以前左列切右上、右列切左下），完整的圆角矩形——用户口径：切角把「统计」那张的主题色描边切断了一截，不好看。
  // 这套瓷砖只在自定义主题用（黄频道有自己的版式）

  return (
    <motion.button
      type="button"
      custom={order}
      variants={bold ? tileIn : fadeIn}
      initial="hidden"
      animate="show"
      whileTap={TAP}
      onClick={() => {
        triggerNavFeedback();
        onPress();
      }}
      aria-label={ariaLabel}
      className="relative w-full rounded-2xl text-left shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
    >
      {/* 装饰盒：承载卡面 / 边框 / 出血巨数（overflow-hidden 裁出血）；命中区（button 本体）不裁 */}
      <div
        aria-hidden
        className={`absolute inset-0 overflow-hidden rounded-2xl border ${
          hero
            ? 'bg-primary/10 border-primary/20'
            : 'bg-white dark:bg-gray-900 border-gray-100 dark:border-gray-800'
        }`}
      >
        {bleed}
      </div>

      {/* 内容反制回正：盒斜、字平 */}
      <PlaneLevel className={`relative flex flex-col p-4 ${hero ? 'min-h-[202px]' : 'min-h-[100px] justify-between'}`}>
        <div className="flex items-start justify-between gap-2">
          <span className={hero ? 'text-primary' : 'text-gray-500 dark:text-gray-400'}>{icon}</span>
          {badge}
        </div>
        <div className={hero ? 'mt-2' : ''}>
          <div className="text-sm font-bold text-gray-900 dark:text-white">{label}</div>
          {sub}
        </div>
      </PlaneLevel>
    </motion.button>
  );
};

// ── 页面 ────────────────────────────────────────────────────────────────────

// 主题快切色板（与 index.css data-theme 色值一致；custom 显示当前自定义色）
const THEME_SWATCHES: { value: ThemeType; label: string; color?: string }[] = [
  { value: 'blue', label: '蓝', color: '#3B82F6' },
  { value: 'yellow', label: '黄', color: '#F59E0B' },
  { value: 'red', label: '红', color: '#EF4444' },
  { value: 'pink', label: '粉', color: '#EC4899' },
  { value: 'custom', label: '自定义' },
];

export const Menu = () => {
  const { activities, achievements, skills, attributes, settings, user, setTheme, setCurrentPage, questClaimedTotal } = useAppStore(useShallow(s => ({ activities: s.activities, achievements: s.achievements, skills: s.skills, attributes: s.attributes, settings: s.settings, user: s.user, setTheme: s.setTheme, setCurrentPage: s.setCurrentPage, questClaimedTotal: s.questClaimedTotal })));
  const bold = useBoldness();
  const t = useT();
  const pack = usePack();
  const skin = useUiChannel();
  // 主题包可以让菜单单独借用某个频道的版式；没指定就跟着频道走
  const menuForm = usePackForm('menu');
  const channel = menuForm ? themeToChannel(menuForm) : skin;

  // 「关于」Sheet：本页内打开、不跳页；触发器 ref 供 SheetModal 形状记忆生长
  //（面板从横条"长出来"，关闭缩回——UI_DESIGN_BOLD_V2.5.md §4.3）
  const [aboutOpen, setAboutOpen] = useState(false);
  // 在线版本核验（第 12 轮）：有新版本 → 「关于」入口亮红点、关于面板里版本号变强调色并给去处
  const upd = useAppUpdate();
  useEffect(() => { if (aboutOpen) void checkForUpdate(); }, [aboutOpen]);
  const updateDot = upd.hasUpdate
    ? <span aria-label="有新版本" className="inline-block h-2 w-2 shrink-0 rounded-full bg-red-500 shadow-[0_0_0_2px_rgba(255,255,255,0.55)]" />
    : null;
  /** 催更 / 内测群（QQ）。点击走 QQ 的加群 scheme 直达群名片页；
   *  没装 QQ / 系统拦掉 scheme 时（页面还停在原地）退化为复制群号。 */
  const [qqCopied, setQqCopied] = useState(false);
  const joinQQGroup = () => {
    const uin = QQ_GROUP;
    try {
      window.location.href =
        `mqqapi://card/show_pslcard?src_type=internal&version=1&uin=${uin}&card_type=group&source=qrcode`;
    } catch { /* scheme 不可用时走下面的兜底 */ }
    window.setTimeout(() => {
      // 已经跳去 QQ 了就什么都不做；还在前台说明 scheme 没被接住
      if (document.visibilityState !== 'visible') return;
      const done = () => { setQqCopied(true); window.setTimeout(() => setQqCopied(false), 2600); };
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(uin).then(done, done);
      else done();
    }, 1200);
  };
  const aboutTriggerRef = useRef<HTMLButtonElement>(null);
  // 「主题」Sheet：主题瓷砖点开的色板选择（快切上浮的第二形态：block 入口 + 面板选色）
  const [themeSheetOpen, setThemeSheetOpen] = useState(false);
  const currentThemeLabel = pack?.name ?? THEME_SWATCHES.find((sw) => sw.value === user?.theme)?.label ?? '默认';
  const [profileSheetOpen, setProfileSheetOpen] = useState(false);
  // P3R 菜单选项「游戏化选择」：selectedKey 驱动高亮（深蓝从左揭入 + 长度伸缩）；
  // pointerdown 即选中预览、松手延时进入（让滑入动效播完）。默认选中首项「统计」。
  const [selectedKey, setSelectedKey] = useState<string>('statistics');
  const enterTimer = useRef<number | null>(null);
  const press = useRef({ active: false, key: '', moved: false, x: 0, y: 0 });
  useEffect(() => () => { if (enterTimer.current) window.clearTimeout(enterTimer.current); }, []);

  /**
   * 入口列的按压手势（p3 / p4 共用）。
   *
   * 原来这层挂的是 `touch-action:none` + `setPointerCapture`：两者都在告诉浏览器
   * 「这块区域的触摸我全包了」。可入口列几乎铺满整屏，结果就是**整个菜单页拖不动**
   * （用户上报：蓝/粉、黄的菜单没法上下滚）。
   *
   * 改成 `pan-y` + 不抢指针：
   *   · 手指竖着一划 → 浏览器接管成页面滚动，并给我们发 pointercancel，按压自动作废，
   *     松手不会误跳转；
   *   · 原地按住 / 轻点 → 照旧高亮预览，松手进入。
   * 「上下拖拽换行」这个旧交互就此让位给滚动——这正是用户要的口径。
   * 再加一道位移阈值兜底：个别引擎不发 pointercancel，靠移动距离自己判滚动。
   */
  const SCROLL_SLOP = 8;
  const beginPress = (e: React.PointerEvent) => {
    const el = (e.target as HTMLElement).closest('[data-menu-key]');
    if (!el) return null;
    const key = el.getAttribute('data-menu-key') || '';
    press.current = { active: true, key, moved: false, x: e.clientX, y: e.clientY };
    setSelectedKey(key);
    return key;
  };
  const trackPress = (e: React.PointerEvent) => {
    if (!press.current.active) return;
    // 走出阈值即认定用户在滚页面，不再当作选择手势
    if (Math.hypot(e.clientX - press.current.x, e.clientY - press.current.y) > SCROLL_SLOP) {
      press.current.active = false;
    }
  };
  const endPress = (onEnter: (key: string) => void) => {
    if (!press.current.active) return;
    const key = press.current.key;
    press.current.active = false;
    triggerNavFeedback();
    if (enterTimer.current) window.clearTimeout(enterTimer.current);
    // 留 200ms 让高亮演出走完再跳
    enterTimer.current = window.setTimeout(() => onEnter(key), 200);
  };

  const currentStreak = useMemo(() => calcCurrentStreak(streakDates(activities)), [activities]);

  // 待解锁数：与 Settings.tsx 成就入口同一份轻量判定口径——只算「基础属性条件
  // 已满足但未解锁」的三类（attribute_level / total_points / all_attributes_max），
  // blessing_* 由用户手动开关、不算待解锁；重计算条件（连续天数等）以成就页为准。
  const totalPendingUnlocks = useMemo(() => {
    const pendingSkills = skills.filter(s => {
      if (s.id.startsWith('blessing_')) return false;
      const attr = attributes.find(a => a.id === s.requiredAttribute);
      return !!attr && attr.level >= s.requiredLevel && !s.unlocked;
    }).length;
    const pendingAchievements = achievements.filter(a => {
      if (a.unlocked) return false;
      switch (a.condition.type) {
        case 'attribute_level': {
          const attr = attributes.find(x => x.id === a.condition.attribute);
          return !!attr && attr.level >= a.condition.value;
        }
        case 'total_points':
          return attributes.reduce((s, x) => s + (x.points ?? 0), 0) >= a.condition.value;
        case 'all_attributes_max':
          return attributes.filter(x => x.level >= a.condition.value).length >= attributes.length;
        // 「受人之托」（第 31 批）：领够数了也算待解锁，菜单角标亮起来
        case 'quests_claimed':
          return questClaimedTotal >= a.condition.value;
        default:
          return false;
      }
    }).length;
    return pendingSkills + pendingAchievements;
  }, [skills, achievements, attributes, questClaimedTotal]);

  // 影时间判定：与 BattleDashboardWidget 同一份口径（默认 周五六日 20:00–7:00，
  // 60s 轮询跨界变化）。battleEnabled === false 时瓷砖整块不渲染，hook 仍无条件跑。
  const [inShadowTime, setInShadowTime] = useState(false);
  useEffect(() => {
    const check = () => {
      setInShadowTime(
        isInShadowTime(
          settings.battleShadowTimeDays ?? [5, 6, 0],
          settings.battleShadowTimeStart ?? 20,
          settings.battleShadowTimeEnd ?? 7
        )
      );
    };
    check();
    const interval = setInterval(check, 60_000);
    return () => clearInterval(interval);
  }, [settings.battleShadowTimeDays, settings.battleShadowTimeStart, settings.battleShadowTimeEnd]);

  // 断层线（对角 atan2 量角 + --fault-angle）已随 FS2.2 下架：
  // 中性皮现在只剩 custom 主题在用，用户口径是"干净"——那条横贯宫格的斜线连同
  // 它的测量副作用一起删掉，宫格回归方正。三频道菜单各有自己的分支，不受影响。

  const battleVisible = settings.battleEnabled !== false;
  const ledgerVisible = settings.ledgerEnabled !== false; // F5 记账总开关（默认开）
  const trialVisible = settings.trialEnabled !== false;   // 逆境试炼总开关（默认开，第 38 批 m）
  // 对角级联序：左列第 i 块 = 2i，右列第 i 块 = 2i+1（战场隐藏时右列顺位前移）
  const orderOf = (side: 'left' | 'right', i: number) => (side === 'left' ? i * 2 : i * 2 + 1);

  const streakDigits = String(currentStreak).length;

  /**
   * 困难档标记（R19）：三张用户证卡上那枚 LV 章换成主题专属色
   * （蓝→红 / 粉→紫 / 黄→紫 / 红→金）。简单档为 null，一切照旧。
   * 只染证卡上的 LV 章——资料 Sheet 与账号页那枚渐变 LVTag 用户点名不动。
   */
  const hardInk = resolveLevelDifficulty(settings) === 'hard' ? hardTagInk(user?.theme) : null;

  const totalPoints = attributes.reduce((sum, a) => sum + (a.points ?? 0), 0);

  const status = useMyPresence();
  const mark = (n: number) => (n > 0 ? <i className="menu-badge">{n}</i> : undefined);
  const go = (page: string) => () => setCurrentPage(page);
  /** 三个频道的主菜单共用这一份；关着的功能不出现 */
  const entry = (key: string, note: string, onPress: () => void, extra?: Partial<MenuEntry>): MenuEntry =>
    ({ key, word: t(`menu.${key}.word` as CopyKey), name: t(`menu.${key}.name` as CopyKey), note, onPress, ...extra });
  const entries: MenuEntry[] = [
    entry('statistics', t('menu.statistics.note', { n: currentStreak }), go('statistics')),
    ...(battleVisible ? [entry('battle', t(inShadowTime ? 'menu.battle.open' : 'menu.battle.note'), go('battle'), { badge: inShadowTime ? <i className="menu-badge">!</i> : undefined })] : []),
    entry('theme', t('menu.theme.note', { name: pack?.name ?? `${currentThemeLabel}色` }), () => setThemeSheetOpen(true)),
    entry('achievements', t('menu.achievements.note', { n: totalPendingUnlocks }), go('achievements'), { badge: mark(totalPendingUnlocks) }),
    entry('astrology', t('menu.astrology.note'), go('astrology')),
    ...(ledgerVisible ? [entry('ledger', t('menu.ledger.note'), go('ledger'))] : []),
    ...(trialVisible ? [entry('trial', t('menu.trial.note'), go('trial'))] : []),
    entry('settings', t('menu.settings.note'), go('settings')),
    entry('about', upd.hasUpdate ? t('menu.about.update', { v: upd.latest ?? '' }) : t('menu.about.note', { v: upd.current }), () => setAboutOpen(true), { ref: aboutTriggerRef, badge: updateDot ?? undefined }),
  ];

  // ── 「关于」/「主题」Sheet（p3 与默认形态共用）────────────────────────────
  const sheetsJsx = (
    <>
      {/* ── 「关于」Sheet：复刻 Settings 原「关于」节（设置拆解 PR 后此处为唯一入口）。
          文案与外链 URL 逐字保留；仅信息卡底色随 Sheet 面板（dark:bg-gray-900）
          把 dark:bg-gray-700/border-gray-600 调整为 gray-800/gray-700 以维持层级对比。 */}
      <SheetModal
        isOpen={aboutOpen}
        onClose={() => setAboutOpen(false)}
        position="bottom"
        title="关于"
        originRef={aboutTriggerRef}
      >
        <div className="space-y-4">
          {/* 居中头部：logo / 应用名 / 副题 / 版本 */}
          <div className="text-center py-2">
            <div className="text-5xl mb-4">🦋</div>
            <h3 className="text-xl font-bold text-gray-800 dark:text-white mb-1">靛蓝色房间</h3>
            <p className="text-sm text-gray-500 dark:text-gray-400">JRPG Growth Tracker</p>
            {upd.hasUpdate ? (
              // 有新版本：版本号变强调色，下面一行写新版本号，整块点了去 B 站动态（安卓包在那儿发）
              <a
                href={UPDATE_LINK}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 inline-flex flex-col items-center gap-0.5 text-xs font-bold text-primary hover:underline"
                aria-label={`当前 v${upd.current}，有新版本 v${upd.latest}，去 B 站动态看看`}
              >
                <span>v{upd.current}</span>
                <span className="inline-flex items-center gap-1">
                  <span aria-hidden className="inline-block h-1.5 w-1.5 rounded-full bg-red-500" />
                  有新版本 v{upd.latest} · 去看看 ›
                </span>
              </a>
            ) : (
              <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">v{upd.current}</p>
            )}
          </div>
          {/* 信息行列表：作者 / GitHub / Bilibili */}
          <div className="bg-gray-50 dark:bg-gray-800 rounded-lg p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-600 dark:text-gray-400">作者</span>
              <span className="text-sm font-medium text-gray-800 dark:text-white">IIInk</span>
            </div>
            <div className="border-t border-gray-200 dark:border-gray-700"></div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-600 dark:text-gray-400">GitHub</span>
              <a
                href="https://github.com/YuukiMarine"
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-medium text-primary hover:underline"
              >
                @YuukiMarine
              </a>
            </div>
            <div className="border-t border-gray-200 dark:border-gray-700"></div>
            <div className="flex items-center justify-between">
              <span className="text-sm text-gray-600 dark:text-gray-400">Bilibili</span>
              <a
                href="https://space.bilibili.com/15727079"
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-medium text-primary hover:underline"
              >
                @关注阿茗谢谢喵
              </a>
            </div>
            <div className="border-t border-gray-200 dark:border-gray-700"></div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-sm text-gray-600 dark:text-gray-400">催更 / 内测群</span>
              <button
                type="button"
                onClick={joinQQGroup}
                className="text-sm font-medium text-primary hover:underline"
              >
                {QQ_GROUP}
              </button>
            </div>
            {qqCopied && (
              <p className="text-[11px] text-gray-400 dark:text-gray-500">
                没能唤起 QQ，群号已复制，手动搜一下就行
              </p>
            )}
          </div>
          {/* 寄语：逐字保留 */}
          <p className="text-xs text-center text-gray-400 dark:text-gray-500 leading-relaxed">
            100%用爱发电，用得习惯欢迎点个star或者关注b站获取更新动态喵
          </p>
          <p className="text-xs text-center text-gray-400 dark:text-gray-500">
            I am thou, thou art I...
          </p>
        </div>
      </SheetModal>

      {/* ── 「主题」Sheet：色板选择（点击即切）+ 精调入口（自定义色/音效仍在设置）── */}
      <SheetModal
        isOpen={themeSheetOpen}
        onClose={() => setThemeSheetOpen(false)}
        position="bottom"
        title="主题"
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-500 dark:text-gray-400">选择你喜欢的主题，整个房间随之换色。</p>
          <div className="grid grid-cols-5 gap-3">
            {THEME_SWATCHES.map((t) => {
              const selected = !pack && user?.theme === t.value;
              const swatch =
                t.value === 'custom'
                  ? settings.customThemeColor ||
                    'conic-gradient(#3B82F6, #F59E0B, #EF4444, #EC4899, #3B82F6)'
                  : t.color!;
              return (
                <motion.button
                  key={t.value}
                  type="button"
                  whileTap={TAP}
                  onClick={() => {
                    // 响的是**被选中那个**主题的切换声，不是当前主题的导航声
                    // ——与设置页的色板同口径（用户口径：跟详细页里切换一样）
                    triggerThemeSwitchFeedback(t.value);
                    void setTheme(t.value);
                  }}
                  aria-label={`切换主题：${t.label}`}
                  aria-pressed={selected}
                  className="flex flex-col items-center gap-1.5"
                >
                  <span
                    className={`relative h-12 w-12 rounded-2xl border-2 transition-shadow ${
                      selected ? 'border-gray-900 shadow-md dark:border-white' : 'border-black/10 dark:border-white/15'
                    }`}
                    style={{ background: swatch }}
                  >
                    {selected && (
                      <span aria-hidden className="absolute inset-0 flex items-center justify-center text-lg font-black text-white" style={{ textShadow: '0 1px 2px rgba(0,0,0,0.6)' }}>
                        ✓
                      </span>
                    )}
                  </span>
                  <span className={`text-[11px] font-semibold ${selected ? 'text-primary' : 'text-gray-500 dark:text-gray-400'}`}>{t.label}</span>
                </motion.button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => {
              setThemeSheetOpen(false);
              setCurrentPage('settings');
            }}
            className="w-full rounded-xl bg-gray-100 dark:bg-gray-800 py-2.5 text-sm font-semibold text-gray-600 dark:text-gray-300"
          >
            更多主题设置（自定义色 / 音效）→
          </button>
        </div>
      </SheetModal>
    </>
  );

  const Form = channel === 'p3' ? MenuP3 : channel === 'p4' ? MenuP4 : channel === 'p5' ? MenuP5 : null;
  if (Form) {
    return (
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
        <SlotScope slot="menu">
          <Form
            entries={entries}
            selected={selectedKey}
            live={bold}
            profile={{
              name: user?.name || '客人', avatar: user?.avatarDataUrl, lv: computeTotalLv(attributes), points: totalPoints, hard: hardInk, goal: status.pct,
              status: status.preset ? <><span aria-hidden>{status.preset.emoji}</span>{status.preset.label}</> : null,
              onPress: () => { triggerNavFeedback(); setProfileSheetOpen(true); },
            }}
            gesture={{
              onPointerDown: beginPress, onPointerMove: trackPress, onPointerCancel: () => { press.current.active = false; },
              onPointerUp: () => endPress((key) => entries.find((e) => e.key === key)?.onPress()),
            }}
            onKey={(e) => { setSelectedKey(e.key); e.onPress(); }}
          />
        </SlotScope>
        {sheetsJsx}
        <SheetModal isOpen={profileSheetOpen} onClose={() => setProfileSheetOpen(false)} position="bottom" title="用户资料">
          <UserProfileCard />
        </SheetModal>
      </motion.div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
      className="max-w-2xl mx-auto"
    >
      <PagePlane>
        <div className="space-y-5">
          {/* ── 页头：镂空斜带标题（本页的「文字怪物」，§2 规则5） ──
              SVG mask 真镂空：白 rect 显带、黑色粗体字挖洞透出页面背景。
              mask 挂在不带变换的 <g> 上、skew 只作用于带形 rect——
              带斜、字不斜；整块再包 PlaneLevel 反制世界倾角，文字本体恒水平。 */}
          <header className="relative">
            <PlaneLevel className="relative inline-block select-none">
              <svg viewBox="0 0 260 76" className="block h-auto w-[248px]" aria-hidden="true" focusable="false">
                <defs>
                  <mask id="menu-banner-knockout" maskUnits="userSpaceOnUse" x="0" y="0" width="260" height="76">
                    <rect width="260" height="76" fill="#fff" />
                    <text x="34" y="52" fontSize="40" fontWeight="900" letterSpacing="10" fill="#000">
                      菜单
                    </text>
                  </mask>
                </defs>
                <g mask="url(#menu-banner-knockout)">
                  {/* 带形 skew 引用 --ui-skew-ui（D0 自动归零）；旧引擎兜底 -10deg 近似 */}
                  <rect
                    x="16"
                    y="8"
                    width="212"
                    height="56"
                    fill="var(--color-primary)"
                    style={{
                      transform: 'skewX(var(--ui-skew-ui, -10deg))',
                      transformBox: 'fill-box',
                      transformOrigin: 'center',
                    }}
                  />
                </g>
              </svg>
              {/* 英文水印：照搬 PageTitle 的 Caveat 字体与主题色处理 */}
              <span
                className="absolute text-lg leading-none text-primary pointer-events-none"
                style={{ fontFamily: "'Caveat', cursive", fontWeight: 600, right: 8, bottom: -10 }}
              >
                menu
              </span>
            </PlaneLevel>
            {/* 镂空字是图形层：真标题给读屏 */}
            <h2 className="sr-only">菜单</h2>
          </header>

          {/* ── 用户资料卡（P9-菜单批：从设置页第一屏上浮到菜单一级）──
              整体包 PlaneLevel 回正：卡与字都不随世界斜（玻璃卡的柔和气质不吃斜界） */}
          <PlaneLevel>
            <UserProfileCard />
          </PlaneLevel>

          {/* ── 对角断层宫格 ── */}
          <section aria-label="功能入口">
            <div className="relative grid grid-cols-2 gap-3">
              {/* 左列：断层上方 = 高频 */}
              <div className="flex flex-col gap-3">
                <Tile
                  order={orderOf('left', 0)}
                  bold={bold}
                  hero
                  label="统计"
                  ariaLabel={`统计：当前连续 ${currentStreak} 天`}
                  icon={<ChartIcon />}
                  sub={
                    <div className="mt-0.5 text-xs font-semibold text-gray-500 dark:text-gray-400">
                      连续 {currentStreak} 天
                    </div>
                  }
                  bleed={
                    /* 出血巨数：图形层复本（装饰盒 aria-hidden 已覆盖）。
                       护栏 §7.3：首位必须完整——多位数只向右出血裁尾位，
                       一位数（即首位）不做横向出血；纵向 0.12em 基本只裁
                       数字基线以下的空白区。 */
                    <span
                      className="absolute bottom-0 right-0 font-black italic leading-none text-primary/20 select-none"
                      style={{
                        fontSize: '7.5rem',
                        transform: `translate(${streakDigits > 1 ? '0.16em' : '0em'}, 0.12em)`,
                      }}
                    >
                      {currentStreak}
                    </span>
                  }
                  onPress={() => setCurrentPage('statistics')}
                />
                <Tile
                  order={orderOf('left', 1)}
                  bold={bold}
                  label="成就·技能"
                  ariaLabel={totalPendingUnlocks > 0 ? `成就·技能：${totalPendingUnlocks} 项待解锁` : '成就·技能'}
                  icon={<TrophyIcon />}
                  badge={
                    totalPendingUnlocks > 0 ? (
                      /* 斜边徽章：平行四边形 pill 用 --ui-skew-ui，数字反向 skew 回正（字不斜） */
                      <span
                        aria-hidden
                        className="inline-block bg-amber-400/95 dark:bg-amber-500/95 px-2 py-0.5"
                        style={{ transform: 'skewX(var(--ui-skew-ui))' }}
                      >
                        <span
                          className="inline-block text-2xs font-black text-amber-950"
                          style={{ transform: 'skewX(calc(-1 * var(--ui-skew-ui)))' }}
                        >
                          {totalPendingUnlocks}
                        </span>
                      </span>
                    ) : undefined
                  }
                  onPress={() => setCurrentPage('achievements')}
                />
                {ledgerVisible && (
                  <Tile
                    order={orderOf('left', 2)}
                    bold={bold}
                    label="记账"
                    ariaLabel="记账"
                    icon={<WalletIcon />}
                    onPress={() => setCurrentPage('ledger')}
                  />
                )}
                {trialVisible && (
                  <Tile
                    order={orderOf('left', ledgerVisible ? 3 : 2)}
                    bold={bold}
                    label="逆境试炼"
                    ariaLabel="逆境试炼"
                    icon={<HourglassIcon />}
                    onPress={() => setCurrentPage('trial')}
                  />
                )}
              </div>

              {/* 右列：断层下方整体下移 28px 形成砖砌错位（规格"半格"≈50px 的视觉收敛值，
                  全量下移会让右列底部越过左列过多） */}
              <div className="flex flex-col gap-3 translate-y-7">
                {battleVisible && (
                  <Tile
                    order={orderOf('right', 0)}
                    bold={bold}
                    label="逆影战场"
                    ariaLabel={inShadowTime ? '逆影战场：影时间进行中' : '逆影战场'}
                    icon={<BoltIcon />}
                    badge={
                      inShadowTime ? (
                        <span aria-hidden className="inline-block text-sm leading-none text-purple-500 dark:text-purple-400 animate-pulse">
                          ✦
                        </span>
                      ) : undefined
                    }
                    onPress={() => setCurrentPage('battle')}
                  />
                )}
                {/* 主题：从设置上浮的入口 block（放逆影战场下方），点开主题色板 Sheet */}
                <Tile
                  order={orderOf('right', battleVisible ? 1 : 0)}
                  bold={bold}
                  label="主题"
                  ariaLabel={`主题：当前 ${currentThemeLabel}`}
                  icon={<PaletteIcon />}
                  sub={
                    <div className="mt-0.5 text-xs font-semibold text-gray-500 dark:text-gray-400">
                      当前 · {currentThemeLabel}
                    </div>
                  }
                  onPress={() => setThemeSheetOpen(true)}
                />
                {/* 过渡：羁绊页合并后移入羁绊页 */}
                <Tile
                  order={orderOf('right', battleVisible ? 2 : 1)}
                  bold={bold}
                  label="占卜"
                  ariaLabel="占卜"
                  icon={<MoonIcon />}
                  onPress={() => setCurrentPage('astrology')}
                />
                <Tile
                  order={orderOf('right', battleVisible ? 3 : 2)}
                  bold={bold}
                  label="设置"
                  ariaLabel="设置"
                  icon={<GearIcon />}
                  onPress={() => setCurrentPage('settings')}
                />
                {/* P9-菜单批：「账号与数据」瓷砖下沉进设置页（与主题快切上浮对调） */}
              </div>

            </div>

            {/* ── 「关于」全宽矮条（取舍见文件头注释）──
                · 置于 gridRef 之外：断层线 atan2 只量瓷砖宫格本体，不被横条拉长；
                · mt-10 = 右列 translate-y-7 的 28px 视觉下探 + 12px 网格间距节奏；
                · 点击不跳页，打开本页内关于 Sheet；横条位于断层下方（低频区），
                  和瓷砖一样是完整的圆角矩形（第 17 批去掉了左下切角）。 */}
            <motion.button
              ref={aboutTriggerRef}
              type="button"
              custom={orderOf('right', battleVisible ? 4 : 3) + 1}
              variants={bold ? tileIn : fadeIn}
              initial="hidden"
              animate="show"
              whileTap={TAP}
              onClick={() => {
                triggerNavFeedback();
                setAboutOpen(true);
              }}
              aria-label="关于"
              aria-haspopup="dialog"
              className="relative mt-10 w-full rounded-2xl text-left shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
            >
              <div
                aria-hidden
                className="absolute inset-0 overflow-hidden rounded-2xl border bg-white dark:bg-gray-900 border-gray-100 dark:border-gray-800"
              />
              {/* 内容反制回正：盒斜、字平（与 Tile 同一护栏） */}
              <PlaneLevel className="relative flex items-center gap-3 px-4 py-3">
                <span className="text-gray-500 dark:text-gray-400"><InfoIcon /></span>
                <span className="flex items-center gap-2 text-sm font-bold text-gray-900 dark:text-white">关于{updateDot}</span>
                <span aria-hidden className="ml-auto text-gray-400 dark:text-gray-500"><ChevronRightIcon /></span>
              </PlaneLevel>
            </motion.button>
          </section>
        </div>
      </PagePlane>

      {sheetsJsx}

      {/* 资料 Sheet：P4 的学生证吊牌点开走这里（默认形态页内已有 UserProfileCard，不会触发） */}
      <SheetModal isOpen={profileSheetOpen} onClose={() => setProfileSheetOpen(false)} position="bottom" title="用户资料">
        <UserProfileCard />
      </SheetModal>
    </motion.div>
  );
};
