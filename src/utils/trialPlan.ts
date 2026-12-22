/**
 * 一场（一轮）试炼往后要响的每一声（第 38 批 u）——纯函数。
 *
 * 同一张表喂两个地方：安卓的前台服务（通知栏 / 锁屏上走着的倒计时，见 trialNative），以及苹果 / 老安装包用的普通本地通知。
 * 文案都在这里写，两边说的话才一样。约定：界面上一律叫「试炼」，不写「守住」（用户口径）。
 */
import type { AttributeId } from '@/types';
import type { TrialPlan, TrialPlanSegment } from '@/utils/trialNative';
import {
  TRIAL_NOTIF_BASE, TRIAL_PAUSE_MAX_MIN, TRIAL_PAUSE_WARN_MIN, TRIAL_STOPWATCH_NUDGE_MIN, TRIAL_STRICT_AWAY_SEC,
  elapsedSec, fmtMinutes, fmtTime, isPaused, pauseExpiresAt, remainingSec, segmentsOf, type TrialRun, type TrialSegment,
} from '@/utils/trial';

const MIN = 60_000;
const whatOf = (run: Pick<TrialRun, 'label'>): string => run.label.trim() || '专注';
const spanMin = (s: TrialSegment): number => Math.round((s.endsAt - s.startsAt) / MIN);

export function buildTrialPlan(run: TrialRun, attrName: (id: AttributeId) => string): TrialPlan {
  const what = whatOf(run);
  const countUp = run.mode === 'stopwatch' && run.phase === 'focus';
  const strictMs = run.strict ? TRIAL_STRICT_AWAY_SEC * 1000 : 0;
  const total = run.series?.total ?? 1;
  const nth = (i: number) => (total > 1 ? `第 ${i} / ${total} 场 · ` : '');

  if (isPaused(run)) {
    const at = run.pausedAt as number;
    const done = Math.floor(elapsedSec(run, at) / 60);
    return {
      segments: [], countUp, strictMs,
      paused: {
        id: run.id, at, leftMs: (countUp ? elapsedSec(run, at) : remainingSec(run, at)) * 1000, expiresAt: pauseExpiresAt(run) as number,
        title: `${what} · 停着`, text: `停满 ${TRIAL_PAUSE_MAX_MIN} 分钟，就按停之前的时间收工`,
      },
      extras: run.phase === 'focus' ? [{
        at: at + TRIAL_PAUSE_WARN_MIN * MIN,
        title: '还停着',
        text: `「${what}」再停 ${TRIAL_PAUSE_MAX_MIN - TRIAL_PAUSE_WARN_MIN} 分钟，就按停之前的 ${fmtMinutes(done)}收工了`,
      }] : [],
    };
  }

  const segs = segmentsOf(run);
  const segments = segs.map((s, i): TrialPlanSegment => {
    const next = segs[i + 1];
    const base = { id: s.id, phase: s.phase, startsAt: s.startsAt, endsAt: s.endsAt };
    if (s.phase === 'rest') {
      const then = next ? `${fmtTime(s.endsAt)} 接第 ${next.index} 场：${what}` : `歇到 ${fmtTime(s.endsAt)}`;
      return {
        ...base, title: '歇一会儿', text: then,
        doneTitle: next ? `第 ${next.index} 场开始了` : '歇好了',
        doneText: next ? `${what} · ${fmtMinutes(spanMin(next))}，到 ${fmtTime(next.endsAt)}` : '想接着来，随时开下一场',
      };
    }
    if (countUp) {
      return {
        ...base, title: what, text: `${attrName(run.attribute)} · ${fmtTime(s.startsAt)} 开始`,
        doneTitle: '替你收工了', doneText: `「${what}」已经 ${fmtMinutes(Math.round(run.plannedSec / 60))}，记到这里。忘了关的话，回来可以往短了改`,
      };
    }
    return {
      ...base, title: what, text: `${nth(s.index)}${attrName(run.attribute)} · ${fmtTime(s.endsAt)} 到点`,
      doneTitle: `试炼通过：${what}`,
      doneText: next && segs[i + 2]
        ? `歇 ${fmtMinutes(spanMin(next))}，${fmtTime(next.endsAt)} 接第 ${segs[i + 2].index} 场`
        : total > 1 ? `${total} 场都到头了，回来看看这一轮` : `${fmtMinutes(Math.round(run.plannedSec / 60))}到了，回来看看这一笔`,
    };
  });

  const extras: TrialPlan['extras'] = [];
  if (countUp && segs.length) {
    // 正计时忘了关是常事：每满一小时说一声（到上限那一声不重复说）
    for (let m = TRIAL_STOPWATCH_NUDGE_MIN; m * 60 < run.plannedSec; m += TRIAL_STOPWATCH_NUDGE_MIN) {
      extras.push({ at: run.startedAt + run.pausedMs + m * MIN, title: '还开着', text: `「${what}」已经 ${fmtMinutes(m)}了。做完了就回来收工` });
    }
  }
  return { segments, extras, countUp, strictMs };
}

export interface TrialNotif { id: number; at: number; title: string; body: string }

/** 每段的那一声排在到点后 1.5 秒：人就在这页上的话，页面自己先结算、把它撤掉，不会又响一遍 */
const LAG_MS = 1500;

/** 没有原生那一侧（苹果 / 老安装包）：把同一张表折成普通的本地通知。已经过去的不排 */
export function trialNotifs(plan: TrialPlan, now: number): TrialNotif[] {
  return [
    ...plan.segments.map((s, i) => ({ id: TRIAL_NOTIF_BASE + i, at: s.endsAt + LAG_MS, title: s.doneTitle, body: s.doneText })),
    ...plan.extras.map((e, i) => ({ id: TRIAL_NOTIF_BASE + 10 + i, at: e.at, title: e.title, body: e.text })),
  ].filter((n) => n.at > now);
}
