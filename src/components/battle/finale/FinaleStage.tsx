/**
 * 终局的台子（FinalBossFinale 用）：只管画，不管走到哪一步。
 *
 * 颜色跟着剧情走：伪神的地盘是镀金的（三套频道共用，和顶阙显形一个颜色）；它把你打倒，全场黑掉；
 * 同伴每来一个，你自己频道的颜色就从脚下亮起来一圈；觉醒那一下整个铺开；最后它身上的金一块块裂掉。
 *   影子   三条血 = 它背后光环的三段，打空一条就掉一段；裂纹跟着多一道
 *   你     各频道的主角（玻璃蝶 / 老电视 / 匕首），被打倒时倒在地上，「不对」那句起站起来
 *   同伴   各自的塔罗牌：翻到台前说一句，再退到你身后站成一排
 */
import { useEffect, useState, type CSSProperties, type RefObject } from 'react';
import type { FinalePhase, TarotOrientation } from '@/types';
import type { UIChannel } from '@/ui/channel';
import { TAROT_BY_ID } from '@/constants/tarot';
import { TarotCardSVG } from '@/components/astrology/TarotCardSVG';
import { CardReverse } from '@/components/SuitCard';
import { DaggerHero, FlyHero, TellyHero } from '@/components/hero/Hero';
import { MyFace } from '@/components/hero/MyFace';
import { Foe } from '@/components/battle/stage/Foe';
import { Hall } from '@/components/battle/stage/Hall';
import { Strike } from '@/components/battle/stage/BattleHero';
import '@/components/battle/stage/battle.css';
import './finale.css';

/** 390×844 的画板缩到这块屏上是几倍 */
const scaleNow = () => Math.min(window.innerWidth / 390, window.innerHeight / 844, 1.3);
export const useFinaleScale = (on: boolean): number => {
  const [k, setK] = useState(scaleNow);
  useEffect(() => {
    if (!on) return;
    const fit = () => setK(scaleNow());
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [on]);
  return k;
};

// ── 光环：三段弧，一段一条血 ───────────────────────────────────────────────────
const pt = (r: number, deg: number) => { const a = ((deg - 90) * Math.PI) / 180; return `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`; };
const ARC = (i: number) => { const a = i * 120 - 56, b = i * 120 + 56; return `M${pt(158, a)}A158 158 0 0 1 ${pt(158, b)}L${pt(142, b)}A142 142 0 0 0 ${pt(142, a)}Z`; };
const TEETH = (i: number) => Array.from({ length: 9 }, (_, k) => { const d = i * 120 - 50 + k * 12.5; return `M${pt(162, d - 1.6)}L${pt(k % 4 ? 172 : 188, d)}L${pt(162, d + 1.6)}Z`; }).join('');
const GEM = (i: number) => `M${pt(166, i * 120)}L${pt(150, i * 120 + 5.5)}L${pt(134, i * 120)}L${pt(150, i * 120 - 5.5)}Z`;
const RAYS = Array.from({ length: 24 }, (_, i) => `M${pt(204, i * 15 - 0.7)}L${pt(i % 2 ? 430 : 620, i * 15 - 2.6)}L${pt(i % 2 ? 430 : 620, i * 15 + 2.6)}L${pt(204, i * 15 + 0.7)}Z`).join('');
const Halo = ({ bars }: { bars: number[] }) => (
  <svg viewBox="-220 -220 440 440" className="fn-halo" overflow="visible">
    <path className="rays" d={RAYS} />
    <g className="turn">{[0, 1, 2].map((i) => <g key={i} data-out={bars[i] <= 0 || undefined}><path className="arc" d={ARC(i)} /><path className="teeth" d={TEETH(i)} /><path className="gem" d={GEM(i)} /></g>)}</g>
  </svg>
);

// ── 裂纹：画在影子（Foe 第三档）的格子里 ──────────────────────────────────────
const CRACKS = [
  'M143 62 133 83 142 93 127 109 137 122 124 141 132 156 126 176M133 83 119 88M127 109 111 105M137 122 153 129 160 124',
  'M103 166 90 188 101 201 84 224 93 242 82 264M90 188 72 190M84 224 66 219 58 228',
  'M163 162 174 185 164 200 182 221 175 240 188 262M174 185 191 183 199 192M182 221 200 226',
  'M52 48 71 64 66 77 84 90 80 104M203 44 186 62 193 74 174 88 181 103M71 64 60 71M186 62 199 67',
];
/** 影子的眼睛：全场黑掉的时候只剩它们亮着 */
const EYES = 'M99 106c8-8 18-7 24 1-6 10-18 9-24-1ZM137 107c6-8 16-9 24-1-6 10-18 11-24 1Z';
const BOX = '-24 -14 308 280';

const HERO = { p3: FlyHero, p4: TellyHero, p5: DaggerHero } as const;
const Hero = ({ skin }: { skin: UIChannel }) => {
  if (skin === 'neutral') return <MyFace className="fn-face" />;
  const Art = HERO[skin];
  return <Art slot="hero.stand" pic="fn-own" />;
};

export interface StageAlly { id: string; arcanaId?: string; orientation?: TarotOrientation; face?: string; attr?: string }
export interface FinaleStageProps {
  skin: UIChannel; k: number; phase: FinalePhase; step: number;
  /** 三条血各剩多少，0–1 */
  bars: number[];
  /** 身上几道裂纹（第一道在面具上） */
  cracks: number;
  /** 正挨着打 */
  hurt: boolean;
  /** 打出来的数字：id 换了就再蹦一次 */
  hit: { id: number; value: number } | null;
  allies: StageAlly[];
  /** 站到第几位：小于它的已经在你身后，等于它的正在台前 */
  front: number;
  /** 按着「总攻击」 */
  holding: boolean;
  foe: RefObject<HTMLDivElement>;
}

export const FinaleStage = ({ skin, k, phase, step, bars, cracks, hurt, hit, allies, front, holding, foe }: FinaleStageProps) => {
  const n = Math.max(1, allies.length), arrived = Math.min(n, front + 1);
  /** 自己频道的颜色铺开多大（从脚下算起，屏幕对角的百分之几） */
  const lit = phase === 'allies' ? 16 + (arrived / n) * 44 : phase === 'awaken' || phase === 'cards' || phase === 'finish' ? 160 : 0;
  // 身后那一排：第一位站左边，第二位站右边，往外排；人多就靠拢一点
  const ranks = Math.ceil(n / 2), gap = Math.min(54, 116 / ranks);
  return (
    <div className="fn-stage">
      <div className="fn-gold"><Hall skin={skin} /></div>
      {lit > 0 && <div className="bt-root fn-mine" style={{ clipPath: `circle(${lit}% at 50% 72%)` }}><Hall skin={skin} /></div>}
      <div className="fn-foe" ref={foe}>
        <Halo bars={bars} />
        <span className="fn-foe-in">
          <Foe level={6} hurt={hurt} glitch={2} />
          <svg viewBox={BOX} className="fn-cracks"><g className="fo-body">{CRACKS.slice(0, cracks).map((d) => <g key={d}><path className="w" d={d} /><path className="n" d={d} /></g>)}</g></svg>
        </span>
        {skin !== 'neutral' && <Strike skin={skin} hurt={hurt} />}
      </div>
      <i className="fn-dark" />
      <svg viewBox={BOX} className="fn-eyes"><path d={EYES} /></svg>
      {hit && <b key={hit.id} className="fn-hit">{Array.from(String(hit.value)).map((c, i) => <i key={i} data-d={c} style={{ '--i': i } as CSSProperties}>{c}</i>)}</b>}
      <div className="fn-row">
        {allies.map((a, i) => {
          const side = i % 2 ? 1 : -1, rank = Math.floor(i / 2) + 1, x = side * (30 + rank * gap);
          return (
            <div
              key={a.id} className="fn-ally" data-at={i < front ? 'in' : i === front ? 'now' : 'wait'}
              style={{ width: 150 * k, '--x': x, '--y': 8 * rank, '--r': `${side * (3 + rank * 3.5)}deg`, '--z': 20 - rank, '--c': a.attr ? `var(--at-${a.attr})` : 'var(--fn-lit)', '--i': i } as CSSProperties}
            >
              {a.arcanaId && TAROT_BY_ID[a.arcanaId] ? <TarotCardSVG card={TAROT_BY_ID[a.arcanaId]} orientation={a.orientation} width={Math.round(150 * k)} staticCard showOrientationTag={false} faceOverride={a.face} /> : <span className="fn-back"><CardReverse /></span>}
            </div>
          );
        })}
      </div>
      <div className="fn-hero" data-up={phase !== 'crush' && !(phase === 'resolve' && step < 2) || undefined} data-skin={skin}><i className="fn-glow" /><Hero skin={skin} /></div>
      {holding && <i className="fn-rush" />}
    </div>
  );
};
