/**
 * 「总攻击」定格：一张整屏的画停 1.8 秒，不挡点击，由外面开关。
 *   蓝  P3R 的 DONE AND DUSTED.：平涂青，大圆弧里外两个颜色，歪着的巨字圈里描边、圈外实心，一只暗色的玻璃蝶带一片错位的影子
 *   黄  P4R 的谢幕舞台：蓝色追光、两块斜着的大屏（左边是眼镜特写）、荧光滚动字和红横幅，台上立着那台老电视
 *   红  P5R 的 THE SHOW'S OVER：红底，灰网点碎星，黑墨溅，竖着的铅字，一把短刀扎在星的正中
 *   其余 主题色斜带
 * 伤害数字是服务器回来那一刻才有的，挂上就砸下来。
 */
import { useId, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ModalPortal } from '@/components/ModalPortal';
import { useT } from '@/i18n/core';
import { inSlot } from '@/themepack/SlotScope';
import { formAttr, useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { zClass } from '@/utils/zIndex';
import { DaggerHero, FlyHero, TellyHero } from '@/components/hero/Hero';
import { Specs } from '@/components/hero/Telly';
import { useBoardScale } from './Cheer';
import { fitPx } from './fit';
import './cheer.css';
import './finish.css';

export interface FinishProps {
  open: boolean;
  /** 出手的是谁（人格名） */
  by: string;
  /** 一起出手的同伴 */
  partner?: string;
  /** 还没算出来就是 null */
  damage?: number | null;
  /** 召唤台词 */
  line?: string;
}
type Scene = Omit<FinishProps, 'open'> & { words: string[] };

/** 每个分句都短，就按标点断行；有一句太长就照常折行，免得标点掉到行首 */
const shortClauses = (s: string) => (s.match(/[^，。！？、；：…—]+[，。！？、；：…—]*/g) ?? []).every((c) => c.length <= 12);
const Info = ({ by, partner, damage, line, cls }: Omit<Scene, 'words'> & { cls: string }) => (
  <div className={`fi-in ${cls}`}>
    {typeof damage === 'number' && <b key={damage} className="fi-dm">{damage}</b>}
    <p className="fi-by" style={{ fontSize: fitPx(`${by}${partner ? ` × ${partner}` : ''}`, 330, 20) }}>{by}{partner && <> <i>×</i> {partner}</>}</p>
    {line && <p className="fi-ln" data-cl={shortClauses(line) || undefined}><span>「{line}」</span></p>}
  </div>
);
const FULL = { x: -1500, y: -900, width: 3400, height: 2700 };

const FinishP3 = ({ words, ...info }: Scene) => {
  const id = useId().replace(/[^a-z0-9]/gi, '');
  const ghost = (at: object) => <g {...at} transform="rotate(-14 195 440) skewX(-14)"><text x="70" y="440" fontSize="164">ALL-OUT</text><text x="66" y="582" fontSize="164">ATTACK</text></g>;
  return (
    <div className="fi3">
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
        <defs><clipPath id={id}><circle cx="338" cy="306" r="306" /></clipPath></defs>
        <rect {...FULL} fill="var(--fi3-out)" />{ghost({ className: 'fi3-solid' })}
        <g className="fi3-ring"><g clipPath={`url(#${id})`}><rect {...FULL} fill="var(--fi3-in)" />{ghost({ className: 'fi3-line' })}</g><circle cx="352" cy="296" r="368" fill="none" stroke="var(--fi3-in)" strokeWidth="7" /></g>
      </svg>
      <div className="fi3-fly"><FlyHero slot="hero.bust" pic="fi3-bust" className="fi3-wing" open={[0.92, 1]} data-flap="" /></div>
      <svg aria-hidden className="ch-art fi3-wave" viewBox="0 0 390 844"><path d="M-1500 640C-600 600-120 660 40 700s230 60 420-70c300-180 900-200 1500-190v1300H-1500Z" fill="var(--fi3-wave)" /><path d="M250 812 470 760v160H250Z" fill="var(--fi3-badge)" /></svg>
      <p aria-hidden className="fi3-w">{words.map((w, i) => <b key={i} style={{ '--i': i } as CSSProperties}>{w}</b>)}</p>
      <Info {...info} cls="fi3-in" />
    </div>
  );
};

const BARS = ['#e8203c', '#ff8a1c', '#ffee14', '#b6ff14', '#fff', '#2fe0f0', '#1f6fe8'];
const star4 = (x: number, y: number, r: number) => `M${x} ${y - r}Q${x + r * 0.14} ${y - r * 0.14} ${x + r} ${y}Q${x + r * 0.14} ${y + r * 0.14} ${x} ${y + r}Q${x - r * 0.14} ${y + r * 0.14} ${x - r} ${y}Q${x - r * 0.14} ${y - r * 0.14} ${x} ${y - r}Z`;
const star5 = (x: number, y: number, r: number, rot = 0) => `M${Array.from({ length: 10 }, (_, i) => { const a = ((i * 36 - 90 + rot) * Math.PI) / 180, q = i % 2 ? r * 0.42 : r; return `${(x + Math.cos(a) * q).toFixed(1)} ${(y + Math.sin(a) * q).toFixed(1)}`; }).join('L')}Z`;

/** 谢幕舞台：追光、两块斜大屏、红横幅、滚动字。左边那块屏里放什么由 pic 给，不给就是一副眼镜的特写 */
/** words 不给就只留两条色带：上面还要压一张明细表时，两边不会露出半截字 */
export const StageP4 = ({ words, pic }: { words?: string[]; pic?: ReactNode }) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), tick = words && `${words.join(' ')}   `;
  return (
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
        <defs>
          <linearGradient id={`b${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--fi4-sky-0)" /><stop offset=".62" stopColor="var(--fi4-sky-1)" /><stop offset="1" stopColor="var(--fi4-sky-0)" /></linearGradient>
          <linearGradient id={`s${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8a8a92" /><stop offset="1" stopColor="#3c3c46" /></linearGradient>
          <pattern id={`l${id}`} width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 0h3v1H0Z" fill="#000" opacity=".24" /></pattern>
          <pattern id={`t${id}`} width="54" height="54" patternUnits="userSpaceOnUse" patternTransform="rotate(8)"><path d="M0 0h27v27H0Zm27 27h27v27H27ZM27 0l13 0L27 13ZM54 13 40 27h14ZM0 40 14 54H0ZM27 27v13L14 27Z" fill="#fff" opacity=".12" /></pattern>
          <clipPath id={`a${id}`}><path d="M-60 60 262 14v470L-60 566Z" /></clipPath><clipPath id={`c${id}`}><path d="M276 70 520 22v470L276 520Z" /></clipPath>
        </defs>
        <rect {...FULL} fill={`url(#b${id})`} />
        <g className="fi4-beams ch-clip" fill="#bfe4ff"><path d="M318 26-420 900h260ZM318 26 40 1000h220ZM318 26 420 1000h220ZM318 26 860 820l80-160Z" opacity=".16" /></g>
        <g className="fi4-zoom ch-clip">
          <g clipPath={`url(#a${id})`}>
            <rect x="-80" y="0" width="360" height="580" fill="var(--fi4-lit)" />
            <g transform="rotate(-24 90 300)">{BARS.map((c, i) => <rect key={c} x="-300" y={30 + i * 30} width="900" height={i % 2 ? 16 : 26} fill={c} />)}{BARS.map((c, i) => <rect key={c} x="-300" y={430 + i * 26} width="900" height={i % 2 ? 22 : 12} fill={c} />)}</g>
            {pic ?? <g transform="translate(0 152) rotate(-8) scale(.76)"><Specs /></g>}
            <rect x="-80" y="0" width="360" height="580" fill={`url(#l${id})`} />
          </g>
          <g clipPath={`url(#c${id})`}><rect x="270" y="0" width="260" height="560" fill={`url(#s${id})`} /><rect x="270" y="0" width="260" height="560" fill={`url(#t${id})`} /><path d={star4(330, 264, 92)} fill="var(--fi4-lit)" /><path d={star4(372, 120, 34)} fill="var(--fi4-lit)" /><path d={`${star5(306, 150, 16, 12)}${star5(362, 392, 22, -14)}${star5(300, 420, 11)}`} fill="#fff" /><rect x="270" y="0" width="260" height="560" fill={`url(#l${id})`} /></g>
          <path d="M-60 60 262 14v470L-60 566ZM276 70 520 22v470L276 520Z" fill="none" stroke="#0b0d1c" strokeWidth="7" />
          <path d="M-900 640 190 492 1500 300v84L190 560-900 712Z" fill="var(--fi4-red)" />{tick && <><text className="fi4-red" transform="translate(196 548) rotate(-8.300)">STAR OF THE SHOW  STAR OF THE SHOW</text>
          <text className="fi4-tick" transform="translate(6 626) rotate(-7.700)">{tick.repeat(4)}</text></>}
        </g>
        <path d="M-1500 730-1500 1800H1900V560L390 640 0 690Z" fill="var(--fi4-floor)" />
        <path d="M0 690 390 640l-60 210H-60ZM150 672l78-10-110 300h-120Z" fill="#7fd4ff" opacity=".16" />
        <g className="fi4-flare"><circle cx="318" cy="26" r="34" fill="#dff4ff" opacity=".5" /><path d={star4(318, 26, 92)} fill="#fff" /></g>
      </svg>
  );
};
const FinishP4 = ({ words, ...info }: Scene) => (
  <div className="fi4">
    <StageP4 words={words} />
    <div className="fi4-set"><TellyHero slot="hero.bust" pic="fi4-bust" ears={[-62, 44]} /></div>
    <Info {...info} cls="fi4-in" />
  </div>
);

/** 溅开的一团：圆上长短不一的尖 */
const splat = (x: number, y: number, r: number, n: number, k: number) => `M${Array.from({ length: n * 2 }, (_, i) => { const a = (i / (n * 2)) * Math.PI * 2, w = Math.abs((Math.sin(i * 12.99 + k) * 43758.5) % 1), q = i % 2 ? r * (0.42 + w * 0.16) : r * (0.7 + w * 0.75); return `${(x + Math.cos(a) * q).toFixed(1)} ${(y + Math.sin(a) * q).toFixed(1)}`; }).join('L')}Z`;
const drops = (pts: [number, number, number][]) => pts.map(([x, y, r]) => `M${x - r} ${y}a${r} ${r * 0.8} 0 1 0 ${r * 2} 0a${r} ${r * 0.8} 0 1 0 ${-r * 2} 0Z`).join('');
const crack = (x: number, y: number, r: number, n: number, k: number) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 + ((Math.sin(i * 7.7 + k) * 100) % 1) * 0.18, q = r * (0.55 + Math.abs((Math.sin(i * 3.1 + k) * 999) % 1) * 0.6); return `M${(x + Math.cos(a - 0.05) * 26).toFixed(1)} ${(y + Math.sin(a - 0.05) * 26).toFixed(1)}L${(x + Math.cos(a) * q).toFixed(1)} ${(y + Math.sin(a) * q).toFixed(1)}L${(x + Math.cos(a + 0.05) * 26).toFixed(1)} ${(y + Math.sin(a + 0.05) * 26).toFixed(1)}Z`; }).join('');

/** 红底碎星：灰网点星、裂纹、墨溅、黑地板 */
/** ink = 左下那摊化掉的墨影；胜利结算那一屏文字框正好压在上头，就不画 */
export const StarP5 = ({ ink = true }: { ink?: boolean }) => {
  const id = useId().replace(/[^a-z0-9]/gi, '');
  return (
      <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
        <defs><pattern id={`d${id}`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="3.500" cy="3.500" r="1.700" fill="#000" /></pattern><clipPath id={`s${id}`}><path d={star5(176, 300, 318, 8)} /></clipPath></defs>
        <rect {...FULL} fill="var(--fi5-red)" />
        <path d="M-900 -900H700L560-90 380 6 300-20 210 44 120 18 40 96-900 210Z" fill="#ecebea" /><path d="M-900 60 60 40 150 4 40 74-900 170Z" fill="var(--fi5-red)" />
        <g className="fi5-star">
          <path d={star5(176, 300, 336, 8)} fill="#ecebea" /><path d={star5(176, 300, 318, 8)} fill="var(--fi5-gray)" />
          <g clipPath={`url(#s${id})`}><path d="M-200 300 500 520v300H-200Z" fill={`url(#d${id})`} opacity=".5" /><path d="M176 300 60-60 260 -60ZM176 300 600 250v130ZM176 300-90 520 20 640Z" fill="#fff" opacity=".07" /></g>
          <path d={crack(150, 232, 210, 26, 1)} fill="#000" /><path d={splat(150, 232, 58, 15, 2)} fill="var(--fi5-red)" />
        </g>
        {ink && <path d={`${splat(70, 560, 84, 17, 9)}${drops([[24, 470, 9], [150, 510, 7], [128, 470, 4], [10, 626, 13], [170, 590, 5]])}M40 560h34l-10 300H24ZM92 570h26l16 290H96Z`} fill="#000" />}
        <path className="fi5-floor ch-clip" d="M-1500 900-20 690 420 626 1900 400V1800H-1500Z" fill="#000" />
      </svg>
  );
};
const FinishP5 = ({ words, ...info }: Scene) => (
  <div className="fi5">
    <StarP5 />
    <p aria-hidden className="fi5-v" style={{ fontSize: fitPx(words.join(' '), 806, 92, 0.74) }}>{words.join(' ')}</p>
    <div className="fi5-knife"><DaggerHero slot="hero.bust" pic="fi5-bust" halo={16} /></div>
    <svg aria-hidden className="ch-art fi5-spl" viewBox="0 0 390 844"><path d={`${splat(368, 792, 100, 19, 3)}${drops([[268, 742, 7], [286, 700, 11], [318, 668, 6], [246, 790, 9], [350, 650, 8], [228, 724, 4]])}`} fill="#fff" /></svg>
    <Info {...info} cls="fi5-in" />
  </div>
);

const FinishPlain = ({ words, ...info }: Scene) => (
  <div className="fi0">
    <svg aria-hidden className="ch-art" viewBox="0 0 390 844"><path className="fi0-a" d="M-1500 640 390 250 1900 -60v280L390 520-1500 920Z" /><path className="fi0-b" d="M-1500 610 390 228 1900 -84v14L390 242-1500 624ZM-1500 936 390 536 1900 236v14L390 550-1500 950Z" /></svg>
    <p aria-hidden className="fi0-w">{words.map((w, i) => <b key={i} style={{ '--i': i } as CSSProperties}>{w}</b>)}</p>
    <Info {...info} cls="fi0-in" />
  </div>
);

const SCENES = { p3: FinishP3, p4: FinishP4, p5: FinishP5, neutral: FinishPlain } as const;
const KEYS = { p3: 'cheer.finish.p3', p4: 'cheer.finish.p4', p5: 'cheer.finish.p5', neutral: 'cheer.finish.neutral' } as const;

const FinishInner = ({ open, ...info }: FinishProps): ReactNode => {
  const t = useT(), skin = useUiChannel(), k = useBoardScale(open), bold = useBoldness(), Scene = SCENES[skin];
  return (
    <ModalPortal>
      <AnimatePresence>
        {open && (
          <motion.div
            aria-hidden data-form={formAttr(skin)} data-still={!bold || undefined}
            className={`ch-root fi pointer-events-none fixed inset-0 ${zClass.cutin} overflow-hidden`}
            exit={{ opacity: 0 }} transition={{ duration: 0.16 }}
          >
            <div className="ch-b" style={{ '--k': k } as CSSProperties}><Scene {...info} words={t(KEYS[skin]).split(' ')} /></div>
          </motion.div>
        )}
      </AnimatePresence>
    </ModalPortal>
  );
};
export const Finish = inSlot('celebrate', FinishInner);
