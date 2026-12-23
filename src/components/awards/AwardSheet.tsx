/** 点开一枚成就：是什么、到几了、哪天拿到的。能改的给一颗「编辑」 */
import { useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { t } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { Achievement } from '@/types';
import { Meter, MiniTag } from '@/ui/dialog/parts';
import { IconMark } from '@/ui/Mark';
import { canEditAward, condText, isCustomAward, type Award } from './awards';

export const AwardSheet = ({ award, onClose, onEdit }: { award: Award | null; onClose: () => void; onEdit: (a: Achievement) => void }) => {
  const names = useAppStore((s) => s.settings.attributeNames);
  // 关掉的时候留着内容，让它带着字退场
  const [x, setX] = useState(award); if (award && award !== x) setX(award);
  if (!x) return null;
  const a = x.a, cond = isCustomAward(a) ? condText(a, names) : null, when = a.unlockedDate && new Date(a.unlockedDate);
  return (
    <SheetModal
      isOpen={!!award} onClose={onClose} title={x.title}
      footer={canEditAward(a) ? <button type="button" className="w-full rounded-xl bg-primary py-3 font-bold text-white" onClick={() => onEdit(a)}>{isCustomAward(a) ? t('award.edit') : t('award.edit.pen')}</button> : undefined}
    >
      <div className="space-y-4">
        <Meter big={x.n} small={`/${x.goal}`} ratio={x.n / x.goal} tags={<><MiniTag hot={a.unlocked}>{a.unlocked ? t('award.got') : x.kind}</MiniTag>{a.unlocked && <MiniTag>{x.kind}</MiniTag>}</>}>
          <p className="flex items-center gap-2 font-bold"><IconMark icon={x.icon} size={22} />{x.why}</p>
          {cond && <p>{cond}</p>}
          {when && <p>{t('award.date', { date: `${when.getFullYear()}/${when.getMonth() + 1}/${when.getDate()}` })}</p>}
        </Meter>
      </div>
    </SheetModal>
  );
};
