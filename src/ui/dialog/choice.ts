/**
 * 选项列表的「光标」：三作的选择窗都有一条被点亮的选项，手指按到哪条就亮哪条。
 * 默认亮主操作；用键盘时光标跟着焦点走，亮着的永远就是回车会按下的那条。
 */
import { useState, type KeyboardEvent } from 'react';
import { lastInputByKey } from '@/utils/inputModality';

export interface DialogOption {
  label: string;
  /** cancel 退出；plain 普通；primary 主操作；danger 不可撤销 */
  kind: 'cancel' | 'plain' | 'primary' | 'danger';
  /** 现在点不了（冷却中、没登录）：照样列出来，原因写在 hint 里 */
  disabled?: boolean;
  onClick: () => void;
}

const firstPick = (options: DialogOption[]): number => {
  const main = options.findIndex((o) => o.kind === 'primary');
  if (main >= 0) return main;
  for (let i = options.length - 1; i >= 0; i--) if (options[i].kind === 'danger') return i;
  return options.length - 1;
};

/** first：一开始亮哪条，不给就亮主操作 */
export const useChoice = (options: DialogOption[], first?: number) => {
  const [at, setAt] = useState(() => first ?? firstPick(options));
  const [picked, setPicked] = useState(-1);
  return {
    at: Math.min(at, options.length - 1),
    bind: (i: number) => ({
      type: 'button' as const,
      disabled: options[i].disabled,
      'data-on': (i === at && !options[i].disabled) || undefined,
      'data-picked': i === picked || undefined,
      'data-kind': options[i].kind,
      onPointerDown: () => setAt(i),
      onFocus: () => { if (lastInputByKey()) setAt(i); },
      onClick: () => { setPicked(i); options[i].onClick(); },
    }),
    /** 上下键挪光标（挂在选项的容器上） */
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const rows = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:not([disabled])'));
      if (rows.length) rows[(rows.indexOf(document.activeElement as HTMLButtonElement) + step + rows.length) % rows.length].focus();
    },
  };
};
