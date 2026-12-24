/**
 * 共战纪念册
 *
 * 展示某一对 COOP 曾共同击败的全部羁绊之影（纪念图章）。
 * 数据来源：Confidant.coopMemorials（本地 Dexie 持久化，由 settleFinishedShadows 维护）
 */

import { P5AttrGlyph } from '@/components/p5r/kit';
import { Mark } from '@/ui/Mark';
import type { AttributeId, Confidant, CoopMemorialStamp } from '@/types';
import { archetypeById } from '@/constants/coopShadowPool';
import { useAppStore } from '@/store';
import { SheetModal } from '@/components/SheetModal';
import { Notice } from './PactModals';
import { copyText } from '@/i18n/core';

interface Props {
  isOpen: boolean;
  confidant: Confidant | null;
  onClose: () => void;
}

export function CoopMemorialPanel({ isOpen, confidant, onClose }: Props) {
  const attributeNames = useAppStore(s => s.settings.attributeNames);

  // 仅展示胜利图章；撤退 stamp 只用作去重（shadowId 以 'retreat-' 开头）
  const memorials = (confidant?.coopMemorials ?? [])
    .filter(m => !m.shadowId.startsWith('retreat-'))
    .sort((a, b) => new Date(b.defeatedAt).getTime() - new Date(a.defeatedAt).getTime());

  return (
    <SheetModal isOpen={isOpen && !!confidant} onClose={onClose} title="共战纪念">
      <div className="space-y-2.5">
        {memorials.length === 0 ? (
          <Notice icon="moon" title="还没有共战记录">下一次月相之夜，等待羁绊之影的降临。</Notice>
        ) : (
          <>
            <p className="text-xs opacity-80">与 {confidant?.name} 共击暗影的全部记录</p>
            {memorials.map((m, i) => <MemorialStampCard key={`${m.shadowId}-${m.defeatedAt}-${i}`} stamp={m} attributeNames={attributeNames} />)}
          </>
        )}
      </div>
    </SheetModal>
  );
}

function MemorialStampCard({ stamp, attributeNames }: { stamp: CoopMemorialStamp; attributeNames: Record<string, string> }) {
  const archetype = archetypeById(stamp.shadowId);
  const name = copyText(stamp.shadowName || archetype?.names?.[0] || '羁绊之影');
  const attrName = attributeNames[stamp.weaknessAttribute] || stamp.weaknessAttribute;
  const date = new Date(stamp.defeatedAt);
  const dateStr = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

  const contribution = stamp.myDamage && stamp.totalDamage
    ? Math.round((stamp.myDamage / stamp.totalDamage) * 100)
    : null;

  return (
    <div className="vf-group flex items-center gap-3">
      {/* 左侧大图章 */}
      <div
        aria-hidden
        className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl"
        style={{
          background: 'radial-gradient(circle at 30% 30%, rgba(251,191,36,0.35), rgb(var(--color-bond-bright-rgb) / 0.2))',
          border: '1px solid rgba(251,191,36,0.4)',
          boxShadow: '0 0 16px -4px rgba(251,191,36,0.5)',
        }}
      >
        <Mark name="eclipse" size={30} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-base font-black leading-snug text-gray-900 dark:text-white">{name}</div>
        <div className="mt-0.5 text-xs opacity-80">
          <span className="mr-1 inline-block align-[-0.15em]"><P5AttrGlyph id={stamp.weaknessAttribute as AttributeId} size={13} color="currentColor" /></span>{attrName} · {dateStr}
          {contribution !== null && <> · <span className="whitespace-nowrap">你的贡献 <b>{contribution}%</b></span></>}
        </div>
      </div>
    </div>
  );
}
