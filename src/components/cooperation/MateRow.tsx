/**
 * 同伴名单里的一行（列表视图）：和任务条同一套行，行首换成一张脸。
 *   同伴 —— 头像或塔罗 + 阿尔卡纳英文名；行尾是等级，底下一条是到下一级还差多少；长按换封面（在线同伴）
 *   好友 —— 还没缔结 COOP 的：头像 + LV，点开是名片
 * 正在一起打羁绊之影的，名字底下多一条「共战」，点它直接进战斗。
 */
import { useState } from 'react';
import { ActionSheet } from '@/components/ActionSheet';
import { OrgBadge } from '@/components/org/OrgBadge';
import { GoalLine } from '@/components/profile/PresenceLine';
import { QuestRow } from '@/components/todo/QuestRow';
import { TarotCardSVG } from '@/components/astrology/TarotCardSVG';
import { archetypeById } from '@/constants/coopShadowPool';
import { liveStatus } from '@/constants/profileStatus';
import { TAROT_BY_ID } from '@/constants/tarot';
import { copyText, t } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { Confidant, CoopShadow, ProfileStatus } from '@/types';
import { IconMark, Mark } from '@/ui/Mark';
import { INTIMACY_LABELS, MAX_INTIMACY, levelBasePoints, pointsToNextLevel, thresholdsFor } from '@/utils/confidantLevels';
import { ConfidantNameFx } from './ConfidantNameFx';
import { OnlineStarBadge } from './OnlineStarBadge';
import { PactPartnerTag, TagShell } from './PactTag';
import { arcanaWord } from './wall/BondStage';
import { guestName, isWaiting, prayLabel, standing, type FriendWallItem, type PrayState } from './wall/CardFaces';
import './mate-row.css';

/** 行尾的祈愿键：等你回的会亮，祈过是个勾，发送中转圈 */
const PrayKey = ({ p }: { p: PrayState }) => (
  <button
    type="button" className="qr-act mr-pray" data-pray-button="1" data-state={p.pending ? 'busy' : p.alreadyPrayed ? 'done' : p.waitingReciprocity ? 'hot' : undefined}
    disabled={p.alreadyPrayed || p.pending} aria-label={prayLabel(p)} title={t(p.alreadyPrayed ? 'mate.pray.done' : p.waitingReciprocity ? 'mate.pray.gain.back' : 'mate.pray.gain')}
    onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); p.onPray(); }}
  >
    <span><Mark name={p.alreadyPrayed ? 'tick' : 'gleam'} size={18} /></span>
  </button>
);

const StatusTag = ({ status }: { status?: ProfileStatus | null }) => {
  const s = liveStatus(status);
  return s ? <TagShell tone="plain" seed={4}><IconMark inline icon={s.emoji} />{s.label}</TagShell> : null;
};
const Named = ({ name, online, prayer, max }: { name: string; online: boolean; prayer?: PrayState; max?: boolean }) => (
  <span className="mr-name">
    {online && <OnlineStarBadge glow={isWaiting(prayer)} ink="currentColor" size={12} />}
    <ConfidantNameFx waiting={isWaiting(prayer)} maxBond={max}><span className="block truncate">{name}</span></ConfidantNameFx>
  </span>
);
/** 约定、组织、名片目标：一样都没有就不占位 */
const Ties = ({ userId, goal }: { userId?: string; goal?: Parameters<typeof GoalLine>[0]['goal'] }) => userId
  ? <><PactPartnerTag partnerId={userId} /><OrgBadge userId={userId} /><GoalLine goal={goal} compact className="mr-goal" colors={{ ink: 'inherit', sub: 'inherit', accent: 'inherit' }} /></> : null;

export const MateRow = ({ c, i, prayer, shadow, onOpen, onShadow, signedIn }: { c: Confidant; i: number; prayer?: PrayState; /** 正在一起打的羁绊之影 */ shadow?: CoopShadow; onOpen: () => void; onShadow: () => void; signedIn: boolean }) => {
  const update = useAppStore((s) => s.updateConfidant), [menu, setMenu] = useState(false);
  const card = TAROT_BY_ID[c.arcanaId], online = c.source === 'online', archived = !!c.archivedAt, full = c.intimacy >= MAX_INTIMACY, th = thresholdsFor(c), base = levelBasePoints(c.intimacy, th);
  // 在线：对方头像 > 自己上传的 > 塔罗，可以改成一直用塔罗；离线：自己上传的 > 塔罗
  const photo = online ? (c.preferTarotOverAvatar ? undefined : c.linkedProfile?.avatarUrl || c.customAvatarDataUrl) : c.customAvatarDataUrl;
  const known = !!shadow && shadow.identifiedByA && shadow.identifiedByB, hp = shadow ? Math.round((shadow.hpCurrent / shadow.hpMax) * 100) : 0;
  const cover = (tarot: boolean) => () => { if (!!c.preferTarotOverAvatar !== tarot) void update(c.id, { preferTarotOverAvatar: tarot }).catch((e) => console.warn('[mate-row] update cover failed', e)); };
  return (
    <>
      <QuestRow
        i={i} state={archived ? 'off' : 'open'} title={<Named name={c.name} online={online} prayer={prayer} max={full && !archived} />}
        face={{ art: photo ? <img src={photo} alt="" draggable={false} /> : card ? <TarotCardSVG card={card} orientation={c.orientation} width={70} staticCard showOrientationTag={false} className="mr-card" /> : <Mark name="gleam" size={26} />, word: arcanaWord(card?.nameEn ?? '') }}
        tags={<>
          {isWaiting(prayer) && <TagShell tone="hot">{t('mate.tag.waiting')}</TagShell>}
          {online && !archived && <StatusTag status={c.linkedProfile?.status} />}
          {c.decayEnabled && <TagShell tone="warm">{t('mate.tag.decay')}</TagShell>}
          {archived && <TagShell tone="plain">{t('mate.tag.archived')}</TagShell>}
        </>}
        notes={[`${card ? copyText(card.name) : c.arcanaId} ${standing(c.orientation)}`, copyText(INTIMACY_LABELS[c.intimacy]), !full && t('mate.next.short', { n: pointsToNextLevel(c.intimacyPoints, th)?.gap ?? 0 })].filter(Boolean).map((x, k) => <span key={k} className="whitespace-nowrap">{x}</span>)}
        extra={online && !archived ? <Ties userId={c.linkedCloudUserId} goal={c.linkedProfile?.goal} /> : undefined}
        tail={{ big: String(c.intimacy), small: 'RANK', lead: true }} fill={full ? 1 : Math.max(0, Math.min(1, (c.intimacyPoints - base) / ((th[c.intimacy + 1] ?? 100) - base)))}
        side={prayer && <PrayKey p={prayer} />}
        foot={shadow && (
          <button type="button" className="mr-hunt" data-known={known || undefined} onClick={onShadow}>
            <Mark name="swords" size={16} /><b>{t('mate.hunt', { name: known ? shadow.nameOverride || copyText(archetypeById(shadow.shadowId)?.names[0] ?? '羁绊之影') : t('mate.hunt.hidden') })}</b>{known && <><i aria-hidden style={{ '--p': hp / 100 } as React.CSSProperties} /><span>{hp}%</span></>}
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
    <QuestRow
      i={i} title={<Named name={name} online prayer={prayer} />} face={{ art: src ? <img src={src} alt="" draggable={false} /> : <b>{([...name][0] || '?').toUpperCase()}</b>, word: t('mate.guest.word') }}
      tags={<>{isWaiting(prayer) && <TagShell tone="hot">{t('mate.tag.waiting')}</TagShell>}<StatusTag status={p.status} /></>}
      notes={[`@${p.userId ?? '—'}`, t(prayer?.alreadyPrayed ? 'mate.guest.done' : isWaiting(prayer) ? 'mate.guest.back' : 'mate.guest.tip')]}
      extra={<Ties userId={p.id} goal={p.goal} />}
      tail={typeof p.totalLv === 'number' ? { big: String(p.totalLv), small: 'LV', lead: true } : undefined} side={prayer && <PrayKey p={prayer} />} onTap={onOpen}
    />
  );
};
