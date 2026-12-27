/**
 * 同伴页：一面牌墙（默认）或者一份名单，加上从这里打开的弹窗。画面在 components/cooperation/ 的 wall/ 和 MateList、MateRow。
 */
import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { ActionSheet } from '@/components/ActionSheet';
import { AddFab } from '@/components/AddFab';
import { HeadKey } from '@/components/HeadKey';
import { ImageCropDialog } from '@/components/ImageCropDialog';
import { SheetModal } from '@/components/SheetModal';
import { PrayerSentModal } from '@/components/cheer/shows';
import { AddOnlineConfidantModal } from '@/components/cooperation/AddOnlineConfidantModal';
import { ConfidantAlbumWall } from '@/components/cooperation/ConfidantAlbumWall';
import { ConfidantCreateModal } from '@/components/cooperation/ConfidantCreateModal';
import { ConfidantDetailModal } from '@/components/cooperation/ConfidantDetailModal';
import { CoopAcceptModal } from '@/components/cooperation/CoopAcceptModal';
import { CoopProposeModal } from '@/components/cooperation/CoopProposeModal';
import { CoopShadowBattleModal } from '@/components/cooperation/CoopShadowBattleModal';
import { CoopVictoryScreen } from '@/components/cooperation/CoopVictoryScreen';
import { CounselArchiveModal } from '@/components/cooperation/CounselArchiveModal';
import { CounselChatModal } from '@/components/cooperation/CounselChatModal';
import { MateCap, MateList } from '@/components/cooperation/MateList';
import { BlankRow, GuestRow, MateRow } from '@/components/cooperation/MateRow';
import { NotificationsPanel } from '@/components/cooperation/NotificationsPanel';
import { OnlineConfidantProfileCard } from '@/components/cooperation/OnlineConfidantProfileCard';
import type { FriendWallItem, PrayState } from '@/components/cooperation/wall/CardFaces';
import { LkToastHost, showLkToast } from '@/components/ledger/ui/toast';
import { BondTitle } from '@/components/org/BondTitle';
import { P3RPage } from '@/components/p3r/kit';
import { P5Dots, P5R, P5RPage, P5Slab } from '@/components/p5r/kit';
import { PaneTabs } from '@/components/todo/PaneHead';
import { copyText, t } from '@/i18n/core';
import { getAllOnlineCardFaces, setOnlineCardFace } from '@/services/onlineCardFace';
import { hasBeenPrayedByToday, hasPrayedToday, sendPrayer } from '@/services/prayers';
import { loadSocial } from '@/services/social';
import { toLocalDateKey, useAppStore } from '@/store';
import { useCloudStore } from '@/store/cloud';
import { useCloudSocialStore } from '@/store/cloudSocial';
import type { CloudProfile, Confidant, CoopBond, CoopShadow, Friendship } from '@/types';
import { Mark } from '@/ui/Mark';
import { PageNote } from '@/ui/dialog/parts';
import { useShellChannel, useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { MAJOR_ARCANA_IDS } from '@/utils/confidantLevels';
import { playSound } from '@/utils/feedback';
import { nextPrayerStreak, prayerNarrative } from '@/utils/prayerStreak';
import { useShallow } from 'zustand/react/shallow';
import './cooperation.css';
import { usePageLive, usePageShown } from '@/ui/pageLive';
const FILTERS = ['all', 'offline', 'online', 'archived'] as const;
type Filter = (typeof FILTERS)[number];

/** 结算弹窗防重标记的读写守卫：存储被禁（隐私模式/配额）时宁可重弹一次结算，
 *  也不能让扫描 effect 抛错把整个同伴页崩进 ErrorBoundary */
const lsGetFlag = (key: string): boolean => {
  try { return window.localStorage.getItem(key) === '1'; } catch { return false; }
};
const lsSetFlag = (key: string): void => {
  try { window.localStorage.setItem(key, '1'); } catch { /* 存储不可用 */ }
};

export function Cooperation() {
  const channel = useUiChannel(), shell = useShellChannel(), bold = useBoldness();
  const { confidants, counselArchives, getCounselCooldown, hasActiveCounsel, bumpConfidantIntimacy, updateConfidant, battleState, patchBattleState, settings, updateSettings } = useAppStore(useShallow(s => ({ confidants: s.confidants, counselArchives: s.counselArchives, getCounselCooldown: s.getCounselCooldown, hasActiveCounsel: s.hasActiveCounsel, bumpConfidantIntimacy: s.bumpConfidantIntimacy, updateConfidant: s.updateConfidant, battleState: s.battleState, patchBattleState: s.patchBattleState, settings: s.settings, updateSettings: s.updateSettings })));
  // P9 专辑墙：视图偏好持久记忆（PRD §5.3），默认墙
  const viewMode = settings.confidantViewMode ?? 'wall';
  const cloudUser = useCloudStore(s => s.cloudUser);
  const unreadCount = useCloudSocialStore(s => s.unreadCount);
  const linkedFriendships = useCloudSocialStore(s => s.friendships);
  const todayPrayers = useCloudSocialStore(s => s.todayPrayers);
  const addTodayPrayer = useCloudSocialStore(s => s.addTodayPrayer);
  const materializeBlockers = useCloudSocialStore(s => s.materializeBlockers);
  const coopShadows = useCloudSocialStore(s => s.coopShadows);
  const [shadowBattle, setShadowBattle] = useState<{ shadow: CoopShadow; partnerName: string } | null>(null);
  const [shadowVictory, setShadowVictory] = useState<CoopShadow | null>(null);
  const live = usePageLive();
  const [filter, setFilter] = useState<Filter>('all');
  // 离开就翻回「全部」：留在「归档」上的话，回来会以为同伴没了
  usePageShown(() => () => setFilter('all'));
  const [createOpen, setCreateOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  /**
   * ✧ 菜单触发按钮上的红点。两处修过（用户上报"有未读却不亮"）：
   *
   * ① 数的是 **importantUnreadCount** 而不是全量 unreadCount——
   *    祈愿是每天都来的日常问候，让它点亮红点等于红点常亮、红点失效。
   *    按设计口径：好友申请 / COOP / 羁绊之影 / 共享事件这些"关系相关"的才催人，祈愿不催。
   *
   * ② ack 记的是**当时的未读数**，不是一个布尔闩。
   *    旧写法是 `menuDotAck` 布尔 + "只有未读数比历史峰值更高才复燃"：
   *    有 3 条未读 → 打开菜单（ack=true，灭）→ 在别处读掉 1 条 → 未读变 2 →
   *    `2 > 3` 不成立 → **ack 永远不解除，剩下的 2 条再也点不亮**，除非涨过 3。
   *    现在只要"当前重要未读 ≠ 上次确认时的数"，红点就该亮。
   */
  const importantUnread = useCloudSocialStore(s => s.importantUnreadCount);
  const [ackedAt, setAckedAt] = useState<number | null>(null);
  const showMenuTriggerDot = importantUnread > 0 && ackedAt !== importantUnread;
  const [infoOpen, setInfoOpen] = useState(false);
  const [counselOpen, setCounselOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [addOnlineOpen, setAddOnlineOpen] = useState(false);
  const [profileCard, setProfileCard] = useState<{ profile: CloudProfile; friendship: Friendship } | null>(null);
  const [prayerEffect, setPrayerEffect] = useState<{ kind: 'sent' | 'reciprocal'; name: string; seq: number } | null>(null);
  const [prayerInFlight, setPrayerInFlight] = useState<string | null>(null);
  const [coopProposeTarget, setCoopProposeTarget] = useState<CloudProfile | null>(null);
  /** 未缔结好友的自裁卡面（db.onlineCardFaces，按对方云端 id 索引；本地专属不上云） */
  const [friendFaces, setFriendFaces] = useState<Record<string, string>>({});
  /** 正在裁切卡面的好友 + 已 fetch 成 File 的原图 */
  const [friendCrop, setFriendCrop] = useState<{ userId: string; name: string; file: File; sourceUrl?: string } | null>(null);
  const [coopAcceptBond, setCoopAcceptBond] = useState<CoopBond | null>(null);

  // 羁绊之影胜利 / 撤退弹窗触发：
  //   - 终结者：战斗面板里 onVictory 回调已触发
  //   - 非终结者（对方终结）：loadSocial 后 settleFinishedShadows 写了 Confidant.coopMemorials，
  //     这里扫 confidants 看有没有"新"的 memorial，弹一次对应的结算屏。
  //
  // 已弹过的用 localStorage 持久化 shadowId，避免重进同伴页重复弹。
  //
  // 时效闸（用户上报「shadow retreated 弹窗重复弹出多次」的正主）：
  // localStorage 标记是**按设备**的——换浏览器/清存储/新装设备后全部失效，而云端的
  // 历史 defeated/retreated 影一直都在。旧逻辑会把每一只历史影都当"新结局"排队弹，
  // 关一个弹下一个，观感就是同一个弹窗连环轰炸；每次同步拉回更多历史就再来一轮。
  // 现在：结局时间超过 3 天的一律**静默盖章**（同一轮全部标完，不弹）；只有新鲜的
  // 结局才弹，且一次只弹一个。
  useEffect(() => {
    if (shadowVictory || shadowBattle) return; // 当前已有一个弹窗在显示，让它先收掉
    if (typeof window === 'undefined') return;
    // 不在屏上的时候不认领：否则同步恰好这时落地，结算屏标成「已弹」，用户却一次也没看到。回到这一页再来扫一遍
    if (!live || useAppStore.getState().currentPage !== 'cooperation') return;
    const FRESH_MS = 3 * 86400_000;
    const now = Date.now();
    for (const s of coopShadows) {
      if (s.status !== 'defeated' && s.status !== 'retreated') continue;
      const key = `velvet_coop_victory_shown_${s.id}`;
      if (lsGetFlag(key)) continue;

      // 结局时间：击败用 defeatedAt，撤退用 expiresAt（撤退=到期未破）
      const finishedAt = (s.status === 'defeated' ? s.defeatedAt : s.expiresAt)?.getTime() ?? 0;
      if (now - finishedAt > FRESH_MS) {
        lsSetFlag(key); // 陈年旧账：静默盖章，继续扫下一只
        continue;
      }

      // 找到对应的 Confidant + 确认 memorial 已落到本地（奖励已发放）
      const me = cloudUser?.id as string | undefined;
      if (!me) continue;
      const partnerId = s.userAId === me ? s.userBId : s.userAId;
      const confidant = confidants.find(
        c => c.source === 'online' && c.linkedCloudUserId === partnerId,
      );
      if (!confidant) continue;
      // 撤退的影：我没识破 = 没参战，不弹（也没有奖励）；盖章免得每次进页都扫到
      if (s.status === 'retreated' && !((s.userAId === me) ? s.identifiedByA : s.identifiedByB)) {
        lsSetFlag(key);
        continue;
      }
      const hasMemorial = (confidant.coopMemorials ?? []).some(m =>
        s.status === 'defeated'
          ? m.shadowId === s.shadowId && m.defeatedAt === (s.defeatedAt?.toISOString() ?? '')
          : m.shadowId === `retreat-${s.id}`,
      );
      if (!hasMemorial) continue;

      // 标记已弹
      lsSetFlag(key);
      setShadowVictory(s);
      break; // 一次只弹一个
    }
  }, [coopShadows, confidants, shadowVictory, shadowBattle, cloudUser, live]);

  const executePrayer = async (profile: CloudProfile): Promise<boolean> => {
    if (!cloudUser || prayerInFlight) return false;
    if (hasPrayedToday(profile.id, todayPrayers)) return false;
    setPrayerInFlight(profile.id);
    // 音效立刻打出，减少点击→反馈延迟
    playSound('/pray.mp3', 0.9);
    try {
      const { prayer, reciprocal } = await sendPrayer(profile.id, todayPrayers);
      addTodayPrayer(prayer);
      const name = profile.nickname || profile.userId || copyText('未命名客人');
      setPrayerEffect({
        kind: reciprocal ? 'reciprocal' : 'sent',
        name,
        seq: Date.now(),
      });

      // 已 COOP 的在线同伴：每日祈愿固定 intimacy +1（互祈不加倍 —— 反射只走 SP）
      const localOnline = confidants.find(
        c => c.source === 'online' && !c.archivedAt && c.linkedCloudUserId === profile.id,
      );
      if (localOnline) {
        try {
          // 连续祈愿天数：第 2 天起接管互动记录的默认文案（用户口径）。
          // 先算再写：streak 依赖 lastPrayerDate，而下面这次 updateConfidant 会覆盖它。
          const todayKey = toLocalDateKey();
          const streak = nextPrayerStreak(localOnline.lastPrayerDate, localOnline.prayerStreak, todayKey);
          await bumpConfidantIntimacy(
            localOnline.id,
            1,
            'conversation',
            prayerNarrative(streak, reciprocal),
          );
          await updateConfidant(localOnline.id, { prayerStreak: streak, lastPrayerDate: todayKey });
        } catch (err) {
          console.warn('[cooperation] bump intimacy on prayer failed', err);
        }
      }

      // 发送方 SP：+2（送出）；若构成互祈再 +1 反射
      if (battleState) {
        const senderGrant = 2 + (reciprocal ? 1 : 0);
        try {
          await patchBattleState(bs => ({ sp: bs.sp + senderGrant, totalSpEarned: bs.totalSpEarned + senderGrant }));
        } catch (err) {
          console.warn('[cooperation] award sender prayer SP failed', err);
        }
      }

      void loadSocial({ force: true });
      return true;
    } catch (err) {
      showLkToast({ text: err instanceof Error ? err.message : copyText('祈愿失败，稍后再试'), ms: 4000 });
      return false;
    } finally {
      setPrayerInFlight(null);
    }
  };

  // 进同伴页时刷一次社交数据（30s 节流由 loadSocial 内部处理）
  useEffect(() => {
    if (!cloudUser || !live) return;
    void loadSocial();
  }, [cloudUser, live]);

  /** 逐个同伴算祈愿状态，牌墙和列表共用。返回 undefined = 不是在线同伴（或者没登录），不显示按钮 */
  const buildPrayer = (c: typeof confidants[number]): PrayState | undefined => {
    const isOnlineActive = !!cloudUser && c.source === 'online' && !c.archivedAt && !!c.linkedCloudUserId;
    if (!isOnlineActive) return undefined;
    const uid = c.linkedCloudUserId!;
    return {
      alreadyPrayed: hasPrayedToday(uid, todayPrayers),
      waitingReciprocity: hasBeenPrayedByToday(uid, todayPrayers) && !hasPrayedToday(uid, todayPrayers),
      pending: prayerInFlight === uid,
      onPray: () => {
        const profile = c.linkedProfile;
        if (!profile) return;
        void executePrayer(profile);
      },
    };
  };

  const visible = useMemo(() => {
    const pickOrder = (a: typeof confidants[number], b: typeof confidants[number]) => {
      // 在线 !archived > 离线 !archived > archived；同组内按创建时间倒序
      const rank = (c: typeof confidants[number]) => {
        if (c.archivedAt) return 2;
        if (c.source === 'online') return 0;
        return 1;
      };
      const ra = rank(a);
      const rb = rank(b);
      if (ra !== rb) return ra - rb;
      return (b.createdAt?.getTime?.() ?? 0) - (a.createdAt?.getTime?.() ?? 0);
    };

    let list: typeof confidants;
    switch (filter) {
      case 'offline':
        list = confidants.filter(c => !c.archivedAt && c.source === 'offline');
        break;
      case 'online':
        list = confidants.filter(c => !c.archivedAt && c.source === 'online');
        break;
      case 'archived':
        list = confidants.filter(c => !!c.archivedAt);
        break;
      default:
        list = confidants.filter(c => !c.archivedAt);
    }
    return [...list].sort(pickOrder);
  }, [confidants, filter]);

  const activeCount = confidants.filter(c => !c.archivedAt).length;
  const remaining = MAJOR_ARCANA_IDS.length - activeCount;

  const cooldown = getCounselCooldown();
  const counselAvailable = !cooldown.locked || hasActiveCounsel();

  // 已 linked 好友里，还没建 COOP 的那些 —— 在"全部" / "在线"顶部做成占位卡片展示
  const onlineFriendCards = useMemo(() => {
    if (!cloudUser) return [];
    const linkedIds = new Set(
      confidants
        .filter(c => c.source === 'online' && !c.archivedAt && c.linkedCloudUserId)
        .map(c => c.linkedCloudUserId as string),
    );
    return linkedFriendships.filter(
      f => f.status === 'linked' && f.otherProfile && !linkedIds.has(f.otherProfile.id),
    );
  }, [linkedFriendships, confidants, cloudUser]);

  const showOnlineFriends = filter === 'all' || filter === 'online';

  // 自裁卡面表：进页面读一次；裁完由 setFriendFaces 就地更新；后台因对方换头像而重裁过（第 35 批）就按版本号重读
  const cardFacesVersion = useCloudSocialStore(s => s.cardFacesVersion);
  useEffect(() => {
    let cancelled = false;
    void getAllOnlineCardFaces().then(m => { if (!cancelled) setFriendFaces(m); });
    return () => { cancelled = true; };
  }, [cardFacesVersion]);

  /** 还没缔结的好友：在牌墙里是一张张牌（用户口径：占位卡横在墙上方太奇怪），在列表里排在最上面 */
  const guests: FriendWallItem[] = useMemo(() => {
    if (!showOnlineFriends) return [];
    return onlineFriendCards.map(f => {
      const profile = f.otherProfile!;
      const prayed = hasPrayedToday(profile.id, todayPrayers);
      const beenPrayedBy = hasBeenPrayedByToday(profile.id, todayPrayers);
      return {
        kind: 'friend' as const,
        id: `friend-${f.id}`,
        profile,
        friendship: f,
        faceDataUrl: friendFaces[profile.id],
        prayer: {
          alreadyPrayed: prayed,
          waitingReciprocity: beenPrayedBy && !prayed,
          pending: prayerInFlight === profile.id,
          onPray: () => { void executePrayer(profile); },
        },
      };
    });
  }, [showOnlineFriends, onlineFriendCards, todayPrayers, friendFaces, prayerInFlight]);

  /**
   * 裁好友卡面 —— 与同伴卡面同一条路径（ConfidantDetailModal.openCardFaceCrop）：
   * 远端 URL 先 fetch 成 blob 再包 File，避免 <img src=远端URL> 污染 canvas 导致
   * toDataURL 抛异常；fetch 不因 4xx/5xx reject，必须自己查 res.ok。
   */
  const openFriendCrop = async (item: FriendWallItem) => {
    // 源图优先用对方当前的头像（第 35 批修：以前先取旧裁切图，对方换了头像「重新裁切」裁的还是旧图）
    const src = item.profile.avatarUrl || item.faceDataUrl;
    const name = item.profile.nickname || item.profile.userId || copyText('未命名客人');
    if (!src) {
      showLkToast({ text: copyText('还没取到 Ta 的头像，稍后再试'), ms: 3000 });
      void loadSocial({ force: true }).catch(() => { /* 静默 */ });
      return;
    }
    try {
      const res = await fetch(src);
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      setFriendCrop({ userId: item.profile.id, name, sourceUrl: item.profile.avatarUrl, file: new File([blob], 'friend-face', { type: blob.type || 'image/jpeg' }) });
    } catch {
      showLkToast({ text: copyText('取不到原图，换个网络再试'), ms: 3000 });
    }
  };

  const wall = viewMode === 'wall', none = visible.length === 0 && guests.length === 0, canAdd = remaining > 0 && filter !== 'archived', max = MAJOR_ARCANA_IDS.length;
  const add = () => setCreateOpen(true), counselOn = hasActiveCounsel();
  const openGuest = (f: FriendWallItem) => setProfileCard({ profile: f.profile, friendship: f.friendship });
  /** 正和这位一起打的羁绊之影 */
  const shadowWith = (c: Confidant) => (c.source === 'online' && c.linkedCloudUserId ? coopShadows.find((s) => s.status === 'active' && (s.userAId === c.linkedCloudUserId || s.userBId === c.linkedCloudUserId)) : undefined);
  const rows = (list: Confidant[], from: number) => list.map((c, k) => {
    const shadow = shadowWith(c);
    return <MateRow key={c.id} c={c} i={from + k} prayer={buildPrayer(c)} shadow={shadow} signedIn={!!cloudUser} onOpen={() => setDetailId(c.id)} onShadow={() => { if (shadow) setShadowBattle({ shadow, partnerName: c.name }); }} />;
  });
  const online = visible.filter((c) => !c.archivedAt && c.source === 'online'), others = visible.filter((c) => c.archivedAt || c.source !== 'online');

  return (
    <P3RPage active={shell === 'p3'}>
    <P5RPage active={channel === 'p5'}>
    <motion.div
      data-pagefade initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}
      className={`mt mt-${channel === 'neutral' ? 'p0' : channel} mx-auto max-w-2xl`} data-still={bold ? undefined : ''}
    >
      {channel === 'p5' && (
        <div aria-hidden className="pointer-events-none absolute -inset-x-4 -top-6 h-[190px]" style={{ zIndex: -1 }}>
          <P5Slab color={P5R.red} seed={231} rot={12} style={{ right: -60, top: -30, width: 250, height: 150 }} />
          <P5Slab color={P5R.redDeep} seed={232} rot={-8} style={{ left: -70, top: 50, width: 180, height: 120 }} />
          <P5Dots className="absolute" style={{ right: 0, top: 0, width: 90, height: 84 }} color="#000000" />
        </div>
      )}
      {/* 页头：标题点一下切到平级的「组织」；右边是占了几张牌、系统菜单 */}
      <header className="mt-hd">
        <BondTitle view="companions" />
        <p className="mt-n" aria-label={`已缔结 ${activeCount} / ${max}`}><b>{activeCount}</b><i>/{max}</i></p>
        <HeadKey
          label={showMenuTriggerDot ? `${t('mate.menu')}（${t('mate.news.n', { n: unreadCount })}）` : t('mate.menu')} dot={showMenuTriggerDot}
          // 打开的这一下记下当时的重要未读数，红点熄掉；之后这个数一变（涨或跌）又会亮
          onTap={() => { setMenuOpen(true); setAckedAt(importantUnread); }}
        ><Mark name="gleam" size={18} /></HeadKey>
      </header>

      {/* 对方已经和你缔结，但这边同一张塔罗被占着 */}
      {materializeBlockers.length > 0 && (
        <PageNote><b>{t('mate.blocked', { n: materializeBlockers.length })}</b><small>{t('mate.blocked.how', { names: materializeBlockers.map((b) => `@${b.otherName}`).join('、') })}</small></PageNote>
      )}

      <div className="mt-bar">
        <PaneTabs label={t('mate.tabs')} value={filter} onPick={setFilter} items={FILTERS.map((id) => ({ id, label: t(`mate.tab.${id}`) }))} />
        <HeadKey label={t(wall ? 'mate.view.list' : 'mate.view.wall')} onTap={() => void updateSettings({ confidantViewMode: wall ? 'list' : 'wall' })}><Mark name={wall ? 'list' : 'cards'} size={18} /></HeadKey>
      </div>

      {none && !(wall && canAdd) ? (
        <MateList><BlankRow text={t(filter === 'archived' ? 'mate.none.archived' : 'mate.none')} action={canAdd ? t('mate.none.go') : undefined} onTap={canAdd ? add : undefined} /></MateList>
      ) : wall ? (
        // 换了筛选就从头翻起
        <ConfidantAlbumWall
          key={filter} confidants={visible} friends={guests} prayerFor={buildPrayer} canCreate={canAdd} firstTime={none}
          onCreate={add} onOpenDetail={setDetailId} onOpenFriend={openGuest} onCropFriend={(f) => { void openFriendCrop(f); }}
        />
      ) : (
        // 换了筛选，整列重新进一次场
        <MateList key={filter}>
          {channel === 'p3' && Number(guests.length > 0) + Number(online.length > 0) + Number(others.length > 0) === 1 && <MateCap word={t('mate.word.list')} />}
          {guests.length > 0 && (online.length > 0 || others.length > 0) && <MateCap word={t('mate.guest.word')}>{t('mate.cap.guest')}</MateCap>}
          {guests.map((f, k) => <GuestRow key={f.id} f={f} i={k} onOpen={() => openGuest(f)} />)}
          {online.length > 0 && (guests.length > 0 || others.length > 0) && <MateCap word={t('mate.word.online')}>{t('mate.tab.online')}</MateCap>}
          {rows(online, guests.length)}
          {others.length > 0 && (guests.length > 0 || online.length > 0) && <MateCap word={t('mate.word.offline')}>{t('mate.tab.offline')}</MateCap>}
          {rows(others, guests.length + online.length)}
        </MateList>
      )}
      {/* 牌墙末尾那张空白牌就是新增，列表里才要这颗 */}
      {canAdd && !wall && !none && <AddFab label={t('mate.new')} word={copyText('缔结')} onTap={add} />}
      <LkToastHost />

      <ActionSheet isOpen={menuOpen} onClose={() => setMenuOpen(false)} title={t('mate.menu')} actions={[
        { label: t('mate.about'), icon: <Mark name="glint" />, onClick: () => setInfoOpen(true) },
        { label: t('mate.counsel'), icon: <Mark name="candle" />, disabled: !counselAvailable, hint: counselOn ? t('mate.counsel.live') : cooldown.locked ? `${t('mate.counsel.wait')} · ${t('mate.counsel.until', { date: cooldown.nextAvailableDate ?? '' })}` : t('mate.counsel.free'), onClick: () => setCounselOpen(true) },
        { label: t('mate.archive'), icon: <Mark name="folder" />, hint: t('mate.archive.n', { n: counselArchives.length }), onClick: () => setArchiveOpen(true) },
        { label: t('mate.news'), icon: <Mark name="bell" />, disabled: !cloudUser, count: unreadCount, hint: !cloudUser ? t('mate.news.login') : unreadCount > 0 ? t('mate.news.n', { n: unreadCount }) : t('mate.news.none'), onClick: () => setNotificationsOpen(true) },
      ]} />
      <SheetModal isOpen={infoOpen} onClose={() => setInfoOpen(false)} title={t('mate.about')}>
        <div className="mt-about"><p>{t('mate.about.lead')}</p><ul>{(['mate.about.a', 'mate.about.b', 'mate.about.c'] as const).map((k) => <li key={k}>{t(k)}</li>)}</ul></div>
      </SheetModal>

      <ConfidantCreateModal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(id) => setDetailId(id)}
        onPickOnline={() => {
          setCreateOpen(false);
          setAddOnlineOpen(true);
        }}
      />
      <ConfidantDetailModal
        isOpen={!!detailId}
        onClose={() => setDetailId(null)}
        confidantId={detailId}
        onViewOnlineProfile={(profile, friendship) => setProfileCard({ profile, friendship })}
        onOpenCoopShadow={(shadow, partnerName) => setShadowBattle({ shadow, partnerName })}
      />
      <CounselChatModal
        isOpen={counselOpen}
        onClose={() => setCounselOpen(false)}
      />
      <CounselArchiveModal
        isOpen={archiveOpen}
        onClose={() => setArchiveOpen(false)}
      />
      <NotificationsPanel
        isOpen={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        onOpenCoopAccept={(bond) => setCoopAcceptBond(bond)}
      />
      <AddOnlineConfidantModal
        isOpen={addOnlineOpen}
        onClose={() => setAddOnlineOpen(false)}
      />
      {/* 好友卡面裁切：与同伴卡面同一个 1:1.6 塔罗比例，落库到 db.onlineCardFaces
          （本地专属，不上云；缔结 COOP 时由 social.ts 搬进新同伴的 cardFaceDataUrl） */}
      <ImageCropDialog
        key="friend-crop"
        isOpen={!!friendCrop}
        file={friendCrop?.file ?? null}
        title={friendCrop ? `裁切 ${friendCrop.name} 的卡面` : '裁切卡面'}
        aspectRatio={1 / 1.6}
        onCancel={() => setFriendCrop(null)}
        onConfirm={async (dataUrl) => {
          const uid = friendCrop?.userId;
          const sourceUrl = friendCrop?.sourceUrl;
          setFriendCrop(null);
          if (!uid) return;
          await setOnlineCardFace(uid, dataUrl, sourceUrl);
          setFriendFaces(prev => ({ ...prev, [uid]: dataUrl }));
        }}
      />

      <OnlineConfidantProfileCard
        isOpen={!!profileCard}
        onClose={() => setProfileCard(null)}
        profile={profileCard?.profile ?? null}
        friendship={profileCard?.friendship ?? null}
        prayerPending={profileCard ? prayerInFlight === profileCard.profile.id : false}
        onPray={() => profileCard ? executePrayer(profileCard.profile) : Promise.resolve(false)}
        onProposeCoop={() => profileCard && setCoopProposeTarget(profileCard.profile)}
        onAcceptCoop={(bond) => setCoopAcceptBond(bond)}
      />

      <CoopProposeModal
        isOpen={!!coopProposeTarget}
        onClose={() => setCoopProposeTarget(null)}
        target={coopProposeTarget}
      />

      <CoopAcceptModal
        isOpen={!!coopAcceptBond}
        onClose={() => setCoopAcceptBond(null)}
        bond={coopAcceptBond}
      />

      <PrayerSentModal data={prayerEffect} onClose={() => setPrayerEffect(null)} />

      {/* 羁绊之影战斗面板 */}
      <CoopShadowBattleModal
        isOpen={!!shadowBattle}
        shadow={shadowBattle?.shadow ?? null}
        partnerName={shadowBattle?.partnerName ?? ''}
        onClose={() => setShadowBattle(null)}
        onVictory={() => {
          const s = shadowBattle?.shadow;
          setShadowBattle(null);
          // 胜利屏：优先用 cloudSocial 中最新的版本（status 已是 defeated）
          if (s) {
            const fresh = useCloudSocialStore.getState().coopShadows.find(x => x.id === s.id) ?? s;
            setShadowVictory(fresh);
            // 同步标记 localStorage，让 "非终结者自动弹" 那个 effect 不会重复弹
            if (typeof window !== 'undefined') {
              lsSetFlag(`velvet_coop_victory_shown_${s.id}`);
            }
          }
          // 触发一次 loadSocial 把奖励从 settleFinishedShadows 流水出来
          void loadSocial({ force: true });
        }}
      />

      {/* 胜利 / 撤退结算屏 */}
      <CoopVictoryScreen
        isOpen={!!shadowVictory}
        shadow={shadowVictory}
        partnerName={shadowVictory
          ? (confidants.find(c => c.source === 'online'
              && c.linkedCloudUserId
              && (shadowVictory.userAId === c.linkedCloudUserId || shadowVictory.userBId === c.linkedCloudUserId))?.name ?? copyText('同伴'))
          : ''
        }
        selfPbId={cloudUser?.id as string | undefined}
        onClose={() => setShadowVictory(null)}
      />
    </motion.div>
    </P5RPage>
    </P3RPage>
  );
}
