/**
 * 朴素界面 + 蓝的首页日期行，照 V2.8.6 那版蓝色界面搬回来：大日期、月份星期、一道斜杠，右边是月相或天气。
 * 右边整块可以点，月相 ⇄ 天气，记在设置里；天气没配好也照样切过去说「去设置天气」，看着才不像点了没反应。
 */
import { motion } from 'motion/react';
import { SeasonStampBadge } from '@/components/dashboard/SeasonStampBadge';
import { P3R, slantClip } from '@/components/p3r/kit';
import { useSkyBadge } from '@/components/sky/useSkyBadge';
import { WeatherGlyph } from '@/components/sky/WeatherGlyph';
import { MONTH, WEEK } from '@/components/splash/day';
import { copyText } from '@/i18n/core';
import { toLocalDateKey } from '@/store';
import { useBoldness } from '@/utils/boldness';
import { useNow } from '@/utils/dayTime';
import { moonLitPath, moonPhaseOf } from '@/utils/moonPhase';

const Tile = ({ children }: { children: React.ReactNode }) => (
  <span aria-hidden className="relative flex h-11 w-12 shrink-0 items-center justify-center" style={{ background: P3R.cyanFaint, clipPath: slantClip(8) }}>
    {children}<i className="absolute right-[3px] top-[3px] h-[7px] w-[9px]" style={{ background: P3R.magenta, clipPath: 'polygon(30% 0, 100% 0, 70% 100%, 0 100%)' }} />
  </span>
);

const SkyBadge = ({ date }: { date: Date }) => {
  const { mode, toggle, weather, loading, error, errorKind, ready } = useSkyBadge(), bold = useBoldness();
  const { phase, name, illum, full } = moonPhaseOf(date), pct = Math.round(illum * 100), wet = mode === 'weather', off = !ready || errorKind === 'config';
  const word = !wet ? copyText(name) : copyText(!ready ? '去设置天气' : errorKind === 'config' ? '天气设置有误' : error ? '天气取不到' : loading || !weather ? '取数中…' : `${weather.temp}°C ${weather.text}`);
  const small = !wet ? `LUNAR ${pct}%` : off ? 'SET UP' : error ? 'RETRY' : `FEELS ${weather?.feelsLike ?? '--'}°`;
  return (
    <button type="button" onClick={toggle} aria-label={wet ? `天气 ${word}（点击切回月相）` : `月相 ${word}，亮面 ${pct}%（点击切到天气）`} className="ml-0.5 flex min-w-0 items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--p3r-blue,#1b57ff)]">
      <Tile>
        {wet ? <WeatherGlyph icon={weather?.icon} size={24} ink={P3R.ink} accent={P3R.blue} /> : (
          <svg viewBox="0 0 36 36" className="h-8 w-8">
            <circle cx="18" cy="18" r="15" fill="#0a1230" />
            <motion.path
              d={moonLitPath(phase, 15, 18)} fill={full ? '#ffcf1a' : P3R.cyan} transition={{ duration: 0.8, ease: [0.3, 0, 0.2, 1], delay: 0.2 }}
              initial={bold ? { clipPath: phase < 0.5 ? 'inset(0% 0% 0% 100%)' : 'inset(0% 100% 0% 0%)' } : false} animate={{ clipPath: 'inset(0% 0% 0% 0%)' }}
            />
          </svg>
        )}
      </Tile>
      <span className="flex min-w-0 flex-col gap-1 leading-none">
        <b className="truncate text-[13px] font-black leading-[1.1]" style={{ color: P3R.ink }}>{word}</b>
        <span className="text-[9px] font-black tracking-[0.16em]" style={{ color: P3R.blue }}>{small}</span>
      </span>
    </button>
  );
};

export const ClassicDate = () => {
  const now = useNow();
  return (
    <div className="mt-4 flex items-center gap-2.5" style={{ color: P3R.blue }}>
      <span className="text-[56px] font-black italic leading-none">{now.getDate()}</span>
      <span className="flex shrink-0 flex-col gap-0.5 text-[13px] font-black leading-none"><span>{MONTH[now.getMonth()].slice(0, 3).toUpperCase()}</span><span>{WEEK[now.getDay()]}</span></span>
      <SeasonStampBadge dateKey={toLocalDateKey(now)} className="self-center" />
      <i aria-hidden className="ml-1 h-10 w-[3px] shrink-0" style={{ background: P3R.blue, transform: 'skewX(-24deg)' }} />
      <SkyBadge date={now} />
    </div>
  );
};
