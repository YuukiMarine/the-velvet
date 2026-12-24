/**
 * 首页上和逆境试炼有关的两样（第 38 批 v 重写）：
 *   · useTrialEntry：「今日仪式」里的入口 + 今天的合计。试炼在走的时候那张卡收起来（useTrialLive）——
 *     底栏上沿已经有一条钟了，首页不再摆第二个；卡长什么样归 home/Rituals 管，这里只出「写什么、点了去哪」；
 *   · useTideCard：「逆流预警」那张卡说什么、点了去哪。试炼中的时候逆流是停着的，照实说。
 */
import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, toLocalDateKey } from '@/store';
import type { AttributeId } from '@/types';
import { TRIAL_ATTR_MAX, fmtMinutes, splitAttrs, trialDayTotals } from '@/utils/trial';
import { currentAdversity, openTrialWith, useTrialStore } from '@/utils/trialRun';
import { attrText } from './shared';
import { copyText, t } from '@/i18n/core';

/** 有一场（或一轮里正歇着）在走 */
export const useTrialLive = (): boolean => useTrialStore((s) => !!s.run);

/** 「今日仪式」里试炼那张卡写什么、点了去哪。count = 今天通过了几场 */
export const useTrialEntry = (): { title: string; sub: string; count: number; onClick: () => void } => {
  const { activities, attributes, names, ccOn } = useAppStore(useShallow((s) => ({
    activities: s.activities, attributes: s.attributes, names: s.settings.attributeNames, ccOn: s.settings.countercurrentEnabled,
  })));
  const todayKey = toLocalDateKey();
  const totals = useMemo(() => trialDayTotals(activities, todayKey), [activities, todayKey]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tides = useMemo(() => currentAdversity(), [activities, attributes, ccOn, todayKey]);
  const title = copyText('逆境试炼'), count = totals.passed;

  if (tides.length > 0) {
    // 一场最多记三项：逆流里的不止三项时，先带上前三项
    const many = tides.length > TRIAL_ATTR_MAX;
    const who = many ? t('home.ritual.trial.items', { n: tides.length }) : attrText(names, tides);
    const sub = tides.length > 1 ? t('home.ritual.trial.many', { who, what: many ? t('home.ritual.trial.items', { n: TRIAL_ATTR_MAX }) : '' }) : t('home.ritual.trial.one', { who });
    return { title, sub, count, onClick: () => openTrialWith(splitAttrs(tides)) };
  }
  const sub = totals.sessions > 0 ? t('home.ritual.trial.today', { time: fmtMinutes(totals.minutes), n: totals.passed }) : t('home.ritual.trial.sub');
  return { title, sub, count, onClick: () => openTrialWith(null) };
};

const NONE: readonly AttributeId[] = [];
/** 「逆流预警」那张卡。cta = 右边 / 标题旁那几个字；没有 onClick = 试炼关着，只是一张告示 @copy */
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
