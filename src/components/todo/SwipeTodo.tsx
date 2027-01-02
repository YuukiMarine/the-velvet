/**
 * 任务往左、往右划各做一件事（第 51 批 d，用法里的 swipe）。没设就什么都不包，和原来一样。
 * 跟手走，身后露出这一下要做什么；划过 76px 那句话亮起来，松手才算数，没到就弹回去。只认手指，竖着划还是滚动。
 */
import { useRef } from 'react';
import type { MouseEvent, PointerEvent, ReactNode } from 'react';
import { showLkToast } from '@/components/ledger/ui/toast';
import { useFlow } from '@/flow';
import { goPage } from '@/flow/acts';
import { copyText, t } from '@/i18n/core';
import type { CopyKey } from '@/i18n/zh-CN';
import { toLocalDateKey, useAppStore } from '@/store';
import type { Swipe } from '@/themepack/contract';
import type { Todo } from '@/types';
import { Mark, type MarkName } from '@/ui/Mark';
import { useUiChannel } from '@/ui/useUiChannel';
import { triggerLightHaptic } from '@/utils/feedback';
import './swipe.css';

const REACH = 76;
const ICON: Record<Exclude<Swipe, 'none'>, MarkName> = { done: 'check', later: 'clock', star: 'star', more: 'list' };

/** 挪到明天：天天做的、按星期排的、和别人一起做的挪不了；截止就是今天的也不挪 */
const later = async (todo: Todo): Promise<void> => {
  const st = useAppStore.getState(), d = new Date(); d.setDate(d.getDate() + 1);
  const day = toLocalDateKey(d);
  if (todo.repeatDaily || todo.weekdays?.length || todo.isBigDeal || todo.pact || todo.orgOp) { showLkToast({ text: t('swipe.later.no'), icon: 'clock' }); return; }
  if (todo.deadline && todo.deadline < day) { showLkToast({ text: t('swipe.later.due'), icon: 'clock' }); return; }
  const was = todo.startDate;
  await st.updateTodo(todo.id, { startDate: day });
  showLkToast({ text: t('swipe.later.ok'), icon: 'okc', action: { label: copyText('撤销'), run: () => useAppStore.getState().updateTodo(todo.id, { startDate: was }) } });
};
const star = async (todo: Todo): Promise<void> => {
  const on = !todo.important;
  await useAppStore.getState().updateTodo(todo.id, { important: on });
  showLkToast({ text: t(on ? 'swipe.star.on' : 'swipe.star.off'), icon: 'okc', action: { label: copyText('撤销'), run: () => useAppStore.getState().updateTodo(todo.id, { important: !on }) } });
};

export const SwipeTodo = ({ todo, done, onDone, onMore, children }: { todo: Todo; /** 已经做完了：只剩「打开更多」 */ done: boolean; onDone: () => void; /** 不给就去任务页 */ onMore?: () => void; children: ReactNode }) => {
  const { swipe } = useFlow(), channel = useUiChannel(), box = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; y: number; on: boolean } | null>(null), eaten = useRef(false);
  const fits = (what: Swipe): Swipe => (done && what !== 'more' ? 'none' : what);
  const left = fits(swipe.left), right = fits(swipe.right);
  if (left === 'none' && right === 'none') return <>{children}</>;

  const say = (what: Swipe) => t((what === 'star' && todo.important ? 'swipe.unstar' : `swipe.${what}`) as CopyKey);
  const put = (dx: number) => {
    const el = box.current;
    if (!el) return;
    // 过了头就越拉越沉
    const over = Math.abs(dx) - REACH, x = over > 0 ? Math.sign(dx) * (REACH + over * 0.35) : dx, hit = Math.abs(dx) >= REACH;
    el.style.setProperty('--dx', `${x}px`);
    if (hit !== 'hit' in el.dataset) { if (hit) { el.dataset.hit = ''; triggerLightHaptic(); } else delete el.dataset.hit; }
  };
  const rest = () => { const el = box.current; from.current = null; if (!el) return; delete el.dataset.drag; delete el.dataset.hit; el.style.setProperty('--dx', '0px'); };
  const run = (what: Swipe) => { if (what === 'done') onDone(); else if (what === 'later') void later(todo); else if (what === 'star') void star(todo); else if (what === 'more') { if (onMore) onMore(); else goPage('todos'); } };

  return (
    <div
      ref={box} className="qsw" data-ch={channel}
      onPointerDown={(e: PointerEvent) => { eaten.current = false; from.current = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY, on: false }; }}
      onPointerMove={(e: PointerEvent) => {
        const a = from.current;
        if (!a) return;
        const dx = e.clientX - a.x, dy = e.clientY - a.y;
        if (!a.on) {
          if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { from.current = null; return; }
          if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
          a.on = true; eaten.current = true;
          box.current!.dataset.drag = '';
          box.current!.setPointerCapture?.(e.pointerId);
        }
        // 这一边没设就拉不动
        put(dx < 0 ? (left === 'none' ? dx * 0.12 : dx) : right === 'none' ? dx * 0.12 : dx);
      }}
      onPointerUp={(e: PointerEvent) => { const a = from.current; if (!a?.on) { from.current = null; return; } const dx = e.clientX - a.x; rest(); if (Math.abs(dx) >= REACH) run(dx < 0 ? left : right); }}
      onPointerCancel={rest}
      onClickCapture={(e: MouseEvent) => { if (eaten.current) { eaten.current = false; e.preventDefault(); e.stopPropagation(); } }}
    >
      {right !== 'none' && <span aria-hidden className="qsw-say" data-side="right"><b><Mark name={ICON[right]} size={17} />{say(right)}</b></span>}
      {left !== 'none' && <span aria-hidden className="qsw-say" data-side="left"><b>{say(left)}<Mark name={ICON[left]} size={17} /></b></span>}
      <div className="qsw-row">{children}</div>
    </div>
  );
};
