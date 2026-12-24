/** 加一个技能，或者改一个。自带的只能改名字；自己加的连属性、等级、倍数都能改 */
import { useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { Stepper } from '@/components/Stepper';
import { t } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { AttributeId, Skill } from '@/types';
import { Chips, DangerButton, Field, FormError, SheetActions } from '@/ui/dialog/parts';
import { ATTRIBUTE_IDS } from '@/utils/attributeLevelTitles';
import { skillNameOf } from '@/utils/builtinText';

interface Draft { name: string; attribute: AttributeId; level: number; mult: number }

export const SkillForm = ({ open, skill, attr, onClose, onDelete }: { open: boolean; /** 不给就是新加一个 */ skill: Skill | null; /** 新加的默认放在哪项属性下 */ attr: AttributeId; onClose: () => void; onDelete: (id: string) => void }) => {
  const names = useAppStore((s) => s.settings.attributeNames), top = useAppStore((s) => s.settings.levelThresholds.length);
  const add = useAppStore((s) => s.addCustomSkill), update = useAppStore((s) => s.updateCustomSkill);
  const [d, setD] = useState<Draft>({ name: '', attribute: attr, level: 2, mult: 1.2 }), [error, setError] = useState<string | null>(null);
  const now = open ? skill?.id ?? 'new' : null, [was, setWas] = useState<string | null>(null), [target, setTarget] = useState<Skill | null>(null);
  if (now !== was) {
    setWas(now);
    if (now) { setTarget(skill); setError(null); setD(skill ? { name: skillNameOf(skill), attribute: skill.requiredAttribute, level: skill.requiredLevel, mult: skill.bonusMultiplier || 1.2 } : { name: '', attribute: attr, level: 2, mult: 1.2 }); }
  }
  const set = (patch: Partial<Draft>) => { setD((x) => ({ ...x, ...patch })); setError(null); };

  const own = !target || target.id.startsWith('custom_'), effect = t('skill.effect.mult', { attr: names[d.attribute], n: Math.round((d.mult - 1) * 100) });
  const save = async () => {
    const name = d.name.trim();
    if (!name) return setError('给技能起个名字');
    if (own && d.level <= 1) return setError('技能开启等级不能为1级，请设置2级或以上');
    if (!own) await update(target.id, { name: name === skillNameOf(target) ? target.name : name });
    else {
      const body = { name, description: effect, requiredAttribute: d.attribute, requiredLevel: d.level, bonusMultiplier: Math.min(3, Math.max(1, d.mult)) };
      if (target) await update(target.id, body); else await add({ id: `custom_${Date.now()}`, ...body });
    }
    onClose();
  };

  return (
    <SheetModal isOpen={open} onClose={onClose} title={target ? t('skill.edit') : t('skill.add')} footer={<SheetActions ok={target ? '保存' : '添加'} onOk={() => void save()} onCancel={onClose} />}>
      <div className="space-y-4">
        <Field label="名字"><input type="text" value={d.name} onChange={(e) => set({ name: e.target.value })} className="w-full px-3 py-2" /></Field>
        {own && (
          <>
            <Field label="哪项属性" group><Chips label="哪项属性" cols={5} value={d.attribute} onPick={(attribute) => set({ attribute })} items={ATTRIBUTE_IDS.map((x) => ({ value: x, label: names[x] }))} /></Field>
            <Field label="几级能学" row group><Stepper value={d.level} min={2} max={top} onChange={(level) => set({ level })} aria-label="几级能学" /></Field>
            <Field label="加成倍数" hint="1.0 到 3.0，同一项属性合起来最多 ×3" row group><Stepper value={d.mult} min={1} max={3} step={0.1} onChange={(mult) => set({ mult })} aria-label="加成倍数" /></Field>
          </>
        )}
        {own && <Field label="效果" hint="按上面的属性和倍数自动写" group><p className="text-[14px] font-bold leading-relaxed">{effect}</p></Field>}
        <FormError>{error}</FormError>
        {target && own && <DangerButton onClick={() => onDelete(target.id)}>删除技能</DangerButton>}
      </div>
    </SheetModal>
  );
};
