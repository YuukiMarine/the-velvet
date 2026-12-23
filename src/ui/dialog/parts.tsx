/**
 * 表单弹窗里到处要用的小件。样子按频道换（parts.css），写表单的人只管内容。
 *   Field 字段（标签 + 控件 + 说明）  Chips 单选 / 多选的小格子  CheckRow 勾选行  FormError 报错条
 *   SheetActions 底部那排按钮  AltButton 正文里的次要按钮  DangerButton 删除这一条  .vf-group 把几项归成一组的底板
 */
import { useEffect, useRef } from 'react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { t, copyText } from '@/i18n/core';
import './parts.css';

/** 一个字段。控件放在 children 里；不止一个控件（步进器、一排选项）时传 group，外层就不用 <label> 包，免得点空白处误触第一个；row = 标签在左、控件在右 */
export const Field = ({ label, hint, group = false, row = false, className = '', children }: { label: ReactNode; hint?: ReactNode; group?: boolean; row?: boolean; className?: string; children: ReactNode }) => {
  const Tag = group ? 'div' : 'label';
  return (
    <Tag className={`vf ${row ? 'vf-row' : ''} ${className}`} role={group ? 'group' : undefined} aria-label={group && typeof label === 'string' ? label : undefined}>
      <span className="vf-l">{label}</span>
      {children}
      {hint && <small className="vf-h">{hint}</small>}
    </Tag>
  );
};

/** 底部按钮一直看得见，结果却写在正文末尾：表单长的时候自己滚进来，不然像点了没反应 */
const useReveal = (children: ReactNode) => {
  const ref = useRef<HTMLParagraphElement>(null);
  const text = typeof children === 'string' ? children : !!children;
  useEffect(() => { if (text) ref.current?.scrollIntoView({ block: 'nearest' }); }, [text]);
  return ref;
};
/** 没成：报错条 */
export const FormError = ({ children }: { children?: ReactNode }) => {
  const ref = useReveal(children);
  return children ? <p ref={ref} role="alert" className="vf-err">{typeof children === 'string' ? copyText(children) : children}</p> : null;
};
/** 成了：一句回话，不抢眼 */
export const FormNote = ({ children }: { children?: ReactNode }) => {
  const ref = useReveal(children);
  return children ? <p ref={ref} role="status" className="vf-note">{typeof children === 'string' ? copyText(children) : children}</p> : null;
};

/** 放进 SheetModal 的 footer：左取消、右主操作 */
export const SheetActions = ({ ok, onOk, onCancel, cancel, busy = false, disabled = false, danger = false }: {
  ok: ReactNode; onOk: () => void; onCancel?: () => void; cancel?: ReactNode; busy?: boolean; disabled?: boolean; danger?: boolean;
}) => (
  <div className="flex gap-3">
    {onCancel && <button type="button" onClick={onCancel} disabled={busy} className="flex-1 rounded-xl bg-gray-100 disabled:opacity-50 dark:bg-gray-800">{cancel ?? t('dialog.cancel')}</button>}
    <button type="button" onClick={onOk} disabled={busy || disabled} aria-busy={busy || undefined} className={`flex-1 rounded-xl text-white disabled:opacity-50 ${danger ? 'bg-red-500' : 'bg-primary'}`}>{ok}</button>
  </div>
);

/** 勾选行：一个勾 + 一句话 + 一行说明，整行都能点 */
export const CheckRow = ({ checked, onChange, title, hint, disabled }: { checked: boolean; onChange: (v: boolean) => void; title: ReactNode; hint?: ReactNode; disabled?: boolean }) => (
  <label className="vf-check" data-on={checked || undefined}>
    <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    <span><b>{title}</b>{hint && <small>{hint}</small>}</span>
  </label>
);

export interface ChipItem<T> { value: T; label: ReactNode; disabled?: boolean }
/** 一排小格子：单选传一个值，多选传数组。cols = 平分成几列；big = 每格里有好几行字（模式卡） */
export const Chips = <T extends string | number>({ items, value, onPick, label, cols, big = false, className = '' }: {
  items: ChipItem<T>[]; value: T | T[]; onPick: (v: T) => void; label: string; cols?: number; big?: boolean; className?: string;
}) => (
  <div role="group" aria-label={label} className={`vf-chips ${big ? 'vf-big' : ''} ${className}`} style={cols ? { display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` } : undefined}>
    {items.map((it) => (
      <button key={it.value} type="button" className="vf-chip" disabled={it.disabled} aria-pressed={Array.isArray(value) ? value.includes(it.value) : value === it.value} onClick={() => onPick(it.value)}>{it.label}</button>
    ))}
  </div>
);

/** 正文里的次要按钮（主按钮直接写 .bg-primary） */
export const AltButton = ({ className = '', type = 'button', ...rest }: ButtonHTMLAttributes<HTMLButtonElement>) => <button type={type} {...rest} className={`vf-alt ${className}`} />;

/** 表单末尾的「删除这一条」 */
export const DangerButton = ({ onClick, disabled, children }: { onClick: () => void; disabled?: boolean; children: ReactNode }) => (
  <button type="button" onClick={onClick} disabled={disabled} className="vf-del">{children}</button>
);
