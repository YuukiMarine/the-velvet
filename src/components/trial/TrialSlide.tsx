/**
 * 首页「今日仪式」里的逆境试炼那一页（第 38 批 m）。
 *
 * 三套首页各有自己的卡壳（中性 / 黄用下面的 TrialNeutralCard，蓝 / 红用各自的 RitualSlab），
 * 所以这里只出「写什么、点了去哪」：TrialSlide 用 render 把标题 / 副标题 / 点击交给外面画（和「一年前的今天」同一个做法）。
 * 有钟在走的时候每秒走一次字——状态关在这个小组件里，不拖着整张首页重画。
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { useAppStore, toLocalDateKey } from '@/store';
import { useUiChannel } from '@/ui/useUiChannel';
import { elapsedSec, fmtClock, fmtMinutes, isPaused, remainingSec, trialDayTotals } from '@/utils/trial';
import { currentAdversity, openTrialWith, useTrialStore } from '@/utils/trialRun';

export interface TrialSlideView { title: string; sub: string; onClick: () => void; live: boolean }

export const TrialSlide = ({ render }: { render: (p: TrialSlideView) => ReactNode }) => {
  const run = useTrialStore((s) => s.run);
  const result = useTrialStore((s) => s.result);
  const activities = useAppStore((s) => s.activities);
  const attributes = useAppStore((s) => s.attributes);
  const names = useAppStore((s) => s.settings.attributeNames);
  const ccOn = useAppStore((s) => s.settings.countercurrentEnabled);
  const setCurrentPage = useAppStore((s) => s.setCurrentPage);

  const paused = !!run && isPaused(run);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    if (!run || paused) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [run, paused]);

  const todayKey = toLocalDateKey();
  const totals = useMemo(() => trialDayTotals(activities, todayKey), [activities, todayKey]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const warnings = useMemo(() => currentAdversity(), [activities, attributes, ccOn, todayKey]);

  let view: TrialSlideView;
  if (run) {
    const stopwatch = run.mode === 'stopwatch' && run.phase === 'focus';
    const clock = fmtClock(stopwatch ? elapsedSec(run, now) : remainingSec(run, now));
    view = run.phase === 'rest'
      ? { title: `休息中 · ${clock}`, sub: '歇够了回来，下一场随时可以开', onClick: () => setCurrentPage('trial'), live: true }
      : {
          title: `${paused ? '已暂停' : '试炼中'} · ${clock}`,
          sub: `${run.label || '专注'} · ${names[run.attribute]}${run.adversity ? ' · 逆境' : ''}`,
          onClick: () => setCurrentPage('trial'), live: true,
        };
  } else if (result && result.kind === 'record') {
    view = {
      title: result.passed ? '试炼通过' : '已收工',
      sub: `${result.label || '专注'} · ${fmtMinutes(result.minutes)} · 点开看这一笔`,
      onClick: () => setCurrentPage('trial'), live: false,
    };
  } else if (warnings.length > 0) {
    view = {
      title: '逆境试炼',
      sub: `${warnings.map((id) => names[id]).join('、')}在逆流里：开一场顶回去，守住 +1`,
      onClick: () => openTrialWith({ attribute: warnings[0] }), live: false,
    };
  } else {
    view = {
      title: '逆境试炼',
      sub: totals.sessions > 0
        ? `今天专注 ${fmtMinutes(totals.minutes)} · 通过 ${totals.passed} 场`
        : '开一场番茄钟：守住的时间记成属性',
      onClick: () => setCurrentPage('trial'), live: false,
    };
  }
  return <>{render(view)}</>;
};

/** 沙漏小图（P3 / P5 的仪式卡图标位用） */
export const TrialGlyph = ({ color = 'currentColor', size = 24 }: { color?: string; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M6.5 3.5h11M6.5 20.5h11" />
    <path d="M7.5 3.5v2.6c0 1.6.8 3.1 2.2 4L12 12l2.3-1.9c1.4-.9 2.2-2.4 2.2-4V3.5M7.5 20.5v-2.6c0-1.6.8-3.1 2.2-4L12 12l2.3 1.9c1.4.9 2.2 2.4 2.2 4v2.6" />
  </svg>
);

/** 中性 / 黄频道的小卡（与「今日星象」「一年前的今天」同一套壳） */
export const TrialNeutralCard = ({ title, sub, onClick, live }: TrialSlideView) => {
  const isP4 = useUiChannel() === 'p4';
  if (isP4) {
    return (
      <motion.button
        onClick={onClick}
        whileTap={{ scale: 0.98 }}
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="relative w-full overflow-hidden rounded-2xl p-2 text-left"
        data-testid="trial-slide"
      >
        <div className="flex items-start gap-2.5">
          <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl" style={{ background: live ? 'var(--p4-orange, #f9a11b)' : '#131313' }}>
            <TrialGlyph color={live ? '#131313' : 'var(--ui-bg, #ffd900)'} size={22} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-black leading-snug tabular-nums text-[#131313]">{title}</div>
            <div className="mt-0.5 truncate text-[11px] font-semibold leading-snug text-[var(--ui-muted)]">{sub}</div>
          </div>
        </div>
      </motion.button>
    );
  }
  return (
    <motion.button
      onClick={onClick}
      whileTap={{ scale: 0.98 }}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="relative w-full overflow-hidden rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50 to-orange-50 p-4 text-left dark:border-rose-700/40 dark:from-rose-950/40 dark:to-orange-950/30"
      data-testid="trial-slide"
    >
      <div className="flex items-center gap-3">
        <div className="flex-shrink-0 text-rose-700 dark:text-rose-200"><TrialGlyph size={26} /></div>
        <div className="min-w-0 flex-1">
          <div className="text-sm font-black tabular-nums text-rose-800 dark:text-rose-200">{title}</div>
          <div className="mt-0.5 truncate text-[11px] text-rose-700/80 dark:text-rose-300/70">{sub}</div>
        </div>
        <div className="flex-shrink-0 text-xl text-rose-400 dark:text-rose-500">›</div>
      </div>
    </motion.button>
  );
};
