import { useEffect, useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { Chips, SheetActions } from '@/ui/dialog/parts';
import { useAppStore } from '@/store';
import { AttributeId } from '@/types';
import { triggerSuccessFeedback } from '@/utils/feedback';
import { ATTR_IDS } from './weeklyGoalShared';

/** 周目标达成：挑一项属性领奖励 */
export const CelebrationModal = ({ isOpen, onClose, settings, attributes, onConfirm }: {
  isOpen: boolean;
  onClose: () => void;
  settings: ReturnType<typeof useAppStore.getState>['settings'];
  attributes: ReturnType<typeof useAppStore.getState>['attributes'];
  onConfirm: (attr: AttributeId) => void;
}) => {
  const [picked, setPicked] = useState<AttributeId | null>(null);
  useEffect(() => {
    if (!isOpen) return;
    setPicked(null);
    triggerSuccessFeedback();
  }, [isOpen]);
  const reward = (id: AttributeId) => ((attributes.find((a) => a.id === id)?.level ?? 0) >= 3 ? 7 : 5);
  return (
    <SheetModal isOpen={isOpen} onClose={onClose} position="center" title="本周目标达成"
      footer={<SheetActions ok={picked ? `领取 +${reward(picked)}` : '领取奖励'} onOk={() => picked && onConfirm(picked)} onCancel={onClose} disabled={!picked} />}>
      <p className="mb-3.5 text-[14px] leading-relaxed text-gray-700 dark:text-gray-200">这周最用力的是哪一项？奖励记在它上面。</p>
      <Chips label="奖励记在哪项属性" big cols={2} value={picked ?? ''} onPick={(id) => setPicked(id as AttributeId)}
        items={ATTR_IDS.map((id) => ({ value: id as string, label: <><b>{settings.attributeNames[id]}</b><small>+{reward(id)} 点</small></> }))} />
    </SheetModal>
  );
};
