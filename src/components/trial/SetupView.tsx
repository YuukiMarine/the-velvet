/**
 * 立约（第 38 批 v）：做什么、多久、连几场、记在哪几项——一屏放完，上次怎么设的这次还怎么摆着，点一下就能开。
 *
 * 能拿几点直接写在按钮上；不再摊一堆灰字说明，规则在右上角的问号里。
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store';
import type { AttributeId } from '@/types';
import { LkIcon } from '@/components/ledger/ui/icons';
import { LkBtn, LkSeg, cx } from '@/components/ledger/ui/parts';
import { showLkToast } from '@/components/ledger/ui/toast';
import { triggerNavFeedback } from '@/utils/feedback';
import {
  TRIAL_ATTRS, TRIAL_ATTR_MAX, TRIAL_CUSTOM_MAX, TRIAL_CUSTOM_MIN, TRIAL_CUSTOM_STEP, TRIAL_PRESETS, TRIAL_ROUNDS_MAX, TRIAL_STOPWATCH_CAP_MIN, TRIAL_STOPWATCH_PASS_MIN, TRIAL_STRICT_AWAY_SEC,
  attrsOf, clampMinutes, clampRounds, fmtMinutes, fmtTime, newFocusRun, previewReward, splitAttrs, trialDayKey, trialOf, wrapsUpAt, type TrialMode, type TrialTarget,
} from '@/utils/trial';
import { setTrialDraft, setTrialPrefs, startTrial, useTrialStore } from '@/utils/trialRun';
import { TrialHeader } from './Header';
import { Ruler } from './Ruler';
import { useSoundName } from './SoundPop';
import { TargetPop, TargetRow } from './TargetPicker';
import { useMinute, wakeLockSupported } from './hooks';
import { keyOfTarget, rewardChip, shortName, targetFrom, useFineBlock, useNames, useTargets, useTrialDay, type Skin } from './shared';

const MINUTES: readonly number[] = Array.from({ length: (TRIAL_CUSTOM_MAX - TRIAL_CUSTOM_MIN) / TRIAL_CUSTOM_STEP + 1 }, (_, i) => TRIAL_CUSTOM_MIN + i * TRIAL_CUSTOM_STEP);
/** 尺子一格 5 分钟：旧的自定时长（37 分钟）落到最近的一格 */
const onScale = (m: number): number => Math.round(clampMinutes(m) / TRIAL_CUSTOM_STEP) * TRIAL_CUSTOM_STEP;

export function SetupView({ skin, onRecords, onRules, onSound }: { skin: Skin; onRecords: () => void; onRules: () => void; onSound: () => void }) {
  const soundName = useSoundName();
  const setCurrentPage = useAppStore((s) => s.setCurrentPage);
  const activities = useAppStore((s) => s.activities);
  const fineOn = useAppStore((s) => s.settings.trialFineEnabled === true);
  const names = useNames();
  const { draft, prefs, nativeSide } = useTrialStore(useShallow((s) => ({ draft: s.draft, prefs: s.prefs, nativeSide: s.nativeSide })));
  const now = useMinute(true);
  const { totals, tides } = useTrialDay(now);

  const [target, setTarget] = useState<TrialTarget>(() => ({ label: '', attribute: prefs.attribute, more: prefs.more }));
  const [mode, setMode] = useState<TrialMode>(prefs.mode);
  const [minutes, setMinutes] = useState(() => onScale(prefs.minutes));
  const [rounds, setRounds] = useState(() => clampRounds(prefs.rounds));
  const [more, setMore] = useState(false);
  const options = useTargets(target.attribute);

  // 别处带过来的预设（对着任务开 / 从逆流预警进来 / 助手帮开的 / 歇完了接着来）：填进来，用完就清
  useEffect(() => {
    if (!draft) return;
    setTarget((t) => ({
      label: draft.label ?? t.label, ...splitAttrs(draft.attribute ? [draft.attribute, ...(draft.more ?? [])] : attrsOf(t)),
      ...(draft.todoId ? { todoId: draft.todoId, ...(draft.stepId ? { stepId: draft.stepId } : {}) } : {}),
    }));
    if (draft.minutes) { setMode('countdown'); setMinutes(onScale(draft.minutes)); }
    setTrialDraft(null);
  }, [draft]);

  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-trial-setup', '1');
    return () => root.removeAttribute('data-trial-setup');
  }, []);

  // 一屏放得下吗：量一次（刘海、底部横条、字号都算在里头），放不下先收间距，还不行就一条一条少摆现成的，最少留一条
  const page = useRef<HTMLDivElement>(null);
  const [tight, setTight] = useState(0);
  useLayoutEffect(() => {
    const el = page.current, main = el?.closest('main');
    if (!el || !main || tight >= 3) return;
    const pad = getComputedStyle(main);
    if (el.offsetHeight + parseFloat(pad.paddingTop) + parseFloat(pad.paddingBottom) > window.innerHeight + 2) setTight(tight + 1);
  }, [tight]);
  useEffect(() => {
    // 转屏 / 拖窗口重新量；只是矮了一截（键盘弹起来）不算
    let wide = window.innerWidth;
    const again = () => { if (window.innerWidth !== wide) { wide = window.innerWidth; setTight(0); } };
    window.addEventListener('resize', again);
    return () => window.removeEventListener('resize', again);
  }, []);
  // 「开始」压着内容的时候，背后垫一层底色
  const tail = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  useEffect(() => {
    if (!tail.current || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setOver(!e.isIntersecting), { rootMargin: '0px 0px -72px 0px' });
    io.observe(tail.current);
    return () => io.disconnect();
  }, []);

  const chosen = target.label.trim() ? keyOfTarget(target) : '';
  const rest = options.filter((o) => o.key !== chosen);
  const rows = rest.slice(0, tight > 1 ? 4 - tight : 3);
  const countdown = mode === 'countdown';
  const many = countdown ? rounds : 1;
  const attrs = useMemo(() => attrsOf(target), [target]);
  const facing = attrs.filter((k) => tides.includes(k));
  const tideGone = facing.length > 0 && facing.every((k) => totals.bonusAttrs.includes(k));
  const pre = useMemo(() => previewReward({ minutes: countdown ? minutes : 0, rounds: many, attrs, tides, totals }), [countdown, minutes, many, attrs, tides, totals]);
  const chip = rewardChip({ mode, minutes, rounds: many, attrs, pre, names });
  const fineOff = useFineBlock(target.attribute, trialDayKey(now));
  const fining = countdown && fineOn && !fineOff;
  const wraps = useMemo(
    () => (countdown ? wrapsUpAt(newFocusRun({ id: 'x', mode, minutes, label: '', attribute: target.attribute, rounds: many, before: totals.passed, now })) : null),
    [countdown, mode, minutes, target.attribute, many, totals.passed, now],
  );
  const fresh = useMemo(() => !activities.some((a) => trialOf(a)), [activities]);

  const begin = () => {
    triggerNavFeedback();
    startTrial({ ...target, mode, minutes, rounds: many, label: target.label.trim(), strict: nativeSide && prefs.strict });
  };
  /** 自己写的字：换了一件事，绑着的任务就不算了；记在哪几项不动 */
  const relabel = (label: string) => setTarget((t) => ({ label, ...splitAttrs(attrsOf(t)) }));
  // 点一下加上，再点一下拿掉；先点上的是主的那一项（分不匀先给它，扣点也扣它）
  const toggleAttr = (id: AttributeId) => {
    const on = attrs.includes(id);
    if (on ? attrs.length === 1 : attrs.length >= TRIAL_ATTR_MAX) {
      showLkToast({ text: on ? '至少记一项' : `最多记 ${TRIAL_ATTR_MAX} 项，先点掉一项`, icon: 'info' });
      return;
    }
    setTarget(({ more: _m, ...t }) => { void _m; return { ...t, ...splitAttrs(on ? attrs.filter((k) => k !== id) : [...attrs, id]) }; });
  };
  // 严格是什么：打开的那一下说一句，不常年占着一行（「怎么算」里也写着）
  const toggleStrict = () => {
    const on = !prefs.strict;
    setTrialPrefs({ strict: on });
    if (on) showLkToast({ text: `离开超过 ${TRIAL_STRICT_AWAY_SEC} 秒当场收工，锁屏不算`, icon: 'flag', ms: 4000 });
  };
  const ink = skin === 'p5' ? 'tr-onink' : '';

  return (
    <div ref={page} className={`tr-page lk${tight ? ' tight' : ''}`} data-testid="trial-setup">
      <TrialHeader
        skin={skin} title="逆境试炼" en="Trial" onBack={() => setCurrentPage('menu')}
        side={<>
          <button type="button" className="q" onClick={onRules} aria-label="怎么算"><LkIcon name="help" size={20} /></button>
          <button type="button" onClick={onRecords} data-testid="trial-records">战绩<LkIcon name="right" size={15} sw={2.6} /></button>
        </>}
      />
      {fresh && <p className={`tr-line ${ink}`} style={{ marginTop: 8 }}>选一件事、定个时间，中途不碰别的。通过了，时间折成属性点。</p>}

      <div className="tr-form">
        <section aria-label="试炼做什么">
          <div className={`tr-sec ${ink}`}>试炼做什么
            {rest.length > rows.length && <span className="r"><button type="button" className="lk-link" onClick={() => setMore(true)} data-testid="trial-more">还有 {rest.length - rows.length} 件<LkIcon name="right" size={14} sw={2.4} /></button></span>}
          </div>
          <div className="tr-what">
            <label className="lk-field lk-s">
              {target.todoId && <span className="ok"><LkIcon name="check" size={19} sw={3} /></span>}
              <input
                id="trial-label" data-plain value={target.label} maxLength={60} placeholder={rows.length ? '写一件，或从下面挑' : '比如：背单词'} aria-label="试炼做什么" enterKeyHint="done"
                onChange={(e) => relabel(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
              />
              {target.label && <button type="button" className="tr-x" aria-label="清掉" onClick={() => relabel('')}><LkIcon name="x" size={18} sw={2.4} /></button>}
            </label>
            {rows.length > 0 && (
              <div className="tr-rows" role="group" aria-label="挑一件">
                {rows.map((o) => <TargetRow key={o.key} o={o} tides={tides} onPick={(x) => setTarget(targetFrom(x))} />)}
              </div>
            )}
          </div>
        </section>

        <section className="tr-gap" aria-label="多久">
          <div className="tr-dur">
            <div className="tr-big">{countdown ? <><span className="n" data-testid="trial-minutes">{minutes}</span><b>分钟</b></> : <span className="n word">不设终点</span>}</div>
            <div className="tr-durside">
              <LkSeg label="怎么计时" value={mode} onChange={setMode} items={[{ key: 'countdown', label: '倒计时' }, { key: 'stopwatch', label: '正计时' }]} />
              {countdown && (
                <div className="tr-quick" role="group" aria-label="常用时长">
                  {TRIAL_PRESETS.map((m) => <button key={m} type="button" aria-pressed={minutes === m} aria-label={`${m} 分钟`} onClick={() => setMinutes(m)}><span>{m}</span></button>)}
                </div>
              )}
            </div>
          </div>
          {countdown
            ? <Ruler values={MINUTES} value={minutes} onChange={setMinutes} label="试炼多久" />
            : <p className="tr-swline">做完了自己收工。满 {TRIAL_STOPWATCH_PASS_MIN} 分钟算通过，最长 {fmtMinutes(TRIAL_STOPWATCH_CAP_MIN)}。</p>}
        </section>

        {countdown && (
          <section className={`tr-rounds tr-gap ${ink}`} aria-label="连续试炼">
            <div className={`tr-sec ${ink}`} style={{ flex: 'none' }}>连续试炼</div>
            <LkSeg label="连续几场" value={String(rounds)} onChange={(k) => setRounds(clampRounds(Number(k)))}
              items={Array.from({ length: TRIAL_ROUNDS_MAX }, (_, i) => ({ key: String(i + 1), label: rounds === i + 1 ? `${i + 1} 场` : String(i + 1) }))} />
            <span className="end" data-testid="trial-wraps">{wraps ? `${fmtTime(wraps)} 收工` : ''}</span>
          </section>
        )}

        <section className="tr-gap" aria-label="记在哪几项">
          <div className={`tr-sec ${ink}`}>记在<em>最多 {TRIAL_ATTR_MAX} 项</em>
            {tides.length > 0 && (
              <span className="r tide"><LkIcon name="tide" size={16} sw={2.8} />{tideGone ? '今天的逆流加成拿过了' : '正在逆流，通过多 +1'}</span>
            )}
          </div>
          <div className="tr-attrs" role="group" aria-label={`记在哪几项属性，最多 ${TRIAL_ATTR_MAX} 项`}>
            {TRIAL_ATTRS.map((id) => (
              <button key={id} type="button" className={cx('lk-s', names[id].length > 3 && 'sm')} aria-pressed={attrs.includes(id)} onClick={() => toggleAttr(id)}>
                <span className="lk-cut">{names[id]}</span>{!!pre.points[id] && <i>+{pre.points[id]}</i>}
                {tides.includes(id) && <span className="w" aria-label="正在逆流"><LkIcon name="tide" size={15} sw={3} /></span>}
              </button>
            ))}
          </div>
        </section>

        <div className="tr-opts tr-gap" role="group" aria-label="试炼的时候">
          <button type="button" className="lk-s" aria-pressed={!!prefs.sound} onClick={onSound} data-testid="trial-sound-open"><LkIcon name="music" size={16} />音律{soundName && <em>{soundName}</em>}</button>
          {(wakeLockSupported() || nativeSide) && <button type="button" className="lk-s" aria-pressed={prefs.keepAwake} onClick={() => setTrialPrefs({ keepAwake: !prefs.keepAwake })}><LkIcon name="bulb" size={16} />{nativeSide ? '常亮' : '屏幕常亮'}</button>}
          {nativeSide && <button type="button" className="lk-s" aria-pressed={prefs.strict} onClick={toggleStrict} data-testid="trial-strict"><LkIcon name="flag" size={16} />严格</button>}
        </div>

        <div className="tr-cta" data-over={over ? '1' : '0'}>
          <LkBtn tone="pri" onClick={begin} data-testid="trial-start">
            开始试炼<b className="lk-s" data-testid="trial-preview">{chip}</b>
            {fining && <em data-testid="trial-fine">没走满{attrs.length > 1 ? ` ${shortName(names[attrs[0]])} ` : ' '}−1</em>}
          </LkBtn>
        </div>
        <div ref={tail} aria-hidden style={{ height: 1, marginTop: -1 }} />
      </div>

      <TargetPop open={more} onClose={() => setMore(false)} title="试炼做什么" options={options} tides={tides} selected={chosen} onPick={setTarget} />
    </div>
  );
}
