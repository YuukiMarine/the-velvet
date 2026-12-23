import { useState } from 'react';
import type { ReactNode } from 'react';
import { useAppStore } from '@/store';
import { AttributeId, WeeklyGoal, WeeklyGoalItem, WeeklyGoalType } from '@/types';
import { ActionSheet } from '@/components/ActionSheet';
import { BoardIcon, HourglassIcon } from '@/components/icons';
import { QuestCap, QuestEmpty, QuestList, QuestRow, QuestStar } from '@/components/todo/QuestRow';
import { copyText, t, useCopyVersion } from '@/i18n/core';
import type { CopyKey } from '@/i18n/zh-CN';
import { v4 as uuidv4 } from 'uuid';
import { getCurrentWeekRange, makeDefaultItem, PRESET_GOAL_TYPES } from './weeklyGoalShared';
import { GoalSetupForm } from './GoalSetupForm';
import { CelebrationModal } from './CelebrationModal';
import { ClaimedModal } from '@/components/cheer/shows';

/** 不看属性的目标，行首画什么、叫什么 */
const PLAIN: Partial<Record<WeeklyGoalType, { icon: ReactNode; name: CopyKey }>> = {
  todo_count: { icon: <BoardIcon className="qr-mark-icon" />, name: 'goal.week.todo' },
  total_points: { icon: <QuestStar />, name: 'goal.week.point' },
  focus_minutes: { icon: <HourglassIcon className="qr-mark-icon" />, name: 'goal.week.focus' },
};
const GOAL_TEXT: Record<WeeklyGoalType, CopyKey> = { activity_count: 'goal.week.do.activity', todo_count: 'goal.week.do.todo', attr_points: 'goal.week.do.attr', total_points: 'goal.week.do.total', focus_minutes: 'goal.week.do.focus' };
const day = (key: string) => key.slice(5).replace('-', '/');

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

  const [showEditMenu, setShowEditMenu] = useState(false);
  useCopyVersion();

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

  const nameOf = (id?: string) => (id ? settings.attributeNames[id as AttributeId] || id : '');
  const goalLabel = (g: WeeklyGoalItem) => t(GOAL_TEXT[g.type], { n: g.target, attr: nameOf(g.attribute) });
  const won = currentGoal?.completed && currentGoal.rewardAttribute ? nameOf(currentGoal.rewardAttribute) : '';
  const openMenu = () => setShowEditMenu(true);

  return (
    <>
      <QuestList ghost={t('goal.week.word')} ratio={progressItems.length ? progressItems.filter((g) => g.current >= g.target).length / progressItems.length : undefined}>
        {!currentGoal && <QuestEmpty text={t('goal.week.set')} action={t('goal.week.why')} onTap={() => setShowForm(true)} />}
        {currentGoal && <QuestCap key="range">{`${day(weekStart)} – ${day(weekEnd)}`}{currentGoal.reward ? ` · ${t('goal.week.reward', { what: currentGoal.reward })}` : ''}</QuestCap>}
        {progressItems.map((g, i) => {
          const met = currentGoal!.completed || g.current >= g.target, plain = PLAIN[g.type];
          return <QuestRow key={`${g.type}${g.attribute ?? ''}`} i={i} attr={g.attribute} glyph={plain?.icon} name={plain ? t(plain.name) : nameOf(g.attribute)} title={goalLabel(g)} state={met ? 'done' : 'open'} count={Math.min(g.current, g.target)} target={g.target} onTap={openMenu} onHold={openMenu} />;
        })}
        {won && <QuestCap key="won">{t('goal.week.won', { attr: won, n: currentGoal!.rewardPoints ?? 0 })}</QuestCap>}
      </QuestList>
      {allMet && <div className="vf-page mt-3"><button type="button" className="w-full rounded-xl bg-primary py-3 font-bold text-white" onClick={() => setShowComplete(true)}>目标达成，领取奖励</button></div>}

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
