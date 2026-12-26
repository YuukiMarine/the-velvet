/**
 * 面具：只有色块，照作者的草图描的（maskPaths.ts）。
 * 五项属性自己的那张，蓝、黄、红各有一版；另外十三张只画了一版，换到别的频道时按下面这张表换色。
 * 颜色都是变量（mask-art.css 的 .mk-p*）。画板 200×200，按面积放大缩小，扁的眼罩和整张脸看着一样重。
 */
import type { SVGProps } from 'react';
import type { MaskId } from '@/types';
import { MASK_PATHS, type MaskKin } from './maskPaths';
import './mask-art.css';

export type MaskLook = 'p3' | 'p4' | 'p5' | 'p0';
const OWN: Record<MaskLook, MaskKin> = { p3: 'b', p4: 'y', p5: 'r', p0: 'b' };
/** 照哪个频道画的 → 换到哪个频道：原来的色换成这边的哪个色。红的换到蓝不在表里：哪种颜色多，哪种就是白 */
const TURN: Partial<Record<`${MaskKin}${MaskKin}`, Record<string, string>>> = {
  ry: { k: 'k', w: 'w' }, br: { w: 'w', c: 'k' }, by: { w: 'k', c: 'w' }, yr: { k: 'k', w: 'w', c: 'w', o: 'o', p: 'w' }, yb: { k: 'w', w: 'c', c: 'p', o: 'o', p: 'p' },
};

export const MaskArt = ({ id, look, roomy = false, className = '', ...rest }: { id: MaskId; look: MaskLook; /** 两边有空地：扁的眼罩再放大一点，两头伸出画板也没关系 */ roomy?: boolean } & Omit<SVGProps<SVGSVGElement>, 'id'>) => {
  const to = OWN[look], [w, h, from, ...layers] = MASK_PATHS[id] ?? MASK_PATHS[`${id}.${to}`];
  const main = layers.find((l) => l[0] !== 'e')?.[0], turn = from === to ? null : from === 'r' && to === 'b' ? { [main ?? 'k']: 'w' } : TURN[`${from}${to}`];
  const tone = (c: string) => (c === 'e' || !turn ? c : turn[c] ?? 'c');
  const k = Math.min(roomy ? 1.3 : 200 / w, Math.max(0.9, Math.sqrt(29000 / (w * h))));
  const art = layers.map((l) => l.slice(1)).join('');
  return (
    <svg aria-hidden viewBox="0 0 200 200" overflow="visible" className={`mk mk-${look} ${className}`} {...rest}>
      <g transform={`translate(100 100) scale(${k.toFixed(3)}) translate(${-w / 2} ${-h / 2})`}>
        <path className="mk-cast" d={art} /><path className="mk-rim2" d={art} /><path className="mk-rim" d={art} />
        {layers.map((l, i) => <path key={i} className={`mk-${tone(l[0])}`} d={l.slice(1)} />)}
      </g>
    </svg>
  );
};
