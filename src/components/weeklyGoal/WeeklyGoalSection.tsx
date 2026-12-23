import { motion } from 'motion/react';
import { useState } from 'react';
import { useAppStore } from '@/store';
import { AttributeId, WeeklyGoal, WeeklyGoalItem } from '@/types';
import { useLongPress } from '@/utils/useLongPress';
import { useUiChannel } from '@/ui/useUiChannel';
import { P4Flower, P4Sparkle } from '@/ui/p4Kit';
import { roughQuad, P5Star } from '@/components/p5r/kit';
import { ActionSheet } from '@/components/ActionSheet';
import { copyText } from '@/i18n/core';
import { v4 as uuidv4 } from 'uuid';
import { getCurrentWeekRange, makeDefaultItem, PRESET_GOAL_TYPES } from './weeklyGoalShared';
import { GoalSetupForm } from './GoalSetupForm';
import { CelebrationModal } from './CelebrationModal';
import { ClaimedModal } from '@/components/cheer/shows';

/** 还没设目标时的入口：各频道一个长相，点了都是开那张表单 */
const SetGoalButton = ({ onClick }: { onClick: () => void }) => {
  const channel = useUiChannel();
  // P4（p4-actions-reference-v2）：奶油有机长条 + 左侧大黄花 + 双橙星夹文案
  if (channel === 'p4') {
    return (
      <motion.button
        whileTap={{ scale: 0.98 }}
        onClick={onClick}
        className="relative w-full overflow-hidden py-7 text-center"
        style={{ background: 'var(--ui-paper)', borderRadius: '48px 40px 44px 52px / 44px 52px 40px 48px' }}
      >
        <P4Flower size={64} color="var(--ui-bg)" className="absolute left-5 top-1/2 -mt-8" />
        <span className="relative inline-flex items-center gap-2 text-[14px] font-black text-[#131313]">
          <P4Sparkle size={13} color="var(--p4-orange, #f9a11b)" />
          设定本周目标
          <P4Sparkle size={13} color="var(--p4-orange, #f9a11b)" />
        </span>
      </motion.button>
    );
  }
  // P5：黑舞台上不能用灰虚线（等于隐身）——纸面撕边条 + 红星 + 黑字
  if (channel === 'p5') {
    return (
      <motion.button
        whileTap={{ x: 2, y: 3 }}
        onClick={onClick}
        className="relative w-full cursor-pointer py-5 text-center"
      >
        <span aria-hidden className="pointer-events-none absolute inset-0" style={{ transform: 'translate(4px,5px)', background: '#000000', clipPath: roughQuad(391, 8) }} />
        <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: '#050505', clipPath: roughQuad(392, 7) }} />
        <span aria-hidden className="pointer-events-none absolute inset-[3px]" style={{ background: 'var(--p5-paper, #f0e9df)', clipPath: roughQuad(393, 5) }} />
        <span className="relative inline-flex items-center gap-2 text-[15px] font-black" style={{ color: '#050505' }}>
          <P5Star size={16} fill="var(--p5-red, #c00008)" />
          设定本周目标
          <P5Star size={16} fill="var(--p5-red, #c00008)" />
        </span>
      </motion.button>
    );
  }
  return (
    <motion.button
      whileTap={{ scale: 0.98 }}
      onClick={onClick}
      className="w-full rounded-2xl border-2 border-dashed border-gray-200 dark:border-gray-700 py-5 text-center text-sm text-gray-400 dark:text-gray-500 hover:border-primary hover:text-primary transition-colors"
    >
      + 设定本周目标
    </motion.button>
  );
};

// ── 本周目标组件 ──────────────────────────────────────────
export const WeeklyGoalSection = ({
  settings, attributes, weeklyGoals,
  saveWeeklyGoal, deleteWeeklyGoal, completeWeeklyGoal, getWeeklyGoalProgress,
}: {
  settings: ReturnType<typeof useAppStore.getState>['settings'];
  attributes: ReturnType<typeof useAppStore.getState>['attributes'];
  weeklyGoals: WeeklyGoal[];
  saveWeeklyGoal: (g: WeeklyGoal) => Promise<void>;
  deleteWeeklyGoal: (id: string) => Promise<void>;
  completeWeeklyGoal: (id: string, attr: AttributeId) => Promise<void>;
  getWeeklyGoalProgress: (g: WeeklyGoal) => WeeklyGoalItem[];
}) => {
  const { weekStart, weekEnd } = getCurrentWeekRange();
  const currentGoal = weeklyGoals.find(g => g.weekStart === weekStart && g.weekEnd === weekEnd);

  // 设目标的表单：新建和修改共用一张（有没有本周目标决定是哪种）
  const [showForm, setShowForm] = useState(false);

  // completion modals
  const [showComplete, setShowComplete] = useState(false);
  // claimed confirmation (shown after successful reward claim)
  const [showClaimed, setShowClaimed] = useState<{ attrName: string; pts: number } | null>(null);

  // long-press state
  const [showEditMenu, setShowEditMenu] = useState(false);
  const { pressing, bindings: pressBindings } = useLongPress(() => setShowEditMenu(true));

  const handleCreate = async (items: WeeklyGoalItem[], reward: string) => {
    const goal: WeeklyGoal = {
      id: uuidv4(),
      weekStart,
      weekEnd,
      goals: items,
      reward,
      completed: false,
      createdAt: new Date(),
    };
    await saveWeeklyGoal(goal);
    setShowForm(false);
  };

  const handleEdit = async (items: WeeklyGoalItem[], reward: string) => {
    if (!currentGoal) return;
    const updated: WeeklyGoal = { ...currentGoal, goals: items, reward };
    await saveWeeklyGoal(updated);
    setShowForm(false);
  };

  const handleReset = async () => {
    if (currentGoal) await deleteWeeklyGoal(currentGoal.id);
  };

  const handleComplete = async (attr: AttributeId) => {
    if (!currentGoal) return;
    // Compute reward pts to show in the claimed modal (mirror store logic)
    const rewardAttr = attributes.find(a => a.id === attr);
    const pts = (rewardAttr && rewardAttr.level >= 3) ? 7 : 5;
    const attrName = settings.attributeNames[attr] || attr;
    await completeWeeklyGoal(currentGoal.id, attr);
    setShowComplete(false);
    setShowClaimed({ attrName, pts });
  };

  // Progress
  const progressItems = currentGoal ? getWeeklyGoalProgress(currentGoal) : [];
  const allMet = currentGoal && !currentGoal.completed && progressItems.length > 0 && progressItems.every(g => g.current >= g.target);

  const goalLabel = (g: WeeklyGoalItem) => {
    const attrName = g.attribute ? (settings.attributeNames[g.attribute as keyof typeof settings.attributeNames] || g.attribute) : '';
    switch (g.type) {
      case 'activity_count': return `完成 ${g.target} 次${attrName}活动`;
      case 'todo_count': return `完成 ${g.target} 次任务`;
      case 'attr_points': return `获得 ${g.target} 点${attrName}`;
      case 'total_points': return `获得 ${g.target} 点总点数`;
      case 'focus_minutes': return `专注 ${g.target} 分钟`;
    }
  };

  // ── Render ──
  // Goal exists — show progress
  const rewardAttr = currentGoal?.completed && currentGoal.rewardAttribute
    ? (settings.attributeNames[currentGoal.rewardAttribute as keyof typeof settings.attributeNames] || currentGoal.rewardAttribute)
    : null;

  return (
    <>
      {currentGoal ? (
        <motion.div
          animate={{ scale: pressing ? 0.97 : 1 }}
          transition={{ duration: 0.15 }}
          className={`rounded-2xl bg-white dark:bg-gray-900 border shadow-sm overflow-hidden select-none cursor-default ${
            currentGoal.completed
              ? 'border-emerald-300/70 dark:border-emerald-700/70'
              : allMet
              ? 'border-amber-300/80 dark:border-amber-600/70'
              : 'border-gray-200/80 dark:border-gray-700/80'
          }`}
          {...pressBindings}
        >
          <div className="flex items-center justify-between px-5 pt-4 pb-2">
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-gray-900 dark:text-white text-sm">本周目标</h3>
              {currentGoal.completed && (
                <span className="text-[10px] bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 px-2 py-0.5 rounded-full font-medium">已完成</span>
              )}
            </div>
            <span className="text-[10px] text-gray-400 dark:text-gray-500">{weekStart} ~ {weekEnd}</span>
          </div>
          <div className="px-5 pb-4 space-y-2.5">
            {progressItems.map((g, idx) => {
              const pct = Math.min(100, g.target > 0 ? (g.current / g.target) * 100 : 0);
              const done = g.current >= g.target;
              return (
                <div key={idx}>
                  <div className="flex items-center justify-between mb-1">
                    <span className={`text-xs ${done ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-gray-600 dark:text-gray-400'}`}>
                      {done ? '✓ ' : ''}{goalLabel(g)}
                    </span>
                    <span className="text-xs tabular-nums text-gray-400 dark:text-gray-500">{g.current}/{g.target}</span>
                  </div>
                  <div className="h-1.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${done ? 'bg-emerald-500' : 'bg-primary'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
            {currentGoal.reward && (
              <p className="text-[11px] text-gray-400 dark:text-gray-500 pt-1">
                🎁 奖励：{currentGoal.reward}
              </p>
            )}
            {currentGoal.completed && rewardAttr && (
              <p className="text-xs text-emerald-600 dark:text-emerald-400 font-medium pt-1">
                ✨ 已获得 {rewardAttr} +{currentGoal.rewardPoints}
              </p>
            )}
            {allMet && !currentGoal.completed && (
              <motion.button
                whileTap={{ scale: 0.97 }}
                onPointerDown={e => e.stopPropagation()}
                onClick={() => setShowComplete(true)}
                className="w-full mt-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white text-sm font-semibold shadow-md shadow-amber-500/20"
              >
                🎉 目标达成！领取奖励
              </motion.button>
            )}
            {pressing && (
              <p className="text-[10px] text-gray-400 dark:text-gray-500 pt-0.5">
                {currentGoal.completed ? '松手删除记录…' : '松手打开菜单…'}
              </p>
            )}
          </div>
        </motion.div>
      ) : (
        <SetGoalButton onClick={() => setShowForm(true)} />
      )}

      {/* 表单和菜单一直挂着：存下、删掉的那一刻「有没有目标」就变了，跟着卡片一起卸载就没有退场 */}
      <GoalSetupForm
        isOpen={showForm}
        initialItems={currentGoal ? currentGoal.goals : PRESET_GOAL_TYPES.map(makeDefaultItem)}
        initialReward={currentGoal?.reward || ''}
        weekStart={weekStart}
        weekEnd={weekEnd}
        settings={settings}
        onConfirm={currentGoal ? handleEdit : handleCreate}
        onCancel={() => setShowForm(false)}
      />
      <ActionSheet
        isOpen={showEditMenu}
        onClose={() => setShowEditMenu(false)}
        title="本周目标"
        actions={[
          ...(currentGoal?.completed ? [] : [{ label: copyText('修改选项'), onClick: () => setShowForm(true) }]),
          { label: copyText(currentGoal?.completed ? '删除本周目标记录' : '重置本周目标'), tone: 'danger', onClick: handleReset },
        ]}
      />

      {/* 庆祝完成弹窗 */}
      <CelebrationModal
        isOpen={showComplete}
        onClose={() => setShowComplete(false)}
        settings={settings}
        attributes={attributes}
        onConfirm={handleComplete}
      />

      {/* 奖励已领取确认动画 */}
      <ClaimedModal
        data={showClaimed}
        onClose={() => setShowClaimed(null)}
      />
    </>
  );
};
