/** 今天还能请来帮忙的同伴（回血 / 回 SP），一人一行。数值按常量现算，不看存档里的旧值 */
import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store';
import { TAROT_BY_ID } from '@/constants/tarot';
import { copyText } from '@/i18n/core';
import { CONFIDANT_HEAL_HP_PCT, CONFIDANT_RESTORE_SP, formatBuffDisplay } from '@/utils/confidantLevels';

export interface SupportItem { confidantId: string; name: string; arcana: string; title: string; kind: 'hp' | 'sp'; amount: number }

export const useBattleSupport = () => {
  // confidants 进依赖：用掉一个之后名单要跟着少一个
  const { items, spend, maxHp, confidants } = useAppStore(useShallow(s => ({ items: s.getAvailableConfidantItems, spend: s.useConfidantBattleItem, maxHp: s.battleState?.playerMaxHp ?? 40, confidants: s.confidants })));
  const support = useMemo<SupportItem[]>(() => (['battle_heal', 'battle_sp'] as const).flatMap(k => items(k).map(it => ({
    confidantId: it.confidantId, name: it.confidantName, arcana: copyText(TAROT_BY_ID[it.arcanaId]?.name ?? ''), title: formatBuffDisplay(it.buff, it.arcanaId).title,
    kind: k === 'battle_heal' ? 'hp' as const : 'sp' as const, amount: k === 'battle_heal' ? Math.max(1, Math.round(maxHp * CONFIDANT_HEAL_HP_PCT)) : CONFIDANT_RESTORE_SP,
  }))), [items, maxHp, confidants]); // eslint-disable-line react-hooks/exhaustive-deps -- confidants 只当刷新信号
  const callSupport = async (it: SupportItem): Promise<boolean> => !!(await spend(it.confidantId, it.kind === 'hp' ? 'battle_heal' : 'battle_sp'));
  return { support, callSupport };
};
