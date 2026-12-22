/**
 * 歇：天亮（第 38 批 v）。瞟一眼就知道现在是该做事还是该歇着。
 * 一轮里：到点自动接下一场，可以换一件、提前开、或者不接了。单独歇的：歇完就收，想接着来就点一下。
 */
import { useMemo, type CSSProperties } from 'react';
import { LkIcon } from '@/components/ledger/ui/icons';
import { cx } from '@/components/ledger/ui/parts';
import { P4_FLOWER_PATH } from '@/ui/p4Kit';
import { endsAt, fmtClock, fmtMinutes, fmtTime, progressOf, remainingSec, type TrialRun } from '@/utils/trial';
import { RoundMarks } from './art';
import { Digits, Ol } from './FocusView';
import { whatOf, type Skin } from './shared';

const TIPS = ['站起来走两步，看看远处', '喝口水，动动肩膀和脖子', '先别刷手机，让眼睛歇一会儿', '推开窗，换口气'];

export function RestView({ run, now, skin, passedToday, hasLast, onLeave, onSkip, onStop, onSwap, onLast }: {
  run: TrialRun;
  now: number;
  skin: Skin;
  passedToday: number;
  /** 刚才那场还翻得出来 */
  hasLast: boolean;
  onLeave: () => void;
  onSkip: () => void;
  onStop: () => void;
  onSwap: () => void;
  onLast: () => void;
}) {
  const clock = fmtClock(remainingSec(run, now));
  const s = run.series;
  // 同一次歇着只说一句，下一次换一句
  const tip = useMemo(() => TIPS[Math.floor(run.startedAt / 60_000) % TIPS.length], [run.startedAt]);
  const end = endsAt(run);
  return (
    <>
      <div className="trs-bg">
        {skin === 'p3' && <div className="trs-day" />}
        {skin === 'p5' && <DecoRest />}
      </div>
      <div className="trs-col" data-testid="trial-running">
        <div className="trs-top">
          <button type="button" className="trs-ic" aria-label="收起，钟照走" onClick={onLeave} data-testid="trial-leave"><LkIcon name="down" size={26} sw={2.4} /></button>
          <div className="trs-marks">{s && <RoundMarks skin={skin} done={s.index} total={s.total} cur={0} />}<span>今天通过 {passedToday} 场</span></div>
        </div>
        {skin === 'p5' && <div className="trs-hd5"><b>歇</b><b>着</b><em>{end ? `${fmtTime(end)} ${s ? '接着来' : '歇完'}` : '透口气'}</em></div>}
        <div className="trs-art">
          {skin !== 'p5' && <Sun flower={skin === 'p4'} align={skin === 'p3' ? 'xMaxYMid' : 'xMidYMid'} />}
          {skin === 'p3' && <div className="trs-slash" />}
          {skin === 'p5' && <><div className="trs-band" aria-hidden><i style={{ width: `${(12 + progressOf(run, now) * 80).toFixed(2)}%` }} /></div><Digits text={clock} day /></>}
        </div>
        <div className="trs-body">
          {skin !== 'p5' && (
            <>
              <div className="trs-tag lk-s trs-in">歇一会儿</div>
              {skin === 'p4'
                ? <div className={cx('trs-clock', clock.length > 5 && 'long')} role="timer" aria-label={clock}><Ol t={clock} testId="trial-clock" /></div>
                : <div className={cx('trs-clock', clock.length > 5 && 'long', 'trs-in')} role="timer" aria-label={clock} data-testid="trial-clock" style={{ '--i': 1 } as CSSProperties}>{clock}</div>}
            </>
          )}
          <div className="trr-tip trs-in" style={{ '--i': 2 } as CSSProperties}>{tip}</div>
          {hasLast && <button type="button" className="trr-link" onClick={onLast} data-testid="trial-last">刚才那场<LkIcon name="right" size={15} sw={2.4} /></button>}
          {s && (
            <div className="trr-next lk-s trs-in" style={{ '--i': 3 } as CSSProperties}>
              <div className="g">
                <div className="a">{end ? fmtTime(end) : ''} 自动接第 {s.index + 1} 场</div>
                <div className="b lk-cut">{whatOf(run)} · {fmtMinutes(s.minutes)}</div>
              </div>
              <button type="button" onClick={onSwap} data-testid="trial-swap">换一件</button>
            </div>
          )}
        </div>
        <div className="trs-acts">
          <button type="button" className="trs-act pri lk-s" onClick={onSkip} data-testid="trial-skip-rest"><LkIcon name="play" size={18} />{s ? '现在就开' : '再来一场'}</button>
          <button type="button" className="trs-act lk-s" onClick={onStop} data-testid="trial-stop">{s ? '不接了' : '到此为止'}</button>
        </div>
      </div>
    </>
  );
}

const Sun = ({ flower, align }: { flower: boolean; align: string }) => (
  <div className="trs-sun">
    <svg viewBox="-108 -108 216 216" preserveAspectRatio={`${align} meet`} aria-hidden>
      <defs><radialGradient id="trr-h"><stop offset="0" stopColor="var(--tr-halo)" /><stop offset=".6" stopColor="var(--tr-halo)" stopOpacity=".72" /><stop offset="1" stopColor="var(--tr-halo)" stopOpacity="0" /></radialGradient></defs>
      <circle r="172" fill="url(#trr-h)" opacity={flower ? 0.5 : 0.9} />
      {flower
        ? <><path d={P4_FLOWER_PATH} transform="scale(8.7)" fill="#fff6d0" /><path d={P4_FLOWER_PATH} transform="scale(7.9)" fill="#f9a11b" /><circle r="35" fill="#fff6d0" /></>
        : <circle r="98" fill="var(--tr-sun)" />}
    </svg>
  </div>
);

const DecoRest = () => (
  <svg className="trs-deco" viewBox="0 0 390 844" preserveAspectRatio="xMidYMin slice" aria-hidden>
    <defs><pattern id="trr-ht" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="1.7" fill="#cfc6b5" /></pattern></defs>
    <rect x="0" y="64" width="120" height="120" fill="url(#trr-ht)" /><rect x="286" y="560" width="104" height="110" fill="url(#trr-ht)" />
  </svg>
);
