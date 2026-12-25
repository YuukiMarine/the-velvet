/**
 * 羁绊之影 胜利 / 撤退结算屏
 *
 * 在攻击封印的瞬间 / loadSocial 发现对方击败的瞬间弹出。
 * 奖励按实际发放显示：连胜 / 羁绊等级 / 终结者各算多少，与结算共用 coopVictoryReward。画面在 cheer/Victory。
 */

import { useRef } from 'react';
import { Victory } from '@/components/cheer/Victory';
import type { CoopShadow } from '@/types';
import { archetypeById } from '@/constants/coopShadowPool';
import {
  REWARD_SP_VICTORY,
  REWARD_SP_RETREAT,
  coopVictoryReward,
} from '@/services/coopShadows';
import { useAppStore } from '@/store';
import { playSound } from '@/utils/feedback';
import { copyText, dateLang } from '@/i18n/core';

interface Props {
  isOpen: boolean;
  shadow: CoopShadow | null;
  partnerName: string;
  /** 当前用户的 PB id，用来判断是不是终结者 */
  selfPbId?: string;
  onClose: () => void;
}

export function CoopVictoryScreen({ isOpen, shadow, partnerName, selfPbId, onClose }: Props) {
  const settings = useAppStore(s => s.settings);
  const confidants = useAppStore(s => s.confidants);
  const playedForRef = useRef<string | null>(null);

  // 同一只影子只响一次：关掉再翻出来不重播
  const fanfare = () => {
    if (!shadow || playedForRef.current === shadow.id) return;
    playedForRef.current = shadow.id;
    playSound('/battle-fanfare.mp3', 0.7);
  };

  // 关着也要留在树上，退场才放得出来
  const idle = <Victory isOpen={false} onClose={onClose} won heading={null} sub={null} rows={[]} button={null} />;
  if (!shadow) return idle;

  const isVictory = shadow.status === 'defeated';
  const isRetreat = shadow.status === 'retreated';
  if (!isVictory && !isRetreat) return idle;

  const archetype = archetypeById(shadow.shadowId);
  const shadowName = copyText(shadow.nameOverride || archetype?.names?.[0] || '羁绊之影');
  const weakAttr = shadow.weaknessAttribute;
  const attrName = settings.attributeNames[weakAttr] || weakAttr;
  // 本机的同伴卡 + 本机领奖时写下的那枚图章（领过了就照它显示，保证和实际发的一致）
  const partnerId = shadow.userAId === selfPbId ? shadow.userBId : shadow.userAId;
  const confidant = confidants.find(c => c.source === 'online' && !c.archivedAt && c.linkedCloudUserId === partnerId);
  const localStamp = confidant?.coopMemorials?.find(m => m.recordId === shadow.id && !m.shadowId.startsWith('retreat-'));
  // 终结者：领过奖的看图章，没领的看击杀时冻进去的 finisherId（总攻击收尾也认得出），再退回共鸣印记
  const isFinisher = isVictory && (localStamp?.reward
    ? localStamp.reward.finisher
    : shadow.memorialStamp?.finisherId ? shadow.memorialStamp.finisherId === selfPbId : shadow.resonanceBy === selfPbId);
  const computed = coopVictoryReward({ streak: localStamp?.reward?.streak ?? shadow.memorialStamp?.streak ?? 1, bondLevel: confidant?.intimacy ?? 0, isFinisher });
  const reward = localStamp?.reward
    ? { ...computed, attr: localStamp.reward.attr, intimacy: localStamp.reward.intimacy, sp: localStamp.reward.sp }
    : computed;
  // SP 明细：羁绊那份由总数倒推（领奖后等级可能涨了，按现在的等级重算会差 1）
  const spBond = Math.max(0, reward.sp - REWARD_SP_VICTORY - reward.spStreak - reward.spFinisher);
  const spParts = [
    `基础 ${REWARD_SP_VICTORY}`,
    reward.spStreak > 0 ? `连胜 +${reward.spStreak}` : null,
    spBond > 0 ? `羁绊 +${spBond}` : null,
    reward.spFinisher > 0 ? `终结者 +${reward.spFinisher}` : null,
  ].filter(Boolean).join(' · ');

  const partner = <>@{partnerName}</>;
  return (
    <Victory
      isOpen={isOpen} onClose={onClose} won={isVictory}
      onShown={isVictory ? fanfare : undefined}
      heading={isVictory ? <>你们封印了《{shadowName}》</> : <>《{shadowName}》悄然离去</>}
      sub={<>与 {partner} 的共战记录</>}
      streak={isVictory ? reward.streak : 0}
      button={isVictory ? <>不负相见</> : <>下次再战</>}
      rows={isVictory ? [
        { id: 'attr', label: <>{attrName}（弱点属性）</>, value: `+${reward.attr}` },
        { id: 'bond', label: <>与 {partner} 的亲密度{reward.streak >= 3 && ' · 连胜加成'}</>, value: `+${reward.intimacy}` },
        { id: 'sp', label: <>战斗点数 SP</>, sub: spParts, value: `+${reward.sp}` },
        { id: 'stamp', label: <>共战纪念</>, sub: <>{new Date(shadow.defeatedAt ?? Date.now()).toLocaleDateString(dateLang())} · 在同伴详情页「共战纪念」中查看所有图章</>, value: <>已刻入</> },
      ] : [
        { id: 'bond', label: <>虽然没封印，但我们都在</>, sub: <>和 {partner} 的亲密度</>, value: '+1' },
        { id: 'sp', label: <>慰问 SP</>, value: `+${REWARD_SP_RETREAT}` },
      ]}
    />
  );
}
