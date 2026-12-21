/**
 * MonthDay — 选「每月几号」（第 38 批 s）：发薪日用横着滑的一排（DayStrip），账单日 / 还款日用弹出来的一格格（MonthDayPop）。
 * 以前是系统下拉框，安卓上弹出来是满屏一列 31 行。
 */
import { useEffect, useRef } from 'react';
import { LkBtn, cx } from './parts';
import { LkPop } from './Pop';

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);

export function DayStrip({ value, onChange, label }: { value: number; onChange: (day: number) => void; label: string }) {
  const row = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  // 选中的那天挪到中间
  useEffect(() => {
    const box = row.current;
    const el = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!box || !el) return;
    const left = el.offsetLeft - (box.clientWidth - el.offsetWidth) / 2;
    if (first.current || !box.scrollTo) box.scrollLeft = left; else box.scrollTo({ left, behavior: 'smooth' });
    first.current = false;
  }, [value]);
  return (
    <div ref={row} className="lk-strip" role="group" aria-label={label}>
      {DAYS.map(d => (
        <button key={d} type="button" className="lk-chip lk-s big lk-tn" aria-pressed={d === value} aria-label={`${d} 号`} onClick={() => onChange(d)}>{d}</button>
      ))}
    </div>
  );
}

export function MonthDayPop({ open, onClose, title, value, onPick }: {
  open: boolean;
  onClose: () => void;
  title: string;
  /** 0 = 没填 */
  value: number;
  onPick: (day: number) => void;
}) {
  const pick = (d: number) => { onPick(d); onClose(); };
  return (
    <LkPop
      open={open} onClose={onClose} title={title} testId="month-day-picker"
      foot={value > 0 ? <LkBtn onClick={() => pick(0)}>不填这一项</LkBtn> : undefined}
    >
      <div className="lk-cal" role="group" aria-label={title}>
        {DAYS.map(d => (
          <button key={d} type="button" className={cx('lk-day')} aria-pressed={d === value} aria-label={`每月 ${d} 号`} onClick={() => pick(d)}><span className="lk-s">{d}<i /></span></button>
        ))}
      </div>
      <p className="lk-fine pt-1">29、30、31 号碰到没有这天的月份，按月底算。</p>
    </LkPop>
  );
}
