/**
 * 统计页中间那幅：五项属性各几级、叫什么称号。点一项，上面的牌子和下面的曲线都换成它；再点一次回到「你自己」。
 * 三个频道的画和升级画面（cheer/ranks.tsx）是同一幅：SocialP3 / SocialP4 / SocialP5；自定义是五行条。
 */
import { useRef, type CSSProperties } from 'react';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { t, useCopyVersion } from '@/i18n/core';
import type { AttributeId } from '@/types';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { useOnSight } from '@/utils/useOnSight';
import { say, type StatFace } from './face';
import { SocialP3 } from './SocialP3';
import { SocialP4 } from './SocialP4';
import { SocialP5 } from './SocialP5';
import type { Who } from './track';
import type { Member } from './useStatus';
import './status.css';

const vars = (o: Record<string, string | number>) => o as CSSProperties;
interface FiveProps { five: Member[]; who: Who; onPick: (id: Who) => void }

const faceOf = (m: Member): StatFace => ({ id: m.id as AttributeId, name: m.name, lv: m.lv, top: m.top, toward: m.toward, stars: m.stars, title: m.lead.name });
const DRAWN = { p3: SocialP3, p4: SocialP4, p5: SocialP5 };

const P0 = ({ five, who, onPick }: FiveProps) => (
  <div className="zt0-list">
    {five.map((m) => (
      <button key={m.id} type="button" aria-pressed={m.id === who} aria-label={say(faceOf(m))} onClick={() => onPick(m.id === who ? 'all' : m.id)} className="zt0-row" style={vars({ '--p': m.gauges[0].ratio })}>
        <span className="zt0-ico"><P5AttrGlyph id={m.id as AttributeId} size={20} color="currentColor" /></span>
        <span className="zt0-rn"><b>{m.name}<small>Lv.{m.lv}{m.stars > 0 && ` ★${m.stars}`}</small></b><em>{m.lead.name}</em><i aria-hidden /></span>
        <strong>{m.points}</strong>
      </button>
    ))}
  </div>
);

export const FiveStats = (props: FiveProps) => {
  useCopyVersion();
  const channel = useUiChannel(), bold = useBoldness(), box = useRef<HTMLElement>(null), wait = useOnSight(box, !bold), { five, who, onPick } = props;
  const Drawn = channel === 'neutral' ? null : DRAWN[channel];
  return (
    <section ref={box} className={`zt zt-p${channel === 'neutral' ? '0' : channel[1]} zt-five`} data-still={!bold || undefined} data-wait={wait || undefined} aria-label={t('stat.five.name')}>
      {Drawn ? (
        <div className="zt-in">
          <Drawn five={five.map(faceOf)} who={who} onPick={(id) => onPick(id === who ? 'all' : id)} />
          {channel === 'p3' && <p className="zt3-fh"><b>{t('stat.five.word')}</b><small>{t('stat.five.name')}</small></p>}
          <p className={`zt${channel[1]}-guide`}><span>{t('stat.five.pick')}</span></p>
        </div>
      ) : <P0 {...props} />}
    </section>
  );
};
