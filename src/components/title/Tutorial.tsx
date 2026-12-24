/**
 * 教学窗：快速上手的七张卡，一张一屏，压在标题画面上。
 *
 * 黄照 P4R 的 TUTORIAL：横贯整屏的一条黑带，左边九宫格的圆和内凹的星连成一片、只亮一颗荧光黄，标题在白条里，
 *   「」里的词是鲑红的，左下一张歪着的配图，右下一颗大圆键；
 * 红照 P5R 的 TUTORIAL：两块错开的灰板、剪报字的题头、右上角扎着一把白匕首、左下大号的 1/7、右下一枚白三角；
 * 蓝没有公开的教学画面，照 P3R 的 INFO 窗：藏青板，左上角被裁掉一角的纯蓝大字，一根细线勾的大符号（原作是叹号，这里是第几条），
 *   关键词青色，右下「✕ OK」；自定义主题就是一张干净的白卡。
 * 能点的都在：七个点哪个看哪张、左右划、上一条、跳过。返回键 = 上一条，退到头回上一步。
 */
import { useId, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { fitPx } from '@/components/cheer/fit';
import { Dagger } from '@/components/hero/Dagger';
import { ModalPortal } from '@/components/ModalPortal';
import { Ransom } from '@/components/p5r/Ransom';
import { copyText, useT } from '@/i18n/core';
import { useDialogBase, useDialogSkin } from '@/ui/dialog/base';
import { Mark } from '@/ui/Mark';
import type { MarkName } from '@/ui/marks';
import { formAttr } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { zClass } from '@/utils/zIndex';
import { useStage } from './useStage';
import './tutorial.css';

export interface GuideCard { title: string; word: string; mark: MarkName; points: string[] }

/** 「」里的词换个颜色 */
const Words = ({ text }: { text: string }) => <>{text.split(/(「[^」]*」|“[^”]*”)/).map((p, i) => (i % 2 ? <span key={i}>{p[0]}<em>{p.slice(1, -1)}</em>{p[p.length - 1]}</span> : p))}</>;

/* —— 黄：九宫格 —— */
const R = 22;
const TONE = [['a', 'b', 'c'], ['b', 'a', 'c'], ['', 'b', 'c']];
const STARS: Array<[x: number, y: number, tone: string]> = [[0, 1, 'a'], [1, 1, 'b'], [2, 1, 'a'], [3, 1, 'c'], [1, 2, 'b'], [2, 2, 'c'], [3, 2, 'c'], [2, 3, 'b']];
/** 第几条亮哪一颗：只走没被标题条和字压住的六颗，第六条绕回左边 */
const SPOT: Array<[row: number, col: number]> = [[1, 0], [0, 1], [1, 1], [0, 2], [2, 1], [1, 0], [0, 0]];
const gem = (x: number, y: number) => `M${x} ${y - R}A${R} ${R} 0 0 0 ${x + R} ${y}A${R} ${R} 0 0 0 ${x} ${y + R}A${R} ${R} 0 0 0 ${x - R} ${y}A${R} ${R} 0 0 0 ${x} ${y - R}Z`;
const Lattice = ({ at, of }: { at: number; of: number }) => {
  const [r, c] = SPOT[at % SPOT.length], x = (2 * c + 1) * R, y = (2 * r + 1) * R;
  return (
    <svg aria-hidden className="tut4-grid" viewBox="0 0 132 132" overflow="visible">
      {STARS.map(([i, j, k]) => <path key={`${i}${j}`} className={`tut4-${k}`} d={gem(i * R * 2, j * R * 2)} />)}
      {TONE.flatMap((row, j) => row.map((k, i) => k && <circle key={`${i}${j}`} className={`tut4-${k}`} cx={(2 * i + 1) * R} cy={(2 * j + 1) * R} r={R} />))}
      <path className="tut4-on" d={gem(R * 4, 0)} />
      <g key={at} className="tut4-spot" style={{ transformOrigin: `${x}px ${y}px` }}><path className="tut4-on" d={gem(x + R, y - R)} /><circle className="tut4-on" cx={x} cy={y} r={R} /><text x={x} y={y + 6} textAnchor="middle">{at + 1}/{of}</text></g>
    </svg>
  );
};

/* —— 红：灰板溅出来的几点漆，白三角 —— */
const SPLAT = 'M6 12C10 2 22 0 26 8 30 16 20 24 12 22 6 21 3 18 6 12ZM38 4C42 1 47 4 45 9 43 13 37 12 36 8ZM34 24C38 22 44 24 43 29 41 34 33 32 32 28ZM54 14C57 12 60 14 59 17 57 20 53 18 53 16Z';

const TutorialSkins: Record<'p3' | 'p4' | 'p5' | 'neutral', (p: { at: number; of: number; card: GuideCard; u: number }) => ReactNode> = {
  p3: ({ at, card }) => (
    <>
      <i aria-hidden className="tut3-panel"><b className="tut3-word">TUTORIAL</b><i className="tut3-wedge" /></i>
      <b aria-hidden key={at} className="tut3-no">{at + 1}</b>
      <b aria-hidden className="tut-latin" style={{ '--fs': `calc(var(--u) * ${fitPx(copyText(card.word), 150, 26, 0.66)})` } as CSSProperties}>{copyText(card.word)}</b>
    </>
  ),
  p4: ({ at, of, card }) => (
    <>
      <i aria-hidden className="tut4-band" />
      <Lattice at={at} of={of} />
      <b aria-hidden className="tut4-word">TUTORIAL</b>
      <i aria-hidden key={at} className="tut4-pic"><Mark name={card.mark} size={56} /></i>
    </>
  ),
  p5: ({ at, of, u }) => (
    <>
      <i aria-hidden className="tut5-plate" /><i aria-hidden className="tut5-plate2" />
      <Ransom text="TUTORIAL" seed="tut" tiles={0.4} className="tut5-word" />
      <svg aria-hidden className="tut5-splat" viewBox="0 0 64 36"><path d={SPLAT} /></svg>
      <Dagger halo={26} className="tut5-knife" style={{ height: 214 * u }} />
      <b aria-hidden key={at} className="tut5-no">{at + 1}<small>/{of}</small></b>
    </>
  ),
  neutral: ({ at }) => <b aria-hidden className="tut0-no">{String(at + 1).padStart(2, '0')}</b>,
};

export const Tutorial = ({ open, cards, at, dir, onTurn, onSkip, onDone, onBack }: {
  open: boolean; cards: GuideCard[];
  /** 看到第几张；往哪边翻过来的 */
  at: number; dir: number;
  onTurn: (i: number) => void; onSkip: () => void; onDone: () => void; onBack: () => void;
}) => {
  const skin = useDialogSkin(), live = useBoldness(), { w, h, u: tall } = useStage(), t = useT(), id = useId();
  // 手机横过来：窗改成扁的，说明排两列，字不能跟着缩没了
  const flat = w > h && h < 520, u = flat ? Math.min(h / (skin === 'p5' ? 500 : 450), w / 660) : tall;
  const { ref } = useDialogBase(open, onBack);
  const card = cards[at], last = at === cards.length - 1, title = copyText(card.title), go = last ? copyText('都看完了') : copyText('下一条');
  return (
    <ModalPortal>
      <AnimatePresence>
        {open && (
          <motion.div
            ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} data-form={formAttr(skin)} data-still={live ? undefined : ''} data-flat={flat || undefined}
            className={`tut tut-${{ p3: 3, p4: 4, p5: 5, neutral: 0 }[skin]} fixed inset-0 ${zClass.modal} overflow-hidden outline-none`} style={{ '--u': `${u}px` } as CSSProperties}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: live ? 0.14 : 0 }}
          >
            <motion.div
              className="tut-win" drag="x" dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={0.12} style={{ touchAction: 'pan-y' }}
              onDragEnd={(_, m) => { if (m.offset.x < -52) onTurn(at + 1); else if (m.offset.x > 52) onTurn(at - 1); }}
            >
              {TutorialSkins[skin]({ at, of: cards.length, card, u })}
              <h2 id={id} className="tut-cap"><span className="sr-only">快速上手 {at + 1}/{cards.length}：</span><b key={at}>{title}</b></h2>
              <div className="tut-body">
                {/* 七张卡长短不一，先按最长的把地方占住：翻页的时候窗和按钮都不跳 */}
                {cards.map((c) => <ul key={c.word} aria-hidden className="tut-text tut-hold">{c.points.map((p) => <li key={p}>{copyText(p)}</li>)}</ul>)}
                <AnimatePresence mode="wait" initial={false} custom={dir}>
                <motion.ul
                  key={at} className="tut-text" initial={live ? { opacity: 0, x: dir * 26 } : false} animate={{ opacity: 1, x: 0 }}
                  exit={live ? { opacity: 0, x: dir * -18, transition: { duration: 0.08 } } : { opacity: 0, transition: { duration: 0 } }} transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                >
                  {card.points.map((p) => <li key={p}><Words text={copyText(p)} /></li>)}
                </motion.ul>
                </AnimatePresence>
              </div>
              <button type="button" className="tut-go" onClick={last ? onDone : () => onTurn(at + 1)} aria-label={go}><i aria-hidden /><b aria-hidden>{skin === 'neutral' ? go : last ? t('welcome.ok') : t('welcome.next')}</b></button>
            </motion.div>
            <div className="tut-marks">{cards.map((g, i) => <button key={g.word} type="button" aria-label={`第 ${i + 1} 条：${copyText(g.title)}`} aria-current={i === at || undefined} onClick={() => onTurn(i)} />)}</div>
            <footer className="tut-foot">
              <button type="button" onClick={onBack}><i aria-hidden>◀</i>{at ? '上一条' : '返回'}</button>
              <button type="button" onClick={onSkip}><i aria-hidden>▶▶</i>跳过</button>
            </footer>
          </motion.div>
        )}
      </AnimatePresence>
    </ModalPortal>
  );
};
