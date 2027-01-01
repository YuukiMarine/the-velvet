/**
 * 战斗里的短喊话，都不挡点击：
 *   weak    打中弱点    蓝 P3R、黄 P4R 的 WEAK!（画法和逐格的出场在 callouts.tsx）／红 墨团上的剪报字，整个词一下砸到位，
 *                       退场照 P5R：炸开一团白的青的碎片，字一个个飞散。
 *                       它长在战斗画面里，落在敌人头顶那块空地，伤害数字留在敌人身上
 *   more    再动一次    右上角一小块，不占中间。黄的那条带和字也在 callouts.tsx 和 p4.tsx 的 Hot 里
 *   over    一场打完    两个大字盖住战场，过一会儿能点掉
 *   MaskFlash 换面具  平时的那一下光，不写字
 *   EyeCut  换上面具    每天、每个新区层的第一次，眼神切入：蓝是玻璃碎片里的蝶翼眼斑，黄是错色电视条里的黑框眼镜，红是撕开的纸条里映着眼睛的刀身
 */
import { useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react';
import { motion, useIsPresent } from 'motion/react';
import { ModalPortal } from '@/components/ModalPortal';
import { Ransom } from '@/components/p5r/Ransom';
import { useT } from '@/i18n/core';
import { usePackImage } from '@/themepack/runtime';
import { formAttr, useUiChannel } from '@/ui/useUiChannel';
import type { UIChannel } from '@/ui/channel';
import { useBoldness } from '@/utils/boldness';
import { zClass } from '@/utils/zIndex';
import { BladeEye, LensEye, PackEyes, WingEye } from './eyes';
import { Band4, Cut3, Weak4 } from './callouts';
import { useBoardScale } from './Cheer';
import { fitPx } from './fit';
import { Hot } from './p4';
import { Dots, Tiles } from './p5';
import { MaskArt } from '@/components/battle/codex/MaskArt';
import type { MaskId } from '@/types';
import './cheer.css';
import './finish.css';
import './shout.css';

/** 退场要演完的（黄的圆环、红的飞散）：前面不透明，最后一格才收 */
const leave = (held: number) => ({ opacity: held ? [1, 1, 0] : 0, transition: held ? { duration: held, times: [0, 0.96, 1] } : { duration: 0.12 } });
const Stage = ({ children, onClick, cls = '', held = 0 }: { children: (skin: UIChannel) => ReactNode; onClick?: () => void; cls?: string; held?: number }) => {
  const skin = useUiChannel(), k = useBoardScale(true), bold = useBoldness(), here = useIsPresent();
  return (
    <ModalPortal>
      <motion.div
        aria-hidden data-form={formAttr(skin)} data-still={!bold || undefined} data-out={!here || undefined} exit={leave(bold && skin === 'p5' ? held : 0)}
        className={`ch-root sh-root ${cls} fixed inset-0 ${zClass.cutin} overflow-hidden ${onClick ? '' : 'pointer-events-none'}`} onClick={onClick}
      >
        <div className="ch-b" style={{ '--k': k } as CSSProperties}>{children(skin)}</div>
      </motion.div>
    </ModalPortal>
  );
};

/** P5R 收场那一声：炸开一团白的青的碎片，剪报字各飞各的（飞散在 shout.css 里按第几个字给方向） */
const Burst = ({ cls, box }: { cls: string; box: string }) => (
  <svg className={`sh5-burst ${cls}`} viewBox={box}>
    <path d="M0-14 22-96 26-18 104-62 40 2 132 18 38 26 84 84 14 40-6 118-20 38-92 78-40 16-134 8-42-10-98-70-22-26Z" fill="#fff" />
    <path d="M-150-34-88-22-132-6ZM60-118 82-70 48-92ZM138 48 92 34 126 72ZM-52 104-30 60-22 98ZM-108-92-70-58-90-62Z" fill="var(--sh5-cy)" /><path d="M118-88 96-40 88-66ZM-128 62-80 40-98 72ZM22 126 18 74 40 96Z" fill="#000" />
  </svg>
);

/** 放在 .bt-foe 里（BattleView）：画板宽 390，一格是战斗画面的 --u，底边对着影子头顶（见 shout.css） */
export const WeakCutIn = () => {
  const t = useT(), skin = useUiChannel(), bold = useBoldness(), here = useIsPresent(), word = t('cheer.weak'), bare = word.replace(/!+$/, '');
  const rows = bare.length > 7 && /^\S+ \S+$/.test(bare) ? bare.split(' ') : [bare]; // 主题包换成两个词的长句：纸片分两行，不缩成一小条
  return (
    <motion.div aria-hidden className="sh-weak" data-still={!bold || undefined} data-out={!here || undefined} exit={leave(!bold ? 0 : skin === 'p4' ? 0.24 : skin === 'p5' ? 0.17 : 0)}>
      {skin === 'p3' ? <Cut3 word={word} max={300} size={92} tilt={-20} cy={86} cls="" box="0 0 390 170" />
        : skin === 'p4' ? <Weak4 word={word} />
          : skin === 'p5' ? (
            <>
              <svg viewBox="0 0 390 170"><g transform="translate(195 85) scale(.72) translate(-195 -423)"><g className="ch5-shards" fill="var(--p5-red-lit, #e4001b)"><path d="M150 400-420 200l560 250ZM240 380 760 190 250 420ZM170 470-120 900 220 470ZM250 460 620 820 230 470Z" /></g><path className="sh5-ink" d="M44 430 14 396l46-4-22-50 62 26 4-52 42 38 34-60 26 58 62-44 0 54 70-20-30 48 62 6-50 34 46 40-64-6 14 48-62-28-14 50-46-38-34 56-28-54-56 40 6-54-66 12 32-44Z" fill="#000" stroke="#fff" strokeWidth="6" strokeLinejoin="round" /></g></svg>
              <Burst cls="" box="-195 -85 390 170" />
              <p className="sh5-w sh5-fx" data-rows={rows.length > 1 || undefined}>{rows.map((r) => <Ransom key={r} text={r} tiles={0.5} style={{ fontSize: `calc(${Math.min(...rows.map((x) => fitPx(x, rows.length > 1 ? 300 : 250, 74, 0.92))) * 0.72} * var(--u))` }} />)}</p>
            </>
          ) : <p className="sh0-w">{word}</p>}
    </motion.div>
  );
};

/** 1 MORE：右上角一小块。前面的数字单独放大；主题包换成没有数字的说法，整句就按后半截的写法排 */
export const OneMoreFlash = () => {
  const t = useT(), id = `m${useId().replace(/[^a-z0-9]/gi, '')}`, word = t('cheer.more'), [, n = '', tail = word] = /^(\d{1,2})\s+(.+)$/.exec(word) ?? [];
  return (
    <Stage cls="sh-more" held={0.17}>
      {(skin) => skin === 'p3' ? <Cut3 word={`${word}!`} max={286} size={74} tilt={-15} cy={112} cls="sh3-more" box="0 0 390 230" />
        : skin === 'p4' ? (
          <svg className="sh4-more" viewBox="0 0 260 150" overflow="visible"><defs><linearGradient id={id} x1="0" y1="0" x2=".25" y2="1"><stop offset="0" stopColor="var(--ch4-hot-0)" /><stop offset="1" stopColor="var(--ch4-hot-1)" /></linearGradient></defs>
            <g transform="rotate(-16 130 80)"><Band4 x={44} y={92} h={35} tail={1.7} far={520} /><g className="ch4-hot">{n && <Hot id={id} className="ch4-n" late={33} edge={0.62} x={28} y={106} fontSize={94}>{n}</Hot>}<Hot id={id} className="ch4-w" edge={0.62} x={(n ? 47 : 26) + n.length * 39} y={97} fontSize={fitPx(tail, 176 - (n.length - 1) * 39, 50, 0.76)}>{tail}</Hot></g></g></svg>
        ) : skin === 'p5' ? <p className="sh5-more sh5-fx"><Burst cls="" box="-150 -120 300 240" />{n && <b>{n}</b>}<span><Ransom text={tail} tiles={0.5} style={{ fontSize: fitPx(tail, n ? 150 : 230, 42, 0.92) }} /></span></p>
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
          <svg className="ch-art" viewBox="0 0 390 844"><g transform="rotate(-10 195 420)"><g className="ch3-slide ch-clip" data-tilt=""><path d="M-1500 250H1900v330H-1500Z" fill="var(--ch3-deep)" /><path d="M-1500 250H1900v72H-1500Z" fill="var(--ch3-band)" /><path d="M-1500 242H1900v8H-1500Z" fill="var(--ch3-line)" /><path d="M-1500 580H1900v26H-1500Z" fill="var(--ch3-navy)" /></g></g></svg>
          <p className="ch3-word sh3-over">{words.map((w, i) => <b key={i} style={{ '--i': i, fontSize: fitPx(w, 350, 104, 0.74) } as CSSProperties}>{w}</b>)}</p>
        </>
      ) : skin === 'p4' ? (
        <svg className="ch-art" viewBox="0 0 390 844"><defs><linearGradient id={`h${id}`} x1="0" y1="0" x2=".25" y2="1"><stop offset="0" stopColor="var(--ch4-hot-0)" /><stop offset="1" stopColor="var(--ch4-hot-1)" /></linearGradient></defs>
          <g transform="rotate(-14 195 420)"><Band4 x={106} y={428} h={150} tail={2} />
            <g className="ch4-hot">{words.map((w, i) => <Hot key={i} id={`h${id}`} className="ch4-w" x={26 + i * 36} y={414 + i * 76} fontSize={fitPx(w, 296, 82, 0.76)}>{w}</Hot>)}</g></g></svg>
      ) : skin === 'p5' ? (
        <>
          <svg className="ch-art" viewBox="0 0 390 844"><defs><Dots id={`d${id}`} r={2.6} s={7} /></defs><rect x="-1500" y="-900" width="3400" height="2700" fill="#1a1a1a" /><rect x="-1500" y="-900" width="3400" height="2700" fill={`url(#d${id})`} /><g className="ch5-shards ch-clip"><path d="M130 420-500 90 190 470ZM250 380 900 40 260 430ZM170 470-260 1000 240 480ZM260 460 760 900 220 470Z" fill="var(--p5-red-lit, #e4001b)" /><path d="M180 400-20-300 220 400ZM210 480 330 1200 180 480Z" fill="#fff" /></g></svg>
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

/**
 * 换面具的那一下光：舞台左边甩出那张面具，背后一道本频道的光，不到半秒就走。不写字（名字就写在底下的面板上），也不挡点击。
 * 整屏的 EyeCut 太打断操作（12-31 作者），只留给每天第一次、或者刚进一个新区层的那一次，见 BattleModal。
 */
export const MaskFlash = ({ mask }: { mask: MaskId }) => (
  <Stage cls="sh-flash">{(skin) => (
    <span className={`mswap mswap-${skin}`}>
      <svg className="mswap-fx" viewBox="-160 -160 320 320" fill="none" overflow="visible">
        {skin === 'p3' && <><path className="beam" d="M-230 96-40-34 330-214 80 20-230 128Z" /><g className="wing l"><path className="a" d="M-10 0-146-104-128-14Z" /><path className="b" d="M-10 8-132 4-96 92Z" /></g><g className="wing r"><path className="a" d="M10 0 146-104 128-14Z" /><path className="b" d="M10 8 132 4 96 92Z" /></g><circle className="ring" r="104" /></>}
        {skin === 'p4' && <><g className="rays">{Array.from({ length: 12 }, (_, i) => <path key={i} className={i % 2 ? 'b' : 'a'} d="M0 0-25-168 25-168Z" transform={`rotate(${i * 30})`} />)}</g><circle className="ring" r="108" />{[[-118, -84, 20], [122, -62, 15], [96, 102, 12]].map(([x, y, r]) => <path key={x} className="star" d={`M${x} ${y - r}Q${x + r * 0.16} ${y - r * 0.16} ${x + r} ${y}Q${x + r * 0.16} ${y + r * 0.16} ${x} ${y + r}Q${x - r * 0.16} ${y + r * 0.16} ${x - r} ${y}Q${x - r * 0.16} ${y - r * 0.16} ${x} ${y - r}Z`} />)}</>}
        {skin === 'p5' && <><path className="b" d="M0-150 34-58 126-104 78-18 172 12 74 36 108 126 24 68 0 164-26 66-112 118-72 32-170 2-76-20-128-102-34-56Z" /><path className="a" d="M0-118 26-44 98-78 60-12 134 10 58 28 84 98 18 52 0 128-20 52-86 92-56 24-132 2-60-16-98-80-26-44Z" /><path className="cut" d="M-250 92-60-4 260-116 60 30-250 118Z" /></>}
        {skin === 'neutral' && <><circle className="disc" r="96" /><circle className="ring" r="118" /></>}
      </svg>
      <MaskArt id={mask} look={skin === 'neutral' ? 'p0' : skin} roomy className="mswap-m" />
    </span>
  )}</Stage>
);
