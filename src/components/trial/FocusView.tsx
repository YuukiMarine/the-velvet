/**
 * 入夜：试炼中的那一屏（第 38 批 v）。
 *
 * 只剩这一件事——底栏、统计、清单全部退场；进度用画面讲：蓝 / 粉的月亮从细牙圆到满、黄的雪花散成晴天、红的匕首把黑幕从左划到右。
 * 一秒只走一次字，没有一直在动的大块（一场要亮半个钟头，得省电、也不能晃眼）；二十秒没人碰，按钮退到暗处。
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { LkIcon } from '@/components/ledger/ui/icons';
import { cx } from '@/components/ledger/ui/parts';
import { P4_FLOWER_PATH } from '@/ui/p4Kit';
import {
  TRIAL_PAUSE_MAX_MIN, TRIAL_STOPWATCH_PASS_MIN, attrsOf, elapsedSec, endsAt, fmtClock, fmtMinutes, fmtTime, isPaused, pauseExpiresAt, progressOf, remainingSec,
  type TrialDayTotals, type TrialRun,
} from '@/utils/trial';
import { BigMoon, RoundMarks, Stars } from './art';
import { Broadcast, Count, HpBar, Slit, Town, TubeFrame } from './scenes';
import { attrLine, rewardLine, whatOf, type Names, type Skin } from './shared';

/** 一块字：刚进场的那几块是一块一块砸下来的（deal），之后哪位换了数，哪块翻一下（flip） */
const Block = ({ ch, k, first }: { ch: string; k: number; first: boolean }) => {
  const [deal] = useState(first);
  return <span className={deal ? 'deal' : 'flip'} data-k={k % 4} style={{ '--i': k } as CSSProperties}>{ch}</span>;
};
/** 红皮的钟：剪报字块 */
export const Blocks = ({ text, day }: { text: string; day?: boolean }) => {
  const first = useRef(true);
  useEffect(() => { first.current = false; }, []);
  let k = -1;
  return (
    <div className="fb" role="timer" aria-label={text} data-long={text.length > 5 || undefined} data-day={day || undefined} data-testid="trial-clock">
      {text.split('').map((ch, i) => { if (ch === ':') return <u key={i} />; k += 1; return <Block key={`${i}-${ch}`} ch={ch} k={k} first={first.current} />; })}
    </div>
  );
};

/** 描边大字（黄）。描边用一行 SVG 字垫在底下：HTML 文字的描边只有尖角一种接法，「3」的弧顶会冒出小刺 */
export const Ol = ({ t, className, testId }: { t: string; className?: string; testId?: string }) => (
  <span className={cx('trs-ol', className)} data-testid={testId}><svg aria-hidden><text y="1">{t}</text></svg>{t}</span>
);

export interface FocusProps {
  run: TrialRun;
  now: number;
  skin: Skin;
  names: Names;
  totals: TrialDayTotals;
  /** 今天的第几场 */
  nth: number;
  settling: boolean;
  /** 现在收工真会扣 1 点（开着「没走满扣 1 点」，而且今天还扣得着） */
  fining: boolean;
  notifBlocked: boolean;
  onLeave: () => void;
  onPause: () => void;
  onResume: () => void;
  onEnd: () => void;
  /** 底下那一排小工具（音律 / 随手记 / 常亮） */
  tools: ReadonlyArray<{ key: string; icon: Parameters<typeof LkIcon>[0]['name']; label: string; on?: boolean; badge?: number; pressed?: boolean; onClick: () => void }>;
}

/** 黄皮屏幕底下那一行字幕：雪花散到哪了 */
const FOG: ReadonlyArray<[number, string]> = [[0.12, '满屏雪花'], [0.5, '雪花正在散'], [0.86, '看得见天了'], [1, '马上就晴了'], [2, '天晴了']];

export function FocusView(p: FocusProps) {
  const { run, now, skin, names } = p;
  const paused = isPaused(run);
  const sw = run.mode === 'stopwatch';
  const sec = elapsedSec(run, now);
  const left = remainingSec(run, now);
  const clock = fmtClock(sw ? sec : left);
  const passed = sw && sec >= TRIAL_STOPWATCH_PASS_MIN * 60;
  const f = sw ? Math.min(1, sec / (TRIAL_STOPWATCH_PASS_MIN * 60)) : progressOf(run, now);
  /** 平常不用说「试炼中」，看得出来；停着、正计时的时候才说一句 */
  const state = paused ? '已暂停' : sw ? (passed ? '已通过' : '正计时') : '';
  const end = endsAt(run);
  const tv = skin === 'p4', night = skin === 'p3' || skin === 'neutral';
  const from = `${fmtTime(run.startedAt)} ${tv ? '开播' : '开始'}`;
  const to = paused ? `${fmtTime(pauseExpiresAt(run) as number)} 自动收工` : end === null ? '' : sw ? `最晚 ${fmtTime(end)}` : `${fmtTime(end)} ${tv ? '收播' : '到点'}`;
  const pct = `${(f * 100).toFixed(2)}%`;

  const label = whatOf(run);
  const what = <div className="trs-what" data-testid="trial-what" data-long={[...label].length > 16 || undefined}>{label}</div>;
  const meta = (
    <div className="trs-meta trs-in" style={{ '--i': 2 } as CSSProperties}>
      {night && state && <span className="trs-chip st lk-s">{state}</span>}
      <span className="trs-chip lk-s">{attrLine(names, attrsOf(run))}</span>
      {paused
        ? <span>停满 {TRIAL_PAUSE_MAX_MIN} 分钟，就按停之前的时间收工{p.fining && '，扣 1 点'}</span>
        : <span>{run.tides?.length ? '逆境 · ' : ''}{rewardLine(run, p.totals, sec)}{p.fining && ' · 没走满 −1'}</span>}
      {!!run.strict && <span className="trs-chip quiet lk-s"><LkIcon name="flag" size={13} sw={2.4} />严格</span>}
      {(run.leaves ?? 0) > 0 && <span className="trs-chip quiet lk-s">离开 {run.leaves} 次</span>}
    </div>
  );
  /** 下面要写的多（几项属性、严格、离开、通知没开）：矮屏上把画面收小一号，别压到字 */
  const tight = [p.notifBlocked, !!run.strict || (run.leaves ?? 0) > 0, attrsOf(run).length > 1].filter(Boolean).length > 1;
  const ends = <div className="trs-ends trs-in" style={{ '--i': 3 } as CSSProperties}><span>{from}</span><span>{to}</span></div>;

  return (
    <>
      <div className="trs-bg">
        {night && <div className="trs-sky"><Stars /></div>}
        {skin === 'p3' && <div className="trs-water" />}
        {tv && <Broadcast haze={0.74 * (1 - f)} />}
      </div>
      {tv && <TubeFrame />}
      <div className="trs-col" data-testid="trial-running">
        <div className="trs-top">
          <button type="button" className="trs-ic" aria-label="收起，钟照走" onClick={p.onLeave} data-testid="trial-leave"><LkIcon name="down" size={26} sw={2.4} /></button>
          <div className="trs-marks">
            {run.series
              ? <><RoundMarks skin={skin} done={run.series.index - 1} total={run.series.total} cur={Math.max(0.03, f)} /><span>第 {run.series.index} 场</span></>
              : <span>今天第 {p.nth} 场</span>}
          </div>
        </div>

        {skin === 'p5'
          ? <div className="trs-hd5"><b>试</b><b>炼</b><em>{paused ? '先停一下' : sw ? (passed ? '已经通过了' : '做完再走') : `这 ${fmtMinutes(Math.round(run.plannedSec / 60))}归你`}</em></div>
          : <div className="trs-head"><div className="fn">{what}</div>{night && meta}</div>}
        <div className="trs-art" data-tight={tight || undefined}>
          {night && <div className="trs-moon"><BigMoon f={f} align="xMidYMid" /></div>}
          {tv && (
            <>
              <Town />
              <div className={cx('trs-clock', clock.length > 5 && 'long')} role="timer" aria-label={clock}><Ol t={clock} testId="trial-clock" /></div>
              <p className="trs-fog"><b>{state || 'CH 04'}</b>{paused ? '画面停在这儿' : (FOG.find(([m]) => f < m) as [number, string])[1]}</p>
            </>
          )}
          {skin === 'p5' && <><Blocks text={clock} /><Slit f={f} /></>}
        </div>

        <div className="trs-body">
          {night && <><Count text={clock} tick={Math.floor(sec)} />{skin === 'p3' ? <HpBar f={f} /> : <div className="trs-bar"><i style={{ width: pct }} /></div>}</>}
          {tv && (
            <>
              {meta}
              <div className="trs-prog">
                <div className="trk">
                  <i style={{ width: `calc((100% - 30px) * ${f.toFixed(4)} + 15px)` }} />
                  <svg width="34" height="34" viewBox="-12 -12 24 24" style={{ left: `calc((100% - 30px) * ${f.toFixed(4)} - 2px)` }} aria-hidden>
                    <path d={P4_FLOWER_PATH} fill="var(--tn-mark-now)" stroke="var(--bc-ink)" strokeWidth="1.8" /><circle r="4" fill="var(--tn-chip)" stroke="var(--bc-ink)" strokeWidth="1.4" />
                  </svg>
                </div>
              </div>
            </>
          )}
          {ends}
          {skin === 'p5' && <div className="trs-card5 lk-s">{what}{meta}</div>}
        </div>
        {p.notifBlocked && <p className="trs-note trs-dim2" style={{ marginTop: 10 }}>通知没开：到点不会响，回到这一屏照样结算。</p>}

        <div className="trs-tools trs-dim">
          {p.tools.map((t) => (
            <button key={t.key} type="button" className={cx('trs-tool lk-s', t.on && 'on')} aria-pressed={t.pressed} onClick={t.onClick} data-testid={`trial-tool-${t.key}`}>
              <LkIcon name={t.icon} size={18} /><span className="lk-cut">{t.label}</span>{!!t.badge && <b>{t.badge}</b>}
            </button>
          ))}
        </div>
        <div className="trs-acts trs-dim">
          <button type="button" className="trs-act pri lk-s" disabled={p.settling} onClick={paused ? p.onResume : p.onPause} data-testid="trial-pause">
            <LkIcon name={paused ? 'play' : 'hold'} size={20} />{paused ? '继续' : '暂停'}
          </button>
          <button type="button" className="trs-act lk-s" disabled={p.settling} onClick={p.onEnd} data-testid="trial-end">收工</button>
        </div>
      </div>
    </>
  );
}
