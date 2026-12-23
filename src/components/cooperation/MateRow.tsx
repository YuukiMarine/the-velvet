/**
 * 同伴名单里的一行（列表视图）。结构四个频道共用，样子在 mate-list.css：
 *   上半截是牌名和等级，名字压在一条亮带上，底下是关系、还差几点、十颗星；再下面才是标签、约定、共战。
 *   同伴 —— 头像或塔罗；长按换封面（在线同伴）
 *   好友 —— 还没缔结 COOP 的：头像 + LV，点开是名片
 * 该你动的那条（对方今天祈过、你还没回）和手指按住的那条，穿原作里「光标停在上面」的样子。
 */
import { useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import { ActionSheet } from '@/components/ActionSheet';
import { TarotCardSVG } from '@/components/astrology/TarotCardSVG';
import { fitPx } from '@/components/cheer/fit';
import { OrgBadge } from '@/components/org/OrgBadge';
import { GoalLine } from '@/components/profile/PresenceLine';
import { archetypeById } from '@/constants/coopShadowPool';
import { liveStatus } from '@/constants/profileStatus';
import { TAROT_BY_ID } from '@/constants/tarot';
import { copyText, t, useCopyVersion } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { Confidant, CoopShadow, ProfileStatus } from '@/types';
import { IconMark, Mark } from '@/ui/Mark';
import { useUiChannel } from '@/ui/useUiChannel';
import { INTIMACY_LABELS, MAX_INTIMACY, levelBasePoints, pointsToNextLevel, thresholdsFor } from '@/utils/confidantLevels';
import { useLongPress } from '@/utils/useLongPress';
import { ConfidantNameFx } from './ConfidantNameFx';
import { OnlineStarBadge } from './OnlineStarBadge';
import { PactPartnerTag, TagShell } from './PactTag';
import { guestName, isWaiting, prayLabel, standing, type FriendWallItem, type PrayState } from './wall/CardFaces';

/** P5R 名单里的 MAX：白字、黑描边，A 中间那个洞是一颗星 */
const MaxStar = () => (
  <svg className="rw5-max" viewBox="0 0 78 40" role="img" aria-label="MAX">
    <g transform="translate(1 11) rotate(-8)">
      {[1, 0].map((k) => (
        <g key={k} fill={k ? '#000' : '#fff'} stroke={k ? '#000' : 'none'} strokeWidth="7" strokeLinejoin="miter" strokeMiterlimit="2">
          <path d="M1 29 7 3h7l2.500 12L23 3h7.500L25 29h-7l3.200-14-6 10.500h-3L10 15 7.600 29Z" /><path d="M27 29 40 3h7.500l1.800 26h-7l-.2-4.300h-6.300L33.800 29Z" /><path d="m47 29 9.700-13.400L51.500 3h7l2.700 7.300L66.300 3h7.900l-9.900 12.600L69.700 29h-7.300l-2.900-8L54.700 29Z" />
        </g>
      ))}
      <path d="m41.600 10.800 1.200 4.300 4.500-.2-3.700 2.600 1.600 4.200-3.500-2.800-3.700 2.600 1.500-4.300-3.500-2.800 4.500.1Z" fill="#000" />
    </g>
  </svg>
);

/** 行尾的祈愿键：等你回的会亮，祈过是个勾，发送中转圈 */
const PrayKey = ({ p }: { p: PrayState }) => (
  <button
    type="button" className="rw-pray" data-pray-button="1" data-state={p.pending ? 'busy' : p.alreadyPrayed ? 'done' : p.waitingReciprocity ? 'hot' : undefined}
    disabled={p.alreadyPrayed || p.pending} aria-label={prayLabel(p)} title={t(p.alreadyPrayed ? 'mate.pray.done' : p.waitingReciprocity ? 'mate.pray.gain.back' : 'mate.pray.gain')}
    onClick={p.onPray}
  >
    <span><Mark name={p.alreadyPrayed ? 'tick' : 'gleam'} size={18} /></span>
  </button>
);

interface RowProps {
  i: number; /** 该你动了 */ hot?: boolean; /** 归档的，压暗 */ off?: boolean;
  pic: ReactNode; name: ReactNode;
  /** 牌名和正逆位 */ arc: ReactNode; standing?: string;
  rank?: { label: string; value: number }; /** 满级：写 MAX */ max?: boolean;
  notes: ReactNode[]; /** 还没缔结的好友：第二行是两句整话，各占一行 */ guest?: boolean; /** 等级带上到下一级的进度（4.35）：十颗星亮到哪 */ pips?: number;
  /** 标签、约定、组织、目标；一样都没有就不占位 */ more?: ReactNode;
  side?: ReactNode; foot?: ReactNode; onTap?: () => void; onHold?: () => void;
}

const Row = ({ i, hot, off, pic, name, arc, standing: turn, rank, max, notes, guest, pips, more, side, foot, onTap, onHold }: RowProps) => {
  const channel = useUiChannel(), held = useRef(false);
  useCopyVersion();
  const { pressing, bindings } = useLongPress(() => { if (onHold) { held.current = true; onHold(); } });
  // 长按弹出菜单之后松手的那一下不算点
  const press = { ...bindings, onPointerDown: (e: PointerEvent) => { held.current = false; bindings.onPointerDown(e); } };
  const big = max ? t('mate.max') : String(rank?.value ?? ''), size = channel === 'p3' ? fitPx(big, 92, max ? 37 : 47, 0.86) : channel === 'p4' ? 33 : channel === 'p5' ? fitPx(big, 76, 50, 0.74) : 26;
  return (
    <div className="rw-it" data-lit={hot || (pressing && !!onTap) || undefined} data-off={off || undefined} data-side={side ? '' : undefined} data-guest={guest || undefined} style={{ '--i': Math.min(i, 9) } as CSSProperties}>
      <div className="rw-in">
        <i aria-hidden className="rw-bg" />
        <button type="button" className="rw-main" disabled={!onTap} onClick={() => { if (held.current) held.current = false; else onTap?.(); }} {...press}>
          <span className="rw-pic">{pic}</span>
          <span className="rw-name">{name}</span>
          <span className="rw-arc">{arc}{turn && <small>{turn}</small>}</span>
          {rank && <span className="rw-rank" data-max={max || undefined}><i>{rank.label}</i>{max && channel === 'p5' ? <MaxStar /> : <b style={{ fontSize: size }}>{big}</b>}</span>}
          <span className="rw-note"><span>{notes.map((x, k) => <span key={k}>{x}</span>)}</span>{pips != null && <i aria-hidden className="rw-pips" style={{ '--v': pips } as CSSProperties} />}</span>
          {more && <span className="rw-more">{more}</span>}
        </button>
        {side && <span className="rw-side" data-fab-avoid>{side}</span>}
        {foot}
      </div>
    </div>
  );
};

const StatusTag = ({ status }: { status?: ProfileStatus | null }) => {
  const s = liveStatus(status);
  return s ? <TagShell tone="plain" seed={4}><IconMark inline icon={s.emoji} />{s.label}</TagShell> : null;
};
const Named = ({ name, online, prayer, max }: { name: string; online: boolean; prayer?: PrayState; max?: boolean }) => (
  <>
    {online && <span className="rw-on"><OnlineStarBadge glow={isWaiting(prayer)} ink="currentColor" size={13} /></span>}
    <ConfidantNameFx waiting={isWaiting(prayer)} maxBond={max}><span className="block truncate">{name}</span></ConfidantNameFx>
  </>
);
const Ties = ({ userId, goal }: { userId?: string; goal?: Parameters<typeof GoalLine>[0]['goal'] }) => userId
  ? <><PactPartnerTag partnerId={userId} /><OrgBadge userId={userId} /><GoalLine goal={goal} compact className="rw-goal" colors={{ ink: 'inherit', sub: 'inherit', accent: 'inherit' }} /></> : null;

export const MateRow = ({ c, i, prayer, shadow, onOpen, onShadow, signedIn }: { c: Confidant; i: number; prayer?: PrayState; /** 正在一起打的羁绊之影 */ shadow?: CoopShadow; onOpen: () => void; onShadow: () => void; signedIn: boolean }) => {
  const update = useAppStore((s) => s.updateConfidant), [menu, setMenu] = useState(false);
  const card = TAROT_BY_ID[c.arcanaId], online = c.source === 'online', archived = !!c.archivedAt, full = c.intimacy >= MAX_INTIMACY, th = thresholdsFor(c), base = levelBasePoints(c.intimacy, th);
  // 在线：对方头像 > 自己上传的 > 塔罗，可以改成一直用塔罗；离线：自己上传的 > 塔罗
  const photo = online ? (c.preferTarotOverAvatar ? undefined : c.linkedProfile?.avatarUrl || c.customAvatarDataUrl) : c.customAvatarDataUrl;
  const known = !!shadow && shadow.identifiedByA && shadow.identifiedByB, hp = shadow ? Math.round((shadow.hpCurrent / shadow.hpMax) * 100) : 0;
  const cover = (tarot: boolean) => () => { if (!!c.preferTarotOverAvatar !== tarot) void update(c.id, { preferTarotOverAvatar: tarot }).catch((e) => console.warn('[mate-row] update cover failed', e)); };
  const waiting = isWaiting(prayer), status = online && !archived ? liveStatus(c.linkedProfile?.status) : null;
  return (
    <>
      <Row
        i={i} hot={waiting && !archived} off={archived}
        name={<Named name={c.name} online={online} prayer={prayer} max={full && !archived} />}
        pic={photo ? <img src={photo} alt="" draggable={false} /> : card ? <TarotCardSVG card={card} orientation={c.orientation} width={52} staticCard showOrientationTag={false} /> : <Mark name="gleam" size={26} />}
        arc={card ? copyText(card.name) : c.arcanaId} standing={standing(c.orientation)}
        rank={{ label: 'RANK', value: c.intimacy }} max={full}
        notes={[copyText(INTIMACY_LABELS[c.intimacy]), !full && t('mate.next.short', { n: pointsToNextLevel(c.intimacyPoints, th)?.gap ?? 0 })].filter(Boolean)}
        pips={full ? MAX_INTIMACY : c.intimacy + Math.max(0, Math.min(1, (c.intimacyPoints - base) / ((th[c.intimacy + 1] ?? 100) - base)))}
        more={(waiting || status || c.decayEnabled || archived || (online && !archived)) && <>
          {waiting && <TagShell tone="hot">{t('mate.tag.waiting')}</TagShell>}
          <StatusTag status={status && c.linkedProfile?.status} />
          {c.decayEnabled && <TagShell tone="warm">{t('mate.tag.decay')}</TagShell>}
          {archived && <TagShell tone="plain">{t('mate.tag.archived')}</TagShell>}
          {online && !archived && <Ties userId={c.linkedCloudUserId} goal={c.linkedProfile?.goal} />}
        </>}
        side={prayer && <PrayKey p={prayer} />}
        foot={shadow && (
          <button type="button" className="rw-hunt" data-known={known || undefined} onClick={onShadow}>
            <Mark name="swords" size={16} /><b>{t('mate.hunt', { name: known ? shadow.nameOverride || copyText(archetypeById(shadow.shadowId)?.names[0] ?? '羁绊之影') : t('mate.hunt.hidden') })}</b>{known && <><i aria-hidden style={{ '--p': hp / 100 } as CSSProperties} /><span>{hp}%</span></>}
          </button>
        )}
        onTap={onOpen} onHold={online && !archived && signedIn ? () => setMenu(true) : undefined}
      />
      <ActionSheet isOpen={menu} onClose={() => setMenu(false)} title={t('mate.cover')} actions={[
        { label: t('mate.cover.avatar'), hint: t('mate.cover.avatar.hint'), icon: <Mark name="person" />, current: !c.preferTarotOverAvatar, onClick: cover(false) },
        { label: t('mate.cover.tarot'), hint: t('mate.cover.tarot.hint'), icon: <Mark name="cards" />, current: !!c.preferTarotOverAvatar, onClick: cover(true) },
      ]} />
    </>
  );
};

/** 加了好友、还没缔结 COOP 的人 */
export const GuestRow = ({ f, i, onOpen }: { f: FriendWallItem; i: number; onOpen: () => void }) => {
  const { profile: p, prayer } = f, name = guestName(p), src = f.faceDataUrl || p.avatarUrl;
  return (
    <Row
      i={i} guest hot={isWaiting(prayer)} name={<Named name={name} online prayer={prayer} />} arc={t('mate.guest')}
      pic={src ? <img src={src} alt="" draggable={false} /> : <b>{([...name][0] || '?').toUpperCase()}</b>}
      rank={typeof p.totalLv === 'number' ? { label: 'LV', value: p.totalLv } : undefined}
      notes={[`@${p.userId ?? '—'}`, t(prayer?.alreadyPrayed ? 'mate.guest.done' : isWaiting(prayer) ? 'mate.guest.back' : 'mate.guest.tip')]}
      more={<>{isWaiting(prayer) && <TagShell tone="hot">{t('mate.tag.waiting')}</TagShell>}<StatusTag status={p.status} /><Ties userId={p.id} goal={p.goal} /></>}
      side={prayer && <PrayKey p={prayer} />} onTap={onOpen}
    />
  );
};

/** 一个人都没有：整行就是「去邀请」；归档区空着就只是淡淡一行 */
export const BlankRow = ({ text, action, onTap }: { text: string; action?: string; onTap?: () => void }) => (
  <Row i={0} hot={!!onTap} off={!onTap} pic={<b className="rw-plus">{onTap ? '+' : '–'}</b>} arc={t('mate.new.word')} name={<span className="block truncate">{action ?? text}</span>} notes={action ? [text] : []} onTap={onTap} />
);
