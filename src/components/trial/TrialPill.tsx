/**
 * TrialPill — 有试炼在走（或刚结算完还没看）、人又不在试炼页时，左下角留一枚小钟：点一下回试炼页。
 *
 * 钟按墙上时间走，离开试炼页不会停；这枚小钟只是让人知道「还在走」，以及到点的那一下有个地方看得见。
 * portal 到 body，z 用 nav 档（40）：压在页面上、让位给任何弹层。左下角——右下角是各页的悬浮按钮和同步角标。
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { useAppStore } from '@/store';
import { useUiChannel } from '@/ui/useUiChannel';
import { zClass } from '@/utils/zIndex';
import { P3R } from '@/components/p3r/kit';
import { P5R } from '@/components/p5r/kit';
import { elapsedSec, fmtClock, isDue, isPaused, remainingSec } from '@/utils/trial';
import { settleIfDue, useTrialStore } from '@/utils/trialRun';

interface Skin { bg: string; fg: string; sub: string; accent: string; border: string; radius: number }

const skinOf = (channel: string, dark: boolean): Skin => {
  if (channel === 'p5') return { bg: '#050505', fg: P5R.paper, sub: 'rgba(240,233,223,0.7)', accent: P5R.red, border: `1.5px solid ${P5R.paper}`, radius: 4 };
  if (channel === 'p3') return { bg: '#0a1230', fg: '#ffffff', sub: 'rgba(255,255,255,0.72)', accent: P3R.cyan, border: 'none', radius: 6 };
  if (channel === 'p4') return { bg: '#131313', fg: '#ffffff', sub: 'rgba(255,255,255,0.72)', accent: 'var(--p4-orange, #f9a11b)', border: 'none', radius: 18 };
  return dark
    ? { bg: 'rgba(243,244,246,0.96)', fg: '#111827', sub: 'rgba(17,24,39,0.65)', accent: '#6366f1', border: 'none', radius: 16 }
    : { bg: 'rgba(17,24,39,0.94)', fg: '#ffffff', sub: 'rgba(255,255,255,0.7)', accent: '#a5b4fc', border: 'none', radius: 16 };
};

const Hourglass = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M6.5 3.5h11M6.5 20.5h11" />
    <path d="M7.5 3.5v2.6c0 1.6.8 3.1 2.2 4L12 12l2.3-1.9c1.4-.9 2.2-2.4 2.2-4V3.5M7.5 20.5v-2.6c0-1.6.8-3.1 2.2-4L12 12l2.3 1.9c1.4.9 2.2 2.4 2.2 4v2.6" />
  </svg>
);

export function TrialPill() {
  const run = useTrialStore((s) => s.run);
  const result = useTrialStore((s) => s.result);
  const currentPage = useAppStore((s) => s.currentPage);
  const enabled = useAppStore((s) => s.settings.trialEnabled !== false);
  const setCurrentPage = useAppStore((s) => s.setCurrentPage);
  const channel = useUiChannel();
  const dark = typeof document !== 'undefined' && document.documentElement.classList.contains('dark');
  const skin = skinOf(channel, dark);

  const paused = !!run && isPaused(run);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!run || paused) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [run, paused]);
  // 到点了：这枚小钟在哪一页都挂着，由它叫结算（试炼页自己也会叫，结算是排队幂等的）
  const due = !!run && isDue(run, now);
  useEffect(() => { if (due) void settleIfDue(); }, [due]);

  // 刚结算完、还没去试炼页看过的记录（作废的不提）
  const fresh = !run && result && result.kind === 'record' ? result : null;
  const show = enabled && currentPage !== 'trial' && (!!run || !!fresh);

  let text = '';
  let hint = '';
  if (run) {
    const stopwatch = run.mode === 'stopwatch' && run.phase === 'focus';
    text = fmtClock(stopwatch ? elapsedSec(run, now) : remainingSec(run, now));
    hint = run.phase === 'rest' ? '休息' : paused ? '已暂停' : (run.label || '试炼');
  } else if (fresh) {
    text = fresh.passed ? '试炼通过' : '已收工';
    hint = '点开看';
  }

  return createPortal(
    <AnimatePresence>
      {show && (
        <motion.button
          key="trial-pill"
          type="button"
          data-testid="trial-pill"
          aria-label={run ? `试炼进行中，${hint}，${text}，点击回到试炼页` : `${text}，点击查看`}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: 0.2 }}
          onClick={() => setCurrentPage('trial')}
          className={`fixed left-3 wide:left-[15.75rem] ${zClass.nav} flex max-w-[60vw] items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-black shadow-lg`}
          style={{
            bottom: 'calc(4rem + var(--app-bottom-safe-padding, var(--app-safe-bottom, 0px)) + var(--bottom-nav-overhang, 0px) + 0.75rem)',
            background: skin.bg, color: skin.fg, border: skin.border, borderRadius: skin.radius,
          }}
        >
          <span style={{ color: skin.accent }}><Hourglass /></span>
          <span className="tabular-nums">{text}</span>
          <span className="min-w-0 truncate text-[11px] font-bold" style={{ color: skin.sub }}>{hint}</span>
        </motion.button>
      )}
    </AnimatePresence>,
    document.body,
  );
}
