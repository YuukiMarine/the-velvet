/**
 * 卡墙的舞台：满幅的场景，加上牌底下那块铭牌。同伴的牌墙、组织的名册墙共用。对照三作抽牌、升级那几屏：
 *   蓝 —— P3R 的 Shuffle Time：蓝色切面，右下半日半月的面具；白衬线大字坐在一条带星的细白线上，青色方块写名字
 *   黄 —— P4R 的 Arcana：金色三角切面；深色大字被一条黑胶囊截住脚，胶囊里写名字；左下一堆深色碎片，压着荧光斜体的 Rank
 *   红 —— P5 升级那一屏：一条黑色斜带，白牌黑字写阿尔卡纳，等级是黄绿色的
 *   自定义 —— 主题色铺一层淡底
 */
import type { CSSProperties, ReactNode } from 'react';
import { motion } from 'motion/react';
import { fitPx, wordEm } from '@/components/cheer/fit';
import { starPts } from '@/components/p5r/kit';
import { SUN_RAYS, SunMoonFace } from '@/components/SuitCard';
import { useAppStore } from '@/store';
import { useAnyOverlayOpen } from '@/ui/overlayPause';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { WallSpinBackdrop } from '../WallSpinBackdrop';
import './bond-wall.css';
import { copyText } from '@/i18n/core';

const SPIN = { type: 'spring' as const, stiffness: 120, damping: 17 };

// ── 场景 ────────────────────────────────────────────────────────────────────

/** 半日半月的面具：外圈的芒每翻一张牌转一格。星象页的底板上也有一枚 */
export const Mask = ({ index }: { index: number }) => (
  <span className="bw-mask">
    <svg viewBox="0 0 200 200"><path className="m-day" d="M100 2a98 98 0 0 0 0 196Z" /></svg>
    <motion.svg viewBox="0 0 200 200" initial={false} animate={{ rotate: index * 15 }} transition={SPIN}><path className="m-ray" d={SUN_RAYS} /></motion.svg>
    <svg viewBox="0 0 200 200"><SunMoonFace /></svg>
  </span>
);

/** 每块切面一个 class，颜色在 bond-wall.css 里 */
export const FACETS = {
  p3: ['M-30 210 180-20H330L86 330Z', 'M120 230 320 10 430 120V330L250 420Z', 'M-20 330 120 200 230 300 70 452-20 420Z', 'M138 404 262 314 336 404Z', 'M0 474 390 330V600H0Z', 'M0 474 150 418 212 600H0Z'],
  p4: ['M0 0H128L195 150 62 236 0 116Z', 'M390 0H262L195 150 328 236 390 116Z', 'M128 0H262L195 150Z', 'M0 236 104 330 0 424Z', 'M390 206 286 318 390 440Z', 'M195 316 372 600H18Z', 'M195 316 286 462 195 600 104 462Z'],
  p5: ['M-10 158 116 122 118 114 400 40V322L246 356 244 364-10 424Z', 'M-10 178 180 128 90 398-10 420Z', 'M-10 428 214 377 216 370 400 327V333L218 378 216 385-10 440Z', 'M300 600 390 498V600Z', 'M0 0H92L0 58Z'],
};
/** 黄：左下那堆深色碎片 */
const SHARDS = ['M-10 20 52 34 150 100 172 190H-10Z', 'M-10 60 30 0 96 66 62 128Z', 'M44 24 128 34 96 118 62 128Z', 'M-10 96 62 128 40 190H-10Z', 'M62 128 150 104 176 190H74Z'];

/** 蓝：脚下的棋盘地，按透视算好画成平面图。用 CSS 真去转一块立体的地板，浏览器会给它单独留一层，后面的牌和字都得跟着另起一层 */
const TILE = 37, FAR = 7, WIDE = 19;
const floorAt = (x: number, back: number): string => { const s = 260 / (260 + back * 0.8387); return `${(x * s).toFixed(1)} ${(-back * 0.5446 * s).toFixed(1)}`; };
const FLOOR = Array.from({ length: FAR * WIDE * 2 }, (_, i) => { const row = Math.floor(i / (WIDE * 2)), col = (i % (WIDE * 2)) - WIDE; if ((row + col) % 2) return ''; const x = col * TILE, y = row * TILE; return `M${floorAt(x, y)}L${floorAt(x + TILE, y)}L${floorAt(x + TILE, y + TILE)}L${floorAt(x, y + TILE)}Z`; }).join('');

const Scene = ({ index, ring }: { index: number; ring: boolean }) => {
  const channel = useUiChannel(), bold = useBoldness();
  // 铭牌背后那枚星 / 水波：跟着翻牌转。放在场景里才会被舞台的边裁住，不把页面撑高
  const spin = <span className="bw-spin"><WallSpinBackdrop channel={channel} index={bold ? index : 0} neutralRing={ring} ringColor="rgb(var(--color-primary-rgb) / .16)" /></span>;
  if (channel === 'neutral') return <span aria-hidden className="bw-scene">{spin}</span>;
  return (
    <span aria-hidden className="bw-scene">
      {channel === 'p3' && <svg className="bw-floor" viewBox="-700 -77 1400 77" preserveAspectRatio="xMidYMax slice"><path d={FLOOR} /></svg>}
      {channel === 'p4' && <span className="bw-cloud" />}
      <svg className="bw-art" viewBox="0 0 390 600" preserveAspectRatio="xMidYMid slice">{FACETS[channel].map((d, i) => <path key={d} className={`f${i}`} d={d} />)}</svg>
      {channel === 'p5' && <span className="bw-dots" />}
      {channel === 'p3' && <Mask index={index} />}
      {spin}
    </span>
  );
};

/** 舞台：场景铺满，里面一层层往下排。关掉动效时全部静止；开着弹层时先停一停 */
export const BondStage = ({ index, children, box = false, full = false, ring = false, className = '' }: { index: number; children: ReactNode; /** 不满幅，只占自己那一格 */ box?: boolean; /** 整屏演出拿它当底：自己就是弹层，不跟着停；也不给背景图让位 */ full?: boolean; /** 自定义频道：铭牌背后加一圈虚线环（组织名册有，同伴墙没有） */ ring?: boolean; className?: string }) => {
  const channel = useUiChannel(), bold = useBoldness(), busy = useAnyOverlayOpen() && !full, wallpaper = useAppStore((s) => !!s.settings.backgroundImage) && !full;
  return (
    <div className={`bw bw-${channel === 'neutral' ? 'p0' : channel} ${className}`} data-box={box || undefined} data-full={full || undefined} data-still={bold ? undefined : ''} data-hold={busy || undefined} data-wallpaper={wallpaper || undefined}>
      <Scene index={index} ring={ring} />
      {children}
    </div>
  );
};

/** 当中那张牌旁边一明一灭的四角星 */
export const Sparkles = () => <span aria-hidden className="bw-sparks">{[0, 1, 2, 3, 4].map((i) => <i key={i} />)}</span>;

// ── 铭牌 ────────────────────────────────────────────────────────────────────

/** 阿尔卡纳的英文名去掉冠词，和游戏里一样短（The High Priestess → Priestess） */
export const arcanaWord = (en: string) => copyText(en).replace(/^The (?:High )?/, '').replace(/^Wheel of /, '');

export interface PlateProps {
  /** 换了一位就重放一遍进场 */ id: string;
  /** 大字（英文） */ word: string;
  title: string; /** 名字前面的星 */ star?: ReactNode; /** 名字本身带特效的时候给 */ name?: ReactNode;
  /** 等级，和名片状态轮着显示 */ badge?: ReactNode;
  /** 牌名 · 正逆位…… */ facts?: ReactNode[];
  text?: ReactNode; /** 有人在等你回应 */ alert?: ReactNode;
  children?: ReactNode;
}

/** 蓝频道那副衬线大写每个字母占几个字宽（量出来的）；首字母原大，后面的按 .75 */
const SERIF = [0.7, 0.66, 0.7, 0.8, 0.62, 0.58, 0.75, 0.8, 0.38, 0.45, 0.75, 0.6, 0.95, 0.78, 0.8, 0.62, 0.8, 0.72, 0.52, 0.66, 0.75, 0.7, 1, 0.7, 0.7, 0.6];
const serifEm = (word: string) => word.split(' ').reduce((n, w) => n + Array.from(w.toUpperCase()).reduce((m, c, i) => m + (SERIF[c.charCodeAt(0) - 65] ?? 1) * (i ? 0.75 : 1) - 0.045, 0.2), -0.2);

export const BondPlate = ({ id, word, title, star, name, badge, facts = [], text, alert, children }: PlateProps) => {
  const channel = useUiChannel(), list = facts.filter(Boolean);
  // 每个频道的大字、名字各有多宽的地方（按 390 宽算）。蓝的大字和名牌排在同一条线上，名牌占掉多少、大字就让多少，谁也不压谁
  const [nw, nbig] = channel === 'p3' ? [190, 19] : channel === 'p4' ? [226, 21] : channel === 'p5' ? [204, 29] : [310, 30], ns = Math.max(12, fitPx(title, nw, nbig));
  const [w, big, ratio] = channel === 'p4' ? [240, 54, 0.6] : channel === 'p5' ? [128, 42, 0.43] : [300, 13, 0.9];
  const ws = channel === 'p3' ? Math.min(92, Math.floor((331 - Math.max(104, wordEm(title) * ns + 32 + (star ? 21 : 0))) / Math.max(1, serifEm(word)))) : fitPx(word, w, big, ratio);
  return (
    <div className="bw-plate" style={{ '--ws': ws, '--ns': ns } as CSSProperties}>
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
