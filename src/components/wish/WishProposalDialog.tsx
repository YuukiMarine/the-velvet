/**
 * 助手在聊天里提议改愿望进度时的确认框。
 * 是问，不是替他改：关掉窗就等于不改。什么时候问、多久问一次的闸门都在 utils/navigatorWishProgress.ts，这里只把「凭什么」说清楚。
 * 挂在 App 顶层，由 store.wishProposal 驱动。
 */
import { useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { useAppStore } from '@/store';
import { Meter } from '@/ui/dialog/parts';
import { triggerLightHaptic } from '@/utils/feedback';

export const WishProposalDialog = () => {
  const live = useAppStore((s) => s.wishProposal), close = () => useAppStore.getState().setWishProposal(null);
  // 关上以后还要放完退场，内容先留着
  const [ask, setAsk] = useState(live);
  if (live && live !== ask) setAsk(live);
  const from = ask?.fromPct, to = ask?.toPct ?? 0, more = to - (from ?? 0);
  return (
    <ConfirmDialog isOpen={!!live} icon="spark" title="要更新这个愿望的进度吗？" description={!ask ? undefined : typeof from !== 'number' ? `听你刚才说的，「${ask.wishTitle}」可以先定个位置了。` : more >= 0 ? `听你刚才说的，「${ask.wishTitle}」好像比记录里更靠前了。` : `听你刚才说的，「${ask.wishTitle}」好像没有记录里那么靠前。`} confirmText="更新" cancelText="先不用" onCancel={close}
      onConfirm={() => { if (!live) return; void useAppStore.getState().setWishProgress(live.wishId, live.toPct, { reason: live.reason, source: 'agent' }); triggerLightHaptic(); close(); }}>
      <div className="mt-3 text-left">
        <Meter big={to} small="%" ratio={to / 100}>
          <p>{typeof from === 'number' ? `从 ${from}% ${more >= 0 ? '往前' : '往回'} ${Math.abs(more)}%` : `第一次定下来`}</p>
          {ask?.reason && <small>{ask.reason}</small>}
        </Meter>
        <p className="mt-2 text-[12px] opacity-75">不想被问，可以在「设置 → 助手」里关掉主动提议</p>
      </div>
    </ConfirmDialog>
  );
};
