/**
 * 「组织」页画面之外的几样小件：
 *   NoticeBar —— 本机提示（被请离、解散、在别的设备退出了），点「知道了」清掉
 *   OrgSwitcher —— 加入了两个组织时并排两枚，点哪个看哪个，有新动静的亮红点
 *   SecHead —— 分区标题：频道自己的大字 + 这一区的名字
 *   Invite —— 邀请码，收着的，点开才露出来（一直开着太占地方）
 *   SlotLinks —— 只占了一个名额时，底下还能再建一个 / 再加一个
 */
import { useState, type ReactNode } from 'react';
import { Ransom } from '@/components/p5r/Ransom';
import { copyText, t } from '@/i18n/core';
import type { CopyKey } from '@/i18n/zh-CN';
import { useCloudSocialStore } from '@/store/cloudSocial';
import type { OrgView } from '@/types';
import { AltButton, Fold, PageNote } from '@/ui/dialog/parts';
import { Mark } from '@/ui/Mark';
import { triggerLightHaptic } from '@/utils/feedback';
import { formatInviteCode } from '@/utils/orgLogic';
import { sectionName, useSkin, type HideoutSection } from './base/Base';
import { toClipboard } from './invite';
import { OrgEmblem } from './OrgEmblem';

export const NoticeBar = () => {
  const notice = useCloudSocialStore((s) => s.orgNotice), clear = useCloudSocialStore((s) => s.setOrgNotice);
  return notice ? <PageNote action={<AltButton className="vf-sm" onClick={() => clear(null)}>知道了</AltButton>}>{notice}</PageNote> : null;
};

export const OrgSwitcher = ({ orgs, current, dots, onPick }: { orgs: OrgView[]; current: string; dots: Record<string, boolean>; onPick: (orgId: string) => void }) => (
  <div role="tablist" aria-label="我的组织" className={`og-two og-${useSkin()}`}>
    {orgs.map(({ org, me, members }) => (
      <button key={org.id} type="button" role="tab" aria-selected={org.id === current} onClick={() => onPick(org.id)}>
        <OrgEmblem id={org.emblem} size={24} /><span><b>{org.name}</b><small>{me.slot === 'own' ? '我建的' : '我加入的'} {members.length} / 7</small></span>{dots[org.id] && <i aria-hidden />}
      </button>
    ))}
  </div>
);

export const SecHead = ({ id, note, side, turn }: { id: HideoutSection; note?: ReactNode; /** 右边的一颗键 */ side?: ReactNode; /** 名册的标题能点：换一种看法 */ turn?: { on: boolean; label: string; onTap: () => void } }) => {
  const skin = useSkin(), word = t(`org.word.${id}` as CopyKey), name = sectionName(id);
  return (
    <header className={`oh oh-${skin}`} data-side={side ? '' : undefined}>
      <span aria-hidden className="oh-word">{skin === 'p5' ? <Ransom text={word} seed={`org-${id}`} even /> : word}</span>
      <h2>{turn ? <button type="button" aria-label={turn.label} aria-pressed={turn.on} onClick={turn.onTap}>{name}<Mark name={turn.on ? 'list' : 'cards'} size={18} /></button> : name}</h2>
      {note && <p>{note}</p>}
      {side && <div>{side}</div>}
    </header>
  );
};

export const Invite = ({ view, onSay, onShare }: { view: OrgView; onSay: (s: string) => void; onShare: () => void }) => {
  const [open, setOpen] = useState(false), full = view.members.length >= 7, code = view.org.inviteCode;
  return (
    <div className="oi">
      <Fold title="邀请码" note={full ? '已经满 7 人了' : copyText('发给朋友，让 Ta 填进来')} open={open} onToggle={() => { triggerLightHaptic(); setOpen((v) => !v); }}>
        <output aria-label="邀请码">{formatInviteCode(code)}</output>
        <p>{full ? '有人离开了才能再加人' : '朋友在羁绊页点标题切到「组织」，把它填进去'}</p>
        <div><AltButton onClick={() => void toClipboard(code).then((ok) => onSay(ok ? copyText('邀请码已复制') : copyText('没复制成，手动抄一下吧')))}>复制</AltButton><button type="button" className="bg-primary font-bold text-white" onClick={onShare}>分享</button></div>
      </Fold>
    </div>
  );
};

export const SlotLinks = ({ orgs, onCreate, onJoin }: { orgs: OrgView[]; onCreate: () => void; onJoin: () => void }) => {
  const own = !orgs.some((v) => v.me.slot === 'own'), join = !orgs.some((v) => v.me.slot === 'joined');
  return own || join ? <p className="oi-slots"><span>还可以</span>{own && <AltButton className="vf-sm" onClick={onCreate}>建立一个组织</AltButton>}{join && <AltButton className="vf-sm" onClick={onJoin}>加入一个组织</AltButton>}</p> : null;
};
