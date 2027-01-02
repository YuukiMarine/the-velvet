import { motion } from 'motion/react';
import { Suspense, lazy, memo, useEffect, useMemo, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from 'react';
import { useAppStore } from '@/store';
import { useNavigatorStore } from '@/store/navigator';
import { useAIJobs } from '@/utils/aiJobs';
import { triggerLightHaptic, triggerNavFeedback, triggerWheelOpenFeedback } from '@/utils/feedback';
import { springSnappy } from '@/utils/motion';
import { zClass } from '@/utils/zIndex';
import { RadialQuickNav } from '@/components/RadialQuickNav';
import { playHeavyTransition } from '@/ui/transitionDirector';
import { useClassic, useShellChannel } from '@/ui/useUiChannel';
import { P4Sparkle } from '@/ui/p4Kit';
import { P3R, slantClip, TitlePeriod } from '@/components/p3r/kit';
import { P5R, roughQuad, starPts } from '@/components/p5r/kit';
import { NavGlyph, type NavGlyphId } from '@/components/nav/glyphs';
import { TrialStrip } from '@/components/trial/TrialStrip';
import { activeNavId, navEntry, navPress, resolveBottomNav, sidebarNavIds } from '@/utils/bottomNav';
import type { NavEntryId, NavPress } from '@/utils/bottomNav';
import { PackGlyph } from '@/components/themepack/PackGlyph';
import { latinName, useCopyVersion } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { useFlow } from '@/flow';
import { actName, runAct, useActs } from '@/flow/acts';
import type { Act } from '@/themepack/contract';
import { Mark, type MarkName } from '@/ui/Mark';
import './side-nav.css';
import './nav/nav-p3.css';
import { pageScroller } from '@/ui/pageScroll';
import { wheelTurned } from '@/utils/guide';
import { noteStarter } from '@/utils/starter';

// 长按底部栏出来的「换底部栏」（第 38 批 ee）：用到才下载
const NavEditorSheet = lazy(() => import('@/components/nav/NavEditorSheet'));

// P5 侧栏选中角标的五角星点集（模块级算一次）
const starPtsSidebar = starPts(50, 50, 48);

// ── 细线图标（24px viewBox / stroke 1.8 / filled 双态制式）：自定义主题和朴素界面用；蓝黄红各有一套，在 nav/glyphs.tsx ──────────────

const HomeIcon = ({ filled }: { filled?: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" strokeWidth={filled ? 0 : 1.8} stroke="currentColor" className="w-6 h-6">
    {filled ? (
      <>
        <path d="M11.47 3.84a.75.75 0 011.06 0l8.69 8.69a.75.75 0 101.06-1.06l-8.689-8.69a2.25 2.25 0 00-3.182 0l-8.69 8.69a.75.75 0 001.061 1.06l8.69-8.69z" fill="currentColor" />
        <path d="M12 5.432l8.159 8.159c.03.03.06.058.091.086v6.198c0 1.035-.84 1.875-1.875 1.875H15a.75.75 0 01-.75-.75v-4.5a.75.75 0 00-.75-.75h-3a.75.75 0 00-.75.75V21a.75.75 0 01-.75.75H5.625A1.875 1.875 0 013.75 19.875v-6.198a.75.75 0 01.091-.086L12 5.432z" fill="currentColor" />
      </>
    ) : (
      <path d="M2.25 12l8.954-8.955c.44-.439 1.152-.439 1.591 0L21.75 12M4.5 9.75v10.125c0 .621.504 1.125 1.125 1.125H9.75v-4.875c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125V21h4.125c.621 0 1.125-.504 1.125-1.125V9.75M8.25 21h8.25" strokeLinecap="round" strokeLinejoin="round" />
    )}
  </svg>
);

// 「行动」：闪电——任务与记录合并后的统一隐喻（行动即放电）
const BoltIcon = ({ filled }: { filled?: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" strokeWidth={filled ? 0 : 1.8} stroke="currentColor" className="w-6 h-6">
    {filled ? (
      <path fillRule="evenodd" d="M14.615 1.595a.75.75 0 01.359.852L12.982 9.75h7.268a.75.75 0 01.548 1.262l-10.5 11.25a.75.75 0 01-1.272-.71l1.992-7.302H3.75a.75.75 0 01-.548-1.262l10.5-11.25a.75.75 0 01.913-.143z" fill="currentColor" clipRule="evenodd" />
    ) : (
      <path d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z" strokeLinecap="round" strokeLinejoin="round" />
    )}
  </svg>
);

// 「菜单」：2×2 圆角方块宫格——对应菜单页的非均匀宫格
const MenuGridIcon = ({ filled }: { filled?: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" strokeWidth={filled ? 0 : 1.8} stroke="currentColor" className="w-6 h-6">
    {filled ? (
      <path fillRule="evenodd" d="M3 6a3 3 0 013-3h2.25a3 3 0 013 3v2.25a3 3 0 01-3 3H6a3 3 0 01-3-3V6zm9.75 0a3 3 0 013-3H18a3 3 0 013 3v2.25a3 3 0 01-3 3h-2.25a3 3 0 01-3-3V6zM3 15.75a3 3 0 013-3h2.25a3 3 0 013 3V18a3 3 0 01-3 3H6a3 3 0 01-3-3v-2.25zm9.75 0a3 3 0 013-3H18a3 3 0 013 3V18a3 3 0 01-3 3h-2.25a3 3 0 01-3-3v-2.25z" fill="currentColor" clipRule="evenodd" />
    ) : (
      <path d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z" strokeLinecap="round" strokeLinejoin="round" />
    )}
  </svg>
);

const TrophyIcon = ({ filled }: { filled?: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" strokeWidth={filled ? 0 : 1.8} stroke="currentColor" className="w-6 h-6">
    {filled ? (
      <path fillRule="evenodd" d="M5.166 2.621v.858c-1.035.148-2.059.33-3.071.543a.75.75 0 00-.584.859 6.753 6.753 0 006.138 5.6 6.73 6.73 0 002.743 1.346A6.707 6.707 0 019.279 15H8.54c-1.036 0-1.875.84-1.875 1.875V19.5h-.75a2.25 2.25 0 00-2.25 2.25c0 .414.336.75.75.75h15a.75.75 0 00.75-.75 2.25 2.25 0 00-2.25-2.25h-.75v-2.625c0-1.036-.84-1.875-1.875-1.875h-.739a6.706 6.706 0 01-1.112-3.173 6.73 6.73 0 002.743-1.347 6.753 6.753 0 006.139-5.6.75.75 0 00-.585-.858 47.077 47.077 0 00-3.07-.543V2.62a.75.75 0 00-.658-.744 49.798 49.798 0 00-6.093-.377c-2.063 0-4.096.128-6.093.377a.75.75 0 00-.657.744zm0 2.629c0 1.196.312 2.32.857 3.294A5.266 5.266 0 013.16 5.337a45.6 45.6 0 012.006-.343v.256zm13.5 0v-.256c.674.1 1.343.214 2.006.343a5.265 5.265 0 01-2.863 3.207 6.72 6.72 0 00.857-3.294z" fill="currentColor" clipRule="evenodd" />
    ) : (
      <path d="M16.5 18.75h-9m9 0a3 3 0 013 3h-15a3 3 0 013-3m9 0v-3.375c0-.621-.503-1.125-1.125-1.125h-.871M7.5 18.75v-3.375c0-.621.504-1.125 1.125-1.125h.872m5.007 0H9.497m5.007 0a7.454 7.454 0 01-.982-3.172M9.497 14.25a7.454 7.454 0 00.981-3.172M5.25 4.236c-.982.143-1.954.317-2.916.52A6.003 6.003 0 007.73 9.728M5.25 4.236V4.5c0 2.108.966 3.99 2.48 5.228M5.25 4.236V2.721C7.456 2.41 9.71 2.25 12 2.25c2.291 0 4.545.16 6.75.47v1.516M7.73 9.728a6.726 6.726 0 002.748 1.35m8.272-6.842V4.5c0 2.108-.966 3.99-2.48 5.228m2.48-5.492a46.32 46.32 0 012.916.52 6.003 6.003 0 01-5.395 4.972m0 0a6.726 6.726 0 01-2.749 1.35m0 0a6.772 6.772 0 01-3.044 0" strokeLinecap="round" strokeLinejoin="round" />
    )}
  </svg>
);

const ConfidantIcon = ({ filled }: { filled?: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" strokeWidth={filled ? 0 : 1.8} stroke="currentColor" className="w-6 h-6">
    {filled ? (
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M11.645 20.91l-.007-.003-.022-.012a15.247 15.247 0 01-.383-.218 25.18 25.18 0 01-4.244-3.17C4.688 15.36 2.25 12.174 2.25 8.25 2.25 5.322 4.714 3 7.688 3A5.5 5.5 0 0112 5.052 5.5 5.5 0 0116.313 3c2.973 0 5.437 2.322 5.437 5.25 0 3.925-2.438 7.111-4.739 9.256a25.175 25.175 0 01-4.244 3.17 15.247 15.247 0 01-.383.219l-.022.012-.007.003-.003.001a.752.752 0 01-.704 0l-.003-.001z"
        fill="currentColor"
      />
    ) : (
      <path strokeLinecap="round" strokeLinejoin="round" d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z" />
    )}
  </svg>
);

// 黑猫剪影：猫头轮廓 + 双耳的最小表达（实心 currentColor，颜色交给使用处）。
// 路径手工绘制：双耳直线锚定头顶，头部用单段椭圆弧合拢——顶点少，缩放到任意尺寸都干净。
const CatSilhouetteIcon = ({ className = 'w-6 h-6' }: { className?: string }) => (
  <PackGlyph slot="icon.assistant" className={className}>
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M6.6 2.3 L10 5.55 Q12 5.1 14 5.55 L17.4 2.3 L18.33 7.3 A8 8.5 0 1 1 5.67 7.3 Z" />
    </svg>
  </PackGlyph>
);

// 「记账」：¥ 硬币——与设置域 CoinIcon 同一图形语言；filled 态加粗笔画表达选中
const LedgerCoinIcon = ({ filled }: { filled?: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" strokeWidth={filled ? 2.4 : 1.8} stroke="currentColor" className="w-6 h-6" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="8.2" />
    <path d="M9 9.2l3 3.4 3-3.4M12 12.6v4M9.8 14.4h4.4" />
  </svg>
);

// ── 可放进底部栏的其余入口（第 38 批 j）：同一套 24px / 描边 1.8 / filled 双态 ──────────────

// 「统计」：三根柱（heroicons chart-bar；选中 = 实心柱）
const StatsIcon = ({ filled }: { filled?: boolean }) => (
  <svg viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} strokeWidth={filled ? 0 : 1.8} stroke="currentColor" className="w-6 h-6">
    <path d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// 「占卜」：弯月（heroicons moon；选中 = 实心）
const MoonIcon = ({ filled }: { filled?: boolean }) => (
  <svg viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} strokeWidth={1.8} stroke="currentColor" className="w-6 h-6">
    <path d="M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// 「设置」：齿轮（heroicons cog；选中 = 实心齿轮，中间留孔）
const GearIcon = ({ filled }: { filled?: boolean }) => (
  <svg viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} fillRule="evenodd" clipRule="evenodd" strokeWidth={filled ? 0.6 : 1.8} stroke="currentColor" className="w-6 h-6">
    <path d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.582-.495.644-.869l.214-1.281zM15 12a3 3 0 11-6 0 3 3 0 016 0z" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// 「战场」：交叉的两把剑——刃一条线、护手一短横、柄尾一点；选中态加粗笔画（同记账硬币的做法）
const SwordsIcon = ({ filled }: { filled?: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" strokeWidth={filled ? 2.4 : 1.8} stroke="currentColor" className="w-6 h-6" strokeLinecap="round" strokeLinejoin="round">
    <path d="M4.2 3.8l13.6 13.6M13.3 17.9l4.6-4.6M19.2 19.2l.6.6" />
    <path d="M19.8 3.8L6.2 17.4M10.7 17.9l-4.6-4.6M4.8 19.2l-.6.6" />
  </svg>
);

// 「任务」：打了勾的方框；选中态加粗笔画
const TaskIcon = ({ filled }: { filled?: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" strokeWidth={filled ? 2.4 : 1.8} stroke="currentColor" className="w-6 h-6" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3.9" y="3.9" width="16.2" height="16.2" rx="4.2" />
    <path d="M8.3 12.4l2.6 2.6 4.9-5.4" />
  </svg>
);

// 「记录」：铅笔（heroicons pencil；选中 = 实心）
const PenIcon = ({ filled }: { filled?: boolean }) => (
  <svg viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} strokeWidth={1.8} stroke="currentColor" className="w-6 h-6">
    <path d="M16.862 4.487l1.687-1.688a1.875 1.875 0 112.652 2.652L6.832 19.82a4.5 4.5 0 01-1.897 1.13l-2.685.8.8-2.685a4.5 4.5 0 011.13-1.897L16.863 4.487z" strokeLinecap="round" strokeLinejoin="round" />
    {!filled && <path d="M16.862 4.487L19.5 7.125" strokeLinecap="round" strokeLinejoin="round" />}
  </svg>
);

/** 沙漏：逆境试炼（番茄钟） */
const HourglassIcon = ({ filled }: { filled?: boolean }) => (
  <svg viewBox="0 0 24 24" fill="none" strokeWidth={1.8} stroke="currentColor" className="w-6 h-6">
    <path d="M6.5 3.5h11M6.5 20.5h11" strokeLinecap="round" />
    <path d="M7.5 3.5v2.6c0 1.6.8 3.1 2.2 4L12 12l2.3-1.9c1.4-.9 2.2-2.4 2.2-4V3.5M7.5 20.5v-2.6c0-1.6.8-3.1 2.2-4L12 12l2.3 1.9c1.4.9 2.2 2.4 2.2 4v2.6" strokeLinecap="round" strokeLinejoin="round" />
    {filled && <path d="M9 18.2c0-1.2.7-2.3 1.8-2.9L12 14.6l1.2.7c1.1.6 1.8 1.7 1.8 2.9v2.3H9z" fill="currentColor" stroke="none" />}
  </svg>
);

type NavIcon = (props: { filled?: boolean }) => JSX.Element;
interface NavItem { id: string; label: string; Icon: NavIcon }

// 导航的形制（B+C 混合 IA 定稿）：首页固定在第 1 格、黑猫 ◈ 固定在中央（非路由），其余三格可在设置里自定义
// （第 38 批 j，见 utils/bottomNav）；出厂是 行动 / 羁绊 / 菜单。settings 经「菜单」宫格到达；任务+记录已合并为「行动」页。
// @copy
const HOME_ITEM: NavItem = { id: 'dashboard', label: '首页', Icon: HomeIcon };

const NAV_ICONS: Record<NavEntryId, NavIcon> = {
  actions: BoltIcon,
  todos: TaskIcon,
  activities: PenIcon,
  cooperation: ConfidantIcon,
  menu: MenuGridIcon,
  ledger: LedgerCoinIcon,
  trial: HourglassIcon,
  statistics: StatsIcon,
  achievements: TrophyIcon,
  astrology: MoonIcon,
  battle: SwordsIcon,
  settings: GearIcon,
};

/** 名字现取：条目会被记住，主题包换了文案也得跟上 */
const toNavItem = (id: NavEntryId): NavItem => ({ id, get label() { return navEntry(id).label; }, Icon: NAV_ICONS[id] });

/** 蓝黄红用自己频道的那套；自定义主题、朴素界面用上面的细线图标 */
const useGlyphSkin = () => { const skin = useShellChannel(), classic = useClassic(); return classic || skin === 'neutral' ? null : skin; };
/** 一格的图标：主题包给了就画包里的 */
const ItemGlyph = ({ item, active }: { item: NavItem; active: boolean }) => {
  const skin = useGlyphSkin();
  return <PackGlyph slot={`icon.${item.id}`} on={active}>{skin ? <NavGlyph id={item.id as NavGlyphId} skin={skin} on={active} /> : <item.Icon filled={active} />}</PackGlyph>;
};

/** 「换底部栏」（components/nav/NavEditor）要照着真底栏画，用同一套图标 */
export const NavEntryIcon = ({ id, filled }: { id: NavEntryId; filled?: boolean }) => {
  const Icon = NAV_ICONS[id], skin = useGlyphSkin();
  return <PackGlyph slot={`icon.${id}`} on={filled}>{skin ? <NavGlyph id={id} skin={skin} on={filled} /> : <Icon filled={filled} />}</PackGlyph>;
};
export const NavHomeIcon = () => { const skin = useGlyphSkin(); return <PackGlyph slot="icon.dashboard">{skin ? <NavGlyph id="dashboard" skin={skin} /> : <HomeIcon />}</PackGlyph>; };
export { CatSilhouetteIcon };

/** 中间的键画什么：助手是猫头；换成别的事就画那件事 */
const CENTER_MARK: Record<string, MarkName> = { record: 'pen', todo: 'bolt', ledger: 'coin', trial: 'hourglass', tarot: 'orb', wheel: 'compass' };
/** 主题包画了那件事的图标，就用包里的 */
const CENTER_SLOT: Record<string, string> = { record: 'icon.activities', todo: 'icon.todos', ledger: 'icon.ledger', trial: 'icon.trial', tarot: 'icon.astrology' };
const CenterFace = ({ act, className, size }: { act: Act; className: string; size: number }) => {
  if (act === 'assistant') return <CatSilhouetteIcon className={className} />;
  if (act === 'go.dashboard') return <NavHomeIcon />;
  if (act.startsWith('go.')) return <NavEntryIcon id={act.slice(3) as NavEntryId} filled />;
  const mark = <Mark name={CENTER_MARK[act]} size={size} />;
  return CENTER_SLOT[act] ? <PackGlyph slot={CENTER_SLOT[act]} className={className}>{mark}</PackGlyph> : mark;
};

/** 底部栏可自定义的三格。选择器返回字符串：设置里别的字段怎么变都不会让导航重渲染 */
const useBottomNavItems = (): NavItem[] => {
  const key = useAppStore(s => resolveBottomNav(s.settings).join(','));
  return useMemo(() => (key.split(',') as NavEntryId[]).map(toNavItem), [key]);
};

/** 左侧栏的条目（不含首页、助手）：跟着底部栏的三格，再补上记账（开着才有）和菜单 */
const useSidebarItems = (): NavItem[] => {
  const key = useAppStore(s => sidebarNavIds(s.settings).join(','));
  return useMemo(() => (key.split(',') as NavEntryId[]).map(toNavItem), [key]);
};

/** 执行一次点按的去向（见 utils/bottomNav 的 navPress）。go：真正换页的那一下怎么做（底部栏包一层转场，侧栏直接换） */
const applyNavPress = (press: NavPress, currentPage: string, go: (commit: () => void) => void) => {
  const st = useAppStore.getState();
  if (press.kind === 'subTab') st.setActionsSubTab(press.tab);
  // 组织模块按需加载，不进主包
  else if (press.kind === 'bond') void import('@/components/org/BondTitle').then((m) => m.toggleBondView(currentPage));
  else if (press.kind === 'go') {
    go(() => {
      const now = useAppStore.getState();
      if (press.subTab) now.setActionsSubTab(press.subTab);
      now.setCurrentPage(press.page);
    });
  }
};

/**
 * AI 后台任务小圆点（第 27 批）：有任务在跑（呼吸）或写好了还没看（常亮）时，挂在黑猫入口的右上角。
 * 读 utils/aiJobs 的表；颜色按频道：中性红、P3 洋红、P4 墨黑（蓝圆壳上）、P5 纸白（黑基座上）。
 */
const AIJobsDot = ({ channel }: { channel: 'neutral' | 'p3' | 'p4' | 'p5' }) => {
  const running = useAIJobs(s => s.running.length > 0);
  const pending = useAIJobs(s => s.notes.length > 0);
  if (!running && !pending) return null;
  const color = channel === 'p3' ? P3R.magenta : channel === 'p4' ? '#131313' : channel === 'p5' ? P5R.paper : '#ef4444';
  const ring = channel === 'p5' ? '#050505' : '#ffffff';
  return (
    <span
      aria-hidden
      data-aijobs-dot={running ? 'running' : 'done'}
      className={`pointer-events-none absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full ${running ? 'animate-pulse' : ''}`}
      style={{ background: color, boxShadow: `0 0 0 2px ${ring}` }}
    />
  );
};


// 导出供 Settings 页面复用图标（成就入口行）
export { TrophyIcon };

const SidebarInner = () => {
  useCopyVersion();
  // 逐字段订阅：无选择器的 useAppStore() 会让**任何**一次 store 写入都重渲染整条侧栏
  // （记一笔账、勾一个任务、同步落库……）。侧栏真正在意的只有这几个值。
  const currentPage = useAppStore(s => s.currentPage);
  const actionsSubTab = useAppStore(s => s.actionsSubTab);
  // 侧栏的条目跟着底部栏的自定义走（第 38 批 j）：三格之外补上记账（受 F5 记账总开关控制）和菜单
  const items = useSidebarItems();
  const activeId = activeNavId(['dashboard', ...items.map(i => i.id)], currentPage, actionsSubTab);
  // F6：黑猫对话窗（NavigatorWindow 挂在 App 顶层，这里只负责打开）
  const openNavigator = useNavigatorStore((s) => s.open);
  // P3R：蓝主题侧栏换形（水面底 + 蓝斜块选中 + 洋红角），其余主题不受影响
  const p3 = useShellChannel() === 'p3';
  /** 蓝频道的深底；朴素界面还是上一版的白底 */
  const sea = !useClassic() && p3;
  // P5R：红主题侧栏换形（纯黑底 + 猩红斜块选中 + 纸色字）
  const p5 = useShellChannel() === 'p5';
  // P4R：黄主题侧栏换形（奶油纸面 + 深色亮条选中，side-nav.css）
  const p4 = useShellChannel() === 'p4';

  const renderItem = (item: NavItem) => {
    const active = item.id === activeId;
    return (
      <motion.button
        key={item.id}
        whileTap={{ scale: 0.97 }}
        aria-current={active ? 'page' : undefined}
        data-vt="nav-item"
        data-nav-id={item.id}
        onClick={() => {
          triggerNavFeedback();
          // 与底导同口径：已在「行动」再点 = 记录 ⇄ 任务 互切；已在「羁绊」再点 = 同伴 ⇄ 组织 互切。
          // 侧栏里菜单一直在（menuReachable），首页不兼任菜单入口
          applyNavPress(navPress(item.id, { currentPage, actionsSubTab, menuReachable: true }), currentPage, (commit) => commit());
        }}
        className={p3
          ? `relative w-full flex items-center gap-3 px-4 py-2.5 transition-all duration-150 cursor-pointer text-sm font-black ${
              active ? 'text-[color:var(--p3r-on,#ffffff)]' : 'hover:bg-[color:var(--p3r-cyan-faint,#e2f2fa)]'
            }`
          : p5
            ? `relative w-full flex items-center gap-3 px-4 py-2.5 transition-all duration-150 cursor-pointer text-sm font-black ${
                active ? 'text-white' : 'text-[#d9d3c7] hover:bg-[#1f1e1c]'
              }`
          : p4 ? 'sn4-it' : `w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-150 cursor-pointer ${
              active
                ? 'bg-primary/10 dark:bg-primary/15 text-primary'
                : 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-200'
            }`}
        style={p3
          ? (active ? { clipPath: slantClip(10), background: P3R.blue } : { clipPath: slantClip(10), color: P3R.inkSoft })
          : p5
            ? (active ? { clipPath: roughQuad(310 + item.id.charCodeAt(0), 5), background: P5R.red } : { clipPath: roughQuad(310 + item.id.charCodeAt(0), 5) })
            : undefined}
      >
        <ItemGlyph item={item} active={active} />
        <span className={p4 ? undefined : p3 || p5 ? 'text-sm' : `text-sm font-medium ${active ? 'font-semibold' : ''}`}>{item.label}</span>
        {p3 ? (
          active && <span aria-hidden className="absolute bottom-0 right-4 h-[6px] w-[15px]" style={{ background: P3R.magenta, clipPath: 'polygon(30% 0, 100% 0, 70% 100%, 0 100%)' }} />
        ) : p5 ? (
          active && <span aria-hidden className="absolute bottom-1 right-4"><svg viewBox="0 0 100 100" width={12} height={12}><polygon points={starPtsSidebar} fill="#fff" /></svg></span>
        ) : p4 ? active && <P4Sparkle size={15} color="var(--sn4-star, #fff200)" className="ml-auto" /> : (
          active && (
            <motion.div
              layoutId="sidebar-active"
              className="ml-auto w-1 h-5 bg-primary rounded-full"
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            />
          )
        )}
      </motion.button>
    );
  };

  return (
    <motion.aside
      data-vt="nav"
      initial={{ x: -280 }}
      animate={{ x: 0 }}
      transition={{ type: 'spring', stiffness: 300, damping: 30 }}
      // zClass.nav：p3 页面壳带 fixed 全屏水面底（绘制序在侧栏后），无 z 的侧栏会被整条盖住（横屏上报根因）
      className={`hidden wide:flex wide:flex-col wide:w-60 h-screen fixed left-0 top-0 ${zClass.nav} ${
        p4 ? 'sn-p4' : sea ? 'sn-p3 p3-sea dark' : p3 || p5 ? '' : 'bg-white dark:bg-gray-900 border-r border-gray-100 dark:border-gray-800 shadow-sm'
      }`}
      style={p3 && !sea
        ? { background: 'var(--p3r-sheet-grad, linear-gradient(175deg, #f8fcff 0%, #eaf5fb 60%, #dfeff8 100%))', borderRight: '1px solid rgba(var(--p3r-cyan-rgb,53,209,232),0.4)', boxShadow: '0 0 24px rgba(38,96,140,0.08)' }
        : p5
          ? { background: '#050505', borderRight: '2px solid rgba(var(--p5-paper-rgb,240,233,223),0.35)' }
          : undefined}
    >
      <div className="px-6 pt-8 pb-6">
        <div className="flex items-center gap-3">
          <div className={`w-8 h-8 overflow-hidden flex-shrink-0 ${p3 ? '' : 'rounded-xl'}`} style={p3 ? { clipPath: slantClip(5) } : undefined}>
            {/* 包里的标志写了 currentColor 就跟着主色走：直接当图片放，夜间是黑底上一块黑 */}
            <PackGlyph slot="logo" className="h-full w-full text-primary"><img src="/icon.png" alt="靛蓝色房间" className="w-full h-full object-cover" /></PackGlyph>
          </div>
          <div>
            {p3 ? (
              <h1 className="inline-flex items-end text-[17px] font-black italic leading-none tracking-tight" style={{ color: P3R.ink, fontFamily: '"Noto Sans SC Black", "Velvet Sans SC", sans-serif' }}>
                靛蓝色房间
                <TitlePeriod className="mb-0 ml-1 scale-[0.6]" style={{ transformOrigin: 'left bottom' }} />
              </h1>
            ) : p5 ? (
              <h1 className="text-[16px] font-black leading-none" style={{ color: P5R.paper }}>靛蓝色房间</h1>
            ) : p4 ? (
              <h1 className="text-[18px] font-black leading-none">靛蓝色房间</h1>
            ) : (
              <h1 className="text-base font-bold text-gray-900 dark:text-white leading-none">靛蓝色房间</h1>
            )}
            <p className={p4 ? undefined : p3 || p5 ? 'mt-0.5 text-[11px] font-black tracking-[0.14em]' : 'text-[11px] text-gray-400 dark:text-gray-500 mt-0.5'} style={p3 ? { color: P3R.blue } : p5 ? { color: P5R.red } : undefined}>{latinName()}</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 min-h-0 overflow-y-auto px-3 pb-[calc(1rem+var(--app-safe-bottom,0px))] space-y-0.5">
        {renderItem(HOME_ITEM)}
        {items.slice(0, 1).map(renderItem)}

        {/* 黑猫项：非页面路由，无激活态——打开 NavigatorWindow，与 BottomNav 中央 ◈ 同一去处。
            小号菱形 = rotate-45 圆角方块内嵌 -rotate-45 猫剪影（字恒水平原则同样适用于图标内容） */}
        <motion.button
          whileTap={{ scale: 0.97 }}
          onClick={() => {
            triggerNavFeedback();
            openNavigator();
          }}
          className={p3
            ? 'w-full flex items-center gap-3 px-4 py-2.5 transition-all duration-150 cursor-pointer text-sm font-black hover:bg-[color:var(--p3r-cyan-faint,#e2f2fa)]'
            : p5
              ? 'w-full flex items-center gap-3 px-4 py-2.5 transition-all duration-150 cursor-pointer text-sm font-black text-[#d9d3c7] hover:bg-[#1f1e1c]'
              : p4 ? 'sn4-it' : 'w-full flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-150 cursor-pointer text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-900 dark:hover:text-gray-200'}
          style={p3 ? { clipPath: slantClip(10), color: P3R.inkSoft } : p5 ? { clipPath: roughQuad(333, 5) } : undefined}
        >
          <span className="relative w-6 h-6 flex items-center justify-center flex-none" aria-hidden="true">
            <AIJobsDot channel={p3 ? 'p3' : p5 ? 'p5' : p4 ? 'p4' : 'neutral'} />
            {p3 ? (
              <span className="flex h-[20px] w-[20px] items-center justify-center" style={{ background: P3R.cyan, clipPath: slantClip(4) }}>
                <CatSilhouetteIcon className="h-3.5 w-3.5 text-[color:var(--p3r-ink,#0a1230)]" />
              </span>
            ) : p5 ? (
              <span className="flex h-[20px] w-[20px] items-center justify-center" style={{ background: '#050505', border: '1.5px solid rgba(var(--p5-paper-rgb,240,233,223),0.7)' }}>
                <CatSilhouetteIcon className="h-3.5 w-3.5 text-[color:var(--p5-red,#c00008)]" />
              </span>
            ) : p4 ? (
              <span className="sn4-cat"><CatSilhouetteIcon className="h-3.5 w-3.5" /></span>
            ) : (
              <span className="w-[18px] h-[18px] rotate-45 rounded-[5px] bg-primary shadow-sm shadow-primary/40 flex items-center justify-center">
                <CatSilhouetteIcon className="w-3 h-3 -rotate-45 text-white" />
              </span>
            )}
          </span>
          <span className={p4 ? undefined : p3 || p5 ? 'text-sm' : 'text-sm font-medium'}>助手</span>
        </motion.button>

        {items.slice(1).map(renderItem)}
      </nav>
    </motion.aside>
  );
};

type HoldProps = Pick<React.HTMLAttributes<HTMLButtonElement>, 'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerLeave' | 'onPointerCancel' | 'onContextMenu'>;

/** 长按已经用掉了这一下：松手后补来的那次点击不管落在谁身上（底栏的格子、刚弹出来的面板）都吃掉 */
const swallowNextClick = () => {
  const eat = (e: MouseEvent) => { e.stopPropagation(); e.preventDefault(); };
  const off = () => window.removeEventListener('click', eat, true);
  const up = () => { window.setTimeout(off, 350); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true); window.removeEventListener('touchend', up, true); };
  window.addEventListener('click', eat, true);
  window.addEventListener('pointerup', up, true);
  window.addEventListener('pointercancel', up, true);
  window.addEventListener('touchend', up, true);
};
/** 长按半秒（同中间的助手），手指挪开就不算 */
const useHoldTab = (run: () => void): HoldProps => {
  const s = useRef({ timer: 0, x: 0, y: 0 }), fn = useRef(run);
  fn.current = run;
  useEffect(() => { const h = s.current; return () => window.clearTimeout(h.timer); }, []);
  return useMemo(() => {
    const h = s.current, stop = () => window.clearTimeout(h.timer);
    return {
      onPointerDown: (e: ReactPointerEvent) => {
        stop();
        if (e.button !== 0) return;
        h.x = e.clientX; h.y = e.clientY;
        h.timer = window.setTimeout(() => { swallowNextClick(); fn.current(); }, 500);
      },
      onPointerMove: (e: ReactPointerEvent) => { if (Math.hypot(e.clientX - h.x, e.clientY - h.y) > 10) stop(); },
      onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
      onContextMenu: (e: ReactMouseEvent) => e.preventDefault(),
    };
  }, []);
};

/** 常规 tab（移动端）：激活指示条 = 斜切平行四边形，layoutId 在四格之间滑动。
 *  P4：奶油圆顶瓷砖 + 橙星角标；P3：整格蓝斜块白字；其余：顶部小条。 */
const NavTab = ({ item, active, onSelect, hold, p3 = false, p5 = false }: { item: NavItem; active: boolean; onSelect: (e: ReactMouseEvent<HTMLButtonElement>) => void; hold: HoldProps; p3?: boolean; p5?: boolean }) => {
  const isP4 = useShellChannel() === 'p4';

  if (p5) {
    // P5R（p5-dashboard 设计稿底导）：黑舞台上每格 = 纸白描边斜块，选中格整块猩红
    const seed = 300 + item.id.length * 7 + item.id.charCodeAt(0);
    return (
      <motion.button
        whileTap={{ scale: 0.93 }}
        onClick={onSelect}
        {...hold}
        aria-current={active ? 'page' : undefined}
        data-vt="nav-item"
        data-nav-id={item.id}
        className={`relative mx-1 flex h-[54px] flex-1 cursor-pointer select-none flex-col items-center justify-center self-center ${active ? 'text-white' : 'text-[color:var(--p5-paper,#f0e9df)]'}`}
      >
        <span aria-hidden className="absolute inset-0" style={{ background: P5R.paper, clipPath: roughQuad(seed, 5) }} />
        <span aria-hidden className="absolute inset-[2.5px]" style={{ background: active ? P5R.red : '#050505', clipPath: roughQuad(seed + 0.3, 4) }} />
        <div
          className="relative flex flex-col items-center justify-center gap-1"
          style={{ transform: 'translateY(var(--bottom-nav-content-shift, 0px))' }}
        >
          <ItemGlyph item={item} active={active} />
          <span className="text-[11px] font-black leading-none">{item.label}</span>
        </div>
      </motion.button>
    );
  }

  if (isP4) {
    return (
      <motion.button
        whileTap={{ scale: 0.92 }}
        onClick={onSelect}
        {...hold}
        aria-current={active ? 'page' : undefined}
        data-vt="nav-item"
        data-nav-id={item.id}
        className="relative mx-0.5 flex h-full flex-1 cursor-pointer select-none flex-col items-center justify-center rounded-t-2xl bg-[var(--ui-paper)] text-[#131313]"
      >
        {active && (
          <P4Sparkle
            size={14}
            color="var(--p4-orange, #f9a11b)"
            className="absolute right-1.5 top-1.5"
          />
        )}
        <div
          className="flex flex-col items-center justify-center gap-1"
          style={{ transform: 'translateY(var(--bottom-nav-content-shift, 0px))' }}
        >
          <ItemGlyph item={item} active={active} />
          <span className="text-[11px] font-black leading-none">{item.label}</span>
        </div>
      </motion.button>
    );
  }

  return (
    <motion.button
      whileTap={{ scale: 0.88 }}
      onClick={onSelect}
      {...hold}
      aria-current={active ? 'page' : undefined}
      data-vt="nav-item"
      data-nav-id={item.id}
      className={`relative flex flex-col items-center justify-center flex-1 h-full cursor-pointer select-none transition-colors duration-150 ${
        active ? (p3 ? 'text-[color:var(--p3r-on,#ffffff)]' : 'text-primary') : 'text-gray-400 dark:text-gray-500'
      }`}
    >
      {active && (
        // 约束：layout 动画期间 Framer 的 projection
        // 独占本元素 transform——静态 skew 直接写在 layoutId 元素上会被覆盖，
        // 必须放内层子 div；水平居中也因此只能用负 margin，不能用 -translate-x-1/2
        p3 ? (
          // P3R（p3-dashboard 设计稿底导）：选中项 = 亮蓝实心斜块填满整格
          <motion.div layoutId="bottomnav-active" transition={springSnappy} aria-hidden="true" className="absolute inset-x-0.5 top-1 bottom-1.5">
            <div className="absolute inset-0" style={{ background: P3R.blue, clipPath: 'polygon(10px 0, 100% 0, calc(100% - 10px) 100%, 0 100%)' }} />
          </motion.div>
        ) : (
          <motion.div
            layoutId="bottomnav-active"
            transition={springSnappy}
            aria-hidden="true"
            className="absolute top-0 w-9 h-1.5"
            style={{ left: '50%', marginLeft: '-18px' }}
          >
            <div className="absolute inset-0 bg-primary" style={{ transform: 'skewX(var(--ui-skew-ui))' }} />
          </motion.div>
        )
      )}
      {/* iOS standalone 下由 --bottom-nav-content-shift 微调内容基线（行高压缩为 48px 时回正视觉重心）
          relative：p3 的整格指示块是 positioned 元素，内容必须同为 positioned 才能压在其上 */}
      <div
        className="relative flex flex-col items-center justify-center gap-1"
        style={{ transform: 'translateY(var(--bottom-nav-content-shift, 0px))' }}
      >
        <ItemGlyph item={item} active={active} />
        <span className={`text-[11px] leading-none ${active ? 'font-semibold' : 'font-normal'}`}>
          {item.label}
        </span>
      </div>
    </motion.button>
  );
};

/**
 * 实测「页面那块屏的底边 − BottomNav 底边」并写进 --bottom-nav-overhang。
 *
 * 为什么需要它：外壳是 height:100vh，BottomNav 是 fixed bottom:0。
 * 绝大多数环境里这两条底边严丝合缝重合，差值恒为 0，页面的底部留白按静态公式算就够。
 * 但 iOS 的 PWA standalone 会出现两者**不在同一条线上**的情形——系统把可视视口向上内缩
 * 了一截（Home Indicator 那条），fixed 元素贴的是内缩后的底边，而 100vh 仍是整块屏幕高。
 * 于是滚动容器的底端有一段落在可视区之外：页面按老公式留的白全被这段吃掉，
 * 滚到底时页面最后一行正好被压在栏下面，看得见、点不到。用户上报「只有 iOS 复现」。
 *
 * 静态常量修不了这件事：内缩多少是运行时才知道的。所以这里量一次，差多少补多少。
 * 其他端量出来就是 0，加出来的 calc 与改动前逐像素相同——这是「别的端不受影响」的保证。
 */
const useNavOverhangProbe = (ref: React.RefObject<HTMLElement>) => {
  useEffect(() => {
    const write = (px: number) =>
      document.documentElement.style.setProperty('--bottom-nav-overhang', `${px}px`);

    let raf = 0;
    let idle = 0;
    const measure = () => {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (idle) { clearTimeout(idle); idle = 0; }
      const el = ref.current;
      // 页面自己滚（每页一块屏）；页还没搭起来时先看外壳
      const root = pageScroller() ?? document.getElementById('root');
      // 左侧栏布局下底导是 display:none（wide:hidden），rect 全 0 —— 那时侧栏当家，不补偿
      if (!el || !root || el.getBoundingClientRect().height === 0) return write(0);
      const gap = root.getBoundingClientRect().bottom - el.getBoundingClientRect().bottom;
      // 只补正向错位；入场动画期间 nav 还在下方（gap 为负）也落到 0，动画结束后再量一次
      write(Math.max(0, Math.round(gap)));
    };
    // rAF 量的是「这一帧布局定稿后」的值，是首选；但它在后台标签页/不合成帧的环境里
    // 会被彻底饿死（PWA 被切走时就是这样），所以再挂一条定时兜底，谁先到谁量，
    // measure() 进门先把另一条取消，不会量两次。
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(measure);
      if (!idle) idle = window.setTimeout(measure, 250);
    };

    // 入场动画（initial y:100 → 0，弹簧约 500ms）落定前量到的是过程值，
    // 尾巴上再补两次；期间的中间值因为 max(0,…) 只会是 0，不会闪出错误留白。
    schedule();
    const t1 = window.setTimeout(schedule, 600);
    const t2 = window.setTimeout(schedule, 1400);

    const ro = new ResizeObserver(schedule);
    ro.observe(document.documentElement);
    // #root 才是那条会跟栏错位的边（100vh 与内缩视口不一致时它先变），必须盯住
    const rootEl = document.getElementById('root');
    if (rootEl) ro.observe(rootEl);
    if (ref.current) ro.observe(ref.current);

    window.addEventListener('resize', schedule);
    window.addEventListener('orientationchange', schedule);
    // iOS 键盘/工具栏伸缩走的是 visualViewport，window.resize 不一定跟着响
    window.visualViewport?.addEventListener('resize', schedule);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      if (idle) clearTimeout(idle);
      clearTimeout(t1);
      clearTimeout(t2);
      ro.disconnect();
      window.removeEventListener('resize', schedule);
      window.removeEventListener('orientationchange', schedule);
      window.visualViewport?.removeEventListener('resize', schedule);
      write(0);
    };
  }, [ref]);
};

const BottomNavInner = () => {
  useCopyVersion();
  // 同 Sidebar：逐字段订阅，别让每次 store 写入都重渲染底导
  const currentPage = useAppStore(s => s.currentPage);
  const setCurrentPage = useAppStore(s => s.setCurrentPage);
  const actionsSubTab = useAppStore(s => s.actionsSubTab);
  // 可自定义的三格（第 38 批 j）：首页右边一格 + 助手右边两格
  const slots = useBottomNavItems();
  const activeId = activeNavId(['dashboard', ...slots.map(i => i.id)], currentPage, actionsSubTab);
  const menuOnBar = slots.some(i => i.id === 'menu');
  // F6：黑猫对话窗（NavigatorWindow 挂在 App 顶层，这里只负责打开）
  const openNavigator = useNavigatorStore((s) => s.open);
  const channel = useShellChannel();
  const isP4 = channel === 'p4';
  // P3R：蓝主题底导换形（选中整格蓝斜块 / 黑猫去菱形壳），红黄频道不受影响
  const p3 = channel === 'p3';
  /** 蓝频道的深底；朴素界面还是上一版的白底 */
  const sea = !useClassic() && p3;
  // P5R：红主题底导换形（黑舞台 + 纸描边斜块 tab + 中央六边形黑基座红猫）
  const p5 = channel === 'p5';

  // P8.3 长按轮盘：◈ 按住 500ms 绽放快捷跳转半环（guide §22.5 长按时长统一口径）；
  // 短按语义不变（开黑猫）。suppressClick 挡掉长按触发后随 pointerup 而来的那次 click。
  const [wheelOpen, setWheelOpen] = useState(false);
  const [wheelOrigin, setWheelOrigin] = useState<{ x: number; y: number } | null>(null);
  const holdTimer = useRef<number | null>(null);
  const suppressClick = useRef(false);

  // 第 38 批 ee：长按首页 / 三格里任意一格 → 换底部栏。null = 还没打开过（那一包还没下载）
  const [editing, setEditing] = useState<boolean | null>(null);
  const holdTab = useHoldTab(() => { triggerLightHaptic(); setEditing(true); });

  // iOS PWA 底部错位补偿：量出 #root 与本栏底边的差，写进 --bottom-nav-overhang
  const navRef = useRef<HTMLElement>(null);
  useNavOverhangProbe(navRef);

  const cancelHold = () => {
    if (holdTimer.current !== null) {
      clearTimeout(holdTimer.current);
      holdTimer.current = null;
    }
  };
  useEffect(() => cancelHold, []);

  const centerRef = useRef<HTMLButtonElement>(null);
  const openWheel = () => {
    const rect = centerRef.current?.getBoundingClientRect();
    if (!rect) return;
    // 轮盘绽放音效 = 主题切换声（用户口径），触觉一并在内
    triggerWheelOpenFeedback();
    setWheelOrigin({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
    setWheelOpen(true);
  };
  const startHold = () => {
    suppressClick.current = false;
    cancelHold();
    holdTimer.current = window.setTimeout(() => {
      holdTimer.current = null;
      suppressClick.current = true;
      openWheel();
    }, 500);
  };

  // 中间的键点一下做什么（第 51 批 d）：平时是打开助手；用户自己换过、或者主题包换过就听那份，助手挪到转盘上
  const { center } = useFlow(), asked = useActs((s) => s.wheel), askedBefore = useRef(asked);
  // 别处（小卡片的按钮）叫转盘开
  useEffect(() => { if (asked === askedBefore.current) return; askedBefore.current = asked; openWheel(); }, [asked]);
  const pressCenter = (e: React.MouseEvent<HTMLButtonElement>) => {
    triggerNavFeedback();
    if (center === 'wheel') { openWheel(); return; }
    // 去别的页的，和底部栏的格子一样从手指那里荡开
    if (center === 'trial' || center === 'tarot' || center.startsWith('go.')) {
      const rect = e.currentTarget.getBoundingClientRect(), real = e.detail > 0 && (e.clientX !== 0 || e.clientY !== 0);
      playHeavyTransition(() => runAct(center), { effect: 'water', origin: real ? { x: e.clientX, y: e.clientY } : { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } });
      return;
    }
    runAct(center);
  };

  const wheelNavigate = (pageId: string) => {
    triggerNavFeedback();
    if (pageId === 'assistant') { openNavigator(); return; }
    // 松手瞬间衔接频道幕布：midpoint（全遮时刻）执行真正的切页
    playHeavyTransition(() => setCurrentPage(pageId));
  };

  const renderTab = (item: NavItem) => {
    const active = item.id === activeId;
    return (
      <NavTab
        key={item.id}
        item={item}
        p3={p3}
        p5={p5}
        active={active}
        hold={holdTab}
        onSelect={(e) => {
          triggerNavFeedback();
          /**
           * 去向见 utils/bottomNav 的 navPress：
           * 已在「行动」再点 = 记录 ⇄ 任务 互切（用户口径）；已在「羁绊」再点 = 同伴 ⇄ 组织 互切；
           * 单独的「任务」「记录」格在行动页里只换子页、不换页；
           * 「菜单」被换下去时，在首页再点一次「首页」= 去菜单；其余格原地点击无操作。
           */
          const press = navPress(item.id, { currentPage, actionsSubTab, menuReachable: menuOnBar });
          /**
           * 涨潮原点：**手指真正落下的点**（clientX/Y）优先。
           * 此前取按钮 rect 中心——按钮是 motion.button，正处于入场（nav 整条 y:100 弹入）
           * 或 whileTap 变换中时，rect 会带着变换走（实测入场未落定时 rect 偏出屏外，
           * 圆心表现为"从边缘扩散"，用户上报"从左侧扩散"）。指针坐标对任何变换免疫。
           * 键盘/合成 click（detail=0 或坐标 0,0）退回 rect 中心兜底。
           */
          const rect = e.currentTarget.getBoundingClientRect();
          const pointerReal = e.detail > 0 && (e.clientX !== 0 || e.clientY !== 0);
          const origin = pointerReal
            ? { x: e.clientX, y: e.clientY }
            : { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
          // P8.4 试验：底部栏切换走水波纹转场（从点击的 tab 涨潮铺满 → 幕布后切页 → 退潮露新页）
          applyNavPress(press, currentPage, (commit) => playHeavyTransition(commit, { effect: 'water', origin }));
        }}
      />
    );
  };

  return (
    <motion.nav
      ref={navRef}
      data-vt="nav"
      initial={{ y: 100 }}
      animate={{ y: 0 }}
      transition={{ type: 'spring', stiffness: 300, damping: 30 }}
      // iOS PWA 完整覆盖方案：
      //   · 使用**不透明 bg**（不再 /95），消除 iOS Safari 在 backdrop-filter + padding 区的
      //     渲染不一致（这是之前所有"灰条"的根源）
      //   · padding-bottom: var(--app-safe-bottom) → 让 BottomNav 物理延伸到 home bar 区
      //     iOS 的 home indicator pill 会半透明地叠加在 Tab 栏 bg 上，视觉融为一体
      //   · 牺牲：失去原本的毛玻璃半透明感。换来：iOS PWA 上 100% 无分隔条
      //   · 如果要恢复毛玻璃，把下面 bg-white → bg-white/95，加 backdrop-blur-md，
      //     接受 iOS PWA home bar 区可能再次出现轻微色差
      //
      // z-index 从 z-50 收编为 zClass.nav（40）：标准弹窗（modal=50）必须能盖住导航。
      // 前提是旧的树内浮层（PWAUpdateToast / CallingCardCutIn / auth 弹窗）已 portal 到
      // body——本 PR 的并行任务负责，层级表见 utils/zIndex.ts
      //
      // 图标区和 Home Indicator safe-area 分层渲染；iOS standalone 下 safe 层由 CSS 置 0，
      // 避免系统已避让后再叠一层底部空白（iOS 26 bottom chin gap，用户真机手改口径）。
      className={`wide:hidden fixed bottom-0 left-0 right-0 ${zClass.nav} flex flex-col ${
        isP4
          ? 'nav-p4 px-1' // p4-redraw：瓷砖坐在黄底上，缝隙露出舞台色——底色在 trial/strip.css（以前是透明的，页面滚过去会从缝里露字）
          : p5
            ? 'bg-black px-0.5' // p5-redraw：纯黑舞台条，纸描边瓷砖浮在其上
            : sea ? 'nav-p3 p3-sea dark' : 'bg-white dark:bg-gray-900 border-t border-gray-100 dark:border-gray-800'
      }`}
    >
      {/* 第 38 批 v：试炼在走的时候，底栏上沿多一条（自己订阅、自己决定要不要出现，不带着整条底栏重渲染） */}
      <TrialStrip />
      <div className="flex items-center h-[var(--bottom-nav-item-height,4rem)]">
        {renderTab(HOME_ITEM)}
        {slots.slice(0, 1).map(renderTab)}

        {/* 中央 ◈：黑猫入口（NavigatorWindow）。
            凸起约束：按钮 absolute 定位于中槽、-top-3 上浮 12px——脱离 flex 流，
            h-16 容器高度不被 w-14 按钮撑破，安全区 padding 与四格 tab 布局零跳动 */}
        <div className="relative flex-1 h-full">
          <motion.button
            data-vt="nav-center"
            data-coach="nav-center"
            data-act={center === 'assistant' ? undefined : center}
            ref={centerRef}
            aria-label={center === 'assistant' ? '助手（长按打开快捷跳转）' : copyFill('{0}（长按打开快捷跳转）', actName(center))}
            whileTap={{ scale: 0.9 }}
            onClick={(e) => {
              // 长按已触发轮盘：吞掉随 pointerup 而来的这次 click（短按语义不受影响）
              if (suppressClick.current) {
                suppressClick.current = false;
                return;
              }
              pressCenter(e);
            }}
            onPointerDown={startHold}
            onPointerUp={cancelHold}
            onPointerLeave={cancelHold}
            onContextMenu={(e) => e.preventDefault()}
            // rotate 走 motion style 而非 Tailwind rotate-45：whileTap 会接管 transform，
            // class 里的 rotate 在按压瞬间会被覆盖掉；motion 的 rotate / scale 独立合成。
            // 水平居中用 -ml-7（w-14 的一半）同理——translate 类靠不住；垂直居中同理走 my-auto。
            // touchAction none：长按-上滑手势期间禁掉浏览器滚动/长按系统行为。
            // P4：蓝色正圆 + 白描边 + 头顶三道黄色小放射线，不转菱形。P3R：黑猫去菱形壳——深蓝墨猫头直接坐在栏上，与四格图标同水平。
            // P5R：六边形黑基座 + 纸描边（设计稿中键形制），猫剪影转红——造型稿定、图标保猫（用户裁决）。
            style={{ rotate: isP4 || p3 || p5 ? 0 : 45, touchAction: 'none' }}
            // v2.7.0.2 尺寸微调（用户口径）：键身各挡 +4px（负 top/ml 同步 +2px 保持圆心
            // 不动），另有下方的隐形热区子层再向四周扩 6px——触控响应区放大的幅度大于
            // 可见键身的放大，两者都算小调整。
            className={`absolute left-1/2 flex items-center justify-center cursor-pointer select-none ${
              isP4
                ? '-top-3.5 -ml-[30px] w-[60px] h-[60px] rounded-full bg-[var(--ui-accent)] border-[3px] border-white text-[#131313]'
                : p3
                  ? 'top-0 bottom-0 my-auto -ml-[30px] w-[60px] h-[60px] text-[color:var(--p3-cat,#0a1230)]'
                  : p5
                    ? '-top-4 -ml-[38px] w-[76px] h-[72px] text-[color:var(--p5-red,#c00008)]'
                    : '-top-3.5 -ml-[30px] w-[60px] h-[60px] rounded-2xl bg-primary shadow-lg shadow-primary/30 text-white'
            }`}
          >
            {/* 隐形热区：长按 ◈ 的可触面积向四周再扩 6px（命中子元素冒泡到按钮，
                pointerdown/up/leave 全部照常走）。透明无视觉，随外壳一起旋转无碍。
                P4 多给 3px：inset 从 padding 盒起算，3px 边框会把扩边吃掉一半（实测 66→72）。 */}
            <span aria-hidden className={`absolute ${isP4 ? '-inset-[9px]' : '-inset-1.5'}`} />
            {p5 && (
              // 六边形基座：纸白外圈 + 纯黑内面（设计稿中键），猫压在其上
              <span aria-hidden className="pointer-events-none absolute inset-0">
                <span className="absolute inset-0" style={{ background: P5R.paper, clipPath: 'polygon(23% 6%, 71% 0%, 100% 44%, 79% 98%, 30% 94%, 1% 56%)' }} />
                <span className="absolute inset-[3.5px]" style={{ background: '#050505', clipPath: 'polygon(23% 6%, 71% 0%, 100% 44%, 79% 98%, 30% 94%, 1% 56%)' }} />
              </span>
            )}
            {isP4 && (
              // 头顶放射线（设计稿黑猫圈上的三道黄色短线）
              <svg
                aria-hidden
                viewBox="0 0 40 12"
                className="nav-rays pointer-events-none absolute -top-3.5 left-1/2 -ml-5 w-10"
              >
                <g stroke="var(--ui-bg)" strokeWidth="3" strokeLinecap="round">
                  <line x1="8" y1="10" x2="4" y2="3" />
                  <line x1="20" y1="8" x2="20" y2="1" />
                  <line x1="32" y1="10" x2="36" y2="3" />
                </g>
              </svg>
            )}
            {/* 内层 -rotate-45 回正：菱形是壳，猫保持水平（字恒水平的图形版）；P4 圆壳 / P3 无壳 / P5 六边形壳无需回正 */}
            <span className={`${isP4 || p3 || p5 ? '' : '-rotate-45'} relative flex items-center justify-center`} aria-hidden="true">
              {/* P3 无壳裸猫：可见的「键」就是猫本身，键身放大在这一档体现为猫 +2px */}
              <CenterFace act={center} className={p3 ? 'w-[38px] h-[38px]' : p5 ? 'w-8 h-8' : 'w-7 h-7'} size={p3 ? 34 : p5 ? 30 : 26} />
              <AIJobsDot channel={isP4 ? 'p4' : p3 ? 'p3' : p5 ? 'p5' : 'neutral'} />
            </span>
          </motion.button>
        </div>

        {slots.slice(1).map(renderTab)}
      </div>
      <div
        aria-hidden
        className={isP4 ? 'bg-[var(--ui-paper)]' : p5 ? 'bg-black' : sea ? '' : 'bg-white dark:bg-gray-900'}
        style={{ height: 'var(--bottom-nav-safe-height, var(--app-safe-bottom))' }}
      />
      {/* P8.3 轮盘（portal 到 body；手势在 window 级跟踪，与 ◈ 的长按触发配套） */}
      <RadialQuickNav
        open={wheelOpen}
        origin={wheelOrigin}
        onClose={() => { setWheelOpen(false); wheelTurned(); void noteStarter('wheel'); }}
        onNavigate={wheelNavigate}
      />
      {editing !== null && <Suspense fallback={null}><NavEditorSheet isOpen={editing} onClose={() => setEditing(false)} /></Suspense>}
    </motion.nav>
  );
};

/**
 * memo 化：两条导航都**不吃 props**，加上上面的逐字段订阅之后，
 * 它们只在 currentPage / actionsSubTab 变化时重渲染——App 每次重渲染
 * 不再顺手把整条导航（含 SVG 图标、频道分支、轮盘）一起重算。
 */
export const Sidebar = memo(SidebarInner);
export const BottomNav = memo(BottomNavInner);
