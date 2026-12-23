import { motion, AnimatePresence } from 'motion/react';
import { useFabDodge } from '@/ui/useFabDodge';
import { weatherEmoji, prefetchWeather, weatherConfigOf, type WeatherIcon } from '@/utils/weather';
import { useState, useMemo, useRef, useEffect, lazy, Suspense } from 'react';
import { useAppStore, toLocalDateKey } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { useCloudStore } from '@/store/cloud';
import { useCloudSocialStore } from '@/store/cloudSocial';
import { canShareActivity } from '@/utils/orgLogic';
import { WishMountPicker } from '@/components/wish/WishMountPicker';
import { AttributeId, SummaryPeriod } from '@/types';
import { SaveSuccessModal } from '@/components/SaveSuccessModal';
import SummaryModal from '@/components/SummaryModal';
import { triggerNavFeedback, triggerLightHaptic } from '@/utils/feedback';
import { trialOf } from '@/utils/trial';
import { pointsByKeywords } from '@/utils/keywordPoints';
import { useRipple } from '@/components/RippleEffect';
// ── 行动域统一基元（UI_AUDIT_V2.5.md §3.2 + §4.6 交互协议）──
import { ActionSheet } from '@/components/ActionSheet';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { ListCard } from '@/components/ListCard';
import { SheetModal } from '@/components/SheetModal';
import { Stepper } from '@/components/Stepper';
import { Toggle } from '@/components/Toggle';
import { TrashIcon } from '@/components/icons';
import { useUiChannel } from '@/ui/useUiChannel';
import { P4Sparkle } from '@/ui/p4Kit';
import { SectionMark, SlantButton } from '@/components/p3r/kit';
import { P5R, P5_FONT, roughSlant, starPts, P5Star, P5StarFab } from '@/components/p5r/kit';
import { dayWord, type HealthHint } from '@/utils/health';
import { useHealthDraft } from '@/utils/healthDraft';
import { acceptHint } from '@/utils/healthRun';
import { extractActivitiesFromImage, type ActivityIntakeItem } from '@/utils/visionIntake';
import { readAsDataUrl, downscaleDataUrl } from '@/utils/imageCrop';
import { getVisionAIConfig } from '@/utils/aiClient';
import {
  useActivityImages, loadActivityImageIndex, prepareActivityImage, addActivityImages, MAX_IMAGES_PER_ACTIVITY,
  type PreparedImage,
} from '@/utils/activityImages';
import { ImageLightbox } from '@/components/ImageLightbox';
import { ActivityImagesSheet } from '@/components/ActivityImagesSheet';
import { useSummaryJobs, isSummaryJobRunning } from '@/utils/summaryJobs';
import { freshUnreadSummary, useSummaryOpenRequest, consumeOpenSummaryRequest, annualEntrySeen } from '@/utils/reportNotice';
import { summaryKindOf, annualPromptYear, annualSummaryOf } from '@/utils/summaryAI';
import { slantClip } from '@/components/p3r/kit';
// 分享到据点（第 7 轮 7b）：只有在组织里的人才会用到，按需分包
const ShareToOrgSheet = lazy(() => import('@/components/org/ShareToOrgSheet').then(m => ({ default: m.ShareToOrgSheet })));

/** 成长总结入口：左低右高的平行四边形（P5 反板正口径，四边斜率各不相同） */
const SUMMARY_SHAPE = 'polygon(7px 0, 100% 2px, calc(100% - 6px) 100%, 0 calc(100% - 3px))';

// ---- 来源筛选选项（筛选面板与已选 chip 共用） ----
const METHOD_FILTER_OPTIONS = [
  { key: 'all', label: '全部' },
  { key: 'local', label: '手动记录' },
  { key: 'todo', label: '任务完成' },
  { key: 'battle', label: '战斗奖励' },
] as const;

// ---- 列表卡强调条映射（§3.2）----
// 原卡片的 8 分支三元（边框/内联 rgba 底色/左强调条三套联动）收敛为单一映射：
// 类型判定（优先级沿用旧三元链原序）→ 完整 bg-* 字面量（Tailwind JIT 不识别拼接类名）。
// 色相沿用旧 accentColor 现状；卡底/边框不再随类型变化——统一走 ListCard 标准白卡，
// 顺带修掉审计指出的"内联 rgba 底色绕过暗色 token"。
type ActivityAccentKey =
  | 'achievement'      // 成就解锁
  | 'skill'            // 技能解锁
  | 'levelUp'          // 属性升级
  | 'shadowDefeat'     // Shadow 击破 / 战斗奖励
  | 'confidant'        // 同伴事件
  | 'weeklyGoal'       // 本周目标达成
  | 'callingCardClear' // 倒计时达成
  | 'bigdealClear'     // BIG DEAL 收官（收束卡）
  | 'todo'             // 任务完成
  | 'important'        // 手动标记重要
  | 'default';         // 普通记录

const ACTIVITY_ACCENT: Record<ActivityAccentKey, string> = {
  achievement: 'bg-amber-400',
  skill: 'bg-violet-400',
  levelUp: 'bg-orange-400',
  shadowDefeat: 'bg-red-500',
  confidant: 'bg-indigo-400',
  weeklyGoal: 'bg-emerald-500',
  callingCardClear: 'bg-primary',
  bigdealClear: 'bg-primary',
  todo: 'bg-sky-400',
  important: 'bg-amber-400',
  default: 'bg-gray-200 dark:bg-gray-700',
};

/** 收束卡时间线里的子步描述瘦身：去掉「完成小步: 」前缀与「（大事「X」第 i/n 步）」后缀 */
const stripStepDesc = (desc: string) =>
  desc.replace(/^完成小步[:：]\s*/, '').replace(/（大事「.*」第 \d+\/\d+ 步）$/, '');

/** 描述截断：ActionSheet 标题 / 删除确认文案用，防超长描述撑爆弹层 */
const truncateText = (text: string, max: number) =>
  text.length > max ? `${text.slice(0, max)}…` : text;

// ---- 小组件 ----
const ChevronDown = ({ open }: { open: boolean }) => (
  <motion.svg
    animate={{ rotate: open ? 180 : 0 }}
    transition={{ duration: 0.2 }}
    viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4 text-gray-400"
  >
    <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
  </motion.svg>
);

const PlusIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="w-6 h-6">
    <path d="M12 4.5v15m7.5-7.5h-15" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const FilterIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="w-4 h-4">
    <path d="M3 4.5h14.25M3 9h9.75M3 13.5h5.25m5.25-.75l2.25 2.25m0 0l2.25 2.25M15.75 15l2.25-2.25M15.75 15l2.25 2.25" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const CalendarIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="w-4 h-4">
    <rect x="3" y="4" width="18" height="18" rx="2" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M16 2v4M8 2v4M3 10h18" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

// ── 日历视图 ──────────────────────────────────────────────────────────────────
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const MONTH_EN = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const CAL_KEY = 'activities-calendar-open';

interface CalendarViewProps {
  activities: ReturnType<typeof useAppStore.getState>['activities'];
  /** 有截止日、还没归档的任务（第 31 批：月历上标出哪天有事要交） */
  deadlines?: Array<{ id: string; title: string; deadline: string; deadlineTime?: string }>;
  /** 外部受控的选中日期 key（YYYY-MM-DD） */
  selectedDay: string | null;
  onDaySelect: (day: string | null) => void;
}

const CalendarView = ({ activities, deadlines = [], selectedDay, onDaySelect }: CalendarViewProps) => {
  const today = new Date();
  const [viewYear, setViewYear]   = useState(today.getFullYear());
  const [viewMonth, setViewMonth] = useState(today.getMonth()); // 0-based
  const [primaryColor, setPrimaryColor] = useState('#3B82F6');

  // 从桌面组件点进来的那天可能不在正看着的这个月：翻过去（在格子里点选时本来就是这个月，等于没动）
  useEffect(() => {
    if (!selectedDay) return;
    const [y, m] = selectedDay.split('-').map(Number);
    setViewYear(y);
    setViewMonth(m - 1);
  }, [selectedDay]);

  useEffect(() => {
    const read = () => {
      const raw = getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim();
      if (raw) setPrimaryColor(raw);
    };
    read();
    const obs = new MutationObserver(read);
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => obs.disconnect();
  }, []);

  // build day→points map + important set for this month
  const { monthMap, importantSet } = useMemo(() => {
    const map = new Map<string, number>();
    const imp = new Set<string>();
    activities.forEach(a => {
      const d = new Date(a.date);
      if (d.getFullYear() === viewYear && d.getMonth() === viewMonth) {
        const key = toLocalDateKey(d);
        const pts = Object.values(a.pointsAwarded).reduce((s, v) => s + v, 0);
        map.set(key, (map.get(key) ?? 0) + pts);
        const isSpecial = a.important ||
          (a.levelUps && a.levelUps.length > 0) ||
          a.description.includes('成就解锁') ||
          a.description.includes('技能解锁');
        if (isSpecial) imp.add(key);
      }
    });
    return { monthMap: map, importantSet: imp };
  }, [activities, viewYear, viewMonth]);

  const maxPts = useMemo(() => Math.max(1, ...Array.from(monthMap.values())), [monthMap]);

  // build calendar grid
  const firstDay = new Date(viewYear, viewMonth, 1).getDay(); // 0=Sun
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const cells: (number | null)[] = [
    ...Array(firstDay).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const prevMonth = () => {
    if (viewMonth === 0) { setViewYear(y => y - 1); setViewMonth(11); }
    else setViewMonth(m => m - 1);
    onDaySelect(null);
  };
  const nextMonth = () => {
    if (viewMonth === 11) { setViewYear(y => y + 1); setViewMonth(0); }
    else setViewMonth(m => m + 1);
    onDaySelect(null);
  };

  const todayKey = toLocalDateKey(today);

  // year/month picker state
  const [showPicker, setShowPicker] = useState(false);
  const [pickerYear, setPickerYear] = useState(viewYear);
  const [pickerMonth, setPickerMonth] = useState(viewMonth);

  // important event dot visibility — persisted
  const [showImportant, setShowImportant] = useState<boolean>(() => {
    try { return localStorage.getItem('cal-show-important') !== '0'; } catch { return true; }
  });
  const toggleImportant = () => setShowImportant(prev => {
    const next = !prev;
    try { localStorage.setItem('cal-show-important', next ? '1' : '0'); } catch { /* ignore */ }
    return next;
  });
  // 任务截止日（第 31 批）：日期格底下一条主题色短横，有时刻的那天数字右下带个小钟；默认开，记在本机
  const [showDeadlines, setShowDeadlines] = useState<boolean>(() => {
    try { return localStorage.getItem('cal-show-deadlines') !== '0'; } catch { return true; }
  });
  const toggleDeadlines = () => setShowDeadlines(prev => {
    const next = !prev;
    try { localStorage.setItem('cal-show-deadlines', next ? '1' : '0'); } catch { /* ignore */ }
    return next;
  });
  const deadlinesByDay = useMemo(() => {
    const m = new Map<string, Array<{ id: string; title: string; deadlineTime?: string }>>();
    for (const t of deadlines) {
      const list = m.get(t.deadline) ?? [];
      list.push({ id: t.id, title: t.title, deadlineTime: t.deadlineTime });
      m.set(t.deadline, list);
    }
    for (const list of m.values()) list.sort((a, b) => (a.deadlineTime ?? '99:99').localeCompare(b.deadlineTime ?? '99:99'));
    return m;
  }, [deadlines]);
  const selectedDeadlines = selectedDay && showDeadlines ? (deadlinesByDay.get(selectedDay) ?? []) : [];
  const availableYears = useMemo(() => {
    const years = new Set(activities.map(a => new Date(a.date).getFullYear()));
    years.add(today.getFullYear());
    return Array.from(years).sort((a, b) => b - a);
  }, [activities]);

  const applyPicker = () => {
    setViewYear(pickerYear);
    setViewMonth(pickerMonth);
    onDaySelect(null);
    setShowPicker(false);
  };

  // activities for selected day
  const selectedActs = useMemo(() => {
    if (!selectedDay) return [];
    return activities.filter(a => {
      const k = toLocalDateKey(new Date(a.date));
      return k === selectedDay;
    });
  }, [activities, selectedDay]);

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      /* p5-body-sans：日历内的月份/星期/日期数字走黑体正文（用户口径） */
      className="overflow-hidden p5-body-sans"
    >
      <div className="rounded-2xl bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 shadow-sm overflow-hidden">
        {/* header: month nav */}
        <div className="flex items-center justify-between px-5 pt-4 pb-3">
          <motion.button
            whileTap={{ scale: 0.88 }}
            onClick={prevMonth}
            className="w-8 h-8 flex items-center justify-center rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300"
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
              <path fillRule="evenodd" d="M12.79 5.23a.75.75 0 01-.02 1.06L8.832 10l3.938 3.71a.75.75 0 11-1.04 1.08l-4.5-4.25a.75.75 0 010-1.08l4.5-4.25a.75.75 0 011.06.02z" clipRule="evenodd" />
            </svg>
          </motion.button>

          {/* clickable year/month title */}
          <motion.button
            whileTap={{ scale: 0.95 }}
            onClick={() => { setPickerYear(viewYear); setPickerMonth(viewMonth); setShowPicker(v => !v); }}
            className="text-center group"
          >
            <span className="text-[11px] font-bold tracking-widest text-gray-400 dark:text-gray-500 uppercase group-hover:text-primary transition-colors">
              {MONTH_EN[viewMonth]} {viewYear}
            </span>
            <div className="flex items-center justify-center gap-1 mt-0.5">
              <span className="font-black text-gray-900 dark:text-white text-xl leading-none">
                {viewYear}年{viewMonth + 1}月
              </span>
              <svg viewBox="0 0 20 20" fill="currentColor" className={`w-3.5 h-3.5 text-gray-400 transition-transform ${showPicker ? 'rotate-180' : ''}`}>
                <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
              </svg>
            </div>
          </motion.button>

          <motion.button
            whileTap={{ scale: 0.88 }}
            onClick={nextMonth}
            className="w-8 h-8 flex items-center justify-center rounded-xl bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-300"
          >
            <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
              <path fillRule="evenodd" d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z" clipRule="evenodd" />
            </svg>
          </motion.button>
        </div>

        {/* year/month picker panel */}
        <AnimatePresence>
          {showPicker && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden border-t border-gray-100 dark:border-gray-800"
            >
              <div className="px-5 pt-3 pb-1 flex items-center gap-3">
                <select
                  value={pickerYear}
                  onChange={e => setPickerYear(Number(e.target.value))}
                  className="flex-1 px-3 py-2 text-sm font-semibold border border-gray-200 dark:border-gray-700 rounded-xl dark:bg-gray-800 dark:text-white focus:outline-none focus:border-primary"
                >
                  {availableYears.map(y => (
                    <option key={y} value={y}>{y}年</option>
                  ))}
                </select>
                <select
                  value={pickerMonth}
                  onChange={e => setPickerMonth(Number(e.target.value))}
                  className="flex-1 px-3 py-2 text-sm font-semibold border border-gray-200 dark:border-gray-700 rounded-xl dark:bg-gray-800 dark:text-white focus:outline-none focus:border-primary"
                >
                  {Array.from({ length: 12 }, (_, i) => (
                    <option key={i} value={i}>{i + 1}月 · {MONTH_EN[i]}</option>
                  ))}
                </select>
                <motion.button
                  whileTap={{ scale: 0.93 }}
                  onClick={applyPicker}
                  className="px-4 py-2 bg-primary text-white text-sm font-semibold rounded-xl flex-shrink-0"
                >
                  跳转
                </motion.button>
              </div>
              {/* important event toggle */}
              <div className="px-5 pb-3 flex items-center justify-between">
                <span className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                  <span className="inline-block w-2 h-2 rounded-full bg-amber-400 flex-shrink-0" />
                  在日历上显示重要事件
                </span>
                {/* §3.2 统一开关：原 36×20 内联 style 开关收敛为 Toggle（on 色随制式统一为 primary） */}
                <Toggle
                  checked={showImportant}
                  onChange={toggleImportant}
                  aria-label="在日历上显示重要事件"
                />
              </div>
              <div className="px-5 pb-3 flex items-center justify-between">
                <span className="text-xs text-gray-500 dark:text-gray-400 flex items-center gap-1.5">
                  <span className="inline-block h-[3px] w-3 rounded-full flex-shrink-0" style={{ background: primaryColor }} />
                  显示任务截止日
                </span>
                <Toggle
                  checked={showDeadlines}
                  onChange={toggleDeadlines}
                  aria-label="在日历上显示任务截止日"
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* weekday labels */}
        <div className="grid grid-cols-7 px-3 mb-1">
          {WEEKDAYS.map((d, i) => (
            <div key={d} className={`text-center text-[10px] font-bold py-1 ${i === 0 || i === 6 ? 'text-rose-400 dark:text-rose-500' : 'text-gray-400 dark:text-gray-500'}`}>
              {d}
            </div>
          ))}
        </div>

        {/* day grid */}
        <div className="grid grid-cols-7 gap-y-1 px-3 pb-4">
          {cells.map((day, idx) => {
            if (day === null) return <div key={`empty-${idx}`} />;
            const key = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const pts = monthMap.get(key) ?? 0;
            const saturation = pts > 0 ? Math.min(1, 0.15 + (pts / maxPts) * 0.85) : 0;
            const isToday = key === todayKey;
            const isSelected = key === selectedDay;
            const isImportant = importantSet.has(key);
            const dueHere = showDeadlines ? (deadlinesByDay.get(key) ?? []) : [];
            const weekdayIdx = (firstDay + day - 1) % 7;
            const isWeekend = weekdayIdx === 0 || weekdayIdx === 6;

            return (
              <motion.button
                key={key}
                data-cal-day={key}
                whileTap={{ scale: 0.82 }}
                onClick={() => onDaySelect(selectedDay === key ? null : key)}
                className={`relative flex flex-col items-center justify-center rounded-xl py-2 transition-all ${
                  isSelected
                    ? 'bg-primary/15 dark:bg-primary/20'
                    : isToday
                    ? 'bg-primary/10 dark:bg-primary/15'
                    : ''
                }`}
              >
                {/* important event indicator — tiny amber dot top-right */}
                {isImportant && showImportant && (
                  <span className="absolute top-1 right-1.5 w-1.5 h-1.5 rounded-full bg-amber-400 z-10" />
                )}
                {/* 任务截止日（第 31 批）：格子底边一条主题色短横；有时刻的再带个小钟 */}
                {dueHere.length > 0 && (
                  <>
                    <span aria-hidden data-cal-deadline className="absolute bottom-0.5 left-1/2 h-[3px] w-4 -translate-x-1/2 rounded-full z-10" style={{ background: primaryColor }} />
                    {dueHere.some(d => d.deadlineTime) && (
                      <span aria-hidden className="absolute top-0.5 left-1 text-[8px] leading-none z-10">⏰</span>
                    )}
                  </>
                )}

                {/* date number */}
                <span className={`text-[15px] font-bold z-10 leading-none ${
                  isSelected || isToday
                    ? 'text-primary'
                    : isWeekend
                    ? 'text-rose-400 dark:text-rose-500'
                    : 'text-gray-700 dark:text-gray-300'
                }`}>
                  {day}
                </span>

                {/* fixed-height indicator slot: dot ↔ point count, no layout shift */}
                <span className="mt-1 flex items-center justify-center" style={{ height: '8px', width: '100%' }}>
                  <AnimatePresence mode="wait" initial={false}>
                    {isSelected && pts > 0 ? (
                      <motion.span
                        key="pts"
                        initial={{ opacity: 0, scale: 0.5 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.5 }}
                        transition={{ duration: 0.15 }}
                        className="text-[9px] font-bold tabular-nums leading-none"
                        style={{ color: primaryColor }}
                      >
                        +{pts}
                      </motion.span>
                    ) : pts > 0 ? (
                      <motion.span
                        key="dot"
                        initial={{ opacity: 0, scale: 0.5 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.5 }}
                        transition={{ duration: 0.15 }}
                        className="rounded-full"
                        style={{
                          width: `${Math.round(4 + saturation * 4)}px`,
                          height: `${Math.round(4 + saturation * 4)}px`,
                          background: primaryColor,
                          opacity: 0.35 + saturation * 0.65,
                          display: 'block',
                        }}
                      />
                    ) : (
                      <span key="empty" style={{ display: 'block', width: '4px', height: '4px' }} />
                    )}
                  </AnimatePresence>
                </span>
              </motion.button>
            );
          })}
        </div>

        {/* selected day activities */}
        <AnimatePresence>
          {selectedDay && selectedDeadlines.length > 0 && (
            <motion.div
              key="due"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden border-t border-gray-100 dark:border-gray-800"
              data-cal-due-list
            >
              <div className="px-4 pt-3 pb-1 space-y-1.5">
                <p className="text-[10px] font-bold tracking-widest uppercase text-gray-400 dark:text-gray-500">
                  {selectedDay.replace(/-/g, '/')} 到期的任务
                </p>
                {selectedDeadlines.map(d => (
                  <div key={d.id} className="flex items-center gap-2">
                    <span className="inline-block h-[3px] w-3 rounded-full flex-shrink-0" style={{ background: primaryColor }} />
                    <span className="text-xs font-semibold text-gray-800 dark:text-gray-200 flex-1 truncate">{d.title}</span>
                    {d.deadlineTime && <span className="text-[10px] font-bold tabular-nums flex-shrink-0" style={{ color: primaryColor }}>{d.deadlineTime}</span>}
                  </div>
                ))}
              </div>
            </motion.div>
          )}
          {selectedDay && selectedActs.length > 0 && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden border-t border-gray-100 dark:border-gray-800"
            >
              <div className="px-4 py-3 space-y-2 max-h-48 overflow-y-auto">
                <p className="text-[10px] font-bold tracking-widest uppercase text-gray-400 dark:text-gray-500 mb-1">
                  {selectedDay.replace(/-/g, '/')} 的记录
                </p>
                {selectedActs.map(a => {
                  const pts = Object.values(a.pointsAwarded).reduce((s, v) => s + v, 0);
                  return (
                    <div key={a.id} className="flex items-start gap-2">
                      <span className="text-[10px] text-gray-400 mt-0.5 flex-shrink-0 tabular-nums">
                        {new Date(a.date).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      <span className="text-xs text-gray-700 dark:text-gray-300 flex-1">{a.description}</span>
                      {pts > 0 && (
                        <span className="text-[10px] font-semibold text-primary flex-shrink-0">+{pts}</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </motion.div>
          )}
          {selectedDay && selectedActs.length === 0 && selectedDeadlines.length === 0 && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden border-t border-gray-100 dark:border-gray-800"
            >
              <p className="text-xs text-gray-400 dark:text-gray-500 text-center py-3">这天暂无记录</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
};

// ── 总结提醒逻辑 ──────────────────────────────────────────
/**
 * 红点口径（v2.7.0.6）：
 *   · 有新写好、还没看的总结（7 天内）→ 亮，意思是「可以查看了」；
 *   · 自动撰写关着时，周日 / 每月 1 号 / 12-31 仍按老规矩提醒去写，但当期已经写过就不亮；
 *   · 年度总结不自动写：12/24～1/7 这一年的还没写、入口也还没看过就亮（与自动撰写开关无关）；
 *     看过入口（开过总结弹层）就不再亮——以前只能靠归档一份年度总结消掉，没配 AI 服务的人会亮足两周；
 *   · 此前纯按日期亮一整天，写完了也不灭。
 */
function useSummaryReminder() {
  const summaries = useAppStore(s => s.summaries);
  const autoWrite = useAppStore(s => s.settings.summaryAutoWrite !== false);
  const today = new Date();
  const dow = today.getDay(); // 0=Sun, 6=Sat
  const dom = today.getDate();
  const month = today.getMonth() + 1;

  const isWeekEnd = dow === 0;
  const isMonthStart = dom === 1;
  const isYearEnd = month === 12 && dom === 31;
  const fresh = freshUnreadSummary(summaries);

  // 当期是否已经写过（周：本周一起；月：上个月）
  const weekStart = new Date(today); weekStart.setDate(today.getDate() - ((dow + 6) % 7));
  const weekKey = toLocalDateKey(weekStart);
  const lastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const lastMonthKey = toLocalDateKey(lastMonth);
  const weekWritten = summaries.some(x => summaryKindOf(x) === 'week' && x.startDate === weekKey);
  const monthWritten = summaries.some(x => summaryKindOf(x) === 'month' && x.startDate === (isYearEnd ? toLocalDateKey(new Date(today.getFullYear(), 11, 1)) : lastMonthKey));

  const showWeekDot = !autoWrite && isWeekEnd && !weekWritten;
  const showMonthDot = !autoWrite && (isMonthStart || isYearEnd) && !monthWritten;
  const annualYear = annualPromptYear(today);
  const showYearDot = annualYear !== null && !annualSummaryOf(summaries, annualYear) && !annualEntrySeen(annualYear);
  const showDot = !!fresh || showWeekDot || showMonthDot || showYearDot;
  const defaultPeriod: SummaryPeriod = (isMonthStart || isYearEnd) && !isWeekEnd ? 'month' : 'week';

  return { showDot, showWeekDot, showMonthDot, defaultPeriod };
}

// 行动页子视图（记录）：页头/页级转场由宿主 Actions.tsx 承担，本组件只渲染内容

/** 灯箱壳：订阅这条记录的图，图被删光就自动收起 */
function LightboxFor({ activityId, index, onIndexChange, onClose }: { activityId: string; index: number; onIndexChange: (i: number) => void; onClose: () => void }) {
  const images = useActivityImages(activityId);
  useEffect(() => { if (!images.length) onClose(); }, [images.length, onClose]);
  if (!images.length) return null;
  const safe = Math.min(index, images.length - 1);
  return <ImageLightbox images={images} index={safe} onIndexChange={onIndexChange} onClose={onClose} />;
}

// ── 记录配图（v2.7.0.6）：输入框内的附件小按钮 + 卡片缩略图行 ──────────────
/** 附件条上的小按钮：按频道换装（中性灰胶囊 / P3 斜切 / P4 奶油描边 / P5 黑条纸字） */
function AttachChip({ icon, label, onClick, disabled, active, seed = 31 }: {
  icon: string; label: string; onClick: () => void; disabled?: boolean; active?: boolean; seed?: number;
}) {
  const ch = useUiChannel();
  const base = 'inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-bold leading-none transition-transform active:scale-95 disabled:opacity-50';
  if (ch === 'p3') {
    return (
      <button type="button" onClick={onClick} disabled={disabled} className={`${base} px-3 py-1.5`}
        style={{ clipPath: slantClip(6), background: active ? 'var(--p3r-blue, #1b57ff)' : 'rgba(27,87,255,0.12)', color: active ? '#fff' : 'var(--p3r-ink, #0a1230)' }}>
        <span aria-hidden>{icon}</span>{label}
      </button>
    );
  }
  if (ch === 'p4') {
    return (
      <button type="button" onClick={onClick} disabled={disabled} className={`${base} rounded-full px-3 py-1.5`}
        style={{ background: active ? '#131313' : '#fff1a8', color: active ? '#fff1a8' : '#131313', border: '1.5px solid #131313' }}>
        <P4Sparkle size={10} color={active ? '#fff1a8' : '#131313'} /> {icon} {label}
      </button>
    );
  }
  if (ch === 'p5') {
    return (
      <button type="button" onClick={onClick} disabled={disabled} className={`${base} relative px-3 py-1.5`} style={{ fontFamily: P5_FONT }}>
        <span aria-hidden className="absolute inset-0" style={{ transform: 'translate(2px,2px)', background: active ? P5R.red : '#000', clipPath: roughSlant(seed, 10, 2) }} />
        <span aria-hidden className="absolute inset-0" style={{ background: active ? P5R.red : '#050505', clipPath: roughSlant(seed + 1, 10, 2) }} />
        <span className="relative" style={{ color: P5R.paper }}><span aria-hidden>{icon}</span> {label}</span>
      </button>
    );
  }
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`${base} rounded-full px-2.5 py-1.5 ${active ? 'bg-primary text-white' : 'bg-black/[0.06] text-gray-600 dark:bg-white/10 dark:text-gray-300'}`}>
      <span aria-hidden>{icon}</span>{label}
    </button>
  );
}

/** 缩略图外框：按频道换边 */
function thumbFrame(ch: ReturnType<typeof useUiChannel>, seed: number): { className: string; style?: React.CSSProperties } {
  if (ch === 'p3') return { className: '', style: { clipPath: slantClip(5) } };
  if (ch === 'p4') return { className: 'rounded-xl', style: { border: '1.5px solid #131313' } };
  if (ch === 'p5') return { className: '', style: { clipPath: roughSlant(seed, 8, 2), outline: '2px solid #050505', outlineOffset: -2 } };
  return { className: 'rounded-lg ring-1 ring-black/10 dark:ring-white/10' };
}

/** 卡片里的缩略图行（无图不渲染；点开灯箱；阻止冒泡免得触发卡片长按 / 点击） */
function ActivityThumbs({ activityId, onOpen }: { activityId: string; onOpen: (index: number) => void }) {
  const images = useActivityImages(activityId);
  const ch = useUiChannel();
  if (!images.length) return null;
  return (
    <div className="mt-2 flex gap-1.5" onPointerDown={e => e.stopPropagation()} onClick={e => e.stopPropagation()}>
      {images.map((im, i) => {
        const f = thumbFrame(ch, 40 + i * 7);
        return (
          <button
            key={im.id}
            type="button"
            onClick={() => onOpen(i)}
            aria-label={`查看图片 ${i + 1}`}
            className={`relative h-14 w-14 shrink-0 overflow-hidden bg-black/5 dark:bg-white/5 ${f.className}`}
            style={f.style}
          >
            <img src={im.thumbDataUrl} alt="" className="h-full w-full object-cover" draggable={false} loading="lazy" />
          </button>
        );
      })}
    </div>
  );
}

/**
 * 「9/27 周六」这类日期标签按天缓存（第 4 轮）：toLocaleDateString 一次约 0.05ms，
 * 搜索时每敲一个键都重分组几百条记录，攒起来就是十几毫秒的输入卡顿。
 */
const dayLabelCache = new Map<string, string>();
const dayLabelOf = (dayKey: string, date: Date): string => {
  let v = dayLabelCache.get(dayKey);
  if (!v) {
    v = date.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric', weekday: 'short' });
    if (dayLabelCache.size > 4000) dayLabelCache.clear();
    dayLabelCache.set(dayKey, v);
  }
  return v;
};

export const ActivitiesView = () => {
  // FAB 让位（第 22 批）：和任务子页同一套，参见 ui/useFabDodge
  const fabDodge = useFabDodge();
  const { activities, addActivity, settings, setModalBlocker, deleteActivity, deleteActivityRecordOnly, todos } = useAppStore(useShallow(s => ({ activities: s.activities, addActivity: s.addActivity, settings: s.settings, setModalBlocker: s.setModalBlocker, deleteActivity: s.deleteActivity, deleteActivityRecordOnly: s.deleteActivityRecordOnly, todos: s.todos })));
  // 月历的截止日层（第 31 批）：有截止日、还在清单里的任务
  const calendarDeadlines = useMemo(
    () => todos.filter(t => !!t.deadline && t.isActive && !t.archivedAt).map(t => ({ id: t.id, title: t.title, deadline: t.deadline!, deadlineTime: t.deadlineTime })),
    [todos],
  );
  const isP4 = useUiChannel() === 'p4';
  // P5R：红主题 FAB 换八角红块（p5-menu 稿「+」形制）
  const p5 = useUiChannel() === 'p5';

  // ---- 总结弹窗 ----
  const [showSummary, setShowSummary] = useState(false);
  // 别处（助手的「看总结」、通知点击）要求打开某份总结：接住请求，打开弹层直达那一份
  const openRequest = useSummaryOpenRequest(st => st.request);
  const [openSummaryId, setOpenSummaryId] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (!openRequest) return;
    const r = consumeOpenSummaryRequest();
    if (!r) return;
    setOpenSummaryId(r.summaryId);
    setShowSummary(true);
  }, [openRequest]);
  const { showDot, defaultPeriod: summaryDefaultPeriod } = useSummaryReminder();

  // ---- 涟漪反馈 ----
  const { spawn: spawnAnalyze, ripples: analyzeRipples } = useRipple();
  const { spawn: spawnSave, ripples: saveRipples } = useRipple();

  // ---- 输入状态 ----
  const [showInput, setShowInput] = useState(false);
  // 天气角标（第 31 批）：保存记录那一刻要有一份 30 分钟内的天气。以前只有首页天空角标会取，记录页从不取——
  // 冷启动先进首页再来记就有、从后台回来直接记就没有，体感「时有时无」。现在：进记录页、打开记录抽屉、回到前台都顺手取一次
  // （缓存新鲜 / 没配天气 / 正在退避时什么也不做）
  const weatherCfgKey = `${settings.weatherProvider ?? ''}|${settings.weatherApiHost ?? ''}|${settings.weatherCity?.lat ?? ''}|${settings.weatherCity?.lon ?? ''}|${settings.weatherApiKey ? 1 : 0}`;
  useEffect(() => {
    const warm = () => prefetchWeather(weatherConfigOf(useAppStore.getState().settings));
    warm();
    const onVis = () => { if (document.visibilityState === 'visible') warm(); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [weatherCfgKey]);
  useEffect(() => {
    if (showInput) prefetchWeather(weatherConfigOf(useAppStore.getState().settings));
  }, [showInput]);
  // P3R（蓝频道）：p3-modal-03 稿——字段/步进器经基座与通用件自动换装，此处只管按钮与节标
  const p3 = useUiChannel() === 'p3';
  const [description, setDescription] = useState('');

  // ── 记录配图（v2.7.0.6）：新建抽屉里的待存图 / 灯箱 / 管理抽屉 ──
  useEffect(() => { void loadActivityImageIndex(); }, []);
  const [pendingImages, setPendingImages] = useState<PreparedImage[]>([]);
  const [imgBusy, setImgBusy] = useState(false);
  const [imgHint, setImgHint] = useState<string | null>(null);
  const attachFileRef = useRef<HTMLInputElement | null>(null);
  /** 读图代打字之后，这张截图可以顺带附上（默认不附） */
  const [lastShot, setLastShot] = useState<PreparedImage | null>(null);
  const [lightbox, setLightbox] = useState<{ activityId: string; index: number } | null>(null);
  const [manageImagesId, setManageImagesId] = useState<string | null>(null);
  // 只取「在写 / 有草稿」：整份任务每写一个字都在变，以前这一页跟着一个字重画一遍，记录多了写信就卡（第 38 批 dd）
  const summaryRunning = useSummaryJobs(st => isSummaryJobRunning(st.job));
  const summaryHasDraft = useSummaryJobs(st => st.job?.status === 'done');
  // 草稿代际：保存 / 清空后 +1，还在处理中的图片回来时对不上就丢掉（否则会挂到下一条记录上）
  const imgGenRef = useRef(0);
  const resetImages = () => { imgGenRef.current++; setPendingImages([]); setLastShot(null); setImgHint(null); };
  const handleAttachFiles = async (files: File[]) => {
    if (!files.length || imgBusy) return;
    setImgBusy(true);
    setImgHint(null);
    const gen = imgGenRef.current;
    try {
      const room = MAX_IMAGES_PER_ACTIVITY - pendingImages.length;
      const take = files.slice(0, Math.max(0, room));
      const prepared: PreparedImage[] = [];
      for (const f of take) prepared.push(await prepareActivityImage(f));
      if (gen !== imgGenRef.current) return; // 处理期间已经保存 / 清空过：这批图不属于现在的草稿
      setPendingImages(prev => [...prev, ...prepared].slice(0, MAX_IMAGES_PER_ACTIVITY));
      if (files.length > take.length) setImgHint(`一条记录最多 ${MAX_IMAGES_PER_ACTIVITY} 张，多出的没有加`);
    } catch (e) {
      setImgHint(e instanceof Error ? e.message : '图片处理失败');
    } finally {
      setImgBusy(false);
    }
  };

  // ── 📷 战绩截图导入（FS3.4-③，走视觉档）：运动/学习/阅读 App 的截图 → 记录文本。
  // 读出 1 条直接回填输入框；多条列成 chips 逐条点选追加。给分仍走既有分析流。
  const shotVision = !!getVisionAIConfig(settings);
  const shotFileRef = useRef<HTMLInputElement | null>(null);
  const [shotBusy, setShotBusy] = useState(false);
  const [shotHint, setShotHint] = useState<string | null>(null);
  const [shotPicks, setShotPicks] = useState<ActivityIntakeItem[] | null>(null);
  const appendDescription = (text: string) =>
    setDescription(prev => (prev.trim() ? `${prev.trim()}；${text}` : text));
  const handleActivityShot = async (f: File) => {
    if (shotBusy) return;
    setShotBusy(true);
    setShotHint(null);
    setShotPicks(null);
    try {
      const raw = await readAsDataUrl(f);
      const dataUrl = await downscaleDataUrl(raw);
      // 顺手把这张截图压成配图规格：读出文字后可以一键「附上这张图」（草稿换代就不要了）
      const gen = imgGenRef.current;
      void prepareActivityImage(f).then(img => { if (gen === imgGenRef.current) setLastShot(img); }).catch(() => setLastShot(null));
      const items = await extractActivitiesFromImage(dataUrl, settings, settings.attributeNames);
      if (!items.length) {
        setShotHint('这张图里没读出能记的事，换一张试试');
      } else if (items.length === 1) {
        appendDescription(items[0].text);
        setShotHint('已填写，点「分析」配点');
      } else {
        setShotPicks(items);
      }
    } catch (e) {
      setShotHint(e instanceof Error ? e.message : '解析失败，稍后再试');
    } finally {
      setShotBusy(false);
    }
  };

  const [analyzedPoints, setAnalyzedPoints] = useState<Record<string, number> | null>(null);
  const [manualPoints, setManualPoints] = useState<Record<string, number>>({
    knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0
  });
  const [importantOnly, setImportantOnly] = useState(false);
  /** 本次记录挂到哪个愿望（PRD_V2.6 §1.3），undefined = 不挂 */
  const [wishMount, setWishMount] = useState<string | undefined>(undefined);

  // 首页「手机记到的」点了字：带着那一句来改（第 38 批 kk）。点数照它给的填好；这一条不给 AI，所以没有「AI 分析」
  const [fromHint, setFromHint] = useState<HealthHint | null>(null);
  const draftHint = useHealthDraft(s => s.hint);
  useEffect(() => {
    if (!draftHint) return;
    useHealthDraft.setState({ hint: null });
    setFromHint(draftHint); setDescription(draftHint.text);
    setAnalyzedPoints(draftHint.points); setManualPoints({ ...draftHint.points });
    setBackdateTarget(null); setAiError(null); setAiReason(null);
    setShowInput(true);
  }, [draftHint]);

  // ---- AI 二次分析 ----
  // analyzedPoints 非 null 时（说明已经做过本地关键词分析），按钮文案切到 "AI 分析"
  const [aiAnalyzing, setAiAnalyzing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiReason, setAiReason] = useState<string | null>(null);
  const aiAbortRef = useRef<AbortController | null>(null);

  // ---- 视图模式（localStorage 记忆，默认开启）----
  const [showCalendar, setShowCalendar] = useState<boolean>(() => {
    try {
      const v = localStorage.getItem(CAL_KEY);
      return v === null ? true : v === '1';
    } catch { return true; }
  });
  const toggleCalendar = () => setShowCalendar(prev => {
    const next = !prev;
    try { localStorage.setItem(CAL_KEY, next ? '1' : '0'); } catch { /* ignore */ }
    return next;
  });

  // ---- 筛选状态 ----
  const [filterAttributes, setFilterAttributes] = useState<string[]>([]); // empty = all
  const [filterYear, setFilterYear] = useState<string>('all');
  const [filterMonth, setFilterMonth] = useState<string>('all');
  const [showImportantOnly, setShowImportantOnly] = useState(false);
  const [filterMethod, setFilterMethod] = useState<string>('all');
  const [showFilters, setShowFilters] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // ---- 长按菜单 / 删除确认（§4.6 协议）----
  // 长按卡片（ListCard 内置 useLongPress：500ms 全站统一 + 位移容差）
  //   → ActionSheet 上下文菜单（z=50）
  //   → 「删除」→ ConfirmDialog（z=60，叠在其上）确认后才执行删除。
  const [menuActivityId, setMenuActivityId] = useState<string | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  // 分享到据点（第 7 轮 7b）：登录了、在组织里，菜单里才有这一项
  const [shareActivityId, setShareActivityId] = useState<string | null>(null);
  const [shareMounted, setShareMounted] = useState(false);
  const cloudSignedIn = useCloudStore(s => !!s.cloudUser);
  const inOrg = useCloudSocialStore(s => s.orgs.length > 0);

  // ---- 折叠状态（年/月）---- 日默认全开 ----
  const [openYears, setOpenYears] = useState<Record<string, boolean>>({});
  const [openMonths, setOpenMonths] = useState<Record<string, boolean>>({});

  // ---- 日历选中日期（提升状态，支持补录） ----
  const [calendarSelectedDay, setCalendarSelectedDay] = useState<string | null>(null);
  // ---- 补录目标日期（非今天的过去日期） ----
  const [backdateTarget, setBackdateTarget] = useState<string | null>(null);

  // ---- 保存成功弹窗 ----
  const [showSaveSuccess, setShowSaveSuccess] = useState(false);
  const [unlockHint, setUnlockHint] = useState<{ achievements: number; skills: number }>({ achievements: 0, skills: 0 });
  const [lastSavedImportant, setLastSavedImportant] = useState(false);
  const [lastSavedDescription, setLastSavedDescription] = useState('');
  const [lastSavedPoints, setLastSavedPoints] = useState<Record<string, number>>({});

  const todayKey = toLocalDateKey();
  const now2 = new Date();
  const yesterdayKey = toLocalDateKey(new Date(now2.getFullYear(), now2.getMonth(), now2.getDate() - 1));

  const availableYears = useMemo(() => {
    const years = new Set(activities.map(a => new Date(a.date).getFullYear()));
    return Array.from(years).sort((a, b) => b - a);
  }, [activities]);

  const availableMonths = useMemo(() => {
    if (filterYear === 'all') return [];
    const months = new Set(
      activities
        .filter(a => new Date(a.date).getFullYear() === parseInt(filterYear))
        .map(a => new Date(a.date).getMonth() + 1)
    );
    return Array.from(months).sort((a, b) => a - b);
  }, [activities, filterYear]);

  // 收束（TASKS_MERGE_PRD D4）：已收官大事的子步记录从列表隐藏（DB 保留），
  // 由对应收束卡（bigdeal_clear）展开时间线时按需展示
  const clearedDealIds = useMemo(
    () => new Set(activities.filter(a => a.category === 'bigdeal_clear' && a.bigDealId).map(a => a.bigDealId as string)),
    [activities],
  );
  /** 收束卡展开态（按 bigDealId 寻址） */
  const [expandedDeals, setExpandedDeals] = useState<Set<string>>(new Set());
  const toggleDealExpand = (id: string) =>
    setExpandedDeals(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const filteredActivities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activities.filter(activity => {
      if (activity.category === 'bigdeal_step' && activity.bigDealId && clearedDealIds.has(activity.bigDealId)) return false;
      const date = new Date(activity.date);
      if (filterAttributes.length > 0 && !filterAttributes.some(a => activity.pointsAwarded[a as AttributeId] > 0)) return false;
      if (filterYear !== 'all' && date.getFullYear() !== parseInt(filterYear)) return false;
      if (filterMonth !== 'all' && date.getMonth() + 1 !== parseInt(filterMonth)) return false;
      if (showImportantOnly) {
        const isImportant =
          (activity.levelUps && activity.levelUps.length > 0) ||
          activity.description.includes('成就解锁') ||
          activity.description.includes('技能解锁') ||
          activity.important;
        if (!isImportant) return false;
      }
      if (filterMethod !== 'all' && activity.method !== filterMethod) return false;
      if (q && !activity.description.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [activities, filterAttributes, filterYear, filterMonth, showImportantOnly, filterMethod, searchQuery, clearedDealIds]);

  const groupedActivities = useMemo(() => {
    const map = new Map<string, { year: number; months: Map<string, { month: number; days: Map<string, { dateLabel: string; dayKey: string; items: typeof activities }> }> }>();

    filteredActivities.forEach(activity => {
      const date = new Date(activity.date);
      const yearKey = `${date.getFullYear()}`;
      const monthKey = `${date.getFullYear()}-${date.getMonth() + 1}`;
      const dayKey = toLocalDateKey(date);
      const dateLabel = dayKey === todayKey ? '今天'
        : dayKey === yesterdayKey ? '昨天'
        : dayLabelOf(dayKey, date);

      if (!map.has(yearKey)) map.set(yearKey, { year: date.getFullYear(), months: new Map() });
      const yb = map.get(yearKey)!;
      if (!yb.months.has(monthKey)) yb.months.set(monthKey, { month: date.getMonth() + 1, days: new Map() });
      const mb = yb.months.get(monthKey)!;
      if (!mb.days.has(dayKey)) mb.days.set(dayKey, { dateLabel, dayKey, items: [] });
      mb.days.get(dayKey)!.items.push(activity);
    });

    return Array.from(map.entries())
      .sort((a, b) => parseInt(b[0]) - parseInt(a[0]))
      .map(([yearKey, yb]) => ({
        yearKey,
        year: yb.year,
        months: Array.from(yb.months.entries())
          .sort((a, b) => parseInt(b[0].split('-')[1]) - parseInt(a[0].split('-')[1]))
          .map(([monthKey, mb]) => ({
            monthKey,
            month: mb.month,
            days: Array.from(mb.days.entries())
              .sort((a, b) => b[0] > a[0] ? 1 : -1)
              .map(([, db]) => db)
          }))
      }));
  }, [filteredActivities, todayKey, yesterdayKey]);

  const analyzeActivity = () => {
    if (!description.trim()) return;
    const points = pointsByKeywords(description, settings.keywordRules);
    setAnalyzedPoints(points);
    setManualPoints(points);
    setAiError(null);
    setAiReason(null);
  };

  const analyzeWithAI = async () => {
    if (!description.trim()) return;
    if (aiAnalyzing) return;
    setAiAnalyzing(true);
    setAiError(null);
    aiAbortRef.current?.abort();
    const ctrl = new AbortController();
    aiAbortRef.current = ctrl;
    try {
      const { analyzeActivityAI } = await import('@/utils/activityAI');
      const { points, reason } = await analyzeActivityAI(
        description,
        settings.attributeNames,
        settings,
        ctrl.signal,
      );
      setManualPoints(points);
      setAnalyzedPoints(points);
      setAiReason(reason || null);
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return;
      setAiError(e instanceof Error ? e.message : String(e));
    } finally {
      setAiAnalyzing(false);
    }
  };

  const handleSave = async () => {
    if (!description.trim()) return;
    if (imgBusy) { setImgHint('图片还在处理，稍等一下再保存'); return; }
    setLastSavedDescription(description);
    setLastSavedPoints(manualPoints);
    setLastSavedImportant(importantOnly);
    // 补录：若选中了过去日期，将时间设为当天中午 12:00，避免时区偏移
    const backdateDate = backdateTarget
      ? new Date(`${backdateTarget}T12:00:00`)
      : undefined;
    const result = fromHint
      ? await acceptHint(fromHint, { text: description, points: manualPoints, important: importantOnly, wishId: wishMount })
      : await addActivity(description, manualPoints, 'local', {
        important: importantOnly,
        date: backdateDate,
        wishId: wishMount,
      });
    if (!result) return; // 连点了两下，前一下正在记
    if (pendingImages.length) {
      try { await addActivityImages(result.activityId, pendingImages); } catch (e) { console.warn('[activities] attach images failed', e); }
    }
    resetImages();
    setUnlockHint(result.unlockHints);
    setModalBlocker(true);
    setShowSaveSuccess(true);
    setDescription('');
    setAnalyzedPoints(null);
    setManualPoints({ knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0 });
    setImportantOnly(false);
    setWishMount(undefined);
    setShowInput(false);
    setBackdateTarget(null);
    setFromHint(null);
    setAiError(null);
    setAiReason(null);
  };

  // 原删除逻辑照搬：回档（收回点数）/ 仅删条目两条通路保持不变
  const handleDeleteAndRollback = async (id: string) => {
    await deleteActivity(id);
  };
  const handleDeleteRecordOnly = async (id: string) => {
    await deleteActivityRecordOnly(id);
  };
  const closeDeleteDialog = () => setDeleteTargetId(null);

  // 被长按 / 待删除记录的实体（ActionSheet 标题与确认文案需要描述全文）
  const menuActivity = menuActivityId ? activities.find(a => a.id === menuActivityId) : undefined;
  const deleteTarget = deleteTargetId ? activities.find(a => a.id === deleteTargetId) : undefined;
  const shareTarget = shareActivityId ? activities.find(a => a.id === shareActivityId) ?? null : null;

  // 判断某年某月是否默认展开：今年今月 or 包含今天/昨天
  const isYearOpen = (yearKey: string) => openYears[yearKey] !== false;
  // 「当年今日」跳过来（第 6 轮）：清掉筛选、展开那个月、滚到那一天，然后把跳转记号消掉
  const activitiesJumpDate = useAppStore(s => s.activitiesJumpDate);
  const setActivitiesJumpDate = useAppStore(s => s.setActivitiesJumpDate);
  useEffect(() => {
    if (!activitiesJumpDate) return;
    const [y, m] = activitiesJumpDate.split('-').map(Number);
    setFilterYear('all'); setFilterMonth('all'); setFilterMethod('all'); setShowImportantOnly(false); setSearchQuery('');
    setOpenMonths(prev => ({ ...prev, [`${y}-${m}`]: true }));
    const t = window.setTimeout(() => {
      document.querySelector(`[data-day-key="${activitiesJumpDate}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      setActivitiesJumpDate(null);
    }, 400);
    return () => window.clearTimeout(t);
  }, [activitiesJumpDate, setActivitiesJumpDate]);

  // 桌面「月历」组件上点了某一天（第 38 批 hh）：日历收着也打开这一次（不改「平时开不开」的记忆），选中那天
  const activitiesCalendarDay = useAppStore(s => s.activitiesCalendarDay);
  const setActivitiesCalendarDay = useAppStore(s => s.setActivitiesCalendarDay);
  const calendarBoxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!activitiesCalendarDay) return;
    setShowCalendar(true);
    setCalendarSelectedDay(activitiesCalendarDay);
    const t = window.setTimeout(() => {
      calendarBoxRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setActivitiesCalendarDay(null);
    }, 420);
    return () => window.clearTimeout(t);
  }, [activitiesCalendarDay, setActivitiesCalendarDay]);

  const isMonthOpen = (monthKey: string, hasToday: boolean) => {
    if (openMonths[monthKey] !== undefined) return openMonths[monthKey];
    return hasToday;
  };

  const hasActiveFilter = filterAttributes.length > 0 || filterYear !== 'all' || filterMonth !== 'all' || showImportantOnly || filterMethod !== 'all' || searchQuery.trim() !== '';

  // ── 滚动到底部：波浪动画 + 自动展开折叠月份 ────────────────────
  const [showBottomWave, setShowBottomWave] = useState(false);
  const bottomWaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didReachBottomRef = useRef(false);

  useEffect(() => {
    const handleScroll = () => {
      const scrolledToBottom =
        window.innerHeight + window.scrollY >= document.body.scrollHeight - 32;
      if (!scrolledToBottom) {
        didReachBottomRef.current = false;
        return;
      }
      if (didReachBottomRef.current) return; // already triggered this scroll session
      didReachBottomRef.current = true;
      setShowBottomWave(true);

      if (bottomWaveTimerRef.current) clearTimeout(bottomWaveTimerRef.current);
      bottomWaveTimerRef.current = setTimeout(() => {
        setShowBottomWave(false);
        // Find the first month group that is currently closed and open it
        for (const yg of groupedActivities) {
          if (!isYearOpen(yg.yearKey)) continue;
          for (const mg of yg.months) {
            const hasToday = mg.days.some(d => d.dayKey === todayKey || d.dayKey === yesterdayKey);
            if (!isMonthOpen(mg.monthKey, hasToday)) {
              setOpenMonths(prev => ({ ...prev, [mg.monthKey]: true }));
              return;
            }
          }
        }
      }, 1200);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (bottomWaveTimerRef.current) clearTimeout(bottomWaveTimerRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupedActivities, openYears, openMonths, todayKey, yesterdayKey]);

  return (
    // 子视图化：页级 motion 容器（opacity 进出场）移交宿主 Actions 的 tabpanel 包装层，
    // 自身退化为纯 div——若保留 exit 会拖长宿主 AnimatePresence mode="wait" 的 180ms 切换预算
    <div className="space-y-4 pb-28">
      {/* 总结弹窗 */}
      <SummaryModal
        isOpen={showSummary}
        onClose={() => { setShowSummary(false); setOpenSummaryId(undefined); }}
        defaultPeriod={summaryDefaultPeriod}
        openSummaryId={openSummaryId}
      />

      {/* 页头 + 搜索（PageTitle 移除：标题职责由宿主 Actions 的大字切换头承担；
          成长总结入口保留并维持右对齐位置） */}
      {/* p5-body-sans：记录页的选项按钮（成长总结 / 日历切换 / 筛选）走黑体正文，
          仅 P5 生效（见 index.css 同名规则），其他频道本就是黑体，无副作用 */}
      <div className="space-y-2.5 p5-body-sans">
        {/* 红点是 -top/-right 的负偏移，会探出按钮边界；行容器一旦被祖先裁掉边缘，
            蓝/粉下就"被切掉一半"，红频道因为偏移更大（-1.5）直接整颗不见。
            这里给行留出等量内边距，让红点始终落在**行的盒子内部**，不再靠边缘运气。 */}
        <div className="flex items-center justify-end pr-1.5 pt-1.5">
          {/* 总结入口按钮 */}
          <button
            onClick={() => setShowSummary(true)}
            className={
              p5
                ? 'relative flex items-center gap-1.5 px-3.5 py-1.5 text-[13px] font-black'
                : 'relative flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/5 dark:bg-white/10 text-gray-600 dark:text-gray-300 text-xs font-semibold hover:bg-primary/10 hover:text-primary transition-colors'
            }
            /* 字体不再内联圆体：记录页的选项按钮按用户口径走黑体正文，
               由外层 .p5-body-sans 继承（内联会盖过它） */
            style={p5 ? { color: P5R.ink } : undefined}
          >
            {/* P5：半透明底色在红频道读成「脏灰块」——换成纸白平行四边形 + 不等宽黑描边 */}
            {p5 && (
              <>
                <span aria-hidden className="absolute inset-0" style={{ transform: 'translate(3px,3px)', background: P5R.ink, clipPath: SUMMARY_SHAPE }} />
                <span aria-hidden className="absolute inset-0" style={{ background: P5R.ink, clipPath: SUMMARY_SHAPE }} />
                <span aria-hidden className="absolute inset-[2.5px]" style={{ background: P5R.paper, clipPath: SUMMARY_SHAPE }} />
              </>
            )}
            {p5 ? <P5Star size={13} fill={P5R.red} className="relative shrink-0" /> : <span>✨</span>}
            <span className="relative">{summaryRunning ? '总结书写中…' : summaryHasDraft ? '总结草稿' : '成长总结'}</span>
            {summaryRunning && (
              <motion.span
                aria-hidden
                animate={{ opacity: [0.3, 1, 0.3] }}
                transition={{ repeat: Infinity, duration: 1.4 }}
                className={p5 ? 'relative ml-0.5 h-2 w-2' : 'relative ml-0.5 h-2 w-2 rounded-full bg-primary'}
                style={p5 ? { background: P5R.red, clipPath: 'polygon(50% 0, 100% 50%, 50% 100%, 0 50%)' } : undefined}
              />
            )}
            {showDot && !summaryRunning && (
              <motion.span
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                className={p5 ? 'absolute -top-1.5 -right-1.5 h-3 w-3' : 'absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-red-500 shadow-sm'}
                style={p5 ? { background: P5R.red, clipPath: 'polygon(2px 0, 100% 1px, calc(100% - 2px) 100%, 0 calc(100% - 1px))', boxShadow: `0 0 0 2px ${P5R.ink}` } : undefined}
              />
            )}
          </button>
        </div>
        {/* 搜索框 */}
        <div className="relative">
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 dark:text-gray-500 pointer-events-none" viewBox="0 0 20 20" fill="currentColor">
            <path fillRule="evenodd" d="M9 3.5a5.5 5.5 0 100 11 5.5 5.5 0 000-11zM2 9a7 7 0 1112.452 4.391l3.328 3.329a.75.75 0 11-1.06 1.06l-3.329-3.328A7 7 0 012 9z" clipRule="evenodd" />
          </svg>
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="搜索记录内容…"
            className="w-full pl-9 pr-10 py-2.5 text-sm bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 rounded-xl focus:outline-none focus:border-primary dark:text-white placeholder-gray-400 dark:placeholder-gray-500 transition-colors"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
            >
              <svg viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
                <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
              </svg>
            </button>
          )}
        </div>

        {/* 筛选按钮行 */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* 日历切换 — 在筛选左侧 */}
          <button
            onClick={toggleCalendar}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              showCalendar
                ? 'bg-primary text-white'
                : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
            }`}
          >
            <CalendarIcon />
            日历
          </button>
          <button
            onClick={() => setShowFilters(v => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              showFilters || (hasActiveFilter && !searchQuery.trim())
                ? 'bg-primary text-white'
                : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
            }`}
          >
            <FilterIcon />
            筛选
            {hasActiveFilter && !searchQuery.trim() && <span className="ml-0.5 w-1.5 h-1.5 rounded-full bg-white/80 inline-block" />}
          </button>

          {/* Active filter chips */}
          {filterAttributes.map(a => (
            <span key={a} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs bg-primary/10 text-primary font-medium">
              {settings.attributeNames[a as AttributeId]}
              <button onClick={() => setFilterAttributes(prev => prev.filter(x => x !== a))} className="ml-0.5 opacity-60 hover:opacity-100">✕</button>
            </span>
          ))}
          {filterMethod !== 'all' && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs bg-primary/10 text-primary font-medium">
              {METHOD_FILTER_OPTIONS.find(o => o.key === filterMethod)?.label ?? filterMethod}
              <button onClick={() => setFilterMethod('all')} className="ml-0.5 opacity-60 hover:opacity-100">✕</button>
            </span>
          )}
          {filterYear !== 'all' && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs bg-primary/10 text-primary font-medium">
              {filterYear}年{filterMonth !== 'all' ? `${filterMonth}月` : ''}
              <button onClick={() => { setFilterYear('all'); setFilterMonth('all'); }} className="ml-0.5 opacity-60 hover:opacity-100">✕</button>
            </span>
          )}
          {showImportantOnly && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 font-medium">
              ⭐ 重要
              <button onClick={() => setShowImportantOnly(false)} className="ml-0.5 opacity-60 hover:opacity-100">✕</button>
            </span>
          )}
          {hasActiveFilter && (
            <button
              onClick={() => { setFilterAttributes([]); setFilterYear('all'); setFilterMonth('all'); setShowImportantOnly(false); setFilterMethod('all'); setSearchQuery(''); }}
              className="text-[11px] text-gray-400 dark:text-gray-500 hover:text-gray-600 dark:hover:text-gray-300 ml-auto"
            >
              清除全部
            </button>
          )}
        </div>
      </div>

      {/* 日历视图 */}
      <div ref={calendarBoxRef}>
        <AnimatePresence>
          {showCalendar && (
            <CalendarView
              activities={activities}
              deadlines={calendarDeadlines}
              selectedDay={calendarSelectedDay}
              onDaySelect={setCalendarSelectedDay}
            />
          )}
        </AnimatePresence>
      </div>

      {/* 筛选面板 */}
      <AnimatePresence>
        {showFilters && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="rounded-2xl bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 shadow-sm overflow-hidden">
              {/* 属性选择 — 多选胶囊 */}
              <div className="px-4 pt-4 pb-3 border-b border-gray-50 dark:border-gray-800">
                <p className="text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-2">属性（可多选）</p>
                <div className="flex gap-1.5 flex-wrap">
                  {Object.entries(settings.attributeNames).map(([key, label]) => {
                    const selected = filterAttributes.includes(key);
                    return (
                      <button
                        key={key}
                        onClick={() => setFilterAttributes(prev =>
                          selected ? prev.filter(x => x !== key) : [...prev, key]
                        )}
                        className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                          selected
                            ? 'bg-primary text-white'
                            : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                  {filterAttributes.length > 0 && (
                    <button
                      onClick={() => setFilterAttributes([])}
                      className="px-3 py-1 rounded-lg text-xs font-medium text-gray-400 dark:text-gray-500 bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 transition-colors"
                    >
                      清除
                    </button>
                  )}
                </div>
              </div>

              {/* 来源 */}
              <div className="px-4 py-3 border-b border-gray-50 dark:border-gray-800">
                <p className="text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-2">来源</p>
                <div className="flex gap-1.5">
                  {METHOD_FILTER_OPTIONS.map(({ key, label }) => (
                    <button
                      key={key}
                      onClick={() => setFilterMethod(key)}
                      className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                        filterMethod === key
                          ? 'bg-primary text-white'
                          : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 时间 */}
              <div className="px-4 py-3 border-b border-gray-50 dark:border-gray-800">
                <p className="text-[11px] font-semibold text-gray-400 dark:text-gray-500 uppercase tracking-wider mb-2">时间</p>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={filterYear}
                    onChange={(e) => { setFilterYear(e.target.value); setFilterMonth('all'); }}
                    className="px-3 py-1.5 text-xs border border-gray-200 dark:border-gray-700 rounded-lg dark:bg-gray-800 dark:text-white focus:outline-none focus:border-primary"
                  >
                    <option value="all">全部年份</option>
                    {availableYears.map(y => <option key={y} value={y}>{y}年</option>)}
                  </select>
                  <select
                    value={filterMonth}
                    onChange={(e) => setFilterMonth(e.target.value)}
                    disabled={filterYear === 'all'}
                    className="px-3 py-1.5 text-xs border border-gray-200 dark:border-gray-700 rounded-lg dark:bg-gray-800 dark:text-white focus:outline-none focus:border-primary disabled:opacity-40"
                  >
                    <option value="all">全部月份</option>
                    {availableMonths.map(m => <option key={m} value={m}>{m}月</option>)}
                  </select>
                </div>
              </div>

              {/* 重要 toggle */}
              <div className="px-4 py-3">
                <label className="flex items-center justify-between cursor-pointer">
                  <span className="text-sm text-gray-700 dark:text-gray-300 font-medium">仅显示重要记录</span>
                  {/* §3.2 统一开关：原 div 实现无语义无键盘 → Toggle（button role=switch，label 文字可代理激活） */}
                  <Toggle
                    checked={showImportantOnly}
                    onChange={setShowImportantOnly}
                    aria-label="仅显示重要记录"
                  />
                </label>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 记录列表 */}
      <div className="space-y-3">
        {filteredActivities.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 shadow-sm px-6">
            {/* §3.2 统一空状态：卡片容器保留、内部收敛为 EmptyState（垂直留白由其 py-10 提供）；
                文案不再指认 FAB 位置（"右下角 +"一类位置词随布局重排会说谎）；
                按是否有筛选给出不同主因——空≠没搜到 */}
            <EmptyState
              icon="📭"
              text={hasActiveFilter ? '没有符合条件的记录' : '还没有任何记录'}
              hint={hasActiveFilter ? '试试调整或清除筛选条件' : '随便记一件今天做过的事吧'}
            />
          </div>
        ) : (
          groupedActivities.map(yearGroup => {
            const yearOpen = isYearOpen(yearGroup.yearKey);
            const currentYear = new Date().getFullYear().toString();
            const isThisYear = yearGroup.yearKey === currentYear;
            return (
              <div key={yearGroup.yearKey}>
                {/* 年份标题（当有多年时才显示折叠按钮） */}
                {!isThisYear && (
                  <button
                    onClick={() => setOpenYears(prev => ({ ...prev, [yearGroup.yearKey]: !yearOpen }))}
                    className="flex items-center gap-2 mb-2 text-sm font-semibold text-gray-500 dark:text-gray-400 cursor-pointer"
                  >
                    <span>{yearGroup.year} 年</span>
                    <ChevronDown open={yearOpen} />
                  </button>
                )}

                <AnimatePresence initial={false}>
                  {yearOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="space-y-3 overflow-hidden"
                    >
                      {yearGroup.months.map(monthGroup => {
                        const hasToday = monthGroup.days.some(d => d.dayKey === todayKey || d.dayKey === yesterdayKey);
                        const monthOpen = isMonthOpen(monthGroup.monthKey, hasToday);

                        return (
                          <div key={monthGroup.monthKey}>
                            <button
                              onClick={() => setOpenMonths(prev => ({ ...prev, [monthGroup.monthKey]: !monthOpen }))}
                              className="flex items-center gap-2 mb-2 text-sm font-semibold text-gray-600 dark:text-gray-300 cursor-pointer"
                            >
                              <span>{monthGroup.month} 月</span>
                              <ChevronDown open={monthOpen} />
                            </button>

                            <AnimatePresence initial={false}>
                              {monthOpen && (
                                <motion.div
                                  initial={{ height: 0, opacity: 0 }}
                                  animate={{ height: 'auto', opacity: 1 }}
                                  exit={{ height: 0, opacity: 0 }}
                                  className="space-y-4 overflow-hidden"
                                >
                                  {monthGroup.days.map(dayGroup => (
                                    <div
                                      key={dayGroup.dayKey}
                                      data-day-key={dayGroup.dayKey}
                                      // content-visibility:auto 让浏览器在该日块滚出视口时跳过渲染/布局；
                                      // contain-intrinsic-size 给出占位尺寸，防止滚动条跳动。
                                      // 单月展开后含大量活动时，可显著降低首屏工作量（支持度：Chrome/Edge/Safari 17.2+；
                                      // 不支持的浏览器会忽略这两条属性，视觉与功能完全一致）。
                                      style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 220px' }}
                                    >
                                      {/* 日期标签 */}
                                      <div className={`text-xs font-semibold mb-2 px-1 ${
                                        dayGroup.dayKey === todayKey
                                          ? 'text-primary'
                                          : dayGroup.dayKey === yesterdayKey
                                          ? 'text-gray-500 dark:text-gray-400'
                                          : 'text-gray-400 dark:text-gray-500'
                                      }`}>
                                        {dayGroup.dateLabel}
                                      </div>

                                      <div className="space-y-2">
                                        {dayGroup.items.map((activity) => {
                                          const isAchievement = activity.category === 'achievement_unlock' || activity.description.includes('成就解锁');
                                          const isSkill = activity.category === 'skill_unlock' || activity.description.includes('技能解锁');
                                          const isLevelUp = !!(activity.levelUps && activity.levelUps.length > 0);
                                          const isImportant = activity.important;
                                          const isTodo = activity.method === 'todo';
                                          const isWeeklyGoal = activity.category === 'weekly_goal';
                                          const isShadowDefeat = activity.category === 'shadow_defeat' || activity.method === 'battle';
                                          const isConfidant = activity.category === 'confidant';
                                          // v2.1：倒计时达成（calling_card_clear）—— 用主题 primary 强调，
                                          // 表达"用户跨越的里程碑"，与 LevelUp / Achievement 同等重要的视觉权重
                                          const isCallingCardClear = activity.category === 'calling_card_clear';
                                          // BIG DEAL 收束卡：默认重要 + 可展开子步时间线（隐藏记录按需展示）
                                          const isBigDealClear = activity.category === 'bigdeal_clear' && !!activity.bigDealId;
                                          // 逆境试炼留下的记录（第 38 批 m）：带一段时长凭据，签上标一下来源、提前收工的注明
                                          const trial = trialOf(activity);

                                          // §3.2：原"边框/内联 rgba 底色/强调条"三套联动收敛为
                                          // accentKey → ACTIVITY_ACCENT 单次查表；类型优先级保持旧三元链原序
                                          const accentKey: ActivityAccentKey = isAchievement
                                            ? 'achievement'
                                            : isSkill
                                            ? 'skill'
                                            : isLevelUp
                                            ? 'levelUp'
                                            : isShadowDefeat
                                            ? 'shadowDefeat'
                                            : isConfidant
                                            ? 'confidant'
                                            : isWeeklyGoal
                                            ? 'weeklyGoal'
                                            : isCallingCardClear
                                            ? 'callingCardClear'
                                            : isBigDealClear
                                            ? 'bigdealClear'
                                            : isTodo
                                            ? 'todo'
                                            : isImportant
                                            ? 'important'
                                            : 'default';

                                          const hasPoints = Object.values(activity.pointsAwarded).some(v => v > 0);

                                          return (
                                            <ListCard
                                              key={activity.id}
                                              accent={ACTIVITY_ACCENT[accentKey]}
                                              onLongPress={() => {
                                                // §4.6 长按统一：ListCard 内置 useLongPress（500ms+位移容差）
                                                // 替换手写 620ms setTimeout；震感反馈沿用旧实现
                                                triggerLightHaptic();
                                                setMenuActivityId(activity.id);
                                              }}
                                            >
                                              {/* 描述 — 主角，最大字号 */}
                                              <p className={`text-[15px] font-medium leading-snug ${
                                                isAchievement || isSkill || isLevelUp
                                                  ? 'text-gray-900 dark:text-white'
                                                  : 'text-gray-800 dark:text-gray-100'
                                              }`}>
                                                {isBigDealClear && (
                                                  <span className="mr-1.5 inline-block translate-y-[-1px] rounded-full bg-primary/10 px-1.5 py-0.5 align-middle text-[9px] font-black uppercase text-primary">BIG DEAL</span>
                                                )}
                                                {/* 回归补记的标记（PRD_V2.6 §12）：这条是事后补上的，不是当天记的。
                                                    做得很轻——它是一条注脚，不是一枚差评。 */}
                                                {activity.backfilled && !activity.fromHealth && (
                                                  <span
                                                    title="事后补记"
                                                    className="mr-1.5 inline-block translate-y-[-1px] rounded px-1 py-0.5 align-middle text-[9px] font-black text-gray-400 ring-1 ring-gray-300 dark:text-gray-500 dark:ring-gray-600"
                                                  >
                                                    补
                                                  </span>
                                                )}
                                                {activity.description}
                                              </p>

                                              {/* 收束卡：子步时间线（点击展开；隐藏的 bigdeal_step 记录按需展示） */}
                                              {isBigDealClear && (() => {
                                                const dealId = activity.bigDealId!;
                                                const opened = expandedDeals.has(dealId);
                                                const steps = activities
                                                  .filter(a => a.category === 'bigdeal_step' && a.bigDealId === dealId)
                                                  .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
                                                return (
                                                  <div className="mt-2">
                                                    <button
                                                      type="button"
                                                      onPointerDown={(e) => e.stopPropagation()}
                                                      onClick={(e) => { e.stopPropagation(); toggleDealExpand(dealId); }}
                                                      className="flex items-center gap-1 text-[11px] font-bold text-primary"
                                                    >
                                                      子步时间线（{steps.length}）
                                                      <ChevronDown open={opened} />
                                                    </button>
                                                    <AnimatePresence initial={false}>
                                                      {opened && (
                                                        <motion.div
                                                          initial={{ height: 0, opacity: 0 }}
                                                          animate={{ height: 'auto', opacity: 1 }}
                                                          exit={{ height: 0, opacity: 0 }}
                                                          className="overflow-hidden"
                                                        >
                                                          <div className="mt-1.5 space-y-1 border-l-2 border-primary/20 pl-3">
                                                            {steps.map(s => (
                                                              <div key={s.id} className="flex items-baseline gap-2 text-[12px]">
                                                                <span aria-hidden className="text-primary">✓</span>
                                                                <span className="min-w-0 flex-1 truncate text-gray-600 dark:text-gray-300">{stripStepDesc(s.description)}</span>
                                                                <span className="shrink-0 tabular-nums text-[10px] text-gray-400 dark:text-gray-500">
                                                                  {new Date(s.date).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })} {new Date(s.date).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                                                                </span>
                                                              </div>
                                                            ))}
                                                            {steps.length === 0 && (
                                                              <div className="text-[11px] text-gray-400 dark:text-gray-500">子步记录已被单独清理</div>
                                                            )}
                                                          </div>
                                                        </motion.div>
                                                      )}
                                                    </AnimatePresence>
                                                  </div>
                                                );
                                              })()}

                                              {/* 记录配图（v2.7.0.6）：缩略图行，点开灯箱 */}
                                              <ActivityThumbs activityId={activity.id} onOpen={(i) => setLightbox({ activityId: activity.id, index: i })} />

                                              {/* 来源 / 特殊标签 + 点数 + 时间 —— 同一行：标签放在加点前面（以前标签单独起一行，
                                                  「✓ 任务」这类小签总是孤零零掉在卡片最底下）；放不下就自然折行 */}
                                              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5" data-activity-meta>
                                                {isConfidant && (
                                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300 bg-indigo-100/80 dark:bg-indigo-900/30 px-2 py-0.5 rounded-md">
                                                    ✧ 同伴
                                                  </span>
                                                )}
                                                {isShadowDefeat && (
                                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-700 dark:text-red-300 bg-red-100/80 dark:bg-red-900/30 px-2 py-0.5 rounded-md">
                                                    👁 Shadow击破{isImportant ? ' ★首杀' : ''}
                                                  </span>
                                                )}
                                                {isTodo && (
                                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 dark:text-sky-300 bg-sky-100/80 dark:bg-sky-900/30 px-2 py-0.5 rounded-md">
                                                    ✓ 任务
                                                  </span>
                                                )}
                                                {/* 第 38 批 kk：由手机的步数 / 运动记下的（数步数的任务已经有「任务」了） */}
                                                {activity.fromHealth && !isTodo && (
                                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-700 dark:text-teal-300 bg-teal-100/80 dark:bg-teal-900/30 px-2 py-0.5 rounded-md">
                                                    👟 手机记的
                                                  </span>
                                                )}
                                                {trial && (
                                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300 bg-rose-100/80 dark:bg-rose-900/30 px-2 py-0.5 rounded-md" data-testid="trial-badge">
                                                    ⏳ 试炼{trial.passed ? '' : ' · 提前收工'}
                                                  </span>
                                                )}
                                                {isWeeklyGoal && (
                                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-100/80 dark:bg-emerald-900/30 px-2 py-0.5 rounded-md">
                                                    🏆 本周目标
                                                  </span>
                                                )}
                                                {isLevelUp && activity.levelUps?.map((lu, idx) => (
                                                  <span key={idx} className="inline-flex items-center gap-1 text-[11px] font-semibold text-orange-600 dark:text-orange-300 bg-orange-100/80 dark:bg-orange-900/30 px-2 py-0.5 rounded-md">
                                                    🎉 {settings.attributeNames[lu.attribute]} {lu.fromLevel}→{lu.toLevel}
                                                  </span>
                                                ))}
                                                {isSkill && (
                                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-600 dark:text-violet-300 bg-violet-100/80 dark:bg-violet-900/30 px-2 py-0.5 rounded-md">
                                                    ✨ 技能解锁
                                                  </span>
                                                )}
                                                {isAchievement && (
                                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-100/80 dark:bg-amber-900/30 px-2 py-0.5 rounded-md">
                                                    🏆 成就解锁
                                                  </span>
                                                )}
                                                {isCallingCardClear && (
                                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-md text-primary bg-primary/15">
                                                    ✦ 倒计时
                                                  </span>
                                                )}
                                                {hasPoints && Object.entries(activity.pointsAwarded).map(([attr, pts]) =>
                                                  pts > 0 ? (
                                                    <span key={attr} className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-primary/10 text-primary dark:bg-primary/20 tabular-nums">
                                                      {settings.attributeNames[attr as AttributeId]} +{pts}
                                                    </span>
                                                  ) : null
                                                )}
                                                <span className="text-[11px] text-gray-400 dark:text-gray-500 tabular-nums ml-auto">
                                                  {/* 记录时的天气（第 6 轮，只在本机有） */}
                                                  {activity.weather?.icon && (
                                                    <span className="mr-1 not-italic" title={activity.weather.text ?? ''} aria-label={activity.weather.text ?? '天气'}>
                                                      {weatherEmoji(activity.weather.icon as WeatherIcon)}
                                                    </span>
                                                  )}
                                                  {new Date(activity.date).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}
                                                </span>
                                              </div>
                                            </ListCard>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  ))}
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        );
                      })}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })
        )}
      </div>

      {/* FAB 悬浮按钮：选中过去七天内日期时变为"补"录模式 */}
      {(() => {
        const sevenDaysAgo = (() => {
          const d = new Date();
          d.setDate(d.getDate() - 7);
          return toLocalDateKey(d);
        })();
        const isPastDaySelected =
          showCalendar &&
          calendarSelectedDay !== null &&
          calendarSelectedDay < todayKey &&
          calendarSelectedDay >= sevenDaysAgo;
        return (
          /* 让位壳（第 22 批）：fixed 定位放外壳上；记录卡的钮打 data-fab-avoid 后同样会让 */
          <div ref={fabDodge.ref} style={fabDodge.style} className="fixed bottom-[calc(6rem+var(--bottom-nav-safe-height,0px)+var(--trial-strip-h,0px))] right-5 wide:bottom-[calc(2rem+var(--app-safe-bottom,0px)+var(--trial-float-h,0px))] wide:right-8 z-40">
          <motion.button
            whileHover={{ scale: 1.08 }}
            whileTap={{ scale: 0.92 }}
            onClick={() => {
              triggerNavFeedback();
              if (isPastDaySelected) {
                setBackdateTarget(calendarSelectedDay);
              } else {
                setBackdateTarget(null);
              }
              setShowInput(true);
            }}
            aria-label={isPastDaySelected ? '补录历史记录' : '添加记录'}
            // 制式统一（rounded-2xl → rounded-full）：与任务子页 FAB 同款圆形 bg-primary，
            // 子页切换时 FAB 静止视觉不跳变；双态（+/补记）行为与位置保持原样
            className={`relative flex items-center justify-center cursor-pointer transition-colors ${
              isP4 && !isPastDaySelected
                ? 'h-16 w-16 text-white' // p4-redraw：蓝色四角星 FAB（与任务子页一致）
                : p5
                  ? 'h-16 w-16 text-white' // p5-redraw：纸边黑影五角星（红 / 补录橙）
                  : `w-14 h-14 text-white rounded-full shadow-lg ${
                      isPastDaySelected ? 'bg-amber-500 shadow-amber-500/30' : 'bg-primary shadow-primary/30'
                    }`
            }`}
          >
            {isP4 && !isPastDaySelected && (
              <P4Sparkle
                size={64}
                color="var(--ui-accent)"
                className="absolute inset-0"
                style={{ filter: 'drop-shadow(0 3px 0 rgba(19,19,19,0.3))' }}
              />
            )}
            {p5 && <P5StarFab face={isPastDaySelected ? '#e08a00' : '#c00008'} seed={6} />}
            {isPastDaySelected ? (
              <span className="relative text-xl font-black leading-none">补</span>
            ) : (
              <span className="relative"><PlusIcon /></span>
            )}
          </motion.button>
          </div>
        );
      })()}

      {/* 输入抽屉：原 backdrop+sheet 手写兄弟节点 → SheetModal 基座
          （portal 到 body、内置 AnimatePresence/焦点陷阱/ESC/安卓返回键；FAB 仍是唯一触发入口） */}
      <SheetModal
        isOpen={showInput}
        onClose={() => { setShowInput(false); setAnalyzedPoints(null); setBackdateTarget(null); if (fromHint) { setFromHint(null); setDescription(''); } resetImages(); }}
        position="bottom"
        title={backdateTarget ? '补录历史记录' : '记录一件事'}
        footer={
          // 主操作区入 footer 槽（内容滚动时恒在视口内）；
          // "分析关键词→才出现保存"的门控逻辑本次保持原样（审计另案）
          analyzedPoints ? (
            <div className="flex items-center justify-between">
              <label className={`flex items-center gap-2 text-sm cursor-pointer ${p3 ? 'font-black text-[#0a1230]' : 'text-gray-700 dark:text-gray-300'}`}>
                <input
                  type="checkbox"
                  checked={importantOnly}
                  onChange={(e) => setImportantOnly(e.target.checked)}
                  className="w-4 h-4 text-primary rounded"
                />
                ⭐ 这很重要
              </label>
              {p3 ? (
                <SlantButton tone="primary" magentaCorner onClick={() => handleSave()} className="px-8" ariaLabel="保存记录">
                  保存记录
                </SlantButton>
              ) : (
              <motion.button
                whileTap={{ scale: 0.96 }}
                onClick={(e) => { spawnSave(e); handleSave(); }}
                className="relative overflow-hidden px-6 py-2.5 bg-primary text-white rounded-xl text-sm font-semibold shadow-sm shadow-primary/20 cursor-pointer"
              >
                {saveRipples}
                保存
              </motion.button>
              )}
            </div>
          ) : undefined
        }
      >
        {backdateTarget && (
          <p className="text-xs text-amber-600 dark:text-amber-400 -mt-1 mb-3 flex items-center gap-1">
            <span>📅</span>
            <span>记录日期：{backdateTarget.replace(/-/g, '/')}</span>
          </p>
        )}
        {fromHint && (
          <p className="text-xs text-gray-500 dark:text-gray-400 -mt-1 mb-3" data-testid="from-hint">
            {fromHint.day === todayKey ? '' : `记在${dayWord(fromHint.day, new Date())}。`}手机记的，助手看不到这一条{fromHint.todo ? `。单独记，不勾「${fromHint.todo.title}」` : ''}
          </p>
        )}

        {/* 输入框：附件小按钮做进框内最下方（v2.7.0.6，用户口径：视觉统一；虚线大按钮退役） */}
        <div className="relative">
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="描述你刚才做了什么..."
            className="with-toolbar w-full px-4 pt-3 pb-11 text-sm border border-gray-200 dark:border-gray-700 rounded-2xl focus:outline-none focus:border-primary dark:bg-gray-800 dark:text-white resize-none"
            rows={4}
            autoFocus
          />
          <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 flex items-center gap-1.5">
            <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
              {/* 📷 读图代打字（配了视觉档才出现）：Keep/背单词/读书 App 的战绩截图直接转记录文本 */}
              {shotVision && (
                <AttachChip icon="📷" label={shotBusy ? '正在读图…' : '读图填字'} disabled={shotBusy} onClick={() => shotFileRef.current?.click()} seed={31} />
              )}
              <AttachChip
                icon="🖼"
                label={imgBusy ? '处理中…' : pendingImages.length ? `已附 ${pendingImages.length} 张` : '附一张图'}
                active={pendingImages.length > 0}
                disabled={imgBusy || pendingImages.length >= MAX_IMAGES_PER_ACTIVITY}
                onClick={() => attachFileRef.current?.click()}
                seed={57}
              />
            </div>
          </div>
        </div>
        <input
          ref={attachFileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          // 先把文件拷出来再清 value：Chromium 的 FileList 是活的，清 value 会把它原地清空（网页端选了图却什么都没附上）
          onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; void handleAttachFiles(files); }}
        />
        {shotVision && (
          <input
            ref={shotFileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void handleActivityShot(f);
            }}
          />
        )}

        {/* 待存的配图：小缩略图 + 移除；保存时随记录落库 */}
        {(pendingImages.length > 0 || imgHint) && (
          <div className="mt-2">
            {pendingImages.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {pendingImages.map((im, i) => (
                  <div key={i} className="relative h-14 w-14 overflow-hidden rounded-lg ring-1 ring-black/10 dark:ring-white/10">
                    <img src={im.thumbDataUrl} alt="" className="h-full w-full object-cover" draggable={false} />
                    <button
                      type="button"
                      aria-label="移除这张图"
                      onClick={() => setPendingImages(prev => prev.filter((_, j) => j !== i))}
                      className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-[11px] leading-none text-white"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
            {imgHint && <p className="mt-1 text-[11px] text-gray-400 dark:text-gray-500">{imgHint}</p>}
          </div>
        )}

        {shotVision && (
          <div className="mt-2">
            {shotHint && <p className="text-[11px] text-gray-400 dark:text-gray-500">{shotHint}</p>}
            {lastShot && pendingImages.length < MAX_IMAGES_PER_ACTIVITY && !pendingImages.includes(lastShot) && (
              <button
                type="button"
                onClick={() => { setPendingImages(prev => [...prev, lastShot].slice(0, MAX_IMAGES_PER_ACTIVITY)); }}
                className="mt-1 rounded-full bg-black/[0.06] px-2.5 py-1 text-[11px] font-bold text-gray-600 dark:bg-white/10 dark:text-gray-300"
              >
                ＋ 把这张截图也附上
              </button>
            )}
            {shotPicks && (
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {shotPicks.map((it, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      appendDescription(it.text);
                      setShotPicks(picks => {
                        const rest = (picks ?? []).filter((_, j) => j !== i);
                        return rest.length ? rest : null;
                      });
                    }}
                    className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary"
                  >
                    ＋ {it.text}{it.attribute ? ` · ${settings.attributeNames[it.attribute]}` : ''}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/*
          ── 分析按钮：双形态 ─────────────────────────────────────
          1) 首次点击 → "分析关键词"：本地 keywordRules 命中规则，立即生效
          2) 之后 → "AI 分析"：把同一段描述交给 AI 给出五维评分，覆写 调整点数
          AI 失败 / 描述太短时按钮仍可重复点（错误提示在下面单独显示）。
        */}
        {fromHint ? null : !analyzedPoints ? (
          p5 ? (
            /* p5-modal-03 稿：黑长条 + 白字 + 右端灰星，黑硬影错位 */
            <motion.button
              whileTap={{ x: 2, y: 3 }}
              onClick={() => analyzeActivity()}
              disabled={!description.trim()}
              aria-label="分析关键词"
              className="relative mt-4 block w-full cursor-pointer py-3 text-[16px] font-black tracking-wider text-white disabled:cursor-not-allowed"
              style={{ fontFamily: P5_FONT }}
            >
              {/* 禁用态走纯灰面，不用透明度表达状态（用户铁律） */}
              <span aria-hidden className="absolute inset-0" style={{ transform: 'translate(4px,5px)', background: '#000000', clipPath: roughSlant(451, 14, 3) }} />
              <span aria-hidden className="absolute inset-0" style={{ background: P5R.paper, clipPath: roughSlant(451, 14, 3) }} />
              <span aria-hidden className="absolute inset-[3px]" style={{ background: description.trim() ? '#050505' : '#6b6862', clipPath: roughSlant(452, 13, 2.5) }} />
              <span className="relative">分析关键词</span>
              <svg viewBox="0 0 100 100" className="pointer-events-none absolute -right-2 -top-3 h-12 w-12" aria-hidden>
                <polygon points={starPts(50, 50, 48)} fill="#9b9791" stroke={P5R.paper} strokeWidth="6" strokeLinejoin="miter" />
              </svg>
            </motion.button>
          ) : p3 ? (
            <div className="mt-4 flex justify-center">
              <SlantButton tone="primary" disabled={!description.trim()} onClick={() => analyzeActivity()} className="px-12 text-[17px]" ariaLabel="分析关键词">
                分析关键词
              </SlantButton>
            </div>
          ) : (
          <motion.button
            whileTap={{ scale: 0.97 }}
            onClick={(e) => { spawnAnalyze(e); analyzeActivity(); }}
            disabled={!description.trim()}
            className="relative overflow-hidden w-full mt-3 bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300 py-2.5 rounded-xl text-sm font-medium disabled:opacity-40 cursor-pointer"
          >
            {analyzeRipples}
            分析关键词
          </motion.button>
          )
        ) : (
          p3 ? (
            <div className="mt-4 flex justify-center">
              <SlantButton tone="soft" disabled={!description.trim() || aiAnalyzing} onClick={() => void analyzeWithAI()} className="px-12 text-[16px]" ariaLabel="AI 分析">
                {aiAnalyzing ? '⋯ AI 思考中' : '✦ AI 分析'}
              </SlantButton>
            </div>
          ) : (
          <motion.button
            whileTap={{ scale: 0.97 }}
            onClick={(e) => { spawnAnalyze(e); void analyzeWithAI(); }}
            disabled={!description.trim() || aiAnalyzing}
            className="relative overflow-hidden w-full mt-3 bg-gradient-to-r from-primary/15 to-purple-500/15 text-primary dark:text-primary border border-primary/30 py-2.5 rounded-xl text-sm font-semibold disabled:opacity-40 cursor-pointer"
          >
            {analyzeRipples}
            {aiAnalyzing ? '⋯ AI 思考中' : '✦ AI 分析'}
          </motion.button>
          )
        )}

        {/* AI 错误 / 解释提示 */}
        {aiError && (
          <div className="mt-2 text-xs text-red-500 dark:text-red-400 bg-red-50 dark:bg-red-900/20 px-3 py-2 rounded-lg">
            AI 分析失败：{aiError}
          </div>
        )}
        {!aiError && aiReason && (
          <div className="mt-2 text-[11px] text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800/50 px-3 py-2 rounded-lg leading-relaxed">
            <span className="text-primary font-semibold mr-1">AI:</span>
            {aiReason}
          </div>
        )}

        {analyzedPoints && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 space-y-3"
          >
            {/* 挂到愿望（PRD_V2.6 §1.3）：放在加点确认之后、保存之前——
                此时用户已经确认"这件事值多少"，正是接着回答"它属于哪个远期目标"的位置 */}
            <WishMountPicker value={wishMount} onChange={setWishMount} />
            {p3 ? (
              <SectionMark marker="tri" title={fromHint ? '调整点数' : '关键词分析'} className="pb-1" />
            ) : (
              <p className="text-xs text-gray-500 dark:text-gray-400 font-medium">调整点数</p>
            )}
            {Object.entries(manualPoints).map(([attr, pts]) => (
              <div key={attr} className="flex items-center justify-between">
                <span className={p3 ? 'text-sm font-black text-[#0a1230]' : 'text-sm text-gray-700 dark:text-gray-300'}>
                  {settings.attributeNames[attr as AttributeId]}
                </span>
                {/* §3.2 统一步进器：0–5 区间沿用原 adjustPoints 的夹紧限制 */}
                <Stepper
                  value={pts}
                  min={0}
                  max={5}
                  onChange={(v) => setManualPoints(prev => ({ ...prev, [attr]: v }))}
                  aria-label={`${settings.attributeNames[attr as AttributeId]}点数`}
                />
              </div>
            ))}
          </motion.div>
        )}
      </SheetModal>

      {/* 弹窗 */}
      <SaveSuccessModal
        isOpen={showSaveSuccess}
        onClose={() => { setShowSaveSuccess(false); setModalBlocker(false); }}
        description={lastSavedDescription}
        pointsAwarded={lastSavedPoints}
        unlockHint={unlockHint}
        tone={lastSavedImportant ? 'important' : 'default'}
      />

      {/*
        ── 长按 → 菜单 → 删除确认（§4.6 协议统一）─────────────────
        旧"两段式删除弹窗"（confirm→choose 状态机）整体移除，改为：
        ActionSheet（z=50）唤出上下文菜单 → ConfirmDialog（z=60）单屏确认。
        三按钮 [取消][仅删除条目][删除并回档] 完整保留旧弹窗的两种删除语义，
        "回档 = 收回该记录获得的点数"的提示并入 description。
      */}
      {/* 记录配图：灯箱 / 管理抽屉（v2.7.0.6） */}
      {lightbox && (
        <LightboxFor
          activityId={lightbox.activityId}
          index={lightbox.index}
          onIndexChange={(i) => setLightbox(l => (l ? { ...l, index: i } : l))}
          onClose={() => setLightbox(null)}
        />
      )}
      <ActivityImagesSheet
        activityId={manageImagesId}
        title={manageImagesId ? `图片 · ${truncateText(activities.find(a => a.id === manageImagesId)?.description ?? '', 16)}` : undefined}
        onClose={() => setManageImagesId(null)}
      />
      <ActionSheet
        isOpen={menuActivityId !== null}
        onClose={() => setMenuActivityId(null)}
        title={menuActivity ? truncateText(menuActivity.description, 24) : undefined}
        actions={[
          ...(cloudSignedIn && inOrg && menuActivity && canShareActivity(menuActivity)
            ? [{
                label: '分享到据点',
                icon: <span aria-hidden className="text-sm leading-none">📣</span>,
                onClick: () => { setShareMounted(true); setShareActivityId(menuActivityId); },
              }]
            : []),
          {
            label: '图片',
            icon: <span aria-hidden className="text-sm leading-none">🖼</span>,
            onClick: () => setManageImagesId(menuActivityId),
          },
          {
            label: '删除',
            icon: <TrashIcon className="w-4 h-4" />,
            tone: 'danger',
            // 闭包里的 menuActivityId 取自菜单尚在打开的那次渲染；
            // ActionSheet 内部先 onClose 再调本回调，state 置空不影响本次取值
            onClick: () => setDeleteTargetId(menuActivityId),
          },
        ]}
      />
      {shareMounted && (
        <Suspense fallback={null}>
          <ShareToOrgSheet activity={shareTarget} onClose={() => setShareActivityId(null)} />
        </Suspense>
      )}
      <ConfirmDialog
        isOpen={deleteTargetId !== null}
        tone="danger"
        title="确认删除这条记录？"
        description={
          deleteTarget
            ? `「${truncateText(deleteTarget.description, 40)}」\n「删除并回档」会${deleteTarget.category === 'countercurrent' ? '把扣掉的点数还回来' : '同时收回这条记录获得的点数'}；「仅删除条目」只移除记录本身。`
            : undefined
        }
        actions={[
          // 铁律：取消恒在左、危险操作恒在右
          { label: '取消', onClick: closeDeleteDialog },
          {
            label: '仅删除条目',
            onClick: () => {
              const id = deleteTargetId;
              // 先关弹窗再删：删除后实体即从列表消失，避免退场动画期间文案闪空
              closeDeleteDialog();
              if (id) void handleDeleteRecordOnly(id);
            },
          },
          {
            label: '删除并回档',
            tone: 'danger',
            onClick: () => {
              const id = deleteTargetId;
              closeDeleteDialog();
              if (id) void handleDeleteAndRollback(id);
            },
          },
        ]}
        // actions 模式下不渲染默认双按钮，以下两个回调仅满足必填 props，
        // 并兜底 backdrop / ESC / 安卓返回三条关闭通道
        onConfirm={closeDeleteDialog}
        onCancel={closeDeleteDialog}
      />

      {/* 滚动到底部的波浪反馈 */}
      <AnimatePresence>
        {showBottomWave && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed bottom-[calc(5rem+var(--bottom-nav-safe-height,0px)+var(--trial-strip-h,0px))] wide:bottom-[calc(1rem+var(--app-safe-bottom,0px))] left-0 right-0 flex justify-center pointer-events-none z-30"
          >
            <div className="relative flex items-center justify-center">
              {[0, 1, 2].map(i => (
                <motion.div
                  key={i}
                  initial={{ scale: 0.4, opacity: 0.7 }}
                  animate={{ scale: 2.4, opacity: 0 }}
                  transition={{ duration: 1.0, delay: i * 0.22, ease: 'easeOut' }}
                  className="absolute w-12 h-12 rounded-full border-2 border-primary"
                />
              ))}
              <motion.div
                initial={{ scale: 0 }}
                animate={{ scale: [0, 1.2, 1] }}
                transition={{ duration: 0.35, ease: 'easeOut' }}
                className="w-8 h-8 rounded-full bg-primary/20 border border-primary/40 flex items-center justify-center"
              >
                <motion.span
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.2 }}
                  className="text-xs text-primary font-bold"
                >↓</motion.span>
              </motion.div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
