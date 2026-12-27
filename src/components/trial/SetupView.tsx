/**
 * 立约：多久、连几场（时间牌，Plate.tsx）、做什么、记在哪几项——一屏放完，上次怎么设的这次还怎么摆着，点一下就能开。
 * 先后和开始以后那一屏一样：钟在上、名字在下。能拿几点直接写在按钮上；规则在页头的问号里。
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store';
import type { AttributeId } from '@/types';
import { LkIcon } from '@/components/ledger/ui/icons';
import { LkBtn } from '@/components/ledger/ui/parts';
import { showLkToast } from '@/components/ledger/ui/toast';
import { triggerNavFeedback } from '@/utils/feedback';
import {
  TRIAL_ATTRS, TRIAL_ATTR_MAX, TRIAL_CUSTOM_STEP, TRIAL_STRICT_AWAY_SEC, attrsOf, clampMinutes, clampRounds, fmtTime, newFocusRun, previewReward, splitAttrs, trialDayKey, trialOf, wrapsUpAt, type TrialMode, type TrialTarget,
} from '@/utils/trial';
import { setTrialDraft, setTrialPrefs, startTrial, useTrialStore } from '@/utils/trialRun';
import { TimePlate } from './Plate';
import { useSoundName } from './SoundPop';
import { TargetPop, TargetRow } from './TargetPicker';
import { useMinute, wakeLockSupported } from './hooks';
import { keyOfTarget, rewardChip, shortName, targetFrom, useFineBlock, useNames, useTargets, useTrialDay, type Skin } from './shared';
import './setup.css';
import { copyFill } from '@/i18n/source';
import { pageScroller } from '@/ui/pageScroll';

/** 尺子一格 5 分钟：旧的自定时长（37 分钟）落到最近的一格 */
const onScale = (m: number): number => Math.round(clampMinutes(m) / TRIAL_CUSTOM_STEP) * TRIAL_CUSTOM_STEP;

export function SetupView({ skin, onSound }: { skin: Skin; onSound: () => void }) {
  const soundName = useSoundName();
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

  const fresh = useMemo(() => !activities.some((a) => trialOf(a)), [activities]);
  // 一屏放得下吗：量一次（刘海、底部横条、字号都算在里头），放不下先收间距，再一条一条少摆现成的（最少留一条），最后收掉逆流那行字——波纹还在每一项上
  const page = useRef<HTMLDivElement>(null);
  const [tight, setTight] = useState(0);
  useLayoutEffect(() => {
    const el = page.current, main = el?.closest('[data-page-pad]');
    if (!el || !main || tight >= 4) return;
    // 页头（和主标题、刘海）算在 top 里；底下留给底栏的那一截是页面外圈的下边距
    const top = el.getBoundingClientRect().top + (pageScroller(el)?.scrollTop ?? 0);
    if (top + el.offsetHeight + parseFloat(getComputedStyle(main).paddingBottom) > window.innerHeight + 2) setTight(tight + 1);
  }, [tight, options.length, tides.length, fresh]);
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
  const rows = rest.slice(0, Math.max(1, tight > 1 ? 4 - tight : 3));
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

  return (
    <div ref={page} className={`tr-page lk lk-stage${tight ? ' tight' : ''}${tight > 3 ? ' tiny' : ''}`} data-testid="trial-setup">
      <TimePlate skin={skin} mode={mode} onMode={setMode} minutes={minutes} onMinutes={setMinutes} rounds={rounds} onRounds={(n) => setRounds(clampRounds(n))} wraps={wraps ? copyFill('{0} 收工', fmtTime(wraps)) : ''} />

      <section className="tr-what" aria-label="试炼做什么">
        <div className="tr-pick">
          <label>
            {target.todoId && <span className="ok"><LkIcon name="check" size={18} sw={3.2} /></span>}
            <input
              id="trial-label" data-plain value={target.label} maxLength={60} placeholder={rows.length ? '写一件，或从下面挑' : '试炼做什么？比如：背单词'} aria-label="试炼做什么" enterKeyHint="done"
              onChange={(e) => relabel(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
            />
            {target.label && <button type="button" className="tr-x" aria-label="清掉" onClick={() => relabel('')}><LkIcon name="x" size={18} sw={2.4} /></button>}
          </label>
          {rest.length > rows.length && <button type="button" className="tr-more" onClick={() => setMore(true)} aria-label={`还有 ${rest.length - rows.length} 件`} data-testid="trial-more"><span>还有 {rest.length - rows.length} 件</span><LkIcon name="right" size={14} sw={2.8} /></button>}
        </div>
        {rows.length > 0 && (
          <div className="tr-rows" role="group" aria-label="挑一件">
            {rows.map((o) => <TargetRow key={o.key} bare o={o} tides={tides} onPick={(x) => setTarget(targetFrom(x))} />)}
          </div>
        )}
        {fresh && <p className="tr-line">选一件事、定个时间，中途不碰别的。通过了，时间折成属性点。</p>}
      </section>

      <section className="tr-into" aria-label="记在哪几项">
        <span className="tr-lab">记在</span>
        <div className="tr-attrs" role="group" aria-label={`记在哪几项属性，最多 ${TRIAL_ATTR_MAX} 项`}>
          {TRIAL_ATTRS.map((id) => (
            <button key={id} type="button" className={names[id].length > 3 ? 'sm' : undefined} aria-pressed={attrs.includes(id)} onClick={() => toggleAttr(id)}>
              <span className="lk-cut">{names[id]}</span>
              {/* 正在逆流的带一道波纹：有点数的时候跟点数排在一起，没有就在角上 */}
              {pre.points[id] ? <i>{tides.includes(id) && <LkIcon name="tide" size={13} sw={3} />}+{pre.points[id]}</i> : tides.includes(id) && <span className="w"><LkIcon name="tide" size={14} sw={3} /></span>}
              {tides.includes(id) && <span className="sr-only">正在逆流</span>}
            </button>
          ))}
        </div>
        {tides.length > 0 && tight < 4 && <p className="tr-tides"><LkIcon name="tide" size={15} sw={2.8} />{tideGone ? '今天的逆流加成拿过了' : '正在逆流，通过多 +1'}</p>}
      </section>

      <div className="tr-opts" role="group" aria-label="试炼的时候">
        <button type="button" aria-pressed={!!prefs.sound} onClick={onSound} data-testid="trial-sound-open"><LkIcon name="music" size={16} />音律{soundName && <em>{soundName}</em>}</button>
        {(wakeLockSupported() || nativeSide) && <button type="button" aria-pressed={prefs.keepAwake} onClick={() => setTrialPrefs({ keepAwake: !prefs.keepAwake })}><LkIcon name="bulb" size={16} />{nativeSide ? '常亮' : '屏幕常亮'}</button>}
        {nativeSide && <button type="button" aria-pressed={prefs.strict} onClick={toggleStrict} data-testid="trial-strict"><LkIcon name="flag" size={16} />严格</button>}
      </div>

      <div className="tr-cta" data-over={over ? '1' : '0'}>
        <LkBtn tone="pri" onClick={begin} data-testid="trial-start">
          开始试炼<b data-testid="trial-preview">{chip}</b>
          {fining && <em data-testid="trial-fine">没走满{attrs.length > 1 ? ` ${shortName(names[attrs[0]])} ` : ' '}−1</em>}
        </LkBtn>
      </div>
      <div ref={tail} aria-hidden style={{ height: 1, marginTop: -1 }} />

      <TargetPop open={more} onClose={() => setMore(false)} title="试炼做什么" options={options} tides={tides} selected={chosen} onPick={setTarget} />
    </div>
  );
}
