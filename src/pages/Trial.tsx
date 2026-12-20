/**
 * 逆境试炼（番茄钟，第 38 批 m）——页面：立约（做什么 / 记在哪项属性 / 守多久）→ 守着 → 结果，下面是今天和这一周。
 *
 * 怎么算在 utils/trial，钟和结算在 utils/trialRun；这里只画。
 * 长相走全站的「通用类 + 各频道换肤」：卡片是 bg-white + shadow-sm，选中态是 border-primary 系药丸，
 * 立约那一块套 .p5-ledgerform（红主题的墨框 / 黄主题的蓝选中态都挂在这个类上）。
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, toLocalDateKey } from '@/store';
import type { AttributeId } from '@/types';
import { ATTR_COLORS } from '@/constants';
import { useUiChannel } from '@/ui/useUiChannel';
import { BackButton } from '@/components/BackButton';
import { PageTitle } from '@/components/PageTitle';
import { SheetModal } from '@/components/SheetModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { ActionSheet, type ActionSheetAction } from '@/components/ActionSheet';
import { P3RPage, P3PageHeader } from '@/components/p3r/kit';
import { P5R, P5Collage, P5SubBar, P5RPage, P5Slab, P5Star, P5Dots } from '@/components/p5r/kit';
import {
  TRIAL_ATTRS, TRIAL_CUSTOM_MAX, TRIAL_CUSTOM_MIN, TRIAL_DAILY_POINT_CAP, TRIAL_MIN_RECORD_MIN, TRIAL_PRESETS, TRIAL_STOPWATCH_CAP_MIN,
  TRIAL_STOPWATCH_PASS_MIN, TRIAL_UNIT_MIN, clampMinutes, elapsedSec, fmtClock, fmtMinutes, isDue, isPaused, previewReward,
  remainingSec, suggestedRestMin, trialDayKey, trialDayTotals, trialMinutes, trialOf, trialStats,
  type TrialMode, type TrialRun,
} from '@/utils/trial';
import {
  clearTrialResult, currentAdversity, finishTrial, isPresetMinutes, pauseTrial, resumeTrial, setTrialDraft, setTrialPrefs, settleIfDue,
  startRest, startTrial, useTrialStore, type TrialResult,
} from '@/utils/trialRun';

const riseIn = (i: number) => ({
  initial: { opacity: 0, y: 14 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.28, delay: 0.04 * i },
});

/** 有钟在走的时候每半秒看一眼表（暂停 / 没有钟：不走） */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!active) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [active]);
  return now;
}

type WakeLockLike = { release: () => Promise<void> };
type WakeLockNavigator = Navigator & { wakeLock?: { request: (type: 'screen') => Promise<WakeLockLike> } };
const wakeLockSupported = (): boolean => typeof navigator !== 'undefined' && !!(navigator as WakeLockNavigator).wakeLock;

/** 屏幕常亮：钟在走、这页在前台的时候拿着；切走会被系统收回，回来再拿 */
function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !wakeLockSupported()) return;
    let lock: WakeLockLike | null = null;
    let dead = false;
    const acquire = async () => {
      if (dead || document.visibilityState !== 'visible') return;
      try {
        const l = await (navigator as WakeLockNavigator).wakeLock!.request('screen');
        if (dead) { void l.release().catch(() => undefined); return; }
        lock = l;
      } catch { /* 省电模式 / 系统不给：就让它熄 */ }
    };
    void acquire();
    const onVisible = () => { if (document.visibilityState === 'visible') void acquire(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      dead = true;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
}

/** 钟面的环。value 0–1 = 画满多少 */
const TimerRing = ({ value, color, dim, children }: { value: number; color: string; dim?: boolean; children: ReactNode }) => {
  const R = 96;
  const C = 2 * Math.PI * R;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="relative mx-auto h-[228px] w-[228px]">
      <svg viewBox="0 0 220 220" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="110" cy="110" r={R} fill="none" stroke="rgba(128,128,128,0.22)" strokeWidth="12" />
        <circle
          cx="110" cy="110" r={R} fill="none" stroke={color} strokeWidth="12" strokeLinecap="round"
          strokeDasharray={C} strokeDashoffset={C * (1 - v)}
          style={{ transition: 'stroke-dashoffset 0.5s linear, opacity 0.3s', opacity: dim ? 0.4 : 1 }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center px-7 text-center">{children}</div>
    </div>
  );
};

const chipCls = (on: boolean) =>
  `rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${on
    ? 'border-primary/40 bg-primary/10 text-primary'
    : 'border-gray-200 dark:border-gray-600 text-gray-600 dark:text-gray-300'}`;
const ghostBtnCls = 'rounded-xl border border-gray-200 dark:border-gray-600 px-4 py-2.5 text-sm font-bold text-gray-700 dark:text-gray-200 disabled:opacity-50';
const mainBtnCls = 'rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50';
const cardCls = 'rounded-2xl border border-gray-100 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-sm';

const AttrDot = ({ id, size = 8 }: { id: AttributeId; size?: number }) => (
  <span aria-hidden className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: ATTR_COLORS[id] }} />
);

const gainedText = (gained: TrialResult['gained'], names: Record<AttributeId, string>): string =>
  TRIAL_ATTRS.filter((k) => (gained[k] ?? 0) > 0).map((k) => `${names[k]} +${gained[k]}`).join(' · ');

export const Trial = () => {
  const { settings, activities, attributes, todos, todoCompletions, battleState, setCurrentPage, completeTodo } = useAppStore(useShallow((s) => ({
    settings: s.settings, activities: s.activities, attributes: s.attributes, todos: s.todos, todoCompletions: s.todoCompletions,
    battleState: s.battleState, setCurrentPage: s.setCurrentPage, completeTodo: s.completeTodo,
  })));
  const { run, result, draft, prefs, settling, notifBlocked } = useTrialStore(useShallow((s) => ({
    run: s.run, result: s.result, draft: s.draft, prefs: s.prefs, settling: s.settling, notifBlocked: s.notifBlocked,
  })));
  const channel = useUiChannel();
  const p3 = channel === 'p3';
  const p5 = channel === 'p5';
  const isP4 = channel === 'p4';
  const names = settings.attributeNames;

  const paused = !!run && isPaused(run);
  const now = useNow(!!run && !paused);
  const todayKey = toLocalDateKey(new Date(now));

  // ── 立约 ──
  const [label, setLabel] = useState('');
  const [todoId, setTodoId] = useState<string | undefined>(undefined);
  const [attribute, setAttribute] = useState<AttributeId>(prefs.attribute);
  const [mode, setMode] = useState<TrialMode>(prefs.mode);
  const [minutes, setMinutes] = useState<number>(prefs.minutes);
  const [customOpen, setCustomOpen] = useState(() => prefs.mode === 'countdown' && !isPresetMinutes(prefs.minutes));
  const [customText, setCustomText] = useState(() => String(prefs.minutes));
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [todoDone, setTodoDone] = useState<string | null>(null);

  // 别处带过来的预设（对着任务开 / 从逆流预警进来 / 助手帮开的）：填进表单，用完就清
  useEffect(() => {
    if (!draft || run) return;
    if (draft.label !== undefined) setLabel(draft.label);
    setTodoId(draft.todoId);
    if (draft.attribute) setAttribute(draft.attribute);
    if (draft.minutes) {
      const m = clampMinutes(draft.minutes);
      setMode('countdown');
      setMinutes(m);
      setCustomOpen(!isPresetMinutes(m));
      setCustomText(String(m));
    }
    setTrialDraft(null);
  }, [draft, run]);

  // 钟走完了：这页开着就在这里结（看守的定时器在后台可能被系统拖住）
  const due = !!run && isDue(run, now);
  useEffect(() => { if (due) void settleIfDue(); }, [due]);
  // 「提前收工」的确认框开着的时候钟走完了 / 这一场没了：关掉
  useEffect(() => { if (!run || due) setConfirmEnd(false); }, [run, due]);

  useWakeLock(prefs.keepAwake && !!run && !paused);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const warnings = useMemo(() => currentAdversity(), [activities, attributes, settings.countercurrentEnabled, settings.countercurrentEnabledAt, todayKey]);
  const dueTodos = useMemo(() => {
    const st = useAppStore.getState();
    return st.getDueTodosToday().filter((t) => !st.getTodayTodoProgress(t.id).isComplete).slice(0, 12);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todos, todoCompletions, todayKey]);
  const totals = useMemo(() => trialDayTotals(activities, todayKey), [activities, todayKey]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stats = useMemo(() => trialStats(activities, new Date()), [activities, todayKey]);
  const todayRows = useMemo(
    () => activities.filter((a) => trialOf(a) && trialDayKey(a.date) === todayKey)
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()),
    [activities, todayKey],
  );

  const adversity = warnings.includes(attribute);
  const preview = previewReward(minutes, adversity, attribute, totals);
  const maxBar = Math.max(TRIAL_UNIT_MIN, ...stats.days.map((d) => d.minutes));

  const pickTodo = (id: string) => {
    if (todoId === id) { setTodoId(undefined); return; }
    const t = todos.find((x) => x.id === id);
    if (!t) return;
    setTodoId(id);
    setLabel(t.title);
    setAttribute(t.attribute);
  };
  const pickPreset = (m: number) => { setMode('countdown'); setMinutes(m); setCustomOpen(false); };
  const commitCustom = (text: string) => {
    setCustomText(text);
    const n = Number(text);
    if (Number.isFinite(n) && n >= TRIAL_CUSTOM_MIN && n <= TRIAL_CUSTOM_MAX) setMinutes(Math.round(n));
  };
  const begin = () => {
    const bound = todoId ? todos.find((t) => t.id === todoId) : undefined;
    startTrial({ mode, minutes, label: label.trim() || bound?.title || '', attribute, todoId: bound ? todoId : undefined });
    setTodoDone(null);
  };
  const again = () => {
    if (result) {
      setLabel(result.label);
      setTodoId(result.todoId);
      setAttribute(result.attribute);
    }
    clearTrialResult();
  };

  // ── 页头（四套）──
  const header = p5 ? (
    <motion.div {...riseIn(0)} className="flex items-start gap-2 pt-1">
      <button
        type="button"
        onClick={() => setCurrentPage('menu')}
        aria-label="返回"
        className="relative mt-2 flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c00008]"
        style={{ background: P5R.paper, border: '2.5px solid #050505', boxShadow: '3px 3px 0 #000000', clipPath: 'polygon(2px 1px, calc(100% - 1px) 3px, calc(100% - 3px) calc(100% - 1px), 1px calc(100% - 3px))' }}
      >
        <span aria-hidden className="h-0 w-0 border-y-[7px] border-y-transparent border-r-[11px]" style={{ borderRightColor: '#050505' }} />
      </button>
      <div className="min-w-0">
        <P5Collage
          size={30}
          tiles={[
            { ch: '逆', bg: P5R.red, fg: P5R.ink, scale: 1.06, rot: -4, dy: 0 },
            { ch: '境', bg: P5R.paper, fg: P5R.ink, rot: 3, dy: 6 },
            { ch: '试', bg: '#9b9791', fg: P5R.ink, rot: -2, dy: 2 },
            { ch: '炼', bg: P5R.paper, fg: P5R.red, rot: 2.5, dy: 8 },
          ]}
        />
        <div className="mt-2 pl-9">
          <P5SubBar segs={[{ t: 'TRIAL' }]} star={false} rot={-1.2} className="!px-2.5 !py-0.5" />
        </div>
      </div>
    </motion.div>
  ) : isP4 ? (
    <motion.div {...riseIn(0)} className="flex items-start gap-2">
      <BackButton onClick={() => setCurrentPage('menu')} className="mt-3 -ml-1" />
      <div>
        <h1 className="text-[42px] font-black leading-[1.05] tracking-tight text-[#131313]" style={{ fontFamily: 'var(--p4-display-font, serif)' }}>
          逆境试炼
        </h1>
        <div className="mt-0.5 text-xs font-black tracking-[0.22em] text-[var(--p4-orange,#f9a11b)]">FOCUS TRIAL</div>
      </div>
    </motion.div>
  ) : p3 ? (
    <motion.div {...riseIn(0)} className="relative">
      <P3PageHeader ticks title="逆境试炼" onBack={() => setCurrentPage('menu')} className="pt-2" />
    </motion.div>
  ) : (
    <motion.div {...riseIn(0)} className="flex items-start justify-between gap-3">
      <BackButton onClick={() => setCurrentPage('menu')} className="mt-1 -ml-1" />
      <div className="flex-1">
        <PageTitle title="逆境试炼" en="Trial" />
      </div>
    </motion.div>
  );

  // ── 钟面那张卡：结果 / 正在走 / 立约 三选一 ──
  const stage = (() => {
    if (run) return <RunningView run={run} now={now} names={names} settling={settling} notifBlocked={notifBlocked}
      keepAwake={prefs.keepAwake} onEnd={() => setConfirmEnd(true)} />;
    if (result) {
      const bound = result.todoId ? todos.find((t) => t.id === result.todoId) : undefined;
      const canCheck = !!bound && bound.isActive && !bound.isBigDeal && todoDone !== bound.id
        && !useAppStore.getState().getTodayTodoProgress(bound.id).isComplete;
      return (
        <ResultView
          result={result} names={names} battleOn={settings.battleEnabled !== false && !!battleState}
          todoTitle={bound?.title} canCheck={canCheck} checked={!!bound && todoDone === bound.id}
          onCheck={async () => { if (!bound) return; await completeTodo(bound.id); setTodoDone(bound.id); }}
          onRest={(m) => { startRest(m); }}
          onAgain={again}
        />
      );
    }
    return (
      <div className="p5-ledgerform space-y-4">
        <div>
          <label htmlFor="trial-label" className="mb-1.5 block text-xs font-bold text-gray-500 dark:text-gray-400">这一场做什么</label>
          <input
            id="trial-label" value={label} maxLength={60}
            onChange={(e) => { setLabel(e.target.value); if (todoId) setTodoId(undefined); }}
            placeholder="写点什么，或者在下面挑一条今天的任务"
            className="w-full rounded-xl border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2.5 text-sm text-gray-900 dark:text-white outline-none focus:border-primary"
          />
          {dueTodos.length > 0 && (
            <div className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1" role="group" aria-label="今天的任务">
              {dueTodos.map((t) => (
                <button key={t.id} type="button" aria-pressed={todoId === t.id} onClick={() => pickTodo(t.id)}
                  className={`${chipCls(todoId === t.id)} flex max-w-[190px] shrink-0 items-center gap-1.5 !py-1.5`}>
                  <AttrDot id={t.attribute} />
                  <span className="truncate">{t.title}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div>
          <div className="mb-1.5 text-xs font-bold text-gray-500 dark:text-gray-400">记在哪一项</div>
          <div className="grid grid-cols-5 gap-1.5" role="group" aria-label="记在哪一项属性">
            {TRIAL_ATTRS.map((id) => (
              <button key={id} type="button" aria-pressed={attribute === id} onClick={() => setAttribute(id)}
                className={`${chipCls(attribute === id)} flex min-w-0 flex-col items-center gap-1 !px-1`}>
                <AttrDot id={id} size={10} />
                <span className="w-full truncate text-center">{names[id]}</span>
                {warnings.includes(id) && <span className="text-[10px] font-black leading-none text-sky-600 dark:text-sky-400">逆流</span>}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1.5 text-xs font-bold text-gray-500 dark:text-gray-400">守多久</div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="守多久">
            {TRIAL_PRESETS.map((m) => (
              <button key={m} type="button" aria-pressed={mode === 'countdown' && !customOpen && minutes === m} onClick={() => pickPreset(m)}
                className={chipCls(mode === 'countdown' && !customOpen && minutes === m)}>
                {m} 分
              </button>
            ))}
            <button type="button" aria-pressed={mode === 'countdown' && customOpen}
              onClick={() => { setMode('countdown'); setCustomOpen(true); commitCustom(customText); }}
              className={chipCls(mode === 'countdown' && customOpen)}>
              自定
            </button>
            <button type="button" aria-pressed={mode === 'stopwatch'} onClick={() => { setMode('stopwatch'); setCustomOpen(false); }}
              className={chipCls(mode === 'stopwatch')}>
              正计时
            </button>
          </div>
          {mode === 'countdown' && customOpen && (
            <div className="mt-2 flex items-center gap-2 text-xs text-gray-500 dark:text-gray-400">
              <input
                type="number" inputMode="numeric" min={TRIAL_CUSTOM_MIN} max={TRIAL_CUSTOM_MAX} value={customText}
                onChange={(e) => commitCustom(e.target.value)} aria-label="自定分钟数"
                className="w-24 rounded-xl border border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-900 px-3 py-2 text-sm text-gray-900 dark:text-white outline-none focus:border-primary"
              />
              <span>分钟（{TRIAL_CUSTOM_MIN}–{TRIAL_CUSTOM_MAX}）</span>
            </div>
          )}
        </div>

        <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400" data-testid="trial-preview">
          {mode === 'stopwatch'
            ? `不设终点，自己收工；满 ${TRIAL_STOPWATCH_PASS_MIN} 分钟算通过，最长 ${fmtMinutes(TRIAL_STOPWATCH_CAP_MIN)}。`
            : preview.base + preview.bonus > 0
              ? `守满 ${fmtMinutes(minutes)}：${names[attribute]} +${preview.base + preview.bonus}${preview.bonus > 0 ? '（含逆境加成 +1）' : ''}${preview.capped ? '，今天试炼的点到这里就拿满了' : ''}。`
              : totals.base >= TRIAL_DAILY_POINT_CAP
                ? `今天试炼的点已经拿满（${TRIAL_DAILY_POINT_CAP}），这一场照样记时长、照样算通过。`
                : `守满 ${fmtMinutes(minutes)}：这一场先记在今天的账上，累计每满 ${TRIAL_UNIT_MIN} 分钟出 1 点。`}
          {mode === 'countdown' && adversity && preview.bonus === 0 && ` ${names[attribute]}今天的逆境加成已经拿过了。`}
        </p>

        <button type="button" onClick={begin} className={`${mainBtnCls} w-full !py-3 text-base`} data-testid="trial-start">
          开始试炼
        </button>
      </div>
    );
  })();

  // 「收工」：不满 10 分钟只有放弃一条路（确认框）；够了就给一张动作单——照实记下 / 作废，各写清楚后果。
  // 三个选项挤在确认框的一排按钮里放不下字（黄主题会折成三行），所以走动作单。
  const focusRun = run && run.phase === 'focus' ? run : null;
  const endSec = focusRun ? elapsedSec(focusRun, now) : 0;
  const endMin = Math.floor(endSec / 60);
  const endShort = endSec < TRIAL_MIN_RECORD_MIN * 60;
  const endPassed = !!focusRun && focusRun.mode === 'stopwatch' && endSec >= TRIAL_STOPWATCH_PASS_MIN * 60;
  const closeEnd = () => setConfirmEnd(false);
  const endTitle = !focusRun ? undefined
    : focusRun.mode === 'stopwatch'
      ? `已专注 ${fmtMinutes(endMin)} · ${endPassed ? '这一场已经通过' : `满 ${TRIAL_STOPWATCH_PASS_MIN} 分钟才算通过`}`
      : `已专注 ${fmtMinutes(endMin)} · 离约定还差 ${fmtClock(remainingSec(focusRun, now))}`;
  const endActions: ActionSheetAction[] = [
    {
      label: endPassed ? `收工，记下这 ${endMin} 分钟` : `收工，照实记下这 ${endMin} 分钟（不算通过）`,
      icon: <span aria-hidden className="text-sm leading-none">✓</span>,
      onClick: () => { void finishTrial(); },
    },
    {
      label: '作废，不留记录',
      icon: <span aria-hidden className="text-sm leading-none">✕</span>,
      tone: 'danger',
      onClick: () => { void finishTrial({ discard: true }); },
    },
  ];
  const endDialog = (
    <>
      <ConfirmDialog isOpen={confirmEnd && !!focusRun && endShort} tone="danger" title="放弃这一场？"
        description={`才走了 ${fmtClock(endSec)}。不满 ${TRIAL_MIN_RECORD_MIN} 分钟的一场不留记录。`}
        confirmText="放弃" cancelText="接着守" onCancel={closeEnd}
        onConfirm={() => { closeEnd(); void finishTrial(); }} />
      <ActionSheet isOpen={confirmEnd && !!focusRun && !endShort} onClose={closeEnd} title={endTitle} actions={endActions} />
    </>
  );

  return (
    <P3RPage active={p3}>
    <P5RPage active={p5}>
    <motion.div
      initial={false} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
      className={`trial-page relative mx-auto max-w-2xl pb-8 ${isP4 ? 'p4-reskin' : ''} ${p5 ? 'p5-reskin p5-onink' : ''}`}
    >
      {p5 && (
        <div aria-hidden className="pointer-events-none absolute -inset-x-4 -top-6 h-[200px]" style={{ zIndex: -1 }}>
          <P5Slab color={P5R.red} seed={271} rot={8} style={{ right: -64, top: -20, width: 236, height: 146 }} />
          <P5Star size={24} fill={P5R.red} rot={-12} className="absolute" style={{ right: 34, top: 122 }} />
          <P5Dots className="absolute" style={{ left: 0, top: 64, width: 70, height: 90 }} color="#4a4741" />
        </div>
      )}
      {header}

      <motion.section {...riseIn(1)} className={`${cardCls} mt-4 p-4`} aria-label="试炼" data-testid="trial-stage">
        {stage}
      </motion.section>

      {/* 今天 / 这一周 */}
      <motion.section {...riseIn(2)} className={`${cardCls} mt-4 p-4`} aria-label="今天与最近七天">
        <div className="grid grid-cols-3 gap-2 text-center">
          <div>
            <div className="text-xl font-black tabular-nums text-gray-900 dark:text-white" data-testid="trial-today-min">{stats.todayMin}</div>
            <div className="text-[11px] font-bold text-gray-500 dark:text-gray-400">今日专注（分）</div>
          </div>
          <div>
            <div className="text-xl font-black tabular-nums text-gray-900 dark:text-white">{stats.todayPassed}</div>
            <div className="text-[11px] font-bold text-gray-500 dark:text-gray-400">今日通过（场）</div>
          </div>
          <div>
            <div className="text-xl font-black tabular-nums text-gray-900 dark:text-white">{Math.min(stats.todayBase, TRIAL_DAILY_POINT_CAP)}<span className="text-xs font-bold text-gray-400"> / {TRIAL_DAILY_POINT_CAP}</span></div>
            <div className="text-[11px] font-bold text-gray-500 dark:text-gray-400">今日点数</div>
          </div>
        </div>
        <div className="mt-4 flex h-20 items-end gap-1.5" role="img" aria-label={`最近七天专注 ${fmtMinutes(stats.weekMin)}`}>
          {stats.days.map((d) => (
            <div key={d.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
              <div className="text-[10px] font-bold tabular-nums text-gray-400">{d.minutes > 0 ? d.minutes : ''}</div>
              <div
                className={`w-full rounded-md ${d.key === todayKey ? 'bg-primary' : 'bg-gray-200 dark:bg-gray-600'}`}
                style={{ height: `${Math.max(d.minutes > 0 ? 8 : 3, Math.round((d.minutes / maxBar) * 48))}px` }}
              />
              <div className={`text-[10px] font-bold ${d.key === todayKey ? 'text-gray-900 dark:text-white' : 'text-gray-400'}`}>
                {d.key === todayKey ? '今天' : `${Number(d.key.slice(8))}日`}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between gap-2 text-[11px] font-bold text-gray-500 dark:text-gray-400">
          <span>近七天 {fmtMinutes(stats.weekMin)} · 通过 {stats.weekPassed} 场{stats.passStreak > 1 ? ` · 连着 ${stats.passStreak} 天` : ''}</span>
          <button type="button" onClick={() => setRulesOpen(true)} className="shrink-0 font-black text-primary underline-offset-2 hover:underline">规则</button>
        </div>
        {stats.totalSessions > 0 && (
          <div className="mt-1 text-[11px] text-gray-400">累计 {fmtMinutes(stats.totalMin)} · 通过 {stats.totalPassed} 场</div>
        )}
      </motion.section>

      {/* 今天的几场 */}
      {todayRows.length > 0 && (
        <motion.section {...riseIn(3)} className={`${cardCls} mt-4 p-4`} aria-label="今天的试炼">
          <div className="mb-2 text-xs font-black text-gray-500 dark:text-gray-400">今天的几场</div>
          <ul className="space-y-2">
            {todayRows.map((a) => {
              const t = trialOf(a);
              if (!t) return null;
              const d = new Date(a.date);
              const pts = TRIAL_ATTRS.filter((k) => (a.pointsAwarded?.[k] ?? 0) > 0).map((k) => `${names[k]} +${a.pointsAwarded[k]}`).join(' · ');
              return (
                <li key={a.id} className="flex items-center gap-2 text-sm">
                  <span className="w-11 shrink-0 text-xs font-bold tabular-nums text-gray-400">{String(d.getHours()).padStart(2, '0')}:{String(d.getMinutes()).padStart(2, '0')}</span>
                  <span className="min-w-0 flex-1 truncate font-semibold text-gray-800 dark:text-gray-100">{a.description}</span>
                  <span className={`shrink-0 text-[11px] font-black ${t.passed ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-400'}`}>{t.passed ? '通过' : '未守满'}</span>
                  <span className="shrink-0 text-[11px] font-bold text-gray-500 dark:text-gray-400">{pts || `${trialMinutes(a)} 分`}</span>
                </li>
              );
            })}
          </ul>
        </motion.section>
      )}

      {endDialog}

      <SheetModal isOpen={rulesOpen} onClose={() => setRulesOpen(false)} position="bottom" title="试炼的规则">
        <ul className="space-y-2.5 text-sm leading-relaxed text-gray-700 dark:text-gray-200">
          <li><b>立约</b>：写下做什么、记在哪一项、守多久。到点就算<b>通过</b>；中途收工也行，够 {TRIAL_MIN_RECORD_MIN} 分钟会照实记下，只是不算通过。</li>
          <li><b>点数</b>：一天里累计每满 {TRIAL_UNIT_MIN} 分钟出 1 点，记在当场选的那一项上。零头留在当天的账上，不会白丢。</li>
          <li><b>上限</b>：每天从试炼最多拿 {TRIAL_DAILY_POINT_CAP} 点。过了上限照样记时长、照样算通过。</li>
          <li><b>逆境</b>：某一项正在「逆流」里（连着几天没有增长——明早要掉点，或今早刚掉过）时对着它开一场，守住了额外 +1，这次逆流也就顶回去了。每项每天一次。</li>
          <li><b>一条记录</b>：每一场都是一条普通的记录——连续天数、委托板、今晚战场的弹药和 SP 都照常算它。</li>
          <li><b>钟</b>：按真实时间走。切到别的 App、息屏、甚至把 App 划掉都不会停；回来的时候按到点的那一刻结算。</li>
        </ul>
      </SheetModal>
    </motion.div>
    </P5RPage>
    </P3RPage>
  );
};

// ── 正在走 ───────────────────────────────────────────────────────────

const RunningView = ({ run, now, names, settling, notifBlocked, keepAwake, onEnd }: {
  run: TrialRun; now: number; names: Record<AttributeId, string>; settling: boolean; notifBlocked: boolean; keepAwake: boolean; onEnd: () => void;
}) => {
  const paused = isPaused(run);
  const sec = elapsedSec(run, now);
  const left = remainingSec(run, now);
  const rest = run.phase === 'rest';
  const stopwatch = run.mode === 'stopwatch';
  const color = rest ? '#94a3b8' : ATTR_COLORS[run.attribute];
  // 倒计时 / 休息：一圈慢慢走空；正计时：朝「满一个番茄」画满
  const value = stopwatch ? Math.min(1, sec / (TRIAL_STOPWATCH_PASS_MIN * 60)) : left / run.plannedSec;
  const passedMark = stopwatch && sec >= TRIAL_STOPWATCH_PASS_MIN * 60;
  const tooShort = sec < TRIAL_MIN_RECORD_MIN * 60;

  return (
    <div className="p5-ledgerform space-y-4" data-testid="trial-running">
      <TimerRing value={value} color={color} dim={paused}>
        <div className="text-[11px] font-black tracking-[0.2em] text-gray-400">
          {rest ? '休息中' : paused ? '已暂停' : stopwatch ? (passedMark ? '已通过 · 继续' : '正计时') : '守住'}
        </div>
        <div className="mt-1 text-[46px] font-black leading-none tracking-tight tabular-nums text-gray-900 dark:text-white" data-testid="trial-clock" aria-live="off">
          {fmtClock(stopwatch ? sec : left)}
        </div>
        {!rest && (
          <div className="mt-2 line-clamp-2 text-sm font-bold text-gray-700 dark:text-gray-200">{run.label || '专注'}</div>
        )}
      </TimerRing>

      {!rest && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs font-bold text-gray-500 dark:text-gray-400">
          <span className="flex items-center gap-1.5"><AttrDot id={run.attribute} />{names[run.attribute]}</span>
          <span>{stopwatch ? `满 ${TRIAL_STOPWATCH_PASS_MIN} 分钟算通过` : `约定 ${fmtMinutes(Math.round(run.plannedSec / 60))}`}</span>
          {run.adversity && <span className="font-black text-sky-600 dark:text-sky-400">逆境 · 守住 +1</span>}
          {run.pauses > 0 && <span>暂停 {run.pauses} 次</span>}
        </div>
      )}

      {rest ? (
        <div className="flex justify-center">
          <button type="button" disabled={settling} onClick={() => { void finishTrial(); }} className={ghostBtnCls}>跳过休息</button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={settling} onClick={() => (paused ? resumeTrial() : pauseTrial())} className={mainBtnCls} data-testid="trial-pause">
            {paused ? '继续' : '暂停'}
          </button>
          <button type="button" disabled={settling} onClick={onEnd} className={ghostBtnCls} data-testid="trial-end">
            {stopwatch ? (tooShort ? '放弃' : '收工') : tooShort ? '放弃' : '提前收工'}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-400">
        <span>{settling ? '正在结算…' : '可以离开这页，钟照走。'}</span>
        {wakeLockSupported() && (
          <button type="button" role="switch" aria-checked={keepAwake} onClick={() => setTrialPrefs({ keepAwake: !keepAwake })}
            className="shrink-0 font-black text-gray-500 dark:text-gray-300">
            屏幕常亮：{keepAwake ? '开' : '关'}
          </button>
        )}
      </div>
      {notifBlocked && !rest && (
        <p className="text-[11px] leading-relaxed text-amber-600 dark:text-amber-400">
          通知没有授权：到点时系统不会提醒。回到这一页会照常结算；想要到点提醒，去系统设置里给这个 App 打开通知。
        </p>
      )}
    </div>
  );
};

// ── 结果 ─────────────────────────────────────────────────────────────

const ResultView = ({ result, names, battleOn, todoTitle, canCheck, checked, onCheck, onRest, onAgain }: {
  result: TrialResult; names: Record<AttributeId, string>; battleOn: boolean;
  todoTitle?: string; canCheck: boolean; checked: boolean;
  onCheck: () => Promise<void>; onRest: (minutes: number) => void; onAgain: () => void;
}) => {
  const [busy, setBusy] = useState(false);
  const gained = gainedText(result.gained, names);
  // 落到属性上的数比「时长折点 + 逆境」多出来的部分：记录照常吃塔罗 / 技能 / 面具 / 同伴这些加成
  const extra = TRIAL_ATTRS.reduce((n, k) => n + (result.gained[k] ?? 0), 0) - (result.base + result.bonus);
  const restMin = suggestedRestMin(result.passedThatDay);
  const what = result.label || '专注';

  if (result.kind === 'discard') {
    return (
      <div className="p5-ledgerform space-y-3 py-2 text-center" data-testid="trial-result">
        <div className="text-lg font-black text-gray-900 dark:text-white">这一场没有留下记录</div>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {result.minutes >= TRIAL_MIN_RECORD_MIN
            ? `这 ${fmtMinutes(result.minutes)}按你的意思作废了。歇口气，再来。`
            : `不满 ${TRIAL_MIN_RECORD_MIN} 分钟的一场不算数。歇口气，再来。`}
        </p>
        <button type="button" onClick={onAgain} className={`${mainBtnCls} w-full`}>再来一场</button>
      </div>
    );
  }

  return (
    <div className="p5-ledgerform space-y-3" data-testid="trial-result">
      <div className="text-center">
        <div className="text-[11px] font-black tracking-[0.2em] text-gray-400">{result.passed ? 'TRIAL CLEARED' : 'EARLY FINISH'}</div>
        <div className="mt-1 text-2xl font-black text-gray-900 dark:text-white">{result.passed ? '试炼通过' : '提前收工'}</div>
        <div className="mt-1 flex items-center justify-center gap-1.5 text-sm font-bold text-gray-700 dark:text-gray-200">
          <AttrDot id={result.attribute} />
          <span className="truncate">{what}</span>
          <span className="shrink-0 text-gray-400">· {fmtMinutes(result.minutes)}</span>
        </div>
      </div>

      <div className="rounded-xl bg-gray-50 dark:bg-gray-900 px-3 py-2.5 text-center">
        <div className="text-base font-black text-gray-900 dark:text-white" data-testid="trial-gained">
          {gained || '这一场没有出点'}
        </div>
        <div className="mt-1 space-y-0.5 text-[11px] leading-relaxed text-gray-500 dark:text-gray-400">
          {result.bonus > 0 && <div>其中逆境加成 +{result.bonus}：{names[result.attribute]}的这次逆流被顶回去了。</div>}
          {extra > 0 && <div>其中 +{extra} 来自今天的加成（塔罗 / 技能 / 面具 / 同伴）。</div>}
          {result.capped
            ? <div>今天试炼的点已经拿满（{TRIAL_DAILY_POINT_CAP}），时长照样记下了。</div>
            : result.nextIn !== null && <div>今天再专注 {result.nextIn} 分钟，出下一点。</div>}
          {!result.passed && (
            <div>{result.mode === 'stopwatch' ? `不满 ${TRIAL_STOPWATCH_PASS_MIN} 分钟` : `没守满约定的 ${fmtMinutes(result.plannedMin)}`}，这一场不算通过。</div>
          )}
          {battleOn && gained && <div>点数已折成 SP；今晚{names[result.attribute]}的技能多一发弹药。</div>}
        </div>
      </div>

      {todoTitle && (canCheck || checked) && (
        <button type="button" disabled={busy || checked}
          onClick={async () => { setBusy(true); try { await onCheck(); } finally { setBusy(false); } }}
          className={`${ghostBtnCls} flex w-full items-center justify-center gap-2`} data-testid="trial-check-todo">
          <span aria-hidden>{checked ? '✓' : '☐'}</span>
          <span className="truncate">{checked ? `已勾掉「${todoTitle}」` : `顺手勾掉「${todoTitle}」`}</span>
        </button>
      )}

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => onRest(restMin)} className={ghostBtnCls} data-testid="trial-rest">歇 {restMin} 分钟</button>
        <button type="button" onClick={onAgain} className={mainBtnCls} data-testid="trial-again">再来一场</button>
      </div>
    </div>
  );
};
