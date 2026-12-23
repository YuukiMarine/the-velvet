/**
 * 「愿望已实现」确认屏（PRD_V2.6 §1.4）。
 *
 * 为什么是**长按**而不是点两下：
 *   实现一个愿望是不可逆的仪式动作——一旦确认，子愿望与在途待办一并归档。
 *   长按天然带"你确实想清楚了"的分量，而且按住的这 1.1 秒正好用来把按钮填满，
 *   松手即取消，不需要再叠一层"确定吗"的弹窗。
 *
 * 动效两段：按住时按钮从左往右填满 + 正文微缩，触发后星光弹出 + 结算行。
 * D0（reduced-motion / 低性能）下填充仍走，但改成 0.3s 内完成的直给形态。
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { useAppStore } from '@/store';
import type { Wish } from '@/types';
import { StarIcon } from '@/components/icons';
import { SheetModal } from '@/components/SheetModal';
import { SheetActions } from '@/ui/dialog/parts';
import { useUiChannel } from '@/ui/useUiChannel';
import { useLongPress } from '@/utils/useLongPress';
import { useBoldness } from '@/utils/boldness';
import { triggerLevelFeedback, triggerLightHaptic } from '@/utils/feedback';

const HOLD_MS = 1100;

/** 结算时盖的那枚章，各频道一个说法 */
const STAMP = { p5: '夺回', p4: '达成', p3: '归档', neutral: '实现' } as const;

export function WishFulfillDialog({ wish, onClose }: { wish: Wish | null; onClose: () => void }) {
  const channel = useUiChannel();
  const anim = useBoldness();
  const fulfillWish = useAppStore(s => s.fulfillWish);
  const getWishProgress = useAppStore(s => s.getWishProgress);

  const [result, setResult] = useState<{ title: string; timesLogged: number; archivedTodos: number } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!wish) setResult(null);
  }, [wish]);

  // 按着的时候也可能被返回键 / ESC 关掉：到点先看一眼还开着没有
  const openId = useRef<string | null>(null);
  openId.current = wish?.id ?? null;

  const { pressing, bindings } = useLongPress(async () => {
    if (!wish || busy || openId.current !== wish.id) return;
    setBusy(true);
    triggerLevelFeedback();
    try {
      setResult(await fulfillWish(wish.id));
    } finally {
      setBusy(false);
    }
  }, { durationMs: HOLD_MS });

  useEffect(() => {
    if (pressing) triggerLightHaptic();
  }, [pressing]);

  // 实现时留的那条记录也挂着这个愿望，store 会顺手评一次进度、弹「又近了一步」（庆祝层比弹窗高）：
  // 愿望都实现了，别让它盖住结算。画出来之前就收掉
  const nudge = useAppStore(s => s.wishProgressCut);
  const clearNudge = useAppStore(s => s.clearWishProgressCut);
  useLayoutEffect(() => {
    if (wish && (busy || result) && nudge?.wishId === wish.id) clearNudge();
  }, [wish, busy, result, nudge, clearNudge]);

  const times = wish ? getWishProgress(wish.id) : 0;

  return (
    <SheetModal
      isOpen={!!wish}
      onClose={onClose}
      position="center"
      title="愿望已实现"
      ghost="WISH"
      backdropBlur
      busy={busy}
      footer={result ? (
        <SheetActions ok={<span>记录这一刻</span>} onOk={onClose} />
      ) : (
        <div className="flex gap-3">
          <button type="button" onClick={onClose} disabled={busy} className="flex-1 rounded-xl bg-gray-100 disabled:opacity-50 dark:bg-gray-800">再等等</button>
          {/* 长按按钮：盖一层两色对调的自己，随按压从左往右露出来；松手即退 */}
          <button
            type="button"
            {...bindings}
            disabled={busy}
            className="relative flex-1 select-none overflow-hidden rounded-xl bg-primary text-white disabled:opacity-50"
          >
            {busy ? '正在收束…' : '长按确认实现'}
            <motion.span
              aria-hidden
              className="absolute inset-0 flex items-center justify-center"
              style={{ background: 'var(--fb-go-ink)', color: 'var(--fb-go)', boxShadow: 'var(--fb-go-edge)' }}
              initial={false}
              animate={{ clipPath: pressing ? 'inset(0% 0% 0% 0%)' : 'inset(0% 100% 0% 0%)' }}
              transition={{ duration: pressing ? (anim ? HOLD_MS / 1000 : 0.3) : 0.18, ease: 'linear' }}
            >
              长按确认实现
            </motion.span>
          </button>
        </div>
      )}
    >
      <motion.div
        animate={{ scale: pressing && !result ? 0.985 : 1 }}
        transition={{ type: 'spring', damping: 22, stiffness: 280 }}
        className="py-2 text-center"
      >
        {result ? (
          // ── 结算态 ──
          <>
            <motion.div
              initial={{ scale: anim ? 0.4 : 1, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', damping: 14, stiffness: 220 }}
              className="mb-3 text-primary"
            >
              <StarIcon className="mx-auto h-10 w-10" />
            </motion.div>
            <span className="vf-l mx-auto">{STAMP[channel]}</span>
            <div className="mt-3 text-xl font-black leading-tight text-gray-900 dark:text-white">{result.title}</div>
            <div className="mt-4 space-y-1 text-[13px] font-bold text-gray-600 dark:text-gray-300">
              <div>这一路你为它记下了 <b className="text-base">{result.timesLogged}</b> 次</div>
              {result.archivedTodos > 0 && <div>同时收起了 {result.archivedTodos} 条在途任务</div>}
            </div>
          </>
        ) : (
          // ── 长按确认态 ──
          <>
            <div className="text-xl font-black leading-tight text-gray-900 dark:text-white">{wish?.title}</div>
            <p className="mt-3 text-[13px] leading-relaxed text-gray-600 dark:text-gray-300">
              {times > 0
                ? <>你为它记下过 <b className="text-base">{times}</b> 次。确认实现后，名下的子愿望与在途任务会一并收起。</>
                : <>确认实现后，名下的子愿望与在途任务会一并收起。</>}
            </p>
          </>
        )}
      </motion.div>
    </SheetModal>
  );
}
