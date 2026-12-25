/**
 * WishProgressCutIn —— 任务完成后的「离愿望又近了多少」弹窗（PRD_V2.6 §8）。
 *
 * 挂在 App 顶层，由 store.wishProgressCut 载荷驱动（同 BigDealClearCutIn 的形制）。
 * 为什么要单独一张卡而不是并进「今日完成」：那张卡回答的是"这件事做完了"，
 * 这张回答的是"那个远处的东西近了"——后者是愿望功能存在的全部理由，不能被前者吞掉。
 *
 * delta=0 时照实说「这次没往前」——编一个假的涨幅比不弹还糟。
 */
import { useAppStore } from '@/store';
import { Cheer } from '@/components/cheer/Cheer';
import { useT, copyText } from '@/i18n/core';
import { triggerSuccessFeedback } from '@/utils/feedback';

const deltaLabel = (d: number) => (d > 0 ? `+${d}%` : d < 0 ? `${d}%` : '持平');

export function WishProgressCutIn() {
  const payload = useAppStore(s => s.wishProgressCut);
  const clear = useAppStore(s => s.clearWishProgressCut);
  const t = useT();

  const delta = payload?.delta ?? 0, pct = payload?.pct ?? 0;
  const deltaText = deltaLabel(delta);
  const reason = payload?.reason
    ?? copyText(delta > 0 ? '往前走了一截。' : '这次没变。');

  return (
    <Cheer
      isOpen={!!payload} onClose={clear} scene="done" ms={2600} onShown={triggerSuccessFeedback}
      shout={t(delta > 0 ? 'cheer.closer' : 'cheer.steady')} heading={t(delta > 0 ? 'cheer.closer.title' : 'cheer.steady.title')} name={payload?.wishTitle ?? ''}
      meter={{ pct, value: `${pct}%`, label: <>进度 {pct}% · {deltaText} · 已完成相关任务 {payload?.times ?? 0} 次{payload?.source === 'local' && ' · 本地估算'}</> }}
      lines={[reason]}
    />
  );
}
