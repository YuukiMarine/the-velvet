/**
 * 试炼两页最上面的牌子，骨架一样：左边（或者屏幕里）一个大数，旁边两三样选项，底下一把尺。
 *   TimePlate  立约：试炼多久、怎么计时、连几场，尺子是刻度尺。它就是开始以后那一整屏的小号——按下开始，等于这块牌子铺满屏幕
 *   TotalPlate 战绩：这一段一共专注了多久、通过几场，尺子换成一天一根的柱子，点一根或者横着划过去看那一天
 *
 *   蓝 —— P3R 满月战的倒计时：窄体白字，错开两片红影；右边一轮月亮，拨得越久越圆
 *   黄 —— 那台老电视：数字亮在屏幕上，拨的时候一屏雪花，停稳了才清楚
 *   红 —— 匕首扎在刻度尺上：拨的时候拔起来，停在哪一格就扎进哪一格；数字是剪下来的字块
 *   自定义 —— 一张圆角卡，月亮跟主色
 * 尺寸按 390 宽的稿子写（plate.css 里的 --u）。
 */
import { useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { Crack, Dagger } from '@/components/hero/Dagger';
import { Telly } from '@/components/hero/Telly';
import { starPts } from '@/components/p5r/kit';
import { P4_FLOWER_PATH } from '@/ui/p4Kit';
import { copyText } from '@/i18n/core';
import { useBoldness } from '@/utils/boldness';
import { triggerLightHaptic } from '@/utils/feedback';
import { TRIAL_CUSTOM_MAX, TRIAL_CUSTOM_MIN, TRIAL_CUSTOM_STEP, TRIAL_PRESETS, TRIAL_ROUNDS_MAX, TRIAL_STOPWATCH_CAP_MIN, TRIAL_STOPWATCH_PASS_MIN, fmtMinutes, type TrialMode } from '@/utils/trial';
import { bigMinutes, type TrialBar, type TrialRange } from '@/utils/trialReport';
import { BigMoon } from './art';
import { Ruler } from './Ruler';
import type { Skin } from './shared';
import './plate.css';

const MINUTES: readonly number[] = Array.from({ length: (TRIAL_CUSTOM_MAX - TRIAL_CUSTOM_MIN) / TRIAL_CUSTOM_STEP + 1 }, (_, i) => TRIAL_CUSTOM_MIN + i * TRIAL_CUSTOM_STEP);
const MODES: ReadonlyArray<[TrialMode, string]> = [['countdown', '倒计时'], ['stopwatch', '正计时']];
const ROUNDS = Array.from({ length: TRIAL_ROUNDS_MAX }, (_, i) => i + 1);

/** 连几场就点亮几枚：蓝、自定义是月亮，黄是花，红是星 */
const Pip = ({ skin }: { skin: Skin }) => (
  <svg viewBox="-12 -12 24 24" aria-hidden>
    {skin === 'p4' ? <><path className="a" d={P4_FLOWER_PATH} /><circle className="b" r="3.6" /></> : skin === 'p5' ? <polygon className="a" points={starPts(0, 0, 11)} /> : <circle className="a" r="8.6" />}
  </svg>
);

/** 屏幕里的天和数字（Telly 的格子：玻璃在 32…294 × 34…266） */
const Shown = ({ text, sub }: { text: string; sub?: string }) => (
  <>
    <path fill="var(--tv-sky, #18a0ff)" d="M20 20H306V280H20Z" /><path fill="var(--tv-sky2, #7ad4ff)" d="M20 226 306 176V280H20Z" />
    <path fill="var(--tv-cloud, #fff)" d="M18 270c10-20 34-22 46-8 6-22 44-28 58-6 18-10 40-2 42 12 14-8 34 0 36 10 30-2 60 2 110-6v20H18ZM214 74c4-14 24-18 32-6 8-10 26-8 30 6 14-2 22 8 20 18h-92c-6-8 0-18 10-18Z" />
    <g className="tp-tvn" textAnchor="middle">
      <text x="163" y={sub ? 192 : 184} fontSize={text.length > 3 ? 92 : text.length > 2 ? 132 : 172}>{text}</text>
      {sub && <text x="163" y="242" fontSize="34">{sub}</text>}
    </g>
  </>
);

/** 字块：哪一位换了数，哪一块翻一下 */
const Tiles = ({ text }: { text: string }) => (
  <span className="tp-tiles" data-n={text.length}>
    {text.split('').map((ch, i) => (ch === ':' ? <u key={i} /> : <i key={`${i}${ch}`} data-k={i % 4}>{ch}</i>))}
  </span>
);

/** 牌子上的主角和大数字。clock = 数字后面跟「:00」（蓝频道的倒计时）；more = 小一号的第二截（「5 分」） */
const Face = ({ skin, text, unit, more, clock, f }: { skin: Skin; text: string; unit?: string; more?: readonly [string, string]; clock?: boolean; f: number }) => skin === 'p4' ? (
  <Telly className="tp-tv" specs={false} ears={[-60, 56]} lit={<Shown text={text} sub={more ? `${unit} ${more[0]} ${more[1]}` : unit} />} />
) : skin === 'p5' ? (
  <div className="tp-num" aria-hidden><Tiles text={text} />{unit && <small>{unit}{more && ` ${more[0]} ${more[1]}`}</small>}</div>
) : (
  <>
    <div className="tp-moon" aria-hidden><BigMoon f={f} tilt={-18} align="xMidYMid" /></div>
    <div className="tp-num" aria-hidden><b data-n={text.length}>{text}</b>{clock ? <small>:00</small> : <><i>{unit}</i>{more && <><small>{more[0]}</small><i>{more[1]}</i></>}</>}</div>
  </>
);
const Knife = () => <><svg className="tp-crack" viewBox="-100 -100 200 200"><Crack /></svg><Dagger className="tp-knife" halo={10} /></>;
const cls = (skin: Skin) => `tp tp-${skin === 'neutral' ? 'p0' : skin}`;

export function TimePlate({ skin, mode, onMode, minutes, onMinutes, rounds, onRounds, wraps }: {
  skin: Skin;
  mode: TrialMode; onMode: (m: TrialMode) => void;
  minutes: number; onMinutes: (m: number) => void;
  rounds: number; onRounds: (n: number) => void;
  /** 「20:56 收工」 */
  wraps: string;
}) {
  const [moving, setMoving] = useState(false);
  const anim = useBoldness(), countdown = mode === 'countdown', bare = skin === 'p3' || skin === 'neutral';
  return (
    <section className={cls(skin)} aria-label="多久" data-mode={mode} data-moving={moving || undefined} data-still={!anim || undefined}>
      <div className="tp-in">
        <Face skin={skin} text={countdown ? String(minutes) : bare ? '00' : '00:00'} unit={countdown ? copyText('分钟') : undefined} clock={bare} f={countdown ? minutes / TRIAL_CUSTOM_MAX : 0} />
        {countdown && <span className="sr-only" data-testid="trial-minutes">{minutes}</span>}
        <div className="tp-mode" role="group" aria-label="怎么计时">
          {MODES.map(([k, label]) => <button key={k} type="button" aria-pressed={mode === k} onClick={() => onMode(k)}><span>{copyText(label)}</span></button>)}
        </div>
        {countdown && (
          <div className="tp-quick" role="group" aria-label="常用时长">
            {TRIAL_PRESETS.map((m) => <button key={m} type="button" aria-pressed={minutes === m} aria-label={`${m} 分钟`} onClick={() => onMinutes(m)}><span>{m}</span></button>)}
          </div>
        )}
        <div className="tp-rule">
          {countdown
            ? <Ruler values={MINUTES} value={minutes} onChange={onMinutes} onMoving={setMoving} label="试炼多久" needle={skin === 'p5' ? <Knife /> : undefined} />
            : <>{skin === 'p5' && <span className="nd" aria-hidden><Knife /></span>}<p className="tp-sw">做完了自己收工。<span>满 {TRIAL_STOPWATCH_PASS_MIN} 分钟算通过，</span><span>最长 {fmtMinutes(TRIAL_STOPWATCH_CAP_MIN)}。</span></p></>}
        </div>
        {countdown && (
          <div className="tp-run">
            <span className="l">连续</span>
            <span className="p" role="group" aria-label="连续几场">
              {ROUNDS.map((n) => <button key={n} type="button" aria-pressed={rounds === n} aria-label={`${n} 场`} data-on={n <= rounds || undefined} style={{ '--i': n } as CSSProperties} onClick={() => onRounds(n)}><Pip skin={skin} /></button>)}
            </span>
            <b>{rounds} 场</b>
            <em data-testid="trial-wraps">{wraps}</em>
          </div>
        )}
      </div>
    </section>
  );
}

const RANGES: ReadonlyArray<[TrialRange, string]> = [['week', '周'], ['month', '月'], ['all', '全部']];
/** 一根柱子是哪天（哪个月） */
const dayOf = (key: string): string => { const [y, m, d] = key.split('-').map(Number); return d ? `${m}/${d}` : `${y}/${m}`; };

export function TotalPlate({ skin, range, onRange, minutes, bars, f, facts, label }: {
  skin: Skin;
  range: TrialRange; onRange: (r: TrialRange) => void;
  minutes: number;
  bars: readonly TrialBar[];
  /** 通过的占几成：月亮圆多少 */
  f: number;
  facts: ReactNode[];
  /** 「这周专注 3 小时」 */
  label: string;
}) {
  const anim = useBoldness();
  const [[big, unit], rest] = bigMinutes(minutes);
  // 读哪一根：换了范围就回到最后那根（今天 / 这个月）
  const [at, setAt] = useState<{ range: TrialRange; i: number }>({ range, i: -1 });
  const i = at.range === range && at.i >= 0 && at.i < bars.length ? at.i : bars.length - 1;
  const go = (n: number) => { const next = Math.max(0, Math.min(bars.length - 1, n)); if (next !== i) { triggerLightHaptic(); setAt({ range, i: next }); } };
  const read = (e: PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); go(Math.floor(((e.clientX - r.left) / r.width) * bars.length)); };
  const top = Math.max(25, ...bars.map((b) => b.minutes)), one = bars[i];
  const said = one ? `${one.now ? one.label : dayOf(one.key)} · ${one.minutes ? fmtMinutes(one.minutes) : copyText('没有试炼')}` : '';
  return (
    <section className={cls(skin)} aria-label={label} data-total data-none={bars.every((b) => !b.minutes) || undefined} data-still={!anim || undefined}>
      <div className="tp-in">
        <Face skin={skin} text={big} unit={unit} more={big.length < 3 ? rest : undefined} f={f} />
        <span className="sr-only" data-testid="trial-total">{fmtMinutes(minutes)}</span>
        <div className="tp-mode" role="group" aria-label="看多久的">
          {RANGES.map(([k, name]) => <button key={k} type="button" aria-pressed={range === k} onClick={() => onRange(k)}><span>{copyText(name)}</span></button>)}
        </div>
        <ul className="tp-facts">{facts.map((x, k) => <li key={k}>{x}</li>)}</ul>
        <div className="tp-rule">
          {skin === 'p5' && <span className="nd" aria-hidden><Knife /></span>}
          <p className="tp-read" aria-hidden>{said}</p>
          <div
            className="tp-cols" data-thin={bars.length > 12 || undefined} style={{ '--n': bars.length } as CSSProperties}
            role="slider" tabIndex={0} aria-label="哪一天" aria-valuemin={1} aria-valuemax={bars.length} aria-valuenow={i + 1} aria-valuetext={said}
            onPointerDown={read} onPointerMove={(e) => { if (e.buttons || e.pointerType === 'touch') read(e); }}
            onKeyDown={(e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); go(i + d); } }}
          >
            {bars.map((b, k) => <span key={b.key} data-on={k === i || undefined} style={{ '--h': b.minutes ? Math.max(0.06, b.minutes / top).toFixed(3) : 0, '--i': k } as CSSProperties}><i /><b>{b.label}</b></span>)}
          </div>
        </div>
      </div>
    </section>
  );
}
