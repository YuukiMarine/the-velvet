/**
 * 「行动」页最上面那块：本周目标 ⇄ 倒计时。点标签换，手指左右划也换。
 */
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { CallingCardSection } from '@/components/callingCard/CallingCardSection';
import { PaneHead, PaneTabs } from '@/components/todo/PaneHead';
import { copyTable, copyText, useCopyVersion } from '@/i18n/core';
import { useAppStore } from '@/store';
import { AttributeId, WeeklyGoal, WeeklyGoalItem } from '@/types';
import { useUiChannel } from '@/ui/useUiChannel';
import { WeeklyGoalSection } from './WeeklyGoalSection';

type GoalPanel = 'weekly' | 'countdown';

type GoalDeckProps = {
  settings: ReturnType<typeof useAppStore.getState>['settings'];
  attributes: ReturnType<typeof useAppStore.getState>['attributes'];
  weeklyGoals: WeeklyGoal[];
  saveWeeklyGoal: (g: WeeklyGoal) => Promise<void>;
  deleteWeeklyGoal: (id: string) => Promise<void>;
  completeWeeklyGoal: (id: string, attr: AttributeId) => Promise<void>;
  getWeeklyGoalProgress: (g: WeeklyGoal) => WeeklyGoalItem[];
};

const TABS = copyTable({ weekly: '本周目标', countdown: '倒计时' });
const KEY = 'velvet:todos-goal-panel';

/** 首页那条宣告卡点过来时会留个话：直接开倒计时那一面 */
const firstPanel = (): GoalPanel => {
  try {
    if (sessionStorage.getItem(KEY) !== 'countdown') return 'weekly';
    sessionStorage.removeItem(KEY);
    return 'countdown';
  } catch { return 'weekly'; }
};

const slide = {
  enter: (way: number) => ({ opacity: 0, x: way * 26 }),
  center: { opacity: 1, x: 0 },
  exit: (way: number) => ({ opacity: 0, x: way * -26 }),
};

export const GoalDeck = (props: GoalDeckProps) => {
  const channel = useUiChannel(), neutral = channel === 'neutral';
  const [panel, setPanel] = useState<GoalPanel>(firstPanel);
  const way = panel === 'countdown' ? 1 : -1;
  useCopyVersion();

  useEffect(() => {
    const open = () => setPanel('countdown');
    window.addEventListener('velvet:open-calling-card-panel', open);
    return () => window.removeEventListener('velvet:open-calling-card-panel', open);
  }, []);

  // 左右划换面。以前整块能拖着走，手指点里面的小按钮时稍微一偏就被当成拖拽、点击被吃掉；
  // 现在只看抬手时划了多远，不跟手，点击不受影响。
  const from = useRef<{ x: number; y: number } | null>(null);
  const down = useCallback((e: PointerEvent) => { from.current = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY }; }, []);
  const up = useCallback((e: PointerEvent) => {
    const a = from.current;
    from.current = null;
    if (!a) return;
    const dx = e.clientX - a.x;
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(e.clientY - a.y) * 1.6) setPanel(dx < 0 ? 'countdown' : 'weekly');
  }, []);

  return (
    <section id="calling-card-section" aria-label="目标" className={neutral ? 'overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900' : 'relative'}>
      <PaneHead title={copyText('目标')} side={<PaneTabs label="看哪一面" value={panel} onPick={setPanel} items={(['weekly', 'countdown'] as const).map((id) => ({ id, label: copyText(TABS[id]) }))} />} />
      <div className={`touch-pan-y ${neutral ? 'px-3 pb-3' : ''}`} onPointerDown={down} onPointerUp={up} onPointerCancel={() => { from.current = null; }}>
        <AnimatePresence mode="wait" custom={way} initial={false}>
          <motion.div key={panel} custom={way} variants={slide} initial="enter" animate="center" exit="exit" transition={{ duration: 0.14, ease: 'easeOut' }}>
            {panel === 'weekly' ? <WeeklyGoalSection {...props} /> : <CallingCardSection />}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
};
