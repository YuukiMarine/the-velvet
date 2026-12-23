/** 成长总结的头一页（第 38 批 dd）：先看见这一期的数，再决定请谁写、写不写 */
import { Suspense, lazy, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { LkIcon } from '@/components/ledger/ui/icons';
import { LkBtn, LkChips, LkSeg, LkSwitchRow, cx } from '@/components/ledger/ui/parts';
import { useAppStore } from '@/store';
import type { PeriodSummary } from '@/types';
import { aiConfigured } from '@/utils/aiClient';
import { forOthers } from '@/utils/healthBorn';
import { freshUnreadSummary } from '@/utils/reportNotice';
import { askSettingsSection } from '@/utils/settingsUi';
import { annualSummaryOf, annualTeaserYear, annualWindowYear } from '@/utils/summaryAI';
import { type PeriodDay, type PeriodRange, type PickPeriod, firstOffset, lettersOf, periodAt, periodStats, periodWord, rangeShort } from '@/utils/summaryPeriods';
import { LetterRow } from './ListView';
import { signed } from './letter';
import { WriterMark, askTo, useWriters } from './writers';

const AnnualEntry = lazy(() => import('@/components/annual/SummaryAnnual').then(m => ({ default: m.AnnualEntry })));
const AnnualTease = lazy(() => import('@/components/annual/SummaryAnnual').then(m => ({ default: m.YearTeaseCard })));

export interface HomePick { period: PickPeriod; offset: number }
export const firstPick = (period: PickPeriod): HomePick => {
  const { activities, settings } = useAppStore.getState();
  return { period, offset: firstOffset(activities, period, settings.summaryIncludeSpecial === true) };
};
const usePeriod = (pick: HomePick) => {
  const { acts, special } = useAppStore(useShallow(s => ({ acts: s.activities, special: s.settings.summaryIncludeSpecial === true })));
  const range = useMemo(() => periodAt(pick.period, pick.offset), [pick.period, pick.offset]);
  const stats = useMemo(() => periodStats(acts, range, special), [acts, range, special]);
  /** 没算进去的那些（升级、成就、战场……）有几条 */
  const left = useMemo(() => (stats.count || special ? 0 : periodStats(acts, range, true).count), [acts, range, special, stats.count]);
  /** 手机替他记的那几条（第 38 批 kk）：这里的数算上它们，写信的人一条都看不到 */
  const born = useMemo(() => { const seen = forOthers(acts); return seen.length === acts.length ? 0 : stats.count - periodStats(seen, range, special).count; }, [acts, range, special, stats.count]);
  return { range, stats, left, born };
};

const WD = ['一', '二', '三', '四', '五', '六', '日'];

/** 每天记了几条。一周七根，一月一天一根细的；最多的那天亮着，还没到的日子淡一些 */
function Bars({ days, period }: { days: PeriodDay[]; period: PickPeriod }) {
  const month = period === 'month', max = days.reduce((m, d) => Math.max(m, d.n), 0), best = max ? days.findIndex(d => d.n === max) : -1;
  const mark = (i: number) => (month ? (i === 0 || i === 9 || i === 19 || i === days.length - 1 ? String(i + 1) : '') : WD[i]);
  return (
    <div className={cx('bars', month && 'm')} role="img" aria-label={max ? `每天记了几条，最多的是${month ? ` ${best + 1} 日` : `周${WD[best]}`}，${max} 条` : '每天都还没有记录'}>
      {days.map((d, i) => (
        <span key={d.key} className={d.future ? 'fut' : undefined}>
          <u style={{ height: d.n ? Math.max(6, Math.round((d.n / max) * 48)) : 3, animationDelay: `${i * (month ? 6 : 26)}ms` }} className={cx(i === best && 'top1', !d.n && 'zero')} />
          {mark(i) && <i>{mark(i)}</i>}
        </span>
      ))}
    </div>
  );
}

function WeekCard({ range, stats, left, born, period, letters, onOpen }: {
  range: PeriodRange; stats: ReturnType<typeof periodStats>; left: number; born: number; period: PickPeriod; letters: PeriodSummary[]; onOpen: (s: PeriodSummary) => void;
}) {
  const names = useAppStore(s => s.settings.attributeNames), word = periodWord(range);
  return (
    <div>
      <div className="lk-card lk-s wk" data-testid="summary-stats">
        {stats.count ? (
          <div key={range.startDate} className="in">
            <div className="nums">
              <span><b className="lk-num">{stats.count}</b><i>条记录</i></span>
              <span><b className="lk-num">{signed(stats.points)}</b><i>点数</i></span>
              {stats.top && <span><b className="cn">{names[stats.top]}</b><i>长得最多</i></span>}
            </div>
            <Bars days={stats.days} period={period} />
            {born > 0 && <p className="born" data-testid="summary-born">{born < stats.count ? `其中 ${born} 条是手机记的，写信的人看不到` : <>都是手机记的，写信的人看不到。<span className="inline-block">自己记上几条，再请人来写</span></>}</p>}
          </div>
        ) : (
          <div key={range.startDate} className="none">
            <b>{word}还没有记录</b>
            <i>{left ? `只有 ${left} 条升级、成就之类的，打开最下面那个开关就算进去` : '记上几条，再请人来写'}</i>
          </div>
        )}
      </div>
      {letters.length > 0 && <button type="button" className="lk-link had" onClick={() => onOpen(letters[0])} data-testid="summary-written">{word}写过{letters.length > 1 ? ` ${letters.length} 封` : '一封'}了，看看<LkIcon name="right" size={15} sw={2.4} /></button>}
    </div>
  );
}

function WhoWrites({ onSettings }: { onSettings: () => void }) {
  const { active, faces, nav, more } = useWriters(), update = useAppStore(s => s.updateSettings), deliberate = useAppStore(s => !!s.settings.summaryDeliberate);
  const outside = [...faces, nav].some(w => w.id === active.id), [open, setOpen] = useState(!outside);
  const pick = (id: string) => void update({ summaryActivePresetId: id });
  const label = (w: { id: string; name: string }) => (more.filter(x => x.name === w.name).length > 1 ? `${w.name} ${more.indexOf(more.find(x => x.id === w.id)!) + 1}` : w.name);
  const face = (w: { id: string; name: string }) => (
    <button key={w.id} type="button" role="radio" aria-checked={active.id === w.id} aria-label={w.name} title={w.name} className="lk-s" onClick={() => pick(w.id)}><WriterMark id={w.id} name={w.name} /></button>
  );
  return (
    <div>
      <div className="lb"><span className="lk-lbl">谁来写</span><b className="lk-cut">{active.name}</b>{active.line && <i className="lk-cut">{active.line}</i>}</div>
      <div className="who" role="radiogroup" aria-label="谁来写">
        {faces.map(face)}
        {face(nav)}
        <button type="button" className={cx('lk-s more', !outside && 'on')} aria-label="别的风格" aria-expanded={open} onClick={() => setOpen(o => !o)}><LkIcon name="dots" size={22} sw={2.4} /></button>
      </div>
      {open && (
        <div className="others">
          {more.length > 0 && <LkChips label="别的风格" required options={more.map(label)} value={more.some(w => w.id === active.id) ? label(active) : ''} onChange={v => { const w = more.find(x => label(x) === v); if (w) pick(w.id); }} />}
          <button type="button" className="lk-link" onClick={onSettings}>自己写一种<LkIcon name="right" size={15} sw={2.4} /></button>
        </div>
      )}
      {deliberate && <p className="lk-fine deep">开着「深思熟虑」：写得更贴，要多等一会儿。</p>}
    </div>
  );
}

export function HomeView({ pick, onPick, onOpen, onSettings }: { pick: HomePick; onPick: (p: HomePick) => void; onOpen: (s: PeriodSummary) => void; onSettings: (to: 'ai' | 'summary') => void }) {
  const { settings, summaries, updateSettings } = useAppStore(useShallow(s => ({ settings: s.settings, summaries: s.summaries, updateSettings: s.updateSettings })));
  const { range, stats, left, born } = usePeriod(pick), unit = pick.period === 'week' ? '周' : '月';
  const letters = useMemo(() => lettersOf(summaries, range), [summaries, range]);
  const fresh = freshUnreadSummary(summaries), year = annualWindowYear(), soon = year === null ? annualTeaserYear() : null;
  return (
    <div className="lk lk-form sm-home">
      {/* 新写好、还没看的：顶上一行，点了直接打开 */}
      {fresh && <LetterRow s={fresh} fresh onClick={() => onOpen(fresh)} />}
      {/* 年终总结（第 38 批 bb）：12/1～12/23 是预告，12/24～1 月底点开直接放。高度先占好，卡来了不跳 */}
      {soon !== null && <Suspense fallback={<div style={{ height: 116 }} />}><AnnualTease year={soon} /></Suspense>}
      {year !== null && <Suspense fallback={<div style={{ height: annualSummaryOf(summaries, year) ? 104 : 178 }} />}><AnnualEntry year={year} saved={annualSummaryOf(summaries, year)} canWrite={aiConfigured(settings)} onRead={onOpen} /></Suspense>}
      <div>
        <div className="top">
          <LkSeg label="一周还是一月" value={pick.period} onChange={p => { if (p !== pick.period) onPick(firstPick(p)); }} items={[{ key: 'week', label: '一周' }, { key: 'month', label: '一月' }]} />
          <span className="step">
            <button type="button" aria-label={`上一${unit}`} onClick={() => onPick({ ...pick, offset: pick.offset - 1 })}><LkIcon name="left" size={18} sw={2.6} /></button>
            <b className="lk-tn" aria-live="polite">{rangeShort(range)}</b>
            <button type="button" aria-label={`下一${unit}`} disabled={pick.offset >= 0} onClick={() => onPick({ ...pick, offset: Math.min(0, pick.offset + 1) })}><LkIcon name="right" size={18} sw={2.6} /></button>
          </span>
        </div>
        <WeekCard range={range} stats={stats} left={left} born={born} period={pick.period} letters={letters} onOpen={onOpen} />
      </div>
      <WhoWrites onSettings={() => onSettings('summary')} />
      <div className="sw">
        <LkSwitchRow checked={settings.summaryAutoWrite !== false} onChange={v => void updateSettings({ summaryAutoWrite: v })} label="每一期自动写好" sub="一周、一月过完就写，提醒你一次" />
        <LkSwitchRow checked={settings.summaryIncludeSpecial === true} onChange={v => void updateSettings({ summaryIncludeSpecial: v })} label="升级、成就也算进去" sub="还有战场、本周目标、逆流" />
      </div>
    </div>
  );
}

/** 底下那颗大按钮：请谁写哪一期；没配 AI 就带去配；手上已经有一封，就回到那一封 */
export function HomeFoot({ pick, job, onWrite, onJob, onSettings }: { pick: HomePick; job: 'running' | 'draft' | null; onWrite: (r: PeriodRange) => void; onJob: () => void; onSettings: (to: 'ai') => void }) {
  const ai = useAppStore(s => aiConfigured(s.settings)), summaries = useAppStore(s => s.summaries), { active } = useWriters(), { range, stats, born } = usePeriod(pick);
  if (job) return <div className="lk lk-form"><LkBtn tone="pri" main icon="pen" onClick={onJob} data-testid="summary-back-job">{job === 'running' ? '回到正在写的那封' : '回到还没存的那封'}</LkBtn></div>;
  if (!ai) {
    return (
      <div className="lk lk-form sm-foot">
        <p className="lk-fine">信是 AI 写的，要先配好；上面这些数不用。</p>
        <LkBtn tone="pri" main icon="arrow" onClick={() => onSettings('ai')} data-testid="summary-to-ai">去配 AI 服务</LkBtn>
      </div>
    );
  }
  const again = lettersOf(summaries, range).length > 0;
  return <div className="lk lk-form"><LkBtn tone="pri" main icon="pen" disabled={stats.count <= born} onClick={() => onWrite(range)} data-testid="summary-generate">{askTo(active.name)}{again ? '再写一封' : `写${periodWord(range)}`}</LkBtn></div>;
}

export const goSettings = (to: 'ai' | 'summary'): void => { askSettingsSection(to); useAppStore.getState().setCurrentPage('settings'); };
