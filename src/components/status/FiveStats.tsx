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
const DRAWN = { p3: SocialP3, p4: SocialP4, p5: SocialP5 };

interface DialProps { faces: StatFace[]; who?: string; /** 没有就只是一幅画，不能点 */ onPick?: (id: AttributeId) => void; /** 摆在弹窗里：只留那幅画，不要大字和提示 */ mini?: boolean }

const P0 = ({ faces, who, onPick }: DialProps) => (
  <div className="zt0-list">
    {faces.map((m) => {
      const shared = { className: 'zt0-row', style: vars({ '--p': m.toward ?? m.lv / m.top }) };
      const body = (
        <>
          <span className="zt0-ico"><P5AttrGlyph id={m.id} size={20} color="currentColor" /></span>
          <span className="zt0-rn"><b>{m.name}<small>Lv.{m.lv}{m.stars > 0 && ` ★${m.stars}`}</small></b><em>{m.title}</em><i aria-hidden /></span>
          {m.points !== undefined && <strong>{m.points}</strong>}
        </>
      );
      return onPick ? <button key={m.id} type="button" aria-pressed={m.id === who} aria-label={say(m)} onClick={() => onPick(m.id)} {...shared}>{body}</button> : <div key={m.id} aria-hidden {...shared}>{body}</div>;
    })}
  </div>
);

/** 五项属性那幅画，连同它的底。统计页和在线同伴的名片（mini）共用 */
export const FiveDial = (props: DialProps) => {
  useCopyVersion();
  const { faces, who, onPick, mini } = props, channel = useUiChannel(), bold = useBoldness(), box = useRef<HTMLElement>(null), wait = useOnSight(box, !bold);
  const Drawn = channel === 'neutral' ? null : DRAWN[channel];
  return (
    <section
      ref={box} className={`zt zt-p${channel === 'neutral' ? '0' : channel[1]} zt-five${mini ? ' zt-mini' : ''}`} data-still={!bold || undefined} data-wait={wait || undefined}
      role={onPick ? undefined : 'img'} aria-label={onPick ? t('stat.five.name') : faces.map(say).join('，')}
    >
      {Drawn ? (
        <div className="zt-in">
          <Drawn five={faces} who={who} onPick={onPick} />
          {channel === 'p3' && !mini && <p className="zt3-fh"><b>{t('stat.five.word')}</b><small>{t('stat.five.name')}</small></p>}
          {!mini && <p className={`zt${channel[1]}-guide`}><span>{t('stat.five.pick')}</span></p>}
        </div>
      ) : <P0 {...props} />}
    </section>
  );
};

export const FiveStats = ({ five, who, onPick }: { five: Member[]; who: Who; onPick: (id: Who) => void }) => (
  <FiveDial
    faces={five.map((m) => ({ id: m.id as AttributeId, name: m.name, lv: m.lv, top: m.top, toward: m.toward, stars: m.stars, title: m.lead.name, points: m.points }))}
    who={who} onPick={(id) => onPick(id === who ? 'all' : id)}
  />
);
