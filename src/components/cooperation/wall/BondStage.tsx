/**
 * 卡墙的舞台：满幅的场景，加上牌底下那块铭牌。同伴的牌墙、组织的名册墙共用。对照三作抽牌、升级那几屏：
 *   蓝 —— P3R 的 Shuffle Time：蓝色切面，右下半日半月的面具；白衬线大字坐在一条带星的细白线上，青色方块写名字
 *   黄 —— P4R 的 Arcana：金色三角切面；深色大字被一条黑胶囊截住脚，胶囊里写名字；左下一堆深色碎片，压着荧光斜体的 Rank
 *   红 —— P5 升级那一屏：一条黑色斜带，白牌黑字写阿尔卡纳，等级是黄绿色的
 *   自定义 —— 主题色铺一层淡底
 */
import type { CSSProperties, ReactNode } from 'react';
import { motion } from 'motion/react';
import { fitPx } from '@/components/cheer/fit';
import { starPts } from '@/components/p5r/kit';
import { useAppStore } from '@/store';
import { useAnyOverlayOpen } from '@/ui/overlayPause';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { WallSpinBackdrop } from '../WallSpinBackdrop';
import './bond-wall.css';

const SPIN = { type: 'spring' as const, stiffness: 120, damping: 17 };

// ── 场景 ────────────────────────────────────────────────────────────────────

/** 半日半月的面具：左半是太阳、右半是月亮，中间一张猫脸。外圈的芒每翻一张牌转一格 */
const Mask = ({ index }: { index: number }) => (
  <span className="bw-mask">
    <svg viewBox="0 0 200 200"><path className="m-day" d="M100 2a98 98 0 0 0 0 196Z" /></svg>
    <motion.svg viewBox="0 0 200 200" initial={false} animate={{ rotate: index * 15 }} transition={SPIN}>
      <path className="m-ray" d={Array.from({ length: 24 }, (_, i) => {
        const a = (i * 15 * Math.PI) / 180, p = (r: number, d: number) => `${(100 + r * Math.cos(a + d)).toFixed(1)} ${(100 + r * Math.sin(a + d)).toFixed(1)}`;
        return `M${p(64, -0.115)}L${p(i % 2 ? 84 : 96, 0)} ${p(64, 0.115)}Z`;
      }).join('')} />
    </motion.svg>
    <svg viewBox="0 0 200 200">
      <path className="m-mid" d="M100 26C78 26 66 36 58 48L40 22c-8 22-8 42-2 60-6 40 22 90 62 92Z" />
      <path className="m-deep" d="M100 26c22 0 34 10 42 22l18-26c8 22 8 42 2 60 6 40-22 90-62 92Z" />
      <path className="m-deep" d="M52 92c10-14 26-16 38 0-6 14-28 16-38 0ZM56 74c8-8 20-10 30-4-10-1-20 1-30 4ZM100 128H90l10 11ZM100 146c-6 8-16 8-22 1 8 3 15 1 22-6Z" />
      <path className="m-mid" d="M148 92c-10-14-26-16-38 0 6 14 28 16 38 0ZM144 74c-8-8-20-10-30-4 10-1 20 1 30 4ZM100 128h10l-10 11ZM100 146c6 8 16 8 22 1-8 3-15 1-22-6Z" />
    </svg>
  </span>
);

/** 每块切面一个 class，颜色在 bond-wall.css 里 */
const FACETS = {
  p3: ['M-30 210 180-20H330L86 330Z', 'M120 230 320 10 430 120V330L250 420Z', 'M-20 330 120 200 230 300 70 452-20 420Z', 'M138 404 262 314 336 404Z', 'M0 474 390 330V600H0Z', 'M0 474 150 418 212 600H0Z'],
  p4: ['M0 0H128L195 150 62 236 0 116Z', 'M390 0H262L195 150 328 236 390 116Z', 'M128 0H262L195 150Z', 'M0 236 104 330 0 424Z', 'M390 206 286 318 390 440Z', 'M195 316 372 600H18Z', 'M195 316 286 462 195 600 104 462Z'],
  p5: ['M-10 158 116 122 118 114 400 40V322L246 356 244 364-10 424Z', 'M-10 178 180 128 90 398-10 420Z', 'M-10 428 214 377 216 370 400 327V333L218 378 216 385-10 440Z', 'M300 600 390 498V600Z', 'M0 0H92L0 58Z'],
};
/** 黄：左下那堆深色碎片 */
const SHARDS = ['M-10 20 52 34 150 100 172 190H-10Z', 'M-10 60 30 0 96 66 62 128Z', 'M44 24 128 34 96 118 62 128Z', 'M-10 96 62 128 40 190H-10Z', 'M62 128 150 104 176 190H74Z'];

const Scene = ({ index, ring }: { index: number; ring: boolean }) => {
  const channel = useUiChannel(), bold = useBoldness();
  // 铭牌背后那枚星 / 水波：跟着翻牌转。放在场景里才会被舞台的边裁住，不把页面撑高
  const spin = <span className="bw-spin"><WallSpinBackdrop channel={channel} index={bold ? index : 0} neutralRing={ring} ringColor="rgb(var(--color-primary-rgb) / .16)" /></span>;
  if (channel === 'neutral') return <span aria-hidden className="bw-scene">{spin}</span>;
  return (
    <span aria-hidden className="bw-scene">
      {channel === 'p3' && <span className="bw-floor" />}
      {channel === 'p4' && <span className="bw-cloud" />}
      <svg className="bw-art" viewBox="0 0 390 600" preserveAspectRatio="xMidYMid slice">{FACETS[channel].map((d, i) => <path key={d} className={`f${i}`} d={d} />)}</svg>
      {channel === 'p5' && <span className="bw-dots" />}
      {channel === 'p3' && <Mask index={index} />}
      {spin}
    </span>
  );
};

/** 舞台：场景铺满，里面一层层往下排。关掉动效时全部静止；开着弹层时先停一停 */
export const BondStage = ({ index, children, box = false, ring = false, className = '' }: { index: number; children: ReactNode; /** 不满幅，只占自己那一格 */ box?: boolean; /** 自定义频道：铭牌背后加一圈虚线环（组织名册有，同伴墙没有） */ ring?: boolean; className?: string }) => {
  const channel = useUiChannel(), bold = useBoldness(), busy = useAnyOverlayOpen(), wallpaper = useAppStore((s) => !!s.settings.backgroundImage);
  return (
    <div className={`bw bw-${channel === 'neutral' ? 'p0' : channel} ${className}`} data-box={box || undefined} data-still={bold ? undefined : ''} data-hold={busy || undefined} data-wallpaper={wallpaper || undefined}>
      <Scene index={index} ring={ring} />
      {children}
    </div>
  );
};

/** 当中那张牌旁边一明一灭的四角星 */
export const Sparkles = () => <span aria-hidden className="bw-sparks">{[0, 1, 2, 3, 4].map((i) => <i key={i} />)}</span>;

// ── 铭牌 ────────────────────────────────────────────────────────────────────

/** 阿尔卡纳的英文名去掉冠词，和游戏里一样短（The High Priestess → Priestess） */
export const arcanaWord = (en: string) => en.replace(/^The (?:High )?/, '').replace(/^Wheel of /, '');

export interface PlateProps {
  /** 换了一位就重放一遍进场 */ id: string;
  /** 大字（英文） */ word: string;
  title: string; /** 名字前面的星 */ star?: ReactNode; /** 名字本身带特效的时候给 */ name?: ReactNode;
  /** 等级，和名片状态轮着显示 */ badge?: ReactNode;
  /** 牌名 · 正逆位…… */ facts?: ReactNode[];
  text?: ReactNode; /** 有人在等你回应 */ alert?: ReactNode;
  children?: ReactNode;
}

export const BondPlate = ({ id, word, title, star, name, badge, facts = [], text, alert, children }: PlateProps) => {
  const channel = useUiChannel(), list = facts.filter(Boolean);
  // 每个频道的大字、名字各有多宽的地方（按 390 宽算）
  const [w, big, ratio] = channel === 'p3' ? [318, 92, 0.58] : channel === 'p4' ? [240, 54, 0.6] : channel === 'p5' ? [128, 42, 0.43] : [300, 13, 0.9];
  const [nw, nbig] = channel === 'p3' ? [226, 19] : channel === 'p4' ? [226, 21] : channel === 'p5' ? [204, 29] : [310, 30];
  return (
    <div className="bw-plate" style={{ '--ws': fitPx(word, w, big, ratio), '--ns': Math.max(12, fitPx(title, nw, nbig)) } as CSSProperties}>
      {channel === 'p4' && <svg aria-hidden className="bw-shards" viewBox="-10 0 190 190">{SHARDS.map((d, i) => <path key={d} className={`f${i}`} d={d} />)}</svg>}
      <div key={id} className="bw-in">
        <span aria-hidden className="bw-line" />
        <div className="bw-top">
          <span aria-hidden className="bw-word"><b>{word.split(' ').map((x, i) => <span key={i}>{i > 0 && ' '}{x[0]}<i>{x.slice(1)}</i></span>)}</b></span>
          <div className="bw-who">
            <h3 className="bw-name">{star}{name ?? <span className="bw-cut">{title}</span>}</h3>
            {badge && <span className="bw-rank">{badge}</span>}
          </div>
        </div>
        {list.length > 0 && <p className="bw-facts">{list.map((x, i) => <span key={i}>{x}</span>)}</p>}
        {alert ? <p className="bw-text" data-hot="">{alert}</p> : text && <p className="bw-text">{text}</p>}
        {children}
      </div>
    </div>
  );
};

// ── 跳卡的刻度、操作提示 ────────────────────────────────────────────────────

const KEYS = ['M3 8l4-4v2.600h6V4l4 4-4 4V9.400H7V12Z', 'M10 3a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z', 'M8.500 2h3v6H15l-5 6-5-6h3.500Z'];
/** 三作画面右下角的按键提示：一枚小圆键，跟着两个字 */
export const KeyHints = ({ items }: { items: ReactNode[] }) => (
  <p className="bw-keys">{items.map((x, i) => <span key={i}><svg aria-hidden viewBox="0 0 20 16"><path d={KEYS[i % 3]} /></svg>{x}</span>)}</p>
);

/** 红频道刻度上当前那一张 */
export const TickStar = () => <svg aria-hidden viewBox="0 0 24 24"><polygon points={starPts(12, 12, 12, -90 + 8)} /></svg>;
