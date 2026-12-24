/**
 * 抽牌的牌桌：今日塔罗、中长期占卜、追问都在它上面抽。对照三作的抽牌画面：
 *   蓝 —— P3R 的 Shuffle Time：深蓝切面，牌竖直站成一排，点中的那张大一圈、镶白边发光，右边露半张日月面具
 *   黄 —— P4R 的 Arcana：金色三角切面，牌一大两小、各歪各的
 *   红 —— P5 没有抽牌画面：同心五角星（首页、星象页原来就有的那枚）加黑、红、白，牌带白边往下甩
 *   自定义 —— 主题色铺一层淡底
 * 牌一直是同一批：换阶段只换每张牌的位置（--x --y 挪、--r 歪、--s 大小），
 * 所以「挑一张 → 别的退下去 → 挪到当中 → 翻开」「六张里挑三张 → 摆成牌阵」是一整串连着的动作，不是几张图来回切。
 */
import type { CSSProperties, ReactNode } from 'react';
import { FACETS, Mask, Sparkles } from '@/components/cooperation/wall/BondStage';
import { WallSpinBackdrop } from '@/components/cooperation/WallSpinBackdrop';
import { SlantBoard } from '@/components/p3r/SlantBoard';
import { useAppStore } from '@/store';
import type { UIChannel } from '@/ui/channel';
import { useAnyOverlayOpen } from '@/ui/overlayPause';
import { formAttr, useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { CardBack } from './CardBack';
import { TarotCardSVG } from './TarotCardSVG';
import type { Drawn } from './useDailyDraw';
import { useUnit } from './useUnit';
import '@/components/ledger/ui/parts';
import './astro.css';

const skinOf = (channel: UIChannel) => (channel === 'neutral' ? 'p0' : channel);

// ── 底 ──────────────────────────────────────────────────────────────────────

/** 三个页签共用的底：蓝频道是斜着抬起来的大板子，板面上画切面；别的频道画在页头下面那一段，往下化进页面自己的底色。quiet = 台面要铺满牌、或者上来就是字（占卜、档案），面具收起来，免得从牌缝里露半截 */
export const ArcanaGround = ({ quiet = false, children }: { quiet?: boolean; children: ReactNode }) => {
  const channel = useUiChannel(), bold = useBoldness(), busy = useAnyOverlayOpen(), u = useUnit();
  const wallpaper = useAppStore((s) => !!s.settings.backgroundImage), skin = skinOf(channel);
  // 红频道的红地收在铭牌后面：宽屏只往两边拉开，不跟着放大，不然红色一直铺到台面底下被切平
  const art = channel !== 'neutral' && <svg viewBox="0 0 390 600" preserveAspectRatio={channel === 'p5' ? 'none' : 'xMidYMin slice'}>{FACETS[channel].map((d, i) => <path key={d} className={`f${i}`} d={d} />)}</svg>;
  return (
    <SlantBoard className={quiet ? 'ar-board ar-quiet' : 'ar-board'} bed={<em className="ar-bed bw-p3">{art}<Mask index={0} /></em>}>
      <div className={`ar ar-${skin} bw-${skin} vf-page`} data-form={channel === 'p3' ? undefined : formAttr(channel)} data-still={bold ? undefined : ''} data-hold={busy || undefined} data-wallpaper={wallpaper || undefined} style={{ '--u': `${u}px`, '--un': u } as CSSProperties}>
        {channel !== 'p3' && <span aria-hidden className="ar-scene">{art}</span>}
        {children}
      </div>
    </SlantBoard>
  );
};

// ── 牌的位置 ────────────────────────────────────────────────────────────────

/** 离牌桌正中多远、歪几度、多大（1 = 156 × 250） */
export type Pose = readonly [x: number, y: number, r: number, s: number];
const p = (x: number, y: number, r: number, s: number): Pose => [x, y, r, s];

const THREE: Record<UIChannel, Pose[]> = {
  p3: [p(-119, 0, 0, 0.68), p(0, 0, 0, 0.68), p(119, 0, 0, 0.68)],
  p4: [p(-112, -6, 8, 0.78), p(12, 12, 0, 0.66), p(124, -4, -9, 0.66)],
  p5: [p(-116, 4, -6, 0.68), p(1, -8, 3, 0.68), p(118, 5, -4, 0.68)],
  neutral: [p(-116, 6, -5, 0.68), p(0, -4, 0, 0.68), p(116, 6, 5, 0.68)],
};
/** 围成一圈的时候圈心往下让多少：上面那张要露全 */
export const ROUND_Y = 22;
const LEAN: Record<UIChannel, number> = { p3: 0, p4: 4, p5: -4, neutral: 0 };

export const pose = {
  /** 叠成一摞 */
  pile: (i: number, s = 0.68): Pose => p(0, i * -2.5, (i - 1) * 1.6, s),
  /** 三张待选 */
  three: (channel: UIChannel, i: number, k = 1): Pose => { const [x, y, r, s] = THREE[channel][i]; return p(x * k, y * k, r, s * k); },
  /** 六张待选：两排 */
  six: (channel: UIChannel, i: number): Pose => p(((i % 3) - 1) * 108, i < 3 ? -69 : 69, channel === 'p3' ? 0 : [-4, 2, 5, 3, -2, -5][i] * (channel === 'neutral' ? 0.5 : 1), 0.52),
  /** 牌阵里的一位 */
  spread: (channel: UIChannel, i: number, n: number, k = 1): Pose => {
    const four = n > 3, step = four ? 89 : 119;
    return p((i - (n - 1) / 2) * step * k, -13, channel === 'p3' ? 0 : [-3, 2, -2, 3][i] * (channel === 'neutral' ? 0.5 : 1), (four ? 0.52 : 0.68) * k);
  },
  /** 等解读：三张围着法阵坐成一圈（左下、上、右下），底色坐当中；圈心在牌桌正中往下 ROUND_Y */
  round: (channel: UIChannel, i: number, n: number): Pose => {
    const four = n > 3, k = four ? i - 1 : i, s = four ? 0.37 : 0.42, tilt = { p3: 0, p4: 7, p5: 9, neutral: 4 }[channel];
    return k < 0 ? p(0, ROUND_Y + 6, 0, s) : p((k - 1) * 94, ROUND_Y + (k === 1 ? -98 : 52), (k - 1 || 0.3) * tilt, s);
  },
  /** 挑中的那张站到当中 */
  one: (channel: UIChannel, k = 1): Pose => p(0, 0, LEAN[channel], k),
  /** 没挑中的退下去 */
  away: (channel: UIChannel, i: number, n = 3): Pose => {
    const side = i % 3 === 1 ? (i < n / 2 ? -0.4 : 0.4) : (i % 3) - 1;
    return channel === 'p5' ? p(side * 300, 190, side * 60, 0.5) : p(side * 170, channel === 'p3' ? 60 : 150, channel === 'p3' ? 0 : side * 34, 0.5);
  },
};

// ── 牌桌 ────────────────────────────────────────────────────────────────────

export interface TableCard {
  id: string; seat: Drawn; pose: Pose;
  /** 翻开了 */ up?: boolean;
  /** on 挑中的；gone 退下去的 */ state?: 'on' | 'gone';
  /** 牌底下的字：牌阵里的位置 */ tag?: ReactNode;
  /** 第几个挑的 */ no?: number;
  /** 晚多少毫秒再翻（归位是大家一起） */ wait?: number;
}

const W = 156;

export const CardTable = ({ cards, height, turn = 0, mixing = false, ring, ringY = 0, slip, label, onTap, children }: {
  cards: TableCard[]; /** 牌桌多高（样稿像素） */ height: number;
  /** 牌背后那枚星、水波跟着它转一格 */ turn?: number; /** 正在洗牌 */ mixing?: boolean;
  /** 牌背后的法阵 */ ring?: ReactNode; /** 法阵的圆心比牌桌正中低多少 */ ringY?: number; /** 牌旁边挂的签 */ slip?: ReactNode;
  /** 读屏用：背面朝上的牌怎么叫 */ label?: (i: number) => string;
  onTap?: (i: number) => void; children?: ReactNode;
}) => {
  const channel = useUiChannel(), bold = useBoldness(), w = Math.round(W * useUnit());
  return (
    <div className="ar-table" data-mix={mixing || undefined} style={{ '--h': height, '--ry': ringY, '--cw': `${w}px` } as CSSProperties}>
      <span aria-hidden className="ar-spin"><WallSpinBackdrop channel={channel} index={bold ? turn : 0} neutralRing ringColor="rgb(var(--color-primary-rgb) / .2)" /></span>
      {ring && <div className="ar-ring">{ring}</div>}
      {cards.map((c, i) => {
        const [x, y, r, s] = c.pose, on = c.state === 'on', tap = !!onTap && c.state !== 'gone';
        const style = { '--x': x, '--y': y, '--r': `${r}deg`, '--s': s, '--i': i, '--d': `${c.wait ?? 0}ms` } as CSSProperties;
        const body = (
          <span className="ar-fly">
            <span className="ar-turn" data-up={c.up || undefined}>
              <span className="ar-back"><CardBack width={w} hoverable={false} /></span>
              {(c.up || on) && <span className="ar-face"><TarotCardSVG card={c.seat.card} orientation={c.seat.orientation} width={w} staticCard showOrientationTag={false} /></span>}
            </span>
            {on && <Sparkles />}
            {c.no !== undefined && <b className="ar-no">{c.no}</b>}
          </span>
        );
        return (
          <div key={c.id} className="ar-seat" data-state={c.state} style={style}>
            {/* 能不能点都是同一个按钮：换成别的元素，牌会整张重来，移动和翻面就断了 */}
            <button type="button" className="ar-card" disabled={!tap} aria-hidden={tap ? undefined : true} aria-label={tap ? label?.(i) : undefined} aria-pressed={tap ? on : undefined} onClick={() => onTap?.(i)}>{body}</button>
            {c.tag && <span className="ar-tag">{c.tag}</span>}
          </div>
        );
      })}
      {slip}
      {children}
    </div>
  );
};
