import { useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { SheetActions } from '@/ui/dialog/parts';
import { useAppStore } from '@/store';
import type { AttributeId } from '@/types';
import { copyText } from '@/i18n/core';
import { DECAYED_NOTE } from './useDailyDecay';

/** 逆流衰减通知：昨天有哪几项属性被扣了点 */
export const DecayNotice = ({ attrs, onClose }: { attrs: AttributeId[]; onClose: () => void }) => {
  const names = useAppStore((s) => s.settings.attributeNames);
  // 关的时候名单会被清空，退场那几帧接着显示原来那几项
  const [shown, setShown] = useState(attrs);
  if (attrs.length > 0 && attrs !== shown) setShown(attrs);
  return (
    <SheetModal isOpen={attrs.length > 0} onClose={onClose} position="center" title="逆流侵蚀" footer={<SheetActions ok="知道了" onOk={onClose} />}>
      <p className="mb-3 text-[14px] leading-relaxed text-gray-700 dark:text-gray-200">{copyText(DECAYED_NOTE)}</p>
      <ul className="vf-group space-y-2">
        {shown.map((id) => (
          <li key={id} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate text-[16px] font-bold text-gray-900 dark:text-white">{names[id]}</span>
            <span className="shrink-0 text-[18px] font-black tabular-nums text-red-500">−1</span>
          </li>
        ))}
      </ul>
    </SheetModal>
  );
};
