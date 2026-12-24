/**
 * 一场（一轮）试炼往后要响的每一声（第 38 批 u；x 补上原生自己要说的话）——纯函数。
 *
 * 同一张表喂两个地方：安卓的前台服务（通知栏 / 锁屏上走着的倒计时，见 trialNative），以及苹果 / 老安装包用的普通本地通知。
 * 文案都在这里写，两边说的话才一样。约定：界面上一律叫「试炼」，不写「守住」（用户口径）。
 *
 * 钟点和分钟数先空着（{end} {next} {done}）：人在通知上按了暂停、继续、不歇了，后面每一段都要挪，
 * 那时候网页可能没在跑，原生照新的时刻自己填。网页这边排普通通知时用 fillPlanText 填，两边填法一样。
 */
import type { AttributeId } from '@/types';
import type { TrialPlan, TrialPlanSegment } from '@/utils/trialNative';
import {
  TRIAL_MIN_RECORD_MIN, TRIAL_NOTIF_BASE, TRIAL_PAUSE_MAX_MIN, TRIAL_PAUSE_WARN_MIN, TRIAL_REST_SHORT_MIN, TRIAL_STOPWATCH_NUDGE_MIN, TRIAL_STRICT_AWAY_SEC,
  attrsOf, fmtMinutes, fmtTime, segmentsOf, singleRestId, type TrialRun, type TrialSegment,
} from '@/utils/trial';

const MIN = 60_000;
// @copy
const whatOf = (run: Pick<TrialRun, 'label'>): string => run.label.trim() || '专注';
const spanMin = (s: TrialSegment): number => Math.round((s.endsAt - s.startsAt) / MIN);

/**
 * restMin：单独一场走满以后，通知上那个「歇一会儿」给几分钟。
 * fined：没走满就收工会从哪一项扣 1 点（那一项的名字；不扣是空）。原生那边只会照着念，所以每一处能把它收掉的地方都先写明白。
 * @copy
 */
export function buildTrialPlan(run: TrialRun, attrName: (id: AttributeId) => string, restMin: number = TRIAL_REST_SHORT_MIN, fined = ''): TrialPlan {
  const what = whatOf(run);
  const attrs = attrsOf(run).map(attrName).filter(Boolean).join('、');
  const rule = fined ? '，没走满扣 1 点' : '';
  const countUp = run.mode === 'stopwatch' && run.phase === 'focus';
  const total = run.series?.total ?? 1;
  const paused = typeof run.pausedAt === 'number';

  // 停着的时候 = 按停下那一刻算的样子（就当马上继续）：什么时候继续，原生把后面每一段往后推多少
  const segs = segmentsOf(paused ? { ...run, pausedAt: undefined } : run);
  const segments = segs.map((s, i): TrialPlanSegment => {
    const next = segs[i + 1];
    // 第一段的开始时刻不算停过的那些：钟面从结束那一头往回推，所以给的是「一共多长」
    const base = { id: s.id, phase: s.phase, ms: i === 0 ? run.plannedSec * 1000 : s.endsAt - s.startsAt, endsAt: s.endsAt };
    if (s.phase === 'rest') {
      return {
        ...base, title: '歇一会儿', text: next ? `{end} 接第 ${next.index} 场：${what}` : '歇到 {end}',
        doneTitle: next ? `第 ${next.index} 场开始了` : '歇好了',
        doneText: next ? `${what} · ${fmtMinutes(spanMin(next))}，到 {next}` : '想接着来，随时开下一场',
      };
    }
    if (countUp) {
      return {
        ...base, title: what, text: `${fmtTime(run.startedAt)} 开始 · ${attrs}`,
        doneTitle: '替你收工了', doneText: `「${what}」已经 ${fmtMinutes(Math.round(run.plannedSec / 60))}，记到这里。忘了关的话，回来可以往短了改`,
      };
    }
    return {
      // 几点到点放最前面：通知收着的时候这行放不下多少字，后面的截掉也不要紧
      ...base, title: what, text: `{end} 到点 · ${total > 1 ? `第 ${s.index}/${total} 场` : attrs}`,
      doneTitle: `试炼通过：${what}`,
      doneText: next && segs[i + 2]
        ? `歇 ${fmtMinutes(spanMin(next))}，{next} 接第 ${segs[i + 2].index} 场`
        : total > 1 ? `${total} 场都到头了，回来看看这一轮` : `${fmtMinutes(Math.round(run.plannedSec / 60))}到了，回来看看这一笔`,
    };
  });

  const extras: TrialPlan['extras'] = [];
  if (countUp && segments.length) {
    // 正计时忘了关是常事：每满一小时说一声（到上限那一声不重复说）
    for (let m = TRIAL_STOPWATCH_NUDGE_MIN; m * 60 < run.plannedSec; m += TRIAL_STOPWATCH_NUDGE_MIN) {
      extras.push({ at: segments[0].endsAt - segments[0].ms + m * MIN, title: '还开着', text: `「${what}」已经 ${fmtMinutes(m)}了。做完了就回来收工` });
    }
  }

  const short = `不满 ${TRIAL_MIN_RECORD_MIN} 分钟`;
  return {
    segments, extras, countUp,
    ...(paused ? { pausedAt: run.pausedAt } : {}),
    pause: {
      maxMs: TRIAL_PAUSE_MAX_MIN * MIN, warnMs: TRIAL_PAUSE_WARN_MIN * MIN,
      title: `停着 · ${what}`, text: `停满 ${TRIAL_PAUSE_MAX_MIN} 分钟自动收工${rule}`,
      warnTitle: '还停着', warnText: `「${what}」再停 ${TRIAL_PAUSE_MAX_MIN - TRIAL_PAUSE_WARN_MIN} 分钟，就按停之前的 {done}收工了${rule}`,
      endTitle: `收工了：${what}`, endText: `停满 ${TRIAL_PAUSE_MAX_MIN} 分钟，按停之前的 {done}记下`,
    },
    finish: {
      minMs: TRIAL_MIN_RECORD_MIN * MIN,
      ask: countUp ? '已经专注 {done}，现在收工？' : `已经专注 {done}，没走满不算通过${fined ? `，扣 1 点${fined}` : ''}`,
      askShort: fined ? `才 {done}，不留记录，扣 1 点${fined}（头 1 分钟不扣）` : `才 {done}，${short}不留记录`,
      title: `收工了：${what}`, text: '专注了 {done}，回来看看这一笔', textShort: `${short}，没有留下记录`,
    },
    ...(run.strict ? { strict: {
      ms: TRIAL_STRICT_AWAY_SEC * 1000,
      warnTitle: '快回来，还在试炼', warnText: `离开满 ${TRIAL_STRICT_AWAY_SEC} 秒，「${what}」就当场收工${rule}`,
      endTitle: `收工了：${what}`, endText: `离开满 ${TRIAL_STRICT_AWAY_SEC} 秒，停在你离开的那一刻`,
    } } : {}),
    ...(run.phase === 'focus' && !run.series && !countUp ? { rest: {
      id: singleRestId(run.id), ms: restMin * MIN, label: `歇 ${restMin} 分钟`,
      title: '歇一会儿', text: '歇到 {end}', doneTitle: '歇好了', doneText: '想接着来，随时开下一场',
    } } : {}),
  };
}

/** 把空着的钟点和分钟数填上（安卓那边 TrialBook.fill 是同一套） */
export const fillPlanText = (text: string, v: { end?: number; next?: number; doneMin?: number }): string => text
  .replace('{end}', v.end === undefined ? '' : fmtTime(v.end))
  .replace('{next}', v.next === undefined ? '' : fmtTime(v.next))
  .replace('{done}', v.doneMin === undefined ? '' : fmtMinutes(v.doneMin));

export interface TrialNotif { id: number; at: number; title: string; body: string }

/** 每段的那一声排在到点后 1.5 秒：人就在这页上的话，页面自己先结算、把它撤掉，不会又响一遍 */
const LAG_MS = 1500;

/** 没有原生那一侧（苹果 / 老安装包）：把同一张表折成普通的本地通知。已经过去的不排 */
export function trialNotifs(plan: TrialPlan, now: number): TrialNotif[] {
  const { segments: segs, pausedAt, pause } = plan;
  const list: TrialNotif[] = pausedAt !== undefined
    // 停着：往后的都不作数，只在快停到头的时候说一声（歇着的时候停不了）
    ? segs.slice(0, 1).filter((s) => s.phase === 'focus').map((s) => ({
      id: TRIAL_NOTIF_BASE + 10, at: pausedAt + pause.warnMs, title: pause.warnTitle,
      body: fillPlanText(pause.warnText, { doneMin: Math.floor((s.ms - (s.endsAt - pausedAt)) / MIN) }),
    }))
    : [
      ...segs.map((s, i) => ({ id: TRIAL_NOTIF_BASE + i, at: s.endsAt + LAG_MS, title: s.doneTitle, body: fillPlanText(s.doneText, { end: s.endsAt, next: segs[i + 1]?.endsAt }) })),
      ...plan.extras.map((e, i) => ({ id: TRIAL_NOTIF_BASE + 10 + i, at: e.at, title: e.title, body: e.text })),
    ];
  return list.filter((n) => n.at > now);
}
