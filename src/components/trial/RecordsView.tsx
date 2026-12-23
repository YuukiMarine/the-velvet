/**
 * 战绩：周 / 月 / 全部。总时长和每天的柱子在牌子上（Plate.tsx 的 TotalPlate），底下几组行和记账的统计是同一套。
 * 单独一页——试炼的时候看不见它。怎么数在 utils/trialReport。
 */
import { useMemo, useState } from 'react';
import { useAppStore } from '@/store';
import type { AttributeId } from '@/types';
import { LkIcon } from '@/components/ledger/ui/icons';
import { LkBar, LkBtn, LkGroup, LkIc } from '@/components/ledger/ui/parts';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { TRIAL_ATTRS, fmtMinutes, fmtTime, trialDayKey, trialLabelOf, trialMinutes, trialOf, trialStats } from '@/utils/trial';
import { bigMinutes, buildTrialReport, hourWord, type TrialRange } from '@/utils/trialReport';
import { TotalPlate } from './Plate';
import { useNames, useTrialDay, type Skin } from './shared';

const SPAN: Record<TrialRange, string> = { week: '这周', month: '这个月', all: '到现在' };
const HOUR_FROM = 6;

/** 行右边的时长：数字大、单位小 */
const Dur = ({ m }: { m: number }) => <b className="am lk-tn tr-du">{bigMinutes(m).map(([n, u]) => <span key={u}>{n}<small>{u}</small></span>)}</b>;

export function RecordsView({ skin, onStart, onAgainst }: { skin: Skin; /** 一场都没有的时候：去立约 */ onStart: () => void; /** 对着正在逆流的那一项去立约 */ onAgainst: (id: AttributeId) => void }) {
  const activities = useAppStore((s) => s.activities);
  const todos = useAppStore((s) => s.todos);
  const names = useNames();
  const [range, setRange] = useState<TrialRange>('week');
  const today = trialDayKey(Date.now());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const r = useMemo(() => buildTrialReport(activities, range, new Date()), [activities, range, today]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stats = useMemo(() => trialStats(activities, new Date()), [activities, today]);
  const { tides } = useTrialDay(Date.now());
  const recent = useMemo(() => activities.filter((a) => trialOf(a)).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 6), [activities]);

  // 深夜那几个钟头通常是空的，不占地方；真有人半夜试炼就从 0 点排起
  const from = r.hours.slice(0, HOUR_FROM).some((m) => m > 0) ? 0 : HOUR_FROM;
  const hours = r.hours.slice(from);
  const topHour = Math.max(1, ...hours);
  const topAttr = Math.max(1, ...r.byAttr.map((a) => a.minutes));
  // 一场记了几项的，每一项都算上整场：几条加起来会比上面的总数多，得交代一句
  const shared = r.byAttr.reduce((n, a) => n + a.minutes, 0) > r.minutes;
  const idleTide = tides.find((id) => !r.byAttr.some((a) => a.attr === id));
  const diff = r.prevMinutes === null ? null : r.minutes - r.prevMinutes;

  const facts = [
    <>通过 <b>{r.passed}</b> 场</>,
    ...(r.early > 0 ? [<>提前收工 <b>{r.early}</b> 场</>] : []),
    ...(stats.passStreak > 1 ? [<>连着 <b>{stats.passStreak}</b> 天</>] : []),
    ...(diff ? [<>比上{range === 'week' ? '周' : '月'}{diff > 0 ? '多' : '少'} <b className="d">{fmtMinutes(Math.abs(diff))}</b></>] : []),
  ].slice(0, 4);

  const none = stats.totalSessions === 0;
  return (
    <div className="tr-page tr-rec lk lk-stage" data-testid="trial-records-page">
      <TotalPlate skin={skin} range={range} onRange={setRange} minutes={r.minutes} bars={r.bars} f={r.sessions ? r.passed / r.sessions : 0} facts={r.sessions ? facts : [none ? <>还没试炼过</> : <>{SPAN[range]}还没试炼过</>]} label={`${SPAN[range]}专注 ${fmtMinutes(r.minutes)}`} />
      {none && (
        <div className="tr-none">
          <p>试炼一场，专注了多久、几点最稳、花在哪件事上，都会记在这里。</p>
          <LkBtn tone="pri" onClick={onStart}>去试炼一场</LkBtn>
        </div>
      )}
      {r.kept + r.fined > 0 && <p className="tr-line">带着「没走满扣 1 点」：走满 {r.kept} 场，扣过 {r.fined} 点</p>}

      {r.sessions > 0 && (
        <LkGroup i={1} name={r.bestHour === null ? <>都在几点</> : <>{hourWord(r.bestHour)}最稳</>} label="都在几点">
          <div className="tr-hrs">
            <div className="tr-hours" role="img" aria-label={r.bestHour === null ? '各个钟头的专注时间' : `${hourWord(r.bestHour)}通过得最多`}>
              {hours.map((m, i) => <i key={i} data-best={from + i === r.bestHour || undefined}>{m > 0 && <u style={{ opacity: (0.28 + (m / topHour) * 0.72).toFixed(2) }} />}</i>)}
            </div>
            <div className="tr-hlab" aria-hidden>{[from, 12, 18, 23].map((h) => <span key={h} style={{ left: `${((h - from + 0.5) / hours.length) * 100}%` }}>{h}{h === from && ' 点'}</span>)}</div>
          </div>
        </LkGroup>
      )}

      {!none && (r.byAttr.length > 0 || idleTide) && (
        <LkGroup i={2} name={<>记在哪一项</>}>
          {r.byAttr.map((a) => (
            <div key={a.attr} className="lk-li">
              <span className="lk-ic lk-s lk-k-other"><P5AttrGlyph id={a.attr} size={20} color="currentColor" /></span>
              <span className="mid"><span className="t1">{names[a.attr]}</span><LkBar value={Math.max(0.03, a.minutes / topAttr)} className="thin" /></span>
              <Dur m={a.minutes} />
            </div>
          ))}
          {idleTide && (
            <button type="button" className="lk-li book" onClick={() => onAgainst(idleTide)}>
              <LkIc name="tide" tone="book" className="off" /><span className="mid"><span className="t1">{names[idleTide]}{range === 'all' ? '还' : `${SPAN[range]}还`}没试炼过，它正在逆流</span></span><LkIcon name="right" size={15} sw={2.6} />
            </button>
          )}
        </LkGroup>
      )}
      {shared && <p className="lk-fine tr-foot">一场记了几项的，每一项都算上整场的时间。</p>}

      {r.byTask.length > 0 && (
        <LkGroup i={3} name={<>花在哪件事上</>}>
          {r.byTask.slice(0, 5).map((t) => (
            <div key={t.key} className="lk-li">
              <LkIc name={t.todoId ? 'check' : 'pen'} tone="other" />
              <span className="mid"><span className="t1 lk-cut">{(t.todoId && todos.find((x) => x.id === t.todoId)?.title) || t.label}</span><span className="t2">{t.sessions} 场</span></span>
              <Dur m={t.minutes} />
            </div>
          ))}
        </LkGroup>
      )}

      {recent.length > 0 && <LkGroup i={4} name={<>最近几场</>}>
        {recent.map((a) => {
          const t = trialOf(a)!;
          const d = new Date(a.date);
          const gains = TRIAL_ATTRS.filter((k) => (a.pointsAwarded?.[k] ?? 0) > 0).map((k) => ({ k, n: a.pointsAwarded[k] }));
          const at = t.startedAt ?? d.getTime() - t.sec * 1000;
          return (
            <div key={a.id} className="lk-li">
              <LkIc name={t.passed ? 'okc' : 'hold'} tone={t.passed ? 'in' : 'book'} className={t.passed ? undefined : 'off'} />
              <span className="mid">
                <span className="t1 lk-cut">{trialLabelOf(a) || '专注'}</span>
                <span className="t2">{trialDayKey(d) === today ? '今天' : `${d.getMonth() + 1}/${d.getDate()}`} {fmtTime(at)} · {fmtMinutes(trialMinutes(a))}{!t.passed && ' · 提前收工'}</span>
              </span>
              {gains.length > 0 && <span className="lst-two"><b className="am lk-tn">+{gains.reduce((s, g) => s + g.n, 0)}</b><small>{gains.length > 2 ? `${gains.length} 项` : gains.map((g) => names[g.k]).join(' ')}</small></span>}
              {t.fine === 'taken' && <b className="am bad lk-tn">−1</b>}
            </div>
          );
        })}
      </LkGroup>}
    </div>
  );
}
