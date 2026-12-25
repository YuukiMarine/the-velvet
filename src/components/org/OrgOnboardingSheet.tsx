/**
 * 建立、加入组织（PRD §12.4 / §12.5 / §12.9），以及「改我的成员牌」。
 *   create：守则（第一次）→ 组织资料 → 选代表牌 → 定代号 → 入队演出 → 进据点
 *   join  ：守则（第一次）→ 邀请码 → 门口看一眼 → 加入 → 选代表牌 → 定代号 → 入队演出 → 进据点
 *   card  ：只改代表牌和代号
 * 选牌是抽牌那张台子（TarotCoverflow）；定代号时，写出来什么样就看那张成员牌。
 * 建好、加入之后中途关掉也不要紧：组织已经在了，据点里会提示「还没选代表牌」。
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { MAJOR_ARCANA } from '@/constants/tarot';
import { copyTable, copyText, t } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { acceptOrgRules, createOrgFromUi, joinOrgFromUi, orgRulesAccepted, previewOrg, saveMyCardFromUi } from '@/services/orgSync';
import { useAppStore } from '@/store';
import { useCloudSocialStore } from '@/store/cloudSocial';
import type { Org, OrgCodenameKind, OrgView } from '@/types';
import { Chips, Field, FormError, SheetActions } from '@/ui/dialog/parts';
import { INVITE_LEN, ORG_CODENAME_MAX, ORG_PRIVACY_NOTE, ORG_RULES, displayCodename, formatInviteCode, isInviteCode, normalizeInviteInput, tarotCardOf } from '@/utils/orgLogic';
import { BasePic, fit, useSkin } from './base/Base';
import { errText } from './feed';
import { JoinShow, type Joined } from './JoinShow';
import { MemberCardFront } from './MemberCard';
import { OrgForm, type OrgDraft } from './OrgForm';
import { OrgEmblem } from './OrgEmblem';
import { TarotCoverflow, coverflowStart } from './TarotCoverflow';
import './sheets.css';

export type OnboardingMode = 'create' | 'join' | 'card';
type Step = 'rules' | 'form' | 'code' | 'preview' | 'card' | 'codename';
const NEW: OrgDraft = { name: '', motto: '', emblem: 'star' };
const WRONG = copyTable({ code: '邀请码不对，或者组织已经换了新码', gone: '找不到这个组织了', card: '选一张代表牌', name: '写一个代号', other: '出了点问题，稍后再试' });

/** 门口：据点的画，门上挂着徽记和名字 */
const Door = ({ org }: { org: Org }) => {
  const skin = useSkin();
  return (
    <div className={`os-door oc-${skin}`}>
      <BasePic level={1} raid={null} />
      <div className="os-sign"><span aria-hidden><OrgEmblem id={org.emblem} size={26} /></span><h3 style={fit(org.name, 236, 28)}><b>{org.name}</b></h3></div>
    </div>
  );
};

/** 名册上就是这张：左边成员牌，右边这张牌讲什么 */
const Mine = ({ view, tarotId, name }: { view: OrgView; tarotId: string; name: string }) => {
  const card = tarotCardOf(tarotId), [w] = useState(() => (window.innerHeight < 620 ? 112 : 138)); // 矮屏上牌小一点，写代号那格留在一屏里
  return card ? (
    <div className="os-mine" style={{ gridTemplateColumns: `${w}px minmax(0, 1fr)` }}>
      <div style={{ height: Math.round(w * 1.6) }}><MemberCardFront view={view} member={{ ...view.me, tarotId, avatarUrl: undefined }} width={w} name={name} /></div>
      <div><small>{card.roman} · {copyText(card.nameEn)}</small><h3>{copyText(card.name)}</h3><p>{copyText(card.upright.meaning)}</p></div>
    </div>
  ) : null;
};

export function OrgOnboardingSheet({ mode, orgId: editOrgId, onClose, onDone }: {
  mode: OnboardingMode | null; /** card 模式：改哪个组织里的牌 */ orgId?: string; onClose: () => void; onDone: (orgId: string) => void;
}) {
  const skin = useSkin(), nickname = useAppStore((s) => s.user?.name ?? '').trim(), orgs = useCloudSocialStore((s) => s.orgs);
  const [step, setStep] = useState<Step>('form'), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [draft, setDraft] = useState(NEW), [code, setCode] = useState(''), [preview, setPreview] = useState<Org | null>(null);
  /** pick：选牌停在哪一张（MAJOR_ARCANA 下标） */
  const [orgId, setOrgId] = useState<string | null>(null), [tarotId, setTarotId] = useState(''), [pick, setPick] = useState(0);
  const [kind, setKind] = useState<OrgCodenameKind>('nickname'), [custom, setCustom] = useState(''), [joined, setJoined] = useState<Joined | null>(null);

  // 每次打开从头来
  useEffect(() => {
    if (!mode) return;
    setBusy(false); setError(''); setPreview(null);
    if (mode === 'card') {
      const me = orgs.find((x) => x.org.id === editOrgId)?.me;
      setOrgId(editOrgId ?? null);
      setTarotId(me?.tarotId ?? '');
      setKind(me?.codenameKind ?? 'nickname');
      setCustom(me?.codenameKind === 'custom' ? me.codename : '');
      // 已经有牌：先到「定代号」（只改代号不用再翻一遍牌），要换牌点「换一张」；还没牌就直接选
      setStep(me?.tarotId ? 'codename' : 'card');
      return;
    }
    setOrgId(null); setTarotId(''); setKind('nickname'); setCustom(''); setDraft(NEW); setCode('');
    setStep(orgRulesAccepted() ? (mode === 'create' ? 'form' : 'code') : 'rules');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const view = orgs.find((x) => x.org.id === orgId);
  /** 牌 → 在谁手里 */
  const taken = useMemo(() => new Map((view?.members ?? []).flatMap((m) => (m.tarotId && m.userId !== view!.me.userId ? [[m.tarotId, displayCodename(m)] as const] : []))), [view]);
  // 进选牌这一步时，停在自己现在那张（没有就是第一张没人持有的）
  useEffect(() => {
    if (step === 'card') setPick(coverflowStart(tarotId || undefined, taken));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);
  const card = MAJOR_ARCANA[pick], held = taken.has(card.id);
  const codename = kind === 'tarot' ? copyText(tarotCardOf(tarotId)?.name ?? '') : kind === 'nickname' ? Array.from(nickname).slice(0, ORG_CODENAME_MAX).join('') : custom.trim();

  // 换一步就回到顶上：上一步滚下去过，下一步会从半截开始
  const bodyRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { bodyRef.current?.closest('.vs-body')?.scrollTo(0, 0); }, [step]);

  const run = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError('');
    try { await job(); } catch (e) { setError(errText(e, WRONG.other)); } finally { setBusy(false); }
  };
  const back = (to: Step) => { setStep(to); setError(''); };
  const create = () => run(async () => { setOrgId(await createOrgFromUi(draft)); setStep('card'); });
  const join = () => run(async () => { setOrgId(await joinOrgFromUi(code)); setStep('card'); });
  const lookUp = () => run(async () => {
    const org = await previewOrg(code);
    if (!org) throw new Error(WRONG.code);
    setPreview(org); setStep('preview');
  });
  const save = () => run(async () => {
    if (!orgId) throw new Error(WRONG.gone);
    if (!tarotId) throw new Error(WRONG.card);
    if (kind === 'custom' && !codename) throw new Error(WRONG.name);
    await saveMyCardFromUi(orgId, { tarotId, codenameKind: kind, codename: custom });
    if (mode === 'card') { onDone(orgId); return; }
    const org = useCloudSocialStore.getState().orgs.find((x) => x.org.id === orgId)?.org;
    setJoined({ orgId, orgName: org?.name ?? '', emblem: org?.emblem ?? 'star', tarotId, codename });
  });

  const titles: Record<Step, string> = {
    rules: copyText('据点守则'), form: copyText('建立组织'), code: copyText('加入组织'), preview: copyText('加入组织'),
    // 标题短一点：红、黄频道的标题字很大，长了会折成两行，把牌意挤到下面去
    card: mode === 'card' ? copyText('换代表牌') : copyText('选代表牌'), codename: mode === 'card' ? copyText('我的成员牌') : copyText('定代号'),
  };
  const footer = {
    rules: <SheetActions ok="同意并继续" onOk={() => { acceptOrgRules(); setStep(mode === 'create' ? 'form' : 'code'); }} onCancel={onClose} />,
    form: <SheetActions ok={busy ? '建立中…' : '建立组织'} onOk={() => void create()} onCancel={onClose} busy={busy} disabled={!draft.name.trim()} />,
    code: <SheetActions ok={busy ? '查找中…' : '查找'} onOk={() => void lookUp()} onCancel={onClose} busy={busy} disabled={!isInviteCode(normalizeInviteInput(code))} />,
    preview: <SheetActions ok={busy ? '加入中…' : '加入'} onOk={() => void join()} cancel="换个码" onCancel={() => back('code')} busy={busy} />,
    card: <SheetActions ok={held ? copyText('这张已经有人了') : copyFill('就选「{0}」', copyText(card.name))} onOk={() => { setTarotId(card.id); back('codename'); }} disabled={held} />,
    codename: <SheetActions ok={busy ? '保存中…' : mode === 'card' ? '保存' : '放进名册'} onOk={() => void save()} cancel="换一张" onCancel={() => back('card')} busy={busy} disabled={!tarotId || !codename} />,
  }[step];

  return (
    <>
      <SheetModal isOpen={!!mode && !joined} onClose={onClose} title={titles[step]} ghost={t('org.word')} busy={busy} footer={footer} maxHeightClass="max-h-[88vh]">
        <div key={step} ref={bodyRef} className={`os-step og-dlg og-${skin} space-y-5`} data-step={step}>
          {step === 'rules' && (
            <>
              <p className="og-rules">组织是一小群人互相看见、互相打气的地方。第一次建立或加入之前，先读一下这几条：</p>
              <ol className="og-rules" data-count>{ORG_RULES.map((r) => <li key={r}>{copyText(r)}</li>)}</ol>
            </>
          )}
          {step === 'form' && (
            <>
              <OrgForm value={draft} onChange={setDraft} />
              <p className="og-rules">建好之后你是队长，坐 1 号座位；把邀请码发给朋友，最多 7 个人。每人最多自建一个、加入一个组织。</p>
              <p className="og-rules">{copyText(ORG_PRIVACY_NOTE)}</p>
            </>
          )}
          {step === 'code' && (
            <Field label="邀请码" hint="邀请码在队长的据点页底部。码里没有 0、O、1、I，看着像的都按别的字母输。">
              <input
                className="os-key w-full px-3 py-3" value={code} onChange={(e) => setCode(normalizeInviteInput(e.target.value).slice(0, INVITE_LEN))} placeholder="8 位字母和数字"
                inputMode="text" autoCapitalize="characters" autoCorrect="off" spellCheck={false} autoComplete="off" enterKeyHint="search"
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && isInviteCode(code)) void lookUp(); }}
              />
            </Field>
          )}
          {step === 'preview' && preview && (
            <>
              <Door org={preview} />
              <p className="os-welcome">{preview.motto && <b>「{preview.motto}」</b>}<span>{formatInviteCode(preview.inviteCode)}</span></p>
              <p className="og-rules">{copyText(ORG_PRIVACY_NOTE)}</p>
            </>
          )}
          {step === 'card' && <TarotCoverflow index={pick} onIndex={setPick} taken={taken} />}
          {step === 'codename' && (
            <>
              {view && <Mine view={view} tarotId={tarotId} name={codename || '？'} />}
              <Field group label="代号" hint={<>名册上显示为：{codename || (kind === 'tarot' ? '（先选一张牌）' : kind === 'nickname' ? '（还没有昵称）' : '（写一个代号）')}</>}>
                <Chips label="代号" cols={3} value={kind} onPick={setKind} items={[{ value: 'nickname', label: <>用昵称</> }, { value: 'tarot', label: <>用牌名</> }, { value: 'custom', label: <>自己写</> }]} />
                {kind === 'custom' && <input className="mt-3 w-full px-3 py-2.5" aria-label="代号" autoFocus value={custom} onChange={(e) => setCustom(Array.from(e.target.value).slice(0, ORG_CODENAME_MAX).join(''))} placeholder={copyFill('最多 {0} 个字', ORG_CODENAME_MAX)} />}
              </Field>
            </>
          )}
          <FormError>{error}</FormError>
        </div>
      </SheetModal>
      <JoinShow data={joined} onDone={() => { const id = joined?.orgId; setJoined(null); if (id) onDone(id); }} />
    </>
  );
}
