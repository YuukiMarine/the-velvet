/**
 * 通知面板 —— 展示当前用户的通知列表。
 * 支持：
 *   - 查看好友申请 → 接受 / 拒绝
 *   - 查看其他类型的通知 → 标记已读 / 删除
 *   - 刷新
 */

import { useEffect, useMemo, useRef, useState } from 'react';
import { LocalErrorBoundary } from '@/components/ui/LocalErrorBoundary';
import { SheetModal } from '@/components/SheetModal';
import { Toggle } from '@/components/Toggle';
import { AltButton, Field, SheetActions } from '@/ui/dialog/parts';
import { copyTable, copyText, useCopyVersion } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { useCloudSocialStore } from '@/store/cloudSocial';
import { useCloudStore } from '@/store/cloud';
import {
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification,
} from '@/services/notifications';
import { acceptFriendRequest, rejectFriendRequest } from '@/services/friends';
import { rejectCoopBond } from '@/services/coopBonds';
import { loadSocial } from '@/services/social';
import { pactNoticeKind } from '@/services/coopPacts';
import { answerPact } from '@/services/pactSync';
import { PactAcceptModal, describePactTerms } from './PactModals';
import type { CoopBond, CoopPact, NotificationEntry, PactKind, PactMode } from '@/types';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  /** 点击"响应 COOP 提议"时，把对应 bond 交给外层打开 accept modal */
  onOpenCoopAccept?: (bond: CoopBond) => void;
}

export function NotificationsPanel({ isOpen, onClose, onOpenCoopAccept }: Props) {
  const notifications = useCloudSocialStore(s => s.notifications);
  const unreadCount = useCloudSocialStore(s => s.unreadCount);
  const loading = useCloudSocialStore(s => s.loading);
  const markReadLocal = useCloudSocialStore(s => s.markNotificationRead);
  const removeLocal = useCloudSocialStore(s => s.removeNotification);
  const coopBonds = useCloudSocialStore(s => s.coopBonds);
  const updateCoopBond = useCloudSocialStore(s => s.updateCoopBond);
  const cloudUser = useCloudStore(s => s.cloudUser);
  const pacts = useCloudSocialStore(s => s.pacts);
  // 一起进步：点「查看」打开的那份邀请
  const [pactTarget, setPactTarget] = useState<CoopPact | null>(null);
  const handlePactOpen = async (n: NotificationEntry) => {
    const id = n.payload?.pact_id as string | undefined;
    if (!id) return;
    let p = useCloudSocialStore.getState().pacts.find(x => x.id === id);
    if (!p) { await loadSocial({ force: true }); p = useCloudSocialStore.getState().pacts.find(x => x.id === id); }
    if (p) setPactTarget(p);
  };
  const handlePactDecline = async (n: NotificationEntry) => {
    const id = n.payload?.pact_id as string | undefined;
    if (!id || working) return;
    setWorking(n.id);
    try {
      await answerPact(id, false);
    } catch (err) {
      console.warn('[velvet-pact] decline failed', err);
    } finally {
      setWorking(null);
    }
  };

  const [working, setWorking] = useState<string | null>(null);
  // 是否隐藏"羁绊之影战斗"类通知 —— 持久化到 localStorage，用户切换后保留
  const [hideBattle, setHideBattle] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('velvet_hide_battle_notif') === '1';
    } catch { return false; }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem('velvet_hide_battle_notif', hideBattle ? '1' : '0');
    } catch { /* 存储不可用：本次会话内仍生效，只是不跨 session */ }
  }, [hideBattle]);

  // 多选模式 + 选中集合
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  // 面板关闭时，重置多选状态（避免再次打开仍然停留在多选）
  useEffect(() => {
    if (!isOpen) {
      setSelectionMode(false);
      setSelectedIds(new Set());
    }
  }, [isOpen]);

  const leaveSelection = () => { setSelectionMode(false); setSelectedIds(new Set()); };
  // 多选的时候，返回键 / 点遮罩 / 关闭键都先退出多选，不关面板
  const handleBack = () => { if (selectionMode) leaveSelection(); else onClose(); };

  useEffect(() => {
    if (!isOpen) return;
    // 打开即刷新
    if (cloudUser) void loadSocial({ force: true });
  }, [isOpen, cloudUser]);

  const BATTLE_TYPES = new Set(['coop_shadow_spawned', 'coop_shadow_attacked', 'coop_shadow_defeated', 'coop_shadow_retreated']);
  const filteredNotifications = useMemo(() => {
    if (!hideBattle) return notifications;
    return notifications.filter(n => !BATTLE_TYPES.has(n.type));
  }, [notifications, hideBattle]);

  const battleHiddenCount = useMemo(
    () => notifications.filter(n => BATTLE_TYPES.has(n.type)).length,
    [notifications],
  );

  const grouped = useMemo(() => {
    const unread = filteredNotifications.filter(n => !n.read);
    const read = filteredNotifications.filter(n => n.read);
    return { unread, read };
  }, [filteredNotifications]);

  // markNotificationRead 现在会抛 —— UI 场景下不想打断用户操作，
  // 包一层静默 catch：本地仍然乐观更新，下次 loadSocial 如果 PB 还是 unread 会再显示红点
  const safeMarkRead = async (id: string): Promise<void> => {
    try {
      await markNotificationRead(id);
    } catch (err) {
      console.warn('[velvet-notifications] markRead failed (UI path)', id, err);
    }
  };

  const handleAccept = async (n: NotificationEntry) => {
    const friendshipId = n.payload?.friendship_id as string | undefined;
    if (!friendshipId) return;
    setWorking(n.id);
    try {
      await acceptFriendRequest(friendshipId);
      await safeMarkRead(n.id);
      markReadLocal(n.id);
      // 刷新一次，把 friendship status 更新到 linked
      await loadSocial({ force: true });
    } finally {
      setWorking(null);
    }
  };

  const handleReject = async (n: NotificationEntry) => {
    const friendshipId = n.payload?.friendship_id as string | undefined;
    if (!friendshipId) return;
    setWorking(n.id);
    try {
      await rejectFriendRequest(friendshipId);
      await safeMarkRead(n.id);
      markReadLocal(n.id);
      await loadSocial({ force: true });
    } finally {
      setWorking(null);
    }
  };

  const handleMarkRead = async (n: NotificationEntry) => {
    if (n.read) return;
    await safeMarkRead(n.id);
    markReadLocal(n.id);
  };

  const handleDelete = async (n: NotificationEntry) => {
    setWorking(n.id);
    try {
      await deleteNotification(n.id);
      removeLocal(n.id);
    } finally {
      setWorking(null);
    }
  };

  const handleMarkAllRead = async () => {
    await markAllNotificationsRead(grouped.unread);
    for (const n of grouped.unread) markReadLocal(n.id);
  };

  // 点击"隐藏战斗消息"时：把所有未读的战斗通知一次性标记已读
  // （把红点消除，避免开关打开后用户既看不见也无法清理 unread 计数）
  const handleToggleHideBattle = () => {
    const next = !hideBattle;
    if (next) {
      const unreadBattle = notifications.filter(n => !n.read && BATTLE_TYPES.has(n.type));
      for (const n of unreadBattle) {
        void safeMarkRead(n.id);
        markReadLocal(n.id);
      }
    }
    setHideBattle(next);
  };

  // 多选：长按进入；点击卡片切换；右上角垃圾桶批量删除
  const handleLongPressEnter = (n: NotificationEntry) => {
    setSelectionMode(true);
    setSelectedIds(new Set([n.id]));
  };
  const handleToggleSelect = (n: NotificationEntry) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(n.id)) next.delete(n.id);
      else next.add(n.id);
      return next;
    });
  };
  const handleDeleteSelected = async () => {
    if (selectedIds.size === 0) return;
    const ids = [...selectedIds];
    setWorking('batch-delete');
    try {
      // 并行删除：一条失败不影响其他
      await Promise.all(
        ids.map(async id => {
          try {
            await deleteNotification(id);
            removeLocal(id);
          } catch (err) {
            console.warn('[velvet-notifications] batch delete failed', id, err);
          }
        }),
      );
    } finally {
      setSelectedIds(new Set());
      setSelectionMode(false);
      setWorking(null);
    }
  };

  const handleCoopProposalOpen = async (n: NotificationEntry) => {
    const bondId = n.payload?.coop_bond_id as string | undefined;
    if (!bondId || !onOpenCoopAccept) return;
    // 先 markRead（进入 accept 界面默认视为已看）
    if (!n.read) {
      void safeMarkRead(n.id);
      markReadLocal(n.id);
    }
    const bond = coopBonds.find(b => b.id === bondId);
    if (!bond) {
      // fallback: 本地没有 bond —— 可能数据还没同步，强制刷一次
      await loadSocial({ force: true });
      const refreshed = useCloudSocialStore.getState().coopBonds.find(b => b.id === bondId);
      if (refreshed) onOpenCoopAccept(refreshed);
      return;
    }
    onOpenCoopAccept(bond);
  };

  const handleCoopProposalReject = async (n: NotificationEntry) => {
    const bondId = n.payload?.coop_bond_id as string | undefined;
    if (!bondId) return;
    setWorking(n.id);
    try {
      const updated = await rejectCoopBond(bondId);
      updateCoopBond(bondId, updated);
      await safeMarkRead(n.id);
      markReadLocal(n.id);
      await loadSocial({ force: true });
    } finally {
      setWorking(null);
    }
  };

  const list = (label: string, items: NotificationEntry[]) => items.length > 0 && (
    <section className="space-y-2.5" aria-label={label}>
      <span className="vf-l">{label}</span>
      {items.map(n => (
        <LocalErrorBoundary key={n.id} fallback={<BrokenNotice />}>
          <NotificationItem
            n={n}
            working={working === n.id}
            coopBondStatus={resolveCoopBondStatus(n, coopBonds)}
            selectionMode={selectionMode}
            isSelected={selectedIds.has(n.id)}
            onLongPress={handleLongPressEnter}
            onToggleSelect={handleToggleSelect}
            onAccept={handleAccept}
            onReject={handleReject}
            onCoopOpen={handleCoopProposalOpen}
            onCoopReject={handleCoopProposalReject}
            pactStatus={resolvePactStatus(n, pacts)}
            onPactOpen={n2 => void handlePactOpen(n2)}
            onPactDecline={n2 => void handlePactDecline(n2)}
            onMarkRead={handleMarkRead}
            onDelete={handleDelete}
          />
        </LocalErrorBoundary>
      ))}
    </section>
  );

  return (
    <>
      <SheetModal
        isOpen={isOpen} onClose={handleBack} title="通知" ghost="MAIL" busy={working === 'batch-delete'}
        footer={selectionMode
          ? <SheetActions ok={`删除 ${selectedIds.size} 条`} onOk={handleDeleteSelected} onCancel={leaveSelection} busy={working === 'batch-delete'} disabled={selectedIds.size === 0} danger />
          : undefined}
      >
        <div className="space-y-4">
          {!selectionMode && notifications.length > 0 && (
            <div className="flex min-h-[36px] items-center justify-between gap-3">
              <span className="text-[14px] font-bold text-gray-700 dark:text-gray-200">{unreadCount > 0 ? `${unreadCount} 条未读` : '没有新消息'}</span>
              {grouped.unread.length > 0 && <AltButton className="vf-sm" onClick={handleMarkAllRead}>全部已读</AltButton>}
            </div>
          )}
          {battleHiddenCount > 0 && !selectionMode && (
            <Field label="隐藏战斗消息" hint={`共 ${battleHiddenCount} 条`} group row>
              <Toggle checked={hideBattle} onChange={handleToggleHideBattle} aria-label="隐藏战斗消息" />
            </Field>
          )}
          {loading && notifications.length === 0 && <p className="py-10 text-center text-[14px] text-gray-500 dark:text-gray-400">加载中…</p>}
          {!loading && notifications.length === 0 && (
            <p className="py-14 text-center text-[14px] leading-relaxed text-gray-500 dark:text-gray-400">这里空无一物。<br />好友申请、回应、祈愿都会在这里提醒你。</p>
          )}
          {list('新消息', grouped.unread)}
          {list('已读', grouped.read)}
        </div>
      </SheetModal>
      <PactAcceptModal open={!!pactTarget} onClose={() => setPactTarget(null)} pact={pactTarget ? (pacts.find(p => p.id === pactTarget.id) ?? pactTarget) : null} />
    </>
  );
}

/** 一起进步邀请对应约定的当前状态（没拉到为 null） */
function resolvePactStatus(n: NotificationEntry, pacts: CoopPact[]): CoopPact['status'] | null {
  if (pactNoticeKind(n) !== 'pact_invite') return null;
  const id = n.payload?.pact_id as string | undefined;
  return pacts.find(p => p.id === id)?.status ?? null;
}

// ── 子组件 ─────────────────────────────────────────────

/**
 * 对 coop_proposal 通知，把对应 bond 的最新状态抓出来。
 * 其他类型返回 null。
 * null → 通知不是 coop_proposal 或找不到 bond；其他 → bond 当前 status。
 * 'withdrawn'（第 32 批）：发起人撤回了——bond 记成 expired、带着撤回时间（自然过期不写 respondedAt）。
 */
function resolveCoopBondStatus(n: NotificationEntry, bonds: CoopBond[]): CoopBond['status'] | 'withdrawn' | null {
  if (n.type !== 'coop_proposal') return null;
  const bondId = n.payload?.coop_bond_id as string | undefined;
  if (!bondId) return null;
  const bond = bonds.find(b => b.id === bondId);
  if (bond?.status === 'expired' && bond.respondedAt) return 'withdrawn';
  return bond?.status ?? null;
}

function NotificationItem({
  n,
  working,
  coopBondStatus,
  selectionMode,
  isSelected,
  onLongPress,
  onToggleSelect,
  onAccept,
  onReject,
  onCoopOpen,
  onCoopReject,
  pactStatus,
  onPactOpen,
  onPactDecline,
  onMarkRead,
  onDelete,
}: {
  n: NotificationEntry;
  working: boolean;
  coopBondStatus: CoopBond['status'] | 'withdrawn' | null;
  selectionMode: boolean;
  isSelected: boolean;
  onLongPress: (n: NotificationEntry) => void;
  onToggleSelect: (n: NotificationEntry) => void;
  onAccept: (n: NotificationEntry) => void;
  onReject: (n: NotificationEntry) => void;
  onCoopOpen: (n: NotificationEntry) => void;
  onCoopReject: (n: NotificationEntry) => void;
  pactStatus: CoopPact['status'] | null;
  onPactOpen: (n: NotificationEntry) => void;
  onPactDecline: (n: NotificationEntry) => void;
  onMarkRead: (n: NotificationEntry) => void;
  onDelete: (n: NotificationEntry) => void;
}) {
  useCopyVersion();
  const isPendingFriend = n.type === 'friend_request';
  const isCoopProposal = n.type === 'coop_proposal';
  const coopPending = isCoopProposal && coopBondStatus === 'pending';
  const coopResolved = isCoopProposal && coopBondStatus != null && coopBondStatus !== 'pending';
  const pactKind = pactNoticeKind(n);
  const pactInvitePending = pactKind === 'pact_invite' && pactStatus === 'pending';
  const pactInviteResolved = pactKind === 'pact_invite' && pactStatus != null && pactStatus !== 'pending';
  // 识破借了「降临」的类型、payload.event='identify' 区分（第 6 轮：以前面板不看 event，识破也显示成「降临」）
  const isIdentify = n.type === 'coop_shadow_spawned' && n.payload?.event === 'identify';
  const isAllOut = n.type === 'coop_shadow_attacked' && !!n.payload?.all_out;
  const title = copyText(pactKind ? PACT_TITLES[pactKind] : isIdentify ? '识破了羁绊之影' : isAllOut ? '发动了总攻击' : (TITLE_BY_TYPE[n.type] ?? '系统消息'));
  const fromName = n.fromProfile?.nickname || n.fromProfile?.userId || '陌生人';
  const detail = describePayload(n);
  const timeText = formatRelative(n.createdAt);

  // 长按 480ms 进入多选；被点击的这一条预选中
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const didLongPress = useRef(false);

  const handlePointerDown = () => {
    if (selectionMode) return; // 已在多选态下，长按无额外语义
    didLongPress.current = false;
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = setTimeout(() => {
      didLongPress.current = true;
      try { navigator.vibrate?.(10); } catch { /* noop */ }
      onLongPress(n);
    }, 480);
  };
  const cancelLongPress = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };
  const handleCardClick = (e: React.MouseEvent) => {
    if (didLongPress.current) {
      didLongPress.current = false;
      e.preventDefault();
      return;
    }
    if (selectionMode) {
      e.stopPropagation();
      onToggleSelect(n);
    }
  };

  /** 等你回应的那一对按钮 */
  const ask = (yes: string, onYes: () => void, no: string, onNo: () => void) => (
    <div className="mt-2.5 flex gap-2">
      <button type="button" onClick={onYes} disabled={working} className="vf-sm flex-1 rounded-xl bg-primary text-white disabled:opacity-50">{yes}</button>
      <AltButton className="vf-sm flex-1" onClick={onNo} disabled={working}>{no}</AltButton>
    </div>
  );
  const settled = coopResolved
    ? copyText(coopBondStatus === 'linked' ? '已缔结 COOP' : coopBondStatus === 'rejected' ? '已拒绝' : coopBondStatus === 'severed' ? '这段 COOP 已解除' : coopBondStatus === 'expired' ? '提议已过期' : coopBondStatus === 'withdrawn' ? '对方撤回了提议' : '提议已失效')
    : pactInviteResolved
      ? copyText(pactStatus === 'active' || pactStatus === 'finished' ? '已接受这份约定' : pactStatus === 'declined' ? '已婉拒' : pactStatus === 'expired' ? '邀请已过期' : '邀请已撤回')
      : null;

  return (
    <article
      role={selectionMode ? 'checkbox' : undefined} aria-checked={selectionMode ? isSelected : undefined} tabIndex={selectionMode ? 0 : undefined}
      onClick={handleCardClick}
      onKeyDown={(e) => { if (selectionMode && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); onToggleSelect(n); } }}
      onPointerDown={handlePointerDown}
      onPointerUp={cancelLongPress}
      onPointerLeave={cancelLongPress}
      onPointerCancel={cancelLongPress}
      onContextMenu={(e) => { if (!selectionMode) { e.preventDefault(); didLongPress.current = true; onLongPress(n); } }}
      className={`vf-msg ${selectionMode ? 'cursor-pointer' : ''}`} data-new={n.read ? undefined : ''} data-on={isSelected || undefined}
    >
      <span className="vf-face">{n.fromProfile?.avatarUrl ? <img src={n.fromProfile.avatarUrl} alt="" /> : (fromName[0] || '?').toUpperCase()}</span>
      <div className="min-w-0 flex-1">
        <header className="flex items-center gap-2">
          {!n.read && <span className="vf-new">NEW</span>}
          <b className="min-w-0 truncate text-[15px] font-black">{title}</b>
          <time className="ml-auto shrink-0 text-[12px] opacity-70">{timeText}</time>
        </header>
        <p className="mt-1 text-[13.5px] leading-relaxed"><b>{fromName}</b> {detail}</p>

        {!selectionMode && isPendingFriend && !n.read && ask(copyText(working ? '处理中…' : '接受'), () => onAccept(n), copyText('拒绝'), () => onReject(n))}
        {!selectionMode && coopPending && ask(copyText('看看提议'), () => onCoopOpen(n), copyText('拒绝'), () => onCoopReject(n))}
        {!selectionMode && pactInvitePending && ask(copyText('看看约定'), () => onPactOpen(n), copyText('婉拒'), () => onPactDecline(n))}
        {settled && <p className="mt-1 text-[12.5px] font-bold opacity-75">{settled}</p>}

        {!selectionMode && (n.read || (!isPendingFriend && !isCoopProposal && !pactInvitePending)) && (
          <div className="-mb-1.5 mt-0.5 flex justify-end gap-4 text-[12.5px] font-bold">
            {!n.read && <button type="button" className="min-h-[36px] opacity-85" onClick={() => onMarkRead(n)}>标为已读</button>}
            <button type="button" className="min-h-[36px] opacity-70" onClick={() => onDelete(n)} disabled={working}>删除</button>
          </div>
        )}
      </div>
    </article>
  );
}

// ── 辅助 ─────────────────────────────────────────────

const TITLE_BY_TYPE: Record<string, string> = copyTable({
  friend_request: '好友申请',
  friend_accepted: '接受了你的申请',
  friend_rejected: '拒绝了你的申请',
  prayer_received: '为你祈愿',
  prayer_reciprocal: '愿望之光交汇',
  coop_proposal: 'COOP 关系提议',
  coop_accepted: '接受了 COOP 提议',
  coop_rejected: '拒绝了 COOP 提议',
  coop_severed: '解除了 COOP 关系',
  event_logged: '在共享事件里写了一笔',
  coop_event_logged: '在 COOP 历史里记下了一笔',
  coop_shadow_spawned: '羁绊之影降临',
  coop_shadow_attacked: '对羁绊之影出手了',
  coop_shadow_defeated: '共同封印了羁绊之影',
  coop_shadow_retreated: '羁绊之影已撤退',
  system: '系统消息',
});

/** 一起进步的消息标题 */
const PACT_TITLES: Record<string, string> = copyTable({
  pact_invite: '邀请你一起进步',
  pact_accepted: '接受了一起进步',
  pact_declined: '婉拒了一起进步',
  pact_nudge: '催你了',
  pact_ended: '结束了一起进步',
});

/** 一条通知的载荷坏到渲染都抛错（别人写来的数据）：只换成一行提示，长按多选照样能删 */
function BrokenNotice() {
  return <p className="px-1 py-2 text-[13px] text-gray-500 dark:text-gray-400">这条通知的内容有问题，先跳过了（长按可以删）。</p>;
}

function describePayload(n: NotificationEntry): string {
  const pk = pactNoticeKind(n);
  if (pk) {
    const t = ((n.payload?.title as string | undefined) || '').trim();
    const quoted = t ? `「${t.slice(0, 30)}」` : copyText('约定');
    if (pk === 'pact_invite') {
      const terms = describePactTerms({
        kind: (n.payload?.pact_kind === 'once' ? 'once' : 'daily') as PactKind,
        mode: (n.payload?.mode === 'different' ? 'different' : 'same') as PactMode,
        days: typeof n.payload?.days === 'number' ? (n.payload.days as number) : 0,
        deadline: (n.payload?.deadline as string | undefined) || undefined,
      });
      const msg = ((n.payload?.message as string | undefined) || '').trim();
      return copyFill('想和你一起：{0}（{1}）{2}', quoted, terms, msg ? ` 「${msg.slice(0, 40)}」` : '');
    }
    if (pk === 'pact_accepted') return copyFill('接受了{0}，这件事已经放进你的今日任务。', quoted);
    if (pk === 'pact_declined') return copyFill('这次没接受{0}。', quoted);
    if (pk === 'pact_nudge') return copyFill('{0}今天还没完成，Ta 在等你。', quoted);
    return copyFill('{0}的约定结束了。', quoted);
  }
  if (n.type === 'friend_request') {
    const msg = (n.payload?.message as string | undefined)?.trim();
    return msg ? copyFill('想加你为好友：「{0}」', msg.slice(0, 60)) : copyText('想加你为好友。');
  }
  if (n.type === 'friend_accepted') return copyText('通过了好友申请，可以在同伴列表里看到对方了。');
  if (n.type === 'friend_rejected') return copyText('这次没接受；1 天后可再试。');
  if (n.type === 'prayer_received') return copyText(n.read ? '送来了 2 点 SP（已入账）。' : '送来了 2 点 SP，待入账。');
  if (n.type === 'prayer_reciprocal') return copyText('今天你们互相祈愿了，愿望之光反射回你。');
  if (n.type === 'coop_proposal') {
    const msg = (n.payload?.message as string | undefined)?.trim();
    return msg ? copyFill('想与你缔结 COOP：「{0}」', msg.slice(0, 60)) : copyText('想与你缔结 COOP 关系。');
  }
  if (n.type === 'coop_accepted') return copyText('接受了你的 COOP 提议，在同伴列表里看 Ta。');
  if (n.type === 'coop_rejected') return copyText('这次没接受你的 COOP 提议；1 天后可再试。');
  if (n.type === 'coop_severed') return copyText('解除了 COOP 关系。');
  if (n.type === 'event_logged') return copyText('在你们之间写了一笔。');
  if (n.type === 'coop_event_logged') {
    const narrative = (n.payload?.narrative as string | undefined)?.trim();
    return narrative ? copyFill('在历史里记下：「{0}」', narrative.slice(0, 60)) : copyText('在 COOP 历史里记下了一笔（已同步到你这边）。');
  }
  if (n.type === 'coop_shadow_spawned') {
    if (n.payload?.event === 'identify') return copyText('Ta 已经识破了那只影，你也识破之后，战斗就开始。');
    return copyText('一只羁绊之影降临了。10 天之内，每晚 18:00 到次日 07:00 可以挑战它。');
  }
  if (n.type === 'coop_shadow_attacked') {
    if (n.payload?.all_out) {
      const dmg = typeof n.payload?.damage === 'number' ? (n.payload.damage as number) : null;
      const hpLeft = typeof n.payload?.hp_remaining === 'number' ? (n.payload.hp_remaining as number) : null;
      return [copyText('发动了总攻击'), dmg !== null ? copyFill('造成 {0} 伤害', dmg) : null, hpLeft !== null ? copyFill('Boss 剩余 HP {0}', hpLeft) : null].filter(Boolean).join(' · ');
    }
    const persona = (n.payload?.persona_name as string | undefined)?.trim();
    const skill = (n.payload?.skill_name as string | undefined)?.trim();
    const dmg = typeof n.payload?.damage === 'number' ? (n.payload.damage as number) : null;
    const resonance = Boolean(n.payload?.resonance_bonus);
    const weakness = Boolean(n.payload?.weakness_bonus);
    const hpLeft = typeof n.payload?.hp_remaining === 'number' ? (n.payload.hp_remaining as number) : null;
    const badges = [resonance && copyText('共鸣'), weakness && copyText('弱点')].filter(Boolean).join(' · ');
    const bits = [
      persona && skill ? copyFill('使用 {0} · {1}', persona, skill) : null,
      dmg !== null ? copyFill('造成 {0} 伤害', dmg) : null,
      badges ? `(${badges})` : null,
      hpLeft !== null ? copyFill('Boss 剩余 HP {0}', hpLeft) : null,
    ].filter(Boolean).join(' · ');
    return bits || copyText('对羁绊之影出手了。');
  }
  if (n.type === 'coop_shadow_defeated') {
    return copyText('一起封印了这只影。图章在「同伴」卡片的「共战纪念」里。');
  }
  if (n.type === 'coop_shadow_retreated') {
    return copyText('羁绊之影在 10 天的期限后悄然离去。下次月相之夜再会。');
  }
  return '';
}

function formatRelative(d: Date): string {
  const diff = Date.now() - d.getTime();
  if (diff < 60_000) return copyText('刚刚');
  if (diff < 3600_000) return copyFill('{0} 分钟前', Math.floor(diff / 60_000));
  if (diff < 86400_000) return copyFill('{0} 小时前', Math.floor(diff / 3600_000));
  if (diff < 7 * 86400_000) return copyFill('{0} 天前', Math.floor(diff / 86400_000));
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
