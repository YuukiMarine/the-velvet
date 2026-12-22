/**
 * 战绩（第 38 批 v）：周 / 月 / 全部。花了多少时间、几点最稳、花在哪一项和哪件事上、最近几场。
 * 单独一页——试炼的时候看不见它。怎么数在 utils/trialReport。
 */
import { useMemo, useState } from 'react';
import { useAppStore } from '@/store';
import type { AttributeId } from '@/types';
import { ATTR_COLORS } from '@/constants';
import { LkIcon } from '@/components/ledger/ui/icons';
import { LkSeg, cx } from '@/components/ledger/ui/parts';
import { TRIAL_ATTRS, fmtMinutes, fmtTime, trialDayKey, trialLabelOf, trialMinutes, trialOf, trialStats } from '@/utils/trial';
import { bigMinutes, buildTrialReport, hourWord, type TrialRange } from '@/utils/trialReport';
import { TrialHeader } from './Header';
import { useNames, useTrialDay, type Skin } from './shared';

const RANGES: ReadonlyArray<{ key: TrialRange; label: string }> = [{ key: 'week', label: '周' }, { key: 'month', label: '月' }, { key: 'all', label: '全部' }];
const SPAN: Record<TrialRange, string> = { week: '这周', month: '这个月', all: '到现在' };
const HOUR_FROM = 6;

export function RecordsView({ skin, onBack, onAgainst }: { skin: Skin; onBack: () => void; /** 对着正在逆流的那一项去立约 */ onAgainst: (id: AttributeId) => void }) {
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

  const max = Math.max(25, ...r.bars.map((b) => b.minutes));
  // 深夜那几个钟头通常是空的，不占地方；真有人半夜试炼就从 0 点排起
  const from = r.hours.slice(0, HOUR_FROM).some((m) => m > 0) ? 0 : HOUR_FROM;
  const hours = r.hours.slice(from);
  const topHour = Math.max(1, ...hours);
  const topAttr = Math.max(1, ...r.byAttr.map((a) => a.minutes));
  // 一场记了几项的，每一项都算上整场：几条加起来会比上面的总数多，得交代一句
  const shared = r.byAttr.reduce((n, a) => n + a.minutes, 0) > r.minutes;
  const idleTide = tides.find((id) => !r.byAttr.some((a) => a.attr === id));
  const diff = r.prevMinutes === null ? null : r.minutes - r.prevMinutes;
  const thin = r.bars.length > 12;

  return (
    <div className="tr-page lk" data-testid="trial-records-page">
      <TrialHeader skin={skin} title="战绩" en="Records" onBack={onBack} />
      <div className="tr-form"><LkSeg wide label="看多久的" value={range} onChange={setRange} items={RANGES} /></div>
      {stats.totalSessions === 0 ? (
        <div className="tr-cards"><div className="lk-card lk-s"><p className="tr-empty">还没有试炼过。<br />试炼一场，时间、几点最稳、花在哪件事上，都会记在这里。</p></div></div>
      ) : (
        <div className="tr-cards">
          <section className="lk-card lk-s" aria-label="专注时间">
            <div className="tr-total" data-testid="trial-total">
              {bigMinutes(r.minutes).map(([n, u]) => <span key={u} style={{ display: 'contents' }}><span className="n">{n}</span><b>{u}</b></span>)}
              {diff !== null && diff !== 0 && <span className="cmp">比上{range === 'week' ? '周' : '个月'}{diff > 0 ? '多' : '少'} {fmtMinutes(Math.abs(diff))}</span>}
            </div>
            <div className={cx('tr-bars', thin && 'thin')} role="img" aria-label={`${SPAN[range]}专注 ${fmtMinutes(r.minutes)}`}>
              {r.bars.map((b) => <i key={b.key} className={cx(b.now && 'now', !b.minutes && 'none')} style={{ height: b.minutes ? `${Math.max(7, Math.round((b.minutes / max) * 100))}%` : undefined }} />)}
            </div>
            <div className={cx('tr-blab', thin && 'thin')} aria-hidden>{r.bars.map((b) => <span key={b.key} className={cx(b.now && 'now')}>{b.label}</span>)}</div>
            <p className="tr-line">
              {r.sessions === 0 ? `${SPAN[range]}还没试炼过` : `通过 ${r.passed} 场${r.early > 0 ? `，提前收工 ${r.early} 场` : ''}${stats.passStreak > 1 ? `；连着 ${stats.passStreak} 天` : ''}`}
              {r.kept + r.fined > 0 && <><br />带着「没走满扣 1 点」：走满 {r.kept} 场，扣过 {r.fined} 点</>}
            </p>
          </section>

          {r.sessions > 0 && (
            <section className="lk-card lk-s" aria-label="都在几点">
              <div className="tr-card-t">{r.bestHour === null ? '都在几点' : `${hourWord(r.bestHour)}最稳`}</div>
              <div className="tr-hours" role="img" aria-label={r.bestHour === null ? '各个钟头的专注时间' : `${hourWord(r.bestHour)}通过得最多`}>
                {hours.map((m, i) => <i key={i}>{m > 0 && <u style={{ opacity: (0.24 + (m / topHour) * 0.76).toFixed(2) }} />}</i>)}
              </div>
              <div className="tr-hlab" aria-hidden><span>{from} 点</span><span>12</span><span>18</span><span>23</span></div>
            </section>
          )}

          {(r.byAttr.length > 0 || idleTide) && (
            <section className="lk-card lk-s" aria-label="记在哪一项">
              <div className="tr-card-t" style={{ marginBottom: 6 }}>记在哪一项</div>
              {r.byAttr.map((a) => (
                <div key={a.attr} className="tr-attr">
                  <span className="lk-cut">{names[a.attr]}</span>
                  <div className="b"><i style={{ width: `${Math.max(3, Math.round((a.minutes / topAttr) * 100))}%`, background: ATTR_COLORS[a.attr] }} /></div>
                  <span className="v">{fmtMinutes(a.minutes)}</span>
                </div>
              ))}
              {shared && <p className="tr-line">一场记了几项的，每一项都算上整场的时间</p>}
              {idleTide && (
                <button type="button" className="tr-tide" onClick={() => onAgainst(idleTide)}>
                  <LkIcon name="tide" size={16} sw={2.8} /><span>{names[idleTide]}{range === 'all' ? '还' : `${SPAN[range]}还`}没试炼过，它正在逆流</span><LkIcon name="right" size={14} sw={2.8} />
                </button>
              )}
            </section>
          )}

          {r.byTask.length > 0 && (
            <section className="lk-card lk-s" aria-label="花在哪件事上">
              <div className="tr-card-t" style={{ marginBottom: 4 }}>花在哪件事上</div>
              {r.byTask.slice(0, 5).map((t) => (
                <div key={t.key} className="tr-tk">
                  <span className="t lk-cut">{(t.todoId && todos.find((x) => x.id === t.todoId)?.title) || t.label}</span>
                  <span className="v">{t.sessions} 场 · {fmtMinutes(t.minutes)}</span>
                </div>
              ))}
            </section>
          )}

          <section className="lk-card lk-s" aria-label="最近几场">
            <div className="tr-card-t" style={{ marginBottom: 4 }}>最近几场</div>
            {recent.map((a) => {
              const t = trialOf(a)!;
              const d = new Date(a.date);
              const gains = TRIAL_ATTRS.filter((k) => (a.pointsAwarded?.[k] ?? 0) > 0).map((k) => ({ k, n: a.pointsAwarded[k] }));
              const each = gains.map((g) => `${names[g.k]} +${g.n}`).join(' ');
              // 右边只有半行宽，还得给左边的事留地方：几项排不下就报总数
              const got = gains.length > 1 && each.length > 12 ? `${gains.length} 项 共 +${gains.reduce((s, g) => s + g.n, 0)}` : each;
              const at = t.startedAt ?? d.getTime() - t.sec * 1000;
              return (
                <div key={a.id} className="tr-tk">
                  <span className="h">{trialDayKey(d) === today ? '今天' : `${d.getMonth() + 1}/${d.getDate()}`} {fmtTime(at)}</span>
                  <span className="t lk-cut">{trialLabelOf(a) || '专注'}</span>
                  <span className="v">{t.passed ? got || fmtMinutes(trialMinutes(a)) : `${fmtMinutes(trialMinutes(a))} · 提前收工${t.fine === 'taken' ? ' −1' : ''}`}</span>
                </div>
              );
            })}
          </section>
        </div>
      )}
    </div>
  );
}
