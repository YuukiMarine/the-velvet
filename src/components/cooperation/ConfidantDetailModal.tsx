import { useState, useMemo, useEffect, useRef } from 'react';
import { Mark } from '@/ui/Mark';
import { snapshotFile } from '@/utils/imageCrop';
import { useAppStore, toLocalDateKey } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { useCloudSocialStore } from '@/store/cloudSocial';
import { loadSocial } from '@/services/social';
import { TAROT_BY_ID, cardNameOf } from '@/constants/tarot';
import {
  INTIMACY_LABELS,
  MAX_INTIMACY,
  levelBasePoints,
  pointsToNextLevel,
  thresholdsFor,
  buffsForLevel,
  formatBuffDisplay,
} from '@/utils/confidantLevels';
import { useCloudStore } from '@/store/cloud';
import { ConfidantInteractionModal } from '@/components/cooperation/ConfidantInteractionModal';
import { ConfidantStarShiftModal } from '@/components/cooperation/ConfidantStarShiftModal';
import { CounselChatModal } from '@/components/cooperation/CounselChatModal';
import { CoopMemorialPanel } from '@/components/cooperation/CoopMemorialPanel';
import { PactPanelModal, PactQuickLabel } from '@/components/cooperation/PactPanel';
import { RankPlate, RankSkills } from '@/components/cooperation/RankPlate';
import { GoalLine, SwapFaces, swapTagProps, useStatusSwap } from '@/components/profile/PresenceLine';
import { TarotCardSVG } from '@/components/astrology/TarotCardSVG';
import { ImageCropDialog } from '@/components/ImageCropDialog';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SheetModal } from '@/components/SheetModal';
import { ActionSheet, type ActionSheetAction } from '@/components/ActionSheet';
import { Toggle } from '@/components/Toggle';
import { AltButton, Chips, DangerButton, Field, FormError, SheetActions } from '@/ui/dialog/parts';
import { copyTable, copyText, useCopyVersion } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import type { Confidant, ConfidantEvent } from '@/types';
import { eventTextOf } from '@/utils/recordText';

type Tab = 'info' | 'abilities' | 'history';
/** 目标那一行跟着弹窗自己的字色走 */
const INHERIT = { ink: 'inherit', sub: 'inherit', accent: 'inherit' };

interface Props {
  isOpen: boolean;
  onClose: () => void;
  confidantId: string | null;
  /** 点击 @userId 时让父组件打开 OnlineConfidantProfileCard */
  onViewOnlineProfile?: (profile: import('@/types').CloudProfile, friendship: import('@/types').Friendship) => void;
  /** 点击 ⚔️ SHADOW 标签时让父组件打开 CoopShadowBattleModal */
  onOpenCoopShadow?: (shadow: import('@/types').CoopShadow, partnerName: string) => void;
}

const LEVEL_UP_CELEBRATED_PREFIX = 'velvet_confidant_level_celebrated';

/** 放过没放过只记在这台设备上：换了手机、恢复了备份，旧的升级会全部冒出来。太久以前的就只记账，不再放 */
const LEVEL_UP_FRESH_MS = 30 * 864e5;

const levelCelebrationKey = (confidantId: string, level: number) =>
  `${LEVEL_UP_CELEBRATED_PREFIX}_${confidantId}_${level}`;

const parseLevelUpLevel = (event: ConfidantEvent): number | null => {
  if (typeof event.toLevel === 'number' && Number.isFinite(event.toLevel)) return event.toLevel;
  const match = event.narrative?.match(/Lv\.?\s*(\d+)/i);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : null;
};

const wasLevelCelebrated = (confidantId: string, level: number) => {
  try {
    return localStorage.getItem(levelCelebrationKey(confidantId, level)) === '1';
  } catch {
    return false;
  }
};

const markLevelCelebrated = (confidantId: string, level: number) => {
  try {
    localStorage.setItem(levelCelebrationKey(confidantId, level), '1');
  } catch { /* ignore unavailable localStorage */ }
};

const findUncelebratedLevelUps = (confidant: Confidant, events: ConfidantEvent[]) => {
  const seen = new Set<number>();
  return events
    .filter(e => e.confidantId === confidant.id && e.type === 'level_up')
    .map(event => ({ event, level: parseLevelUpLevel(event) }))
    .filter((item): item is { event: ConfidantEvent; level: number } =>
      item.level !== null
      && item.level > 1
      && item.level <= confidant.intimacy
      && !seen.has(item.level)
      && !wasLevelCelebrated(confidant.id, item.level),
    )
    .sort((a, b) => {
      if (a.level !== b.level) return a.level - b.level;
      return new Date(a.event.createdAt).getTime() - new Date(b.event.createdAt).getTime();
    })
    .filter(item => {
      if (seen.has(item.level)) return false;
      seen.add(item.level);
      return true;
    });
};

export function ConfidantDetailModal({
  isOpen,
  onClose,
  confidantId,
  onViewOnlineProfile,
  onOpenCoopShadow,
}: Props) {
  useCopyVersion();
  const {
    settings,
    confidants,
    confidantEvents,
    updateConfidant,
    archiveConfidant,
    unarchiveConfidant,
    deleteConfidant,
  } = useAppStore(useShallow(s => ({ settings: s.settings, confidants: s.confidants, confidantEvents: s.confidantEvents, updateConfidant: s.updateConfidant, archiveConfidant: s.archiveConfidant, unarchiveConfidant: s.unarchiveConfidant, deleteConfidant: s.deleteConfidant })));

  // 关掉时父组件先把 id 清空、删除时这一位先没了：留住最后一次的样子，退场那一下才有东西可播
  const found = useMemo(() => confidants.find(c => c.id === confidantId) || null, [confidants, confidantId]);
  const [kept, setKept] = useState<Confidant | null>(found);
  if (found && found !== kept) setKept(found);
  const confidant = found ?? kept;
  const shownId = confidant?.id;

  const events = useMemo(
    () => confidantEvents.filter(e => e.confidantId === shownId).slice(0, 50),
    [confidantEvents, shownId],
  );

  const coopBonds = useCloudSocialStore(s => s.coopBonds);
  const coopShadows = useCloudSocialStore(s => s.coopShadows);
  const friendships = useCloudSocialStore(s => s.friendships);
  // 删除在线同伴会一并结束和 Ta 还挂着的约定（第 32 批）：确认框里先说一声
  const pacts = useCloudSocialStore(s => s.pacts);
  const cloudUser = useCloudStore(s => s.cloudUser);

  // 在线同伴 + 未登录云端 → 全部编辑类操作都禁用；仅允许查看
  const isLockedOnline = !!confidant && confidant.source === 'online' && !cloudUser;

  // 关联到这位在线同伴的活跃羁绊之影（如果有）
  const activeShadow = useMemo(() => {
    if (!confidant || confidant.source !== 'online' || !confidant.linkedCloudUserId) return null;
    return coopShadows.find(
      s => s.status === 'active'
        && (s.userAId === confidant.linkedCloudUserId || s.userBId === confidant.linkedCloudUserId),
    ) ?? null;
  }, [coopShadows, confidant]);
  // 关联到这位在线同伴的 bond（如果有）
  const relatedBond = useMemo(() => {
    if (!confidant || confidant.source !== 'online' || !confidant.linkedCloudUserId) return null;
    return coopBonds.find(
      b => b.status === 'linked'
        && (b.userAId === confidant.linkedCloudUserId || b.userBId === confidant.linkedCloudUserId),
    ) ?? null;
  }, [coopBonds, confidant]);

  // 关联的 friendship（用于打开 GUEST PROFILE 面板）
  const relatedFriendship = useMemo(() => {
    if (!confidant || confidant.source !== 'online' || !confidant.linkedCloudUserId) return null;
    return friendships.find(
      f => f.status === 'linked'
        && (f.userAId === confidant.linkedCloudUserId || f.userBId === confidant.linkedCloudUserId),
    ) ?? null;
  }, [friendships, confidant]);

  const handleOpenProfileCard = () => {
    if (!confidant?.linkedProfile || !relatedFriendship || !onViewOnlineProfile) return;
    onViewOnlineProfile(confidant.linkedProfile, relatedFriendship);
  };

  // 在线 COOP：判定我和对方是否都开了"逆流"
  const otherSideDecay = useMemo(() => {
    if (!relatedBond || !confidant?.linkedCloudUserId) return null;
    const otherIsA = relatedBond.userAId === confidant.linkedCloudUserId;
    return otherIsA ? (relatedBond.decayA === true) : (relatedBond.decayB === true);
  }, [relatedBond, confidant]);

  const [tab, setTab] = useState<Tab>('info');
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [interactionOpen, setInteractionOpen] = useState(false);
  const [starShiftOpen, setStarShiftOpen] = useState(false);
  const [starShiftMode, setStarShiftMode] = useState<'celebrate' | 'shift'>('celebrate');
  /** 这次祝贺从哪一级算起（一口气升了几级，也只放一遍） */
  const [rankFrom, setRankFrom] = useState<number | undefined>(undefined);
  const [counselOpen, setCounselOpen] = useState(false);
  const [memorialOpen, setMemorialOpen] = useState(false);
  // 一起进步（v2.7.0.6）：在线同伴详情页的快捷入口弹窗
  const [pactOpen, setPactOpen] = useState(false);
  // 「Lv · 称号」与名片状态共用一枚（第 6 项）
  const lvSwap = useStatusSwap(confidant?.source === 'online' ? confidant.linkedProfile?.status : undefined);
  const [expandedEventId, setExpandedEventId] = useState<string | null>(null);
  const [avatarMenuOpen, setAvatarMenuOpen] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [avatarErr, setAvatarErr] = useState<string | null>(null);
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [pendingCardFaceFile, setPendingCardFaceFile] = useState<File | null>(null);
  // 远端头像要先 fetch 成 blob，慢网下有肉眼可见的等待——按钮得说话，否则又是"点了没反应"
  const [cardFaceLoading, setCardFaceLoading] = useState(false);
  // 上传完问一句：要不要把塔罗的「卡面」也换成这张图
  const [askCardFace, setAskCardFace] = useState(false);
  const avatarFileInputRef = useRef<HTMLInputElement>(null);

  // 切换到另一个同伴 / 重开弹窗时，重置所有临时 UI 状态，避免残留
  useEffect(() => {
    if (!isOpen) return;
    setTab('info');
    setDeleteConfirmOpen(false);
    setExpandedEventId(null);
    setAvatarMenuOpen(false);
    setAvatarErr(null);
    setCounselOpen(false);
  }, [isOpen, confidantId]);

  // 以 level_up 事件为事实来源：首次达到某等级后，打开详情时补弹升级祝贺。
  useEffect(() => {
    if (!isOpen || !confidant || starShiftOpen) return;
    const pendingLevelUps = findUncelebratedLevelUps(confidant, confidantEvents);
    pendingLevelUps.forEach(item => markLevelCelebrated(confidant.id, item.level));
    const fresh = pendingLevelUps.filter(item => !(Date.now() - new Date(item.event.createdAt).getTime() > LEVEL_UP_FRESH_MS));
    if (fresh.length === 0) return;
    setRankFrom(fresh[0].level - 1);
    setStarShiftMode('celebrate');
    setStarShiftOpen(true);
  }, [isOpen, confidant, confidantEvents, starShiftOpen]);

  if (!confidant) return null;

  const card = TAROT_BY_ID[confidant.arcanaId];
  const isReversed = confidant.orientation === 'reversed';

  const isMax = confidant.intimacy >= MAX_INTIMACY;
  // 在线同伴与本地同伴的阈值曲线不同（v2.7.0.6），见 utils/confidantLevels.thresholdsFor
  const th = thresholdsFor(confidant);
  const base = levelBasePoints(confidant.intimacy, th);
  const next = isMax ? null : th[confidant.intimacy + 1];
  const pct = isMax ? 100 : Math.max(0, Math.min(100, ((confidant.intimacyPoints - base) / ((next ?? 100) - base)) * 100));
  const toNext = pointsToNextLevel(confidant.intimacyPoints, th);

  const interactedToday = confidant.lastInteractionDate === toLocalDateKey();

  const toggleDecay = async () => {
    const next = !confidant.decayEnabled;
    await updateConfidant(confidant.id, { decayEnabled: next });
    // 在线 COOP：把我这一侧的偏好同步到 PB bond，让对方也能感知
    if (confidant.source === 'online' && confidant.linkedCloudUserId) {
      try {
        const { useCloudSocialStore } = await import('@/store/cloudSocial');
        const { setCoopDecayPreference } = await import('@/services/coopBonds');
        const bond = useCloudSocialStore.getState().coopBonds.find(
          b => b.status === 'linked'
            && (b.userAId === confidant.linkedCloudUserId || b.userBId === confidant.linkedCloudUserId),
        );
        if (bond) {
          const updated = await setCoopDecayPreference(bond.id, next);
          useCloudSocialStore.getState().updateCoopBond(bond.id, updated);
        }
      } catch (err) {
        console.warn('[confidant-detail] sync coop decay preference failed', err);
      }
    }
  };

  const handleArchive = async () => {
    if (confidant.archivedAt) {
      await unarchiveConfidant(confidant.id);
    } else {
      await archiveConfidant(confidant.id);
    }
  };

  const handleDelete = async () => {
    await deleteConfidant(confidant.id);
    setDeleteConfirmOpen(false);
    onClose();
  };

  const handleAvatarFilePick: React.ChangeEventHandler<HTMLInputElement> = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\//.test(file.type)) {
      setAvatarErr('请选择图片');
      setTimeout(() => setAvatarErr(null), 2200);
      e.target.value = '';
      return;
    }
    // 先拷进内存再清空文件框（第 22 批，同头像）
    void snapshotFile(file).then(setPendingAvatarFile).catch((err: Error) => { setAvatarErr(err.message); setTimeout(() => setAvatarErr(null), 4000); });
    setAvatarMenuOpen(false);
    e.target.value = '';
  };

  const handleAvatarCropConfirm = async (dataUrl: string) => {
    setPendingAvatarFile(null);
    setAvatarUploading(true);
    try {
      await updateConfidant(confidant.id, { customAvatarDataUrl: dataUrl });
      // 换头像本质上就是「换卡面」：问一句是否同步，同步后羁绊墙 / 卡片 / 详情全部用这张图当牌面
      if (!confidant.avatarAsCardFace) setAskCardFace(true);
    } catch (err) {
      setAvatarErr(err instanceof Error ? err.message : '上传失败');
      setTimeout(() => setAvatarErr(null), 2200);
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleRestoreTarot = async () => {
    setAvatarMenuOpen(false);
    // 恢复塔罗：头像与卡面覆盖一起清掉
    await updateConfidant(confidant.id, { customAvatarDataUrl: undefined, cardFaceDataUrl: undefined, avatarAsCardFace: false });
  };

  /**
   * 卡面裁切 —— 在线同伴的官方头像是 1:1 的，直接当卡面会被上下切掉一大截，
   * 所以切卡面时先让用户自己裁一次（1:1.6 塔罗比例）。
   * 上传的头像本来就是按 1:1.6 裁过的，可以直接用，不再多问一次。
   *
   * 远端 URL 先 fetch 成 blob 再包成 File：ImageCropDialog 走的是 objectURL，
   * 这样 canvas 不会被跨域图污染（直接给 <img src=远端URL> 会 taint、toDataURL 抛异常）。
   *
   * ── 「点了没反应」的根因（用户上报：偶现一次，关掉重开就好了）────────────
   * 原来第一行是 `if (!src) return;` —— **静默返回**。在线同伴的官方头像地址存在
   * confidant.linkedProfile 里，而这份快照是 loadSocial 拉完好友列表之后由
   * syncLinkedProfiles **异步**补写的。刚进页面就点，快照还没落地 → src 为空 →
   * 函数一声不吭地返回，按钮看起来就是死的；等一会儿（或关掉重开，触发下一轮
   * loadSocial）快照到位，同一个按钮又好了——正是用户描述的现象。
   * 现在改成：拿不到就说出来并顺手催一次刷新；另外 fetch 不会因 4xx/5xx 而 reject，
   * 必须自己查 res.ok，否则把一张错误页当图片塞进裁切框。
   */
  const openCardFaceCrop = async () => {
    const src = confidant.customAvatarDataUrl || confidant.linkedProfile?.avatarUrl;
    if (!src) {
      setAvatarErr('还没取到 Ta 的头像，正在重新拉取…稍后再试一次');
      setTimeout(() => setAvatarErr(null), 3000);
      // 催一次社交数据刷新，把 linkedProfile 补上（失败也无所谓，下一轮还会拉）
      void loadSocial({ force: true }).catch(() => { /* 静默 */ });
      return;
    }
    setCardFaceLoading(true);
    try {
      const res = await fetch(src);
      // fetch 只在网络层失败时 reject，404/403 也是 resolve —— 不查 ok 就会把
      // 一张 HTML 错误页当成图片塞进裁切框
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      if (!blob.type.startsWith('image/') && blob.size < 64) throw new Error('不是图片');
      setPendingCardFaceFile(new File([blob], 'card-face', { type: blob.type || 'image/jpeg' }));
    } catch {
      // 取不到原图（离线 / 跨域被拒 / 404）：退回不裁切直接用，至少功能是通的
      await updateConfidant(confidant.id, { avatarAsCardFace: true });
      setAvatarErr('取不到原图，已按默认位置裁切');
      setTimeout(() => setAvatarErr(null), 2600);
    } finally {
      setCardFaceLoading(false);
    }
  };

  const handleCardFaceCropConfirm = async (dataUrl: string) => {
    setPendingCardFaceFile(null);
    // 在线同伴记下裁的是对方哪张头像（第 35 批）：对方换头像后自动按新头像重裁；离线同伴是本地上传，没有来源
    const sourceUrl = confidant.source === 'online' && !confidant.customAvatarDataUrl ? confidant.linkedProfile?.avatarUrl : undefined;
    await updateConfidant(confidant.id, { cardFaceDataUrl: dataUrl, avatarAsCardFace: true, ...(sourceUrl ? { cardFaceSourceUrl: sourceUrl } : {}) });
  };

  const pactPartnerId = confidant.source === 'online' && !confidant.archivedAt ? confidant.linkedCloudUserId : undefined;
  const pactPartnerName = confidant.linkedProfile?.nickname || confidant.linkedProfile?.userId || confidant.name;

  const avatar = confidant.customAvatarDataUrl || confidant.linkedProfile?.avatarUrl;
  // 像位恒显头像（卡面可切塔罗 / 头像，详情页始终是头像）；没自己传过图的在线同伴用对方的官方头像
  const face = avatar
    ? <img src={avatar} alt="" className="h-[147px] w-[92px] object-cover" draggable={false} />
    : card && <TarotCardSVG card={card} orientation={confidant.orientation} width={92} staticCard showOrientationTag={false} />;
  const faceActions: ActionSheetAction[] = [
    { label: copyText(confidant.customAvatarDataUrl ? '更换头像' : '上传头像替换塔罗'), onClick: () => avatarFileInputRef.current?.click() },
    ...(avatar ? [{
      label: copyText(confidant.avatarAsCardFace ? '卡面：头像（点此改回塔罗）' : '卡面：塔罗（点此换成头像）'),
      onClick: () => {
        if (confidant.avatarAsCardFace) { void updateConfidant(confidant.id, { avatarAsCardFace: false }); return; }
        // 上传的头像已经是 1:1.6，直接用；在线的官方头像是 1:1，先让用户裁一次
        if (confidant.customAvatarDataUrl) void updateConfidant(confidant.id, { avatarAsCardFace: true });
        else void openCardFaceCrop();
      },
    }] : []),
    ...(confidant.avatarAsCardFace ? [{ label: copyText('重新裁切卡面'), onClick: () => void openCardFaceCrop() }] : []),
    ...(confidant.customAvatarDataUrl ? [{ label: copyText('取消头像 · 恢复为塔罗牌'), tone: 'danger' as const, onClick: () => void handleRestoreTarot() }] : []),
  ];

  const skills = buffsForLevel(confidant.arcanaId, MAX_INTIMACY, settings.attributeNames, confidant.skillAttribute)
    .map(max => confidant.buffs.find(b => b.id === max.id) ?? { ...max })
    .map(buff => ({ buff, ...formatBuffDisplay(buff, confidant.arcanaId, settings.attributeNames) }));
  const memorials = confidant.coopMemorials?.filter(m => !m.shadowId.startsWith('retreat-')).length ?? 0;
  const decayNote = confidant.source === 'online' && confidant.linkedCloudUserId
    ? confidant.decayEnabled
      ? otherSideDecay ? '双方同意，3 天无互动 −1/天' : '你已开启，等 Ta 同意'
      : otherSideDecay ? '对方已开启，等你同意' : '逆流未开启'
    : '3 天无互动 −1/天';

  return (
    <>
      <SheetModal
        isOpen={isOpen}
        onClose={onClose}
        title={confidant.name}
        ghost="LINK"
        footer={isLockedOnline ? undefined : confidant.archivedAt ? (
          <button type="button" onClick={() => void handleArchive()} className="w-full rounded-xl bg-primary py-3 font-bold text-white">恢复关系</button>
        ) : (
          <SheetActions
            cancel={pactPartnerId ? <PactQuickLabel partnerId={pactPartnerId} /> : '谏言'}
            onCancel={() => (pactPartnerId ? setPactOpen(true) : setCounselOpen(true))}
            ok={isMax ? '已圆满' : interactedToday ? '今日已解读' : '今日互动'}
            onOk={() => setInteractionOpen(true)}
            disabled={isMax || interactedToday}
          />
        )}
      >
        <RankPlate
          arcana={copyText(card?.nameEn ?? 'Arcana')}
          rank={confidant.intimacy}
          max={MAX_INTIMACY}
          label={<span className={lvSwap.preset ? 'cursor-pointer' : ''} {...swapTagProps(lvSwap, `Lv.${confidant.intimacy} · ${INTIMACY_LABELS[confidant.intimacy]}`)}><SwapFaces swap={lvSwap} lv={INTIMACY_LABELS[confidant.intimacy]} /></span>}
          gap={isMax ? null : toNext?.gap ?? 0}
          pct={pct}
          face={face}
          onFace={isLockedOnline ? undefined : () => setAvatarMenuOpen(true)}
          faceLabel="换头像或卡面"
        />
        <input ref={avatarFileInputRef} type="file" accept="image/*" onChange={handleAvatarFilePick} className="hidden" />
        <FormError>{avatarErr}</FormError>
        {(avatarUploading || cardFaceLoading) && <p role="status" className="mt-3 text-[13px] font-bold">{avatarUploading ? '正在存头像…' : '正在取原图…'}</p>}

        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-[14px]">
          {card && <b className="font-black">《{cardNameOf(card)}》{isReversed ? '逆位' : '正位'}</b>}
          {confidant.source === 'online' && (confidant.linkedProfile?.userId && relatedFriendship
            ? <AltButton className="vf-sm" onClick={handleOpenProfileCard}>@{confidant.linkedProfile.userId}</AltButton>
            : <span className="text-[13px] opacity-80">{confidant.linkedCloudUserId ? '在线同伴' : '在线同伴 · 待绑定'}</span>)}
        </div>
        {confidant.source === 'online' && <GoalLine goal={confidant.linkedProfile?.goal} colors={INHERIT} className="mt-2" />}
        {/* 羁绊之影：只有还在的时候出现 */}
        {activeShadow && onOpenCoopShadow && (
          <AltButton className="mt-3 w-full" onClick={() => onOpenCoopShadow(activeShadow, confidant.name)}>
            <Mark inline name="swords" /> 羁绊之影 · {activeShadow.identifiedByA && activeShadow.identifiedByB ? `HP ${Math.round((activeShadow.hpCurrent / activeShadow.hpMax) * 100)}%` : '未识破'}
          </AltButton>
        )}
        {isLockedOnline && <p className="vf-group mt-4 text-[13px] leading-relaxed"><b className="font-black">只读模式 · 未登录云端</b><br />这是一位在线同伴，任何编辑操作都需要登录后才能同步给对方 —— 暂时只能查看，登录后可恢复全部功能。</p>}

        <Chips className="mt-4" label="看哪一页" cols={3} value={tab} onPick={setTab} items={[{ value: 'info', label: '信息' }, { value: 'abilities', label: '能力' }, { value: 'history', label: '历史' }]} />

        {tab === 'info' && (
          <div className="rk-say mt-4 space-y-4 text-[14px] leading-relaxed">
            <Field group label="关系描述"><p className="whitespace-pre-wrap">{confidant.description || '（未填写）'}</p></Field>
            {confidant.aiInterpretation && <Field group label="解读"><p>{confidant.aiInterpretation}</p></Field>}
            {confidant.aiAdvice && <Field group label="未来"><p>{confidant.aiAdvice}</p></Field>}
          </div>
        )}
        {tab === 'abilities' && <div className="mt-4"><RankSkills skills={skills} rank={confidant.intimacy} /></div>}
        {tab === 'history' && (events.length === 0 ? <p className="py-10 text-center text-[14px] opacity-80">还没有记录</p> : (
          <ol className="mt-4 space-y-2.5">
            {events.map(e => {
              const conversation = e.type === 'conversation';
              const main = conversation ? (e.userInput || e.narrative || '（未填写事件）') : eventTextOf(e);
              const reading = conversation && (e.narrative || e.advice);
              const open = expandedEventId === e.id;
              return (
                <li key={e.id} className="vf-msg">
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 text-[12px]">
                      <b className="text-[14px] font-black">{copyText(EVENT_LABELS[e.type] ?? e.type)}</b>
                      <span className="tabular-nums opacity-75">{e.date}</span>
                      {typeof e.delta === 'number' && e.delta !== 0 && <b className="ml-auto text-[15px] font-black tabular-nums">{e.delta > 0 ? `+${e.delta}` : e.delta}</b>}
                    </p>
                    {main && <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed">{main}</p>}
                    {open && reading && (
                      <div className="mt-2.5 space-y-2.5 text-[13px] leading-relaxed">
                        {e.narrative && <p><b className="block font-black">解读</b>{e.narrative}</p>}
                        {e.advice && <p><b className="block font-black">未来</b>{e.advice}</p>}
                      </div>
                    )}
                    {reading && <AltButton className="vf-sm mt-2.5" aria-expanded={open} onClick={() => setExpandedEventId(open ? null : e.id)}>{open ? '收起' : '查看解读'}</AltButton>}
                  </div>
                </li>
              );
            })}
          </ol>
        ))}

        {/* 不常用的都收在最底下 */}
        {!isLockedOnline && (
          <div className="mt-6 space-y-3">
            {!confidant.archivedAt && (
              <>
                <div className="grid grid-cols-2 gap-2.5">
                  {pactPartnerId && <AltButton onClick={() => setCounselOpen(true)}>谏言</AltButton>}
                  {(confidant.starShiftCharges ?? 0) > 0 && <AltButton onClick={() => { setStarShiftMode('shift'); setStarShiftOpen(true); }}>星移 ×{confidant.starShiftCharges}</AltButton>}
                  {memorials > 0 && <AltButton onClick={() => setMemorialOpen(true)}>共战纪念 {memorials}</AltButton>}
                  <AltButton onClick={() => void handleArchive()}>暂时归档</AltButton>
                </div>
                <Field group row label="逆流" hint={decayNote}><Toggle checked={confidant.decayEnabled} onChange={() => void toggleDecay()} aria-label="逆流" /></Field>
              </>
            )}
            {confidant.archivedAt && <p className="text-center text-[13px] leading-relaxed opacity-80">归档后能力暂停生效，但历史记录仍会保留</p>}
            {/* 解除 COOP 契约比删除更明确：会通知对方 */}
            {confidant.source === 'online' && confidant.linkedCloudUserId && !confidant.archivedAt && relatedBond?.status === 'linked' && (
              <SeverCoopButton bondId={relatedBond.id} partnerName={pactPartnerName} onSevered={() => { void archiveConfidant(confidant.id); }} />
            )}
            <DangerButton onClick={() => setDeleteConfirmOpen(true)}>彻底删除</DangerButton>
          </div>
        )}
      </SheetModal>

      {/* 换头像 / 换卡面 */}
      <ActionSheet isOpen={avatarMenuOpen} onClose={() => setAvatarMenuOpen(false)} title="头像和卡面" actions={faceActions} note={<>图片仅保留在本地</>} />
      {/* AI 判断互动弹窗 */}
      <ConfidantInteractionModal
        isOpen={interactionOpen}
        onClose={() => setInteractionOpen(false)}
        confidant={confidant}
      />
      {/* 升级恭喜 + 星移弹窗 */}
      <ConfidantStarShiftModal
        isOpen={starShiftOpen}
        confidant={confidant}
        initialMode={starShiftMode}
        from={rankFrom}
        onClose={() => setStarShiftOpen(false)}
      />

      {/* 换头像 = 换卡面：二选一确认 */}
      <ConfirmDialog
        isOpen={askCardFace}
        tone="default"
        title="同步换成卡面？"
        description="选「同步卡面」会把羁绊墙上这位同伴的整张塔罗牌面换成刚上传的图；选「只当头像」则仅在档案里用它，牌面保持塔罗。之后可随时点头像改回。"
        confirmText="同步卡面"
        cancelText="只当头像"
        onConfirm={() => {
          setAskCardFace(false);
          void updateConfidant(confidant.id, { avatarAsCardFace: true });
        }}
        onCancel={() => setAskCardFace(false)}
      />

      <ImageCropDialog
        isOpen={!!pendingAvatarFile}
        file={pendingAvatarFile}
        title="设置头像"
        aspectRatio={1 / 1.6}
        onCancel={() => setPendingAvatarFile(null)}
        onConfirm={handleAvatarCropConfirm}
      />

      {/* 卡面裁切：在线同伴 1:1 的官方头像铺到 1:1.6 的牌面上要自己挑保留哪一段 */}
      <ImageCropDialog
        isOpen={!!pendingCardFaceFile}
        file={pendingCardFaceFile}
        title="裁切卡面"
        aspectRatio={1 / 1.6}
        onCancel={() => setPendingCardFaceFile(null)}
        onConfirm={handleCardFaceCropConfirm}
      />

      {/* 快捷谏言：预先 @ 这位同伴 */}
      <CounselChatModal
        isOpen={counselOpen}
        onClose={() => setCounselOpen(false)}
        initialMentionId={confidant.id}
      />

      {/* 一起进步（v2.7.0.6）：快捷入口点开的弹窗 */}
      {pactPartnerId && (
        <PactPanelModal
          open={pactOpen}
          onClose={() => setPactOpen(false)}
          partnerId={pactPartnerId}
          partnerName={pactPartnerName}
          isConfidant
        />
      )}

      {/* 共战纪念册 */}
      <CoopMemorialPanel
        isOpen={memorialOpen}
        confidant={confidant}
        onClose={() => setMemorialOpen(false)}
      />

      <ConfirmDialog
        isOpen={deleteConfirmOpen}
        tone="danger"
        title={copyFill('彻底删除 {0}？', confidant.name)}
        description="这位同伴的档案、亲密度、能力解锁将一并被抹去"
        confirmText="确认彻底删除"
        cancelText="再想想"
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteConfirmOpen(false)}
      >
        <ul className="list-disc space-y-1.5 pl-5 text-[13px] leading-relaxed">
          <li>Ta 所占用的塔罗大阿卡纳将被释放，可重新分配给新的同伴</li>
          <li>所有互动记录与星移痕迹也会被清空</li>
          {confidant.source === 'online' && confidant.linkedCloudUserId
            && pacts.some(p => (p.status === 'active' || p.status === 'pending') && (p.fromId === confidant.linkedCloudUserId || p.toId === confidant.linkedCloudUserId)) && (
            <li>你们进行中的「一起进步」约定也会一起结束，任务里的那条会收进归档</li>
          )}
          <li>如果只是暂时不想看见 Ta，建议使用「暂时归档」</li>
        </ul>
      </ConfirmDialog>
    </>
  );
}

/**
 * 在线同伴专属：解除 COOP 契约。
 * 二次确认后调 severCoopBond → bond 在 PB 端 status='severed'，
 * 对方 loadSocial 时 reflectSeveredBonds 会把对方那张本地卡也归档。
 * 本端则在父组件回调里也归档自己的卡。
 */
function SeverCoopButton({
  bondId,
  partnerName,
  onSevered,
}: {
  bondId: string;
  partnerName: string;
  onSevered: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const doSever = async () => {
    setBusy(true);
    setErr(null);
    try {
      const { severCoopBond } = await import('@/services/coopBonds');
      const { useCloudSocialStore } = await import('@/store/cloudSocial');
      const updated = await severCoopBond(bondId);
      useCloudSocialStore.getState().updateCoopBond(bondId, updated);
      setConfirming(false);
      onSevered();
    } catch (e) {
      setErr(e instanceof Error ? e.message : '解除失败');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DangerButton onClick={() => { setErr(null); setConfirming(true); }}>解除 COOP 契约</DangerButton>
      <ConfirmDialog
        isOpen={confirming}
        tone="danger"
        title={copyFill('解除与 {0} 的 COOP 契约？', partnerName)}
        description="解除后，本端的同伴卡会自动归档；对方下次同步时，那边的卡也会归档。24 小时内无法再次缔结 COOP。已积累的羁绊与历史会保留在归档里，再缔结时会放回来。"
        confirmText={busy ? '处理中…' : '确认解除'}
        cancelText="再想想"
        busy={busy}
        onConfirm={() => void doSever()}
        onCancel={() => setConfirming(false)}
      >
        {err && <FormError>{err}</FormError>}
      </ConfirmDialog>
    </>
  );
}

const EVENT_LABELS: Record<string, string> = copyTable({
  created: '初识', intimacy_up: '增进', intimacy_down: '波折', level_up: '升级', buff_unlocked: '解锁能力', conversation: '互动',
  item_used: '战斗援助', archived: '归档', decay: '逆流', bound: '绑定', unbound: '解绑',
});
