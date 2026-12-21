/**
 * MoneyField + useMoneyPad — 一张表单里有好几个金额框时（预算、对账、账户额度），共用贴在底边的同一副数字键盘（第 38 批 s）。
 *
 *   const pad = useMoneyPad(isOpen, [{ id: 'limit', expr, onExpr }, …]);
 *   <SheetModal dock={pad.dock} footer={pad.up ? undefined : …}> <MoneyField label="这一期花多少" $={$} {...pad.bind('limit')} />
 *
 * 点哪个框，键盘就管哪个框；「下一个」顺着往下走。
 */
import { useEffect, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { springSoft } from '@/utils/motion';
import { LkKeypad, useKeypadKeys } from './Keypad';
import { MoneyValue } from './MoneyValue';
import { cx } from './parts';

export interface PadField {
  id: string;
  expr: string;
  onExpr: (next: string) => void;
  /** 可以是 0 和负数（对账） */
  signed?: boolean;
}

export function useMoneyPad(active: boolean, fields: readonly PadField[], opts: {
  /** 右下角那个键；不传 = 走到下一个框，最后一个框是「好了」 */
  go?: { label: string; run: () => void; disabled?: boolean };
  /** 有文字框正拿着系统键盘：先让位 */
  yielding?: boolean;
  /** 上面盖着别的面板：电脑键盘的敲击不归它 */
  paused?: boolean;
  onOpen?: () => void;
} = {}) {
  const [on, setOn] = useState<string | null>(null);
  const [bad, setBad] = useState(0);
  const at = fields.findIndex(f => f.id === on);
  const cur = at >= 0 ? fields[at] : undefined;
  const next = at >= 0 ? fields[at + 1] : undefined;
  const up = !!cur && !opts.yielding;
  const shake = () => setBad(n => n + 1);
  const go = opts.go ?? { label: next ? '下一个' : '好了', run: () => setOn(next?.id ?? null) };
  const setExpr = (v: string) => cur?.onExpr(v);
  // 键盘升起来以后，正在填的那格别被它挡住
  useEffect(() => {
    if (!active || !up || on == null) return;
    const t = window.setTimeout(() => {
      Array.from(document.querySelectorAll<HTMLElement>('[data-pad]')).find(el => el.dataset.pad === on)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, 260);
    return () => window.clearTimeout(t);
  }, [active, up, on]);
  useKeypadKeys(active && up && !opts.paused, { expr: cur?.expr ?? '', onExpr: setExpr, onBad: shake, onGo: go.run, goDisabled: go.disabled, signed: cur?.signed });

  return {
    /** 键盘升着：底栏按钮收起来 */
    up,
    on: up ? on : null,
    /** 换到这个框（null = 收起键盘） */
    set: setOn,
    bind: (id: string) => {
      const f = fields.find(x => x.id === id);
      return {
        padId: id,
        expr: f?.expr ?? '', onExpr: f?.onExpr ?? (() => {}), signed: f?.signed,
        on: up && on === id, bad: on === id ? bad : 0,
        onActivate: () => { opts.onOpen?.(); setOn(id); },
      };
    },
    dock: (
      <AnimatePresence initial={false}>
        {up && cur && (
          <motion.div key="pad" initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} transition={springSoft} style={{ overflow: 'hidden' }}>
            <LkKeypad
              expr={cur.expr} onExpr={setExpr} onBad={shake} signed={cur.signed}
              goLabel={go.label} goDisabled={go.disabled} onGo={go.run} side={{ label: '收起', run: () => setOn(null) }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    ),
  };
}

/** 一个金额框：上面一行小字，下面大数字 */
export function MoneyField({ padId, label, $, expr, onExpr, signed, on, bad, onActivate, size = 26, tone, empty, aria, className, side }: {
  /** useMoneyPad.bind 给的：键盘升起时靠它找到自己、滚进视野 */
  padId?: string;
  label?: ReactNode;
  $: string;
  expr: string;
  onExpr: (next: string) => void;
  signed?: boolean;
  on: boolean;
  bad?: number;
  onActivate: () => void;
  size?: number;
  /** 数字的颜色：想省下的钱用绿的 */
  tone?: 'good';
  empty?: string;
  /** 读屏念的名字；不传就用 label */
  aria?: string;
  className?: string;
  /** 右边再放点东西（「欠」「差 +¥20」） */
  side?: ReactNode;
}) {
  return (
    <div data-pad={padId} className={cx('lk-field lk-s lk-money', on && 'on', tone, className)}>
      <div className="grow">
        {label != null && <span className="k" aria-hidden>{label}</span>}
        <MoneyValue
          className="left" expr={expr} onExpr={onExpr} signed={signed} $={$} on={on} bad={bad} onActivate={onActivate} size={size} empty={empty}
          label={aria ?? (typeof label === 'string' ? label : '金额')}
        />
      </div>
      {side}
    </div>
  );
}
