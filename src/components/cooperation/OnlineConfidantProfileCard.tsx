/**
 * 在线同伴小名片 —— 从"全部 / 在线" Tab 的占位卡或 Confidant 详情入口打开。
 *
 * 正文在 profile/GuestCard：头像、名字、等级与状态、目标、五项属性、总点数。这里管外壳和能做的事：
 *   - 祈愿（每日一次；双向互祈会额外显示）和 COOP（邀请 / 响应 / 撤回，按 bond 状态走）：放在弹窗底部
 *   - 一起进步：一行，写着今天的约定到哪一步，点开是约定那张弹窗（PactPanelModal）
 *   - 解除好友（二次确认）
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { GuestCard } from '@/components/profile/GuestCard';
import { SheetModal } from '@/components/SheetModal';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { coopCooldownUntil, withdrawCoopProposal } from '@/services/coopBonds';
import { severFriendship } from '@/services/friends';
import { endPactsWith } from '@/services/pactSync';
import {
  hasPrayedToday,
  hasBeenPrayedByToday,
  getNextResetTime,
} from '@/services/prayers';
import { useAppStore } from '@/store';
import { useCloudStore } from '@/store/cloud';
import { useCloudSocialStore } from '@/store/cloudSocial';
import type { CloudProfile, Friendship } from '@/types';
import { DangerButton, Entry, FormError } from '@/ui/dialog/parts';
import { Mark } from '@/ui/Mark';
import { isPactLive } from '@/utils/pactLogic';
import { PactPanelModal } from './PactPanel';
import { usePactStatus } from './PactTag';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  profile: CloudProfile | null;
  friendship: Friendship | null;
  /** 由外层（Cooperation 页）统一驱动：播放音效 + 触发特效层 */
  onPray: () => Promise<boolean>;
  prayerPending: boolean;
  /** 点击"邀请 COOP" —— 由外层打开 CoopProposeModal */
  onProposeCoop: () => void;
  /** 点击"响应对方提议" —— 由外层打开 CoopAcceptModal，bond 从 profile card 内部的 relatedBond 传出 */
  onAcceptCoop: (bond: import('@/types').CoopBond) => void;
}

export function OnlineConfidantProfileCard({
  isOpen, onClose, profile, friendship, onPray, prayerPending,
  onProposeCoop, onAcceptCoop,
}: Props) {
  const todayPrayers = useCloudSocialStore(s => s.todayPrayers);
  const coopBonds = useCloudSocialStore(s => s.coopBonds);
  const updateFriendship = useCloudSocialStore(s => s.updateFriendship);
  const cloudUser = useCloudStore(s => s.cloudUser);
  const battleState = useAppStore(s => s.battleState);
  // 一起进步：这位是不是在线同伴（同一天都完成才涨亲密度）
  const isConfidant = useAppStore(s => !!profile && s.confidants.some(c => c.source === 'online' && !c.archivedAt && c.linkedCloudUserId === profile.id));
  // 本机这位的同伴卡（含归档）：「已缔结 COOP」下面那行告诉用户去哪儿找 Ta（第 32 批）
  const localCardArchived = useAppStore(s => {
    if (!profile) return null;
    const c = s.confidants.find(x => x.source === 'online' && x.linkedCloudUserId === profile.id);
    return c ? !!c.archivedAt : null;
  });
  // 和 Ta 还挂着的约定：解除好友时一并结束，确认框里先说一声
  const hasLivePact = useCloudSocialStore(s => !!profile && s.pacts.some(p => isPactLive(p) && (p.fromId === profile.id || p.toId === profile.id)));

  // 当前与这位的 COOP bond（最多一条活跃）
  const relatedBond = useMemo(() => {
    if (!profile || !cloudUser) return null;
    return coopBonds.find(
      b => (b.userAId === profile.id || b.userBId === profile.id)
        && (b.userAId === cloudUser.id || b.userBId === cloudUser.id),
    ) ?? null;
  }, [coopBonds, profile, cloudUser]);

  const coopStatus: 'none' | 'pending_mine' | 'pending_theirs' | 'linked' | 'cooldown_rejected' | 'cooldown_severed' = useMemo(() => {
    if (!relatedBond) return 'none';
    if (relatedBond.status === 'linked') return 'linked';
    if (relatedBond.status === 'pending') {
      return relatedBond.initiatorId === cloudUser?.id ? 'pending_mine' : 'pending_theirs';
    }
    // 冷却按现在的天数重算（第 32 批：被拒 / 解除都改成 1 天，旧记录里写着的 3 天 / 7 天不再算数）
    if (relatedBond.status === 'rejected') return coopCooldownUntil(relatedBond) ? 'cooldown_rejected' : 'none';
    if (relatedBond.status === 'severed') return coopCooldownUntil(relatedBond) ? 'cooldown_severed' : 'none';
    return 'none';
  }, [relatedBond, cloudUser]);

  // 冷却还剩多久（第 32 批）：以前写死「7 天后可重试」，第 6 天、第 7 天早上看还是「7 天后」，像是卡住了
  const cooldownText = useMemo(() => {
    const until = relatedBond && (coopStatus === 'cooldown_rejected' || coopStatus === 'cooldown_severed') ? coopCooldownUntil(relatedBond) : null;
    return until ? formatCooldownLeft(until) : '';
  }, [coopStatus, relatedBond]);

  // 撤回自己发出的提议（第 32 批）：点「等 Ta 响应」先确认一下
  const updateCoopBond = useCloudSocialStore(s => s.updateCoopBond);
  const [withdrawConfirm, setWithdrawConfirm] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [withdrawError, setWithdrawError] = useState('');
  useEffect(() => { setWithdrawConfirm(false); setWithdrawError(''); }, [isOpen, profile?.id, coopStatus]);
  const handleWithdraw = async () => {
    if (!relatedBond || withdrawing) return;
    setWithdrawing(true);
    setWithdrawError('');
    try {
      const updated = await withdrawCoopProposal(relatedBond.id);
      updateCoopBond(relatedBond.id, updated);
      setWithdrawConfirm(false);
    } catch (err) {
      setWithdrawError(err instanceof Error ? err.message : '撤回失败');
    } finally {
      setWithdrawing(false);
    }
  };

  const [severing, setSevering] = useState(false);
  const [severConfirm, setSeverConfirm] = useState(false);
  const [severError, setSeverError] = useState('');
  // 组件一直挂着：确认窗开着时名片从外面被关掉（比如对方先解除了），不收起来的话，下次打开别人的名片它会自己弹出来
  useEffect(() => { setSeverConfirm(false); setSeverError(''); }, [isOpen, profile?.id]);
  const pactStatus = usePactStatus(friendship && profile ? profile.id : undefined);
  const [pactOpen, setPactOpen] = useState(false);
  useEffect(() => { setPactOpen(false); }, [isOpen, profile?.id]);

  // ── 衍生状态 ───────────────────────────────────────────
  const alreadyPrayed = profile ? hasPrayedToday(profile.id, todayPrayers) : false;
  const beenPrayedByThem = profile ? hasBeenPrayedByToday(profile.id, todayPrayers) : false;
  const resetText = useMemo(() => formatReset(getNextResetTime()), [todayPrayers]);

  // ── 操作 ───────────────────────────────────────────────
  const handlePray = async () => {
    if (!profile || prayerPending || alreadyPrayed) return;
    await onPray();
  };

  const handleSever = async () => {
    if (!friendship || severing) return;
    setSeverError('');
    setSevering(true);
    try {
      const updated = await severFriendship(friendship.id);
      updateFriendship(friendship.id, {
        status: updated.status,
        respondedAt: updated.respondedAt,
        reLinkAfter: updated.reLinkAfter,
      });
      // 解除好友后，和 Ta 还挂着的约定一并结束（第 32 批 · 用户反馈：好友删了，约定待办还在、面板又打不开）
      if (profile) await endPactsWith(profile.id).catch(() => 0);
      setSeverConfirm(false);
      onClose();
    } catch (err) {
      setSeverError(err instanceof Error ? err.message : '解除失败');
    } finally {
      setSevering(false);
    }
  };

  const name = profile?.nickname || profile?.userId || copyText('未命名客人');

  // 底部两个按钮，各自带一行小字。平时祈愿是主按钮；对方发来提议时换成 COOP。
  // 字写成 JSX 不写成字符串：主题包改文案只认 JSX 里的字
  const coopCalls = coopStatus === 'pending_theirs';
  const coop: { label: ReactNode; note: ReactNode; onClick?: () => void } =
    coopStatus === 'linked' ? { label: <>已缔结 COOP</>, note: <>{localCardArchived === true ? '在「归档」里找 Ta' : localCardArchived === false ? '在同伴列表里找 Ta' : '同步后会出现在同伴里'}</> }
    : coopStatus === 'pending_mine' ? { label: <>等 Ta 响应</>, note: <>提议已发出，可以撤回</>, onClick: () => setWithdrawConfirm(true) }
    : coopCalls ? { label: <>响应 COOP</>, note: <>Ta 发来了提议</>, onClick: () => { if (relatedBond) onAcceptCoop(relatedBond); } }
    : coopStatus === 'cooldown_rejected' || coopStatus === 'cooldown_severed' ? { label: <>冷却中</>, note: cooldownText }
    : { label: <>邀请 COOP</>, note: <>缔结在线同伴</>, onClick: onProposeCoop };
  const actionCls = (main: boolean) => `w-full rounded-xl disabled:opacity-50 ${main ? 'bg-primary text-white' : 'bg-gray-100 dark:bg-gray-800'}`;
  const noteCls = 'mb-1 text-center text-xs text-gray-600 dark:text-gray-300';

  return (
    <>
      <SheetModal
        isOpen={isOpen && !!profile} onClose={onClose} title="客人名片" ghost="GUEST"
        footer={
          <div className="flex items-end gap-3">
            <div className="min-w-0 flex-1">
              <p className={noteCls}>{coop.note}</p>
              <button type="button" onClick={coop.onClick} disabled={!coop.onClick} aria-label={coopStatus === 'pending_mine' ? '等 Ta 响应（点这里可以撤回提议）' : undefined} className={actionCls(coopCalls)}>{coop.label}</button>
            </div>
            <div className="min-w-0 flex-1">
              <p className={noteCls}>{!cloudUser ? '登录后可祈愿' : alreadyPrayed ? `${resetText}刷新` : beenPrayedByThem ? 'Ta 已为你祈愿 · 双方各 +2 SP' : '双方各 +2 SP'}</p>
              <button type="button" onClick={() => void handlePray()} disabled={!cloudUser || alreadyPrayed || prayerPending} className={actionCls(!coopCalls)}>
                {prayerPending ? '祈愿中…' : alreadyPrayed ? '今日已祈愿' : '为 Ta 祈愿'}
              </button>
            </div>
          </div>
        }
      >
        {profile && (
          <div className="space-y-4">
            <GuestCard profile={profile} name={name} glow={beenPrayedByThem && !alreadyPrayed} kin={isConfidant ? <>在线同伴</> : friendship ? <>好友</> : <>还不是好友</>}>
              {friendship && <Entry face={<Mark name="pair" size={20} />} text="一起进步" note={pactStatus?.text ?? '还没有约定'} fresh={pactStatus?.tone === 'hot'} side={<Mark name="play" size={13} />} onTap={() => setPactOpen(true)} />}
            </GuestCard>
            {/* SP 归处提示 */}
            {!battleState && <p className="text-balance text-center text-xs leading-relaxed opacity-80">Ta 给你的 SP 会先攒在通知里；开启逆影战场后自动入账。</p>}
            <DangerButton onClick={() => setSeverConfirm(true)} disabled={!friendship}>解除好友关系</DangerButton>
          </div>
        )}
      </SheetModal>

      <ConfirmDialog
        isOpen={isOpen && withdrawConfirm} title="撤回这次提议？" description="撤回后 Ta 那边的邀请就失效了；不算冷却，想好了随时能重新发起。"
        cancelText="不撤" confirmText="撤回" busy={withdrawing} onCancel={() => setWithdrawConfirm(false)} onConfirm={() => void handleWithdraw()}
      >
        <FormError>{withdrawError}</FormError>
      </ConfirmDialog>
      <ConfirmDialog
        isOpen={isOpen && severConfirm} tone="danger" title="解除好友关系？"
        description={hasLivePact ? `确认要与 ${name} 解除好友？\n解除后 3 天内无法再次相互邀请。\n你们进行中的「一起进步」约定也会一起结束。` : `确认要与 ${name} 解除好友？\n解除后 3 天内无法再次相互邀请。`}
        cancelText="再想想" confirmText="确认解除" busy={severing} onCancel={() => { setSeverConfirm(false); setSeverError(''); }} onConfirm={() => void handleSever()}
      >
        <FormError>{severError}</FormError>
      </ConfirmDialog>
      {profile && <PactPanelModal open={isOpen && pactOpen} onClose={() => setPactOpen(false)} partnerId={profile.id} partnerName={name} isConfidant={isConfidant} />}
    </>
  );
}

// ── helpers ─────────────────────────────────────────────

function formatReset(next: Date): string {
  const diff = next.getTime() - Date.now();
  if (diff <= 0) return copyText('凌晨 4 点');
  const h = Math.floor(diff / 3600_000);
  const m = Math.floor((diff % 3600_000) / 60_000);
  if (h > 0) return copyFill('{0} 小时后', h);
  if (m > 0) return copyFill('{0} 分钟后', m);
  return copyText('马上');
}

/** 冷却还剩多久：一天以内写到几点（今天 / 明天 HH:mm 后），更久写「还要 N 天」 */
function formatCooldownLeft(until: Date): string {
  const ms = until.getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return copyText('马上就能再试');
  const hm = `${String(until.getHours()).padStart(2, '0')}:${String(until.getMinutes()).padStart(2, '0')}`;
  if (ms < 86400000) {
    const sameDay = new Date().toDateString() === until.toDateString();
    return copyFill(sameDay ? '今天 {0} 后可重试' : '明天 {0} 后可重试', hm);
  }
  return copyFill('还要 {0} 天 · {1} 后', Math.ceil(ms / 86400000), `${until.getMonth() + 1}/${until.getDate()} ${hm}`);
}
