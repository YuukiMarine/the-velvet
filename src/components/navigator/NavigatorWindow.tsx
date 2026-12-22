/**
 * NavigatorWindow — F6 黑猫（Navigator）对话窗（Batch1 地基）。
 *
 * 全屏 overlay（portal，非页面路由）。本批 = 菜单层：每日问候（模板+状态拼接）、
 * chips 快捷动作 → 统一迷你表单 → 确认卡 → 执行回执（增强反馈免费继承），
 * 自由输入由黑猫模板接话（AI 对话层随 Batch2 接管，布局零改动）。
 *
 * 皮肤：board（蓝/粉/自定义）= P3R「深夜站内信」（复用 p3Kit 水面语言，-2° 斜置签名件）；
 * thief/tv = 中性深色兜底（其风格化随各自频道批次）。
 * 会话：当日延续、跨天清流（store/navigator，Batch1 仅内存）。
 */
import { lazy, Suspense, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore, useLayoutEffect } from 'react';
import { snapshotFile } from '@/utils/imageCrop';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { toLocalDateKey, useAppStore } from '@/store';
import { db } from '@/db';
import { useNavigatorStore, formatBubbleTime, TIME_GAP_MS, MAX_CHAT_IMAGES, type NavigatorMessage, type NavigatorTurnIssue } from '@/store/navigator';
import { buildAlbums } from '@/utils/navigatorAlbums';
import { hostOf, safeHttpUrl, type WebSource } from '@/utils/navigatorWeb';
import { ChatImageViewer } from './ChatImageViewer';
import { zClass } from '@/utils/zIndex';
import { useOverlayPresence } from '@/ui/overlayPause';
import { useModalA11y } from '@/utils/useModalA11y';
import { useBackHandler } from '@/utils/useBackHandler';
import { useBoldness } from '@/utils/boldness';
import { P3, P3_WATER_WIDE } from '@/components/navigator/p3Kit';
import { detectStagnation, stagnationTitle } from '@/utils/stagnationHint';
import { minimalStep } from '@/utils/minimalStep';
import type { Wish } from '@/types';
import { P4ArcRings, P4Flower, P4Sparkle } from '@/ui/p4Kit';
import { NavigatorActionForm } from './NavigatorActionForm';
import { LedgerCard, type LedgerCardActs } from './LedgerCards';
import type { LedgerSheetJob } from './LedgerCardSheets';
import { PresetAvatar } from './PresetAvatar';
import { BubbleMark, bubbleMarkOf, type MarkChannel } from '@/components/p5r/kit';
import { NavigatorNotebook } from './NavigatorNotebook';
import { peekOwnDay, subscribeOwnDay } from '@/utils/navigatorDay';
import { ImageCropDialog } from '@/components/ImageCropDialog';
import { mergedNavigatorPresets } from '@/constants/navigatorPresets';
import {
  ACTION_META, buildPreviewLines, emptyDraft, isLedgerCard, navAttrName,
  type FormDraft, type NavigatorDraft,
} from '@/utils/navigatorRegistry';
import { pinDay } from '@/utils/navigatorReceipt';
import { recordsLevelOf } from '@/utils/navigatorBriefing';
import { themeToChannel } from '@/ui/channel';
import { speechAvailable, recorderSupported, startRecording, transcribe, type Recording } from '@/utils/speech';
import { readAsDataUrl, downscaleDataUrl } from '@/utils/imageCrop';
import { getAssistantAIConfig, getVisionAIConfig } from '@/utils/aiClient';
import { freshUnreadSummary, requestOpenSummary } from '@/utils/reportNotice';
import { CameraIcon, MicIcon } from '@/components/settingsIcons';
import { cardImagesOf, setCardImages, takeCardImages, useCardImageList } from '@/utils/navigatorCardImages';
import { runCardAction, undoCardAction, useActionRow, hydrateAction, canUndo } from '@/utils/navigatorActions';
import { useCalendarCapabilities, addTodoToCalendar, maybeAutoCalendar, type TodoLike } from '@/utils/nativeCalendar';
import type { PreparedImage } from '@/utils/activityImages';
import { useTrialStore } from '@/utils/trialRun';

/** 从聊天里开的记账表（第 38 批 t）：第一次用到才加载 */
const LedgerCardSheets = lazy(() => import('./LedgerCardSheets'));

/** 当前人格的头像（剪影集/上传双轨；订阅 sessionId——切人格必换会话，借它触发重渲染）
 *
 *  修正（用户上报：三个主题上传头像都只有中间小小一个）：
 *  剪影是字形，只占 18px 合适；上传照片则应该**铺满头像壳**。
 *  fill 为真时改走绝对定位满框 + object-cover。 */
const CatFace = ({ className, fillWhenPhoto = true }: { className?: string; fillWhenPhoto?: boolean }) => {
  const avatar = useNavigatorStore((s) => (void s.sessionId, s.activePreset().avatar));
  const isPhoto = !!avatar?.startsWith('data:');
  if (isPhoto && fillWhenPhoto) {
    return <img src={avatar} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover" />;
  }
  return <PresetAvatar avatar={avatar} className={className} />;
};

// 人格名随 activePreset 动态取（Batch3）；'黑猫' 仅作窗口未初始化时的兜底

// ── 皮肤 token（p4 = 黄频道节目窗 / bright = P3R 白日水面（p3-navigator-reference-v2）/ 暗 = 中性兜底） ──
/** 聊天输入框最高长到这么高（≈5 行 16px 正文 + 内边距），再多就内部滚动 */
const COMPOSER_MAX_PX = 132;

const skinOf = (bright: boolean, p4 = false, p5 = false) => p5
  ? {
    // p5-navigator-reference-v2：红舞台（黑斜杠装饰）+ 纸信头 + 黑/纸尖角气泡（白圈硬影）+ 红发送
    root: undefined as string | undefined,
    // 纯红舞台：黑色图形全交给生长折线脊（背景斜纹会与之打架）
    rootStyle: { background: 'var(--p5-red, #c00008)' } as React.CSSProperties,
    headerSlab: 'bg-[color:var(--p5-paper,#f0e9df)]',
    headerStyle: { clipPath: 'polygon(2px 3px, 46% 0, calc(100% - 3px) 5px, calc(100% - 16px) calc(100% - 2px), 40% 100%, 0 calc(100% - 5px))', boxShadow: '0 5px 0 #000000' } as React.CSSProperties,
    headerText: { color: '#050505' } as React.CSSProperties,
    // 猫话：黑面白字，左缘一个尖尾指向头像（p5-navigator 稿）
    catBubble: 'text-[color:var(--p5-paper,#f0e9df)] font-bold',
    catBubbleStyle: {
      background: '#050505',
      clipPath: 'polygon(14px 6px, 62% 0, 100% 5px, calc(100% - 5px) calc(100% - 4px), 40% 100%, 15px calc(100% - 7px), 0 46%)',
      filter: 'drop-shadow(5px 6px 0 #6d0000)',
      borderRadius: 0,
    } as React.CSSProperties,
    // 用户话：纸面黑字，右缘尖尾
    userBubble: 'text-[#050505] font-bold',
    userBubbleStyle: {
      background: 'var(--p5-paper, #f0e9df)',
      clipPath: 'polygon(0 4px, 55% 0, calc(100% - 14px) 6px, 100% 48%, calc(100% - 15px) calc(100% - 6px), 42% 100%, 4px calc(100% - 5px))',
      filter: 'drop-shadow(5px 6px 0 #6d0000)',
      borderRadius: 0,
    } as React.CSSProperties,
    avatar: 'text-[color:var(--p5-red,#c00008)]',
    avatarStyle: { background: '#050505' } as React.CSSProperties,
    chip: 'text-[13px] font-black bg-[color:var(--p5-paper,#f0e9df)] text-[#050505]',
    chipStyle: { clipPath: 'polygon(10px 1px, calc(100% - 1px) 3px, calc(100% - 8px) calc(100% - 1px), 0 calc(100% - 3px))', boxShadow: '0 0 0 2px #050505, 3px 3.5px 0 #000000', paddingLeft: 16, paddingRight: 16 } as React.CSSProperties,
    inputBar: undefined as string | undefined,
    inputBarStyle: { background: 'transparent' } as React.CSSProperties,
    input: 'min-w-0 flex-1 bg-[color:var(--p5-paper,#f0e9df)] px-4 py-2.5 text-[16px] font-bold outline-none placeholder:text-[#6b6862]',
    inputStyle: { color: '#050505', clipPath: 'polygon(6px 0, 100% 2px, calc(100% - 4px) 100%, 0 calc(100% - 3px))', boxShadow: '0 0 0 2.5px #050505' } as React.CSSProperties,
    key: 'w-12 [clip-path:polygon(6px_0,100%_2px,calc(100%-5px)_100%,0_calc(100%-3px))]',
    keyTone: 'bg-[color:var(--p5-paper,#f0e9df)] text-[#050505]',
    send: 'flex h-11 w-14 shrink-0 items-center justify-center text-lg font-black text-white disabled:opacity-40',
    sendStyle: { background: 'var(--p5-red, #c00008)', clipPath: 'polygon(11px 2px, calc(100% - 2px) 0, calc(100% - 8px) calc(100% - 2px), 0 100%)', boxShadow: '0 0 0 2.5px #050505, 4px 4px 0 #000000' } as React.CSSProperties,
    card: 'bg-[color:var(--p5-paper,#f0e9df)] text-[#050505]',
    cardStyle: { clipPath: 'polygon(8px 2px, 40% 0, calc(100% - 4px) 6px, calc(100% - 9px) calc(100% - 4px), 50% 100%, 4px calc(100% - 8px))', boxShadow: '0 0 0 2.5px #050505, 4px 5px 0 #000000' } as React.CSSProperties,
    cardBtn: 'min-h-10 px-4 text-[13px] font-black text-white disabled:opacity-40 bg-[color:var(--p5-red,#c00008)] [clip-path:polygon(4px_1px,calc(100%-1px)_3px,calc(100%-4px)_calc(100%-1px),1px_calc(100%-3px))]',
    cardBtnGhost: 'min-h-10 px-3.5 text-[13px] font-black text-[#050505] bg-[color:var(--p5-paper-dim,#dcd4c4)] [clip-path:polygon(4px_1px,calc(100%-1px)_3px,calc(100%-4px)_calc(100%-1px),1px_calc(100%-3px))]',
    cardBtnText: 'min-h-10 px-2 text-[13px] font-bold text-[#6b6862]',
    stamp: 'px-2 py-0.5 text-[10px] font-black tracking-[0.12em]',
    stampStyle: { background: '#050505', color: 'var(--p5-paper, #f0e9df)', transform: 'rotate(-2deg)' } as React.CSSProperties,
  }
  : p4
  ? {
    // p4-navigator-reference-v2：黄舞台 + 奶油斜切信头（蓝圆黑猫）+ 奶油/黑气泡 + 蓝圆发送
    root: undefined as string | undefined,
    // 舞台底走 --p4-stage：夜间紫舞台自动跟随（--ui-bg 保持黄当强调，不能用）
    rootStyle: { background: 'var(--p4-stage, #ffd900)' } as React.CSSProperties,
    headerSlab: 'bg-[color:var(--p4-cream-face,#fff6d0)] shadow-[0_6px_0_rgba(19,19,19,0.15)]',
    headerStyle: { clipPath: 'polygon(0 0, 100% 0, 97% 100%, 0 100%)', borderRadius: 18 } as React.CSSProperties,
    headerText: { color: 'var(--ui-ink, #131313)' } as React.CSSProperties,
    catBubble: 'bg-[color:var(--p4-cream-face,#fff6d0)] shadow-[0_4px_0_rgba(19,19,19,0.12)] font-bold',
    catBubbleStyle: { clipPath: 'polygon(0 4%, 100% 0, 98.4% 100%, 0.8% 100%)', borderRadius: 16, color: 'var(--ui-ink, #131313)' } as React.CSSProperties,
    userBubble: 'text-[color:var(--p4-yellow,#ffd900)] shadow-[0_4px_0_rgba(19,19,19,0.25)] font-bold',
    userBubbleStyle: { background: '#131313', clipPath: 'polygon(1.6% 0, 100% 4%, 99.2% 100%, 0 100%)', borderRadius: 16 } as React.CSSProperties,
    avatar: 'text-[#131313]',
    avatarStyle: { background: 'var(--ui-accent, #2e6be0)', borderRadius: 9999, boxShadow: '0 0 0 3px #131313' } as React.CSSProperties,
    chip: 'text-[13px] font-black bg-[color:var(--p4-cream-face,#fff6d0)] text-[#131313] shadow-[0_3px_0_rgba(19,19,19,0.18)]',
    chipStyle: { clipPath: 'polygon(8% 0, 100% 0, 92% 100%, 0 100%)', borderRadius: 10, paddingLeft: 18, paddingRight: 18 } as React.CSSProperties,
    inputBar: undefined as string | undefined,
    inputBarStyle: { background: 'transparent' } as React.CSSProperties,
    input: 'min-w-0 flex-1 bg-[color:var(--p4-cream-face,#fff6d0)] px-4 py-2.5 text-[16px] font-bold outline-none placeholder:text-[#131313]/40 rounded-2xl',
    inputStyle: { color: 'var(--ui-ink, #131313)', clipPath: 'polygon(0 0, 100% 0, 98% 100%, 0 100%)' } as React.CSSProperties,
    key: 'w-11 rounded-full shadow-[0_3px_0_rgba(19,19,19,0.15)]',
    keyTone: 'bg-[color:var(--p4-cream-face,#fff6d0)] text-[color:var(--ui-ink,#131313)]',
    send: 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-lg font-black text-white disabled:opacity-40',
    sendStyle: { background: 'var(--ui-accent, #2e6be0)', boxShadow: '0 3px 0 rgba(19,19,19,0.25)' } as React.CSSProperties,
    card: 'bg-[color:var(--p4-cream-face,#fff6d0)] shadow-[0_5px_0_rgba(19,19,19,0.15)]',
    cardStyle: { borderRadius: 18, color: 'var(--ui-ink, #131313)' } as React.CSSProperties,
    cardBtn: 'min-h-10 px-4 text-[13px] font-black text-white disabled:opacity-40 rounded-xl bg-[var(--ui-accent,#2e6be0)]',
    cardBtnGhost: 'p4-onlight min-h-10 px-3.5 text-[13px] font-black text-[#131313] rounded-xl bg-[color:var(--p4-yellow,#ffd900)]',
    cardBtnText: 'min-h-10 px-2 text-[13px] font-bold text-[#131313]/60',
    stamp: 'px-2 py-0.5 text-[10px] font-black tracking-[0.12em]',
    stampStyle: { background: 'var(--p4-orange, #f9a11b)', color: '#131313', transform: 'rotate(-2deg)', borderRadius: 6 } as React.CSSProperties,
  }
  : bright
  ? {
    // 配色全部走 --p3r-* / --p3nav-* 变量（浅色值为 fallback）：夜间模式只覆盖变量，
    // 白日水面自动翻成深海面（bg-white 类由夜间毯式规则接管）。
    root: undefined as string | undefined,
    rootStyle: { background: 'var(--p3nav-root, linear-gradient(168deg, #f2f9fd 0%, #e6f3fa 52%, var(--p3d-cyan-pale, #cfeaf6) 100%))' },
    headerSlab: 'bg-white shadow-[0_10px_26px_rgba(38,96,140,.14)]',
    headerStyle: { clipPath: 'polygon(12px 0, 100% 0, calc(100% - 12px) 100%, 0 100%)' } as React.CSSProperties,
    headerText: { color: 'var(--p3r-ink, #0a1230)' },
    catBubble: 'shadow-[0_8px_22px_rgba(38,96,140,.12)]',
    // 右下角青三角：渐变在右下 14px 处硬切一刀（clip 斜切后正好是设计稿的小角）
    catBubbleStyle: { clipPath: 'polygon(14px 0, 100% 0, calc(100% - 14px) 100%, 0 100%)', background: 'var(--p3nav-cat-bub, linear-gradient(315deg, var(--p3r-cyan, #35d1e8) 13px, #c9e9f6 13px))', color: 'var(--p3r-ink, #0a1230)' } as React.CSSProperties,
    userBubble: 'text-white shadow-[0_8px_22px_rgba(var(--p3r-blue-rgb,27,87,255),.25)]',
    userBubbleStyle: { background: 'var(--p3r-blue, #1b57ff)', clipPath: 'polygon(0 0, calc(100% - 14px) 0, 100% 100%, 14px 100%)' } as React.CSSProperties,
    avatar: 'text-[color:var(--p3r-blue,#1b57ff)]',
    avatarStyle: { background: 'var(--p3r-cyan-pale, #cfeaf6)' } as React.CSSProperties,
    chip: 'bg-white text-[13px] font-black shadow-[0_6px_14px_rgba(38,96,140,.08)]',
    chipStyle: { color: 'var(--p3r-ink, #0a1230)', clipPath: 'polygon(9px 0, 100% 0, calc(100% - 9px) 100%, 0 100%)' } as React.CSSProperties,
    inputBar: undefined as string | undefined,
    inputBarStyle: undefined as React.CSSProperties | undefined,
    input: 'min-w-0 flex-1 bg-white px-4 py-3 text-[15px] font-bold outline-none placeholder:text-[color:var(--p3r-ph,#9ab4c9)] shadow-[0_8px_18px_rgba(38,96,140,.08)]',
    inputStyle: { color: 'var(--p3r-ink, #0a1230)', clipPath: 'polygon(12px 0, 100% 0, calc(100% - 12px) 100%, 0 100%)' } as React.CSSProperties,
    key: `w-12 ${SLANT_MD}`,
    keyTone: 'bg-white text-[color:var(--p3r-blue,#1b57ff)]',
    send: 'flex h-12 w-16 shrink-0 items-center justify-center text-lg font-black text-white disabled:opacity-40',
    sendStyle: { background: 'var(--p3r-blue, #1b57ff)', clipPath: 'polygon(10px 0, 100% 0, calc(100% - 10px) 100%, 0 100%)' } as React.CSSProperties,
    card: 'bg-white shadow-[0_14px_32px_rgba(38,96,140,.16)]',
    cardStyle: { clipPath: 'polygon(14px 0, 100% 0, calc(100% - 14px) 100%, 0 100%)', color: 'var(--p3r-ink, #0a1230)' } as React.CSSProperties,
    cardBtn: 'min-h-10 px-4 text-[13px] font-black text-white disabled:opacity-40 [clip-path:polygon(8px_0,100%_0,calc(100%-8px)_100%,0_100%)] bg-[color:var(--p3r-solid,#1b57ff)]',
    cardBtnGhost: 'min-h-10 px-3.5 text-[13px] font-black text-[color:var(--p3r-blue-deep,#0a3bd6)] [clip-path:polygon(8px_0,100%_0,calc(100%-8px)_100%,0_100%)] bg-[color:var(--p3r-cyan-pale,#cfeaf6)]',
    cardBtnText: 'min-h-10 px-2 text-[13px] font-bold opacity-60',
    stamp: 'px-2 py-0.5 text-[11px] font-black tracking-[0.14em]',
    stampStyle: { color: 'var(--p3r-blue, #1b57ff)' } as React.CSSProperties,
  }
  : {
    root: 'bg-[#0d1017]',
    rootStyle: undefined as React.CSSProperties | undefined,
    headerSlab: 'border border-white/10 bg-[#151923] rounded-2xl',
    headerStyle: undefined as React.CSSProperties | undefined,
    headerText: { color: '#fff' } as React.CSSProperties,
    catBubble: 'rounded-2xl rounded-tl-md border border-white/10 bg-[#171c27] text-gray-100',
    catBubbleStyle: undefined as React.CSSProperties | undefined,
    userBubble: 'rounded-2xl rounded-tr-md bg-primary/25 text-white',
    userBubbleStyle: undefined as React.CSSProperties | undefined,
    avatar: 'text-primary',
    avatarStyle: { background: 'rgba(255,255,255,.08)' } as React.CSSProperties,
    chip: 'rounded-full border border-white/15 bg-white/5 text-[13px] font-bold text-gray-200',
    chipStyle: undefined as React.CSSProperties | undefined,
    inputBar: 'bg-[#12151d]',
    inputBarStyle: undefined as React.CSSProperties | undefined,
    // 明确的暗色底（第 17 批）：原来的 bg-white/8 不在 Tailwind 透明度刻度里、类没生成，输入框落回浏览器默认白底，配白字就是白底白字。
    // color-scheme:dark 让浏览器的自动填充 / 输入法候选也按暗色画
    input: 'min-w-0 flex-1 rounded-xl border border-white/10 bg-[#1f2433] px-3 py-2.5 text-[16px] text-white caret-white outline-none [color-scheme:dark] placeholder:text-gray-500 focus:border-white/25',
    inputStyle: undefined as React.CSSProperties | undefined,
    key: 'w-11 rounded-full',
    keyTone: 'bg-white/10 text-gray-300',
    send: 'flex h-11 w-12 shrink-0 items-center justify-center rounded-xl bg-primary text-lg font-black text-white disabled:opacity-40',
    sendStyle: undefined as React.CSSProperties | undefined,
    card: 'rounded-2xl border border-white/10 bg-[#171c27] text-gray-100',
    cardStyle: undefined as React.CSSProperties | undefined,
    cardBtn: 'min-h-10 rounded-xl bg-primary px-4 text-[13px] font-bold text-white disabled:opacity-40',
    cardBtnGhost: 'min-h-10 rounded-xl border border-white/15 px-3.5 text-[13px] font-bold text-gray-200',
    cardBtnText: 'min-h-10 px-2 text-[13px] font-bold text-gray-400',
    stamp: 'rounded px-2 py-0.5 text-[10px] font-black tracking-[0.12em] bg-primary/25 text-primary',
    stampStyle: undefined as React.CSSProperties | undefined,
  };
type Skin = ReturnType<typeof skinOf>;

/* ── 头像框（照用户手绘 tx.svg 转译）────────────────────────
   原稿是两条带洞的路径：外黑环 + 内白环，两圈各自是歪的四边形。
   这里把三圈轮廓（黑外 / 白中 / 照面）归一化为百分比多边形，
   三层同框叠放，露出来的就是两道宽窄不一的不规则环。bbox 103.12×91.56。 */
/* 舞台巨星（粗描边）的五角星点集 */
const P5_BIG_STAR = '50,3 61.8,38.2 98.8,38.2 68.9,60.1 80.4,95.4 50,73.6 19.6,95.4 31.1,60.1 1.2,38.2 38.2,38.2';
/** 舞台巨星描边色：比原先 #8e0000 更贴近舞台红 #c00008，对比降一档（用户：再淡一些） */
const P5_STAR_TINT = '#ad0206';

const P5_AV_BLACK = 'polygon(0 0, 84.9% 7.3%, 100% 88.3%, 26.7% 100%)';
const P5_AV_WHITE = 'polygon(11.6% 7.3%, 81.9% 11.7%, 92.7% 83%, 30.6% 91.8%)';
const P5_AV_FACE = 'polygon(16.1% 10.3%, 80.6% 14.3%, 88.7% 79.9%, 32.3% 89.2%)';

/** P5 头像壳：黑外环 → 白环 → 照面（内容居中） */
const P5Avatar = ({ size = 38, children }: { size?: number; children: React.ReactNode }) => (
  <span
    className="relative mt-0.5 flex shrink-0 items-center justify-center"
    style={{ width: size, height: size * (91.56 / 103.12) }}
  >
    <span aria-hidden className="absolute inset-0" style={{ background: '#050505', clipPath: P5_AV_BLACK }} />
    <span aria-hidden className="absolute inset-0" style={{ background: 'var(--p5-paper, #f0e9df)', clipPath: P5_AV_WHITE }} />
    <span aria-hidden className="absolute inset-0" style={{ background: '#050505', clipPath: P5_AV_FACE }} />
    {/* 内容层满框：上传照片靠 absolute inset-0 铺满，剪影仍居中 */}
    <span className="relative flex h-full w-full items-center justify-center overflow-hidden text-[color:var(--p5-red,#c00008)]" style={{ clipPath: P5_AV_FACE }}>{children}</span>
  </span>
);

/* ── 对话框（照用户手绘 dhk.svg 转译）──────────────────────
   原稿：白多边形（描边）+ 黑多边形（面），左缘一个尖刺尾。bbox 241.16×61.17。
   缩放口径：X 用 px（尾巴与右缘斜刀口尺寸恒定，气泡变宽不会把尾巴拉长），
   Y 用 %（随行数等比）—— 这样样式比例在任意尺寸下都立得住。 */
/* 缩放口径（修正版）：Y 不再用 %——百分比会让白描边的厚度随气泡变高而等比变粗
   （用户上报：气泡高时白边过大），长文时更会把尾巴拉成巨刺。
   改成三种锚定：顶边离顶 px / 底边离底 px / 尾巴锚在垂直中心 ±px。
   于是描边厚度与尾巴尺寸在任意宽高下恒定，只有身体面积在长。 */
const BUB_EDGE_L = 'polygon(0 calc(50% + 6.1px), 22.8px calc(50% - 14.4px), 24px calc(50% - 7.8px), 30.5px calc(50% - 11.4px), 39.3px 2.5px, 100% 0, calc(100% - 36.8px) 100%, 13.3px calc(100% - 9.3px), 23.7px calc(50% + 7.6px), 15.3px calc(50% + 11.6px), 12.8px calc(50% + 4.9px))';
const BUB_FACE_L = 'polygon(6.2px calc(50% + 2.4px), 20px calc(50% - 8.9px), 22.7px calc(50% - 3.3px), 32.8px calc(50% - 6.9px), 40.8px 9px, calc(100% - 18.3px) 4.2px, calc(100% - 38px) calc(100% - 6.2px), 20.7px calc(100% - 14.8px), 27px calc(50% + 5.4px), 17.3px calc(50% + 8.8px), 15.3px 50%)';
/* 右尾版 = 水平镜像（x → 100% - x） */
const BUB_EDGE_R = 'polygon(100% calc(50% + 6.1px), calc(100% - 22.8px) calc(50% - 14.4px), calc(100% - 24px) calc(50% - 7.8px), calc(100% - 30.5px) calc(50% - 11.4px), calc(100% - 39.3px) 2.5px, 0 0, 36.8px 100%, calc(100% - 13.3px) calc(100% - 9.3px), calc(100% - 23.7px) calc(50% + 7.6px), calc(100% - 15.3px) calc(50% + 11.6px), calc(100% - 12.8px) calc(50% + 4.9px))';
const BUB_FACE_R = 'polygon(calc(100% - 6.2px) calc(50% + 2.4px), calc(100% - 20px) calc(50% - 8.9px), calc(100% - 22.7px) calc(50% - 3.3px), calc(100% - 32.8px) calc(50% - 6.9px), calc(100% - 40.8px) 9px, 18.3px 4.2px, 38px calc(100% - 6.2px), calc(100% - 20.7px) calc(100% - 14.8px), calc(100% - 27px) calc(50% + 5.4px), calc(100% - 17.3px) calc(50% + 8.8px), calc(100% - 15.3px) 50%)';

/**
 * BubbleIn —— 气泡首次出现的入场（三频道共用）：
 * 从下方 60° 逆时针转回正位，同时透明度 0→1；旋转轴取气泡尾巴那侧的底角，
 * 所以看上去是“从头像那头甩上来”。缓动非线性（过冲一点再回收）。D0 直接终态。
 */
/** 角标落位（气泡右上角）：逐频道微调以贴合各自的轮廓 */
const MARK_POS: Record<MarkChannel, React.CSSProperties> = {
  p5: { right: 6, top: -10, zIndex: 3 },
  p4: { right: 2, top: -7, zIndex: 3 },
  p3: { right: 4, top: -9, zIndex: 3 },
};

const BubbleIn = ({ side, mark, markCh, children }: {
  side: 'cat' | 'user';
  mark?: '!' | '?' | null;
  markCh?: MarkChannel;
  children: React.ReactNode;
}) => {
  const anim = useBoldness();
  return (
    <motion.div
      // max-w 必须挂在这层：挂在内层时百分比参照的是“内容宽”，会把短气泡挤成一列字。
      // AI 泡外面还有一层（挂「想起了…」小注），86% 挂在那层、这里只占满它——
      // 86% 写在这层时参照的是外层按内容收缩出来的宽度，每泡只剩自己宽度的 86%，「10:00」被折成两行（第 33 批）
      className={`relative min-w-0 ${side === 'cat' ? 'max-w-full' : 'max-w-[86%]'}`}
      style={{ transformOrigin: side === 'cat' ? '0% 100%' : '100% 100%' }}
      initial={anim ? { rotate: 60, opacity: 0 } : false}
      animate={{ rotate: 0, opacity: 1 }}
      transition={{ duration: 0.52, ease: [0.18, 1.3, 0.32, 1] }}
    >
      {/* 角标画在这层：气泡本体带 clip-path，放在内部会被裁成半截 */}
      {mark && (
        <BubbleMark
          mark={mark}
          channel={markCh ?? 'p5'}
          size={23}
          // 逐频道微调：气泡轮廓不同（p5 右缘内斜 / p4 大圆角 / p3 平行四边形），
          // 统一偏移会有的贴着、有的悬空
          style={MARK_POS[markCh ?? 'p5']}
        />
      )}
      {children}
    </motion.div>
  );
};

/** P5 气泡：描边层 + 面层两张多边形叠放，文字避开尾巴与斜刀口 */
const P5Bubble = ({ side, children }: { side: 'cat' | 'user'; children: React.ReactNode }) => {
  const left = side === 'cat';
  return (
    <div className="relative" style={{ minHeight: 62 }}>
      <span aria-hidden className="absolute inset-0" style={{ background: left ? 'var(--p5-paper, #f0e9df)' : '#050505', clipPath: left ? BUB_EDGE_L : BUB_EDGE_R }} />
      <span aria-hidden className="absolute inset-0" style={{ background: left ? '#050505' : 'var(--p5-paper, #f0e9df)', clipPath: left ? BUB_FACE_L : BUB_FACE_R }} />
      <div
        className={`relative flex min-h-[62px] items-center whitespace-pre-wrap text-[15.4px] font-bold leading-relaxed ${
          left ? 'pl-[51px] pr-[35px] text-[color:var(--p5-paper,#f0e9df)]' : 'pl-[35px] pr-[51px] text-[#050505]'
        }`}
        // overflowWrap:anywhere：用户粘一千字无空格长串时不会把气泡撞爆
        style={{ paddingTop: 13, paddingBottom: 15, overflowWrap: 'anywhere', wordBreak: 'break-word' }}
      >
        {children}
      </div>
    </div>
  );
};

/**
 * P5Spine —— p5-navigator 稿的黑色生长折线脊。
 *
 * 沿消息流从上往下走一条粗黑折线，每条消息在它自己那侧（猫左 / 用户右）
 * 提供一个拐点，于是整条线在左右之间 zigzag。线画在消息列内部的绝对层，
 * 所以会随列表一起滚动；新消息到达时用非线性缓动把 pathLength 从旧值
 * 长到新值（“延伸到对话框处”）。装饰件：aria-hidden + 不吃指针。
 */
const P5Spine = ({ containerRef, count, phase }: {
  containerRef: React.RefObject<HTMLDivElement | null>;
  count: number;
  phase: string;
}) => {
  const anim = useBoldness();
  const [geo, setGeo] = useState<{ w: number; h: number; d: string }>({ w: 0, h: 0, d: '' });

  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;
    const measure = () => {
      const rows = Array.from(host.querySelectorAll<HTMLElement>('[data-spine-side]'));
      const hostBox = host.getBoundingClientRect();
      const w = host.clientWidth;
      // 画布高度必须量「内容」而不是 scrollHeight：本 svg 是 absolute 子元素，
      // 它自己就参与 scrollHeight，一旦拿 scrollHeight 反过来设自己的高度就形成棘轮
      // ——只增不减，滚到底会多出越来越大的一块空白（用户上报"自动留空半个屏幕"）。
      const kids = Array.from(host.children).filter((c) => c.tagName.toLowerCase() !== 'svg');
      const lastKid = kids[kids.length - 1] as HTMLElement | undefined;
      const contentH = lastKid
        ? lastKid.getBoundingClientRect().bottom - hostBox.top + host.scrollTop
        : host.clientHeight;
      const h = Math.max(Math.ceil(contentH), host.clientHeight);
      if (rows.length === 0 || w === 0) {
        setGeo((g) => (g.w === w && g.h === h && g.d === '' ? g : { w, h, d: '' }));
        return;
      }
      const pts: Array<[number, number]> = [];
      rows.forEach((row) => {
        const side = row.dataset.spineSide;
        const b = row.getBoundingClientRect();
        const y = b.top - hostBox.top + host.scrollTop + b.height / 2;
        // 拐点靠到气泡那侧的内侧（留出头像宽度）
        const x = side === 'user' ? w - 26 : 26;
        pts.push([x, y]);
      });
      // 只从顶部接一段进来；末端**不**再往下拖垂直段（用户：停下来那根竖线不要）。
      // 同侧连着多条时，相邻拐点 x 相同，自然就是一段竖向延伸——这是要的。
      const first = pts[0];
      const all: Array<[number, number]> = [[first[0], Math.max(0, first[1] - 44)], ...pts];
      const d = all.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
      // 几何没变就不 setState：measure 由 ResizeObserver 驱动，无脑 setState 会
      // 触发「重渲染 → svg 尺寸变 → RO 再触发」的抖动（用户上报的卡顿来源之一）
      setGeo((g) => (g.w === w && g.h === h && g.d === d ? g : { w, h, d }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(host);
    const t = window.setTimeout(measure, 260); // 等气泡入场动画落定再量一次
    return () => { ro.disconnect(); window.clearTimeout(t); };
  }, [containerRef, count, phase]);

  if (!geo.d) return null;
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute left-0 top-0"
      width={geo.w}
      height={geo.h}
      viewBox={`0 0 ${geo.w} ${geo.h}`}
      style={{ zIndex: 0 }}
    >
      {/* 暗红错位影（与气泡硬影同语言） */}
      <path d={geo.d} fill="none" stroke="#6d0000" strokeWidth={19} strokeLinejoin="miter" strokeLinecap="butt" strokeMiterlimit={12} transform="translate(5 6)" />
      <motion.path
        key={count}
        d={geo.d}
        fill="none"
        stroke="#050505"
        strokeWidth={19}
        strokeLinejoin="miter"
        strokeMiterlimit={12}
        strokeLinecap="butt"
        initial={anim ? { pathLength: 0.82 } : false}
        animate={{ pathLength: 1 }}
        // 非线性：先猛窜再收尾（稿上折线“甩”到位的手感）
        transition={{ duration: 0.92, ease: [0.16, 1.06, 0.3, 1] }}
      />
    </svg>
  );
};

export const NavigatorWindow = () => {
  // 逐字段订阅（A2）：本组件在 App 顶层常驻（多数时间不显形），
  // 无选择器订阅会让它跟着每一次 store 写入白重渲染一遍，连带整棵子树
  const user = useAppStore(s => s.user);
  const setCurrentPage = useAppStore(s => s.setCurrentPage);
  const setActionsSubTab = useAppStore(s => s.setActionsSubTab);
  // 新写好的成长总结（7 天内、未读）：底部快捷条多一个「看总结」，点了直接打开那一份
  const freshReport = freshUnreadSummary(useAppStore(s => s.summaries));
  const getDueTodosToday = useAppStore(s => s.getDueTodosToday);
  const getTodayTodoProgress = useAppStore(s => s.getTodayTodoProgress);
  const nav = useNavigatorStore();
  const bold = useBoldness();
  // 皮肤按**频道**分（FS2）：p3=白日水面亮皮（蓝/粉）· p4=节目单 · p5=剪报 ·
  // neutral（自定义）落第四支 —— 原始未风格化的暗底聊天窗（用户口径：自定义要干净）。
  const channel = themeToChannel(user?.theme);
  const bright = channel === 'p3';
  const isP4 = channel === 'p4';
  const isP5 = channel === 'p5';
  const sk = skinOf(bright, isP4, isP5);
  const preset = nav.activePreset();

  const a11yRef = useModalA11y(nav.isOpen, nav.close, { closeOnEscape: true, trapFocus: true });
  useBackHandler(nav.isOpen, nav.close);
  // 全屏聊天窗开着 → 背景动画暂停（见 ui/overlayPause）
  useOverlayPresence(nav.isOpen);

  const [formDraft, setFormDraft] = useState<FormDraft | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [editingCardId, setEditingCardId] = useState<string | null>(null);
  // 记账那几样用记账页自己的表（第 38 批 t）；挂上以后就留着，关表的退场动画才放得完
  const [sheetJob, setSheetJob] = useState<LedgerSheetJob | null>(null);
  const [sheetsOn, setSheetsOn] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busyCardId, setBusyCardId] = useState<string | null>(null);
  const [personaMenuOpen, setPersonaMenuOpen] = useState(false);
  const [notebookOpen, setNotebookOpen] = useState(false);
  // 第二批「自己的一天」：名字下面那行写它今天的小状态（没有就还是原来那句）；点一下展开整句
  const ownDay = useSyncExternalStore(subscribeOwnDay, () => peekOwnDay(preset.id)?.text ?? '');
  // 这一天是「今天做了什么」还是「签名」（第 35 批 h）：只影响无障碍标签
  const ownDayIsSignature = useSyncExternalStore(subscribeOwnDay, () => peekOwnDay(preset.id)?.kind === 'signature');
  const [ownDayOpen, setOwnDayOpen] = useState(false);
  const [avatarCropFile, setAvatarCropFile] = useState<File | null>(null);
  const avatarFileRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  // ── 🎤 语音输入（FS3.3）───────────────────────────────────────────────────
  // 只在「配了听觉档 + 这个环境能录音」时出现；转写结果**回填输入框**不自动发送。
  const settings = useAppStore((s) => s.settings);
  const micVisible = speechAvailable(settings) && recorderSupported();

  // ── 📷 聊天发图（FS3.4）：配了视觉档才出现；选图 → 降采样 → 预览片 → 随消息发送。
  // 图在收口时经视觉档转述成文字并入 batch（store 侧），分诊/表演两相都吃转述文本。
  // 第 38 批 d：一次可以带多张（最多 MAX_CHAT_IMAGES）——相册多选、连着加、往输入框里粘贴都行。
  const camVisible = !!getVisionAIConfig(settings);
  const [shots, setShots] = useState<string[]>([]);
  /** 还在读 / 压缩的张数：这时候先不让发，免得把没处理完的落下 */
  const [shotBusy, setShotBusy] = useState(0);
  const [shotHint, setShotHint] = useState<string | null>(null);
  const shotFileRef = useRef<HTMLInputElement | null>(null);
  const shotRoom = MAX_CHAT_IMAGES - shots.length - shotBusy;
  const addShots = async (files: File[]) => {
    const imgs = files.filter((f) => !f.type || f.type.startsWith('image/'));
    if (!imgs.length) return;
    const take = imgs.slice(0, Math.max(0, shotRoom));
    const over = imgs.length - take.length;
    setShotHint(over > 0 ? `一次最多带 ${MAX_CHAT_IMAGES} 张，多出来的 ${over} 张没加上` : null);
    if (!take.length) return;
    setShotBusy((n) => n + take.length);
    // 先把每个文件都读起来、再按顺序一张张压：安卓相册给网页的是 content:// 引用，晚一拍才读有的机型就读不出来了
    const reads = take.map((f) => readAsDataUrl(f).catch(() => null));
    let failed = 0;
    for (const r of reads) {
      try {
        const raw = await r;
        if (!raw) throw new Error('read');
        // 聊天场景比小票更宽容：1280 长边足够视觉模型读清截图/照片，体积也稳
        const small = await downscaleDataUrl(raw, 1280, 0.8);
        setShots((prev) => (prev.length < MAX_CHAT_IMAGES ? [...prev, small] : prev));
      } catch {
        failed += 1;
      } finally {
        setShotBusy((n) => Math.max(0, n - 1));
      }
    }
    if (failed) setShotHint(`有 ${failed} 张没读出来：换一张，或从「文件」里选`);
  };
  /** 点开看大图（聊天里发出的图） */
  const [viewer, setViewer] = useState<{ images: string[]; index: number } | null>(null);
  /** 一次发出的多张图并成一组显示（库里仍是一条消息一张图） */
  const albums = useMemo(() => buildAlbums(nav.messages), [nav.messages]);
  const [micState, setMicState] = useState<'idle' | 'recording' | 'transcribing'>('idle');
  const [micHint, setMicHint] = useState<string | null>(null);
  const recRef = useRef<Recording | null>(null);
  /** 手指此刻还按在话筒上吗；拿麦克风是异步的（第一次还会弹系统授权框），拿到时得看一眼 */
  const micPressedRef = useRef(false);
  /** 正在拿麦克风（getUserMedia 还没返回）：挡住重复进入，不然前一条录音流没人释放 */
  const micStartingRef = useRef(false);

  const startMic = async () => {
    micPressedRef.current = true;
    if (micState !== 'idle' || micStartingRef.current) return;
    micStartingRef.current = true;
    setMicHint(null);
    try {
      const rec = await startRecording();
      // 拿到麦克风时手已经松开了（第 38 批 f）：第一次的系统授权框会打断按压，快速点一下也会——
      // 以前这里照样进入录音态，变成没人按着却一直在录（关窗后才会停）
      if (!micPressedRef.current) {
        rec.cancel();
        setMicHint('按住说话，松手结束');
        return;
      }
      recRef.current = rec;
      setMicState('recording');
    } catch (e) {
      const name = e instanceof Error ? e.name : '';
      setMicHint(
        name === 'NotFoundError' || name === 'OverconstrainedError' ? '没找到能用的麦克风'
          : name === 'NotAllowedError' || name === 'SecurityError' ? '没有麦克风权限——到系统设置里给这个 App 打开麦克风'
            : '没能开始录音——检查一下麦克风权限',
      );
    } finally {
      micStartingRef.current = false;
    }
  };
  const cancelMic = () => {
    recRef.current?.cancel();
    recRef.current = null;
    setMicState('idle');
    setMicHint('已取消');
  };
  const stopMic = async () => {
    const rec = recRef.current;
    if (!rec || micState !== 'recording') return;
    recRef.current = null;
    setMicState('transcribing');
    try {
      const blob = await rec.stop();
      const text = await transcribe(blob, settings);
      // 追加而不是覆盖：允许"打一半字再补一句语音"
      setInput((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
      nav.setInputActive(true);
      setMicHint(null);
    } catch (e) {
      setMicHint(e instanceof Error ? e.message : '转写失败');
    } finally {
      setMicState('idle');
    }
  };
  // 卸载时别把麦克风留着（正在拿麦克风的那一次：拿到后看见「手已松开」自己会放掉）
  useEffect(() => () => { micPressedRef.current = false; recRef.current?.cancel(); recRef.current = null; }, []);
  // 关窗同理（第 38 批 f）：窗口关了这个组件还挂着、只是不渲染内容，上面那个卸载清理轮不到——以前关窗不会停录音
  useEffect(() => {
    if (nav.isOpen) return;
    micPressedRef.current = false;
    if (recRef.current) { recRef.current.cancel(); recRef.current = null; }
    setMicState((s) => (s === 'recording' ? 'idle' : s));
  }, [nav.isOpen]);

  // 打开：挂载当日会话 + 问候（逻辑收在 store.greet：内部先把人格表读进来再 hydrate——
  // 以前这里 loadPresets 不等读完就 greet，自定义人格会在第一帧被解析成黑猫，第 12 轮修）
  useEffect(() => {
    if (!nav.isOpen) return;
    useNavigatorStore.getState().greet();
  }, [nav.isOpen]);

  // 批4 §6.6 黑猫败因信：有待投递的信 → 问候落定后作为站内信推送（一次性，投完即清）
  useEffect(() => {
    if (!nav.isOpen) return;
    const letter = useAppStore.getState().battleState?.pendingCatLetter;
    if (!letter) return;
    const t = setTimeout(() => {
      const app = useAppStore.getState();
      const cur = app.battleState;
      if (!cur?.pendingCatLetter) return; // 已被其他实例投递
      useNavigatorStore.getState().pushCat(`📮 逆影战场·败因复盘\n${cur.pendingCatLetter.text}`);
      void app.saveBattleState({ ...cur, pendingCatLetter: undefined });
    }, 2200);
    return () => clearTimeout(t);
  }, [nav.isOpen]);

  // 打开期间锁 body 滚动
  useEffect(() => {
    if (!nav.isOpen || typeof document === 'undefined') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [nav.isOpen]);

  // 新消息 / 打字指示出现时自动贴底（上拉加载历史时跳过，见 loadingOlderRef）
  const msgCount = nav.messages.length;
  const loadingOlderRef = useRef(false);
  // 首次打开瞬时贴底（否则会从顶部一路滑下来）；之后的新消息/打字指示走平滑滚动
  const firstStickRef = useRef(true);
  useEffect(() => {
    if (!nav.isOpen) { firstStickRef.current = true; return; }
    if (loadingOlderRef.current) return;
    const el = listRef.current;
    if (!el) return;
    const instant = firstStickRef.current || !bold;
    firstStickRef.current = false;
    // rAF：等这一帧的布局（新气泡/打字指示）落定再滚，避免滚到旧的 scrollHeight
    requestAnimationFrame(() => {
      const node = listRef.current;
      if (!node) return;
      if (instant) node.scrollTop = node.scrollHeight;
      else node.scrollTo({ top: node.scrollHeight, behavior: 'smooth' });
    });
  }, [msgCount, nav.phase, nav.isOpen, bold, nav.turnIssue?.kind]);

  // 上拉到顶：加载更早一天的对话（当前人格线；原文一直留在本机，拉到第一场为止），并保持滚动位置不跳
  const onListScroll = async () => {
    const el = listRef.current;
    if (!el || el.scrollTop > 30 || loadingOlderRef.current || !nav.hasOlder) return;
    loadingOlderRef.current = true;
    const prevHeight = el.scrollHeight;
    const loaded = await useNavigatorStore.getState().loadOlder();
    requestAnimationFrame(() => {
      if (loaded && listRef.current) {
        listRef.current.scrollTop = listRef.current.scrollHeight - prevHeight;
      }
      loadingOlderRef.current = false;
    });
  };

  const openSheet = (job: LedgerSheetJob) => { setSheetsOn(true); setSheetJob(job); };
  const openForm = (kind: 'activity' | 'todo' | 'ledger' | 'completeTodo') => {
    if (kind === 'completeTodo') { setPickerOpen(true); return; }
    if (kind === 'ledger') { openSheet({ kind }); return; }
    setEditingCardId(null);
    setFormDraft(emptyDraft(kind));
    setFormKey((k) => k + 1);
  };
  const editCard = (m: NavigatorMessage) => {
    const draft = draftOf(m);
    if (!draft) return;
    if (isLedgerCard(draft)) {
      if (draft.kind !== 'budgetAlert') openSheet({ kind: draft.kind, id: m.id, draft } as LedgerSheetJob);
      return;
    }
    setEditingCardId(m.id);
    setFormDraft(draft);
    setFormKey((k) => k + 1);
  };
  const onFormSubmit = (d: FormDraft, images: PreparedImage[]) => {
    // userEdited 一并落下：卡片实录里会标出「用户已手改」，模型才知道内容被动过
    // 图片（第 28 批）跟着卡走：确认时随记录存
    if (editingCardId) { nav.updateCard(editingCardId, { draft: d, userEdited: true }); setCardImages(editingCardId, images); }
    else { const id = nav.pushCard(d); setCardImages(id, images); }
    setFormDraft(null);
    setEditingCardId(null);
  };
  const confirmCard = async (m: NavigatorMessage) => {
    const draft = draftOf(m);
    if (!draft || busyCardId) return;
    setBusyCardId(m.id);
    try {
      // 第 28 批 · G2：走操作日志（同一张卡只执行一次；带撤销材料）
      const prevTodo = draft.kind === 'editTodo' ? useAppStore.getState().todos.find((t) => t.id === draft.todoId) : null;
      const { receipt } = await runCardAction({ id: m.id, draft }, { sessionId: nav.sessionId ?? undefined, presetId: preset.id });
      nav.updateCard(m.id, { draft, cardStatus: 'done', receipt, actionAt: Date.now() });
      // 第 29 批：设置开着就顺手拉起系统日历（带截止的新任务 / 改了截止的任务）
      const after = cardTodoLike(draft);
      if (after) void maybeAutoCalendar(after, prevTodo ? { title: prevTodo.title, deadline: prevTodo.deadline, deadlineTime: prevTodo.deadlineTime } : null);
    } catch (e) {
      nav.pushCat(e instanceof Error ? `没记上：${e.message}` : '没记上，稍后再试一次。');
    } finally {
      setBusyCardId(null);
    }
  };
  // 撤销（第 28 批 · G2）：10 分钟内把改前值写回去；卡片标「已撤销」，回一句中性的结果
  const undoCard = async (m: NavigatorMessage) => {
    if (busyCardId) return;
    setBusyCardId(m.id);
    try {
      const r = await undoCardAction(m.id);
      if (r.ok) nav.updateCard(m.id, { undone: true });
      nav.pushCat(r.message);
    } finally {
      setBusyCardId(null);
    }
  };
  // 输入框自增高（第 22 批）：内容变了就按 scrollHeight 重算，上限 COMPOSER_MAX_PX（约 5 行）
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = '0px';
    el.style.height = `${Math.min(el.scrollHeight, COMPOSER_MAX_PX)}px`;
  }, [input]);

  const send = () => {
    const text = input.trim();
    if (!text && !shots.length) return;
    if (shotBusy > 0) return; // 图还在处理（发送键这时也是灰的）：等它好了再发，免得落下
    nav.userSend(text, shots); // 进仲裁器：收口/打断由它裁决
    // 递刀检测（TASKS_MERGE_PRD §4.4）：纯客户端关键词，不给分诊/表演加任何职责。
    // 发送后命中的话，chip 留在场上等这轮倾诉说完；上一次按的「先不拆」到这里失效
    setStuckDismissed(false);
    setSentStuck(text && detectStagnation(text) ? text : null);
    setInput('');
    setShots([]);
    setShotHint(null);
    nav.setInputActive(false);
  };

  // ── 黑猫递刀：输入中实时命中 or 刚发送的消息命中 → 亮一枚本地 chip ──
  const [sentStuck, setSentStuck] = useState<string | null>(null);
  // 「先不拆」（第 35 批）：按下 ✕ 之后压到下一次发送为止。以前记的是关掉时那串文字，再打一个字文字就变了、chip 又回来
  const [stuckDismissed, setStuckDismissed] = useState(false);
  const [stuckBusy, setStuckBusy] = useState(false);
  const liveStuck = detectStagnation(input) ? input.trim() : null;
  const stuckText = liveStuck ?? sentStuck;
  const showStuck = !!stuckText && !stuckDismissed;

  const runStuckSplit = async () => {
    if (!stuckText || stuckBusy) return;
    setStuckBusy(true);
    try {
      const title = stagnationTitle(stuckText);
      // 确定性拆解管线：decomposeWishAI（伪 Wish）→ 失败/无 Key 落 minimalStep 一条
      let steps: string[] = [];
      try {
        const pseudo: Wish = {
          id: 'draft',
          title,
          kind: 'pressure',
          currentState: stuckText.slice(0, 90),
          status: 'active',
          source: 'manual',
          createdAt: new Date(),
        };
        steps = await useAppStore.getState().decomposeWishAI(pseudo, []);
      } catch { /* 离线兜底 */ }
      if (steps.length === 0) steps = [minimalStep(user?.theme, title)];
      // 产出 BIG DEAL 确认卡（复用既有卡片确认流：预览/编辑/确认/取消）
      nav.pushCard({
        kind: 'bigdeal',
        title,
        attribute: 'guts',
        points: 2,
        currentState: stuckText.slice(0, 60),
        deadline: '',
        steps,
      });
      setSentStuck(null);
      setStuckDismissed(true);
    } finally {
      setStuckBusy(false);
    }
  };
  const jump = (page: string) => { nav.close(); setCurrentPage(page); };
  // 预算提醒的「看看花在哪」（第 38 批 t）：接了 AI、也让它看记录，就让它查了说给你听；不然直接去统计页看图
  const askSpend = (m: NavigatorMessage, from: string | null) => {
    nav.updateCard(m.id, { cardStatus: 'done' });
    const { settings, setLedgerJump } = useAppStore.getState();
    if (getAssistantAIConfig(settings) && recordsLevelOf(settings) !== 'off') {
      nav.userSend(from ? `从 ${Number(from.slice(5, 7))} 月 ${Number(from.slice(8))} 号到现在，钱都花在哪了？` : '这个月的钱都花在哪了？');
      return;
    }
    setLedgerJump('stats');
    jump('ledger');
  };
  const ledgerActs = (m: NavigatorMessage): LedgerCardActs => ({
    confirm: () => void confirmCard(m),
    form: () => editCard(m),
    cancel: () => nav.updateCard(m.id, { cardStatus: 'cancelled' }),
    undo: () => void undoCard(m),
    patch: (draft) => nav.updateCard(m.id, { draft }),
    askSpend: (d) => askSpend(m, d.monthly ? null : d.start),
    budget: () => { nav.updateCard(m.id, { cardStatus: 'done' }); useAppStore.getState().setLedgerJump('budget'); jump('ledger'); },
    seen: () => nav.updateCard(m.id, { cardStatus: 'done' }),
  });

  const dueTodos = nav.isOpen
    ? getDueTodosToday().filter((t) => !getTodayTodoProgress(t.id).isComplete)
    : [];

  if (typeof document === 'undefined') return null;

  return createPortal(
    <>
      <AnimatePresence>
        {nav.isOpen && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={preset.name}
            initial={bold ? { opacity: 0, y: 24 } : { opacity: 0 }}
            animate={{ opacity: 1, y: 0 }}
            exit={bold ? { opacity: 0, y: 18 } : { opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className={`fixed inset-0 ${zClass.modal} flex flex-col overflow-hidden ${sk.root ?? ''}`}
            // 第 17 批（用户反馈「字把整个界面顶到左边」）：overflow-hidden 的盒子仍能被光标 / 焦点横向滚动、用户却滚不回来。
            // clip 不能被滚（老 iOS 不认 clip 会退回 class 里的 hidden）；万一还是被滚了，横向拨回 0（纵向不动，留给键盘顶起）
            style={{ ...sk.rootStyle, overflow: 'clip' }}
            onScroll={(e) => { if (e.currentTarget.scrollLeft) e.currentTarget.scrollLeft = 0; }}
          >
            {/* P5 舞台装饰：半调网点 + 四缘暗红巨星粗描边（只在边缘露一截） */}
            {isP5 && (
              <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden" style={{ zIndex: 0 }}>
                <svg className="absolute" style={{ left: -135, top: 40, width: 297, height: 297 }} viewBox="0 0 100 100">
                  <polygon points={P5_BIG_STAR} fill="none" stroke={P5_STAR_TINT} strokeWidth={7} strokeLinejoin="miter" />
                </svg>
                <svg className="absolute" style={{ right: -153, top: '38%', width: 342, height: 342 }} viewBox="0 0 100 100">
                  <polygon points={P5_BIG_STAR} fill="none" stroke={P5_STAR_TINT} strokeWidth={6} strokeLinejoin="miter" transform="rotate(18 50 50)" />
                </svg>
                <svg className="absolute" style={{ left: -108, bottom: -54, width: 270, height: 270 }} viewBox="0 0 100 100">
                  <polygon points={P5_BIG_STAR} fill="none" stroke={P5_STAR_TINT} strokeWidth={7} strokeLinejoin="miter" transform="rotate(-12 50 50)" />
                </svg>
                {/* 半调：两块暗红网点贴在上下边缘 */}
                <div
                  className="absolute"
                  style={{
                    right: 0, top: 0, width: 150, height: 190,
                    backgroundImage: 'radial-gradient(circle, var(--p5-red-deep, #8e0000) 2px, transparent 2.4px)',
                    backgroundSize: '11px 11px',
                  }}
                />
                <div
                  className="absolute"
                  style={{
                    left: 0, bottom: 90, width: 120, height: 170,
                    backgroundImage: 'radial-gradient(circle, var(--p5-red-deep, #8e0000) 1.7px, transparent 2.1px)',
                    backgroundSize: '10px 10px',
                  }}
                />
              </div>
            )}
            {/* P3R 房景装饰（p3-navigator 设计稿：整行 NAVIGATOR 横排词整体顺时针旋转 90°，
                字母躺倒、正常字距，沿左缘纵向纵贯全高（N 顶 R 底，自上而下读）——竖屏侧边字样。 */}
            {bright && (
              <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
                <div className="absolute inset-y-0 left-0 flex w-[96px] select-none items-center justify-center">
                  <span
                    className="whitespace-nowrap font-black italic leading-none"
                    style={{ fontFamily: 'Arial, sans-serif', fontSize: '6.6rem', color: 'var(--p3r-ghost, rgba(147,190,222,0.30))', transform: 'rotate(90deg)' }}
                  >
                    NAVIGATOR
                  </span>
                </div>
                <div className="absolute right-[-18%] top-[-10%] h-[150%] w-[42%]" style={{ background: 'var(--p3nav-slab, linear-gradient(180deg, rgba(var(--p3r-cyan-rgb,53,209,232),0.28) 0%, rgba(127,216,238,0.5) 100%))', transform: 'skewX(-14deg)' }} />
                <div className="absolute inset-x-0 bottom-0 h-[24%] opacity-60">
                  {/* 水面照片是亮青素材：夜间靠 filter 变量压暗成深夜海面（像素改不了色相只能滤） */}
                  <img
                    src={P3_WATER_WIDE}
                    alt=""
                    className="h-full w-full object-cover"
                    style={{ maskImage: 'linear-gradient(180deg, transparent 0%, #000 62%)', WebkitMaskImage: 'linear-gradient(180deg, transparent 0%, #000 62%)', filter: 'var(--p3nav-water-filter, none)' }}
                  />
                </div>
              </div>
            )}

            {/* P4 舞台装饰：聊天页原本是一整片纯黄（用户上报不好看），补上与全站同源的
                巨型橙弧环 + 大花剪影 + 星闪。静态一层、pointer-events-none；
                正文容器自带 relative，天然压在其上。 */}
            {isP4 && (
              <div aria-hidden className="pointer-events-none absolute inset-0 select-none overflow-hidden">
                {/* 色值走 --p4dec 三元组（R16 口径）：夜间紫舞台上整套装饰随全站翻紫罗兰系，
                    不然橙环压深紫格外突兀；浅色 fallback 即原字面量，日间零变化。
                    第 19 批：用户觉得弧环和大花太抢，两样的不透明度整体降约三分之一（星闪不动） */}
                <P4ArcRings
                  size={620}
                  className="absolute"
                  style={{ right: '-34vw', top: '-26vh' }}
                  rings={[
                    [0.34, 40, 'rgba(var(--p4dec-orange, 249,161,27), 0.15)'],
                    [0.58, 30, 'rgba(var(--p4dec-yellow, 255,200,60), 0.15)'],
                    [0.80, 22, 'rgba(var(--p4dec-orange, 249,161,27), 0.09)'],
                  ]}
                />
                <P4ArcRings
                  size={480}
                  className="absolute"
                  style={{ left: '-30vw', bottom: '-20vh' }}
                  rings={[
                    [0.44, 30, 'rgba(var(--p4dec-orange, 249,161,27), 0.10)'],
                    [0.72, 20, 'rgba(var(--p4dec-gold, 255,214,90), 0.12)'],
                  ]}
                />
                <P4Flower size={240} color="rgba(var(--p4dec-cream, 255,248,214), 0.24)" className="absolute" style={{ left: '-70px', top: '26%' }} />
                <P4Flower size={150} color="rgba(var(--p4dec-cream, 255,248,214), 0.18)" className="absolute" style={{ right: '-28px', bottom: '22%' }} />
                <P4Sparkle size={26} color="rgba(255,255,255,0.5)" className="absolute" style={{ left: '14%', top: '13%' }} />
                <P4Sparkle size={18} color="rgba(46,107,224,0.3)" className="absolute" style={{ right: '16%', top: '34%' }} />
                <P4Sparkle size={22} color="rgba(var(--p4dec-orange, 249,161,27), 0.4)" className="absolute" style={{ left: '10%', bottom: '18%' }} />
              </div>
            )}

            {/* a11y 焦点陷阱挂内层容器（挂 AnimatePresence 直接子元素会触发 framer PopChild 的 ref 警告） */}
            <div ref={a11yRef} className="relative mx-auto flex h-full w-full max-w-2xl flex-col">
              {/* 页头：站内信信头（头像可点开人格菜单） */}
              <div className="relative px-4 pt-[calc(0.75rem+var(--app-safe-top))]">
                <div className={`flex items-center gap-3 px-4 py-3 ${sk.headerSlab}`} style={sk.headerStyle}>
                  <button
                    type="button"
                    aria-label="人格菜单"
                    aria-expanded={personaMenuOpen}
                    onClick={() => setPersonaMenuOpen((v) => !v)}
                    className={
                      isP5
                        ? 'relative flex h-[54px] w-[54px] shrink-0 items-center justify-center transition hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--p5-red,#c00008)]'
                        : `relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden transition hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-current ${sk.avatar}`
                    }
                    style={isP5 ? undefined : { ...sk.avatarStyle, clipPath: bright ? 'polygon(6px 0, 100% 0, calc(100% - 6px) 100%, 0 100%)' : undefined, borderRadius: bright ? undefined : isP4 ? 9999 : '0.75rem' }}
                  >
                    {/* 红频道页头也要那圈不规则黑白框，否则只是一张裸方图 */}
                    {isP5
                      ? <P5Avatar size={54}><CatFace className="h-[18px] w-[18px]" /></P5Avatar>
                      : <CatFace className="h-[26px] w-[26px]" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className={`truncate font-black ${isP4 ? 'text-[22px]' : 'text-base'}`} style={{ ...sk.headerText, ...(isP4 ? { fontFamily: 'var(--p4-display-font, serif)' } : {}) }}>{preset.name}</div>
                    <div className={`text-[11px] font-bold ${bright ? '' : 'opacity-60'}`} style={bright ? { color: 'var(--p3r-blue, #1b57ff)' } : sk.headerText}>
                      {ownDay ? (
                        <button
                          type="button"
                          onClick={() => setOwnDayOpen((v) => !v)}
                          aria-expanded={ownDayOpen}
                          aria-label={`${preset.name}${ownDayIsSignature ? '今天的签名' : '今天'}：${ownDay}`}
                          className={`block w-full text-left leading-snug ${ownDayOpen ? 'whitespace-normal [overflow-wrap:anywhere]' : 'truncate'}`}
                          data-own-day
                        >
                          {ownDay}
                        </button>
                      ) : '万能记录 · 有事直说'}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="关闭助手"
                    onClick={nav.close}
                    className="flex h-9 w-9 shrink-0 items-center justify-center text-xl font-black opacity-70 transition hover:opacity-100"
                    style={sk.headerText}
                  >
                    ✕
                  </button>
                </div>

                {/* 人格快捷菜单（头像下拉浮层） */}
                <AnimatePresence>
                  {personaMenuOpen && (
                    <>
                      <div className="fixed inset-0 z-10" onClick={() => setPersonaMenuOpen(false)} aria-hidden />
                      <motion.div
                        initial={bold ? { opacity: 0, y: -8 } : { opacity: 0 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.16 }}
                        role="menu"
                        aria-label="人格菜单"
                        className={`absolute left-4 top-full z-20 mt-1 w-64 ${bright ? '' : 'overflow-hidden rounded-2xl border border-white/10 bg-[#171c27] shadow-2xl'}`}
                        style={bright ? { color: P3.ink } : { color: '#e5e7eb' }}
                      >
                        {/* p3-modal-12 稿：层叠独立斜块菜单——标签白斜片，人格行逐级右移，当前=蓝块+当前+洋红角，
                            工具行三块白斜片再逐级右移；暗色频道保持整面板下拉不变 */}
                        {bright ? (
                          <div className="space-y-1.5">
                            <div className="inline-block bg-white px-4 py-1.5 text-[12px] font-black shadow-[0_8px_20px_rgba(7,40,120,.16)]" style={{ clipPath: 'polygon(8px 0, 100% 0, calc(100% - 8px) 100%, 0 100%)' }}>
                              切换人格
                            </div>
                            {mergedNavigatorPresets(nav.presets).map((p, i) => {
                              const active = p.id === preset.id;
                              return (
                                <button
                                  key={p.id}
                                  type="button"
                                  role="menuitem"
                                  onClick={() => { setPersonaMenuOpen(false); if (p.id !== preset.id) void nav.switchPreset(p.id); }}
                                  className={`relative flex items-center gap-2.5 px-4 py-2.5 text-left text-sm font-black transition ${active ? 'w-full text-white' : 'bg-white hover:bg-[#e3f0fd]'}`}
                                  style={{
                                    width: active ? undefined : `calc(100% - ${i * 10}px)`,
                                    marginLeft: active ? 0 : i * 10,
                                    background: active ? 'var(--p3r-blue, #1b57ff)' : undefined,
                                    clipPath: 'polygon(14px 0, 100% 0, calc(100% - 14px) 100%, 0 100%)',
                                    boxShadow: active ? '0 10px 26px rgba(var(--p3r-blue-rgb,27,87,255),.35)' : '0 8px 20px rgba(7,40,120,.14)',
                                  }}
                                >
                                  <span className="flex h-6 w-6 shrink-0 items-center justify-center" style={{ color: active ? '#ffffff' : 'var(--p3r-cyan, #35d1e8)' }}>
                                    <PresetAvatar avatar={p.avatar} className="h-5 w-5" />
                                  </span>
                                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                                  {active && <span className="shrink-0 text-[11px] font-black text-white/90">当前</span>}
                                  {active && <span aria-hidden className="absolute bottom-0 right-4 h-[9px] w-[16px]" style={{ background: 'var(--p3r-magenta, #f0417f)', clipPath: 'polygon(35% 0, 100% 0, 65% 100%, 0 100%)' }} />}
                                </button>
                              );
                            })}
                            <div className="mx-3 my-2 h-px bg-[#9fc4e4]/70" aria-hidden />
                            {([
                              { label: `上传头像（${preset.name}）`, onPick: () => avatarFileRef.current?.click() },
                              { label: '记事本', onPick: () => setNotebookOpen(true) },
                              { label: '更多设置…', onPick: () => { nav.close(); setCurrentPage('settings'); } },
                            ] as const).map((item, i) => (
                              <button
                                key={item.label}
                                type="button"
                                role="menuitem"
                                onClick={() => { setPersonaMenuOpen(false); item.onPick(); }}
                                className="block bg-white px-4 py-2.5 text-left text-sm font-black transition hover:bg-[#e3f0fd]"
                                style={{
                                  width: `calc(100% - ${i * 10}px)`,
                                  marginLeft: i * 10,
                                  clipPath: 'polygon(12px 0, 100% 0, calc(100% - 12px) 100%, 0 100%)',
                                  boxShadow: '0 8px 20px rgba(7,40,120,.14)',
                                }}
                              >
                                {item.label}
                              </button>
                            ))}
                          </div>
                        ) : (
                          <>
                            <div className="px-4 pb-1 pt-3 text-[10px] font-black uppercase tracking-[0.18em] opacity-55">切换人格</div>
                            {mergedNavigatorPresets(nav.presets).map((p) => (
                              <button
                                key={p.id}
                                type="button"
                                role="menuitem"
                                onClick={() => { setPersonaMenuOpen(false); if (p.id !== preset.id) void nav.switchPreset(p.id); }}
                                className="flex w-full items-center gap-2.5 px-4 py-2 text-left text-sm font-bold transition hover:bg-white/10"
                              >
                                <span className="flex h-7 w-7 shrink-0 items-center justify-center text-primary" style={{ background: 'rgba(255,255,255,.08)', borderRadius: '0.5rem' }}>
                                  <PresetAvatar avatar={p.avatar} className="h-4 w-4" />
                                </span>
                                <span className="min-w-0 flex-1 truncate">{p.name}</span>
                                {p.id === preset.id && <span className="text-[10px] font-black opacity-60">当前</span>}
                              </button>
                            ))}
                            <div className="mx-4 my-1 h-px bg-white/10" aria-hidden />
                            <button type="button" role="menuitem" onClick={() => { setPersonaMenuOpen(false); avatarFileRef.current?.click(); }}
                              className="block w-full px-4 py-2 text-left text-sm font-bold transition hover:bg-white/10">
                              上传头像（{preset.name}）
                            </button>
                            <button type="button" role="menuitem" onClick={() => { setPersonaMenuOpen(false); setNotebookOpen(true); }}
                              className="block w-full px-4 py-2 text-left text-sm font-bold transition hover:bg-white/10">
                              记事本
                            </button>
                            <button type="button" role="menuitem" onClick={() => { setPersonaMenuOpen(false); nav.close(); setCurrentPage('settings'); }}
                              className="block w-full px-4 pb-3 pt-2 text-left text-sm font-bold transition hover:bg-white/10">
                              更多设置…
                            </button>
                          </>
                        )}
                      </motion.div>
                    </>
                  )}
                </AnimatePresence>
                <input ref={avatarFileRef} type="file" accept="image/*" className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void snapshotFile(f).then(setAvatarCropFile).catch(() => setAvatarCropFile(f)); }} />
              </div>

              {/* 消息流（顶部上拉加载更早；隔 >5 分钟插居中时间戳） */}
              <div ref={listRef} onScroll={() => void onListScroll()} className="relative flex-1 space-y-3 overflow-y-auto overflow-x-hidden px-4 pb-3 pt-4">
                {isP5 && <P5Spine containerRef={listRef} count={nav.messages.length} phase={nav.phase} />}
                {nav.hasOlder && (
                  <div className={`pb-1 text-center text-[11px] font-bold ${bright ? 'text-[color:var(--p3r-blue-deep,#3c69c9)]' : 'text-gray-500'}`}>
                    {bright && <span aria-hidden className="mb-0.5 block text-[13px] leading-none">⌃</span>}
                    上拉查看更早的对话
                  </div>
                )}
                {nav.messages.map((m, i) => {
                  // 一次发出的多张图（第 38 批 d）：前几张并到最后一张那条上一起画，自己不占行
                  if (albums.hidden.has(m.id)) return null;
                  const album = albums.byTail.get(m.id);
                  const head = album ? album[0] : m;
                  const prev = nav.messages[i - (album ? album.length : 1)];
                  const showStamp = !prev || head.createdAt - prev.createdAt > TIME_GAP_MS;
                  // 对话窗的水位（第 38 批）：这条线往上的原话已经不在带给模型的对话里了（折进了前情提要）；屏幕上和库里都还在
                  const foldLine = nav.contextFrom > 0 && !!prev && prev.createdAt < nav.contextFrom && head.createdAt >= nav.contextFrom;
                  return (
                    <div key={m.id} className="relative space-y-3" style={{ zIndex: 1 }}>
                      {foldLine && (
                        <div data-context-line className={`flex items-center gap-2 pt-1 text-[10px] font-bold ${bright ? 'text-[color:var(--p3r-blue-deep,#3c69c9)]' : isP5 ? 'text-[#f0e9df]/70' : 'text-gray-500'}`}>
                          <span aria-hidden className="h-px flex-1 bg-current opacity-30" />
                          <span>这条线往上的，助手只记得大意</span>
                          <span aria-hidden className="h-px flex-1 bg-current opacity-30" />
                        </div>
                      )}
                      {showStamp && (
                        <div className={`pt-1 text-center text-[10px] font-bold ${bright ? 'text-[color:var(--p3r-blue-deep,#3c69c9)]' : isP5 ? '' : 'text-gray-500'}`}>
                          {isP5 ? (
                            <span className="relative inline-flex items-center px-3 py-1 text-[11px] font-black" style={{ color: 'var(--p5-paper, #f0e9df)' }}>
                              <span aria-hidden className="absolute inset-0" style={{ background: 'var(--p5-paper, #f0e9df)', clipPath: 'polygon(4px 0, 100% 2px, calc(100% - 5px) 100%, 0 calc(100% - 3px))' }} />
                              <span aria-hidden className="absolute inset-[2.5px]" style={{ background: 'var(--p5-red, #c00008)', clipPath: 'polygon(3px 0, 100% 2px, calc(100% - 4px) 100%, 0 calc(100% - 2px))' }} />
                              <span className="relative">{formatBubbleTime(head.createdAt)}</span>
                            </span>
                          ) : formatBubbleTime(head.createdAt)}
                        </div>
                      )}
                      <MessageRow m={m} sk={sk} bright={bright} p5={isP5} p4={isP4} busy={busyCardId === m.id}
                        album={album?.map((x) => x.imageDataUrl!)} onViewImages={(images, index) => setViewer({ images, index })}
                        onConfirm={() => void confirmCard(m)} onEdit={() => editCard(m)} onUndo={() => void undoCard(m)}
                        onOpenTrial={() => jump('trial')} ledgerActs={ledgerActs}
                        onCancel={() => { takeCardImages(m.id); nav.updateCard(m.id, { cardStatus: 'cancelled' }); }} />
                    </div>
                  );
                })}
                {(nav.phase === 'thinking' || nav.phase === 'replying') && (
                  <TypingRow sk={sk} bright={bright} bold={bold} p5={isP5} note={nav.phase === 'thinking' ? nav.turnNote : null} />
                )}
                {/* 这一轮出了岔子（第 38 批 b）：等太久只在还等着的时候出；没回上 / 说到一半断了只在停下来之后出 */}
                {nav.turnIssue && (nav.turnIssue.kind === 'stalled' ? (nav.phase === 'thinking' || nav.phase === 'replying') : nav.phase === 'idle') && (
                  <TurnIssueRow issue={nav.turnIssue} bright={bright} p4={isP4} p5={isP5} onRetry={nav.retryTurn} />
                )}
              </div>

              {/* 递刀 chip（§4.4）：倾诉里听出卡住 → 递一把确定性拆解的刀，聊天零打扰 */}
              {showStuck && (
                <div className="flex items-center gap-1.5 px-4 pb-1">
                  <button
                    type="button"
                    onClick={() => void runStuckSplit()}
                    disabled={stuckBusy}
                    className={`flex min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left text-xs font-bold transition disabled:opacity-60 ${
                      bright
                        ? 'bg-white text-[color:var(--p3r-ink,#0a1230)] shadow-[0_6px_16px_rgba(7,40,120,.14)] [clip-path:polygon(10px_0,100%_0,calc(100%_-_10px)_100%,0_100%)]'
                        : user?.theme === 'red'
                          ? 'border-2 border-[#050505] bg-[color:var(--p5-paper,#f0e9df)] text-[#131313] shadow-[3px_3px_0_rgba(0,0,0,0.45)]'
                          : user?.theme === 'yellow'
                            ? 'rounded-full border-2 border-[#ffe100]/70 bg-[#131313] text-[color:var(--p4-sun,#ffe100)]'
                            : 'rounded-full border border-white/20 bg-white/10 text-gray-100'
                    }`}
                  >
                    <span aria-hidden className={user?.theme === 'red' ? 'text-[color:var(--p5-red,#c00008)]' : user?.theme === 'yellow' ? 'text-[color:var(--p4-sun,#ffe100)]' : 'text-primary'}>◆</span>
                    <span className="min-w-0 flex-1 truncate">
                      {stuckBusy ? '正在拆成能下手的小步…' : `听起来卡住了——要${preset.id === 'builtin-cat' ? '吾辈' : '我'}把它拆成小步吗？`}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label="先不拆"
                    onClick={() => { setStuckDismissed(true); setSentStuck(null); }}
                    className={`shrink-0 p-1.5 text-sm font-black ${bright ? 'text-[color:var(--p3r-grey,#8a97ad)]' : 'text-white/40'}`}
                  >
                    ✕
                  </button>
                </div>
              )}
              {/* chips：快捷动作 + 跳转（bright：白斜块 + 左侧蓝/青竖斜片，p3-navigator 设计稿） */}
              <div className="flex gap-2 overflow-x-auto px-4 pb-2 pt-1">
                {(['activity', 'todo', 'ledger', 'completeTodo'] as const).map((kind, i) => (
                  <button key={kind} type="button" onClick={() => openForm(kind)}
                    className={`shrink-0 ${bright ? 'flex items-center gap-2 py-2 pl-2.5 pr-3.5' : 'px-3.5 py-2'} ${sk.chip}`} style={sk.chipStyle}>
                    {bright && <span aria-hidden className="h-[16px] w-[7px] shrink-0" style={{ background: i === 0 ? 'var(--p3r-blue, #1b57ff)' : i % 2 ? 'var(--p3r-cyan, #35d1e8)' : 'var(--p3r-cyan-mid, #7fd8ee)', clipPath: 'polygon(38% 0, 100% 0, 62% 100%, 0 100%)' }} />}
                    {bright ? ACTION_META[kind].label : <>{ACTION_META[kind].icon} {ACTION_META[kind].label}</>}
                  </button>
                ))}
                <button type="button" onClick={() => jump('astrology')} className={`shrink-0 ${bright ? 'flex items-center gap-2 py-2 pl-2.5 pr-3.5' : 'px-3.5 py-2'} ${sk.chip}`} style={sk.chipStyle}>
                  {bright && <span aria-hidden className="h-[16px] w-[7px] shrink-0" style={{ background: 'var(--p3r-cyan, #35d1e8)', clipPath: 'polygon(38% 0, 100% 0, 62% 100%, 0 100%)' }} />}
                  {bright ? '去抽塔罗' : '🔮 去抽塔罗'}
                </button>
                {freshReport && (
                  <button
                    type="button"
                    onClick={() => { nav.close(); requestOpenSummary(freshReport.id); setActionsSubTab('activities'); setCurrentPage('actions'); }}
                    className={`shrink-0 ${bright ? 'flex items-center gap-2 py-2 pl-2.5 pr-3.5' : 'px-3.5 py-2'} ${sk.chip}`}
                    style={sk.chipStyle}
                  >
                    {bright && <span aria-hidden className="h-[16px] w-[7px] shrink-0" style={{ background: 'var(--p3r-magenta, #f0417f)', clipPath: 'polygon(38% 0, 100% 0, 62% 100%, 0 100%)' }} />}
                    {bright ? '看总结' : '📜 看总结'}
                  </button>
                )}
                {/* 终端跳转 chip 已退役（TASKS_MERGE_PRD）：批5 黑猫改为「拆小步」递刀 */}
              </div>

              {/* 输入栏 */}
              <div className={`px-4 pb-[calc(0.75rem+var(--app-safe-bottom))] pt-2 ${sk.inputBar ?? ''}`} style={sk.inputBarStyle}>
                {/* 待发送的图片预览条（点 ✕ 撤下；随下一次发送一并带走）。多了横着划；说明单独占一行，不跟着划走 */}
                {(shots.length > 0 || shotBusy > 0) && (
                  <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pr-1 pt-2" data-testid="shot-strip">
                    {shots.map((src, i) => (
                      <span key={`${i}-${src.length}`} className="relative inline-block shrink-0">
                        <img src={src} alt={`待发送的图片 ${i + 1}`} className={`h-14 w-14 object-cover ${bright ? SLANT_SM : 'rounded-lg'}`} />
                        <button
                          type="button"
                          onClick={() => { setShots((prev) => prev.filter((_, j) => j !== i)); setShotHint(null); }}
                          aria-label={shots.length > 1 ? `移除第 ${i + 1} 张图片` : '移除图片'}
                          className={`absolute -top-1.5 flex h-5 items-center justify-center text-[10px] font-black text-white ${bright ? 'right-[-5px] w-6 bg-[#0a1230]/80 [clip-path:polygon(4px_0,100%_0,calc(100%-4px)_100%,0_100%)]' : '-right-1.5 w-5 rounded-full bg-black/70'}`}
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                    {Array.from({ length: shotBusy }, (_, i) => (
                      <span key={`busy-${i}`} aria-hidden className={`h-14 w-14 shrink-0 animate-pulse ${bright ? `bg-white/60 ${SLANT_SM}` : 'rounded-lg bg-white/15'}`} />
                    ))}
                  </div>
                )}
                {(shots.length > 0 || shotBusy > 0 || shotHint) && (
                  <p className={`mb-2 mt-1 text-[11px] font-bold leading-snug [overflow-wrap:anywhere] ${bright ? 'text-[color:var(--p3r-blue-deep,#3c69c9)]' : 'text-gray-400'}`} data-testid="shot-caption">
                    {(shots.length > 0 || shotBusy > 0) && (
                      <span>{shotBusy > 0 ? '正在处理图片…' : shots.length > 1 ? `${shots.length} 张，随下一条消息发出` : '随下一条消息发出'}</span>
                    )}
                    {shotHint && <span data-testid="shot-hint">{shots.length > 0 || shotBusy > 0 ? ' · ' : ''}{shotHint}</span>}
                  </p>
                )}
                <div className="flex items-end gap-2">
                  {camVisible && (
                    <>
                      <input
                        ref={shotFileRef}
                        type="file"
                        accept="image/*"
                        multiple
                        className="hidden"
                        data-testid="shot-input"
                        onChange={(e) => {
                          const fs = Array.from(e.target.files ?? []);
                          // 先让每个文件开始读，再清空文件框（同一张图下次还能再选）
                          if (fs.length) void addShots(fs);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (shotRoom <= 0) { setShotHint(`一次最多带 ${MAX_CHAT_IMAGES} 张`); return; }
                          shotFileRef.current?.click();
                        }}
                        aria-label="发送图片"
                        title={`发送图片（可以一次选多张，最多 ${MAX_CHAT_IMAGES} 张；票据 / 日程表 / 截图都行）`}
                        className={`flex h-11 shrink-0 items-center justify-center ${sk.key} ${sk.keyTone} ${shotRoom <= 0 ? 'opacity-50' : ''}`}
                      >
                        <CameraIcon className="h-5 w-5" />
                      </button>
                    </>
                  )}
                  {/* 第 22 批（用户反馈「聊天框不换行、难改」）：单行 input 换成自增高 textarea——1 行起、最多 5 行、
                      再多内部滚动；Enter 仍是发送（手机键盘显示「发送」），Shift+Enter 换行 */}
                  <textarea data-plain
                    ref={inputRef}
                    value={input}
                    rows={1}
                    onChange={(e) => {
                      setInput(e.target.value);
                      // 输入活动信号：仲裁器的收口窗口据此挂起，等用户把话说完
                      nav.setInputActive(e.target.value.trim().length > 0);
                    }}
                    onFocus={(e) => nav.setInputActive(e.target.value.trim().length > 0)}
                    onBlur={() => nav.setInputActive(false)}
                    onCompositionStart={() => nav.setInputActive(true)}
                    onCompositionEnd={(e) => nav.setInputActive((e.target as HTMLTextAreaElement).value.trim().length > 0)}
                    onKeyDown={(e) => {
                      if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.shiftKey) return;
                      e.preventDefault();
                      send();
                    }}
                    onPaste={(e) => {
                      // 往输入框里粘贴图片（截图 / 复制的图）：当成附图；粘的是文字照常
                      if (!camVisible) return;
                      const fs = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
                      if (!fs.length) return;
                      e.preventDefault();
                      void addShots(fs);
                    }}
                    enterKeyHint="send"
                    placeholder={`跟${preset.name}说点什么…`}
                    aria-label={`给${preset.name}的消息`}
                    className={`${sk.input} resize-none leading-snug`}
                    style={{ ...sk.inputStyle, maxHeight: COMPOSER_MAX_PX, overflowY: 'auto' }}
                  />
                  {/* 🎤 语音输入（FS3.3）：配了听觉档才出现。按住说话、松手转写回填输入框，
                      不自动发送——转写有误的时候用户还能改。 */}
                  {micVisible && (
                    <button
                      type="button"
                      onPointerDown={(e) => { e.preventDefault(); void startMic(); }}
                      onPointerUp={() => { micPressedRef.current = false; void stopMic(); }}
                      onPointerLeave={() => { micPressedRef.current = false; if (micState === 'recording') cancelMic(); }}
                      onPointerCancel={() => { micPressedRef.current = false; if (micState === 'recording') cancelMic(); }}
                      onContextMenu={(e) => e.preventDefault()}
                      disabled={micState === 'transcribing'}
                      aria-label={micState === 'recording' ? '松手结束录音' : '按住说话'}
                      title={micState === 'recording' ? '松手结束' : '按住说话'}
                      className={`flex h-11 shrink-0 items-center justify-center transition-transform disabled:opacity-50 ${sk.key} ${
                        micState === 'recording' ? 'scale-110 bg-red-500 text-white' : sk.keyTone
                      }`}
                      style={{ touchAction: 'none' }}
                    >
                      {micState === 'transcribing' ? <span className="text-lg">…</span> : <MicIcon className="h-5 w-5" />}
                    </button>
                  )}
                  <button type="button" onClick={send} disabled={(!input.trim() && !shots.length) || shotBusy > 0} aria-label="发送" className={sk.send} style={sk.sendStyle}>
                    ▶
                  </button>
                </div>
                {micHint && (
                  <p className={`mt-1 text-center text-[11px] [overflow-wrap:anywhere] ${bright ? 'text-[color:var(--p3r-blue-deep,#3c69c9)]' : 'text-gray-400'}`}>{micHint}</p>
                )}
              </div>
            </div>

            {/* 完成任务：候选拣选 */}
            <AnimatePresence>
              {pickerOpen && (
                <motion.div
                  initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                  className={`absolute inset-0 ${zClass.confirm} flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center`}
                  onMouseDown={() => setPickerOpen(false)}
                >
                  <motion.div
                    role="dialog" aria-modal="true" aria-label="选择要完成的任务"
                    initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 12, opacity: 0 }}
                    className={`w-full max-w-md overflow-hidden ${sk.card}`}
                    style={sk.cardStyle}
                    onMouseDown={(e) => e.stopPropagation()}
                  >
                    <div className="px-5 pb-2 pt-4 text-base font-black">今天做到了哪件？</div>
                    <div className="max-h-[50vh] overflow-y-auto px-5 pb-5">
                      {dueTodos.length === 0 ? (
                        <div className="py-6 text-center text-sm font-bold opacity-60">
                          今天没有待完成的任务——要么全清了，要么清单还空着。
                        </div>
                      ) : (
                        <div className="space-y-2">
                          {dueTodos.map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              onClick={() => {
                                nav.pushCard({ kind: 'completeTodo', todoId: t.id, todoTitle: t.title });
                                setPickerOpen(false);
                              }}
                              className={`block w-full px-4 py-3 text-left ${bright ? 'border-2 border-[#cfe4fb] bg-white' : 'rounded-xl border border-white/10 bg-white/5'}`}
                            >
                              <span className="block truncate text-sm font-black">{t.title}</span>
                              <span className="mt-0.5 block text-[11px] font-bold opacity-60">
                                {navAttrName(t.attribute)} +{t.points}{t.repeatDaily ? ' · 每日' : ''}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 迷你表单（新建 / 编辑确认卡共用）——频道皮：红=剪报 / 黄=综艺 / 蓝=P3R 亮皮 / 自定义=中性暗皮。
          以前自定义主题被映射成 p3：亮皮永远亮着，夜间模式下「添加待办」表单一片白（第 35 批） */}
      <NavigatorActionForm
        key={formKey}
        draft={formDraft}
        channel={channel}
        images={cardImagesOf(editingCardId)}
        onSubmit={onFormSubmit}
        onClose={() => { setFormDraft(null); setEditingCardId(null); }}
      />
      {/* 记账那几张表（第 38 批 t）：和记账页同一套 */}
      {sheetsOn && (
        <Suspense fallback={null}>
          <LedgerCardSheets job={nav.isOpen ? sheetJob : null} onClose={() => setSheetJob(null)} />
        </Suspense>
      )}
      {/* 记事本（头像菜单入口） */}
      <NavigatorNotebook isOpen={notebookOpen} onClose={() => setNotebookOpen(false)} />
      {/* 当前人格头像上传（内置人格 → 同 id 影子行覆盖，删除影子即恢复默认） */}
      <ImageCropDialog
        isOpen={!!avatarCropFile}
        file={avatarCropFile}
        title={`调整${preset.name}的头像`}
        onCancel={() => setAvatarCropFile(null)}
        onConfirm={(dataUrl) => {
          void nav.savePreset({ ...preset, avatar: dataUrl });
          setAvatarCropFile(null);
        }}
      />
      {/* 聊天里的图点开看大图（第 38 批 d）：窗口关着就不挂 */}
      {nav.isOpen && viewer && (
        <ChatImageViewer
          images={viewer.images}
          index={viewer.index}
          onIndexChange={(index) => setViewer((v) => (v ? { ...v, index } : v))}
          onClose={() => setViewer(null)}
        />
      )}
    </>,
    document.body,
  );
};

// ── 打字指示（thinking/replying 相位；等待本身就是拟人） ──
//    note（第 38 批 e）：这一轮正在联网查证时，点点后面跟一句「正在联网查…」——那几秒不是卡住了
const TypingRow = ({ sk, bright, bold, p5 = false, note = null }: { sk: Skin; bright: boolean; bold: boolean; p5?: boolean; note?: string | null }) => (
  <div className="flex items-start gap-2.5" role="status" aria-label={note ? `助手${note}` : '助手正在输入'}>
    {p5 ? (
      // 红频道：黑底黑框的通用头像压在纯黑舞台上等于消失，走消息行同一套不规则框
      <P5Avatar size={68}><CatFace className="h-[20px] w-[20px]" /></P5Avatar>
    ) : (
    <span
      className={`relative mt-0.5 flex h-[42px] w-[42px] shrink-0 items-center justify-center overflow-hidden ${sk.avatar}`}
      style={{ ...sk.avatarStyle, clipPath: bright ? 'polygon(0 8%, 100% 0, 96% 100%, 2% 96%)' : undefined, borderRadius: bright ? undefined : ((sk.avatarStyle as React.CSSProperties | undefined)?.borderRadius ?? '0.65rem') }}
      aria-hidden
    >
      <CatFace className="h-[24px] w-[24px]" />
    </span>
    )}
    <div className={`flex items-center gap-1.5 px-4 py-3.5 ${sk.catBubble}`} style={sk.catBubbleStyle} aria-hidden>
      {[0, 1, 2].map((i) =>
        bold ? (
          <motion.span
            key={i}
            className="h-1.5 w-1.5 rounded-full bg-current opacity-60"
            animate={{ y: [0, -3, 0] }}
            transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut', delay: i * 0.15 }}
          />
        ) : (
          <span key={i} className="h-1.5 w-1.5 rounded-full bg-current opacity-60" />
        ),
      )}
      {note && <span data-testid="typing-note" className="ml-1.5 whitespace-nowrap text-[12.5px] font-bold leading-none opacity-80">{note}</span>}
    </div>
  </div>
);

// ── 这一轮出了岔子（第 38 批 b）：没回上 / 说到一半断了 / 等了太久——一行说明 + 一个按钮（重试 / 重说一遍 / 重新连接）。
//    不进聊天记录：以前没回上是让助手说一句「刚才没接住」，那句话会留在记录里，用户还得把话重打一遍 ──
const issueCopy = (issue: NavigatorTurnIssue): { text: string; action: string } => {
  if (issue.kind === 'stalled') return { text: '等了有点久，可能断线了。', action: '重新连接' };
  if (issue.kind === 'cut') return { text: '说到一半断了，后面的没传完。', action: '重说一遍' };
  if (issue.why === 'timeout') return { text: '等了很久没等到回音。', action: '重试' };
  if (issue.why === 'network') return { text: '网络断了一下，这句还没回上。', action: '重试' };
  if (issue.why === 'lost') return { text: '上一句还没回上。', action: '重试' };
  return { text: '这句没回上。', action: '重试' };
};

const TurnIssueRow = ({ issue, bright, p4, p5, onRetry }: {
  issue: NavigatorTurnIssue; bright: boolean; p4: boolean; p5: boolean; onRetry: () => void;
}) => {
  const { text, action } = issueCopy(issue);
  const box = p5
    ? 'bg-[#050505] text-[color:var(--p5-paper,#f0e9df)] [clip-path:polygon(6px_2px,100%_0,calc(100%-5px)_calc(100%-2px),0_100%)]'
    : p4
      ? 'rounded-xl bg-[#131313] text-[color:var(--p4-cream,#fff6d0)]'
      : bright
        ? 'bg-white text-[color:var(--p3r-ink,#0a1230)] shadow-[0_6px_16px_rgba(38,96,140,.12)] [clip-path:polygon(10px_0,100%_0,calc(100%-10px)_100%,0_100%)]'
        : 'rounded-xl border border-white/15 bg-white/5 text-gray-200';
  const btn = p5
    ? 'bg-[color:var(--p5-paper,#f0e9df)] text-[#050505] [clip-path:polygon(4px_1px,calc(100%-1px)_3px,calc(100%-4px)_calc(100%-1px),1px_calc(100%-3px))]'
    : p4
      ? 'p4-onlight rounded-lg bg-[color:var(--p4-yellow,#ffd900)] text-[#131313]'
      : bright
        ? 'bg-[color:var(--p3r-solid,#1b57ff)] text-white [clip-path:polygon(6px_0,100%_0,calc(100%-6px)_100%,0_100%)]'
        : 'rounded-lg bg-primary text-white';
  return (
    <div data-testid="turn-issue" data-kind={issue.kind} role="status" className={`flex items-center gap-3 py-2 pl-4 pr-3 text-xs font-bold ${box}`}>
      <div className="min-w-0 flex-1">
        <p>{text}</p>
        {issue.detail && <p className="mt-0.5 break-words text-[10px] font-normal opacity-70">{issue.detail}</p>}
      </div>
      <button type="button" data-testid="turn-retry" onClick={onRetry} className={`min-h-9 shrink-0 px-3.5 text-xs font-black ${btn}`}>
        {action}
      </button>
    </div>
  );
};

// ── 「想起了两件事」小标（第 26 批 · B4）：这条回复用到的记忆，点开能看、改、删、别再提。
//    第 38 批：默认不显示（settings.navigatorShowRecall 打开才出），挂的也只剩真沾边 / 真用到的那几条 ──
const RecalledNote = ({ ids, bright }: { ids: string[]; bright: boolean }) => {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Array<{ id: string; text: string; gone?: boolean; muted?: boolean }>>([]);
  const [edit, setEdit] = useState<{ id: string; text: string } | null>(null);
  const load = async () => {
    const rows = await Promise.all(ids.map((id) => db.navigatorMemos.get(id)));
    setItems(rows.filter((r): r is NonNullable<typeof r> => !!r).map((r) => ({ id: r.id, text: r.text, gone: r.status !== 'active', muted: !!r.muted })));
  };
  const toggle = () => { if (!open) void load(); setOpen((v) => !v); };
  const mute = async (id: string) => { await db.navigatorMemos.update(id, { muted: true }); await load(); };
  const remove = async (id: string) => { await db.navigatorMemos.update(id, { status: 'archived', invalidAt: new Date(), muted: true, pinned: false }); await load(); };
  const save = async () => { if (!edit) return; const t = edit.text.trim(); if (t) await db.navigatorMemos.update(edit.id, { text: t.slice(0, 80) }); setEdit(null); await load(); };
  const n = ids.length;
  return (
    <div className="mt-1 pl-1" data-recalled-note>
      <button type="button" onClick={toggle} aria-expanded={open} aria-label={`想起了 ${n} 件事`}
        className={`text-[11px] font-bold ${bright ? 'text-[#4b8fd9]' : 'text-gray-400'}`}>
        想起了 {n} 件事 {open ? '▴' : '▾'}
      </button>
      {open && (
        <ul className={`mt-1 space-y-1 ${bright ? 'text-[color:var(--p3r-ink,#0a1230)]' : 'text-gray-300'}`}>
          {items.map((it) => (
            <li key={it.id} className="flex items-start gap-2 text-[12px] leading-relaxed">
              {edit?.id === it.id ? (
                <>
                  <input data-plain autoFocus value={edit.text} onChange={(e) => setEdit({ id: it.id, text: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') void save(); }}
                    className={`min-w-0 flex-1 rounded border px-1.5 py-0.5 text-[12px] outline-none ${bright ? 'border-[#9cc3e6] bg-white' : 'border-white/15 bg-black/30 text-gray-100'}`} aria-label="改这条记忆" />
                  <button type="button" onClick={() => void save()} className="shrink-0 font-bold text-primary">存</button>
                </>
              ) : (
                <>
                  <span className={`min-w-0 flex-1 ${it.gone ? 'line-through opacity-50' : it.muted ? 'opacity-60' : 'opacity-85'}`}>· {it.text}{it.muted && !it.gone ? '（不再提）' : ''}</span>
                  {!it.gone && (
                    <>
                      <button type="button" onClick={() => setEdit({ id: it.id, text: it.text })} aria-label="改这条记忆" className="shrink-0 opacity-60 hover:opacity-100">改</button>
                      {!it.muted && <button type="button" onClick={() => void mute(it.id)} aria-label="别再提这条" className="shrink-0 opacity-60 hover:opacity-100">别再提</button>}
                      <button type="button" onClick={() => void remove(it.id)} aria-label="删掉这条记忆" className="shrink-0 opacity-60 hover:opacity-100">删</button>
                    </>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

// ── 联网来源（第 38 批 e）：这条回复联网查过的话，下面收着一行「查了 n 个来源」，点开是能点的链接。
//    自带底色的小牌子（和「重试」那一行同一套配色）：四套皮肤、日间夜间都不用靠舞台底色撑对比度 ──
const SourcesNote = ({ sources: all, bright, p4, p5 }: { sources: WebSource[]; bright: boolean; p4: boolean; p5: boolean }) => {
  const [open, setOpen] = useState(false);
  // 库里读回来的也再验一遍：只有 http(s) 的地址才渲染成可点的链接
  const sources = all.filter((s) => !!s && typeof s.title === 'string' && !!safeHttpUrl(s.url));
  const n = sources.length;
  if (!n) return null;
  const box = p5
    ? 'bg-[#050505] text-[color:var(--p5-paper,#f0e9df)]'
    : p4
      ? 'rounded-xl bg-[#131313] text-[color:var(--p4-cream,#fff6d0)]'
      : bright
        ? 'bg-white text-[color:var(--p3r-ink,#0a1230)] shadow-[0_6px_16px_rgba(38,96,140,.12)]'
        : 'rounded-xl border border-white/15 bg-white/5 text-gray-200';
  return (
    <div data-testid="web-sources" className={`mt-1.5 max-w-full overflow-hidden text-[12px] font-bold ${box}`}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={`联网查了 ${n} 个来源，${open ? '收起' : '展开'}`}
        className="flex min-h-[32px] w-full items-center gap-1.5 px-3 py-1.5 text-left">
        <svg aria-hidden width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 opacity-80">
          <circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18" />
        </svg>
        <span className="min-w-0 flex-1 truncate">联网查了 {n} 个来源</span>
        <span aria-hidden className="shrink-0 opacity-70">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <ol className="space-y-0.5 px-1.5 pb-1.5">
          {sources.map((src, i) => {
            const site = src.site || hostOf(src.url);
            return (
              <li key={src.url}>
                <a href={src.url} target="_blank" rel="noopener noreferrer" data-testid="web-source-link"
                  className="flex min-h-[40px] items-start gap-2 rounded-lg px-1.5 py-1.5 transition hover:opacity-80 active:opacity-60">
                  <span aria-hidden className="mt-px w-4 shrink-0 text-right text-[11px] opacity-60">{i + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] leading-snug underline underline-offset-2">{src.title}</span>
                    <span className="mt-0.5 block truncate text-[10.5px] font-normal leading-snug opacity-70">{[site, src.date].filter(Boolean).join(' · ')}</span>
                  </span>
                </a>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
};

/** 蓝 / 粉：小图和图标键也是斜切的，不留圆角（第 38 批 t） */
const SLANT_SM = '[clip-path:polygon(7px_0,100%_0,calc(100%-7px)_100%,0_100%)]';
const SLANT_MD = '[clip-path:polygon(9px_0,100%_0,calc(100%-9px)_100%,0_100%)]';

// ── 单条消息 ──
/**
 * 这张卡现在的内容。还没点头的卡放过了夜（第 38 批 t）：没写日期的账算开卡那天的，不算点头这天的；
 * 点头时把补上的日期一起写回卡里，收成一行时就写得对
 */
const draftOf = (m: NavigatorMessage): NavigatorDraft | undefined =>
  m.draft && m.cardStatus === 'pending' ? pinDay(m.draft, toLocalDateKey(new Date(m.createdAt)), toLocalDateKey()) : m.draft;

/** 这张卡落下去之后的任务（标题 / 截止 / 时刻）：建任务卡从草稿取；改任务卡从清单里取改后的那条；其它卡没有 */
function cardTodoLike(d: NavigatorDraft): TodoLike | null {
  if (d.kind === 'todo') return d.deadline ? { title: d.title, deadline: d.deadline, deadlineTime: d.deadlineTime } : null;
  if (d.kind === 'editTodo') {
    const t = useAppStore.getState().todos.find((x) => x.id === d.todoId);
    return t?.deadline ? { title: t.title, deadline: t.deadline, deadlineTime: t.deadlineTime } : null;
  }
  return null;
}

const MessageRow = ({ m, sk, bright, p5 = false, p4 = false, busy, album, onViewImages, onConfirm, onEdit, onCancel, onUndo, onOpenTrial, ledgerActs }: {
  m: NavigatorMessage; sk: Skin; bright: boolean; p5?: boolean; p4?: boolean; busy: boolean;
  /** 一次发出的多张图（含这条自己的那张，按发出顺序）；单张 / 没图时不传 */
  album?: string[];
  onViewImages?: (images: string[], index: number) => void;
  onConfirm: () => void; onEdit: () => void; onCancel: () => void; onUndo?: () => void;
  /** 去试炼页看钟（助手替你开的那一场还在走的时候，回执旁给一个入口） */
  onOpenTrial?: () => void;
  /** 记账那几样卡上的按钮（第 38 批 t） */
  ledgerActs: (m: NavigatorMessage) => LedgerCardActs;
}) => {
  // 角标频道：红 / 黄 / 蓝（其余中性也借蓝套配色）
  const markCh: MarkChannel = p5 ? 'p5' : p4 ? 'p4' : 'p3';
  const mark = bubbleMarkOf(m.text);
  // 记录卡上挂着的图（第 28 批）：确认前显示缩略图，确认后随记录存走
  const cardImgs = useCardImageList(m.role === 'card' ? m.id : null);
  // 加到日历（第 29 批）：带截止的任务卡记录之后，回执旁给一个入口（只有原生、且设置没开自动时才需要手点）
  const calendarCaps = useCalendarCapabilities();
  const calendarTodo = m.role === 'card' && m.cardStatus === 'done' && !m.undone && m.draft && calendarCaps.calendar ? cardTodoLike(m.draft) : null;
  // 操作日志行（第 28 批 · G2）：已记录的卡从库里恢复出来时补读一次，好判断还能不能撤销
  const isDoneCard = m.role === 'card' && m.cardStatus === 'done' && !m.undone;
  const actionRow = useActionRow(isDoneCard ? m.id : null);
  useEffect(() => { if (isDoneCard && !actionRow) void hydrateAction(m.id); }, [isDoneCard, actionRow, m.id]);
  // 10 分钟窗口到了按钮自己消失：有按钮时每半分钟看一眼
  const [, tickUndo] = useReducer((x: number) => x + 1, 0);
  const undoable = isDoneCard && canUndo(actionRow);
  // 这张卡开的那一场试炼还在走（第 38 批 n）：回执旁留一个「看钟」——助手窗口盖着首页，左下角那枚小钟这时候看不见
  const runningTrialId = useTrialStore((st) => (st.run && st.run.phase === 'focus' ? st.run.id : null));
  const startedTrialId = useMemo(() => {
    if (!isDoneCard || m.draft?.kind !== 'trial' || !actionRow?.undoJson) return null;
    try {
      const u = JSON.parse(actionRow.undoJson) as { kind?: string; runId?: string };
      return u.kind === 'trial' && typeof u.runId === 'string' ? u.runId : null;
    } catch { return null; }
  }, [isDoneCard, m.draft?.kind, actionRow?.undoJson]);
  const trialStillRunning = !!startedTrialId && startedTrialId === runningTrialId;
  // 回执旁有几个按钮：一个跟在字后面，两个起另起一行（第 38 批 aa，不然字被压成一窄条）
  const receiptActs = [calendarTodo, trialStillRunning && onOpenTrial, undoable && onUndo].filter(Boolean).length;
  useEffect(() => {
    if (!undoable) return;
    const t = window.setInterval(tickUndo, 30_000);
    return () => window.clearInterval(t);
  }, [undoable]);
  // 「想起了 x 件事」默认不显示（第 38 批）：设置 → 助手 里打开才出
  const showRecall = useAppStore((st) => !!st.settings.navigatorShowRecall);
  if (m.role === 'summary') {
    // 老版本压缩留下的占位（第 38 批起不再压缩原文，新的不会再有）
    return (
      <div className={`mx-auto max-w-[90%] px-4 py-2 text-center text-[11px] font-bold leading-relaxed [overflow-wrap:anywhere] ${bright ? 'text-white/75' : 'text-gray-500'}`}>
        —— 早前的对话已收进记忆 ——
        <span className="mt-0.5 block opacity-80">{m.text}</span>
      </div>
    );
  }
  if (m.role === 'user') {
    // 聊天发图（FS3.4 v2）：图与文字**各开一只泡**、上下堆叠。此前同泡混排，
    // 气泡宽度被图片撑开后文字被挤到侧边拉成细长条（用户上报）；拆泡后图走图的框、
    // 字走字的排版，任何皮肤下都不再互相干扰。只有图或只有字则只出对应那只泡。
    // 多图（第 38 批 d）：一次发出的几张拼成宫格（2 / 4 张两列，其余三列），点一张整张看全
    const imgs = album && album.length > 1 ? album : m.imageDataUrl ? [m.imageDataUrl] : [];
    const cols = imgs.length === 2 || imgs.length === 4 ? 2 : 3;
    // 宽度跟着屏幕收：红频道的气泡两侧尖角占得多，窄屏上给它多让一点
    const gridWidth = `min(${cols === 2 ? 232 : 264}px, calc(100vw - ${p5 ? 150 : 84}px))`;
    const openAt = (i: number) => onViewImages?.(imgs, i);
    const shotImg = imgs.length > 1 ? (
      <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, width: gridWidth }} data-testid="chat-album">
        {imgs.map((src, i) => (
          <button key={i} type="button" onClick={() => openAt(i)} aria-label={`查看第 ${i + 1} 张图片，共 ${imgs.length} 张`}
            className={`relative block aspect-square overflow-hidden ${bright ? '' : 'rounded-md'}`}>
            <img src={src} alt={`发送的图片 ${i + 1}`} className="absolute inset-0 h-full w-full object-cover" />
          </button>
        ))}
      </div>
    ) : imgs.length === 1 ? (
      <img src={imgs[0]} alt="发送的图片" role="button" tabIndex={0} aria-label="查看图片"
        onClick={() => openAt(0)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openAt(0); } }}
        className={`block max-h-56 w-auto max-w-full cursor-zoom-in ${bright ? '[clip-path:polygon(0_0,calc(100%-12px)_0,100%_100%,12px_100%)]' : 'rounded-lg'}`} />
    ) : null;
    return (
      <div className="flex flex-col items-end gap-1.5" data-spine-side="user">
        {shotImg && (
          <BubbleIn side="user">
            {p5 ? (
              <P5Bubble side="user">{shotImg}</P5Bubble>
            ) : (
              <div className={`p-[8px] ${sk.userBubble}`} style={sk.userBubbleStyle}>
                {shotImg}
              </div>
            )}
          </BubbleIn>
        )}
        {m.text ? (
          <BubbleIn side="user">
            {p5 ? (
              <P5Bubble side="user">{m.text}</P5Bubble>
            ) : (
              <div className={`whitespace-pre-wrap break-words px-[18px] py-[11px] text-[15.4px] font-bold leading-relaxed ${sk.userBubble}`} style={{ ...sk.userBubbleStyle, overflowWrap: 'anywhere' }}>
                {m.text}
              </div>
            )}
          </BubbleIn>
        ) : null}
      </div>
    );
  }
  if (m.role === 'cat') {
    return (
      <div className="flex items-start gap-2.5" data-spine-side="cat">
        {p5 ? (
          <P5Avatar size={68}><CatFace className="h-[20px] w-[20px]" /></P5Avatar>
        ) : (
          <span className={`relative mt-0.5 flex h-[42px] w-[42px] shrink-0 items-center justify-center overflow-hidden ${sk.avatar}`} style={{ ...sk.avatarStyle, clipPath: bright ? 'polygon(0 8%, 100% 0, 96% 100%, 2% 96%)' : undefined, borderRadius: bright ? undefined : ((sk.avatarStyle as React.CSSProperties | undefined)?.borderRadius ?? '0.65rem') }}>
            <CatFace className="h-[24px] w-[24px]" />
          </span>
        )}
        <div className="flex min-w-0 max-w-[86%] flex-col items-start">
          <BubbleIn side="cat" mark={mark} markCh={markCh}>
            {p5 ? (
              <P5Bubble side="cat">{m.text}</P5Bubble>
            ) : (
              <div className={`whitespace-pre-wrap break-words px-[18px] py-[11px] text-[15.4px] font-bold leading-relaxed ${sk.catBubble}`} style={{ ...sk.catBubbleStyle, overflowWrap: 'anywhere' }}>
                {m.text}
              </div>
            )}
          </BubbleIn>
          {showRecall && m.recalled && m.recalled.length > 0 && <RecalledNote ids={m.recalled} bright={bright} />}
          {m.sources && m.sources.length > 0 && <SourcesNote sources={m.sources} bright={bright} p4={p4} p5={p5} />}
        </div>
      </div>
    );
  }
  // 确认卡：左边和气泡对齐（第 38 批 t：头像 42 + 间距 10）；红频道的头像大、纸片本来就通栏，照旧
  if (!m.draft) return null;
  const draft = draftOf(m);
  if (draft && isLedgerCard(draft)) {
    return (
      <div className={p5 ? undefined : 'ml-[52px]'}>
        <LedgerCard m={m} draft={draft} busy={busy} night={!bright && !p4 && !p5} undoable={undoable} row={actionRow} act={ledgerActs(m)} />
      </div>
    );
  }
  const meta = ACTION_META[m.draft.kind];
  const lines = buildPreviewLines(m.draft);
  const cancelled = m.cardStatus === 'cancelled';
  const done = m.cardStatus === 'done';
  return (
    <div className={`break-words py-4 [overflow-wrap:anywhere] ${bright ? 'px-[22px]' : 'px-4'} ${p5 ? '' : 'ml-[52px]'} ${sk.card} ${cancelled ? 'opacity-55' : ''}`} style={sk.cardStyle}>
      <div className="flex items-center gap-2">
        <span aria-hidden>{meta.icon}</span>
        <span className="flex-1 text-[15.4px] font-black">{meta.label}</span>
        {done && !m.undone && <span className={sk.stamp} style={sk.stampStyle}>{meta.done ?? '已记录 ✓'}</span>}
        {m.undone && <span className="text-[11px] font-bold opacity-60">已撤销</span>}
        {cancelled && !m.undone && <span className="text-[11px] font-bold opacity-60">已取消</span>}
      </div>
      <div className="mt-2 space-y-1">
        {lines.map((l, i) => (
          <p key={i} className={`text-[15.4px] leading-relaxed ${i === 0 ? 'font-black' : 'font-bold opacity-75'}`}>{l}</p>
        ))}
      </div>
      {cardImgs.length > 0 && m.cardStatus === 'pending' && (
        <div className="mt-2 flex flex-wrap gap-2" data-card-images>
          {cardImgs.map((im, i) => (
            <img key={i} src={im.thumbDataUrl} alt={`附图 ${i + 1}`} className={`h-14 w-14 object-cover ${bright ? SLANT_SM : 'rounded-lg'}`} draggable={false} />
          ))}
        </div>
      )}
      {m.cardStatus === 'pending' && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={onConfirm} className={sk.cardBtn}>
            {busy ? (meta.busy ?? '记录中…') : '✓ 确认'}
          </button>
          <button type="button" disabled={busy} onClick={onEdit} className={sk.cardBtnGhost}>编辑</button>
          <button type="button" disabled={busy} onClick={onCancel} className={sk.cardBtnText}>取消</button>
        </div>
      )}
      {done && m.receipt && (
        <div className={`mt-3 flex items-start gap-2 border-t pt-3 ${receiptActs > 1 ? 'flex-wrap' : ''} ${bright ? 'border-[#dcebfb]' : 'border-white/10'}`}>
          {/* 回执前的小猫头是**行内 16px 图标位**，不是头像壳：这里必须关掉 fillWhenPhoto。
              开着时上传的照片走的是 absolute inset-0，而这个 span 没有定位，
              absolute 会一路找到卡片本体当包含块——照片直接铺满整张卡（用户上报
              「点完成后整个卡片被头像盖掉」的根因）。 */}
          <span
            aria-hidden
            style={bright ? { color: P3.accent } : undefined}
            className={`relative mt-0.5 block h-4 w-4 shrink-0 overflow-hidden ${bright ? '' : 'text-primary'}`}
          >
            <CatFace className="h-4 w-4" fillWhenPhoto={false} />
          </span>
          <p className={`min-w-0 flex-1 text-[13px] font-bold leading-relaxed opacity-80 [overflow-wrap:anywhere] ${m.undone ? 'line-through' : ''}`}>{m.receipt}</p>
          {receiptActs > 0 && <div className={receiptActs > 1 ? '-mt-1 flex w-full justify-end gap-2' : 'flex shrink-0'}>
          {calendarTodo && (
            <button type="button" disabled={busy} onClick={() => { void addTodoToCalendar(calendarTodo); }} aria-label="加到日历" className={`${sk.cardBtnText} shrink-0`}>
              加到日历
            </button>
          )}
          {trialStillRunning && onOpenTrial && (
            <button type="button" disabled={busy} onClick={onOpenTrial} aria-label="去试炼页看钟" className={`${sk.cardBtnText} shrink-0`} data-testid="card-open-trial">
              看钟
            </button>
          )}
          {undoable && onUndo && (
            <button type="button" disabled={busy} onClick={onUndo} aria-label="撤销这次操作" className={`${sk.cardBtnText} shrink-0`}>
              撤销
            </button>
          )}
          </div>}
        </div>
      )}
    </div>
  );
};
