/**
 * 「技能」：一次看一项属性，照三作「人格」那一屏排——上面是谁、几级、差多少；中间一张两列的技能表，没学的格子写 NONE；
 * 底下 NEXT SKILL 是还没到等级的，最近的那个在最前。五项属性是上面那排图标，点或左右划都行，有能学的亮一个感叹号。
 */
import { useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { Toggle } from '@/components/Toggle';
import { SKILL_BONUS_MULT_CAP } from '@/constants';
import { t, useCopyVersion } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { AttributeId, Skill } from '@/types';
import { AltButton, MiniTag } from '@/ui/dialog/parts';
import { Mark } from '@/ui/Mark';
import { boardProps, useUiChannel } from '@/ui/useUiChannel';
import { isBlessing, isSkillReady } from '@/utils/achievements';
import { ATTRIBUTE_IDS, getAttributeLevelTitle } from '@/utils/attributeLevelTitles';
import { useBoldness } from '@/utils/boldness';
import { triggerNavFeedback } from '@/utils/feedback';
import { thresholdsOf } from '@/utils/levels';
import { useFlick } from '@/utils/useFlick';
import { SkillForm } from './SkillForm';
import { Digits, SkillHead } from './SkillHead';
import './skills.css';

/** 表里至少画这么多格；多了就两个两个地加 */
const SLOTS = 8;

/** 效果按数据现写：改了属性的名字，这里跟着改 */
const effectOf = (s: Skill, attr: string): string =>
  s.flatBonus ? t('skill.effect.flat', { attr, n: s.flatBonus }) : s.bonusMultiplier ? t('skill.effect.mult', { attr, n: Math.round((s.bonusMultiplier - 1) * 100) }) : s.description;
const gainOf = (s: Skill): string => (s.flatBonus ? `+${s.flatBonus}` : s.bonusMultiplier ? `×${Number(s.bonusMultiplier.toFixed(2))}` : '');

export const SkillsTab = () => {
  const s = useAppStore(useShallow((x) => ({ skills: x.skills, attributes: x.attributes, settings: x.settings, learn: x.unlockSkill, toggle: x.toggleSkillUnlock, remove: x.deleteCustomSkill })));
  const channel = useUiChannel(), bold = useBoldness();
  useCopyVersion();
  const readyIn = (id: AttributeId) => s.skills.filter((x) => x.requiredAttribute === id && isSkillReady(x, s.attributes));
  const [id, setId] = useState<AttributeId>(() => ATTRIBUTE_IDS.find((a) => readyIn(a).length) ?? ATTRIBUTE_IDS[0]);
  const [pick, setPick] = useState<string | null>(null), [form, setForm] = useState<{ open: boolean; id: string | null }>({ open: false, id: null }), [ask, setAsk] = useState<string | null>(null);

  const go = (next: AttributeId) => { if (next === id) return; triggerNavFeedback(); setId(next); setPick(null); };
  const flick = useFlick((way) => { const next = ATTRIBUTE_IDS[ATTRIBUTE_IDS.indexOf(id) + way]; if (next) go(next); });

  const attr = s.attributes.find((a) => a.id === id), name = s.settings.attributeNames[id], level = attr?.level ?? 1, points = attr?.points ?? 0, steps = thresholdsOf(s.settings, attr);
  const own = s.skills.filter((x) => x.requiredAttribute === id).sort((a, b) => a.requiredLevel - b.requiredLevel);
  const ready = readyIn(id), learned = own.filter((x) => x.unlocked || isBlessing(x)), wait = own.filter((x) => !learned.includes(x) && !ready.includes(x));
  const shown = [...learned, ...ready], empty = Math.max(SLOTS, Math.ceil((shown.length + 1) / 2) * 2) - shown.length;
  const raw = learned.filter((x) => x.unlocked && x.bonusMultiplier).reduce((m, x) => m * x.bonusMultiplier!, 1);
  // 等级上限调低过的话，有的技能会要求一个到不了的等级
  const far = (x: Skill) => { const at = steps[x.requiredLevel - 1]; return at == null ? t('skill.next.over') : t('skill.next.far', { n: Math.max(0, at - points) }); };
  const sel = own.find((x) => x.id === pick) ?? ready[0] ?? learned[learned.length - 1] ?? wait[0];

  const icon = (x: Skill) => <span aria-hidden className="sk-ic">{isBlessing(x) ? <Mark name="gleam" size={16} /> : x.id.startsWith('custom_') ? <Mark name="spark" size={16} /> : <P5AttrGlyph id={id} size={16} color="currentColor" />}</span>;
  const cell = (x: Skill) => {
    const can = ready.includes(x);
    return (
      <button key={x.id} type="button" className="sk-cell" data-state={can ? 'ready' : x.unlocked ? 'on' : 'off'} aria-pressed={sel?.id === x.id} onClick={() => { if (can) { triggerNavFeedback(); void s.learn(x.id); } else setPick(x.id); }}>
        {icon(x)}{can && <em aria-hidden className="sk-new">{t('award.new')}</em>}<b>{x.name}</b><small>{can ? t('skill.learn') : gainOf(x)}</small>
      </button>
    );
  };

  const editable = sel && !isBlessing(sel) && (sel.id.startsWith('custom_') || !sel.unlocked), can = sel && ready.includes(sel);
  const acts: ReactNode[] = !sel ? [] : [
    isBlessing(sel) && <Toggle key="on" checked={sel.unlocked} onChange={() => void s.toggle(sel.id)} aria-label={sel.name} />,
    isBlessing(sel) && <AltButton key="del" className="vf-sm" onClick={() => setAsk(sel.id)}>删除</AltButton>,
    editable && <AltButton key="edit" className="vf-sm" onClick={() => setForm({ open: true, id: sel.id })}>编辑</AltButton>,
    can && <button key="go" type="button" className="vf-sm bg-primary font-bold text-white" onClick={() => void s.learn(sel.id)}>{t('skill.learn')}</button>,
  ].filter(Boolean);

  return (
    <div {...boardProps(channel, `sk vf-page sk-${channel === 'neutral' ? 'p0' : channel}`)} data-still={bold ? undefined : ''} {...flick}>
      <SkillHead
        key={channel} name={name} title={getAttributeLevelTitle(s.settings.attributeLevelTitles, id, level)} level={level} next={steps[level] != null ? Math.max(0, steps[level] - points) : null} ready={ready.length > 0}
        mult={Math.min(SKILL_BONUS_MULT_CAP, raw)} capped={raw > SKILL_BONUS_MULT_CAP} learned={learned.filter((x) => x.unlocked).length} total={own.length}
        attrs={ATTRIBUTE_IDS.map((a) => ({ id: a, name: s.settings.attributeNames[a], hot: readyIn(a).length > 0 }))} value={id} onPick={go}
      />
      <div key={id} className="sk-body">
        <div className="sk-grid">
          {shown.map(cell)}
          <button type="button" className="sk-cell sk-add" onClick={() => setForm({ open: true, id: null })}>＋ {t('skill.add')}</button>
          {Array.from({ length: empty - 1 }, (_, i) => <span key={i} aria-hidden className="sk-cell sk-none"><i>{t('skill.none')}</i></span>)}
        </div>
        <div className="sk-next">
          <p aria-hidden className="sk-nx-word">{t('skill.next')}</p>
          {wait.map((x, i) => (
            <button key={x.id} type="button" className="sk-nx" data-first={i === 0 || undefined} aria-pressed={sel?.id === x.id} aria-label={`${x.name}，${t('skill.need', { attr: name, n: x.requiredLevel })}`} style={{ '--i': i } as CSSProperties} onClick={() => setPick(x.id)}>
              <span className="sk-nx-lv"><i>{t('skill.lv')}</i><Digits n={x.requiredLevel} /></span>
              <span className="sk-nx-bar">{icon(x)}<b>{x.name}</b><small>{far(x)}</small></span>
            </button>
          ))}
          {wait.length === 0 && <p className="sk-nx-none"><span aria-hidden>??????</span>{t('skill.next.none')}</p>}
        </div>
        {sel && (
          <div className="sk-info" aria-live="polite">
            <p className="sk-if-name"><b>{sel.name}</b>{isBlessing(sel) ? <MiniTag hot={sel.unlocked}>{t(sel.unlocked ? 'skill.on' : 'skill.off')}</MiniTag> : <MiniTag hot={can}>{sel.unlocked ? t('skill.learned') : t('skill.need', { attr: name, n: sel.requiredLevel })}</MiniTag>}</p>
            <p className="sk-if-why">{effectOf(sel, name)}</p>
            {acts.length > 0 && <div className="sk-if-act">{acts}</div>}
          </div>
        )}
      </div>
      <SkillForm open={form.open} skill={s.skills.find((x) => x.id === form.id) ?? null} attr={id} onClose={() => setForm((f) => ({ ...f, open: false }))} onDelete={setAsk} />
      <ConfirmDialog
        isOpen={!!ask} tone="danger" title="删除这个技能？" description="删掉以后找不回来。" confirmText="删除" onCancel={() => setAsk(null)}
        onConfirm={async () => { if (ask) await s.remove(ask); setAsk(null); setForm((f) => ({ ...f, open: false })); }}
      />
    </div>
  );
};
