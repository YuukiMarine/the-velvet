/**
 * 祈愿的十字星（12-31 作者）：三个频道各照自己的画法，别的庆祝不用它，见到它就是愿望送到了。
 *   蓝  玻璃切的细长四芒星，一道棱一明一暗，外面一圈细环
 *   黄  收腰的胖四角星，深色粗边，底下错开垫着橙的绿的
 *   红  剪歪的纸片：白边、黑底、红芯带网点
 * both = 互祈：两边各来一颗小的，在当中撞成这颗大的。动作在 motion.css。
 */
import { useId } from 'react';
import type { UIChannel } from '@/ui/channel';

/** 四芒星：a = 竖着多长，b = 横着多长，w = 腰有多粗。一根芒两面，明暗交替 */
const glass = (a: number, b: number, w: number) => ([[0, -a, w, -w], [b, 0, w, w], [0, a, -w, w], [-b, 0, -w, -w]] as const).flatMap(([x, y, wx, wy], i) => [
  { d: `M0 0L${i % 2 ? wx : -wx} ${i % 2 ? -wy : wy}L${x} ${y}Z`, lit: i === 0 || i === 3 },
  { d: `M0 0L${wx} ${wy}L${x} ${y}Z`, lit: false },
]);
const P4 = 'M0-96Q17-17 96 0 17 17 0 96-17 17-96 0-17-17 0-96Z', P5 = 'M6-104 24-22 102-10 27 17 13 101-17 27-99 9-23-19Z';

export const CrossStar = ({ skin, both = false, className = '' }: { skin: UIChannel; both?: boolean; className?: string }) => {
  const id = `x${useId().replace(/[^a-z0-9]/gi, '')}`;
  return (
    <svg aria-hidden className={`xs xs-${skin} ${className}`} data-both={both || undefined} viewBox="-120 -120 240 240" overflow="visible">
      {both && [-1, 1].map((s) => <g key={s} className="xs-twin" data-s={s}><path d={skin === 'p5' ? P5 : P4} transform="scale(.36)" /></g>)}
      <g className="xs-in">
        {skin === 'p3' && (
          <>
            <circle className="xs-ring" r="74" /><circle className="xs-ring b" r="74" />
            <g className="xs-turn">
              <g transform="rotate(45)" fill="var(--hb-c, #45d4ff)">{glass(44, 44, 7).map((q) => <path key={q.d} d={q.d} />)}</g>
              <path d="M0-112 11-11 82 0 11 11 0 112-11 11-82 0-11-11Z" fill="var(--hb-halo, #fff)" stroke="var(--hb-halo, #fff)" strokeWidth="9" strokeLinejoin="round" />
              {glass(112, 82, 11).map((q, i) => <path key={q.d} d={q.d} fill={q.lit ? 'var(--hb-a, #e9fcff)' : `var(${i % 4 > 1 ? '--hb-e' : '--hb-d'}, #2199ff)`} />)}
              <path d="M0-15 15 0 0 15-15 0Z" fill="#fff" />
            </g>
          </>
        )}
        {skin === 'p4' && (
          <g className="xs-turn">
            <path className="xs-e2" d={P4} fill="var(--ch4-lime)" /><path className="xs-e1" d={P4} fill="var(--ch4-hot-1)" />
            <path d={P4} fill="var(--ch4-pipe-2)" stroke="var(--ch4-hot-edge)" strokeWidth="11" strokeLinejoin="round" paintOrder="stroke" />
            <path d="M0-96Q17-17 96 0 17 17 0 96V0Z" fill="var(--ch4-pipe-0)" /><path d="M-3-66Q-11-15-60-6" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
          </g>
        )}
        {skin === 'p5' && (
          <>
            <defs><pattern id={id} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="3.500" cy="3.500" r="2" /></pattern></defs>
            <g className="xs-turn">
              <path d={P5} fill="#000" stroke="#000" strokeWidth="24" strokeLinejoin="miter" transform="translate(9 11)" /><path d={P5} fill="#fff" stroke="#fff" strokeWidth="24" strokeLinejoin="miter" /><path d={P5} fill="#000" stroke="#000" strokeWidth="6" />
              <g className="xs-core"><path d={P5} fill="var(--p5-red, #c00008)" transform="scale(.66)" /><path d={P5} fill={`url(#${id})`} opacity=".45" transform="scale(.66)" /></g>
            </g>
          </>
        )}
        {skin === 'neutral' && <path className="xs-turn" d={P4} fill="currentColor" />}
      </g>
    </svg>
  );
};
