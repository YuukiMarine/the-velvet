/**
 * MoneyValue — 画出来的金额 + 光标（第 38 批 s）。金额条（AmountBar）和表单里的金额框（MoneyField）共用。
 *
 * 金额不是一个普通输入框：手指点它只升起自带的数字键盘，不弹系统键盘。看得见的数字和光标是画出来的，
 * 上面盖一个不显形的真输入框，给三种情况用——电脑上点进去打字 / 粘贴、键盘 Tab 走到、读屏念出来。
 */
import { useEffect, useRef, useState } from 'react';
import { exprPreview, exprText, parseExpr } from '@/utils/ledgerKeypad';
import { fmtMoney } from '@/utils/ledgerFormat';
import { cx } from './parts';

/** 字越长字号越小：一眼能看全，不换行也不截断 */
const sizeFor = (len: number, max: number): number =>
  Math.min(max, len <= 7 ? 34 : len <= 9 ? 29 : len <= 11 ? 25 : len <= 14 ? 21 : len <= 18 ? 18 : 15);

export function MoneyValue({ expr, onExpr, $, on, onActivate, bad = 0, label = '金额', size = 34, empty = '0', signed, autoFocus, className }: {
  expr: string;
  onExpr: (next: string) => void;
  $: string;
  /** 数字键盘升着、正在改的是它：显示光标 */
  on: boolean;
  /** 点了它：升起数字键盘 */
  onActivate: () => void;
  /** 每加一就抖一下（算出来不是正数） */
  bad?: number;
  /** 读屏用 */
  label?: string;
  /** 最大字号 */
  size?: number;
  /** 还没填时浅着写的数 */
  empty?: string;
  /** 可以是 0 和负数（对账） */
  signed?: boolean;
  /** 打开就把光标放上来（只在用鼠标的设备上：手机上拿焦点会冒出系统的「完成」工具条） */
  autoFocus?: boolean;
  className?: string;
}) {
  const [focusFirst] = useState(() => !!autoFocus && !!window.matchMedia?.('(pointer: fine)').matches);
  const text = exprText(expr);
  const preview = exprPreview(expr);
  /** 占位写的是字（「可以不填」）：没填、也没在填的时候 */
  const word = !text && !on && !/\d/.test(empty);
  const touch = useRef(false);
  const [pop, setPop] = useState(0);
  const [shake, setShake] = useState(false);
  const seen = useRef(expr);
  useEffect(() => { if (seen.current !== expr) { seen.current = expr; setPop(n => n + 1); } }, [expr]);
  useEffect(() => {
    if (!bad) return;
    setShake(true);
    const t = setTimeout(() => setShake(false), 320);
    return () => clearTimeout(t);
  }, [bad]);

  return (
    <div
      className={cx('lk-val', shake && 'bad', preview != null && 'calc', className)}
      onPointerDown={e => { touch.current = e.pointerType !== 'mouse'; }}
      onClick={() => {
        // 手机上从备注点回金额：先把系统键盘收掉
        const a = document.activeElement as HTMLElement | null;
        if (touch.current && a && a.tagName === 'INPUT') a.blur();
        onActivate();
      }}
    >
      <span className="pre lk-tn" aria-hidden>{preview == null ? '' : `= ${preview < 0 ? '−' : ''}${fmtMoney(preview)}`}</span>
      <span className="row" aria-hidden style={{ ['--fs' as string]: `${sizeFor((text || empty).length, size)}px` }}>
        {!word && <span className="cur">{$}</span>}
        <span key={pop} className={cx('num lk-num', pop > 0 && 'pop', !text && 'empty', word && 'word')}>{text || (word || /\d/.test(empty) ? empty : '0')}</span>
        {on && <span className="bar" />}
      </span>
      <input
        data-plain data-amount inputMode="none" autoComplete="off" aria-label={label} value={expr} autoFocus={focusFirst}
        // 手指点上来不让它拿焦点：iOS 会在屏幕底下冒出一条「完成」工具条，正好压住数字键盘
        onMouseDown={e => { if (touch.current) e.preventDefault(); }}
        onFocus={onActivate}
        onChange={e => { onActivate(); onExpr(parseExpr(e.target.value, signed)); }}
      />
    </div>
  );
}
