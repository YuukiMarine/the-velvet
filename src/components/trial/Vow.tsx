/**
 * 立约那一屏的画面：一屏只说一件事——多久，做什么（12-27 作者定的，以前十来组东西一样重，像在填表）。
 *   蓝 —— 满月战：倒计时顶着一轮大月亮，要做的那件事是斜着插进来的一道白
 *   黄 —— 一整台老电视：数字亮在屏幕上，要做的事是压在电视底下的节目条；拨的时候一屏雪花
 *   红 —— 一张预告函：数字是剪下来的字块，事情写在函上，匕首扎着它；拨的时候刀拔起来，停稳了再扎回去
 *   自定义 —— 一张圆角卡，同样的排法，颜色跟主色
 * 怎么计时、记在哪几项、连几场、音律、常亮、严格都在下面那一行里，点开再调（HowPop）。
 * 尺寸按 390 宽的稿子写（vow.css 里的 --u）。
 */
import type { CSSProperties, ReactNode } from 'react';
import { Crack, Dagger } from '@/components/hero/Dagger';
import { Telly } from '@/components/hero/Telly';
import { emOf } from '@/components/cheer/fit';
import { LkIcon } from '@/components/ledger/ui/icons';
import { LkPop } from '@/components/ledger/ui/Pop';
import { LkSeg, LkSwitchRow } from '@/components/ledger/ui/parts';
import { copyText } from '@/i18n/core';
import type { AttributeId } from '@/types';
import { TRIAL_ATTRS, TRIAL_ATTR_MAX, TRIAL_PRESETS, TRIAL_ROUNDS_MAX, TRIAL_STOPWATCH_CAP_MIN, TRIAL_STOPWATCH_PASS_MIN, TRIAL_STRICT_AWAY_SEC, fmtMinutes, type TrialMode } from '@/utils/trial';
import { BigMoon } from './art';
import { Pip, Shown, Tiles } from './Plate';
import type { Names, Skin } from './shared';
import './vow.css';

const MODES: ReadonlyArray<{ key: TrialMode; label: string }> = [{ key: 'countdown', label: '倒计时' }, { key: 'stopwatch', label: '正计时' }];
export const modeName = (m: TrialMode): string => copyText(MODES.find((x) => x.key === m)!.label);

/** 正计时没有尺子可拨，那一格写它怎么算 */
export const StopNote = () => <p className="vw-sw">做完了自己收工。<span>满 {TRIAL_STOPWATCH_PASS_MIN} 分钟算通过，</span><span>最长 {fmtMinutes(TRIAL_STOPWATCH_CAP_MIN)}。</span></p>;

/** 主角 + 大数字；children 是要做的那件事（VowWhat）。f = 月亮圆多少 */
export const VowHero = ({ skin, mode, minutes, f, children }: { skin: Skin; mode: TrialMode; minutes: number; f: number; children: ReactNode }) => {
  const count = mode === 'countdown', unit = copyText('分钟');
  return (
    <section className="vw-hero" aria-label="多久，做什么">
      {skin === 'p4' ? <Telly className="vw-tv" specs={false} ears={[-68, 61]} lit={<Shown big text={count ? String(minutes) : '00:00'} sub={count ? unit : undefined} />} />
        : skin === 'p5' ? <i className="vw-burst" aria-hidden />
        : <div className="vw-moon" aria-hidden><BigMoon f={count ? f : 0} tilt={-18} align="xMidYMid" /></div>}
      <div className="vw-card">
        {skin === 'p5' ? <div className="vw-num" aria-hidden><Tiles text={count ? String(minutes) : '00:00'} />{count && <small>{unit}</small>}</div>
          : skin !== 'p4' && <div className="vw-num" aria-hidden><b data-n={count ? String(minutes).length : 2}>{count ? minutes : '00'}</b><small>:00</small></div>}
        {children}
      </div>
      {skin === 'p5' && <span className="vw-stab" aria-hidden><svg className="vw-crack" viewBox="-100 -100 200 200"><Crack /></svg><Dagger className="vw-knife" halo={10} /></span>}
      {count && <span className="sr-only" data-testid="trial-minutes">{minutes}</span>}
    </section>
  );
};

/** 要做的那件事。自己写的直接在条上打字；挑来的任务写成两行（大事件那种「哪件事：哪一步」拆开），点它换一件 */
export const VowWhat = ({ label, bound, sub, left, hint, onText, onPick, onClear }: {
  label: string; /** 绑着任务 / 大事件的一步：标题、步骤 */ bound?: readonly [string, string]; /** 底下那行小字 */ sub?: ReactNode; /** 还有几件能挑 */ left: number;
  hint: string; onText: (s: string) => void; onPick: () => void; onClear: () => void;
}) => {
  const said = bound ? bound[0] : label, fs = (n: number) => ({ '--em': Math.max(1, emOf(said || hint, 0.56)).toFixed(2), '--fs': n }) as CSSProperties;
  return (
    <div className="vw-what" data-chosen={label ? '' : undefined}>
      {bound
        ? <button type="button" className="t" style={fs(25)} onClick={onPick} aria-label={`${copyText('试炼做什么')}：${label}`}><b key={label}>{bound[0]}</b>{(bound[1] || sub) && <em>{bound[1] || sub}</em>}</button>
        : (
          <label className="t" style={fs(label ? 25 : 21)}>
            <input id="trial-label" data-plain value={label} maxLength={60} placeholder={hint} aria-label="试炼做什么" enterKeyHint="done"
              onChange={(e) => onText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }} />
            {sub && <em>{sub}</em>}
          </label>
        )}
      {label && <button type="button" className="x" aria-label="清掉" onClick={onClear}><LkIcon name="x" size={17} sw={2.6} /></button>}
      {left > 0 && <button type="button" className="more" onClick={onPick} data-testid="trial-more"><span>还有 {left} 件</span><LkIcon name="right" size={13} sw={2.8} /></button>}
    </div>
  );
};

/** 别的都收在这一行：怎么计时、记在哪、连几场、放什么声音、几点收工。整行是一颗键 */
export const VowSum = ({ mode, into, tide, rounds, sound, wraps, onOpen }: { mode: TrialMode; into: string; tide: boolean; rounds: number; sound: string; wraps: string; onOpen: () => void }) => (
  <button type="button" className="vw-sum" aria-haspopup="dialog" onClick={onOpen} data-testid="trial-how">
    <span className="m">{modeName(mode)}</span>
    <span className="k"><i>记在</i><b>{tide && <LkIcon name="tide" size={13} sw={3} />}<span className="lk-cut">{into}</span></b></span>
    {mode === 'countdown' && <span className="r"><i>连续</i><b>{rounds} 场</b></span>}
    {sound && <span className="s"><LkIcon name="music" size={15} /><span className="sr-only">音律 {sound}</span></span>}
    <em data-testid="trial-wraps">{wraps}</em>
    <u aria-hidden />
  </button>
);

export function HowPop({ open, onClose, skin, names, mode, onMode, minutes, onMinutes, rounds, onRounds, wraps, attrs, points, onAttr, tides, tideGone, sound, onSound, awake, onAwake, strict, onStrict }: {
  open: boolean; onClose: () => void; skin: Skin; names: Names;
  mode: TrialMode; onMode: (m: TrialMode) => void; minutes: number; onMinutes: (m: number) => void; rounds: number; onRounds: (n: number) => void; wraps: string;
  attrs: readonly AttributeId[]; points: Partial<Record<AttributeId, number>>; onAttr: (id: AttributeId) => void; tides: readonly AttributeId[]; tideGone: boolean;
  sound: string; onSound: () => void; /** 没给 = 这台设备管不了屏幕 / 查不到离开 */ awake?: boolean; onAwake: (v: boolean) => void; strict?: boolean; onStrict: (v: boolean) => void;
}) {
  const count = mode === 'countdown';
  return (
    <LkPop open={open} onClose={onClose} title={copyText('怎么试炼')} testId="trial-how-pop">
      <div className={`tr-pop vw-how vw-h${skin === 'neutral' ? 0 : skin.slice(1)}`}>
        <LkSeg wide label="怎么计时" items={MODES.map((x) => ({ key: x.key, label: copyText(x.label) }))} value={mode} onChange={onMode} />
        {count ? (
          <>
            <div className="row"><span className="l">常用时长</span>
              <span className="vw-quick" role="group" aria-label="常用时长">{TRIAL_PRESETS.map((m) => <button key={m} type="button" className="lk-s" aria-pressed={minutes === m} aria-label={`${m} 分钟`} onClick={() => onMinutes(m)}>{m}</button>)}</span>
            </div>
            <div className="row"><span className="l">连续</span>
              <span className="vw-pips" role="group" aria-label="连续几场">{Array.from({ length: TRIAL_ROUNDS_MAX }, (_, i) => i + 1).map((n) => <button key={n} type="button" aria-pressed={rounds === n} aria-label={`${n} 场`} data-on={n <= rounds || undefined} style={{ '--i': n } as CSSProperties} onClick={() => onRounds(n)}><Pip skin={skin} /></button>)}</span>
              <b>{rounds} 场</b>{wraps && <em>{wraps}</em>}
            </div>
          </>
        ) : <StopNote />}
        <div>
          <p className="l">记在哪几项<small>最多 {TRIAL_ATTR_MAX} 项</small></p>
          <div className="vw-attrs" role="group" aria-label={`记在哪几项属性，最多 ${TRIAL_ATTR_MAX} 项`}>
            {TRIAL_ATTRS.map((id) => (
              <button key={id} type="button" className="lk-s" data-long={names[id].length > 3 || undefined} aria-pressed={attrs.includes(id)} onClick={() => onAttr(id)}>
                <span className="lk-cut">{names[id]}</span>
                {/* 正在逆流的带一道波纹：有点数的时候跟点数排在一起，没有就在角上 */}
                {points[id] ? <i>{tides.includes(id) && <LkIcon name="tide" size={13} sw={3} />}+{points[id]}</i> : tides.includes(id) && <span className="w"><LkIcon name="tide" size={14} sw={3} /></span>}
                {tides.includes(id) && <span className="sr-only">正在逆流</span>}
              </button>
            ))}
          </div>
          {tides.length > 0 && <p className="vw-tides"><LkIcon name="tide" size={15} sw={2.8} />{tideGone ? '今天的逆流加成拿过了' : '正在逆流，通过多 +1'}</p>}
        </div>
        <div className="vw-more">
          <button type="button" className="lk-row" onClick={onSound} data-testid="trial-sound-open"><span className="grow">音律</span><em className="lk-cut">{sound || copyText('不放')}</em><LkIcon name="right" size={15} sw={2.6} /></button>
          {awake !== undefined && <LkSwitchRow label={copyText('屏幕常亮')} checked={awake} onChange={onAwake} />}
          {strict !== undefined && <div data-testid="trial-strict"><LkSwitchRow label={copyText('严格')} sub={`离开超过 ${TRIAL_STRICT_AWAY_SEC} 秒当场收工，锁屏不算`} checked={strict} onChange={onStrict} /></div>}
        </div>
      </div>
    </LkPop>
  );
}
