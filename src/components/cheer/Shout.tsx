/**
 * 战斗里的短喊话，都不挡点击：
 *   weak    打中弱点    蓝 P3R 的 WEAK!（青字错开白描边和蓝影，拖一串星）／黄 P4R 的荧光大带加「!!」／红 墨团上的剪报字。
 *                       它长在战斗画面里，落在敌人头顶那块空地，伤害数字留在敌人身上
 *   more    再动一次    右上角一小块，不占中间
 *   over    一场打完    两个大字盖住战场，过一会儿能点掉
 *   EyeCut  换上面具    眼神切入：蓝是玻璃碎片里的蝶翼眼斑，黄是错色电视条里的黑框眼镜，红是撕开的纸条里映着眼睛的刀身
 */
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';
import { motion } from 'motion/react';
import { ModalPortal } from '@/components/ModalPortal';
import { Ransom } from '@/components/p5r/Ransom';
import { useT } from '@/i18n/core';
import { usePackImage } from '@/themepack/runtime';
import { formAttr, useUiChannel } from '@/ui/useUiChannel';
import type { UIChannel } from '@/ui/channel';
import { useBoldness } from '@/utils/boldness';
import { zClass } from '@/utils/zIndex';
import { BladeEye, LensEye, PackEyes, WingEye } from './eyes';
import { useBoardScale } from './Cheer';
import { fitPx } from './fit';
import { Hot } from './p4';
import { Dots, Tiles } from './p5';
import './cheer.css';
import './finish.css';
import './shout.css';

const Stage = ({ children, onClick, cls = '' }: { children: (skin: UIChannel) => ReactNode; onClick?: () => void; cls?: string }) => {
  const skin = useUiChannel(), k = useBoardScale(true), bold = useBoldness();
  return (
    <ModalPortal>
      <motion.div
        aria-hidden data-form={formAttr(skin)} data-still={!bold || undefined} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}
        className={`ch-root sh-root ${cls} fixed inset-0 ${zClass.cutin} overflow-hidden ${onClick ? '' : 'pointer-events-none'}`} onClick={onClick}
      >
        <div className="ch-b" style={{ '--k': k } as CSSProperties}>{children(skin)}</div>
      </motion.div>
    </ModalPortal>
  );
};

/** P3R 的喊话字：青渐变压在白描边和蓝影上 */
const Word3 = ({ word, size, cls, stars, box = '0 0 390 230' }: { word: string; size: number; cls: string; stars?: boolean; box?: string }) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), at = { x: 200, y: 150, textAnchor: 'middle' as const, fontSize: size };
  return (
    <svg className={cls} viewBox={box}>
      <defs><linearGradient id={id} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="var(--sh3-a)" /><stop offset=".5" stopColor="var(--sh3-b)" /><stop offset="1" stopColor="#fff" /></linearGradient></defs>
      <g transform="rotate(-15 195 130)">
        <g className="sh3-t" transform="translate(34 0) skewX(-14)">
          <text {...at} dx="8" dy="8" fill="var(--sh3-c)" stroke="var(--sh3-c)" strokeWidth="6">{word}</text>
        </g>
        {/* 划过去的两道压在字的后面：盖在字上，R 会看成 P */}
        <path d="M150 84h52l-8 9h-52ZM250 128h140l-9 10H242Z" fill="var(--sh3-d)" />
        <g className="sh3-t" transform="translate(34 0) skewX(-14)">
          <text {...at} dx="-6" dy="-5" fill="none" stroke="#fff" strokeWidth="2.500">{word}</text><text {...at} fill={`url(#${id})`}>{word}</text>
        </g>
      </g>
      {stars && <g fill="none" stroke="var(--ch3-word)" strokeWidth="3"><path d="M250 128C300 112 340 96 372 66M262 138c40-6 74-12 100-22" /><path className="ch-tw" d="m374 104 4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1Z" fill="var(--ch3-word)" /><path className="ch-tw" d="m66 118 4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1Z" fill="var(--ch3-word)" /></g>}
    </svg>
  );
};

/** 放在 .bt-foe 里（BattleView）：画板宽 390，一格是战斗画面的 --u，底边对着影子头顶（见 shout.css） */
export const WeakCutIn = () => {
  const t = useT(), skin = useUiChannel(), bold = useBoldness(), id = useId().replace(/[^a-z0-9]/gi, ''), word = t('cheer.weak'), bare = word.replace(/!+$/, '');
  return (
    <motion.div aria-hidden className="sh-weak" data-still={!bold || undefined} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}>
      {skin === 'p3' ? <Word3 word={word} size={fitPx(word, 330, 96, 0.72)} cls="sh3-weak" box="0 34 390 170" stars />
        : skin === 'p4' ? (
          <svg viewBox="0 0 390 170"><g transform="translate(195 85) scale(.68) translate(-195 -387)">
            <defs><Dots id={id} r={3} s={9} /><linearGradient id={`g${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--sh4-a)" /><stop offset="1" stopColor="var(--sh4-b)" /></linearGradient></defs>
            <g transform="rotate(8 195 400)">
              <g className="sh4-band"><path d="M-1500 262H1900v250H-1500Z" fill="#14150a" /><path d="M-1500 298H1900v178H-1500Z" fill="var(--sh4-lime)" /><path d="M-1500 298H1900v30H-1500Z" fill={`url(#${id})`} opacity=".9" /><path d="M-1500 452H1900v24H-1500Z" fill="var(--sh4-deep)" opacity=".5" /><path d="M-1500 500H1900v4H-1500ZM-1500 270H1900v4H-1500Z" fill="var(--sh4-lime)" /></g>
              <g className="sh4-t" style={{ fontSize: fitPx(bare, 262, 124, 0.72) }}>{[9, 6, 3].map((d) => <text key={d} x={18 + d} y={438 + d} fill="var(--sh4-deep)">{bare}</text>)}<text x="18" y="438" fill={`url(#g${id})`} stroke="#14150a" strokeWidth="9" strokeLinejoin="round" paintOrder="stroke">{bare}</text></g>
              <g className="sh4-bang" stroke="#14150a" strokeWidth="5" strokeLinejoin="round" transform="translate(14 -4)"><path d="M318 226h38l-26 136h-34ZM370 226h38l-26 136h-34Z" fill="#fff" /><path d="M310 268h38l-6 32h-38ZM362 268h38l-6 32h-38Z" fill="var(--sh4-lime)" /><path d="M292 378h34l-7 34h-34ZM344 378h34l-7 34h-34Z" fill="var(--ch4-pipe-0)" /></g>
            </g>
          </g></svg>
        ) : skin === 'p5' ? (
          <>
            <svg viewBox="0 0 390 170"><g transform="translate(195 85) scale(.72) translate(-195 -423)"><g className="ch5-shards" fill="var(--p5-red-lit, #e4001b)"><path d="M150 400-420 200l560 250ZM240 380 760 190 250 420ZM170 470-120 900 220 470ZM250 460 620 820 230 470Z" /></g><path className="sh5-ink" d="M44 430 14 396l46-4-22-50 62 26 4-52 42 38 34-60 26 58 62-44 0 54 70-20-30 48 62 6-50 34 46 40-64-6 14 48-62-28-14 50-46-38-34 56-28-54-56 40 6-54-66 12 32-44Z" fill="#000" stroke="#fff" strokeWidth="6" strokeLinejoin="round" /></g></svg>
            <p className="sh5-w"><Ransom text={bare} tiles={0.5} style={{ fontSize: `calc(${fitPx(bare, 250, 74, 0.92) * 0.72} * var(--u))` }} /></p>
          </>
        ) : <p className="sh0-w">{word}</p>}
    </motion.div>
  );
};

/** 1 MORE：右上角一小块 */
export const OneMoreFlash = () => {
  const t = useT(), id = `m${useId().replace(/[^a-z0-9]/gi, '')}`, word = t('cheer.more'), [n = '', ...rest] = word.split(' '), tail = rest.join(' ');
  return (
    <Stage cls="sh-more">
      {(skin) => skin === 'p3' ? <Word3 word={`${word}!`} size={fitPx(word, 300, 74, 0.66)} cls="sh3-more" />
        : skin === 'p4' ? (
          <svg className="sh4-more" viewBox="0 0 260 150" overflow="visible"><defs><linearGradient id={id} x1="0" y1="0" x2=".25" y2="1"><stop offset="0" stopColor="var(--ch4-hot-0)" /><stop offset="1" stopColor="var(--ch4-hot-1)" /></linearGradient></defs>
            <g transform="rotate(-14 130 80)"><rect x="-10" y="82" width="500" height="34" rx="17" fill="var(--ch4-pipe-0)" /><rect x="26" y="66" width="500" height="46" rx="23" fill="var(--ch4-pipe-1)" /><path d="M50 89h500v23H50a23 23 0 0 1-20-11Z" fill="var(--ch4-pipe-2)" /><path d="M-40 60H500" stroke="var(--ch4-cy)" strokeWidth="2.500" /><g className="ch4-hot"><Hot id={id} className="ch4-n" x={24} y={104} fontSize={84}>{n}</Hot><Hot id={id} className="ch4-w" x={78} y={100} fontSize={fitPx(tail, 170, 46, 0.76)}>{tail}</Hot></g></g></svg>
        ) : skin === 'p5' ? <p className="sh5-more"><b>{n}</b><span><Ransom text={tail} tiles={0.5} style={{ fontSize: fitPx(tail, 150, 42, 0.92) }} /></span></p>
          : <p className="sh0-more">{word}!</p>}
    </Stage>
  );
};

/** 一场打完。0.9 秒后点一下直接收尾（计时器万一被打断，这层不会一直盖着） */
export const BattleOver = ({ onSkip }: { onSkip?: () => void }) => {
  const t = useT(), id = useId().replace(/[^a-z0-9]/gi, ''), words = t('cheer.over').split(' ');
  const [armed, setArmed] = useState(false);
  useEffect(() => { const h = setTimeout(() => setArmed(true), 900); return () => clearTimeout(h); }, []);
  return (
    <Stage cls="sh-over" onClick={armed && onSkip ? onSkip : () => {}}>
      {(skin) => <div data-testid="battle-finish">{skin === 'p3' ? (
        <>
          <svg className="ch-art" viewBox="0 0 390 844"><g transform="rotate(-10 195 420)"><g className="ch3-slide"><path d="M-1500 250H1900v330H-1500Z" fill="var(--ch3-deep)" /><path d="M-1500 250H1900v72H-1500Z" fill="var(--ch3-band)" /><path d="M-1500 242H1900v8H-1500Z" fill="var(--ch3-line)" /><path d="M-1500 580H1900v26H-1500Z" fill="var(--ch3-navy)" /></g></g></svg>
          <p className="ch3-word sh3-over">{words.map((w, i) => <b key={i} style={{ '--i': i, fontSize: fitPx(w, 350, 104, 0.74) } as CSSProperties}>{w}</b>)}</p>
        </>
      ) : skin === 'p4' ? (
        <svg className="ch-art" viewBox="0 0 390 844"><defs><linearGradient id={`h${id}`} x1="0" y1="0" x2=".25" y2="1"><stop offset="0" stopColor="var(--ch4-hot-0)" /><stop offset="1" stopColor="var(--ch4-hot-1)" /></linearGradient></defs>
          <g transform="rotate(-14 195 420)"><g className="ch4-pipe"><rect x="-14" y="462" width="1500" height="66" rx="33" fill="var(--ch4-pipe-0)" /><rect x="40" y="352" width="1500" height="150" rx="75" fill="var(--ch4-pipe-1)" /><path d="M115 427h1500v75H115a75 75 0 0 1-66-38Z" fill="var(--ch4-pipe-2)" /><path d="M-300 336H1500M120 520H1500" stroke="var(--ch4-cy)" strokeWidth="3" /><path d="M10 322H1500" stroke="var(--ch4-red)" strokeWidth="3" /></g>
            <g className="ch4-hot">{words.map((w, i) => <Hot key={i} id={`h${id}`} className="ch4-w" x={26 + i * 36} y={414 + i * 76} fontSize={fitPx(w, 296, 82, 0.76)}>{w}</Hot>)}</g></g></svg>
      ) : skin === 'p5' ? (
        <>
          <svg className="ch-art" viewBox="0 0 390 844"><defs><Dots id={`d${id}`} r={2.6} s={7} /></defs><rect x="-1500" y="-900" width="3400" height="2700" fill="#1a1a1a" /><rect x="-1500" y="-900" width="3400" height="2700" fill={`url(#d${id})`} /><g className="ch5-shards"><path d="M130 420-500 90 190 470ZM250 380 900 40 260 430ZM170 470-260 1000 240 480ZM260 460 760 900 220 470Z" fill="var(--p5-red-lit, #e4001b)" /><path d="M180 400-20-300 220 400ZM210 480 330 1200 180 480Z" fill="#fff" /></g></svg>
          <p className="ch5-paper sh5-over">{words.map((w, i) => <Tiles key={i} text={w} cls="ch5-row" size={fitPx(w, 330, 66, 0.98)} />)}</p>
        </>
      ) : <p className="sh0-w sh0-over">{words.map((w, i) => <b key={i}>{w}</b>)}</p>}</div>}
    </Stage>
  );
};

/** 撕开的一条：上下两边都是毛的 */
const torn = (top: number, bot: number, amp: number, k: number) => {
  const j = (i: number, s: number) => ((Math.sin(i * 12.9898 + s * 78.233 + k) * 43758.5453) % 1) * amp;
  const xs = Array.from({ length: 34 }, (_, i) => -60 + i * 16);
  return `M${[...xs.map((x, i) => `${x} ${(top - x * 0.16 + j(i, 1)).toFixed(1)}`), ...xs.reverse().map((x, i) => `${x} ${(bot - x * 0.1 + j(i, 2)).toFixed(1)}`)].join('L')}Z`;
};
export const EyeCut = ({ name, note, line }: { name: string; note: string; line?: string }) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), own = usePackImage('hero.bust');
  return (
    <Stage cls="sh-eye">
      {(skin) => (
        <>
          {skin === 'p3' && (
            <svg className="ch-art" viewBox="0 0 390 844">
              <defs><clipPath id={id}><path d="M-80 258 80 236 462 420 240 520-80 486Z" /></clipPath><linearGradient id={`b${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" /><stop offset="1" stopColor="var(--sh3-b)" /></linearGradient></defs>
              <g className="sh3-sh"><path d="M-80 214 150 206 500 430-80 330ZM-80 470 250 512 500 452 220 566-80 540Z" fill="var(--ch3-navy)" /></g>
              <g className="sh3-ey"><path d="M-80 258 80 236 462 420 240 520-80 486Z" fill="#fff" /><g clipPath={`url(#${id})`}>{own ? <><path d="M-80 120H500V600H-80Z" fill="var(--ch3-lit)" /><PackEyes src={own} x={-64} y={286} width={440} height={183} /></> : <WingEye id={id} />}</g><path d="M-80 258 80 236 462 420 240 520-80 486Z" fill="none" stroke="#fff" strokeWidth="6" /></g>
              <g className="sh3-bang"><path d="M334 214 392 196 338 398 306 404Z" fill="var(--ch3-navy)" transform="translate(9 7)" /><path d="M334 214 392 196 338 398 306 404ZM300 420 331 415 322 448 290 452Z" fill={`url(#b${id})`} stroke="var(--ch3-navy)" strokeWidth="4" /></g>
            </svg>
          )}
          {skin === 'p4' && (
            <svg className="ch-art" viewBox="0 0 390 844">
              <defs><clipPath id={id}><rect x="-24" y="300" width="438" height="178" rx="24" /></clipPath><pattern id={`l${id}`} width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 0h4v1.300H0Z" fill="#000" opacity=".26" /></pattern></defs>
              <g className="sh4-tv" transform="rotate(-6 195 390)"><rect x="-24" y="300" width="438" height="178" rx="24" fill="var(--ch4-cy)" transform="translate(-9 -9)" /><rect x="-24" y="300" width="438" height="178" rx="24" fill="var(--ch4-pk)" transform="translate(9 9)" />
                <g clipPath={`url(#${id})`}>{own ? <><path d="M-60 260H460V520H-60Z" fill="var(--ch4-sun)" /><PackEyes src={own} x={-30} y={296} width={450} height={190} /></> : <LensEye />}<path d="M-60 260H460V520H-60Z" fill={`url(#l${id})`} /></g><rect x="-24" y="300" width="438" height="178" rx="24" fill="none" stroke="#17120a" strokeWidth="7" /></g>
            </svg>
          )}
          {skin === 'p5' && (
            <svg className="ch-art" viewBox="0 0 390 844">
              <defs><clipPath id={id}><path d={torn(344, 520, 9, 3)} /></clipPath></defs>
              <g className="sh5-ey"><path d={torn(322, 546, 16, 1)} fill="#fff" /><path d={torn(336, 530, 12, 2)} fill="var(--p5-red-lit, #e4001b)" /><g clipPath={`url(#${id})`}>{own ? <><path d="M-60 200H480V640H-60Z" fill="#fff" /><PackEyes src={own} x={-20} y={292} width={440} height={270} /></> : <BladeEye id={id} />}</g></g>
            </svg>
          )}
          {skin === 'neutral' && <svg className="ch-art" viewBox="0 0 390 844"><path className="fi0-a" d="M-1500 520 390 330 1900 180v170L390 500-1500 690Z" /></svg>}
          <div className={`sh-nm sh-${skin}`}><b style={{ fontSize: fitPx(name, 330, 40) }}>{name}</b><p>{note}</p>{line && <p>「{line}」</p>}</div>
        </>
      )}
    </Stage>
  );
};

/** 换面具的轻量提示：第二次起只出一条小牌子 */
export const MaskChip = ({ children }: { children: ReactNode }) => <Stage>{(skin) => <p className={`sh-chip sh-${skin}`}>{children}</p>}</Stage>;
