/**
 * 试炼界面共用的说法和数据（第 38 批 v）：现在是哪张皮、能拿几点怎么说、有哪些事可以挑。
 */
import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, toLocalDateKey } from '@/store';
import type { AttributeId } from '@/types';
import { useUiChannel } from '@/ui/useUiChannel';
import type { UIChannel } from '@/ui/channel';
import { TRIAL_ATTRS, TRIAL_UNIT_MIN, fmtMinutes, previewReward, targetOf, trialDayTotals, type TrialDayTotals, type TrialRun, type TrialTarget } from '@/utils/trial';
import { currentAdversity, type TrialResult } from '@/utils/trialRun';
import { recentTrialLabels, trialCounts } from '@/utils/trialReport';

export type Skin = UIChannel;
export type Names = Record<AttributeId, string>;
/** 整屏上的类名：k3 蓝粉 / k4 黄 / k5 红 / k0 自定义 */
export const skinClass = (s: Skin): string => (s === 'p3' ? 'k3' : s === 'p4' ? 'k4' : s === 'p5' ? 'k5' : 'k0');
export const useSkin = (): Skin => useUiChannel();
export const useNames = (): Names => useAppStore((s) => s.settings.attributeNames);

export const whatOf = (t: { label: string }): string => t.label.trim() || '专注';

// ── 能拿几点 ─────────────────────────────────────────────────────────

/** 开场前写在按钮上的那几个字：「温柔 +2」「攒 25 分钟」「只记时长」「每 25 分钟 +1」 */
export function rewardChip(i: { mode: TrialRun['mode']; minutes: number; rounds: number; attribute: AttributeId; adversity: boolean; totals: TrialDayTotals; names: Names }): string {
  if (i.mode === 'stopwatch') {
    const next = previewReward(0, false, i.attribute, i.totals).nextIn;
    return next === null ? '只记时长' : `每 ${TRIAL_UNIT_MIN} 分钟 +1`;
  }
  const min = i.minutes * i.rounds;
  const r = previewReward(min, i.adversity, i.attribute, i.totals);
  const n = r.base + r.bonus;
  return n > 0 ? `${i.names[i.attribute]} +${n}` : r.nextIn === null ? '只记时长' : `攒 ${fmtMinutes(min)}`;
}

/** 走着的时候：这一场走完会怎样 */
export function rewardLine(run: TrialRun, totals: TrialDayTotals, elapsed: number): string {
  const adv = !!run.adversity;
  if (run.mode === 'stopwatch') {
    const min = Math.floor(elapsed / 60);
    const passed = min >= TRIAL_UNIT_MIN;
    const r = previewReward(min, adv && passed, run.attribute, totals);
    const got = r.base + r.bonus;
    if (r.nextIn === null) return got > 0 ? `已经 +${got}，今天的点满了` : '今天的点满了，时长照记';
    const next = adv && !passed ? `满 ${TRIAL_UNIT_MIN} 分钟 +${1 + (previewReward(TRIAL_UNIT_MIN, true, run.attribute, totals).bonus)}` : `再 ${r.nextIn} 分钟 +1`;
    return `${got > 0 ? `已经 +${got}，` : ''}${next}`;
  }
  const min = Math.round(run.plannedSec / 60);
  const r = previewReward(min, adv, run.attribute, totals);
  const n = r.base + r.bonus;
  return n > 0 ? `通过 +${n}` : r.nextIn === null ? '今天的点满了，时长照记' : `攒 ${fmtMinutes(min)}`;
}

/** 落到属性上的点：主属性在前 */
export function gainedList(r: Pick<TrialResult, 'gained' | 'attribute'>): Array<{ id: AttributeId; n: number }> {
  return TRIAL_ATTRS.filter((k) => (r.gained[k] ?? 0) > 0).map((id) => ({ id, n: r.gained[id] as number })).sort((a, b) => Number(b.id === r.attribute) - Number(a.id === r.attribute));
}

/** 「离开 2 次，共 4 分钟」 */
export function leaveText(leaves: number, awaySec: number): string {
  if (leaves <= 0) return '一次没离开';
  return `离开 ${leaves} 次，共 ${awaySec < 60 ? `${Math.max(1, Math.round(awaySec))} 秒` : fmtMinutes(awaySec / 60)}`;
}

/** 今天的账 + 哪几项在逆流里 */
export function useTrialDay(now: number): { totals: TrialDayTotals; tides: AttributeId[] } {
  const { activities, attributes, cc, ccAt } = useAppStore(useShallow((s) => ({
    activities: s.activities, attributes: s.attributes, cc: s.settings.countercurrentEnabled, ccAt: s.settings.countercurrentEnabledAt,
  })));
  const today = toLocalDateKey(new Date(now));
  const totals = useMemo(() => trialDayTotals(activities, today), [activities, today]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tides = useMemo(() => currentAdversity(), [activities, attributes, cc, ccAt, today]);
  return { totals, tides };
}

// ── 有哪些事可以拿来试炼 ──────────────────────────────────────────────

export interface TargetOption extends TrialTarget {
  key: string;
  group: 'big' | 'todo' | 'recent';
  /** 试炼过几场 */
  sessions: number;
}

export const keyOfTarget = (t: Pick<TrialTarget, 'todoId' | 'stepId' | 'label'>): string =>
  t.todoId ? (t.stepId ? `${t.todoId}/${t.stepId}` : t.todoId) : `~${t.label.trim()}`;

/** 大事件的下一步 → 今天还没做完的任务 → 最近自己写过的。三类各自按原来的先后 */
export function useTargets(fallback: AttributeId): TargetOption[] {
  const { todos, todoCompletions, activities } = useAppStore(useShallow((s) => ({ todos: s.todos, todoCompletions: s.todoCompletions, activities: s.activities })));
  const today = toLocalDateKey();
  return useMemo(() => {
    const st = useAppStore.getState();
    const counts = trialCounts(activities);
    const out: TargetOption[] = [];
    for (const t of todos) {
      if (!t.isBigDeal || !t.isActive || t.archivedAt || t.clearedActivityId) continue;
      const step = st.getBigDealProgress(t.id).nextStep;
      const base = step
        ? { label: `${t.title}：${step.title}`, attribute: step.attribute ?? t.attribute, todoId: t.id, stepId: step.id }
        : { label: t.title, attribute: t.attribute, todoId: t.id };
      out.push({ ...base, key: keyOfTarget(base), group: 'big', sessions: counts.get(keyOfTarget(base)) ?? 0 });
    }
    for (const t of st.getDueTodosToday()) {
      if (st.getTodayTodoProgress(t.id).isComplete) continue;
      const base = { label: t.title, attribute: t.attribute, todoId: t.id };
      out.push({ ...base, key: keyOfTarget(base), group: 'todo', sessions: counts.get(t.id) ?? 0 });
    }
    const names = new Set(out.map((o) => o.label));
    for (const r of recentTrialLabels(activities, new Date(), 6)) {
      if (names.has(r.label)) continue;
      const base = { label: r.label, attribute: r.attribute ?? fallback };
      out.push({ ...base, key: keyOfTarget(base), group: 'recent', sessions: r.sessions });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todos, todoCompletions, activities, today, fallback]);
}

export const targetFrom = (o: TargetOption): TrialTarget => targetOf(o);
