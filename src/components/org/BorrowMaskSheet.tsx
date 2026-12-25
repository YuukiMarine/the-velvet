/**
 * 同调（借面具，PRD §13.5）：从别人的成员牌底下、名册的「⋯」打开。
 *   · 上面是 Ta 展示的面具（最多 3 张），和逆影战场「Persona」页同一张画面；点名字、左右划都能换；
 *   · 中间是这张面具能用的招：威力已经乘上据点系数，旁边写原来多少；
 *   · 底下一颗键借走。手里已经有一张的，先说清楚会换掉哪一张；算法收在「怎么算」里。
 */
import { useEffect, useState } from 'react';
import { MaskHead } from '@/components/battle/codex/MaskHead';
import { SheetModal } from '@/components/SheetModal';
import { copyText, t } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { borrowMaskFromUi } from '@/services/borrowMask';
import { useAppStore } from '@/store';
import type { AttributeId, OrgMember, OrgPersonaSnapshot, OrgView } from '@/types';
import { Fold, FormError, MiniTag, SheetActions } from '@/ui/dialog/parts';
import { playSound } from '@/utils/feedback';
import { BORROW_BATTLES_PER_WEEK, borrowNow, borrowedPower, borrowedSkillCost, sanitizePersona } from '@/utils/orgBorrow';
import { displayCodename, memberAttrNames, shownPersonas } from '@/utils/orgLogic';
import { orgLevelOfView } from '@/utils/orgOps';
import { useFlick } from '@/utils/useFlick';
import { useSkin } from './base/Base';
import { errText } from './feed';
import { SKILL_KIND } from './member';
import '@/components/cooperation/rank-plate.css';
import '@/components/cooperation/hunt.css';
import './sheets.css';


/** 右边那个数：打人的招写折算后的威力，别的招写它干什么（不吃属性，按通用效果算） */
const effect = (s: OrgPersonaSnapshot['skills'][number], mult: number): [string, string] => {
  const power = borrowedPower(s.power, mult);
  switch (s.type) {
    case 'buff': return ['+50%', copyText('下次伤害')];
    case 'debuff': return ['+30%', copyText('下次易伤')];
    case 'charge': return ['×2', copyText('下次伤害')];
    case 'heal': return [String(Math.max(1, Math.round(power * 0.3))), copyText('回复 HP')];
    default: return [String(power), copyFill('威力 · 原 {0}', s.power)];
  }
};

export function BorrowMaskSheet({ view, member, open, onClose, onFlash }: { view: OrgView; member: OrgMember | null; open: boolean; onClose: () => void; onFlash: (s: string) => void }) {
  const skin = useSkin(), bs = useAppStore((s) => s.battleState);
  const [at, setAt] = useState<AttributeId | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [rules, setRules] = useState(false);
  const { left, mask: cur } = borrowNow(bs), level = orgLevelOfView(view), names = memberAttrNames(member?.card), name = member ? displayCodename(member) : '';
  const masks = member ? shownPersonas(member.card).map(sanitizePersona).filter((p): p is OrgPersonaSnapshot => !!p) : [];
  const same = (p: OrgPersonaSnapshot) => !!cur && cur.ownerId === member?.userId && cur.persona.name === p.name && cur.persona.attribute === p.attribute;
  const p = masks.find((m) => m.attribute === at) ?? masks[0], on = !!p && same(p);

  // 打开时停在借着的那张（是 Ta 的话）
  useEffect(() => {
    if (!open) return;
    setAt(masks.find(same)?.attribute ?? masks[0]?.attribute ?? null); setError('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, member?.userId]);
  const pick = (id: AttributeId) => { if (id !== p?.attribute) { setAt(id); setError(''); playSound('/ui-menu.mp3', 0.55); } };
  const flick = useFlick((way) => { if (p && masks.length > 1) pick(masks[(masks.indexOf(p) + way + masks.length) % masks.length].attribute); });

  const take = async () => {
    if (!member || !p || busy) return;
    setBusy(true); setError('');
    try {
      await borrowMaskFromUi(view, member, p);
      onFlash(copyFill('同调成功：「{0}」在逆影战场面具切换栏的最后一格', p.name));
      onClose();
    } catch (e) { setError(errText(e, copyText('没同调成，稍后再试'))); }
    setBusy(false);
  };

  return (
    <SheetModal
      isOpen={open && !!member} onClose={() => { if (!busy) onClose(); }} title="同调" busy={busy} ghost={t('org.word.borrow')} maxHeightClass="max-h-[92dvh]"
      footer={p && <SheetActions ok={busy ? '同调中…' : on ? '正在同调' : '借用'} onOk={() => void take()} busy={busy} disabled={!bs || on || !p.skills.length} />}
    >
      <div className={`og-dlg og-${skin} space-y-4`} data-borrow-sheet>
        {p ? (
          <>
            <div className={`ob-head cz-${skin} sk-${skin} ob-${skin}`} data-one={masks.length < 2 || undefined} style={{ touchAction: 'pan-y' }} {...flick}>
              <MaskHead whole={name} value={p.attribute} onPick={pick} flash={false} wornText={copyText('同调中')}
                tabs={masks.map((m) => ({ id: m.attribute, attr: names[m.attribute] ?? m.attribute, name: m.name, level: m.level, tier: null, worn: same(m), hot: false }))} />
            </div>
            <p className="ob-facts"><MiniTag hot>本周还能带进 {left} 场</MiniTag><MiniTag>据点 Lv.{level.level} · 威力 ×{level.mult.toFixed(1)}</MiniTag></p>
            {p.skills.length ? (
              <ol className="rk-abs hu-sk" aria-label={copyFill('「{0}」能用的招', p.name)}>
                {p.skills.map((s, i) => {
                  const [big, small] = effect(s, level.mult);
                  return (
                    <li key={i} data-state="got">
                      <span className="rk-lv"><small>SP</small><b>{borrowedSkillCost(s.level)}</b></span>
                      <span className="rk-tx"><b>{s.name}</b><span className="hu-tags"><i>{copyText(SKILL_KIND[s.type])}</i></span></span>
                      <span className="hu-pw"><b>{big}</b><small>{small}</small></span>
                    </li>
                  );
                })}
              </ol>
            ) : <p className="vf-group text-[14px] font-semibold">这张面具还没有解锁的技能。</p>}
          </>
        ) : <p className="vf-group text-[14px] font-semibold">Ta 没有展示面具。</p>}
        {cur && !on && <p className="vf-group text-[14px] font-bold leading-relaxed">你正同调着{cur.ownerCodename}的「{cur.persona.name}」，借用这里的任何一张都会替换它。</p>}
        {!bs && <FormError>你还没有自己的人格面具：先去逆影战场唤醒一张，才能同调别人的。</FormError>}
        <FormError>{error}</FormError>
        <Fold title="怎么算" open={rules} onToggle={() => setRules(!rules)}>
          <ul className="og-rules">
            <li>同调来的面具是逆影战场面具切换栏的第六格，只在本周有效。</li>
            <li>每周能带进 {BORROW_BATTLES_PER_WEEK} 场：一场里第一次戴着它出手才算一场，之后这一场随便用。</li>
            <li>伤害 = 威力 × 据点系数。它是万能属性：出招、挨打都不吃克制和弱点。</li>
            <li>戴着它的时候，你自己面具的被动不生效。</li>
          </ul>
        </Fold>
      </div>
    </SheetModal>
  );
}
