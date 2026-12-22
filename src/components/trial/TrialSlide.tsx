/**
 * 首页上和逆境试炼有关的两样（第 38 批 v 重写）：
 *   · TrialSlide：「今日仪式」里的入口 + 今天的合计。试炼在走的时候这一页收起来（useTrialLive）——
 *     底栏上沿已经有一条钟了，首页不再摆第二个；三套首页各有自己的卡壳，这里只出「写什么、点了去哪」；
 *   · useTideCard：「逆流预警」那张卡说什么、点了去哪。试炼中的时候逆流是停着的，照实说。
 */
import { useMemo, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, toLocalDateKey } from '@/store';
import type { AttributeId } from '@/types';
import { useUiChannel } from '@/ui/useUiChannel';
import { TRIAL_ATTR_MAX, fmtMinutes, splitAttrs, trialDayTotals } from '@/utils/trial';
import { currentAdversity, openTrialWith, useTrialStore } from '@/utils/trialRun';
import { attrText } from './shared';
import { copyText } from '@/i18n/core';

export interface TrialSlideView { title: string; sub: string; onClick: () => void }

/** 有一场（或一轮里正歇着）在走 */
export const useTrialLive = (): boolean => useTrialStore((s) => !!s.run);

export const TrialSlide = ({ render }: { render: (p: TrialSlideView) => ReactNode }) => {
  const { activities, attributes, names, ccOn } = useAppStore(useShallow((s) => ({
    activities: s.activities, attributes: s.attributes, names: s.settings.attributeNames, ccOn: s.settings.countercurrentEnabled,
  })));
  const todayKey = toLocalDateKey();
  const totals = useMemo(() => trialDayTotals(activities, todayKey), [activities, todayKey]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tides = useMemo(() => currentAdversity(), [activities, attributes, ccOn, todayKey]);

  if (tides.length > 0) {
    // 一场最多记三项：逆流里的不止三项时，先带上前三项
    const sub = `${tides.length > TRIAL_ATTR_MAX ? `${tides.length} 项` : attrText(names, tides)}在逆流里：${tides.length > 1 ? `一场能顶回${tides.length > TRIAL_ATTR_MAX ? ` ${TRIAL_ATTR_MAX} 项` : '去'}` : '对着它通过一场，多 +1'}`;
    return <>{render({ title: copyText('逆境试炼'), sub, onClick: () => openTrialWith(splitAttrs(tides)) })}</>;
  }
  const sub = totals.sessions > 0 ? `今天专注 ${fmtMinutes(totals.minutes)} · 通过 ${totals.passed} 场` : '一次只做一件事，时间折成属性点';
  return <>{render({ title: copyText('逆境试炼'), sub, onClick: () => openTrialWith(null) })}</>;
};

const NONE: readonly AttributeId[] = [];
/** 「逆流预警」那张卡。cta = 右边 / 标题旁那几个字；没有 onClick = 试炼关着，只是一张告示 */
export function useTideCard(warnings: readonly AttributeId[]): { cta: string; sub: string; onClick?: () => void } {
  const { names, enabled } = useAppStore(useShallow((s) => ({ names: s.settings.attributeNames, enabled: s.settings.trialEnabled !== false })));
  /** 正在试炼的那一场对着逆流里的哪几项（空的 = 选的都没在逆流）；undefined = 没在试炼 */
  const facing = useTrialStore((s) => (s.run?.phase === 'focus' ? s.run.tides ?? NONE : undefined));
  if (enabled && facing) {
    return {
      cta: '试炼中', sub: facing.length ? `逆流先等着；这一场通过，${attrText(names, facing)}就顶回去了` : '逆流先等着，收工之后再算',
      onClick: () => openTrialWith(null),
    };
  }
  return {
    cta: '开一场试炼顶回去',
    sub: `${warnings.map((id) => names[id]).join('、')} 已连续3日无增长，明日将${warnings.length > 1 ? '各' : ''}扣减 1 点`,
    ...(enabled ? { onClick: () => openTrialWith(splitAttrs(warnings)) } : {}),
  };
}

/** 沙漏小图（P3 / P5 的仪式卡图标位用） */
export const TrialGlyph = ({ color = 'currentColor', size = 24 }: { color?: string; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M6.5 3.5h11M6.5 20.5h11" />
    <path d="M7.5 3.5v2.6c0 1.6.8 3.1 2.2 4L12 12l2.3-1.9c1.4-.9 2.2-2.4 2.2-4V3.5M7.5 20.5v-2.6c0-1.6.8-3.1 2.2-4L12 12l2.3 1.9c1.4.9 2.2 2.4 2.2 4v2.6" />
  </svg>
);

/** 中性 / 黄频道的小卡（与「今日星象」「一年前的今天」同一套壳） */
export const TrialNeutralCard = ({ title, sub, onClick }: TrialSlideView) => {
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
          <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl" style={{ background: '#131313' }}>
            <TrialGlyph color="var(--ui-bg, #ffd900)" size={22} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-black leading-snug text-[#131313]">{title}</div>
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
          <div className="text-sm font-black text-rose-800 dark:text-rose-200">{title}</div>
          <div className="mt-0.5 truncate text-[11px] text-rose-700/80 dark:text-rose-300/70">{sub}</div>
        </div>
        <div className="flex-shrink-0 text-xl text-rose-400 dark:text-rose-500">›</div>
      </div>
    </motion.button>
  );
};
