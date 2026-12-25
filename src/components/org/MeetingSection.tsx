/**
 * 周日会议。日期牌照三作右上角那块画，月亮 / 圆环 / 红牌上写还有几天。
 *   开着的时候（组织所在时区的周日全天，到周一凌晨 4 点）：立过目标的先给这周打分，再写一句下周的目标，写完还能改；下面是点名和大家写的。
 *   平时：这周大家的目标、上一次的纪要。跨过周日 0 点、周一 4 点会自己换过来（useMinuteTick 每分钟、从后台回来时各对一次表）。
 */
import { useMemo, useState } from 'react';
import { Ransom } from '@/components/p5r/Ransom';
import { copyText, t } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { submitMeeting } from '@/services/orgSync';
import type { OrgMember, OrgView } from '@/types';
import { AltButton, Chips, Field, FormError } from '@/ui/dialog/parts';
import { MoonDot } from '@/components/trial/art';
import { ORG_GOAL_MAX, RESULT_LABEL, deviceTimeZone, displayCodename, latestMinutes, meetingState, nextWeekKey, orgWeekKey, shiftDayKey, wroteMeeting, zonedDay } from '@/utils/orgLogic';
import { useSkin } from './base/Base';
import { errText, md } from './feed';
import { Minutes } from './Minutes';
import { SecHead } from './OrgHome';
import { useMinuteTick } from './useRaid';
import { Team, type Mate } from './Team';
import './plan.css';

type Result = 'done' | 'partial' | 'missed';
const RESULTS: Result[] = ['done', 'partial', 'missed'];

/** 会议那天：日期、星期、离现在还有几天；开着的时候写「开会中」和几点散 */
const Sign = ({ day, left, till }: { day: string; left: number; till?: string }) => {
  const skin = useSkin(), word = t('org.word.sunday');
  return (
    <div className={`om om-${skin}`} data-live={till ? '' : undefined} role="img" aria-label={till ? copyFill('周日会议，开会中，{0}', till) : copyFill(left === 1 ? '下一场：周日（{0}），明天就开' : '下一场：周日（{0}），{1} 天后', md(day), left)}>
      <span className="om-word">{skin === 'p5' ? <Ransom text={word} seed="org-sun" even /> : word}</span>
      <b className="om-date">{md(day)}</b><i className="om-day">周日</i>
      <span className="om-slot">{till ? '开会中' : '全天'}</span>
      <span className="om-left"><small>{till ?? t('home.moon.limit')}</small>{!till && <b>{left}</b>}</span>
      {skin === 'p3' && <MoonDot f={till ? 1 : (7 - left) / 7} size={36} on="var(--og-gold)" off="var(--og-dim)" />}
    </div>
  );
};

const Form = ({ view, week, wrote, note, onDone, onCancel }: { view: OrgView; week: string; wrote: boolean; note: string; onDone: (text: string) => void; onCancel: () => void }) => {
  // 这周立过目标、还没打分：先打分才能交；打过了（改的时候）可以改分
  const { me } = view, rated = me.resultWeek === week, ask = me.goalWeek === week && !rated;
  const [result, setResult] = useState<Result | null>(rated ? me.result ?? null : null), [goal, setGoal] = useState(wrote ? me.goal ?? '' : ''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const n = Array.from(goal).length, ready = !busy && !!goal.trim() && (!ask || !!result);
  const submit = async () => {
    setBusy(true); setError('');
    try { await submitMeeting(view.org.id, { result: (ask || rated) && result ? result : undefined, goal }); onDone(wrote ? copyText('改好了') : copyText('交上去了，下周见')); }
    catch (e) { setError(errText(e, copyText('没存上，稍后再试'))); setBusy(false); }
  };
  return (
    <div className="om-form">
      {(ask || rated) && <Field group label={ask && me.goal ? copyFill('这周的目标「{0}」做到了吗？', me.goal) : '这周的目标做到了吗？'}><Chips cols={3} label="这周的目标做到了吗" value={result ?? ''} onPick={(v) => setResult(v as Result)} items={RESULTS.map((value) => ({ value, label: copyText(RESULT_LABEL[value]) }))} /></Field>}
      <Field label={copyFill('下周想做到的一件事（{0} 起）', md(nextWeekKey(week)))} hint={`${n} / ${ORG_GOAL_MAX}`}>
        <textarea rows={2} aria-label="下周目标" placeholder="比如：每天背 30 个单词" className="w-full resize-none px-3 py-2.5" value={goal} onChange={(e) => setGoal(Array.from(e.target.value.replace(/\n/g, ' ')).slice(0, ORG_GOAL_MAX).join(''))} />
      </Field>
      {error && <FormError>{error}</FormError>}
      <div className="om-keys">{wrote && <AltButton disabled={busy} onClick={onCancel}>取消</AltButton>}<button type="button" className="bg-primary font-bold" disabled={!ready} onClick={() => void submit()}>{busy ? '提交中…' : wrote ? '保存' : '交上去'}</button></div>
      <p className="om-note">{note}</p>
    </div>
  );
};

export const MeetingSection = ({ view, blocked, onFlash }: { view: OrgView; blocked: Set<string>; onFlash: (s: string) => void }) => {
  const tick = useMinuteTick(), now = useMemo(() => { void tick; return new Date(); }, [tick]), [editing, setEditing] = useState(false);
  const { me, org } = view, st = meetingState(now, org.tz), { weekday } = zonedDay(now, org.tz), others = view.members.filter((m) => m.id !== me.id && !blocked.has(m.userId));
  const zone = deviceTimeZone() !== org.tz ? copyFill('会议时间按组织所在的时区（{0}）算。', org.tz) : '';
  const goalRow = (m: OrgMember): Mate => ({ id: m.id, m, name: displayCodename(m), text: <>「{m.goal}」</>, mine: m.id === me.id });

  if (!st.open) {
    const week = orgWeekKey(now, org.tz), minutes = latestMinutes(view, now), goals = [me, ...others].filter((m) => m.goalWeek === week && m.goal);
    return (
      <>
        <SecHead id="meeting" note="每周日" />
        <Sign day={shiftDayKey(week, 6)} left={7 - weekday} />
        <p className="om-note">周日全天（到周一凌晨 4 点）来这里：给这周的目标打个分，再写一句下周目标。{zone}</p>
        <h3 className="og-cap">这周大家的目标</h3>
        {goals.length > 0 && <Team label="这周大家的目标" rows={goals.map(goalRow)} />}
        {goals.length <= (goals[0]?.id === me.id ? 1 : 0) && <p className="og-none">{goals.length ? '其他人这周还没有目标。' : '这周还没人立目标。周日会上写一句吧。'}</p>}
        {minutes && <><h3 className="og-cap">上一次的会议纪要</h3><Minutes org={org} minutes={minutes} blocked={blocked} /></>}
      </>
    );
  }

  const wrote = wroteMeeting(me, st.week), roll = [me, ...others].map((m) => ({ m, ok: wroteMeeting(m, st.week) }));
  return (
    <>
      <SecHead id="meeting" note={copyFill('已写 {0} / {1}', view.members.filter((m) => wroteMeeting(m, st.week)).length, view.members.length)} />
      <Sign day={shiftDayKey(st.week, 6)} left={0} till={weekday === 1 ? copyText('开到今天凌晨 4 点') : copyText('开到周一凌晨 4 点')} />
      {wrote && !editing ? (
        <div className="om-mine">
          <p>你已经交了{me.resultWeek === st.week && me.result && <>。这周的目标：<b>{copyText(RESULT_LABEL[me.result])}</b></>}</p>
          <h3>「{me.goal}」</h3><AltButton className="vf-sm" onClick={() => setEditing(true)}>改一改</AltButton>
        </div>
      ) : <Form key={`${st.week}${editing}`} view={view} week={st.week} wrote={wrote} note={copyText('写好的目标组织里的人都能看到；会议结束后会出一份纪要，发到公告板上。') + zone} onCancel={() => setEditing(false)} onDone={(text) => { setEditing(false); onFlash(text); }} />}
      <h3 className="og-cap">点名</h3>
      <Team label="点名" rows={roll.map(({ m, ok }) => ({ ...goalRow(m), text: ok && m.goal ? <>「{m.goal}」</> : undefined, state: ok ? 'done' : 'wait', tag: ok ? copyText('写好了') : copyText('还没写') }))} />
    </>
  );
};
