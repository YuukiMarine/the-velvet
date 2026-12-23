/** 一天 24 小时的小轨道：通知页标出今天的几个提醒时段，助手页标出夜里不打扰的那段。四个频道的样子在 pieces.css（.cg-day） */
import type { CSSProperties } from 'react';
import { Mark } from '@/ui/Mark';

/** "HH:MM" → 当天第几分钟（格式不对给 0） */
export const minutesOf = (hhmm: string): number => {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm ?? '');
  return m ? Math.min(1439, Math.max(0, Number(m[1]) * 60 + Number(m[2]))) : 0;
};
const pct = (min: number) => `${((min / 1440) * 100).toFixed(2)}%`;

export interface DayTrackMark { id: string; time: string; on: boolean; label?: string }
/** 夜段：to 比 from 小就是跨过 0 点（22:30 → 08:30） */
export interface DayTrackBand { from: string; to: string; label?: string }

export const DayTrack = ({ marks = [], bands = [], now, ariaLabel }: { marks?: DayTrackMark[]; bands?: DayTrackBand[]; /** 现在几点（分钟）；不给就不画 NOW 线 */ now?: number; ariaLabel: string }) => {
  const nights = bands.flatMap((b) => {
    const from = minutesOf(b.from), to = minutesOf(b.to);
    return from <= to ? [[from, to]] : [[from, 1440], [0, to]];
  });
  const sorted = [...marks].sort((x, y) => minutesOf(x.time) - minutesOf(y.time));
  const note = bands.map((b) => b.label).filter(Boolean).join('　');
  return (
    <div role="img" aria-label={ariaLabel} className="cg-day" data-day-track data-now={now !== undefined || undefined}>
      <div className="cg-day-t">
        <u>{nights.map(([from, to]) => <i key={from} data-track-band style={{ left: pct(from), width: pct(to - from) }} />)}</u>
        {now !== undefined && <s data-track-now data-l={now < 60 || undefined} data-r={now > 1380 || undefined} style={{ left: pct(now) }} />}
        {sorted.map((m, i) => <b key={m.id} data-track-mark={m.on ? 'on' : 'off'} data-off={!m.on || undefined} title={m.label ? `${m.time} ${m.label}` : m.time} style={{ left: pct(minutesOf(m.time)), '--i': i } as CSSProperties} />)}
      </div>
      <span aria-hidden className="cg-day-h">{[0, 6, 12, 18, 24].map((h) => <i key={h} style={{ left: `${(h / 24) * 100}%` }}>{h}</i>)}</span>
      {note && <span aria-hidden className="cg-day-n"><Mark name="moon" size={13} />{note}</span>}
    </div>
  );
};
