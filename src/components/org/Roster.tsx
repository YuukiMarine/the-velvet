/**
 * 名册：一人一行，按座位排。点一行看成员牌，点画像在代表牌和头像之间换（只在本机），「⋯」是更多。
 *   蓝 —— P3R 的 STATS：左边切一半的大号数字，黑白两条斜带，画像从右边切进来
 *   黄 —— P4R 的 Status：橙块接奶油色长条，我自己是深灰那条、上绿下红两道边
 *   红 —— P5R 的 STATS：黑底一排排，我自己那行是浅绿条、背后露出青和红的碎片
 * 点「名册」这个标题换成专辑墙（RosterWall），再点换回来。
 */
import { copyText, t } from '@/i18n/core';
import { toggleMemberFace } from '@/services/orgSync';
import type { OrgMember, OrgMinutesSnapshot, OrgView } from '@/types';
import { IconMark, Mark } from '@/ui/Mark';
import { Face, fit, useSkin } from './base/Base';
import { memberFacts, memberHonors, useMemberFace } from './member';
import { SecHead } from './OrgHome';
import { RosterWall } from './RosterWall';
import './roster.css';

interface RosterProps {
  view: OrgView; minutes: OrgMinutesSnapshot | null; blocked: Set<string>; wall: boolean; onWall: () => void;
  onOpen: (m: OrgMember) => void; onMore: (m: OrgMember) => void; onSync: (m: OrgMember) => void; onInvite: () => void;
}
const no = (n: number) => String(n).padStart(2, '0');

const Row = ({ view, m, minutes, off, onOpen, onMore }: { m: OrgMember; off: boolean } & Pick<RosterProps, 'view' | 'minutes' | 'onOpen' | 'onMore'>) => {
  const skin = useSkin(), f = memberFacts(view, m), { titles, absent } = memberHonors(minutes, m.userId), face = useMemberFace(m);
  const days = Array.from({ length: 7 }, (_, i) => !!(f.week & (1 << i))), sum = days.filter(Boolean).length;
  const two = skin === 'p3' && Array.from(f.codename).filter((c) => c.codePointAt(0)! > 0x2e7f).length > 6; // 蓝的名字格最窄，长代号折成两行，不缩成小字
  return (
    <li className="or" data-mine={f.mine || undefined} data-off={off || undefined} data-won={titles.length > 0 || absent || undefined}>
      <button type="button" className="or-go" onClick={() => onOpen(m)} aria-label={`${no(m.seat)} 号 ${f.codename}，连续 ${f.streak} 天，本周出勤 ${sum} 天`}>
        <b aria-hidden className="or-no">{m.seat}</b>
        <span className="or-name" data-two={two || undefined} style={two ? undefined : fit(f.codename, skin === 'p3' ? 86 : 112, 18)}>{f.codename}</span>
        <span className="or-lv"><small>Lv</small><b>{f.lv ?? '-'}</b></span>
        <span className="or-run"><b>{f.streak}</b><small>连续</small></span>
        <span className="or-week"><b>{sum}</b><small>/7</small><em>本周</em><i>{days.map((on, i) => <u key={i} data-on={on || undefined} data-now={i === f.today || undefined} />)}</i></span>
        <span className="or-card">{f.card ? <>{f.card.roman && <i>{f.card.roman}</i>}{copyText(f.card.name)}</> : '还没选代表牌'}</span>
        <span className="or-say">{off ? '已屏蔽' : f.status && <><IconMark inline icon={f.status.emoji} />{f.status.label}</>}</span>
      </button>
      {face.canToggle
        ? <button type="button" className="or-face" onClick={() => toggleMemberFace(m.userId)} aria-label={face.avatar ? '牌面换回代表牌' : '牌面换成头像'}><Face m={m} /></button>
        : <span className="or-face"><Face m={m} /></span>}
      {(f.leader || f.mine) && <em aria-hidden className="or-tag" data-lead={f.leader || undefined}>{f.leader ? 'LEADER' : 'ME'}</em>}
      <button type="button" className="or-more" onClick={() => onMore(m)} aria-label={`${f.codename} 的更多操作`}><i /></button>
      {(titles.length > 0 || absent) && <p className="or-won" data-honors>{titles.slice(0, 3).map((x) => <span key={x}><Mark name="medal" size={12} />{x.replace(/\s+/g, '')}</span>)}{absent && <span data-off>本周缺席</span>}</p>}
    </li>
  );
};

export const Roster = ({ view, minutes, blocked, wall, onWall, onOpen, onMore, onSync, onInvite }: RosterProps) => {
  const skin = useSkin(), empty = Math.max(0, 7 - view.members.length);
  return (
    <>
      <SecHead id="roster" note={t('org.people', { n: view.members.length })} turn={{ on: wall, label: wall ? copyText('名册：现在是专辑墙，点一下换成名单') : copyText('名册：现在是名单，点一下换成专辑墙'), onTap: onWall }} />
      {wall ? <RosterWall view={view} minutes={minutes} blocked={blocked} onMore={onMore} onSync={onSync} onInvite={onInvite} /> : (
        <ul className={`ors or-${skin}`}>
          {view.members.map((m) => <Row key={m.id} view={view} m={m} minutes={minutes} off={blocked.has(m.userId)} onOpen={onOpen} onMore={onMore} />)}
          {empty > 0 && <li><button type="button" className="or-empty" onClick={onInvite}><b>+{empty}</b><span>还有 {empty} 个空座位<small>点这里把邀请码发给朋友</small></span></button></li>}
        </ul>
      )}
    </>
  );
};
