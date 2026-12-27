/**
 * 「行动」页最上面那块：本周目标 ⇄ 倒计时。点标签换，手指左右划也换。
 */
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { CallingCardSection } from '@/components/callingCard/CallingCardSection';
import { PaneHead, PaneTabs } from '@/components/todo/PaneHead';
import { copyTable, copyText, useCopyVersion } from '@/i18n/core';
import { useAppStore } from '@/store';
import { AttributeId, WeeklyGoal, WeeklyGoalItem } from '@/types';
import { useShellChannel } from '@/ui/useUiChannel';
import { useFlick } from '@/utils/useFlick';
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
  const neutral = useShellChannel() === 'neutral';
  const [panel, setPanel] = useState<GoalPanel>(firstPanel);
  const way = panel === 'countdown' ? 1 : -1;
  useCopyVersion();

  useEffect(() => {
    // 这一面早就挂着时走这里：留的话一并收掉，不然下次挂上来又会翻到倒计时
    const open = () => { firstPanel(); setPanel('countdown'); };
    window.addEventListener('velvet:open-calling-card-panel', open);
    return () => window.removeEventListener('velvet:open-calling-card-panel', open);
  }, []);

  // 以前整块能拖着走，手指点里面的小按钮时稍微一偏就被当成拖拽、点击被吃掉；现在只看抬手时划了多远
  const flick = useFlick((step) => setPanel(step > 0 ? 'countdown' : 'weekly'));

  return (
    <section id="calling-card-section" aria-label="目标" className={neutral ? 'overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900' : 'relative'}>
      <PaneHead title={copyText('目标')} side={<PaneTabs label="看哪一面" value={panel} onPick={setPanel} items={(['weekly', 'countdown'] as const).map((id) => ({ id, label: copyText(TABS[id]) }))} />} />
      <div className={`touch-pan-y ${neutral ? 'px-3 pb-3' : ''}`} {...flick}>
        <AnimatePresence mode="wait" custom={way} initial={false}>
          <motion.div key={panel} custom={way} variants={slide} initial="enter" animate="center" exit="exit" transition={{ duration: 0.14, ease: 'easeOut' }}>
            {panel === 'weekly' ? <WeeklyGoalSection {...props} /> : <CallingCardSection />}
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
};
