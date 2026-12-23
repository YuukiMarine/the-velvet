/**
 * 牌墙上塔罗正面以外的几面：同伴的背面、还没缔结的好友（正、反）、空白牌。
 *   蓝 —— 花色牌那副银蓝牌框，右上缺一角写等级    黄 —— 深灰底、白衬线、荧光黄
 *   红 —— 黑牌白撕边，白条写牌名，等级黄绿色      自定义 —— 素卡
 * 牌放在能拖的墙上：按钮要把 pointerdown / pointerup / click 都拦住，不然会被当成翻牌。样式在 bond-wall.css。
 */
import type { CSSProperties, ReactNode, SyntheticEvent } from 'react';
import { Mark } from '@/ui/Mark';
import { useAppStore } from '@/store';
import { TAROT_BY_ID } from '@/constants/tarot';
import { copyText, t } from '@/i18n/core';
import { CardBack } from '@/components/astrology/CardBack';
import { OrgBadge } from '@/components/org/OrgBadge';
import { GoalLine, SwapFaces, swapTagProps, useStatusSwap } from '@/components/profile/PresenceLine';
import { roughQuad } from '@/components/p5r/kit';
import { useUiChannel } from '@/ui/useUiChannel';
import { MAX_INTIMACY, thresholdsFor } from '@/utils/confidantLevels';
import { hardTagInk } from '@/utils/levelDifficulty';
import type { CloudProfile, Confidant, Friendship } from '@/types';
import { ConfidantNameFx } from '../ConfidantNameFx';
import { OnlineStarBadge } from '../OnlineStarBadge';
import { PactPartnerTag } from '../PactTag';

/** 一张牌的祈愿状态：墙和列表同一份 */
export interface PrayState {
  alreadyPrayed: boolean;
  /** 对方今天为我祈过、我还没回：回敬双方 +3 SP，值得点亮 */
  waitingReciprocity: boolean;
  pending: boolean;
  onPray: () => void;
}
export const isWaiting = (p?: PrayState): boolean => !!p?.waitingReciprocity && !p.alreadyPrayed;
export const prayLabel = (p: PrayState): string => t(p.alreadyPrayed ? 'mate.pray.done' : p.waitingReciprocity ? 'mate.pray.back' : 'mate.pray.for');

/** 还没缔结 COOP 的在线好友：本地没有同伴那一行，单独一种牌 */
export interface FriendWallItem {
  kind: 'friend';
  /** 稳定的 key（friend-<friendship.id>） */
  id: string;
  profile: CloudProfile;
  friendship: Friendship;
  /** 自己裁的卡面（db.onlineCardFaces），没有就用对方的头像 */
  faceDataUrl?: string;
  prayer?: PrayState;
}
export const guestName = (p: CloudProfile): string => p.nickname || p.userId || t('mate.guest.anon');
export const standing = (o: Confidant['orientation']): string => t(o === 'reversed' ? 'mate.rev' : 'mate.up');

const hush = (e: SyntheticEvent) => e.stopPropagation();
const Act = ({ kind, busy, label, onTap, children }: { kind: 'go' | 'hot' | 'line' | 'done'; busy?: boolean; label?: string; onTap: () => void; children: ReactNode }) => (
  <button type="button" className="cf-act" data-kind={kind} disabled={busy} aria-label={label} onPointerDown={hush} onPointerUp={hush} onClick={(e) => { hush(e); onTap(); }}>{children}</button>
);
/** 祈过没有直接写在按钮上，不用点进详情才知道 */
const PrayAct = ({ p }: { p: PrayState }) => (
  <Act kind={p.alreadyPrayed ? 'done' : p.waitingReciprocity ? 'hot' : 'line'} busy={p.alreadyPrayed || p.pending} label={prayLabel(p)} onTap={p.onPray}>
    {t(p.pending ? 'mate.pray.busy' : p.alreadyPrayed ? 'mate.pray.done' : p.waitingReciprocity ? 'mate.pray.back' : 'mate.pray')}
  </Act>
);

/** 银蓝牌框：右上缺一角 */
const FRAME = 'M8 8h61a23 23 0 0 0 23 23v121H8Z';
const Frame = () => (
  <svg aria-hidden className="cf-frame" viewBox="0 0 100 160" preserveAspectRatio="none">
    <path className="i" d={FRAME} />
    <g className="g">{[0, 1, 2, 3, 4, 5, 6].flatMap((y) => [0, 1, 2, 3].map((x) => <path key={`${x}${y}`} d={`M${10 + x * 21 + (y % 2) * 10.5} ${36 + y * 17}l9 -14 9 14 -9 14Z`} />))}</g>
    <path className="l" d={FRAME} />
  </svg>
);

const Shell = ({ corner, seed = 1, className = '', children }: { /** 右上角：等级 / GUEST */ corner: ReactNode; seed?: number; className?: string; children: ReactNode }) => {
  const channel = useUiChannel();
  return (
    <div className={`cf ${className}`} style={channel === 'p5' ? ({ '--cf-cut': roughQuad(seed + 0.4, 2.4), '--cf-cut2': roughQuad(seed + 0.9, 1.8) } as CSSProperties) : undefined}>
      {channel === 'p3' && <Frame />}
      <div className="cf-in">
        <span className="cf-corner">{corner}</span>
        {children}
      </div>
    </div>
  );
};
/** GoalLine 的颜色跟着牌走 */
const INK = { ink: 'var(--cf-ink)', sub: 'var(--cf-sub)', accent: 'var(--cf-lit)' };

// ── 同伴的背面 ──────────────────────────────────────────────────────────────

export const MateBack = ({ c, prayer, onOpen }: { c: Confidant; prayer?: PrayState; onOpen: () => void }) => {
  const card = TAROT_BY_ID[c.arcanaId], full = c.intimacy >= MAX_INTIMACY, online = c.source === 'online', surface = 'night' as const;
  const th = thresholdsFor(c), base = th[Math.min(c.intimacy, MAX_INTIMACY)], span = Math.max(1, (full ? base : th[c.intimacy + 1]) - base), got = Math.max(0, c.intimacyPoints - base);
  // 等级和名片状态轮着显示
  const swap = useStatusSwap(online ? c.linkedProfile?.status : undefined);
  return (
    <Shell corner={c.intimacy} seed={c.name.length}>
      <p className="cf-name">
        {online && !!c.linkedCloudUserId && <OnlineStarBadge glow={isWaiting(prayer)} ink="var(--cf-lit)" size={13} />}
        <ConfidantNameFx waiting={isWaiting(prayer)} maxBond={full}>{c.name}</ConfidantNameFx>
      </p>
      <p className="cf-sub">{[card?.roman, card ? copyText(card.name) : c.arcanaId, standing(c.orientation)].filter(Boolean).join(' · ')}</p>
      {online && <GoalLine goal={c.linkedProfile?.goal} compact className="cf-goal" colors={INK} />}
      <div className="cf-rank">
        <span className={swap.preset ? 'cursor-pointer' : undefined} {...swapTagProps(swap, `RANK ${c.intimacy}`)}><SwapFaces swap={swap} lv={<>RANK {c.intimacy}</>} /></span>
        <span>{full ? 'MAX' : `${got}/${span}`}</span>
        <i style={{ '--v': full ? 1 : Math.min(1, got / span) } as CSSProperties} />
      </div>
      {online && c.linkedCloudUserId && !c.archivedAt && <div className="cf-tags"><PactPartnerTag partnerId={c.linkedCloudUserId} surface={surface} /><OrgBadge userId={c.linkedCloudUserId} surface={surface} /></div>}
      {/* 标记折到三行时底下放不全：两段照常排，放不下的从底下淡出，不把字从中间切开 */}
      <div className="cf-text">
        {c.description && <p>{c.description}</p>}
        {c.aiAdvice && <p data-tip=""><Mark inline name="gleam" /> {c.aiAdvice}</p>}
      </div>
      <div className="cf-acts">
        {prayer && <PrayAct p={prayer} />}
        <Act kind="go" onTap={onOpen}>{t(prayer ? 'mate.open' : 'mate.open.long')}</Act>
      </div>
    </Shell>
  );
};

// ── 还没缔结的好友 ──────────────────────────────────────────────────────────

export const GuestFront = ({ f }: { f: FriendWallItem }) => {
  const src = f.faceDataUrl || f.profile.avatarUrl, name = guestName(f.profile), channel = useUiChannel();
  return (
    <div className="cf cf-guest" style={channel === 'p5' ? ({ '--cf-cut': roughQuad(name.length + 0.4, 2.4), '--cf-cut2': roughQuad(name.length + 0.9, 1.8) } as CSSProperties) : undefined}>
      {channel === 'p3' && !src && <Frame />}
      {src ? <img src={src} alt={name} draggable={false} /> : <span aria-hidden className="cf-initial">{([...name][0] || '?').toUpperCase()}</span>}
      <span className="cf-stamp">{t('mate.guest')}</span>
      <span className="cf-strip"><OnlineStarBadge glow={isWaiting(f.prayer)} ink="var(--cf-strip-ink, #ffffff)" size={12} /><b>{name}</b></span>
    </div>
  );
};

export const GuestBack = ({ f, onOpen, onCrop, onProfile }: { f: FriendWallItem; onOpen: () => void; onCrop?: () => void; /** 点 @ID 直接看名片 */ onProfile?: () => void }) => {
  const { profile, prayer } = f, name = guestName(profile), theme = useAppStore((s) => s.user?.theme), swap = useStatusSwap(profile.status);
  // 困难档的 LV 用自己的颜色（按主题配的那一套）；牌底有深有浅，垫成一小块才都看得清
  const hard = profile.levelDifficulty === 'hard' ? hardTagInk(theme) : null;
  return (
    <Shell corner={<small>GUEST</small>} seed={name.length} className="cf-g">
      <p className="cf-name"><OnlineStarBadge glow={isWaiting(prayer)} ink="var(--cf-lit)" size={13} /><span className="cf-cut">{name}</span></p>
      {/* @ID 是入口（虚线下划线 = 可点）；长的时候 LV 自己折到下一行 */}
      <p className="cf-sub cf-id">
        <button type="button" disabled={!onProfile} onPointerDown={hush} onPointerUp={hush} onClick={(e) => { hush(e); onProfile?.(); }}>@{profile.userId ?? '—'}</button>
        {(typeof profile.totalLv === 'number' || swap.preset) && (
          <span className={swap.preset ? 'cursor-pointer' : undefined} style={hard ? { padding: '0 .5em', background: hard.ink, color: hard.text, fontWeight: 900 } : undefined} {...swapTagProps(swap, `LV ${profile.totalLv ?? ''}`)}>
            <SwapFaces swap={swap} lv={<>LV {profile.totalLv ?? '—'}</>} />
          </span>
        )}
      </p>
      <div className="cf-tags"><PactPartnerTag partnerId={profile.id} surface="night" /><OrgBadge userId={profile.id} surface="night" /></div>
      <div className="cf-text">{profile.goal ? <GoalLine goal={profile.goal} compact colors={INK} /> : <p>{t('mate.guest.why')}</p>}</div>
      <div className="cf-acts">
        {prayer && <PrayAct p={prayer} />}
        <Act kind="go" onTap={onOpen}>{t('mate.propose')}</Act>
        {onCrop && (profile.avatarUrl || f.faceDataUrl) && <Act kind="line" onTap={onCrop}><Mark inline name="scissors" /> {t('mate.crop')}</Act>}
      </div>
    </Shell>
  );
};

/** 空白牌：一张还没翻开的牌，点一下就是新的同伴（组织的名册里是发邀请码） */
export const BlankCard = ({ width, label = t('mate.new') }: { width: number; label?: ReactNode }) => (
  <div className="cf-blank"><CardBack width={width} hoverable={false} /><span className="cf-plus" aria-hidden /><b>{label}</b></div>
);
