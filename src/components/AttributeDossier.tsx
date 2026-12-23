/**
 * 属性档案（PRD_V2.5_FINAL §4.2）：首页的星象仪、统计页都从这里看一项属性的来龙去脉。
 * 三段：现在几级、差多少 → 称号阶梯（满级以后多一段精通的星阶）→ 和它有关的成就。
 */
import type { RefObject } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { toAward, type Award } from '@/components/awards/awards';
import { SheetModal } from '@/components/SheetModal';
import { t, useCopyVersion } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { AttributeId } from '@/types';
import { Entry, Field, Ladder, Meter, MiniTag, type Rung } from '@/ui/dialog/parts';
import { useDialogSkin } from '@/ui/dialog/base';
import { IconMark } from '@/ui/Mark';
import { getAttributeLevelTitle, getMasteryTitle } from '@/utils/attributeLevelTitles';
import { resolveLevelDifficulty } from '@/utils/levelDifficulty';
import { masteryOf, thresholdsOf } from '@/utils/levels';

export interface AttributeDossierProps { attrId: AttributeId | null; onClose: () => void; originRef?: RefObject<HTMLElement | null> }

export const AttributeDossier = ({ attrId, onClose, originRef }: AttributeDossierProps) => {
  useCopyVersion();
  // 只订阅用得到的几样：首页常驻，别让每次写库都把它重算一遍
  const { attributes, achievements, settings } = useAppStore(useShallow((s) => ({ attributes: s.attributes, achievements: s.achievements, settings: s.settings })));
  const attr = attrId ? attributes.find((a) => a.id === attrId) : undefined;
  const name = attr ? settings.attributeNames?.[attr.id as AttributeId] || attr.displayName : '';
  return (
    <SheetModal isOpen={!!attrId} onClose={onClose} title={attr ? t('dossier.title', { name }) : ''} originRef={originRef} maxHeightClass="max-h-[84vh]">
      {attr && attrId && <Body id={attrId} name={name} level={attr.level} points={attr.points} settings={settings} achievements={achievements} own={attr.levelThresholds} />}
    </SheetModal>
  );
};

type State = ReturnType<typeof useAppStore.getState>;
const Body = ({ id, name, level, points, settings, achievements, own }: { id: AttributeId; name: string; level: number; points: number; settings: State['settings']; achievements: State['achievements']; own?: number[] }) => {
  const channel = useDialogSkin();
  const steps = settings.levelThresholds?.length ? settings.levelThresholds : own?.length ? own : thresholdsOf(settings), top = steps.length || 5, max = level >= top;
  const star = max ? masteryOf(points, steps, resolveLevelDifficulty(settings)) : null, stars = star?.stars ?? 0;
  const from = level > 1 ? steps[level - 1] : 0, to = max ? steps[top - 1] : steps[level], titleOf = (lv: number) => getAttributeLevelTitle(settings.attributeLevelTitles, id, lv);
  const rungs: Rung[] = Array.from({ length: top }, (_, i) => i + 1).map((lv) => ({
    key: lv, no: `Lv.${lv}`, text: titleOf(lv), state: lv === level ? 'now' : lv < level ? 'past' : 'next',
    side: lv === level ? t('dossier.now') : lv > level ? t('dossier.at', { n: steps[lv - 1] ?? 0 }) : undefined,
  }));
  const sky: Rung[] = star ? Array.from({ length: stars + 1 }, (_, i) => i + 1).map((k) => ({
    key: k, no: `★${k}`, text: getMasteryTitle(id, k), state: k === stars ? 'now' : k < stars ? 'past' : 'next',
    side: k === stars ? t('dossier.now') : k > stars ? t('dossier.short', { n: star.toNext }) : undefined,
  })) : [];
  // 和它有关的：这一项到几级的、五项都要到几级的。隐藏成就没领之前照样不露名字
  const deeds: Award[] = achievements.filter((a) => a.condition.attribute === id || a.condition.type === 'all_attributes_max').map((a) => toAward(a, (c) => (c.type === 'attribute_level' ? level : 0), { [id]: name }));
  return (
    <div className="space-y-5 pb-2">
      <Meter big={<><small>Lv</small>{level}</>} small={stars > 0 && `★${stars}`} ratio={star ? star.progress : max ? 1 : (points - from) / Math.max(1, to - from)} tags={<MiniTag>{stars > 0 ? getMasteryTitle(id, stars) : titleOf(level)}</MiniTag>}>
        <p>{star ? t('dossier.next.star', { n: star.toNext }) : max ? t('stat.top') : t('dossier.next.lv', { n: to - points, lv: level + 1 })}</p>
        <small>{t('dossier.points', { n: points })}</small>
      </Meter>
      {star && <Field group label={t('dossier.sky', { n: star.step })}><Ladder rungs={sky} /></Field>}
      <Field group label={t('dossier.steps')}><Ladder rungs={rungs} /></Field>
      <Field group label={t('dossier.deeds', { n: deeds.filter((x) => x.a.unlocked).length, all: deeds.length })}>
        <div className="space-y-2">
          {deeds.map((x) => <Entry key={x.a.id} face={<IconMark icon={x.icon} size={20} />} text={x.title} note={x.why} side={<MiniTag hot={x.a.unlocked && channel !== 'neutral'}>{t(x.a.unlocked ? 'dossier.got' : 'dossier.open')}</MiniTag>} attrs={{ 'data-dim': x.a.unlocked ? undefined : '' }} />)}
          {deeds.length === 0 && <p className="vf-h">{t('dossier.none')}</p>}
        </div>
      </Field>
    </div>
  );
};
