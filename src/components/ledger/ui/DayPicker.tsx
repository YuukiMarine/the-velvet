/**
 * DayPicker — 「哪一天」（第 38 批 s）：自己画的日历，记账里所有选日期的地方共用这一张。
 *
 * 系统日期框在各家长得不一样：安卓是一个大弹窗、iOS 是滚轮、电脑是小浮层，而且都看不出哪天记过账。
 * 这里：今天 / 昨天 / 前天一点就走；下面一个月的格子，记过账的日子带小点；以后的日子浅一些，照样能选（提前记房租）。
 * 点月份标题换成十二个月 + 翻年，填好几年前买的东西不用一个月一个月往回翻。
 */
import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useBoldness } from '@/utils/boldness';
import { CAL_MIN_MONTH, WEEK_HEAD, calMaxMonth, clampMonth, dayText, monthCells, monthOfDay, nearDayName } from '@/utils/ledgerCalendar';
import { shiftDay } from '@/utils/ledgerPeriods';
import { shiftMonth, weekdayCN } from '@/utils/ledgerFormat';
import { LkIcon } from './icons';
import { LkBtn, cx } from './parts';
import { LkPop } from './Pop';

export function DayPicker({ open, onClose, value, onPick, today, marked, title = '哪一天', verb = '记到', max }: {
  open: boolean;
  onClose: () => void;
  /** 'YYYY-MM-DD'；'' = 还没选过 */
  value: string;
  onPick: (day: string) => void;
  today: string;
  /** 有记账的日子（下面带小点） */
  marked?: ReadonlySet<string>;
  title?: string;
  /** 确认钮上的动词：「记到 12 月 19 日 周六」 */
  verb?: string;
  /** 最晚能选到哪天（筛选用；不传 = 一年以后） */
  max?: string;
}) {
  const [sel, setSel] = useState(value || today);
  const [month, setMonth] = useState(monthOfDay(value || today));
  const [picking, setPicking] = useState<'day' | 'month'>('day');
  const [dir, setDir] = useState(0);
  const anim = useBoldness();
  useEffect(() => {
    if (!open) return;
    const v = value || today;
    setSel(v); setMonth(clampMonth(monthOfDay(v), today)); setPicking('day'); setDir(0);
  }, [open, value, today]);

  const maxMonth = max ? monthOfDay(max) : calMaxMonth(today);
  const cells = useMemo(() => monthCells(month), [month]);
  const go = (delta: number) => { setDir(Math.sign(delta)); setMonth(m => { const n = clampMonth(shiftMonth(m, delta), today); return n > maxMonth ? maxMonth : n; }); };
  const pick = (day: string) => { onPick(day); onClose(); };
  const [y, m] = month.split('-').map(Number);
  const quick = [today, shiftDay(today, -1), shiftDay(today, -2)];
  const near = quick.includes(sel);

  return (
    <LkPop
      open={open} onClose={onClose} title={title} testId="day-picker"
      foot={<LkBtn tone="pri" onClick={() => pick(sel)}>{verb} {dayText(sel, today)}</LkBtn>}
    >
      <div className="lk-chips" role="group" aria-label="最近几天">
        {quick.map(d => (
          <button key={d} type="button" className="lk-chip lk-s big" aria-pressed={d === sel} onClick={() => pick(d)}>{nearDayName(d, today)}</button>
        ))}
        {!near && <span className="lk-chip lk-s big" aria-hidden style={{ ['--bg' as string]: 'var(--lk-sel)', color: 'var(--lk-sel-ink)' }}>{weekdayCN(sel)} {Number(sel.slice(5, 7))}/{Number(sel.slice(8))}</span>}
      </div>

      <div className="lk-mon">
        <button type="button" className="nav lk-s" aria-label={picking === 'day' ? '上一个月' : '上一年'} disabled={month <= CAL_MIN_MONTH} onClick={() => go(picking === 'day' ? -1 : -12)}><LkIcon name="left" size={19} sw={2.2} /></button>
        <button type="button" className="ttl lk-tn" aria-expanded={picking === 'month'} onClick={() => setPicking(p => (p === 'day' ? 'month' : 'day'))}>
          {picking === 'day' ? `${y} 年 ${m} 月` : `${y} 年`}<LkIcon name={picking === 'day' ? 'down' : 'up'} size={15} sw={2.2} />
        </button>
        <button type="button" className="nav lk-s" aria-label={picking === 'day' ? '下一个月' : '下一年'} disabled={month >= maxMonth} onClick={() => go(picking === 'day' ? 1 : 12)}><LkIcon name="right" size={19} sw={2.2} /></button>
      </div>

      {picking === 'month' ? (
        <div className="lk-months" role="group" aria-label="选月份">
          {Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`).map((k, i) => (
            <button
              key={k} type="button" className="lk-chip lk-s big" aria-pressed={k === month} disabled={k > maxMonth || k < CAL_MIN_MONTH}
              style={k > maxMonth ? { opacity: 0.4 } : undefined}
              onClick={() => { setDir(0); setMonth(k); setPicking('day'); }}
            >{i + 1} 月</button>
          ))}
        </div>
      ) : (
        <>
          <div className="lk-cal" aria-hidden>{WEEK_HEAD.map(w => <span key={w} className="wk">{w}</span>)}</div>
          {/* 六行的高度固定留着：翻月时面板不会一跳一跳 */}
          <div style={{ minHeight: 262, overflow: 'hidden' }}>
            <AnimatePresence mode="wait" initial={false} custom={dir}>
              <motion.div
                key={month} className="lk-cal" role="group" aria-label={`${y} 年 ${m} 月`}
                initial={anim && dir ? { x: dir * 28, opacity: 0 } : false} animate={{ x: 0, opacity: 1 }}
                exit={anim && dir ? { x: dir * -28, opacity: 0 } : undefined} transition={{ duration: 0.12 }}
              >
                {cells.map((d, i) => d == null ? <span key={`b${i}`} /> : (
                  <button
                    key={d} type="button" disabled={!!max && d > max}
                    className={cx('lk-day', d > today && 'fut', d === today && 'today', marked?.has(d) && 'dot')}
                    aria-pressed={d === sel} aria-label={`${dayText(d, today)}${d === today ? '，今天' : ''}${marked?.has(d) ? '，有记账' : ''}`}
                    onClick={() => setSel(d)}
                  >
                    <span className="lk-s">{Number(d.slice(8))}<i /></span>
                  </button>
                ))}
              </motion.div>
            </AnimatePresence>
          </div>
        </>
      )}
    </LkPop>
  );
}
