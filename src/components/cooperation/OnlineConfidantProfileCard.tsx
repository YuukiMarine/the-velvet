/**
 * 在线同伴小名片 —— 从"全部 / 在线" Tab 的占位卡或 Confidant 详情入口打开。
 *
 * 展示：
 *   - 昵称 / UserID / 头像 / 总 LV
 *   - 五维雷达图（使用对方的自定义属性名；缺失退化默认名）
 *   - 最近同步时间
 *
 * 操作：
 *   - 祈愿（每日一次；双向互祈会额外显示）和 COOP（邀请 / 响应 / 撤回，按 bond 状态走）：放在弹窗底部
 *   - 解除好友（二次确认）
 *
 * 名片本身是固定的深紫底，不跟频道换；外壳、按钮、确认窗都是标准件。
 */

import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { OnlineStarBadge } from './OnlineStarBadge';
// 雷达图（recharts，400KB 上下）按需分包：只有打开资料卡才下载（第 4 轮）
const ConfidantRadar = lazy(() => import('./ConfidantRadar'));
import { useCloudSocialStore } from '@/store/cloudSocial';
import { useCloudStore } from '@/store/cloud';
import { useAppStore } from '@/store';
import { severFriendship } from '@/services/friends';
import { coopCooldownUntil, withdrawCoopProposal } from '@/services/coopBonds';
import { endPactsWith } from '@/services/pactSync';
import { isPactLive } from '@/utils/pactLogic';
import {
  hasPrayedToday,
  hasBeenPrayedByToday,
  getNextResetTime,
} from '@/services/prayers';
import { getAttributeLevelTitle } from '@/utils/attributeLevelTitles';
import type { AttributeId, CloudProfile, Friendship } from '@/types';
import { GUEST_LV_HARD, GUEST_LV_NORMAL } from '@/utils/levelDifficulty';
import { PactPanel } from './PactPanel';
import { usePactStatus } from './PactTag';
import { GoalLine, PRESENCE_NIGHT, SwapFaces, swapTagProps, useStatusSwap } from '@/components/profile/PresenceLine';
import { SheetModal } from '@/components/SheetModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DangerButton, FormError } from '@/ui/dialog/parts';
import { OverDetail } from './PactModals';

const ATTR_ORDER: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];
const DEFAULT_ATTR_LABELS: Record<AttributeId, string> = {
  knowledge: '知识',
  guts: '胆量',
  dexterity: '灵巧',
  kindness: '温柔',
  charm: '魅力',
};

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
  const [selectedAttr, setSelectedAttr] = useState<AttributeId>('knowledge');
  // 选项卡：五维（默认）/ 一起进步（v2.7.0.6：面板从卡底挪进来，名片不再拉得很长）
  const [tab, setTab] = useState<'attrs' | 'pact'>('attrs');
  useEffect(() => { if (isOpen) setTab('attrs'); }, [isOpen, profile?.id]);
  const pactStatus = usePactStatus(friendship && profile ? profile.id : undefined);
  // LV 与名片状态共用一枚（第 6 项）
  const lvSwap = useStatusSwap(profile?.status);
  // 一起进步那一页至少和五维一样高：切换时下面的按钮不跳
  const attrsRef = useRef<HTMLDivElement>(null);
  const [attrsHeight, setAttrsHeight] = useState(0);
  useLayoutEffect(() => {
    if (tab === 'attrs' && attrsRef.current) setAttrsHeight(attrsRef.current.offsetHeight);
  }, [tab, isOpen, profile]);

  // ── 衍生状态 ───────────────────────────────────────────
  const alreadyPrayed = profile ? hasPrayedToday(profile.id, todayPrayers) : false;
  const beenPrayedByThem = profile ? hasBeenPrayedByToday(profile.id, todayPrayers) : false;
  const resetText = useMemo(() => formatReset(getNextResetTime()), [todayPrayers]);

  const { axes: radarData, domainMax: radarMax } = useMemo(() => buildRadarData(profile), [profile]);
  const levelsSum = useMemo(
    () => ATTR_ORDER.reduce(
      (acc, id) => acc + (profile?.attributeLevels?.[id] ?? 0),
      0,
    ),
    [profile],
  );
  const totalLv = profile?.totalLv ?? levelsSum;
  const selectedLevel = profile?.attributeLevels?.[selectedAttr] ?? 0;
  const selectedName = profile?.attributeNames?.[selectedAttr] || DEFAULT_ATTR_LABELS[selectedAttr];
  const selectedTitle = getAttributeLevelTitle(profile?.attributeLevelTitles, selectedAttr, selectedLevel);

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

  const name = profile?.nickname || profile?.userId || '未命名客人';
  const initial = (profile?.nickname?.[0] || profile?.userId?.[0] || '?').toUpperCase();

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
          <div className="space-y-3">
            <OverDetail />
            <div
              className="overflow-hidden rounded-3xl"
              style={{
                background: 'linear-gradient(180deg, #1c1b3a 0%, #0e0e25 100%)',
                border: '1px solid rgba(196,181,253,0.22)',
                boxShadow: '0 12px 30px rgba(0,0,0,0.35), 0 0 30px rgb(var(--color-battle-rgb) / 0.22)',
              }}
            >
              <div className="px-4 pb-4 pt-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/10 bg-indigo-500/20 text-2xl font-black text-indigo-200">
                    {profile.avatarUrl ? <img src={profile.avatarUrl} alt="" className="h-full w-full object-cover" draggable={false} /> : initial}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-1.5 text-lg font-serif" style={{ color: '#f5e6ff' }}>
                      <OnlineStarBadge glow={beenPrayedByThem && !alreadyPrayed} ink="#c9a6ff" size={13} />
                      {/* 同 ConfidantCard：行内 overflow:hidden 会按字体内容区裁掉字的下沿 */}
                      <span className="block truncate">{name}</span>
                    </div>
                    <div className="truncate text-xs" style={{ color: '#a89dc0' }}>@{profile.userId ?? '—'}</div>
                    <div className="mt-1.5 flex items-center gap-2 text-xs">
                      <span
                        className="rounded-full px-2 py-0.5 font-bold tracking-wider"
                        style={{ background: 'rgba(16,185,129,0.15)', color: '#6ee7b7', border: '1px solid rgba(16,185,129,0.35)' }}
                      >
                        ONLINE
                      </span>
                      {/* 困难档的人，等级在别人眼里也是红的（R19）。
                          对方档位靠 CloudProfile.levelDifficulty 带过来；拿不到就按普通显示。 */}
                      <span
                        className={`tabular-nums font-bold ${lvSwap.preset ? 'cursor-pointer' : ''}`}
                        style={{ color: profile.levelDifficulty === 'hard' ? GUEST_LV_HARD : GUEST_LV_NORMAL }}
                        {...swapTagProps(lvSwap, `LV ${totalLv}`)}
                      >
                        <SwapFaces swap={lvSwap} lv={<>LV {totalLv}</>} />
                      </span>
                    </div>
                  </div>
                </div>
                {/* 名片目标（v2.7.0.6 第 6 项） */}
                {profile.goal && (
                  <div className="mt-3 rounded-xl px-3 py-2" style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(196,181,253,0.18)' }}>
                    <GoalLine goal={profile.goal} colors={PRESENCE_NIGHT} />
                    {profile.goal.subtitle && <div className="mt-0.5 truncate text-xs" style={{ color: '#a89dc0' }}>{profile.goal.subtitle}</div>}
                  </div>
                )}
              </div>

              <div className="mx-4 h-px" style={{ background: 'linear-gradient(90deg, transparent, rgba(196,181,253,0.35), transparent)' }} />

              {/* 选项卡：FIVE ATTRIBUTES / TOGETHER（不是好友就只有五维） */}
              <div className="px-4 pb-4 pt-3">
                <div className="mb-1.5 flex flex-wrap items-end justify-between gap-x-3">
                  {friendship ? (
                    <div role="tablist" className="flex items-end gap-4">
                      <ProfileTab on={tab === 'attrs'} onClick={() => setTab('attrs')}>FIVE ATTRIBUTES</ProfileTab>
                      <ProfileTab on={tab === 'pact'} onClick={() => setTab('pact')} dot={pactStatus?.tone === 'hot'}>TOGETHER</ProfileTab>
                    </div>
                  ) : (
                    <div className="text-xs font-bold tracking-wider" style={{ color: '#a89dc0' }}>FIVE ATTRIBUTES</div>
                  )}
                  {tab === 'attrs' && <div className="pb-1.5 text-xs" style={{ color: '#8f86ad' }}>外圈 = LV {radarMax}</div>}
                </div>
                {tab === 'pact' && friendship ? (
                  <div className="flex flex-col justify-center pt-1" style={{ minHeight: attrsHeight || undefined }}>
                    <PactPanel partnerId={profile.id} partnerName={name} isConfidant={isConfidant} surface="night" bare proposeLabel="发起共同行动" />
                  </div>
                ) : (
                  <div ref={attrsRef}>
                    <div className="-mx-2 h-48">
                      <Suspense fallback={null}>
                        <ConfidantRadar radarData={radarData} radarMax={radarMax} />
                      </Suspense>
                    </div>
                    <div className="mt-1 grid grid-cols-5 gap-1.5">
                      {radarData.map(axis => {
                        const active = axis.id === selectedAttr;
                        return (
                          <button
                            key={axis.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setSelectedAttr(axis.id)}
                            className="min-w-0 rounded-lg border px-1 py-1.5 text-center text-xs transition-colors"
                            style={{
                              background: active ? 'rgb(var(--color-battle-rgb) / 0.26)' : 'rgba(255,255,255,0.04)',
                              borderColor: active ? 'rgba(196,181,253,0.5)' : 'rgba(196,181,253,0.14)',
                              color: active ? '#f5e6ff' : '#a89dc0',
                            }}
                          >
                            <div className="truncate font-bold">{axis.axis}</div>
                            <div className="tabular-nums opacity-75">LV{axis.value}</div>
                          </button>
                        );
                      })}
                    </div>
                    <div
                      className="mt-2 rounded-xl border px-3 py-2 text-center"
                      style={{
                        background: 'linear-gradient(135deg, rgba(196,181,253,0.14), rgb(var(--color-battle-rgb) / 0.06))',
                        borderColor: 'rgba(196,181,253,0.25)',
                      }}
                    >
                      <div className="text-xs font-bold" style={{ color: '#a89dc0' }}>{selectedName}</div>
                      <div className="mt-0.5 text-sm font-black tabular-nums" style={{ color: '#f5e6ff' }}>LV{selectedLevel}: {selectedTitle}</div>
                    </div>
                    {/* 两枚迷你统计：总点数 / 已解锁 */}
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <div
                        className="rounded-xl border px-2 py-2 text-center"
                        style={{
                          background: 'linear-gradient(135deg, rgb(var(--color-battle-rgb) / 0.18), rgb(var(--color-battle-rgb) / 0.06))',
                          borderColor: 'rgba(196,181,253,0.25)',
                        }}
                      >
                        <div className="text-xs font-bold" style={{ color: '#a89dc0' }}>TOTAL POINTS</div>
                        <div className="mt-0.5 text-base font-black tabular-nums" style={{ color: '#e9d5ff' }}>{(profile.totalPoints ?? 0).toLocaleString()}</div>
                      </div>
                      <div
                        className="rounded-xl border px-2 py-2 text-center"
                        style={{
                          background: 'linear-gradient(135deg, rgba(245,158,11,0.18), rgba(245,158,11,0.06))',
                          borderColor: 'rgba(252,211,77,0.25)',
                        }}
                      >
                        <div className="text-xs font-bold" style={{ color: '#c4a983' }}>UNLOCKED</div>
                        <div className="mt-0.5 text-base font-black tabular-nums" style={{ color: '#fde68a' }}>{profile.unlockedCount ?? 0}</div>
                      </div>
                    </div>
                    {profile.lastSyncedAt && <div className="mt-2 text-center text-xs" style={{ color: '#8f86ad' }}>最近同步：{formatLastSync(profile.lastSyncedAt)}</div>}
                  </div>
                )}
              </div>
            </div>

            {/* SP 归处提示 */}
            {!battleState && <p className="text-center text-xs leading-relaxed opacity-80">Ta 给你的 SP 会先攒在通知里；开启逆影战场后自动入账。</p>}
            <DangerButton onClick={() => setSeverConfirm(true)} disabled={!friendship}>解除好友关系</DangerButton>
          </div>
        )}
      </SheetModal>

      <ConfirmDialog
        isOpen={isOpen && withdrawConfirm} title="撤回这次提议？" description="撤回后 Ta 那边的邀请就失效了；不算冷却，想好了随时能重新发起。"
        cancelText="不撤" confirmText="撤回" busy={withdrawing} onCancel={() => setWithdrawConfirm(false)} onConfirm={() => void handleWithdraw()}
      >
        <OverDetail /><FormError>{withdrawError}</FormError>
      </ConfirmDialog>
      <ConfirmDialog
        isOpen={isOpen && severConfirm} tone="danger" title="解除好友关系？"
        description={hasLivePact ? `解除后，你和 ${name} 3 天内无法再次相互邀请。你们进行中的「一起进步」约定也会一起结束。` : `解除后，你和 ${name} 3 天内无法再次相互邀请。`}
        cancelText="再想想" confirmText="确认解除" busy={severing} onCancel={() => { setSeverConfirm(false); setSeverError(''); }} onConfirm={() => void handleSever()}
      >
        <OverDetail /><FormError>{severError}</FormError>
      </ConfirmDialog>
    </>
  );
}

// ── helpers ─────────────────────────────────────────────

/** 名片上的选项卡：选中的字亮、下面一道战斗色细线；dot = 需要你动一下（待回应 / 被催） */
function ProfileTab({ on, onClick, dot, children }: { on: boolean; onClick: () => void; dot?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={on}
      onClick={onClick}
      className="relative pb-1.5 text-xs font-bold tracking-wider"
      style={{ color: on ? '#f5e6ff' : '#a89dc0' }}
    >
      {children}
      {dot && <span aria-hidden className="absolute -right-2 top-0 h-1.5 w-1.5 rounded-full bg-rose-400" />}
      <span
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-[2px] rounded-full transition-opacity"
        style={{ background: 'rgb(var(--color-battle-rgb))', opacity: on ? 1 : 0 }}
      />
    </button>
  );
}

/** radar 数据 + 当前刻度上限。max 跟着对方"最高那维 LV"走（至少 5、至多 10）。 */
function buildRadarData(profile: CloudProfile | null): {
  axes: Array<{ id: AttributeId; axis: string; value: number; fullMark: number; title: string }>;
  domainMax: number;
} {
  if (!profile) {
    return {
      axes: ATTR_ORDER.map(id => ({
        id,
        axis: DEFAULT_ATTR_LABELS[id],
        value: 0,
        fullMark: 5,
        title: getAttributeLevelTitle(undefined, id, 0),
      })),
      domainMax: 5,
    };
  }
  const names = profile.attributeNames ?? {};
  const levels = profile.attributeLevels ?? {};
  const numericLevels = ATTR_ORDER.map(id => Math.max(0, Math.min(10, levels[id] ?? 0)));
  const peak = Math.max(0, ...numericLevels);
  // scale: 至少 5（避免 LV 1-2 时 radar 太挤），至多 10（满级），否则跟着对方最高 LV
  const domainMax = Math.max(5, Math.min(10, peak));
  return {
    axes: ATTR_ORDER.map((id, i) => ({
      id,
      axis: (names[id] || DEFAULT_ATTR_LABELS[id]).slice(0, 4),
      value: numericLevels[i],
      fullMark: domainMax,
      title: getAttributeLevelTitle(profile.attributeLevelTitles, id, numericLevels[i]),
    })),
    domainMax,
  };
}

function formatLastSync(d: Date): string {
  const diff = Date.now() - d.getTime();
  if (diff < 60_000) return '刚刚';
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86400_000) return `${Math.floor(diff / 3600_000)} 小时前`;
  if (diff < 7 * 86400_000) return `${Math.floor(diff / 86400_000)} 天前`;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatReset(next: Date): string {
  const diff = next.getTime() - Date.now();
  if (diff <= 0) return '凌晨 4 点';
  const h = Math.floor(diff / 3600_000);
  const m = Math.floor((diff % 3600_000) / 60_000);
  if (h > 0) return `${h} 小时后`;
  if (m > 0) return `${m} 分钟后`;
  return '马上';
}

/** 冷却还剩多久：一天以内写到几点（今天 / 明天 HH:mm 后），更久写「还要 N 天」 */
function formatCooldownLeft(until: Date): string {
  const ms = until.getTime() - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return '马上就能再试';
  const hm = `${String(until.getHours()).padStart(2, '0')}:${String(until.getMinutes()).padStart(2, '0')}`;
  if (ms < 86400000) {
    const sameDay = new Date().toDateString() === until.toDateString();
    return `${sameDay ? '今天' : '明天'} ${hm} 后可重试`;
  }
  return `还要 ${Math.ceil(ms / 86400000)} 天 · ${until.getMonth() + 1}/${until.getDate()} ${hm} 后`;
}
