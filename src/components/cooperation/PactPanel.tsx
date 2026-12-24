/**
 * 一起进步面板（v2.7.0.6）：放在好友资料卡（普通好友 / 在线同伴都会打开它）和在线同伴详情里。
 *
 * 状态：
 *   · 没有约定 → 说明 + 「发起一起进步」
 *   · 我发出的邀请 → 等回应，可撤回
 *   · 发给我的邀请 → 查看并回应
 *   · 进行中 → 第几天 / 同步几天 / 连续几天，今天两边的完成情况，「催一下」「结束约定」
 * 在线同伴同一天都完成涨亲密度；普通好友只一起打卡。
 */
import { useState } from 'react';
import { useCloudStore } from '@/store/cloud';
import { useCloudSocialStore } from '@/store/cloudSocial';
import { toLocalDateKey } from '@/store';
import { nudgePartner, endPactFromUi } from '@/services/pactSync';
import {
  isPactLive, myTitle, pactDayIndex, pactTodayView, syncStreak, syncedDays, theirTitle,
} from '@/utils/pactLogic';
import { AltButton, FormError } from '@/ui/dialog/parts';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { copyFill } from '@/i18n/source';
import { PactAcceptModal, PactProposeModal, PactShell, describePactTerms } from './PactModals';
import { usePactStatus } from './PactTag';
import { copyText } from '@/i18n/core';

const MAIN = 'mt-4 w-full rounded-xl bg-primary py-3 font-bold text-white disabled:opacity-40';
const md = (k: string) => { const d = new Date(`${k}T12:00:00`); return `${d.getMonth() + 1}月${d.getDate()}日`; };

/** surface='night'：放在固定深紫底的好友名片里（不跟主题走），字色单独给；弹窗里不传 */
export function PactPanel({ partnerId, partnerName, isConfidant, surface = 'default', proposeLabel = '发起一起进步', canPropose = true }: {
  partnerId: string; partnerName: string; isConfidant: boolean; surface?: 'default' | 'night';
  /** 「发起」按钮的字（名片的 TOGETHER 选项卡里叫「发起共同行动」） */
  proposeLabel?: string;
  /** 没有约定时给不给「发起」：从任务长按打开、对方已经不是好友时不给（第 32 批） */
  canPropose?: boolean;
}) {
  const me = useCloudStore(s => s.cloudUser?.id);
  const pact = useCloudSocialStore(s => s.pacts.find(p => isPactLive(p) && (p.fromId === partnerId || p.toId === partnerId)));
  const [proposeOpen, setProposeOpen] = useState(false);
  const [acceptOpen, setAcceptOpen] = useState(false);
  const [busy, setBusy] = useState<'' | 'nudge' | 'end'>('');
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [error, setError] = useState('');

  const run = async (kind: 'nudge' | 'end', fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(kind);
    setError('');
    try { await fn(); } catch (err) { setError(err instanceof Error ? err.message : '操作失败'); } finally { setBusy(''); setConfirmEnd(false); }
  };

  // 名片是固定的深紫底，不跟主题走：字色单独给；弹窗里的字继承弹窗自己的
  const sub = `mt-1 text-[13px] leading-relaxed ${surface === 'night' ? 'text-[#b9aed2]' : 'opacity-80'}`;
  const lead = 'text-[15px] font-black leading-relaxed';
  const today = toLocalDateKey();
  let body: JSX.Element;
  if (!me) {
    body = <p className={sub}>登录后可以和 {partnerName} 约一起进步。</p>;
  } else if (!pact && !canPropose) {
    body = <p className={`py-6 text-center ${sub}`}>和 {partnerName} 的这份约定已经结束了。</p>;
  } else if (!pact) {
    body = (
      <>
        <p className="text-[14px] leading-relaxed">约好一件事各自去做：每天打卡，或者截止日前各完成一次。</p>
        <p className={sub}>{isConfidant ? '同一天两人都完成，亲密度 +1。' : '互相看得到进度，没完成可以催一下。'}</p>
        <button type="button" onClick={() => setProposeOpen(true)} className={MAIN}>{proposeLabel}</button>
      </>
    );
  } else if (pact.status === 'pending') {
    body = pact.fromId === me ? (
      <>
        <p className={lead}>已邀请：「{pact.titleFrom}」</p>
        <p className={sub}>{describePactTerms(pact)} · 等 {partnerName} 回应，3 天内有效</p>
        <AltButton className="mt-4 w-full" onClick={() => void run('end', () => endPactFromUi(pact.id))} disabled={!!busy}>{busy === 'end' ? '撤回中…' : '撤回邀请'}</AltButton>
      </>
    ) : (
      <>
        <p className={lead}>{partnerName} 邀请你：「{pact.titleFrom}」</p>
        <p className={sub}>{describePactTerms(pact)}</p>
        <button type="button" onClick={() => setAcceptOpen(true)} className={MAIN}>查看并回应</button>
      </>
    );
  } else {
    const v = pactTodayView(pact, me, today);
    const idx = pactDayIndex(pact, today);
    const synced = syncedDays(pact).length;
    const streak = syncStreak(pact, today);
    const progress = pact.kind === 'daily'
      ? `第 ${idx} 天${pact.days ? ` / 共 ${pact.days} 天` : ''} · 同步 ${synced} 天${streak >= 2 ? ` · 连续 ${streak} 天` : ''}`
      : `截止 ${pact.deadline ? md(pact.deadline) : '—'}`;
    /** 一边一行：谁、要做什么、今天做完没有 */
    const side = (who: string, what: string, done: boolean) => (
      <div className="flex items-start gap-3 py-2.5">
        <span className="min-w-0 flex-1">
          <b className="block text-[14px] font-black">{who}</b>
          {pact.mode !== 'same' && <span className="block text-[13px] leading-relaxed">「{what}」</span>}
        </span>
        <b className={`shrink-0 text-[14px] font-black ${done ? '' : 'opacity-60'}`}>{done ? '完成了' : '还没完成'}</b>
      </div>
    );
    body = (
      <>
        {pact.mode === 'same' && <p className={lead}>「{pact.titleFrom}」</p>}
        <p className={sub}>{progress}</p>
        <div className="vf-group mt-3 !py-1.5">
          {side(copyText('你'), myTitle(pact, me), v.mineDone)}
          {side(partnerName, theirTitle(pact, me), v.theirsDone)}
        </div>
        {v.nudgedMe && !v.mineDone && <p className="mt-3 text-[14px] font-black">{partnerName} 今天催你了</p>}
        {isConfidant && pact.kind === 'daily' && <p className={`${sub} mt-3`}>同一天都完成，亲密度 +1；连续同步满 7 天再 +2。</p>}
        <div className="mt-4 grid grid-cols-2 gap-3">
          <AltButton onClick={() => setConfirmEnd(true)}>结束约定</AltButton>
          <button type="button" onClick={() => void run('nudge', () => nudgePartner(pact.id))} disabled={!!busy || v.theirsDone || v.iNudged} className="rounded-xl bg-primary py-3 font-bold text-white disabled:opacity-40">
            {busy === 'nudge' ? '催着呢…' : v.theirsDone ? 'Ta 已完成' : v.iNudged ? '今天催过了' : '催一下'}
          </button>
        </div>
        <ConfirmDialog
          isOpen={confirmEnd}
          tone="danger"
          title={copyFill('结束和 {0} 的约定？', partnerName)}
          description="任务里的那条会收进归档，已经打过的卡都留着。"
          confirmText={busy === 'end' ? '结束中…' : '确定结束'}
          cancelText="不结束"
          busy={busy === 'end'}
          onConfirm={() => void run('end', () => endPactFromUi(pact.id))}
          onCancel={() => setConfirmEnd(false)}
        />
      </>
    );
  }

  return (
    <div className={surface === 'night' ? 'text-[#f5e6ff]' : ''}>
      {body}
      <FormError>{error}</FormError>
      <PactProposeModal open={proposeOpen} onClose={() => setProposeOpen(false)} partnerId={partnerId} partnerName={partnerName} isConfidant={isConfidant} />
      <PactAcceptModal open={acceptOpen} onClose={() => setAcceptOpen(false)} pact={pact ?? null} />
    </div>
  );
}

/** 在线同伴详情页「一起进步」快捷入口点开的弹窗：内容就是这块面板 */
export function PactPanelModal({ open, onClose, partnerId, partnerName, isConfidant, canPropose = true }: {
  open: boolean; onClose: () => void; partnerId: string; partnerName: string; isConfidant: boolean;
  /** 见 PactPanel：任务长按打开、对方已不是好友时不给「发起」 */
  canPropose?: boolean;
}) {
  return (
    <PactShell open={open} onClose={onClose} eyebrow="TOGETHER · 一起进步" title={`和 ${partnerName} 一起进步`}>
      <PactPanel partnerId={partnerId} partnerName={partnerName} isConfidant={isConfidant} canPropose={canPropose} />
    </PactShell>
  );
}

/** 在线同伴详情页底部左边那颗「立下约定」按钮上的字：副标题是今天的约定状态，要你动一下（待回应 / 被催）时亮个点 */
export function PactQuickLabel({ partnerId }: { partnerId: string }) {
  const status = usePactStatus(partnerId);
  return (
    <span className="relative inline-block">
      立下约定
      <small className="block text-[12px] font-semibold leading-tight opacity-85">{status?.text ?? '还没有约定'}</small>
      {status?.tone === 'hot' && <i aria-hidden className="absolute -right-3 top-0 h-2.5 w-2.5 rounded-full bg-rose-500" />}
    </span>
  );
}
