/**
 * 到点的那一下：试炼通过（第 38 批 v）。提前收工也走这一屏——月亮停在没圆的样子，不写「失败」。
 *
 * 上半屏讲结果（几点、几分钟、有没有离开），下半张纸上是收尾的事：勾掉那件任务、随手记变任务、往短了改、歇或者到此为止。
 */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store';
import { isInShadowTime } from '@/constants';
import { LkIcon } from '@/components/ledger/ui/icons';
import { LkBtn, cx } from '@/components/ledger/ui/parts';
import { showLkToast } from '@/components/ledger/ui/toast';
import { starPts } from '@/components/p5r/kit';
import { P4_FLOWER_PATH } from '@/ui/p4Kit';
import { PREP_TRIAL_EXTRA_MAX, prepTrialDays } from '@/battle/preparation';
import { triggerSuccessFeedback } from '@/utils/feedback';
import {
  TRIAL_ATTRS, TRIAL_DAILY_POINT_CAP, TRIAL_MIN_RECORD_MIN, TRIAL_RUN_POINT_CAP, TRIAL_STRICT_AWAY_SEC, TRIAL_PAUSE_MAX_MIN, fmtMinutes, suggestedRestMin, trialDayKey, trialDayTotals,
} from '@/utils/trial';
import type { TrialResult } from '@/utils/trialRun';
import { noteToTodo, useTrialNotes } from '@/utils/trialNotes';
import { BigMoon, RoundMarks, Stars } from './art';
import { gainedList, leaveText, whatOf, type Names, type Skin } from './shared';

/** 大字：四个字，正好横着排满 */
const titleOf = (r: TrialResult): string => (r.kind === 'discard' ? '不留记录' : r.passed ? '试炼通过' : '提前收工');

/** 没走满的那几种，下面补一句是怎么停的 */
function whyOf(r: TrialResult): string {
  if (r.end === 'pause') return `停满 ${TRIAL_PAUSE_MAX_MIN} 分钟，按停之前的时间收工了`;
  if (r.end === 'strict') return `离开超过 ${TRIAL_STRICT_AWAY_SEC} 秒，按严格的约定收工了`;
  if (r.mode === 'stopwatch' && r.end === 'end' && !r.amended) return '到 2 小时了，替你收工。忘了关的话，下面可以改短';
  return '';
}

/** 「今晚备战多看 1 张牌」什么时候说得成立：战场开着、今天（今晚）会开、还没登过塔、这一场还在加牌的名额里 */
function usePrepLine(r: TrialResult): string {
  const { battle, settings } = useAppStore(useShallow((s) => ({ battle: s.battleState, settings: s.settings })));
  return useMemo(() => {
    if (!r.passed || settings.battleEnabled === false || !battle || r.passedThatDay > PREP_TRIAL_EXTRA_MAX) return '';
    const days = settings.battleShadowTimeDays ?? [5, 6, 0];
    const start = settings.battleShadowTimeStart ?? 20, end = settings.battleShadowTimeEnd ?? 7;
    const now = new Date();
    const key = trialDayKey(now);
    if (trialDayKey(r.at) !== key && !prepTrialDays(now, start, end, battle.lastChallengeDate).includes(trialDayKey(r.at))) return '';
    if (battle.lastChallengeDate === key) return ''; // 今天已经登过了
    const open = isInShadowTime(days, start, end);
    const later = days.includes(now.getDay()) && now.getHours() < start; // 今晚才开
    return open || later ? `${now.getHours() >= 5 && now.getHours() < start ? '今晚' : '这次'}备战多看 1 张牌` : '';
  }, [r, battle, settings]);
}

export function PassView({ result: r, skin, names, seriesResting, onClose, onRest, onStop, onShorten, onAgain }: {
  result: TrialResult;
  skin: Skin;
  names: Names;
  /** 一轮里：歇的钟已经在走了，这一屏只是盖在上面 */
  seriesResting: boolean;
  /** 收起这一屏（一轮里 = 回去歇着） */
  onClose: () => void;
  onRest: (min: number) => void;
  onStop: () => void;
  onShorten: () => void;
  onAgain: () => void;
}) {
  const { todos, completeTodo, completeTodoStep, activities, battleOn } = useAppStore(useShallow((s) => ({
    todos: s.todos, completeTodo: s.completeTodo, completeTodoStep: s.completeTodoStep, activities: s.activities,
    battleOn: s.settings.battleEnabled !== false && !!s.battleState,
  })));
  const notes = useTrialNotes((s) => s.notes);
  const [busy, setBusy] = useState('');
  const [checked, setChecked] = useState(false);
  const [filed, setFiled] = useState<Array<{ id: string; text: string }>>([]);
  // 换了一场：勾过的、归过档的都是上一场的事
  useEffect(() => { setChecked(false); setFiled([]); }, [r.runId]);

  const record = r.kind === 'record';
  const gained = gainedList(r);
  const main = gained[0];
  const prep = usePrepLine(r);
  // 落到属性上的数比「时长折点 + 逆境」多出来的部分：塔罗 / 技能 / 面具 / 同伴的加成
  const extra = TRIAL_ATTRS.reduce((n, k) => n + (r.gained[k] ?? 0), 0) - (r.base + r.bonus);
  // 弹药按「那天这项属性有几条记录」给、有上限：再多一条也不会多出来的时候就不说
  const ammo = useMemo(() => {
    if (!battleOn || !main || prep) return false;
    const day = trialDayKey(r.at);
    return day === trialDayKey(new Date()) && activities.filter((a) => trialDayKey(a.date) === day && (a.pointsAwarded?.[main.id] ?? 0) > 0).length <= 3;
  }, [battleOn, main, prep, activities, r.at]);
  const cappedNow = useMemo(() => trialDayTotals(activities, trialDayKey(r.at)).base, [activities, r.at]);

  const facts: string[] = [];
  if (record) {
    // 严格收工的那一次，上面那句已经说了；离开过不止一次才再报个总数
    if (r.leaves !== undefined && !(r.end === 'strict' && r.leaves <= 1)) facts.push(leaveText(r.leaves, r.awaySec ?? 0));
    if (extra > 0) facts.push(`其中 +${extra} 来自今天的加成`);
    if (prep) facts.push(prep);
    else if (ammo && main) facts.push(`今晚${names[main.id]}技能多一发`);
    if (r.series && r.series.index === r.series.total && r.series.total > 1) facts.push(`这一轮 ${r.series.total} 场，共 ${fmtMinutes(r.series.minutes)}`);
    if (r.capped) facts.push(r.capped === 'day' ? '今天试炼的点拿满了' : `一场最多 +${TRIAL_RUN_POINT_CAP}，拿满了`);
  }

  // 两枚亮的牌子：只加了一项的跟在那个数后面；加了几项的一行放不下，挪到下面和别的事实排一起
  const many = gained.length > 1;
  const tags = <>
    {!!main && r.bonus > 0 && <span className="trs-chip lk-s">逆流顶回去了</span>}
    {r.fine === 'taken' && <span className="trs-chip off lk-s" data-testid="trial-fined">没走满 {names[r.attribute]} −1</span>}
  </>;

  const bound = r.todoId ? todos.find((t) => t.id === r.todoId) : undefined;
  const step = bound?.isBigDeal && r.stepId ? bound.steps?.find((s) => s.id === r.stepId) : undefined;
  const canCheck = !!bound && !checked && (bound.isBigDeal
    ? !!step && !step.done && !bound.clearedActivityId
    : bound.isActive && !useAppStore.getState().getTodayTodoProgress(bound.id).isComplete);
  const checkName = step ? step.title : bound?.title ?? '';
  const check = async () => {
    if (!bound || busy) return;
    setBusy('check');
    try {
      const ok = step ? await completeTodoStep(bound.id, step.id) : await completeTodo(bound.id);
      if (ok) setChecked(true);
    } finally { setBusy(''); }
  };
  const file = async (id: string, text: string) => {
    if (busy) return;
    setBusy(id);
    try {
      if (await noteToTodo(id, r.attribute)) { setFiled((l) => [...l, { id, text }]); triggerSuccessFeedback(); }
      else showLkToast({ text: '没加进去，再点一次试试', icon: 'alert' });
    } finally { setBusy(''); }
  };

  const title = titleOf(r);
  const why = whyOf(r);
  const lower = facts.length > 0 || (record && !!why) || (many && (r.bonus > 0 || r.fine === 'taken'));
  const f = r.passed ? 1 : r.mode === 'stopwatch' ? Math.min(0.94, r.minutes / 25) : Math.min(0.94, r.plannedMin ? r.minutes / r.plannedMin : 0);
  const restMin = suggestedRestMin(r.passedThatDay);
  const last = !r.series || r.series.index >= r.series.total || !seriesResting;
  const line = record ? `${whatOf(r)} · ${fmtMinutes(r.minutes)}` : r.minutes >= TRIAL_MIN_RECORD_MIN ? whatOf(r) : `${whatOf(r)} · 不到 ${TRIAL_MIN_RECORD_MIN} 分钟`;

  return (
    <>
      <div className="trs-bg">
        {(skin === 'p3' || skin === 'neutral') && <div className="trs-sky"><Stars n={60} seed={41} /></div>}
        {skin === 'p3' && <div className="trs-water" />}
        {skin === 'p4' && <div className="trs-cloud" />}
        {skin === 'p5' && <DecoPass />}
      </div>
      <div className="trs-col" data-testid="trial-result" data-kind={r.kind}>
        <div className="trs-top">
          <button type="button" className="trs-ic" aria-label={seriesResting ? '回去歇着' : '关掉'} onClick={onClose} data-testid="trial-result-close"><LkIcon name="x" size={24} sw={2.4} /></button>
          <div className="trs-marks">
            {r.series && r.series.total > 1 ? <RoundMarks skin={skin} done={r.series.index - (r.passed ? 0 : 1)} total={r.series.total} cur={r.passed ? 0 : f} /> : <span>今天通过 {r.passedThatDay} 场</span>}
          </div>
        </div>
        <div className="trs-art">
          {(skin === 'p3' || skin === 'neutral') && <div className="trs-moon"><BigMoon f={f} tilt={-10} align="xMidYMax" /></div>}
          {skin === 'p4' && (
            <div className="trp-bloom" aria-hidden>
              <svg viewBox="-13 -13 26 26" width="100%" height="100%">
                <path d={P4_FLOWER_PATH} fill={r.passed ? '#fff6d0' : '#e3d6a4'} transform="scale(1.07)" /><path d={P4_FLOWER_PATH} fill={r.passed ? '#ffd900' : '#fff6d0'} /><circle r="4.3" fill={r.passed ? '#f9a11b' : '#e0c65c'} />
              </svg>
            </div>
          )}
          {skin === 'p5' && (
            <svg className="trp-star" viewBox="0 0 300 300" aria-hidden>
              <polygon points={starPts(150, 156, 146, -84)} fill="#000" /><polygon points={starPts(150, 156, 122, -84)} fill="#f8f8f6" /><polygon points={starPts(150, 156, 96, -84)} fill={r.passed ? '#c00008' : '#8b857c'} />
            </svg>
          )}
        </div>
        <div className={cx('trp-ttl', skin === 'p3' && 'lk-s', !r.passed && 'dimmed')} role="heading" aria-level={1} aria-label={title}>
          {skin === 'p4' ? <span className="trs-ol" data-t={title}>{title}</span>
            : skin === 'p5' ? title.split('').map((ch, i) => <i key={i} aria-hidden style={{ background: ['#000000', '#f8f8f6', '#000000', '#f8f8f6'][i], color: ['#f8f8f6', '#000000', '#ffffff', '#c00008'][i], transform: `rotate(${[-5, 3, -3, 5][i]}deg) translateY(${[0, 6, -2, 5][i]}px)`, '--i': i } as CSSProperties}>{ch}</i>)
              : <b>{title}</b>}
        </div>
        <div className="trp-ln trs-in">{line}</div>
        <div className={cx('trp-gain', many && 'many')} data-testid="trial-gained">
          {main
            ? gained.map((g, i) => <span key={g.id} className="g" style={{ '--i': i } as CSSProperties}><span className="p">+{g.n}</span><span className="q">{names[g.id]}</span></span>)
            : <span className="w">{record ? (cappedNow >= TRIAL_DAILY_POINT_CAP ? '今天的点拿满了，时长照样记下' : r.nextIn ? `这 ${r.minutes} 分钟攒着，今天再 ${r.nextIn} 分钟 +1` : '时长记下了') : why || '这一场按你的意思不留'}</span>}
          {!many && tags}
        </div>
        {lower && <div className="trp-facts trs-in" style={{ '--i': 4 } as CSSProperties}>{many && tags}{record && why && <span className="lk-s">{why}</span>}{facts.map((t) => <span key={t} className="lk-s">{t}</span>)}</div>}

        <div className="trp-sheet lk">
          {(canCheck || checked) && (
            <button type="button" className={cx('trp-rw', checked && 'done')} disabled={checked || busy === 'check'} aria-pressed={checked} onClick={() => void check()} data-testid="trial-check-todo">
              <span className={cx('bx lk-s', checked ? 'on' : 'off')}><LkIcon name="check" size={15} sw={3.4} /></span>
              <span className="t lk-cut">{checked ? '已勾掉' : '勾掉'}「{checkName}」</span>
            </button>
          )}
          {filed.map((n) => (
            <div key={n.id} className="trp-rw done"><span className="bx on lk-s"><LkIcon name="check" size={15} sw={3.4} /></span><span className="t lk-cut">{n.text}</span><span className="g" style={{ display: 'grid', placeItems: 'center' }}>进任务了</span></div>
          ))}
          {notes.map((n) => (
            <div key={n.id} className="trp-rw">
              <span className="bx lk-s"><LkIcon name="note" size={14} sw={2.2} /></span>
              <span className="t lk-cut"><em>随手记　</em>{n.text}</span>
              <button type="button" className="g" disabled={busy === n.id} onClick={() => void file(n.id, n.text)} data-testid="trial-note-todo">加进任务</button>
            </div>
          ))}
          <div className="lk-btns">
            {!last ? (
              <><LkBtn tone="pri" main onClick={onClose} data-testid="trial-rest">去歇着</LkBtn><LkBtn onClick={onStop}>到此为止</LkBtn></>
            ) : record ? (
              <><LkBtn tone="pri" main onClick={() => onRest(restMin)} data-testid="trial-rest">歇 {restMin} 分钟</LkBtn><LkBtn onClick={onStop} data-testid="trial-stop">到此为止</LkBtn></>
            ) : (
              <><LkBtn tone="pri" main onClick={onAgain} data-testid="trial-again">再来一场</LkBtn><LkBtn onClick={onStop}>到此为止</LkBtn></>
            )}
          </div>
          {record && !!r.activityId && (last || r.end !== 'end' || r.mode === 'stopwatch') && (
            <div className="trp-more">
              {last && <button type="button" className="lk-link" onClick={onAgain} data-testid="trial-again">不歇，再来一场</button>}
              {(r.mode === 'stopwatch' || r.end !== 'end') && r.minutes >= 15 && <button type="button" className="lk-link" onClick={onShorten} data-testid="trial-shorten">{r.amended ? '再改短一点' : '没有这么久，改短'}</button>}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

const DecoPass = () => (
  <svg className="trs-deco" viewBox="0 0 390 844" preserveAspectRatio="xMidYMin slice" aria-hidden>
    <defs><pattern id="trp-ht" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="2" fill="#8e0006" /></pattern></defs>
    <polygon points="0,0 210,0 96,320 0,380" fill="#a30007" /><polygon points="390,120 390,470 250,430" fill="#8e0006" />
    <rect x="210" y="20" width="180" height="150" fill="url(#trp-ht)" /><rect x="0" y="330" width="130" height="130" fill="url(#trp-ht)" />
    <polygon points="-20,420 410,352 410,372 -20,450" fill="#000" opacity=".22" />
  </svg>
);
