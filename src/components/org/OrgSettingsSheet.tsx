/**
 * 据点设置（PRD §12.5 / §12.9）。
 *   · 谁都有：我的成员牌（换牌、改代号、展示哪几张面具）、等级与称号、屏蔽名单、守则、退出；
 *   · 队长：组织资料、换邀请码、成员（转让 / 请离）、解散。队长不能直接退出。
 * 有后果的都先问一遍；我已经加入了别的组织时，转让的那句问话会写明「转让后会退出这里」。
 */
import { useEffect, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SheetModal } from '@/components/SheetModal';
import { copyText, t } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { dissolveFromUi, kickFromUi, leaveFromUi, rotateCodeFromUi, setMemberBlocked, setShownMasksFromUi, transferFromUi, transferMustLeave, updateOrgFromUi } from '@/services/orgSync';
import { useAppStore } from '@/store';
import { useCloudSocialStore } from '@/store/cloudSocial';
import type { AttributeId, OrgMember, OrgView } from '@/types';
import { AltButton, CheckRow, Chips, DangerButton, Entry, Field, Fold, FormError, FormNote, SheetActions } from '@/ui/dialog/parts';
import { Mark } from '@/ui/Mark';
import { ORG_MAX_SHOWN_MASKS, ORG_PRIVACY_NOTE, ORG_RULES, displayCodename, shownPersonas } from '@/utils/orgLogic';
import { orgLevelOfView } from '@/utils/orgOps';
import { orgLevelName } from '@/utils/orgTitles';
import { Face, useSkin } from './base/Base';
import { errText } from './feed';
import { OrgForm, type OrgDraft } from './OrgForm';
import { OrgEmblem } from './OrgEmblem';
import './sheets.css';

const ATTRS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];

type Ask = { kind: 'rotate' | 'leave' | 'dissolve' } | { kind: 'kick' | 'transfer'; member: OrgMember };
interface Words { title: string; text: string; ok: string; danger?: boolean }
const wordsOf = (ask: Ask, view: OrgView): Words => {
  const who = 'member' in ask ? displayCodename(ask.member) : view.org.name;
  switch (ask.kind) {
    case 'rotate': return { title: copyText('换一个邀请码？'), text: copyText('旧码会立即作废，已经在组织里的人不受影响。'), ok: copyText('换码') };
    case 'kick': return { title: copyFill('请「{0}」离开？', who), text: copyText('对方会从名册里消失；邀请码会一起换掉，旧码不能再用。'), ok: copyText('请离'), danger: true };
    case 'leave': return { title: copyFill('退出「{0}」？', who), text: copyText('你的成员牌会从名册里拿掉，你在这里分享的动态和贴的标签也会一起删除；以后想回来要重新拿邀请码。'), ok: copyText('退出'), danger: true };
    case 'dissolve': return { title: copyFill('解散「{0}」？', who), text: copyText('组织、名册会一起删除，所有成员都会收到「你已不在」的提示。这一步不能撤销。'), ok: copyText('解散'), danger: true };
    default: return transferMustLeave(view.org.id)
      ? { title: copyFill('把队长交给「{0}」？', who), text: copyText('你已经加入了另一个组织（每人最多加入一个），转让之后你会退出这里。'), ok: copyText('转让并退出'), danger: true }
      : { title: copyFill('把队长交给「{0}」？', who), text: copyText('转让之后你是普通成员，改资料、换码、请离都由新队长来做。'), ok: copyText('转让') };
  }
};

export function OrgSettingsSheet({ view, open, onClose, onEditCard, onEditTitles, onGone }: {
  view: OrgView | undefined; open: boolean; onClose: () => void; onEditCard: () => void; onEditTitles: () => void;
  /** 退出 / 解散 / 转让后退出：组织从本机拿掉了 */ onGone: () => void;
}) {
  const skin = useSkin(), blocked = useCloudSocialStore((s) => s.orgBlocked), persona = useAppStore((s) => s.persona), attributes = useAppStore((s) => s.attributes), names = useAppStore((s) => s.settings.attributeNames);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [info, setInfo] = useState(''), [ask, setAsk] = useState<Ask | null>(null), [rules, setRules] = useState(false);
  const [form, setForm] = useState<OrgDraft | null>(null), [purge, setPurge] = useState(true);
  useEffect(() => { if (open) { setError(''); setInfo(''); setForm(null); setRules(false); } }, [open]);
  if (!view) return null;

  const { org, me } = view, leader = org.leaderId === me.userId, others = view.members.filter((m) => m.id !== me.id), hidden = others.filter((m) => blocked.includes(m.userId)), level = orgLevelOfView(view).level;
  // 现在展示的几张（按顺序）：点一下加上 / 去掉
  const shown = shownPersonas(me.card).map((p) => p.attribute);

  const run = async (job: () => Promise<string | void>) => {
    if (busy) return;
    setBusy(true); setError(''); setInfo('');
    try { setInfo((await job()) || ''); } catch (e) { setError(errText(e, copyText('出了点问题，稍后再试'))); }
    setBusy(false);
  };
  const toggleMask = (a: AttributeId) => {
    const next = shown.includes(a) ? shown.filter((x) => x !== a) : [...shown, a];
    if (next.length > ORG_MAX_SHOWN_MASKS) { setInfo(''); setError(copyFill('最多展示 {0} 张：先去掉一张', ORG_MAX_SHOWN_MASKS)); return; }
    void run(() => setShownMasksFromUi(org.id, next).then(() => undefined));
  };
  const goAhead = () => {
    const c = ask;
    setAsk(null);
    if (c) void run(async () => {
      if (c.kind === 'rotate') { await rotateCodeFromUi(org.id); return copyText('换好了，旧码已经作废'); }
      if (c.kind === 'kick') {
        const rotated = await kickFromUi(org.id, c.member.id, purge), who = displayCodename(c.member);
        return rotated ? copyFill('已请离「{0}」，邀请码也换了新的', who) : copyFill('已请离「{0}」；邀请码没换成，记得手动换一个', who);
      }
      if (c.kind === 'transfer') {
        const leaving = transferMustLeave(org.id);
        await transferFromUi(org.id, c.member.id);
        if (!leaving) return copyFill('队长已经交给「{0}」', displayCodename(c.member));
      } else await (c.kind === 'leave' ? leaveFromUi(org.id) : dissolveFromUi(org.id));
      onGone();
    });
  };
  const words = ask && wordsOf(ask, view);

  return (
    <>
      <SheetModal isOpen={open} onClose={onClose} title="据点设置" busy={busy} ghost={t('org.word')} maxHeightClass="max-h-[92dvh]">
        <div className={`og-dlg og-${skin} space-y-5`} data-org-settings>
          {(error || info) && (error ? <FormError>{error}</FormError> : <FormNote>{info}</FormNote>)}

          <Field group label="我的成员牌">
            <Entry face={<Face m={me} />} text={displayCodename(me)} note={me.tarotId ? '代表牌与代号' : '还没选代表牌'} side={<AltButton className="vf-sm" disabled={busy} onClick={onEditCard}>{me.tarotId ? '修改' : '去选'}</AltButton>} />
          </Field>
          <Field group label={`在名册背面展示的面具 · ${shown.length} / ${ORG_MAX_SHOWN_MASKS}`} hint={persona ? <>最多 {ORG_MAX_SHOWN_MASKS} 张。队友可以同调其中一张，在逆影战场里用（每周 3 场）。</> : '还没有人格面具：先去逆影战场唤醒一张。'}>
            {persona && (
              <Chips big cols={2} label="在名册背面展示的面具" className="os-masks" value={shown} onPick={toggleMask} items={ATTRS.map((a) => {
                const at = shown.indexOf(a), own = persona.attributePersonas?.[a]?.name || persona.name;
                return { value: a, disabled: busy, aria: `${own}（${names[a] ?? a}）${at < 0 ? '' : copyFill('，第 {0} 张', at + 1)}`, label: <><b>{own}</b><small>{names[a] ?? a} · Lv.{attributes.find((x) => x.id === a)?.level ?? 1}</small>{at >= 0 && <i>{at + 1}</i>}</> };
              })} />
            )}
          </Field>

          <Field group label="等级与称号">
            <Entry face={<b>{level}</b>} text={orgLevelName(org.custom, level)} note={leader ? '给每一级起名字、给称号改名、加自己的称号' : '每一级叫什么、每个称号怎么拿'} side={<AltButton className="vf-sm" disabled={busy} onClick={onEditTitles}>{leader ? '编辑' : '查看'}</AltButton>} />
          </Field>

          {leader && (form ? (
            <div className="vf-group space-y-4" data-org-form>
              <OrgForm value={form} onChange={setForm} />
              <SheetActions ok="保存" onOk={() => void run(async () => { await updateOrgFromUi(org.id, form); setForm(null); return copyText('改好了'); })} onCancel={() => setForm(null)} busy={busy} disabled={!form.name.trim()} />
            </div>
          ) : (
            <Field group label="组织资料" className="os-list">
              <Entry face={<OrgEmblem id={org.emblem} size={20} />} text={org.name} note={org.motto || '还没有口号'} side={<AltButton className="vf-sm" disabled={busy} onClick={() => setForm({ name: org.name, motto: org.motto, emblem: org.emblem })}>修改</AltButton>} />
              <Entry face={<Mark name="key" size={19} />} text="换一个邀请码" note="码外传了、或者不想再有人加入时用" side={<AltButton className="vf-sm" disabled={busy} onClick={() => setAsk({ kind: 'rotate' })}>换码</AltButton>} />
            </Field>
          ))}

          {leader && others.length > 0 && (
            <Field group label="成员" className="os-list">
              {others.map((m) => (
                <Entry key={m.id} face={<Face m={m} />} text={displayCodename(m)} note={<>{m.seat} 号 · 连续 {m.card.streak} 天</>}
                  side={<span className="os-two"><AltButton className="vf-sm" disabled={busy} onClick={() => setAsk({ kind: 'transfer', member: m })}>转让</AltButton><AltButton className="vf-sm" data-danger disabled={busy} onClick={() => { setPurge(true); setAsk({ kind: 'kick', member: m }); }}>请离</AltButton></span>} />
              ))}
            </Field>
          )}
          {hidden.length > 0 && (
            <Field group label="屏蔽名单（只在本机生效）" className="os-list">
              {hidden.map((m) => <Entry key={m.id} face={<Face m={m} />} text={displayCodename(m)} side={<AltButton className="vf-sm" onClick={() => setMemberBlocked(m.userId, false)}>解除</AltButton>} />)}
            </Field>
          )}

          <Fold title="据点守则 · 别人能看到什么" open={rules} onToggle={() => setRules(!rules)}>
            <ol className="og-rules" data-count>{ORG_RULES.map((r) => <li key={r}>{copyText(r)}</li>)}</ol>
            <p className="og-rules mt-3">{copyText(ORG_PRIVACY_NOTE)}</p>
          </Fold>
          <DangerButton disabled={busy} onClick={() => setAsk({ kind: leader ? 'dissolve' : 'leave' })}>{leader ? '解散组织' : '退出组织'}</DangerButton>
          {leader && <p className="vf-h">队长不能直接退出：先把队长转让给别人，或者解散组织。</p>}
        </div>
      </SheetModal>

      <ConfirmDialog isOpen={!!ask} title={words?.title ?? ''} description={words?.text} tone={words?.danger ? 'danger' : 'default'} confirmText={words?.ok} onConfirm={goAhead} onCancel={() => setAsk(null)}>
        {ask?.kind === 'kick' && <CheckRow checked={purge} onChange={setPurge} title="同时删除 Ta 的动态和标签" />}
      </ConfirmDialog>
    </>
  );
}
