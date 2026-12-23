/**
 * BIG DEAL 子步完成的短弹窗（PRD_V2.6 §2.2）。
 *
 * 位置：二级面板里勾掉一个子步时。此前那里只有一声 triggerSuccessFeedback，
 * 没有任何视觉——而这恰恰是最需要"看见自己在推进"的时刻。
 *
 * 与末步的 BigDealClearCutIn 分工：
 *   · 本件 = 过程反馈，短（2.2 秒自己关），只回答一个问题「整件事推到哪了」；
 *   · BigDealClearCutIn = 收官大戏，留给全成那一下。
 *
 * 不显示等级：这里跟属性等级无关，出现 LV 只会误导。
 */
import { Cheer } from '@/components/cheer/Cheer';
import { useT } from '@/i18n/core';
import { triggerSuccessFeedback } from '@/utils/feedback';

export interface BigDealStepCutInPayload {
  /** 大事标题 */
  dealTitle: string;
  /** 刚完成的子步标题 */
  stepTitle: string;
  done: number;
  total: number;
}

export function BigDealStepCutIn({
  payload,
  onClose,
}: {
  payload: BigDealStepCutInPayload | null;
  onClose: () => void;
}) {
  const t = useT(), pct = payload ? Math.round((payload.done / Math.max(1, payload.total)) * 100) : 0;
  return (
    <Cheer
      isOpen={!!payload} onClose={onClose} scene="done" ms={2200} onShown={triggerSuccessFeedback}
      shout={t('cheer.step')} heading={t('cheer.step.title')} name={payload?.stepTitle ?? ''}
      meter={{ pct, value: `${payload?.done ?? 0}/${payload?.total ?? 0}`, label: <>大事「{payload?.dealTitle ?? ''}」</> }}
    />
  );
}
