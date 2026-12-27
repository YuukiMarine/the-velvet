/**
 * 底栏上沿的一条（第 38 批 v）：试炼中 / 停着 / 歇着 / 刚通过还没看——每一页都是它，像音乐软件的迷你播放条。
 *
 * 替掉左下角那枚压着内容的小钟。它长在底栏里头，把高度写进 --trial-strip-h，页面底边、悬浮按钮跟着让开；
 * 宽屏没有底栏，浮在右下角，占的高度写进 --trial-float-h（右下角的「＋」照样往上让）。
 * 到点结算也由它叫：无论在哪一页它都挂着（试炼页自己也会叫，结算是排队幂等的）。
 */
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store';
import { useShellChannel } from '@/ui/useUiChannel';
import { zClass } from '@/utils/zIndex';
import { LkIcon } from '@/components/ledger/ui/icons';
import { elapsedSec, fmtClock, isPaused, progressOf, remainingSec } from '@/utils/trial';
import { pauseTrial, resumeTrial, useTrialStore } from '@/utils/trialRun';
import { MoonDot } from './art';
import { usePhoneLayout } from '@/ui/usePhoneLayout';
import { useNow, useSettleWhenDue } from './hooks';
import './where';
import './strip.css';

const HEIGHT = { p3: 46, p4: 52, p5: 52, neutral: 52 } as const;
/** 宽屏那块浮着的：自己 54 高，再留一道缝 */
const FLOAT_ROOM = 66;

/** 现在该不该有这一条：试炼页自己有整屏，不用它 */
function useStrip() {
  const { run, result } = useTrialStore(useShallow((s) => ({ run: s.run, result: s.result })));
  const away = useAppStore((s) => s.currentPage !== 'trial');
  const enabled = useAppStore((s) => s.settings.trialEnabled !== false);
  // 作废的不提；一轮里歇着的时候，上一场的结果由歇的那一条带着（点开就看得到）
  const fresh = !run && result?.kind === 'record' ? result : null;
  return { run, fresh, show: enabled && away && (!!run || !!fresh) };
}

const Body = () => {
  const channel = useShellChannel();
  const { run, fresh } = useStrip();
  const setCurrentPage = useAppStore((s) => s.setCurrentPage);
  const now = useNow(run);
  useSettleWhenDue(run, now);
  if (!run && !fresh) return null;
  const go = () => setCurrentPage('trial');
  const fill = 'var(--st-fill)';
  if (!run) {
    return (
      <div className={`tr-strip ${channel}`} data-testid="trial-strip">
        <i className="bar" style={{ width: '100%' }} aria-hidden />
        <button type="button" className="go" onClick={go} aria-label={`${fresh!.passed ? '试炼通过' : '已收工'}，点开看结果`}>
          <MoonDot f={1} size={24} on={fill} />
          <span className="lb" style={{ color: 'inherit' }}>{fresh!.passed ? '试炼通过' : '已收工'}</span><span className="lb">{fresh!.label || '专注'}</span>
          <span className="st" style={{ marginLeft: 'auto', paddingRight: 12 }}>看结果</span>
        </button>
      </div>
    );
  }
  const rest = run.phase === 'rest';
  const paused = isPaused(run);
  const sw = run.mode === 'stopwatch' && !rest;
  const sec = elapsedSec(run, now);
  const clock = fmtClock(sw ? sec : remainingSec(run, now));
  const f = sw ? Math.min(1, sec / 1500) : progressOf(run, now);
  const hint = rest ? (run.series ? `歇着，接下来：${run.label || '专注'}` : '歇一会儿') : run.label || '专注';
  return (
    <div className={`tr-strip ${channel}`} data-testid="trial-strip">
      <i className="bar" style={{ width: `${(f * 100).toFixed(1)}%` }} aria-hidden />
      <button type="button" className="go" onClick={go} aria-label={`${rest ? '歇着' : paused ? '试炼停着' : '试炼中'}，${clock}，${hint}。点开回到试炼`}>
        {rest ? <span style={{ display: 'flex', color: fill }}><LkIcon name="bulb" size={22} sw={2.2} /></span> : <MoonDot f={f} size={24} on={channel === 'neutral' ? '#ffffff' : channel === 'p5' ? '#f8f8f6' : channel === 'p4' ? '#ffd900' : '#f4f8e2'} />}
        <span className="ck">{clock}</span>
        <span className="lb">{hint}</span>
        {paused && <span className="st">停着</span>}
      </button>
      {!rest && (
        <button type="button" className="pz" onClick={() => (paused ? resumeTrial() : pauseTrial())} aria-label={paused ? '继续' : '暂停'} data-testid="trial-strip-pause">
          <LkIcon name={paused ? 'play' : 'hold'} size={22} />
        </button>
      )}
    </div>
  );
};

/** 手机：底栏的第一行。宽屏没有底栏，走下面浮着的那块 */
export function TrialStrip() {
  const { show } = useStrip();
  const channel = useShellChannel();
  const on = usePhoneLayout() && show;
  const h = HEIGHT[channel];
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    root.style.setProperty('--trial-strip-h', `${h}px`);
    root.setAttribute('data-trial-strip', '1');
    return () => { root.style.removeProperty('--trial-strip-h'); root.removeAttribute('data-trial-strip'); };
  }, [on, h]);
  return (
    <AnimatePresence initial={false}>
      {on && (
        <motion.div key="strip" initial={{ height: 0 }} animate={{ height: h }} exit={{ height: 0 }} transition={{ duration: 0.22, ease: [0.3, 0.8, 0.3, 1] }} style={{ overflow: channel === 'p3' ? 'hidden' : 'visible' }}>
          <Body />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function TrialStripFloat() {
  const { show } = useStrip();
  const channel = useShellChannel();
  const on = !usePhoneLayout() && show;
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    root.style.setProperty('--trial-float-h', `${FLOAT_ROOM}px`);
    return () => { root.style.removeProperty('--trial-float-h'); };
  }, [on]);
  return createPortal(
    <AnimatePresence>
      {on && (
        <motion.div key="float" className={`tr-float ${channel} ${zClass.nav}`} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} transition={{ duration: 0.22 }}>
          <Body />
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/** 任务上的小标：这件事正在试炼。给了 stepId 就只认大事件里的这一步 */
export function TrialLiveTag({ todoId, stepId, className }: { todoId: string; stepId?: string; className?: string }) {
  const channel = useShellChannel();
  const live = useTrialStore((s) => s.run?.phase === 'focus' && s.run.todoId === todoId && (!stepId || s.run.stepId === stepId));
  const enabled = useAppStore((s) => s.settings.trialEnabled !== false);
  if (!live || !enabled) return null;
  return <span className={`tr-live ${channel} ${className ?? ''}`} data-testid="trial-live"><MoonDot f={0.4} size={12} on="currentColor" off="rgba(255,255,255,0.32)" />试炼中</span>;
}
