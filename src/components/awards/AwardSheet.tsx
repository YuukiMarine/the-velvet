/** 点开一枚成就：是什么、到几了、哪天拿到的。能改的给一颗「编辑」 */
import { useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { t } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { Achievement } from '@/types';
import { Meter, MiniTag } from '@/ui/dialog/parts';
import { IconMark } from '@/ui/Mark';
import { useDialogSkin } from '@/ui/dialog/base';
import { canEditAward, condText, isCustomAward, type Award } from './awards';
import { Trophy } from './Trophy';

export const AwardSheet = ({ award, onClose, onEdit }: { award: Award | null; onClose: () => void; onEdit: (a: Achievement) => void }) => {
  const names = useAppStore((s) => s.settings.attributeNames), red = useDialogSkin() === 'p5';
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
        <Meter big={red && a.unlocked ? <span className="aw-p5 aw5-big"><Trophy icon={x.icon} /></span> : x.n} small={red && a.unlocked ? undefined : `/${x.goal}`} ratio={x.n / x.goal} tags={<><MiniTag hot={a.unlocked}>{a.unlocked ? t('award.got') : x.kind}</MiniTag>{a.unlocked && <MiniTag>{x.kind}</MiniTag>}</>}>
          <p className="flex items-center gap-2 font-bold">{!(red && a.unlocked) && <IconMark icon={x.icon} size={22} />}{x.why}</p>
          {cond && <p>{cond}</p>}
          {when && <p>{t('award.date', { date: `${when.getFullYear()}/${when.getMonth() + 1}/${when.getDate()}` })}</p>}
        </Meter>
      </div>
    </SheetModal>
  );
};
