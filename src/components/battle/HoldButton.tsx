/**
 * 长按按钮（Lv6 终局演出的「总攻击」）
 *
 * 为什么不做成普通按钮：终局的两个决定性动作必须让手停在屏幕上一会儿——
 * 点一下就过去的东西，读起来也就是点一下的重量。
 *
 * D0（校直模式 / reduce-motion / 低端机）：时长照旧不跳。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useBoldness } from '@/utils/boldness';

interface Props {
  label: string;
  /** 长按时长（ms），默认 1200 */
  holdMs?: number;
  onComplete: () => void;
  /** 按下去 / 松开（按满也算松开） */
  onHold?: (on: boolean) => void;
  disabled?: boolean;
  /** 样子写在用它的那一屏里：fn-hold = 终局的金键 */
  className?: string;
  /** 蓄力过程中的副标签（例：按住不放） */
  hint?: string;
}

export function HoldButton({ label, holdMs = 1200, onComplete, onHold, disabled, className = '', hint = '按住不放' }: Props) {
  const bold = useBoldness();
  const [progress, setProgress] = useState(0);   // 0..1
  const rafRef = useRef<number | null>(null);
  const startRef = useRef(0);
  const doneRef = useRef(false);

  const stop = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  const tick = useCallback(() => {
    const p = Math.min(1, (performance.now() - startRef.current) / holdMs);
    setProgress(p);
    if (p >= 1) {
      stop();
      if (!doneRef.current) { doneRef.current = true; onHold?.(false); onComplete(); }
      return;
    }
    rafRef.current = requestAnimationFrame(tick);
  }, [holdMs, onComplete, onHold, stop]);

  const begin = () => {
    if (disabled || doneRef.current) return;
    startRef.current = performance.now();
    onHold?.(true);
    stop();
    rafRef.current = requestAnimationFrame(tick);
  };

  const cancel = () => {
    if (doneRef.current) return;
    stop();
    onHold?.(false);
    setProgress(0);
  };

  return (
    <button
      type="button"
      disabled={disabled}
      onPointerDown={begin}
      onPointerUp={cancel}
      onPointerLeave={cancel}
      onPointerCancel={cancel}
      onContextMenu={e => e.preventDefault()}
      className={`hold ${className}`}
      data-on={progress > 0 || undefined}
    >
      {/* 蓄力填充：从左往右压过去，满了就触发 */}
      <i aria-hidden style={{ transform: `scaleX(${progress.toFixed(3)})`, transition: bold ? 'none' : 'transform 90ms linear' }} />
      <span>{label}</span>
      <small>{progress > 0 && progress < 1 ? `${Math.round(progress * 100)}%` : hint}</small>
    </button>
  );
}
