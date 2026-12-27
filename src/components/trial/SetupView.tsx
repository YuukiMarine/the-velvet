/**
 * 立约：一屏只说一件事——多久，做什么（画面在 Vow.tsx）。上次怎么设的这次还怎么摆着，点一下就能开。
 * 先后和开始以后那一屏一样：钟在上、名字在下。能拿几点直接写在按钮上；别的收成一行，点开再调；规则在页头的问号里。
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store';
import type { AttributeId } from '@/types';
import { showLkToast } from '@/components/ledger/ui/toast';
import { triggerNavFeedback } from '@/utils/feedback';
import { useBoldness } from '@/utils/boldness';
import {
  TRIAL_ATTR_MAX, TRIAL_CUSTOM_MAX, TRIAL_CUSTOM_MIN, TRIAL_CUSTOM_STEP, attrsOf, clampMinutes, clampRounds, fmtTime, newFocusRun, previewReward, splitAttrs, trialDayKey, trialOf, wrapsUpAt, type TrialMode, type TrialTarget,
} from '@/utils/trial';
import { setTrialDraft, setTrialPrefs, startTrial, useTrialStore } from '@/utils/trialRun';
import { Ruler } from './Ruler';
import { useSoundName } from './SoundPop';
import { TargetPop, TargetRow } from './TargetPicker';
import { useMinute, wakeLockSupported } from './hooks';
import { attrBrief, keyOfTarget, rewardChip, shortName, targetFrom, useFineBlock, useNames, useTargets, useTrialDay, type Skin } from './shared';
import { HowPop, StopNote, VowHero, VowSum, VowWhat } from './Vow';
import './setup.css';
import { copyFill } from '@/i18n/source';
import { pageScroller } from '@/ui/pageScroll';

/** 手机横过来：画面和尺子左右摆（vow.css 里同一条），没有地方再列现成的几件 */
const FLAT = '(min-width: 600px) and (max-height: 520px)';
/** 尺子一格 5 分钟：旧的自定时长（37 分钟）落到最近的一格 */
const onScale = (m: number): number => Math.round(clampMinutes(m) / TRIAL_CUSTOM_STEP) * TRIAL_CUSTOM_STEP;
const MINUTES: readonly number[] = Array.from({ length: (TRIAL_CUSTOM_MAX - TRIAL_CUSTOM_MIN) / TRIAL_CUSTOM_STEP + 1 }, (_, i) => TRIAL_CUSTOM_MIN + i * TRIAL_CUSTOM_STEP);
/** 指针离左边多远：左边也看得见几格，知道还能往短了拨 */
const PTR = 108;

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
  const [more, setMore] = useState(false), [how, setHow] = useState(false), [moving, setMoving] = useState(false);
  const anim = useBoldness();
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
  // 一屏放得下吗：量一次（刘海、底部横条、字号都算在里头）。放不下就一条一条少摆现成的（都收走也行，白条上点得开），还不行再收间距
  const page = useRef<HTMLDivElement>(null);
  const [tight, setTight] = useState(0), [flat, setFlat] = useState(() => window.matchMedia(FLAT).matches);
  useLayoutEffect(() => {
    const el = page.current, main = el?.closest('[data-page-pad]');
    if (!el || !main || tight >= 4) return;
    // 页头（和主标题、刘海）算在 top 里；底下留给底栏的那一截是页面外圈的下边距
    const top = el.getBoundingClientRect().top + (pageScroller(el)?.scrollTop ?? 0);
    if (top + el.offsetHeight + parseFloat(getComputedStyle(main).paddingBottom) > window.innerHeight + 2) setTight(tight + 1);
  }, [tight, options.length, fresh]);
  useEffect(() => {
    // 转屏 / 拖窗口重新量；只是矮了一截（键盘弹起来）不算
    let wide = window.innerWidth;
    const again = () => { if (window.innerWidth !== wide) { wide = window.innerWidth; setTight(0); setFlat(window.matchMedia(FLAT).matches); } };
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
  const rows = flat ? [] : rest.slice(0, Math.max(0, 3 - tight));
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
  // 大事件的一步：标题和这一步拆成两行
  const deal = useAppStore((s) => (target.stepId ? s.todos.find((t) => t.id === target.todoId)?.title : undefined));
  const bound = !target.todoId ? undefined : deal && target.label.startsWith(`${deal}：`) ? [deal, target.label.slice(deal.length + 1)] as const : [target.label, ''] as const;
  const been = options.find((o) => o.key === chosen)?.sessions ?? 0;
  const lead = attrs[0], got = attrs.length === 1 ? pre.points[lead] : undefined;

  return (
    <div ref={page} className={`tr-page lk lk-stage vw vw-${skin === 'neutral' ? 'p0' : skin}${tight > 3 ? ' tight' : ''}`} data-testid="trial-setup" data-mode={mode} data-moving={moving || undefined} data-still={!anim || undefined}>
      <VowHero skin={skin} mode={mode} minutes={minutes} f={minutes / TRIAL_CUSTOM_MAX}>
        <VowWhat
          label={target.label} bound={bound} left={rest.length - rows.length}
          sub={target.label ? been > 0 && `试炼过 ${been} 场` : fresh && '选一件事、定个时间，中途不碰别的。通过了，时间折成属性点。'}
          hint={rows.length ? '写一件，或从下面挑' : options.length ? '写一件，或挑一件' : '试炼做什么？比如：背单词'}
          onText={relabel} onPick={() => setMore(true)} onClear={() => relabel('')}
        />
      </VowHero>

      {rows.length > 0 && (
        <div className="tr-rows" role="group" aria-label="挑一件">
          {rows.map((o) => <TargetRow key={o.key} bare o={o} tides={tides} onPick={(x) => setTarget(targetFrom(x))} />)}
        </div>
      )}

      <div className="vw-rule">{countdown ? <Ruler values={MINUTES} value={minutes} onChange={setMinutes} onMoving={setMoving} label="试炼多久" ptr={PTR} tall /> : <StopNote />}</div>

      <VowSum
        mode={mode} rounds={rounds} sound={soundName} wraps={wraps ? copyFill('{0} 收工', fmtTime(wraps)) : ''} onOpen={() => setHow(true)}
        into={attrs.length > 1 ? attrBrief(names, attrs) : `${shortName(names[lead])}${got ? ` +${got}` : ''}`} tide={facing.length > 0 && !tideGone}
      />

      <div className="tr-cta" data-over={over ? '1' : '0'}>
        <button type="button" className="vw-go" onClick={begin} data-testid="trial-start">
          <b>开始试炼</b><span data-testid="trial-preview">{chip}</span>
          {fining && <em data-testid="trial-fine">没走满{attrs.length > 1 ? ` ${shortName(names[attrs[0]])} ` : ' '}−1</em>}
        </button>
      </div>
      <div ref={tail} aria-hidden style={{ height: 1, marginTop: -1 }} />

      <TargetPop open={more} onClose={() => setMore(false)} title="试炼做什么" options={options} tides={tides} selected={chosen} free={{ attribute: target.attribute, more: target.more }} onPick={setTarget} />
      <HowPop
        open={how} onClose={() => setHow(false)} skin={skin} names={names}
        mode={mode} onMode={setMode} minutes={minutes} onMinutes={setMinutes} rounds={rounds} onRounds={(n) => setRounds(clampRounds(n))} wraps={wraps ? copyFill('{0} 收工', fmtTime(wraps)) : ''}
        attrs={attrs} points={pre.points} onAttr={toggleAttr} tides={tides} tideGone={tideGone}
        sound={soundName} onSound={onSound}
        awake={wakeLockSupported() || nativeSide ? prefs.keepAwake : undefined} onAwake={(v) => setTrialPrefs({ keepAwake: v })}
        strict={nativeSide ? prefs.strict : undefined} onStrict={(v) => setTrialPrefs({ strict: v })}
      />
    </div>
  );
}
