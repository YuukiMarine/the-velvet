/**
 * 试炼界面共用的说法和数据（第 38 批 v）：现在是哪张皮、能拿几点怎么说、有哪些事可以挑。
 */
import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, toLocalDateKey } from '@/store';
import type { AttributeId } from '@/types';
import { useUiChannel } from '@/ui/useUiChannel';
import type { UIChannel } from '@/ui/channel';
import {
  TRIAL_ATTRS, TRIAL_RUN_POINT_CAP, TRIAL_STOPWATCH_PASS_MIN, TRIAL_UNIT_MIN, attrsOf, fineBlock, fmtMinutes, previewReward, splitAttrs, targetOf, todoTarget, trialDayTotals, trialReward,
  type FineBlock, type TrialDayTotals, type TrialRun, type TrialTarget,
} from '@/utils/trial';
import { currentAdversity, type TrialResult } from '@/utils/trialRun';
import { recentTrialLabels, trialCounts } from '@/utils/trialReport';

export type Skin = UIChannel;
export type Names = Record<AttributeId, string>;
/** 整屏上的类名：k3 蓝粉 / k4 黄 / k5 红 / k0 自定义 */
export const skinClass = (s: Skin): string => (s === 'p3' ? 'k3' : s === 'p4' ? 'k4' : s === 'p5' ? 'k5' : 'k0');
export const useSkin = (): Skin => useUiChannel();
export const useNames = (): Names => useAppStore((s) => s.settings.attributeNames);

// @copy
export const whatOf = (t: { label: string }): string => t.label.trim() || '专注';
/** 记在哪几项：「知识、灵巧、魅力」 */
export const attrText = (names: Names, ids: readonly AttributeId[]): string => ids.map((k) => names[k]).join('、');
/** 地方窄的时候：三项起收成「知识等 3 项」 @copy */
export const attrBrief = (names: Names, ids: readonly AttributeId[]): string => (ids.length > 2 ? `${names[ids[0]]}等 ${ids.length} 项` : attrText(names, ids));

/** 一整行只放得下十几个字的地方（走着的时候那枚牌子）：放得下就列全，放不下收短 */
export const attrLine = (names: Names, ids: readonly AttributeId[]): string => { const all = attrText(names, ids); return all.length > 14 ? attrBrief(names, ids) : all; };

/** 属性名是自己起的、没有长短限制：写在按钮上的最多 5 个字，不然会把后面的 +1 / −1 挤出去 */
export const shortName = (s: string): string => { const c = [...s]; return c.length > 5 ? `${c.slice(0, 4).join('')}…` : s; };

// ── 能拿几点 ─────────────────────────────────────────────────────────

/** 开场前写在按钮上的那几个字：「温柔 +2」「共 +4」「攒 25 分钟」「只记时长」「每 25 分钟 +1」。pre = previewReward 算出来的 @copy */
export function rewardChip(i: { mode: TrialRun['mode']; minutes: number; rounds: number; attrs: readonly AttributeId[]; pre: ReturnType<typeof previewReward>; names: Names }): string {
  const many = i.attrs.length > 1;
  if (i.pre.nextIn === null && !i.pre.total) return '只记时长';
  if (i.mode === 'stopwatch') return `每 ${TRIAL_UNIT_MIN} 分钟${many ? '各' : ''} +1`;
  if (!i.pre.total) return `攒 ${fmtMinutes(i.minutes * i.rounds)}`;
  return `${many ? '共' : shortName(i.names[i.attrs[0]])} +${i.pre.total}`;
}

/** 走着的时候：这一场走完会怎样 @copy */
export function rewardLine(run: TrialRun, totals: TrialDayTotals, elapsed: number): string {
  const attrs = attrsOf(run), tides = run.tides ?? [];
  const sum = attrs.length > 1 ? '共 ' : '';
  const at = (minutes: number, passed: boolean) => {
    const r = trialReward({ minutes, passed, attrs, tides, totals });
    return { n: r.base + r.bonus, nextIn: r.nextIn };
  };
  if (run.mode === 'countdown') {
    const min = Math.round(run.plannedSec / 60);
    const r = at(min, true);
    return r.n > 0 ? `通过${sum || ' '}+${r.n}` : r.nextIn === null ? '今天的点满了，时长照记' : `攒 ${fmtMinutes(min)}`;
  }
  const min = Math.floor(elapsed / 60);
  const pass = (m: number) => m >= TRIAL_STOPWATCH_PASS_MIN;
  const r = at(min, pass(min));
  const have = r.n > 0 ? `已经${sum || ' '}+${r.n}，` : '';
  if (r.nextIn === null) return `${have}今天的点满了${have ? '' : '，时长照记'}`;
  if (r.n >= TRIAL_RUN_POINT_CAP) return `${have}这一场的点满了`;
  // 下一次出点：又满一个番茄，或者刚好算通过（逆流的加成那时候才给）
  const waiting = !pass(min) && tides.some((k) => !totals.bonusAttrs.includes(k));
  const next = Math.min(min + r.nextIn, waiting ? TRIAL_STOPWATCH_PASS_MIN : Infinity);
  return `${have}再 ${next - min} 分钟 +${at(next, pass(next)).n - r.n}`;
}

/** 落到属性上的点：照选的先后排，主的那一项在前 */
export function gainedList(r: Pick<TrialResult, 'gained' | 'attribute' | 'more'>): Array<{ id: AttributeId; n: number }> {
  return [...new Set([...attrsOf(r), ...TRIAL_ATTRS])].filter((k) => (r.gained[k] ?? 0) > 0).map((id) => ({ id, n: r.gained[id] as number }));
}

/** 「没走满扣 1 点」这会儿扣得着吗：null = 扣得着，否则是为什么扣不着。dayKey = 这一场算在哪天 */
export function useFineBlock(attr: AttributeId, dayKey: string): FineBlock | null {
  const { activities, points } = useAppStore(useShallow((s) => ({ activities: s.activities, points: s.attributes.find((a) => a.id === attr)?.points ?? 0 })));
  return useMemo(() => fineBlock({ attr, points, activities, dayKey }), [attr, points, activities, dayKey]);
}

/** 「离开 2 次，共 4 分钟」 @copy */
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
      const base = todoTarget(t, st.getBigDealProgress(t.id).nextStep);
      out.push({ ...base, key: keyOfTarget(base), group: 'big', sessions: counts.get(keyOfTarget(base)) ?? 0 });
    }
    for (const t of st.getDueTodosToday()) {
      if (st.getTodayTodoProgress(t.id).isComplete) continue;
      const base = todoTarget(t);
      out.push({ ...base, key: keyOfTarget(base), group: 'todo', sessions: counts.get(t.id) ?? 0 });
    }
    const names = new Set(out.map((o) => o.label));
    for (const r of recentTrialLabels(activities, new Date(), 6)) {
      if (names.has(r.label)) continue;
      const base = { label: r.label, ...splitAttrs(r.attrs.length ? r.attrs : [fallback]) };
      out.push({ ...base, key: keyOfTarget(base), group: 'recent', sessions: r.sessions });
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todos, todoCompletions, activities, today, fallback]);
}

export const targetFrom = (o: TargetOption): TrialTarget => targetOf(o);
