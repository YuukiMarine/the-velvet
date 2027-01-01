/**
 * 战利品的终幕：水波纹环爆，巨字落下来，这一趟拿到的东西连效果一样一行列在底下，想看多久看多久。
 * 底图借「总攻击」定格的那几张（蓝的大圆弧、黄的谢幕舞台、红的碎星），主角的位置摆这次的牌。
 */
import type { CSSProperties, ReactNode } from 'react';
import { useBoardScale } from '@/components/cheer/Cheer';
import { StageP4, StarP5 } from '@/components/cheer/Finish';
import { SuitArt } from '@/components/SuitCard';
import { useT } from '@/i18n/core';
import { Mark } from '@/ui/Mark';
import { P5AttrGlyph } from '@/components/p5r/kit';
import type { UIChannel } from '@/ui/channel';
import { useUiChannel } from '@/ui/useUiChannel';
import { fitPx } from '@/components/cheer/fit';
import { easeOut, Paint } from '@/ui/Paint';
import type { LootCard } from './lootCards';

/** 四道环：第几毫秒出、走多久、最后多大、多粗、什么颜色。环放大的时候描边一样粗 */
const RINGS: [late: number, run: number, r: number, w: number, ink: string][] = [[0, 1050, 340, 16, '#fff'], [90, 1200, 430, 22, '--lt-ring'], [200, 1350, 520, 10, '#fff'], [260, 1450, 640, 14, '--lt-ring2']];
const Rings = ({ x, y }: { x: number; y: number }) => (
  <Paint still={0} draw={({ c, x0, y0, x1, y1, ink }, t) => {
    c.clearRect(x0, y0, x1 - x0, y1 - y0);
    let busy = false;
    for (const [late, run, r, w, color] of RINGS) {
      const p = (t - late) / run;
      if (p >= 1) continue;
      busy = true;
      if (p <= 0) continue;
      c.globalAlpha = p < 0.1 ? p * 9 : p < 0.4 ? 0.9 - ((p - 0.1) / 0.3) * 0.4 : Math.max(0, 0.5 * (1 - (p - 0.4) / 0.35));
      c.strokeStyle = color.startsWith('--') ? ink(color) : color; c.lineWidth = w;
      c.beginPath(); c.arc(x, y, r * (0.05 + 0.95 * easeOut(p, 2.6)), 0, Math.PI * 2); c.stroke();
    }
    return busy;
  }} />
);
/** 画在 svg 里的一张牌：(x, y) 是中心 */
const At = ({ card, x, y, w, rot, i = 0 }: { card: LootCard; x: number; y: number; w: number; rot: number; i?: number }) => (
  <g transform={`translate(${x} ${y}) rotate(${rot})`}>
    <g className="lt-pop" data-kind={card.kind} style={{ '--i': i } as CSSProperties}>
      <g transform={`scale(${w / 100}) translate(-50 -70)`}><rect className="lt-frame" width="100" height="140" /><g className="rt-card"><SuitArt {...card.art} /></g></g>
    </g>
  </g>
);

/** 底图：水波纹环爆、巨字、扇着摆的牌。终局领「英雄的证明」也用它 */
export const LootBack = ({ skin, cards, say }: { skin: UIChannel; cards: LootCard[]; /** 巨字换成别的 */ say?: string }) => {
  const t = useT();
  const words = (say ?? t(skin === 'neutral' ? 'cheer.finish.p3' : `cheer.finish.${skin}`)).split(' '), line = words.join(' ');
  const fan = cards.slice(0, 3), mid = (fan.length - 1) / 2;
  const big = <p aria-hidden className="lt-big">{words.map((w, i) => <b key={i} style={{ '--i': i } as CSSProperties}>{w}</b>)}</p>;
  return (
    <>
      {skin === 'p3' && (
        <>
          <svg aria-hidden className="ch-art lt3-back" viewBox="0 0 390 844">
            <rect className="a" x="-1500" y="-900" width="3400" height="2700" /><circle className="b" cx="338" cy="286" r="318" /><circle className="c" cx="352" cy="276" r="378" />
            <path className="d" d="M-1500 484C-600 444-120 486 40 522s230 56 420-74c300-180 900-200 1500-190v1500H-1500Z" />
          </svg>
          <Rings x={212} y={286} />{big}
        </>
      )}
      {skin === 'p4' && (
        <>
          <StageP4 words={words} pic={<><rect className="lt4-pic" x="-80" y="0" width="360" height="580" /><g className="lt4-rays">{[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => <path key={i} d="M112 270 86-160h52Z" transform={`rotate(${i * 30} 112 270)`} />)}</g>{fan.map((c, i) => <At key={i} card={c} x={112 + (i - mid) * 58} y={270 + Math.abs(i - mid) * 14} w={fan.length > 1 ? 112 : 142} rot={(i - mid) * 13 - 5} i={i} />)}</>} />
          <Rings x={195} y={210} />
        </>
      )}
      {skin === 'p5' && (
        <>
          <StarP5 /><Rings x={176} y={300} />
          <svg aria-hidden className="ch-art lt5-fan" viewBox="0 0 390 844">{fan.map((c, i) => <At key={i} card={c} x={248 + (i - mid) * 66} y={290 + Math.abs(i - mid) * 18} w={fan.length > 1 ? 122 : 156} rot={(i - mid) * 15 + 6} i={i} />)}</svg>
          <p aria-hidden className="lt5-v" style={{ fontSize: fitPx(line, 640, 84, 0.74) }}>{line}</p>
        </>
      )}
      {skin === 'neutral' && <><Rings x={195} y={250} />{big}</>}
    </>
  );
};

export const LootFinale = ({ cards, source, sp }: { cards: LootCard[]; source: ReactNode; sp: number }) => {
  const skin = useUiChannel(), k = useBoardScale(true);
  return (
    <div className="ch-b lt-end" style={{ '--k': k } as CSSProperties}>
      <LootBack skin={skin} cards={cards} />
      <div className="lt-got">
        <p className="lt-got-h"><b>{source}</b>{sp > 0 && <em>+{sp} SP</em>}</p>
        <ul>{cards.map((c, i) => (
          <li key={i} data-kind={c.kind} style={{ '--i': i } as CSSProperties}>
            <i aria-hidden>{c.art.mark ? <Mark name={c.art.mark} size={21} /> : c.art.pair?.map((id) => <P5AttrGlyph key={id} id={id} size={14} color="currentColor" />)}</i>
            <span><b>{c.name}</b><em>{c.facts.join(' · ')}</em><small>{c.text}</small></span>
          </li>
        ))}</ul>
        <p className="lt-tap">点一下继续</p>
      </div>
    </div>
  );
};
