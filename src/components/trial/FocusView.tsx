/**
 * 入夜：试炼中的那一屏（第 38 批 v）。
 *
 * 只剩这一件事——底栏、统计、清单全部退场；进度用画面讲：蓝 / 粉的月亮从细牙圆到满、黄的电视雪花散成晴天、红的幕从左拉到右。
 * 一秒只走一次字，没有一直在动的大块（一场要亮半个钟头，得省电、也不能晃眼）；二十秒没人碰，按钮退到暗处。
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { LkIcon } from '@/components/ledger/ui/icons';
import { cx } from '@/components/ledger/ui/parts';
import { starPts } from '@/components/p5r/kit';
import { P4_FLOWER_PATH } from '@/ui/p4Kit';
import {
  TRIAL_PAUSE_MAX_MIN, TRIAL_STOPWATCH_PASS_MIN, attrsOf, elapsedSec, endsAt, fmtClock, fmtMinutes, fmtTime, isPaused, pauseExpiresAt, progressOf, remainingSec,
  type TrialDayTotals, type TrialRun,
} from '@/utils/trial';
import { BigMoon, RoundMarks, Stars, tvNoise } from './art';
import { attrLine, rewardLine, whatOf, type Names, type Skin } from './shared';

// ── 红皮的钟：四个剪报字块，哪个数字变了哪一块翻一下 ──
const TILES = [
  { bg: '#f8f8f6', fg: '#000000', rot: -4, clip: 'polygon(4% 2%, 98% 0, 100% 97%, 0 100%)' },
  { bg: '#000000', fg: '#f8f8f6', rot: 3, clip: 'polygon(0 4%, 96% 0, 100% 100%, 5% 97%)' },
  { bg: '#8b857c', fg: '#000000', rot: -3, clip: 'polygon(5% 0, 100% 3%, 96% 100%, 0 96%)' },
  { bg: '#f8f8f6', fg: '#c00008', rot: 5, clip: 'polygon(0 0, 97% 5%, 100% 96%, 3% 100%)' },
] as const;
const TILES_DAY = [
  { bg: '#050505', fg: '#f8f8f6' }, { bg: '#c00008', fg: '#ffffff' }, { bg: '#8b857c', fg: '#000000' }, { bg: '#050505', fg: '#ff4a50' },
] as const;

/** 一块：刚进场的那四块是一块一块砸下来的（deal），之后哪块换了字，哪块翻一下（flip） */
const Tile = ({ ch, first, style }: { ch: string; first: boolean; style: CSSProperties }) => {
  const [deal] = useState(first);
  return <span className={deal ? 'deal' : 'flip'} style={style}>{ch}</span>;
};

export const Digits = ({ text, day }: { text: string; day?: boolean }) => {
  const first = useRef(true);
  useEffect(() => { first.current = false; }, []);
  let k = -1;
  return (
    <div className={cx('trs-digits', text.length > 5 && 'long')} role="timer" aria-label={text} data-testid="trial-clock">
      {text.split('').map((ch, i) => {
        if (ch === ':') return <u key={i} />;
        k += 1;
        const t = TILES[k % 4];
        const c = day ? TILES_DAY[k % 4] : t;
        return (
          <Tile key={`${i}-${ch}`} ch={ch} first={first.current} style={{ background: c.bg, color: c.fg, transform: `rotate(${t.rot}deg)`, clipPath: t.clip, '--rot': `${t.rot}deg`, '--i': k } as CSSProperties} />
        );
      })}
    </div>
  );
};

/** 描边大字（黄） */
export const Ol = ({ t, className, testId }: { t: string; className?: string; testId?: string }) => (
  <span className={cx('trs-ol', className)} data-t={t} data-testid={testId}>{t}</span>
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

export function FocusView(p: FocusProps) {
  const { run, now, skin, names } = p;
  const paused = isPaused(run);
  const sw = run.mode === 'stopwatch';
  const sec = elapsedSec(run, now);
  const left = remainingSec(run, now);
  const clock = fmtClock(sw ? sec : left);
  const long = clock.length > 5;
  const passed = sw && sec >= TRIAL_STOPWATCH_PASS_MIN * 60;
  const f = sw ? Math.min(1, sec / (TRIAL_STOPWATCH_PASS_MIN * 60)) : progressOf(run, now);
  const state = paused ? '已暂停' : sw ? (passed ? '已通过' : '正计时') : '试炼中';
  const end = endsAt(run);
  const tv = skin === 'p4';
  const from = `${fmtTime(run.startedAt)} ${tv ? '开播' : '开始'}`;
  const to = paused ? `${fmtTime(pauseExpiresAt(run) as number)} 自动收工` : end === null ? '' : sw ? `最晚 ${fmtTime(end)}` : `${fmtTime(end)} ${tv ? '收播' : '到点'}`;
  const pct = `${(f * 100).toFixed(2)}%`;

  const what = <div className="trs-what" data-testid="trial-what">{whatOf(run)}</div>;
  const meta = (
    <div className="trs-meta trs-in" style={{ '--i': 2 } as CSSProperties}>
      <span className="trs-chip lk-s">{attrLine(names, attrsOf(run))}</span>
      {paused
        ? <span>停满 {TRIAL_PAUSE_MAX_MIN} 分钟，就按停之前的时间收工{p.fining && '，扣 1 点'}</span>
        : <span>{run.tides?.length ? '逆境 · ' : ''}{rewardLine(run, p.totals, sec)}{p.fining && ' · 没走满 −1'}</span>}
      {!!run.strict && <span className="trs-chip quiet lk-s"><LkIcon name="flag" size={13} sw={2.4} />严格</span>}
      {(run.leaves ?? 0) > 0 && <span className="trs-chip quiet lk-s">离开 {run.leaves} 次</span>}
    </div>
  );
  const ends = <div className="trs-ends trs-in" style={{ '--i': 3 } as CSSProperties}><span>{from}</span><span>{to}</span></div>;

  return (
    <>
      <div className="trs-bg">
        {(skin === 'p3' || skin === 'neutral') && <div className="trs-sky"><Stars /></div>}
        {skin === 'p3' && <div className="trs-water" />}
        {skin === 'p4' && (
          <svg className="trs-arcs" viewBox="0 0 390 844" preserveAspectRatio="xMidYMin slice" fill="none" stroke="#ffd900" strokeOpacity=".055" strokeWidth="26" aria-hidden>
            {[150, 230, 310, 390].map((r) => <circle key={r} cx="195" cy="270" r={r} />)}
          </svg>
        )}
        {skin === 'p5' && <Deco5 />}
      </div>
      <div className="trs-col" data-testid="trial-running">
        <div className="trs-top">
          <button type="button" className="trs-ic" aria-label="收起，钟照走" onClick={p.onLeave} data-testid="trial-leave"><LkIcon name="down" size={26} sw={2.4} /></button>
          <div className="trs-marks">
            {run.series
              ? <><RoundMarks skin={skin} done={run.series.index - 1} total={run.series.total} cur={Math.max(0.03, f)} /><span>第 {run.series.index} 场</span></>
              : <span>今天第 {p.nth} 场</span>}
          </div>
        </div>

        {skin === 'p5' && <div className="trs-hd5"><b>试</b><b>炼</b><em>{paused ? '先停一下' : sw ? (passed ? '已经通过了' : '做完再走') : `这 ${fmtMinutes(Math.round(run.plannedSec / 60))}归你`}</em></div>}
        <div className="trs-art">
          {(skin === 'p3' || skin === 'neutral') && <div className="trs-moon"><BigMoon f={f} align={skin === 'p3' ? 'xMaxYMax' : 'xMidYMid'} /></div>}
          {skin === 'p4' && <Television f={f} clock={clock} long={long} state={state} paused={paused} />}
          {skin === 'p5' && (
            <>
              <div className="trs-band" aria-hidden>
                <i style={{ width: `calc(12% + ${(f * 80).toFixed(2)}%)` }} />
                <svg viewBox="0 0 54 54" style={{ left: `calc(12% + ${(f * 80).toFixed(2)}%)` }}><polygon points={starPts(27, 27, 23, -84)} fill="#f8f8f6" stroke="#000" strokeWidth="5" strokeLinejoin="round" /></svg>
              </div>
              <Digits text={clock} />
            </>
          )}
        </div>

        <div className="trs-body">
          {(skin === 'p3' || skin === 'neutral') && (
            <>
              <div className="trs-tag lk-s trs-in">{state}</div>
              <div className={cx('trs-clock', long && 'long', 'trs-in')} role="timer" aria-label={clock} data-testid="trial-clock" style={{ '--i': 1 } as CSSProperties}>{clock}</div>
              {what}
              {meta}
              <div className="trs-bar"><i style={{ width: pct }} /></div>
              {ends}
            </>
          )}
          {skin === 'p4' && (
            <>
              <div className="trs-rib trs-in">{what}</div>
              {meta}
              <div className="trs-prog">
                <div className="trk">
                  <i style={{ width: pct }} />
                  <svg width="32" height="32" viewBox="-12 -12 24 24" style={{ left: pct }} aria-hidden>
                    <path d={P4_FLOWER_PATH} fill="#ffd900" stroke="#0c0904" strokeWidth="1.8" /><circle r="4.2" fill="#f9a11b" stroke="#0c0904" strokeWidth="1.4" />
                  </svg>
                </div>
                {ends}
              </div>
            </>
          )}
          {skin === 'p5' && (
            <>
              <div className="trs-card5 lk-s">{what}{meta}</div>
              {ends}
            </>
          )}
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

// ── 黄：一台电视 ──
const FOG: ReadonlyArray<[number, string]> = [[0.12, '满屏雪花'], [0.5, '雪花正在散'], [0.86, '看得见天了'], [1, '马上就晴了'], [2, '天晴了']];
const Television = ({ f, clock, long, state, paused }: { f: number; clock: string; long: boolean; state: string; paused: boolean }) => {
  const noise = useMemo(() => tvNoise(), []);
  const haze = 0.74 * (1 - f);
  return (
    <div className="trs-tv">
      <svg className="ant" viewBox="0 0 160 46" fill="none" strokeLinecap="round" aria-hidden>
        <path d="M67 44 7 7M91 44 107 6" stroke="#0c0904" strokeWidth="11" /><path d="M67 44 7 7M91 44 107 6" stroke="#fff6d0" strokeWidth="5" />
        <circle cx="7" cy="7" r="7" fill="#ffd900" stroke="#0c0904" strokeWidth="3" /><circle cx="107" cy="6" r="7" fill="#ffd900" stroke="#0c0904" strokeWidth="3" />
      </svg>
      <div className="trs-tube">
        {noise && haze > 0.02 && <div className="snow" style={{ backgroundImage: `url(${noise})`, opacity: haze.toFixed(3) }} />}
        <div className="scan" /><div className="shade" />
        <div className="trs-osd"><Ol t="CH 04" /><Ol t={state} /></div>
        <div className={cx('trs-clock', long && 'long')} role="timer" aria-label={clock}><Ol t={clock} testId="trial-clock" /></div>
        <div className="trs-fog"><Ol t={paused ? '画面停在这儿' : (FOG.find(([m]) => f < m) as [number, string])[1]} /></div>
      </div>
    </div>
  );
};

// ── 红：台面上的碎片 ──
const Deco5 = () => (
  <svg className="trs-deco" viewBox="0 0 390 844" preserveAspectRatio="xMaxYMin slice" aria-hidden>
    <defs><pattern id="trs-ht" width="9" height="9" patternUnits="userSpaceOnUse"><circle cx="4.5" cy="4.5" r="1.7" fill="#5d564e" /></pattern></defs>
    <polygon points="210,0 390,0 390,150 262,112" fill="#c00008" /><polygon points="262,112 390,150 390,176 250,126" fill="#6d0005" />
    <rect x="0" y="64" width="120" height="120" fill="url(#trs-ht)" opacity=".55" /><rect x="286" y="560" width="104" height="110" fill="url(#trs-ht)" opacity=".5" />
    <polygon points={starPts(300, 640, 200, -76)} fill="none" stroke="#f0e9df" strokeOpacity=".07" strokeWidth="16" />
  </svg>
);
