/**
 * BIG DEAL 聚合卡（TASKS_MERGE_PRD §4.1 / D5）：首页和「行动」页共用，是同一组任务条里最大的那一条。
 * 只露总进度和没做完的第一步，点进二级面板去推（不在卡上直接打勾）。样子在 todo/quest.css：
 *   蓝 —— 亮蓝斜板，底下垫着大字　黄 —— P4R 右上角的任务提示：黄条写目标、深色条写下一步
 *   红 —— 白纸板，BIG DEAL 是骑在上沿的剪字
 */
import { useRef } from 'react';
import type { CSSProperties } from 'react';
import { Ransom } from '@/components/p5r/Ransom';
import { TrialLiveTag } from '@/components/trial/TrialStrip';
import { copyText } from '@/i18n/core';
import { toLocalDateKey } from '@/store';
import type { Todo } from '@/types';
import { useUiChannel } from '@/ui/useUiChannel';
import { triggerLightHaptic } from '@/utils/feedback';
import { useLongPress } from '@/utils/useLongPress';

interface Props {
  todo: Todo;
  onOpen: () => void;
  /** 「行动」页的管理菜单；首页不传 */
  onMenu?: () => void;
  /** 拿它试炼过几场（第 38 批 y）；没有就不写 */
  trials?: number;
}

export const BigDealHomeCard = ({ todo, onOpen, onMenu, trials = 0 }: Props) => {
  const channel = useUiChannel();
  // 长按和同一列表里的普通任务一样出菜单（PRD_V2.6 反馈 §9），⋯ 留着给不知道能长按的人。
  // 长按触发后要吞掉松手时跟来的那次 click，不然二级面板也一起开了
  const held = useRef(false);
  const { pressing, bindings } = useLongPress(() => {
    if (!onMenu) return;
    held.current = true;
    triggerLightHaptic();
    onMenu();
  }, { durationMs: 480 });

  const steps = todo.steps ?? [], done = steps.filter((s) => s.done).length, total = steps.length, next = steps.find((s) => !s.done);
  const left = todo.deadline ? Math.round((new Date(todo.deadline + 'T00:00:00').getTime() - new Date(toLocalDateKey() + 'T00:00:00').getTime()) / 86400000) : null;
  const word = copyText('BIG DEAL');
  return (
    <div className="qd" data-press={pressing || undefined} {...bindings} onPointerDown={(e) => { held.current = false; bindings.onPointerDown(e); }}>
      <span aria-hidden className="qd-bg" data-ghost={word} />
      <button type="button" className="qd-main" onClick={() => { if (held.current) held.current = false; else onOpen(); }}>
        <span className="qd-top">
          <span className="qd-tag">{channel === 'p5' ? <Ransom text={word} seed="deal" /> : word}</span>
          <TrialLiveTag todoId={todo.id} />
          {left !== null && <span className="qd-day">{left > 0 ? `剩 ${left} 天` : left === 0 ? '今天截止' : '已过截止'}</span>}
        </span>
        <span className="qd-name">{todo.title}</span>
        <span className="qd-run">
          <span aria-hidden className="qd-track"><i style={{ '--p': total ? done / total : 0 } as CSSProperties} /></span>
          <span className="qd-num" data-fab-shy>{done}/{total}</span>
        </span>
        <span className="qd-step">
          {total > 0 && next && <b>下一步</b>}
          <span data-fab-shy>{total === 0 ? '去拆第一步' : next ? next.title : '全部做完了，进去领奖励'}{trials > 0 && ` · 试炼过 ${trials} 场`}</span>
        </span>
      </button>
      {onMenu && <button type="button" className="qd-more" data-fab-avoid aria-label="管理这件大事" onPointerDown={(e) => e.stopPropagation()} onClick={onMenu}>⋯</button>}
    </div>
  );
};
