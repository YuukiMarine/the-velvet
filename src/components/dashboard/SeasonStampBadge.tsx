import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db';
import { seasonMarksOn } from '@/utils/calendar';
import { useShellChannel } from '@/ui/useUiChannel';
import { useAppStore } from '@/store';
import { P3R } from '@/components/p3r/kit';
import { copyText } from '@/i18n/core';

/**
 * 首页日期块上的岁时小签（第 6 轮）：当天是节气 / 节日才出现。
 * 用户口径：横排、和星期几一般大、不把问候区撑高。四频道各一套皮：蓝斜签 / 黄圆签 / 红朱签 / 中性签。
 * 当天记过一条就「收进岁时册」（实心），没记是虚线空签；点一下弹出卡上那句小注。
 */
export const SeasonStampBadge = ({ dateKey, className = '', align = 'left', pop = 'below' }: {
  dateKey: string;
  className?: string;
  /** 小注气泡朝哪边展开 */
  align?: 'left' | 'right';
  /** 小注气泡在小签上方还是下方（下方会被后面的卡压住时用上方） */
  pop?: 'above' | 'below';
}) => {
  // 一天可能有两张（2027 年七夕就是立秋）：名字并排写，点开各说各的
  const marks = useMemo(() => seasonMarksOn(dateKey), [dateKey]);
  const stamps = useLiveQuery(() => db.stamps.bulkGet(marks.map((m) => m.key)), [marks]);
  const [open, setOpen] = useState(false);
  const channel = useShellChannel();
  const dark = useAppStore((s) => !!s.settings.darkMode);
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => setOpen(false), 4500);
    return () => window.clearTimeout(t);
  }, [open]);
  if (!marks.length) return null;
  const collected = !!stamps?.length && stamps.every(Boolean);
  const label = marks.map((m) => copyText(m.name)).join(' · ');

  const P5_RED = 'var(--p5-red, #c00008)', P5_PAPER = 'var(--p5-paper, #f0e9df)', INK = '#0b0b0b';
  let chipStyle: React.CSSProperties;
  let chipClass = 'relative inline-flex h-[20px] shrink-0 items-center whitespace-nowrap px-1.5 text-[11.5px] font-black leading-none tracking-[0.06em] select-none transition-transform active:scale-95';
  if (channel === 'p3') {
    // 贴在日期牌的浪上：和旁边「上午」一个颜色（白天青、夜间浅绿、粉皮浅粉，跟着日期牌的变量走），蓝字印在蓝浪上是看不见的
    chipStyle = collected
      ? { background: 'var(--dt-slot, #12f0ff)', color: 'var(--dt-glow, #0422c8)', clipPath: 'polygon(4px 0, 100% 0, calc(100% - 4px) 100%, 0 100%)' }
      : { background: 'var(--dt-glow, #0422c8)', color: 'var(--dt-slot, #12f0ff)', outline: '1.5px dashed currentColor', outlineOffset: -1.5 };
  } else if (channel === 'p4') {
    // 小签挂在黄 / 紫舞台上（不在天空日期牌上了），字和虚线跟着夜间翻浅
    chipClass += ' rounded-full';
    chipStyle = collected
      ? { background: 'var(--ui-accent, #2e6be0)', color: '#ffffff', boxShadow: '0 1.5px 0 rgba(19,19,19,0.25)' }
      : dark
        ? { background: 'rgba(243,236,255,0.08)', color: '#f3ecff', border: '1.5px dashed rgba(243,236,255,0.55)' }
        : { background: 'rgba(19,19,19,0.06)', color: '#131313', border: '1.5px dashed rgba(19,19,19,0.6)' };
  } else if (channel === 'p5') {
    // 底下红一块黑一块，签子自己带底才看得清：没收的是黑底虚线，收了的是盖好朱印的白签
    chipStyle = collected
      ? { background: P5_PAPER, color: P5_RED, boxShadow: `1.5px 1.5px 0 ${INK}` }
      : { background: INK, color: P5_PAPER, border: `1.5px dashed ${P5_PAPER}` };
  } else {
    chipClass += ' rounded';
    chipStyle = collected
      ? { background: 'var(--color-primary)', color: '#fff' }
      // 问候卡的底就是主色掺灰，再用主色描一遍等于没写：字和虚线跟卡上的字一个颜色
      : { color: 'inherit', border: '1.5px dashed currentColor' };
  }
  // 小注气泡：P3 的 --ui-paper / --ui-ink 白天都是 #f6fbff（ink 是深舞台上的字色，不跟 paper 配对），
  // 拿它俩配就成了白底白字——P3 改用面板 / 墨两色（夜间、粉皮各自有值）
  const popStyle: React.CSSProperties = channel === 'p5'
    ? { background: P5_PAPER, color: INK, boxShadow: `0 0 0 2px ${INK}, 5px 5px 0 1px ${INK}`, borderRadius: 0 }
    : channel === 'p3'
      ? { background: P3R.panel, color: P3R.ink, borderTop: `2px solid ${P3R.magenta}`, borderRadius: 2, boxShadow: '0 10px 28px rgba(0,0,0,0.16)' }
      : { background: 'var(--ui-paper, #fff)', color: 'var(--ui-ink, #111)', boxShadow: '0 10px 28px rgba(0,0,0,0.16)' };

  return (
    <span className={`relative inline-flex ${className}`}>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }}
        aria-label={`${marks.map((m) => `${copyText(m.name)}：${copyText(m.note)}`).join(' ')}${collected ? '（已收进岁时册）' : ''}`}
        aria-expanded={open}
        className={chipClass}
        style={chipStyle}
      >
        {label}
      </button>
      {open && (
        <span
          role="status"
          className={`absolute z-40 w-[244px] rounded-xl px-3 py-2 text-left text-[12px] leading-relaxed ${pop === 'above' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'} ${align === 'right' ? 'right-0' : 'left-0'}`}
          style={popStyle}
        >
          {marks.map((m, i) => (
            <span key={m.key} className={`block text-balance ${i ? 'mt-1.5' : ''}`}>
              <b className="font-black">{copyText(m.name)}</b>
              <span className="mx-1 opacity-50">·</span>
              {copyText(m.note)}
            </span>
          ))}
          <span className="mt-1 block text-[11px] font-bold opacity-70">{collected ? '岁时册 · 已收录' : '今天记一条，就能收进岁时册'}</span>
        </span>
      )}
    </span>
  );
};
