/** 自定义主题的庆祝画面：一张主题色的圆角卡，图案、等级、进度都在卡里。三幕共用 */
import type { CSSProperties } from 'react';
import { usePackImage } from '@/themepack/runtime';
import type { SceneProps } from './Cheer';
import { CrossStar } from './CrossStar';
import { Emblem } from './emblems';
import { fitPx } from './fit';

export const ScenePlain = ({ scene, heading, name, from, to, star, next, stats, points = 0, lines, emblem, meter, card, wish }: SceneProps) => {
  const hero = usePackImage('hero.bust'), kind = emblem ?? (scene === 'level' || scene === 'stat' ? 'star' : 'check');
  return (
    <div className="ch0">
      <div className="ch0-c">
        <div className="ch0-top" data-card={card ? '' : undefined}>{card ? <div>{card.face(112)}<i aria-hidden>{card.seal}</i></div> : hero ? <img src={hero} alt="" /> : <span>{wish ? <CrossStar skin="neutral" both={wish === 'both'} className="ch0-wish" /> : <Emblem kind={kind} />}</span>}</div>
        <p className="ch0-hd">{heading}</p>
        <p className="ch0-nm" style={{ fontSize: fitPx(name, 540, 26) }}>{name}</p>
        {to !== undefined && <p className="ch0-lv"><span>{star ? `★${from}` : `Lv.${from}`}</span><svg aria-hidden viewBox="0 0 24 24"><path d="M4 12h15M13 6l6 6-6 6" /></svg><b>{star ? `★${to}` : `Lv.${to}`}</b></p>}
        {points > 0 && <p className="ch0-pt">+{points}</p>}
        {meter && <p className="ch0-mt" style={{ '--p': `${meter.pct}%` } as CSSProperties}><b>{meter.value}</b><i />{meter.label && <small>{meter.label}</small>}</p>}
        {stats && <ul className="ch0-st">{stats.map((s) => <li key={s.id} data-up={s.up || undefined} style={{ '--p': `${Math.round((s.toward ?? 0) * 100)}%` } as CSSProperties}><b>{s.name}</b><i /><span>{s.lv}</span></li>)}</ul>}
        {next ? <p className="ch0-ln">离下一级还差 {next} 点</p> : null}
        {lines?.map((l, i) => <p key={i} className="ch0-ln">{l}</p>)}
      </div>
    </div>
  );
};
