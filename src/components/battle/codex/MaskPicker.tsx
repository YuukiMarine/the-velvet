/**
 * 「换个样子」：给一项属性挑面具（12-26，作者的想法：属性名能自己起，面具也该能自己挑）。
 * 上面一大张是正在看的那张，下面十八张随便挑；每一格都摆在频道的纯色上，和草图一样。
 */
import { useEffect, useState } from 'react';
import { MASKS, maskOf } from '@/constants/masks';
import { SheetModal } from '@/components/SheetModal';
import { copyText, t } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { AttributeId, MaskId } from '@/types';
import { SheetActions } from '@/ui/dialog/parts';
import { useUiChannel } from '@/ui/useUiChannel';
import { playSound } from '@/utils/feedback';
import { MaskArt } from './MaskArt';
import './mask-picker.css';

export const MaskPicker = ({ attr, open, onClose }: { attr: AttributeId; open: boolean; onClose: () => void }) => {
  const masks = useAppStore((s) => s.settings.attributeMasks), name = useAppStore((s) => s.settings.attributeNames[attr]), save = useAppStore((s) => s.updateSettings);
  const channel = useUiChannel(), look = channel === 'neutral' ? 'p0' : channel, now = maskOf(masks, attr), [pick, setPick] = useState<MaskId>(now);
  useEffect(() => { if (open) setPick(now); /* 只在打开那一刻对一次 */ // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, attr]);
  const wear = () => {
    // 挑回它自己那张 = 当作没挑过
    const { [attr]: _old, ...rest } = masks ?? {}; void _old;
    if (pick !== now) { playSound('/battle-mask-swap.mp3', 0.6); void save({ attributeMasks: pick === attr ? rest : { ...rest, [attr]: pick } }); }
    onClose();
  };
  return (
    <SheetModal isOpen={open} onClose={onClose} title="换个样子" ghost={t('battle.mask')} footer={<SheetActions ok="就戴这张" onOk={wear} onCancel={onClose} />}>
      <div className={`mp mp-${look}`}>
        <div className="mp-now mk-plate"><MaskArt key={pick} id={pick} look={look} roomy /><p><small>{name}</small><b>{copyText(MASKS.find((m) => m.id === pick)?.name ?? '')}</b></p></div>
        <div role="radiogroup" aria-label="面具" className="mp-all">
          {MASKS.map((m) => (
            <button key={m.id} type="button" role="radio" aria-checked={pick === m.id} onClick={() => { if (pick !== m.id) { setPick(m.id); playSound('/ui-menu.mp3', 0.4); } }}>
              <span className="mk-plate"><MaskArt id={m.id} look={look} roomy /></span><b>{copyText(m.name)}</b>
            </button>
          ))}
        </div>
      </div>
    </SheetModal>
  );
};
