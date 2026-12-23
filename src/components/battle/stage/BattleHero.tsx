/**
 * 战斗里陪你上场的那件东西（主角是你自己，画面里只摆它）。
 *   p3  玻璃蝶。轮到你时它就是指令盘（见 BattleView 的 WheelArt），四条指令落在四片翅膀上；平时合起来停在血条左边，出手时冲向影子
 *   p4  戴眼镜的老电视，立在台边；出手时屏幕一闪，雷从天上劈下去
 *   p5  短刀，扎在地上；出手时飞出去，再从头顶落回来扎住
 * 主题包给了 hero.stand 就换成包里的人，照旧站在左下角。
 */
import { useState } from 'react';
import { Butterfly } from '@/components/hero/Butterfly';
import { Crack, Dagger } from '@/components/hero/Dagger';
import { Telly } from '@/components/hero/Telly';
import { usePackImage } from '@/themepack/runtime';
import './battle-hero.css';

type Skin = 'p3' | 'p4' | 'p5';
/** 数这个开关打开过几次：拿来当 key，动画就能一次次从头放 */
const useBeat = (on: boolean) => {
  const [was, setWas] = useState(on), [n, setN] = useState(on ? 1 : 0);
  if (on !== was) { setWas(on); if (on) setN(n + 1); }
  return n;
};

export const BattleHero = ({ skin, hurt }: { skin: Skin; hurt: boolean }) => {
  const own = usePackImage('hero.stand'), n = useBeat(hurt), go = n > 0 ? '' : undefined;
  if (own) return <div className="bt-hero bt-own"><img src={own} alt="" /></div>;
  if (skin === 'p3') return <div className="bt-hero bt-fly"><span key={n} data-go={go}><Butterfly open={[0.4, 0.92]} data-flap="quick" /></span></div>;
  if (skin === 'p4') return <div className="bt-hero bt-set"><span key={n} data-go={go}><Telly ears={[-62, 78]} /></span></div>;
  return (
    <div className="bt-hero bt-knife">
      <svg aria-hidden className="bt-crack" viewBox="-110 -110 220 220"><Crack fill="var(--bt-crack, #050505)" /></svg>
      <span key={n} data-go={go}><Dagger /></span>
    </div>
  );
};

const SHARDS = [[-150, 40, 24], [-96, -118, 200], [18, -150, 250], [128, -84, 320], [150, 46, 20], [66, 134, 80]];
/** 打中影子的那一下。p3：一道青白的弧光带碎片；p4：一道雷；p5：黑白红的炸口 */
export const Strike = ({ skin, hurt }: { skin: Skin; hurt: boolean }) => {
  const n = useBeat(hurt);
  if (!n) return null;
  return (
    <svg key={n} aria-hidden className="bt-cut" viewBox="-160 -160 320 320" fill="none" overflow="visible">
      {skin === 'p3' && <><path className="a" d="M-176 132C-70 34 40-66 178-140 66-34-44 62-176 132Z" /><path className="b" d="M-150 116C-60 34 40-54 150-118 54-32-40 50-150 116Z" />{SHARDS.map(([x, y, r]) => <path key={r} className="c" d="M0-13 9 8-9 8Z" style={{ transform: `translate(${x}px, ${y}px) rotate(${r}deg)` }} />)}</>}
      {skin === 'p4' && <g transform="translate(52 -6)"><path className="a" d="M12-640-52-352-4-364-78-104-16-124-66 66 74-184 14-164 82-398 34-384 84-640Z" /><path className="b" d="M34-640-22-372 18-384-46-134 0-150-44 26 46-162-4-146 56-376 14-364 62-640Z" /></g>}
      {skin === 'p5' && <><path className="a" d="M0-60 22-170 40-58 128-128 78-36 186-30 82 14 150 100 42 60 24 170-8 66-88 140-50 40-180 58-68-4-160-86-42-46-60-160Z" /><path className="b" d="M0-40 16-118 28-38 88-88 52-24 128-20 56 10 104 70 28 42 16 118-6 46-62 98-34 28-126 40-48-2-112-60-28-32-42-112Z" /></>}
    </svg>
  );
};
