/**
 * Keypad — 记账自带的数字键盘（第 38 批 s）。
 *
 * 系统数字键盘在记账里有三个毛病：弹出来就盖住半张表、有的机型没有小数点、不能连着加。
 * 这里换成自己的四列键盘，贴在表单底边：7 8 9 退格 / 4 5 6 + / 1 2 3 − / 再记 0 . 完成。
 *   · 数字键按下就生效（不等抬手），连打不丢；「完成 / 再记」抬手才算，按错能滑开；
 *   · 有没算完的式子（28+7）时「完成」变成「=」；
 *   · 按住退格 = 清空；
 *   · 电脑上直接敲键盘也行（useKeypadKeys）。
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { triggerLightHaptic } from '@/utils/feedback';
import { isPending, pressKey, settleExpr, type KeypadKey } from '@/utils/ledgerKeypad';
import { LkIcon } from './icons';
import { cx } from './parts';
import { copyText } from '@/i18n/core';

/** 按住多久算「清空」 */
const HOLD_MS = 480;

function Key({ label, className, disabled, onPress, onHold, onRelease, children }: {
  label?: string;
  className?: string;
  disabled?: boolean;
  /** 按下就触发（数字、加减、退格） */
  onPress?: () => void;
  onHold?: () => void;
  /** 抬手才触发（完成、再记）：它们会关掉这张表，按下就触发的话，抬手那一下会点到底下的东西 */
  onRelease?: () => void;
  children: ReactNode;
}) {
  const [down, setDown] = useState(false);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 这一下已经在按下时算过了：后面跟着来的 click 不再算（键盘 / 读屏触发的 click 前面没有按下） */
  const counted = useRef(false);
  const release = () => { setDown(false); if (hold.current) { clearTimeout(hold.current); hold.current = null; } };
  useEffect(() => () => { if (hold.current) clearTimeout(hold.current); }, []);
  return (
    <button
      type="button" aria-label={label} disabled={disabled} className={cx('lk-key lk-s', className, down && 'down')}
      onPointerDown={e => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        setDown(true);
        triggerLightHaptic();
        if (!onPress) return;
        counted.current = true;
        onPress();
        if (onHold) hold.current = setTimeout(() => { hold.current = null; triggerLightHaptic(); onHold(); }, HOLD_MS);
      }}
      onPointerUp={release} onPointerCancel={release} onPointerLeave={release}
      onClick={e => {
        const dup = counted.current && e.detail !== 0;
        counted.current = false;
        if (!dup) (onRelease ?? onPress)?.();
      }}
    >
      <span>{children}</span>
    </button>
  );
}

export interface KeypadProps {
  expr: string;
  onExpr: (next: string) => void;
  /** 「=」算出来不是正数（5−8）：金额条抖一下 */
  onBad?: () => void;
  goLabel?: string;
  goDisabled?: boolean;
  onGo: () => void;
  /** 左下角那个键：手动记是「再记」（存下这笔、接着记），核对 / 改账是「收起」，批量里是「下一笔」 */
  side: { label: string; run: () => void; disabled?: boolean };
  /** 可以是 0 和负数（对账） */
  signed?: boolean;
}

export function LkKeypad({ expr, onExpr, onBad, goLabel = '完成', goDisabled, onGo, side, signed }: KeypadProps) {
  const pending = isPending(expr);
  const settle = () => { const v = settleExpr(expr, signed); if (v) onExpr(v); else onBad?.(); };
  const k = (key: KeypadKey, cls?: string, label?: string, child?: ReactNode) => (
    <Key key={key} className={cls} label={label} onPress={() => onExpr(pressKey(expr, key, signed))}>{child ?? key}</Key>
  );
  return (
    // 按键不抢焦点：电脑上金额框还亮着光标，手机上不会把备注的键盘弹出来
    <div className="lk"><div className="lk-pad" role="group" aria-label="数字键盘" data-testid="ledger-keypad" onMouseDown={e => e.preventDefault()}>
      {k('7')}{k('8')}{k('9')}
      <Key label="退格，按住清空" className="sm" onPress={() => onExpr(pressKey(expr, 'back'))} onHold={() => onExpr('')}><LkIcon name="back" size={25} /></Key>
      {k('4')}{k('5')}{k('6')}{k('+', 'op', copyText('加'))}
      {k('1')}{k('2')}{k('3')}{k('-', 'op', copyText('减'), '−')}
      <Key className="sm" disabled={side.disabled} onRelease={side.run}>{side.label}</Key>
      {k('0')}{k('.', undefined, copyText('小数点'))}
      {pending
        ? <Key className="go eq" label="算出来" onRelease={settle}>=</Key>
        : <Key className={cx('go', goLabel.length > 4 && 'long')} disabled={goDisabled} onRelease={onGo}>{goLabel}</Key>}
    </div></div>
  );
}

const PHYSICAL: Record<string, KeypadKey> = { '+': '+', '-': '-', '.': '.', ',': '.', '。': '.', Backspace: 'back', Delete: 'clear' };

/**
 * 电脑键盘：表单开着、数字键盘升着、焦点不在别的输入框里时，直接敲数字就行。
 * 回车 = 完成（有式子没算完就先算）；焦点停在某个按钮上时回车 / 空格还归那个按钮。
 */
export function useKeypadKeys(active: boolean, p: Pick<KeypadProps, 'expr' | 'onExpr' | 'onBad' | 'onGo' | 'goDisabled' | 'signed'>) {
  const ref = useRef(p);
  ref.current = p;
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if (typing && !t!.hasAttribute('data-amount')) return;
      const { expr, onExpr, onBad, onGo, goDisabled, signed } = ref.current;
      if (e.key === 'Enter' || e.key === '=') {
        if (e.key === 'Enter' && t?.tagName === 'BUTTON') return;
        e.preventDefault();
        if (isPending(expr)) { const v = settleExpr(expr, signed); if (v) onExpr(v); else onBad?.(); return; }
        if (e.key === 'Enter' && !goDisabled) onGo();
        return;
      }
      const key = /^\d$/.test(e.key) ? (e.key as KeypadKey) : PHYSICAL[e.key];
      if (!key) return;
      e.preventDefault();
      onExpr(pressKey(expr, key, signed));
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active]);
}
