/**
 * AmountBar — 金额条（第 38 批 s）：左边一句备注，右边这笔多少钱，贴在数字键盘正上方。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { LkIcon } from './icons';
import { MoneyValue } from './MoneyValue';
import { cx } from './parts';

export function AmountBar({ expr, onExpr, note, onNote, $, on, onActivate, bad = 0, notePlaceholder = '写一句备注', noteMax = 60, autoFocus }: {
  expr: string;
  onExpr: (next: string) => void;
  note: string;
  onNote: (v: string) => void;
  $: string;
  /** 数字键盘升着：显示光标、底线点亮 */
  on: boolean;
  /** 点了金额：升起数字键盘 */
  onActivate: () => void;
  /** 每加一就抖一下（算出来不是正数） */
  bad?: number;
  notePlaceholder?: string;
  noteMax?: number;
  /** 打开就把光标放到金额上（只在用鼠标的设备上） */
  autoFocus?: boolean;
}) {
  return (
    <div className={cx('lk-amt lk-s', on && 'on')}>
      <label className="note">
        <LkIcon name="pen" size={17} />
        <input
          data-plain value={note} maxLength={noteMax} placeholder={notePlaceholder} aria-label="备注" enterKeyHint="done"
          onChange={e => onNote(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); onActivate(); } }}
        />
      </label>
      <MoneyValue className="val" expr={expr} onExpr={onExpr} $={$} on={on} onActivate={onActivate} bad={bad} autoFocus={autoFocus} />
    </div>
  );
}

/**
 * 金额条在表单里待的位置：表单比屏幕长时贴在底边上。
 * 被贴住（下面还有内容 / 正压着上面的内容）的时候底下垫一块表单底色，免得压住的那排小块像被切掉一半。
 */
export function AmountDock({ children }: { children: ReactNode }) {
  const end = useRef<HTMLElement>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = end.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([hit]) => setStuck(!hit.isIntersecting));
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <>
      <div className={cx('lk-amtwrap', stuck && 'stuck')}>{children}</div>
      <i ref={end} aria-hidden className="!m-0 block h-px" />
    </>
  );
}
