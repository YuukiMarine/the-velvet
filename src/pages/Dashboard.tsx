import { motion, AnimatePresence } from 'motion/react';
import { Mark } from '@/ui/Mark';
import { AltButton } from '@/ui/dialog/parts';
import { DecayNotice } from '@/components/dashboard/DecayNotice';
import { useState, useEffect, useRef, useMemo } from 'react';
import { useAppStore, toLocalDateKey } from '@/store';
import { useDailyDecay } from '@/components/dashboard/useDailyDecay';
import { EyebrowLabel } from '@/components/EyebrowLabel';
import { BrandTitleReveal } from '@/components/BrandTitleReveal';
import { StarChartP3, NEUTRAL_STAR_PALETTE } from '@/components/StarChartP3';
import { AttributeDossier } from '@/components/AttributeDossier';
import { SeasonStampBadge } from '@/components/dashboard/SeasonStampBadge';
import { fitOneLine } from '@/utils/fitOneLine';
import { getAttributeLevelTitle, getMasteryTitle } from '@/utils/attributeLevelTitles';
import { masteryOf } from '@/utils/levels';
import { resolveLevelDifficulty } from '@/utils/levelDifficulty';
import type { AttributeId } from '@/types';
import { useUiChannel } from '@/ui/useUiChannel';
import { P4CountPill, P4Flower, P4SectionTitle, P4Sparkle, P4SkyCircle, P4_HEADER_BLEED } from '@/ui/p4Kit';
import { FlowerChart } from '@/components/FlowerChart';
import { AttrDetailInlineP4 } from '@/components/AttrDetailInlineP4';
import { HomeYearCard } from '@/components/annual/HomeYearCard';
import { HealthHints } from '@/components/health/HealthHints';
import { DateCard } from '@/components/home/DateCard';
import { HomeStack } from '@/components/flow/HomeStack';
import type { HomeParts } from '@/components/flow/HomeStack';
import { PinnedGoal } from '@/components/home/PinnedGoal';
import { useFlow } from '@/flow';
import { Rituals } from '@/components/home/Rituals';
import { TodayList, useToday } from '@/components/home/TodayList';
import { StarterSection, useStarter } from '@/components/home/Starter';
import { useGreeting } from '@/components/home/greetings';
import { fitPx } from '@/components/cheer/fit';
import { copyText, useCopyVersion } from '@/i18n/core';
import { usePack } from '@/themepack/runtime';
import { triggerLightHaptic } from '@/utils/feedback';
import { usePageLive } from '@/ui/pageLive';
// Level colors: a progression from cool to warm
const LV_COLORS = [
  { bg: 'bg-slate-100 dark:bg-slate-800', text: 'text-slate-500 dark:text-slate-400', bar: 'bg-slate-400' },
  { bg: 'bg-sky-100 dark:bg-sky-900/40', text: 'text-sky-600 dark:text-sky-400', bar: 'bg-sky-500' },
  { bg: 'bg-blue-100 dark:bg-blue-900/40', text: 'text-blue-600 dark:text-blue-400', bar: 'bg-blue-500' },
  { bg: 'bg-violet-100 dark:bg-violet-900/40', text: 'text-violet-600 dark:text-violet-400', bar: 'bg-violet-500' },
  { bg: 'bg-purple-100 dark:bg-purple-900/40', text: 'text-purple-600 dark:text-purple-400', bar: 'bg-purple-500' },
  { bg: 'bg-pink-100 dark:bg-pink-900/40', text: 'text-pink-600 dark:text-pink-400', bar: 'bg-pink-500' },
  { bg: 'bg-rose-100 dark:bg-rose-900/40', text: 'text-rose-600 dark:text-rose-400', bar: 'bg-rose-500' },
  { bg: 'bg-orange-100 dark:bg-orange-900/40', text: 'text-orange-600 dark:text-orange-400', bar: 'bg-orange-500' },
  { bg: 'bg-amber-100 dark:bg-amber-900/40', text: 'text-amber-600 dark:text-amber-400', bar: 'bg-amber-500' },
  { bg: 'bg-gradient-to-r from-amber-100 to-orange-100 dark:from-amber-900/40 dark:to-orange-900/40', text: 'text-amber-700 dark:text-amber-300', bar: 'bg-gradient-to-r from-amber-400 to-orange-400' },
];

// （P8.1）recharts 雷达图退役：五维展示统一走 StarChart 星象仪（P5 式星形舞台 + 刻度点 + 可点贴纸）

const ATTR_ORDER_KEY = 'attr-card-order';
const ATTR_WIDE_KEY  = 'attr-card-wide';   // which id (if any) is wide (col-span-2)

// DropTarget for the last row: 'half' = normal half-width, 'wide' = full-width, null = nothing
type LastRowDrop = 'half' | 'wide' | null;

// P8.1 星象仪上位后暂无挂载（保留 export 供 P9 首页批次决定去留：拖拽排序/宽卡逻辑完整）
export const AttributeGrid = ({ attributes, settings, onEditingChange }: {
  attributes: ReturnType<typeof useAppStore.getState>['attributes'];
  settings: ReturnType<typeof useAppStore.getState>['settings'];
  /**
   * 编辑态（排序模式）切换回调。本组件现挂在 StackCarousel 的 slide 里，
   * 排序拖拽与外层横滑是两套水平 pointer 手势——父层用该回调维护 locked，
   * 编辑期间锁死外层横滑，防互抢。除此回调外内部逻辑零改动。
   */
  onEditingChange?: (editing: boolean) => void;
}) => {
  // --- persistent order ---
  const [order, setOrder] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(ATTR_ORDER_KEY);
      if (saved) {
        const parsed: string[] = JSON.parse(saved);
        const ids = attributes.map(a => a.id as string);
        if (parsed.length === ids.length && ids.every(id => parsed.includes(id))) return parsed;
      }
    } catch { /* ignore */ }
    return attributes.map(a => a.id as string);
  });

  // which id is wide (col-span-2); only the last positionally-odd card can be wide
  const [wideId, setWideId] = useState<string | null>(() => {
    try { return localStorage.getItem(ATTR_WIDE_KEY); } catch { return null; }
  });

  useEffect(() => {
    const ids = attributes.map(a => a.id as string);
    setOrder(prev => {
      const next = [...prev.filter(id => ids.includes(id)), ...ids.filter(id => !prev.includes(id))];
      return next;
    });
  }, [attributes]);

  // 写侧同样要守卫（读侧的 try 惯例见上）：存储被禁时 effect 抛错会把整页崩进 ErrorBoundary
  useEffect(() => {
    try { localStorage.setItem(ATTR_ORDER_KEY, JSON.stringify(order)); } catch { /* 存储不可用 */ }
  }, [order]);

  useEffect(() => {
    try {
      if (wideId) localStorage.setItem(ATTR_WIDE_KEY, wideId);
      else localStorage.removeItem(ATTR_WIDE_KEY);
    } catch { /* 存储不可用 */ }
  }, [wideId]);

  // --- edit mode (tap header button to enter/exit) ---
  const [editMode, setEditMode] = useState(false);

  // --- drag state (pointer-based, only active in editMode) ---
  const [dragId, setDragId]   = useState<string | null>(null);
  const [overId, setOverId]   = useState<string | null>(null);
  // for the last-row ghost drop zone
  const [lastRowDrop, setLastRowDrop] = useState<LastRowDrop>(null);
  // for the first-row ghost drop zone
  const [firstRowDrop, setFirstRowDrop] = useState<LastRowDrop>(null);

  const isDragging = dragId !== null;
  const gridRef    = useRef<HTMLDivElement>(null);
  const cardRefs   = useRef<Map<string, HTMLDivElement>>(new Map());
  const activePointerId = useRef<number | null>(null);
  // Track whether pointer moved enough to count as a drag (vs a tap)
  const dragMoved = useRef(false);
  const dragStartX = useRef<number>(0);
  const dragStartY = useRef<number>(0);

  // Non-passive touchmove: block scroll only during active drag
  useEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    const blockScroll = (e: TouchEvent) => {
      if (isDragging) e.preventDefault();
    };
    el.addEventListener('touchmove', blockScroll, { passive: false });
    return () => el.removeEventListener('touchmove', blockScroll);
  }, [isDragging]);

  const onPointerDown = (id: string, e: React.PointerEvent) => {
    if (!editMode) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragMoved.current = false;
    dragStartX.current = e.clientX;
    dragStartY.current = e.clientY;
    activePointerId.current = e.pointerId;
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* ignore */ }
    triggerLightHaptic(20);
    setDragId(id);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return;
    if (e.pointerId !== activePointerId.current) return;
    const x = e.clientX;
    const y = e.clientY;

    // track whether user actually moved
    if (!dragMoved.current) {
      const dist = Math.hypot(x - dragStartX.current, y - dragStartY.current);
      if (dist > 4) dragMoved.current = true;
    }

    // find which card the pointer is over
    let foundId: string | null = null;
    cardRefs.current.forEach((el, id) => {
      if (id === dragId) return;
      const r = el.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        foundId = id;
      }
    });
    setOverId(foundId);

    // detect if we're hovering the first-row or last-row ghost zone
    if (gridRef.current) {
      const gridRect = gridRef.current.getBoundingClientRect();

      // check first-row ghost
      const firstGhostEl = gridRef.current.querySelector('[data-first-ghost]') as HTMLElement | null;
      if (firstGhostEl) {
        const gr = firstGhostEl.getBoundingClientRect();
        if (x >= gr.left && x <= gr.right && y >= gr.top && y <= gr.bottom) {
          const relX = x - gr.left;
          setFirstRowDrop(relX < gr.width * 0.35 ? 'half' : 'wide');
          setLastRowDrop(null);
          setOverId(null);
          return;
        }
      }

      // check last-row ghost
      const ghostEl  = gridRef.current.querySelector('[data-ghost]') as HTMLElement | null;
      if (ghostEl) {
        const gr = ghostEl.getBoundingClientRect();
        if (x >= gr.left && x <= gr.right && y >= gr.top && y <= gr.bottom) {
          const relX = x - gr.left;
          setLastRowDrop(relX < gr.width * 0.35 ? 'half' : 'wide');
          setFirstRowDrop(null);
          setOverId(null);
          return;
        }
      }
      const lastRow = Array.from(cardRefs.current.values()).reduce<number>((max, el) => {
        return Math.max(max, el.getBoundingClientRect().bottom);
      }, 0);
      if (y > lastRow && x >= gridRect.left && x <= gridRect.right) {
        const relX = x - gridRect.left;
        setLastRowDrop(relX < gridRect.width * 0.35 ? 'half' : 'wide');
        setFirstRowDrop(null);
        setOverId(null);
        return;
      }
    }
    setLastRowDrop(null);
    setFirstRowDrop(null);
  };

  const onPointerUp = (id: string, _e: React.PointerEvent) => {
    if (!isDragging) { activePointerId.current = null; return; }

    // tap (no movement) on wide card → shrink it
    if (!dragMoved.current && id === wideId) {
      setWideId(null);
    } else if (dragMoved.current) {
      // commit the drop
      if (firstRowDrop !== null && dragId) {
        setOrder(prev => {
          const next = prev.filter(i => i !== dragId);
          next.unshift(dragId);
          return next;
        });
        setWideId(firstRowDrop === 'wide' ? dragId : null);
      } else if (lastRowDrop !== null && dragId) {
        setOrder(prev => {
          const next = prev.filter(i => i !== dragId);
          next.push(dragId);
          return next;
        });
        setWideId(lastRowDrop === 'wide' ? dragId : null);
      } else if (overId && dragId && overId !== dragId) {
        setOrder(prev => {
          const fromIdx = prev.indexOf(dragId);
          const toIdx   = prev.indexOf(overId);
          const next    = [...prev];
          next.splice(fromIdx, 1);
          next.splice(toIdx, 0, dragId);
          return next;
        });
        if (wideId === dragId) setWideId(null);
      }
    }

    setDragId(null);
    setOverId(null);
    setLastRowDrop(null);
    setFirstRowDrop(null);
    activePointerId.current = null;
  };

  const onPointerCancel = () => {
    setDragId(null);
    setOverId(null);
    setLastRowDrop(null);
    setFirstRowDrop(null);
    activePointerId.current = null;
  };

  // sorted attrs
  const sortedAttrs = order.map(id => attributes.find(a => a.id === id)!).filter(Boolean);

  // figure out last/first positions — the card that would be alone in its row
  const lastIdxInOddRow = sortedAttrs.length % 2 !== 0 ? sortedAttrs.length - 1 : -1;
  const lastId          = lastIdxInOddRow >= 0 ? sortedAttrs[lastIdxInOddRow].id : null;
  const firstId         = sortedAttrs.length > 0 ? sortedAttrs[0].id : null;
  // effectiveWideId: only valid if wideId is actually first or last (mutually exclusive)
  const effectiveWideId = (wideId === firstId || wideId === lastId) ? wideId : null;

  // show ghost zones when dragging
  const showGhost      = isDragging && dragId !== lastId;
  const showFirstGhost = isDragging && dragId !== firstId;

  return (
    <div
      ref={gridRef}
      onPointerMove={onPointerMove}
      style={{ userSelect: 'none' }}
    >
      <div className="flex items-center justify-between mb-3 px-0.5">
        {/* 审计 S6：PageTitle 是页级标题，曾被误用作区块标题造成双重语义；
            入叠放后区块标题由外层 EyebrowLabel 承担，这里降级为普通标题行 */}
        <h3 className="text-sm font-bold text-gray-900 dark:text-white">人格指数</h3>
        <button
          onClick={() => {
            const next = !editMode;
            setEditMode(next);
            onEditingChange?.(next);
            setDragId(null); setOverId(null); setLastRowDrop(null); setFirstRowDrop(null);
          }}
          className={`text-[11px] font-semibold px-3 py-1.5 rounded-lg transition-colors select-none ${
            editMode
              ? 'bg-primary text-white'
              : 'text-gray-400 dark:text-gray-500 bg-gray-100 dark:bg-gray-800'
          }`}
        >
          {editMode ? '完成' : '排序'}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        {/* First-row ghost drop zone — shown when dragging a non-first card */}
        {showFirstGhost && (
          <motion.div
            data-first-ghost
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            className={`rounded-2xl border-2 border-dashed flex items-center justify-center h-24 transition-all ${
              firstRowDrop === 'wide'
                ? 'col-span-2 border-primary bg-primary/5'
                : firstRowDrop === 'half'
                ? 'col-span-1 border-primary bg-primary/5'
                : 'col-span-2 border-gray-200 dark:border-gray-700'
            }`}
          >
            <span className="text-xs text-gray-400 dark:text-gray-500 pointer-events-none select-none">
              {firstRowDrop === 'wide' ? '放开 → 占满一行' : firstRowDrop === 'half' ? '放开 → 等宽' : '拖到最前'}
            </span>
          </motion.div>
        )}

        {sortedAttrs.map((attr) => {
          const isWide     = attr.id === effectiveWideId;
          const isDragCard = attr.id === dragId;
          const isOverCard = attr.id === overId;

          const attrThresholds = settings.levelThresholds?.length ? settings.levelThresholds : attr.levelThresholds;
          const lvlMax      = attrThresholds.length;
          const isMax       = attr.level >= lvlMax;
          const curThreshold  = attr.level > 1 ? attrThresholds[attr.level - 1] : 0;
          const nextThreshold = !isMax ? attrThresholds[attr.level] : attrThresholds[lvlMax - 1];
          // 精通（第 6 轮）：满 10 级后每 500 / 700 点一颗星，进度条改走「距下一颗」
          const mastery    = isMax ? masteryOf(attr.points, attrThresholds, resolveLevelDifficulty(settings)) : null;
          const stars      = mastery?.stars ?? 0;
          const pct = mastery ? mastery.progress * 100 : isMax ? 100 : Math.min(100, ((attr.points - curThreshold) / (nextThreshold - curThreshold)) * 100);
          const attrId     = attr.id as AttributeId;
          const attrName   = settings.attributeNames[attrId];
          const levelTitle = stars > 0 ? getMasteryTitle(attrId, stars) : getAttributeLevelTitle(settings.attributeLevelTitles, attrId, attr.level);
          const colorTier  = LV_COLORS[Math.min(attr.level - 1, LV_COLORS.length - 1)];

          return (
            <motion.div
              key={attr.id}
              // layout 动画只在编辑（拖拽排序）时开：常态下每次重渲染都要测量五张卡的位置（第 4 轮）
              layout={editMode}
              ref={(el) => { if (el) cardRefs.current.set(attr.id, el); else cardRefs.current.delete(attr.id); }}
              animate={{ opacity: isDragCard ? 0.35 : 1, scale: isOverCard ? 1.03 : 1 }}
              transition={{ duration: 0.15 }}
              onPointerDown={editMode ? (e) => onPointerDown(attr.id, e) : undefined}
              onPointerUp={editMode ? (e) => onPointerUp(attr.id, e) : undefined}
              onPointerCancel={editMode ? () => onPointerCancel() : undefined}
              // 非编辑态用 manipulation（双向 pan 放行 + 禁双击缩放）：pan-y 会吃掉横向手势，
              // 从卡面起手将无法滑动外层「成长」叠放；编辑态 none 交给拖拽排序全权接管
              style={{ touchAction: editMode ? 'none' : 'manipulation' }}
              className={`relative rounded-2xl bg-white dark:bg-gray-900 border shadow-sm overflow-hidden flex flex-col transition-colors ${
                editMode
                  ? isDragCard
                    ? 'cursor-grabbing'
                    : 'cursor-grab'
                  : ''
              } ${
                isOverCard
                  ? 'border-primary/60 dark:border-primary/50 shadow-md'
                  : editMode
                  ? 'border-primary/30 dark:border-primary/20'
                  : 'border-gray-100 dark:border-gray-800'
              } ${isWide ? 'col-span-2' : ''}`}
            >
              {/* edit mode: wide-card tap-to-shrink hint */}
              {editMode && isWide && (
                <div className="absolute top-2 right-3 text-[11px] text-primary/60 dark:text-primary/50 select-none">点击收起</div>
              )}

              {/* Card body */}
              <div className="flex items-start justify-between px-4 pt-4 pb-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1">{attrName}</p>
                  <div className="flex items-baseline gap-1">
                    <span className={`text-[11.5px] font-black uppercase tracking-widest ${colorTier.text} opacity-70`}>LV</span>
                    <span
                      className={`font-black leading-none tabular-nums ${colorTier.text} ${isMax ? 'text-2xl' : 'text-4xl'}`}
                      style={{ letterSpacing: '-0.03em' }}
                    >
                      {isMax ? 'MAX' : attr.level}
                    </span>
                    {stars > 0 && (
                      <span className={`ml-px text-[11px] font-black tabular-nums ${colorTier.text}`} aria-label={`精通 ${stars} 星`}>★{stars}</span>
                    )}
                  </div>
                </div>
                <div className="text-right mt-1 flex-shrink-0">
                  <span className="text-[11px] text-gray-400 dark:text-gray-500 tabular-nums whitespace-nowrap">
                    {mastery ? `精通 ★${stars}` : isMax ? '满级' : `${attr.points}/${nextThreshold}`}
                  </span>
                </div>
              </div>

              {/* Progress bar + hint */}
              <div className="mt-auto px-4 pb-4">
                <div className="h-1.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                  <motion.div
                    className="h-full rounded-full"
                    style={{ background: 'var(--color-primary)', opacity: 0.85 }}
                    initial={{ width: 0 }}
                    animate={{ width: `${pct}%` }}
                    transition={{ duration: 0.8, ease: 'easeOut' }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between gap-2 min-h-[18px]">
                  <div className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11.5px] font-black tabular-nums whitespace-nowrap ${colorTier.bg} ${colorTier.text}`}>
                    {levelTitle}
                  </div>
                  {!isMax && (
                    <p className="text-[11.5px] text-gray-400 dark:text-gray-500 text-right whitespace-nowrap tabular-nums">
                      差 <span className="font-semibold">{nextThreshold - attr.points}</span> 升 Lv.{attr.level + 1}
                    </p>
                  )}
                  {isMax && (
                    <p className="text-[11.5px] text-gray-400 dark:text-gray-500 text-right whitespace-nowrap tabular-nums">
                      {mastery ? <>差 <span className="font-semibold">{mastery.toNext}</span> 点亮 ★{stars + 1}</> : '已达满级'}
                    </p>
                  )}
                </div>
              </div>

              {/* Bottom accent strip */}
              <div
                className="absolute bottom-0 left-0 right-0 h-0.5 opacity-40"
                style={{ background: 'linear-gradient(to right, transparent, var(--color-primary), transparent)' }}
              />
            </motion.div>
          );
        })}

        {/* Ghost drop zone — shown when dragging a non-last card */}
        {showGhost && (
          <motion.div
            data-ghost
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            className={`rounded-2xl border-2 border-dashed flex items-center justify-center h-24 transition-all ${
              lastRowDrop === 'wide'
                ? 'col-span-2 border-primary bg-primary/5'
                : lastRowDrop === 'half'
                ? 'col-span-1 border-primary bg-primary/5'
                : 'col-span-2 border-gray-200 dark:border-gray-700'
            }`}
          >
            <span className="text-xs text-gray-400 dark:text-gray-500 pointer-events-none select-none">
              {lastRowDrop === 'wide' ? '放开 → 占满一行' : lastRowDrop === 'half' ? '放开 → 等宽' : '拖到这里'}
            </span>
          </motion.div>
        )}
      </div>
    </div>
  );
};

export const Dashboard = () => {
  /**
   * P4 页头标题：窄屏下缩字号而不是折行。
   *
   * 那个 h1 是 46px 衬线 + w-[62%]（右边留给日期牌与天空圆），实测 390px 宽就开始
   * 断成两行——390 是相当常见的机型宽度，不算"极端"。其余频道的标题走
   * BrandTitleReveal 里的同一套探针逻辑，黄频道是自己写的 h1，一直漏在外面。
   * 基准 46px 每次重量，避免在已经缩过的字号上继续缩。
   */
  const p4TitleRef = useRef<HTMLHeadingElement | null>(null);
  // 只在挂载 / 换主题时量一次（第 4 轮）：以前没写依赖，每次重渲染都强制回流两次
  const themeForFit = useAppStore(s => s.user?.theme);
  const copyVersion = useCopyVersion(); // 主题包换了名字也要重量
  const homeLive = usePageLive(); // 收起来的时候量不准，回来再量
  useEffect(() => {
    if (!homeLive) return;
    const fit = () => fitOneLine(p4TitleRef.current, { min: 24, baseFontSize: 46, twoLines: true });
    fit();
    window.addEventListener('resize', fit);
    document.fonts?.addEventListener?.('loadingdone', fit); // 标题字体是后到的，到了再量一次
    return () => { window.removeEventListener('resize', fit); document.fonts?.removeEventListener?.('loadingdone', fit); };
  }, [themeForFit, copyVersion, homeLive]);
  // 逐字段订阅（v2.6.5 性能整改 A2）：原来是一句无选择器的 useAppStore()，
  // 于是订阅目标是**整个 state 对象**——setState 每次都换新对象，任何一次写入
  // （记账、同步落库、战斗状态…）都会重渲染整张首页。首页是常驻页，代价最大。
  const attributes = useAppStore(s => s.attributes);
  const user = useAppStore(s => s.user);
  const settings = useAppStore(s => s.settings);
  const activities = useAppStore(s => s.activities);
  const achievements = useAppStore(s => s.achievements);
  const skills = useAppStore(s => s.skills);
  const setCurrentPage = useAppStore(s => s.setCurrentPage);
  // 逆流衰减弹窗
  const [decayedAttrs, setDecayedAttrs] = useState<import('@/types').AttributeId[]>([]);

  // 逆流：进入首页时检查并执行衰减（等开机追平、等没走完的试炼，见 useDailyDecay）
  useDailyDecay(setDecayedAttrs);

  // 「成长」叠放锁：属性卡排序编辑期间锁死外层横滑（拖拽与横滑同为水平手势，会互抢 pointer）
  // P8.1 星象仪：点角打开的属性档案（非 P4 走弹窗；P4 走花瓣图原地展开，见下）
  const [dossierAttr, setDossierAttr] = useState<AttributeId | null>(null);
  // P4 花瓣图点击波纹：状态放在区块层（不在会被旋转/淡出的花层内），才看得见
  const [petalRipples, setPetalRipples] = useState<{ id: number; x: number; y: number }[]>([]);
  const petalSectionRef = useRef<HTMLDivElement>(null);

  // P4（p4-redraw 定稿）：问候卡是黑色斜板，文字奶油/黄，覆盖亮暗判定
  const isP4 = useUiChannel() === 'p4';
  const pack = usePack();
  // 白天的问候卡是浅底（--tint-hero），写深字；主题包的那张（--vt-hero）一律按白字调好了深浅
  const useLightText = !!pack || settings.darkMode;
  const textClass = isP4 ? 'text-[color:var(--p4-cream,#fff6d0)]' : useLightText ? 'text-white' : 'text-black/90';
  const textMutedClass = isP4 ? 'text-[var(--ui-bg)]' : useLightText ? 'text-white/70' : 'text-black/50';
  const textSecondaryClass = isP4 ? 'text-[color:rgba(var(--p4-cream-rgb,255,246,208),0.8)]' : useLightText ? 'text-white/80' : 'text-black/60';
  const trackClass = isP4 ? 'bg-white/15' : useLightText ? 'bg-white/20' : 'bg-black/10';


  // P8.1 星象仪数据：名 / 等级 / 称号（点亮刻度 = level/maxLevel）
  const starItems = attributes.map(attr => {
    const attrThresholds = settings.levelThresholds?.length ? settings.levelThresholds : attr.levelThresholds;
    const attrId = attr.id as AttributeId;
    // 精通（第 6 轮）：满级后的星数进星象仪 / 花瓣图的读数，称号换成精通称号
    const stars = attr.level >= (attrThresholds.length || 5)
      ? (masteryOf(attr.points, attrThresholds, resolveLevelDifficulty(settings))?.stars ?? 0)
      : 0;
    return {
      id: attrId,
      name: settings.attributeNames[attrId] || attr.displayName,
      level: attr.level,
      maxLevel: attrThresholds.length || 5,
      stars,
      points: attr.points,
      title: stars > 0 ? getMasteryTitle(attrId, stars) : getAttributeLevelTitle(settings.attributeLevelTitles, attrId, attr.level),
    };
  });

  const today = new Date();
  const tasks = useToday(), starter = useStarter(), arranged = useFlow().home !== null;
  const { hello, note, mark } = useGreeting(user?.name || copyText('朋友'));

  // 统计数据
  const totalPoints = attributes.reduce((sum, attr) => sum + attr.points, 0);
  const totalLevel = attributes.reduce((sum, attr) => sum + (attr.level ?? 0), 0);
  const totalActivitiesCount = activities.length;
  const unlockedAchievementsCount = achievements.filter(a => a.unlocked).length;
  const unlockedSkillsCount = skills.filter(s => s.unlocked).length;
  // 连击天数：全量记录扫描，只在记录变了才重算（第 4 轮）
  const { uniqueDays, maxStreak } = useMemo(() => {
    const uniqueDays = new Set(activities.map(a => new Date(a.date).toDateString())).size;
    const uniqueTimestamps = [...new Set(activities.map(a => new Date(a.date).toDateString()))]
      .map(d => new Date(d).getTime()).sort((a, b) => a - b);
    const ONE_DAY = 86400000;
    let maxStreak = uniqueTimestamps.length > 0 ? 1 : 0;
    let currentStreak = 1;
    for (let i = 1; i < uniqueTimestamps.length; i++) {
      if (uniqueTimestamps[i] - uniqueTimestamps[i - 1] === ONE_DAY) {
        currentStreak++;
        if (currentStreak > maxStreak) maxStreak = currentStreak;
      } else {
        currentStreak = 1;
      }
    }
    return { uniqueDays, maxStreak };
  }, [activities]);

  // 首页的几块。没人排过就照 plain 的先后；自己排过、或者主题包排过，由 HomeStack 按那份摆
  // 顶部问候卡：P4 = 黑色斜切题板（黄小字 + 奶油大字），日期已上移到页头
  const plate = (
    <motion.div
      initial={{ opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      className={isP4 ? 'relative p-5' : 'relative rounded-2xl p-5 shadow-md shadow-primary/10'}
      style={
        isP4
          ? { background: '#131313', borderRadius: 18, skewX: -2, boxShadow: '0 5px 0 rgba(19,19,19,0.2)' }
          : { background: 'var(--vt-hero, var(--tint-hero))' }
      }
    >
     <div style={isP4 ? { transform: 'skewX(2deg)' } : undefined}>
      <div className="flex items-start justify-between">
        <div className="flex-1 min-w-0 pr-3">
          <p className={`text-xs mb-1.5 font-bold ${textMutedClass}`}><Mark inline name={mark} /> {note}</p>
          <h2 className={`text-2xl font-black tracking-tight leading-tight [text-wrap:balance] ${textClass}`}>{hello}</h2>
        </div>
        {!isP4 && (
          <div className="flex flex-col items-center gap-0 flex-shrink-0">
            <div className={`text-4xl font-black leading-none tabular-nums ${textClass}`} style={{ letterSpacing: '-0.03em' }}>
              {String(today.getDate()).padStart(2, '0')}
            </div>
            <div className={`text-[11.5px] font-bold tracking-widest uppercase text-center ${textMutedClass}`}>
              {today.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()}
            </div>
            <div className="mt-1 flex items-center gap-1">
              <div className={`text-[11.5px] font-medium px-1.5 py-0.5 rounded ${useLightText ? 'bg-white/15 text-white/90' : 'bg-black/10 text-black/70'}`}>
                {today.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase()}
              </div>
              {/* 岁时小签（第 6 轮）：和星期几并排、一般大，不把问候卡撑高 */}
              <SeasonStampBadge dateKey={toLocalDateKey(today)} align="right" className={textClass} />
            </div>
          </div>
        )}
      </div>
      {!isP4 && <PinnedGoal className={`mt-4 ${textClass}`} />}

      {tasks.total > 0 && (
        <div className="mt-4">
          <div className={`flex items-center justify-between text-sm mb-1.5 ${textSecondaryClass}`}>
            <span>今日进度</span>
            <span>{tasks.done}/{tasks.total} 项完成</span>
          </div>
          <div className={`h-1.5 rounded-full overflow-hidden ${trackClass}`}>
            <motion.div
              className="h-full rounded-full"
              style={{
                background: isP4
                  ? 'linear-gradient(to right, var(--p4-orange, #f9a11b), var(--ui-bg))'
                  : 'var(--vt-hero-bar, var(--color-primary))',
              }}
              initial={{ width: 0 }}
              animate={{ width: `${(tasks.done / tasks.total) * 100}%` }}
              transition={{ duration: 0.8, ease: 'easeOut' }}
            />
          </div>
        </div>
      )}
     </div>
    </motion.div>
  );
  const parts: HomeParts = {
    // 第 38 批 bb：年终总结（12/24～1/31，看过就收起）
    year: <HomeYearCard />,
    // 黄的任务追踪平时挂在页头里；排过首页就和题板一起走
    greet: isP4 && arranged ? <><PinnedGoal />{plate}</> : plate,
    start: starter && <StarterSection st={starter} className={isP4 ? 'mt-2' : 'mb-5'} />,
    today: (!starter || tasks.list.length > 0) && (
      <section
        aria-label="今日任务"
        className={isP4 ? 'relative mt-2' : 'relative rounded-2xl bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 shadow-sm overflow-hidden'}
      >
        {isP4 ? (
          <P4SectionTitle
            className="px-1 pb-2.5"
            meta={<button type="button" onClick={() => setCurrentPage('todos')} aria-label="查看全部任务" className="shrink-0"><P4CountPill>{tasks.total === 0 ? '0 项' : `${tasks.done}/${tasks.total}`} ›</P4CountPill></button>}
          >
            今日任务
          </P4SectionTitle>
        ) : (
          <div className="flex items-center justify-between px-5 pt-5 pb-3">
            <div>
              <p className="text-[11.5px] font-semibold tracking-widest text-gray-400 dark:text-gray-500 uppercase mb-0.5">Today</p>
              <h3 className="font-extrabold text-gray-900 dark:text-white">今日任务</h3>
            </div>
            <span className="text-xs text-gray-400 dark:text-gray-500 bg-gray-100 dark:bg-gray-800 px-2.5 py-1 rounded-full">
              {tasks.total === 0 ? '暂无' : `${tasks.done}/${tasks.total}`}
            </span>
          </div>
        )}

        <div className={isP4 ? '' : 'px-3 pb-3'}><TodayList today={tasks} onAdd={() => setCurrentPage('todos')} /></div>
      </section>
    ),
    // 手机记到的步数和运动，问一句要不要记
    hints: <HealthHints />,
    // ──「今日仪式」：逆流预警 / 星象 / 逆影战场 / 逆境试炼 / 一年前的今天，见 home/Rituals
    rites: <Rituals frame={(cards) => (
      <motion.section aria-label="今日仪式" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className={isP4 ? 'mt-2' : ''}>
        {isP4 ? <P4SectionTitle className="px-1 pb-2.5">今日仪式</P4SectionTitle> : <EyebrowLabel className="mb-2 px-0.5">今日仪式 · 滑动</EyebrowLabel>}
        {cards}
      </motion.section>
    )} />,
    /* ──「成长」＝ 星象仪（P8.1）────────────────────────────────
          原横滑两页（属性网格 / 雷达+统计）本是同一数据的两种视图，星象仪把它们
          合成一个：星形舞台=概览，五角贴纸可点=每个属性的档案入口（称号阶梯+关联
          成就+进度，即原网格的信息深度，挪进弹窗）。六格统计与「详细统计→」保留。
          P4（p4-dashboard-reference-v2 1:1）：星象仪换花瓣雷达，统计换奶油圆圈组。 */
    growth: isP4 ? (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
          <div className="mb-1 flex items-center justify-between px-0.5">
            <div className="flex items-center gap-2">
              <P4Flower size={20} color="var(--ui-ink, #131313)" />
              <h3 className="text-xl font-black text-[#131313]">人格指数</h3>
              <P4Sparkle size={14} color="var(--ui-accent)" />
            </div>
            <button
              onClick={() => setCurrentPage('statistics')}
              className="text-xs font-black text-[#131313]"
            >
              详细统计 <Mark inline name="play" style={{ width: '.8em', height: '.8em' }} />
            </button>
          </div>
          {/* 花瓣图 ⇄ 属性档案：与 p3 同一交互（选中时花层旋转放大、透明度沉为衬底，
              详情在原位撑开；再点任意处倒放收回）。外层只裁水平飞入，详情自己撑高度。 */}
          {/* min-h 必须 ≥ 花瓣图实际高度（svg 1:1，高 = min(340, 容器宽)），否则
              overflow-hidden 会把下面两瓣（温柔/灵巧）齐根切掉、连带点不着（用户上报） */}
          <div ref={petalSectionRef} className="relative min-h-[352px] overflow-clip">
            <motion.div
              className="absolute inset-x-0 top-0 z-0"
              animate={dossierAttr
                ? { scale: 1.38, rotate: 118, x: '12%', y: '14%', opacity: 0.18 }
                : { scale: 1, rotate: 0, x: '0%', y: '0%', opacity: 1 }}
              transition={{ type: 'spring', stiffness: 190, damping: 24 }}
              style={{ transformOrigin: 'center', pointerEvents: dossierAttr ? 'none' : 'auto' }}
            >
              <FlowerChart
                items={starItems.map(s => ({ id: s.id, name: s.name, level: s.level, maxLevel: s.maxLevel, stars: s.stars }))}
                onSelect={(id, e) => {
                  const rect = petalSectionRef.current?.getBoundingClientRect();
                  if (rect && e) setPetalRipples(rs => [...rs, { id: Date.now(), x: e.clientX - rect.left, y: e.clientY - rect.top }]);
                  setDossierAttr(id);
                }}
                showLabels={!dossierAttr}
              />
            </motion.div>
            {/* 详情层：高度 0⇄auto 与内部 stagger 同播，收回时底部不会先塌一截 */}
            <motion.div
              className="relative z-10 overflow-hidden"
              initial={false}
              animate={{ height: dossierAttr ? 'auto' : 0 }}
              transition={{ duration: 0.34, ease: [0.3, 0, 0.2, 1] }}
            >
              <AnimatePresence>
                {dossierAttr && (
                  <AttrDetailInlineP4
                    key={dossierAttr}
                    attrId={dossierAttr}
                    level={starItems.find(it => it.id === dossierAttr)?.level ?? 1}
                    onBack={() => setDossierAttr(null)}
                  />
                )}
              </AnimatePresence>
            </motion.div>
            {/* 点击波纹：独立叠层，不随花层旋转/淡出 */}
            <AnimatePresence>
              {petalRipples.map((rp) => (
                <motion.span
                  key={rp.id}
                  aria-hidden
                  className="pointer-events-none absolute z-30 rounded-full"
                  style={{ left: rp.x, top: rp.y, border: '3px solid var(--p4-orange, #f9a11b)', background: 'radial-gradient(circle, rgba(255,214,90,0.45) 0%, rgba(var(--p4-orange-rgb,249,161,27),0) 70%)' }}
                  initial={{ width: 16, height: 16, x: '-50%', y: '-50%', opacity: 0.9 }}
                  animate={{ width: 250, height: 250, opacity: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.6, ease: 'easeOut' }}
                  onAnimationComplete={() => setPetalRipples(rs => rs.filter(r => r.id !== rp.id))}
                />
              ))}
            </AnimatePresence>
          </div>
          {/* 四格统计（与 p3 同口径：成就·技能已挪到详细统计页，首页只留四项） */}
          {/* 每格限宽：只有 flex-1 + aspect-square 时，宽屏/横屏下四个圆会被撑成巨圆（用户上报） */}
          <div className="mx-auto mt-3 flex max-w-[420px] justify-center gap-3">
            {[
              { v: totalPoints, label: '累计点数', c: 'var(--p4-orange, #f9a11b)' },
              { v: totalActivitiesCount, label: '总记录数', c: 'var(--p4-green, #55c34f)' },
              { v: totalLevel, label: '总等级', c: 'var(--p4-sky-deep, #2196e0)' },
              { v: uniqueDays, label: '记录天数', c: '#8e5ad8' },
            ].map((s, i) => (
              <div key={s.label} className="relative w-full max-w-[94px] flex-1">
                <div
                  className="flex aspect-square w-full flex-col items-center justify-center rounded-full bg-[var(--ui-paper)]"
                  style={{ boxShadow: '0 3px 0 rgba(19,19,19,0.12)' }}
                >
                  {/* 圆里最宽的一行只有 66px：攒到五位数以后字号往回收，不顶到圆边 */}
                  <span className="font-black leading-none tabular-nums" style={{ color: s.c, fontFamily: 'var(--p4-num-font, sans-serif)', fontSize: fitPx(String(s.v), 66, 27) }}>
                    {s.v}
                  </span>
                  <span className="mt-0.5 px-0.5 text-center text-[11.5px] font-black leading-tight text-[#131313]">
                    {s.label}
                  </span>
                </div>
                {(i === 0 || i === 2) && (
                  <P4Sparkle size={13} color={i === 0 ? 'var(--p4-orange, #f9a11b)' : 'var(--ui-accent)'} className="absolute -top-1 right-0" />
                )}
              </div>
            ))}
          </div>
        </motion.div>
      ) : (
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <EyebrowLabel className="mb-2 px-0.5">成长 · 星象</EyebrowLabel>
        <div className="rounded-2xl bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-5 pt-4 pb-1">
            <h3 className="font-bold text-gray-900 dark:text-white text-sm">人格星象</h3>
            <AltButton className="vf-sm" onClick={() => setCurrentPage('statistics')}>详细统计</AltButton>
          </div>
          {/* FS2.2：旧的深色舞台 StarChart 过时下架，改用与 P3 同源的 StarChartP3
              （角长=等级 + 同心档位环 + 可点角标签），配中性调色板走 --color-primary。
              不再垫深色舞台——中性皮就是白卡面。 */}
          <div className="mx-3 mb-1 px-2 pt-1">
            <StarChartP3
              items={starItems}
              palette={NEUTRAL_STAR_PALETTE}
              onSelect={(id) => setDossierAttr(id)}
            />
          </div>
          <div className="grid grid-cols-3 divide-x divide-gray-100 dark:divide-gray-800 border-t border-gray-100 dark:border-gray-800">
            <div className="px-3 py-3 text-center">
              <div className="text-xl font-bold text-primary tabular-nums">{totalPoints}</div>
              <div className="text-[11.5px] text-gray-400 dark:text-gray-500 mt-0.5">累计点数</div>
            </div>
            <div className="px-3 py-3 text-center">
              <div className="text-xl font-bold text-primary tabular-nums">{maxStreak}</div>
              <div className="text-[11.5px] text-gray-400 dark:text-gray-500 mt-0.5">最长连续天</div>
            </div>
            <div className="px-3 py-3 text-center">
              <div className="text-xl font-bold text-primary tabular-nums">{totalActivitiesCount}</div>
              <div className="text-[11.5px] text-gray-400 dark:text-gray-500 mt-0.5">总记录数</div>
            </div>
          </div>
          <div className="grid grid-cols-3 divide-x divide-gray-100 dark:divide-gray-800 border-t border-gray-100 dark:border-gray-800">
            <div className="px-3 py-3 text-center">
              <div className="text-xl font-bold text-amber-500 tabular-nums">{unlockedAchievementsCount}</div>
              <div className="text-[11.5px] text-gray-400 dark:text-gray-500 mt-0.5">成就已解锁</div>
            </div>
            <div className="px-3 py-3 text-center">
              <div className="text-xl font-bold text-violet-500 tabular-nums">{unlockedSkillsCount}</div>
              <div className="text-[11.5px] text-gray-400 dark:text-gray-500 mt-0.5">技能已解锁</div>
            </div>
            <div className="px-3 py-3 text-center">
              <div className="text-xl font-bold text-emerald-500 tabular-nums">{uniqueDays}</div>
              <div className="text-[11.5px] text-gray-400 dark:text-gray-500 mt-0.5">记录天数</div>
            </div>
          </div>
        </div>
      </motion.div>
      ),
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className={`relative mx-auto max-w-2xl wide:max-w-none ${isP4 ? 'space-y-3.5' : 'space-y-5'}`}
    >
      {/* 斜界引力线（问候卡 → 今日任务的"先竖后斜"动线）已随 FS2.2 下架：
          这个分支现在只服务 custom 主题，用户口径是那条线"莫名其妙"——
          中性皮不做戏剧化引导，卡片自己的顺序就是动线。 */}

      {/* 竖屏流光品牌标题 — 仅在非宽屏显示，banner正上方。
          GSAP 时间线 + SplitText 逐字入场（BrandTitleReveal 内部 D0 守卫 + revert 清理）。
          P4（p4-dashboard-reference-v2 1:1）：衬线特大标题 + TODAY'S SHOW 眉标 + 右上大日期，
          右上角橙色太阳环 + 天空扇 + 花朵，元素出血到屏幕右缘。 */}
      {isP4 ? (
        <div className="relative -mx-4 min-h-[140px] px-4 pb-1 pt-[34px] wide:-mx-8 wide:px-8" style={P4_HEADER_BLEED}>
          {/* 首页天空改与行动页同制式：整圆出血到右上角外（用户对照：行动页的圆没问题，
              扇形的弧线终点落在屏幕右缘内、末段近乎水平，看着像被水平切了一刀）。
              圆的弧永远越出屏幕边缘，不存在"终点落在屏内"这回事。-top 同时抵掉 main 的 pt。 */}
          <P4SkyCircle size={290} className="absolute -right-[88px] -top-[112px] opacity-95" flower={false} />
          <P4Sparkle size={14} color="var(--ui-accent)" className="absolute left-[50%] top-[124px]" />
          {/* 日期牌从屏幕右边伸进来，压在天空上。z-[1]：标题那两行是后画的整宽盒子，不抬一层会盖住牌（点不到） */}
          <DateCard className="p4-onlight !absolute right-0 top-0 z-[1]" />
          {/* 左边这一摞至少和日期牌一样高：没有岁时小签的日子，下面的任务追踪不会顶上来压住「亏凸月」那行 */}
          <div style={{ minHeight: 'calc(min(1.2px, 100vw / 390) * 110 - 34px)' }}>
            <h1
              ref={p4TitleRef}
              // 不再 break-words：宁可缩小也不折行；只有主题包换成很长的名字、缩到 24px 还放不下才折两行（见上面的 fitOneLine effect）
              data-vt="title"
              className="relative w-[62%] whitespace-nowrap text-[46px] font-black leading-[1.05] tracking-tight text-[#131313]"
              style={{ fontFamily: 'var(--p4-display-font, serif)' }}
            >
              靛蓝色房间
            </h1>
            <div className="relative mt-1.5 text-[13px] font-black tracking-[0.16em] text-[#131313]">
              TODAY&apos;S SHOW <span className="ml-1 inline-block rounded-full bg-[#131313] px-2 text-[12px] leading-[1.45] tracking-[0.06em] text-[color:var(--p4-yellow,#ffe600)]">04</span>
            </div>
            {/* 岁时小签（第 6 轮）：挂在 TODAY'S SHOW 下面一行，气泡往上弹（往下会被问候卡盖住） */}
            <SeasonStampBadge dateKey={toLocalDateKey(today)} className="mt-2" align="left" pop="above" />
          </div>
          {/* 宣告卡：日期牌下面那条任务追踪 */}
          {!arranged && <PinnedGoal className="mt-2" />}
        </div>
      ) : (
        <BrandTitleReveal darkMode={settings.darkMode} />
      )}

      <HomeStack parts={parts} plain={<>
        {parts.year}
        {parts.greet}
        {/* 今日任务 ×「今日仪式」：上下排，只有真的够宽（每栏约 390）才并排。横过来的手机、小平板上并排会把大字和任务名都裁断 */}
        <div className={isP4 ? 'grid grid-cols-1 items-stretch gap-3 min-[1100px]:grid-cols-2' : 'space-y-5'}>
          <div className="min-w-0">{parts.start}{parts.today}{parts.hints}</div>
          {parts.rites}
        </div>
        {parts.growth}
      </>} />

      {/* P8.1 属性档案：点星象仪贴纸打开（称号阶梯 + 关联成就）。
          P4 已改成花瓣图原地展开（AttrDetailInlineP4），不再叠这层弹窗。 */}
      <AttributeDossier attrId={isP4 ? null : dossierAttr} onClose={() => setDossierAttr(null)} />

      <DecayNotice attrs={decayedAttrs} onClose={() => setDecayedAttrs([])} />
    </motion.div>
  );
};
