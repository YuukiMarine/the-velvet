/**
 * 打中弱点、再动一次的大字，出场照预告片一格一格对的（一格 = 1/30 秒）：
 *   Cut3   P3R 的 WEAK!    一道蓝线斜着划过去，把字切成上下两半；两半错开着进来，三四格合拢，蓝线断成两截再收掉
 *   Weak4  P4R 的 WEAK!    字先放大到一倍半多，只从一圈圈圆环里露出来；青的先过，荧光绿殿后，环越收越细，字也落到原大。
 *                          退场是一圈青环从里往外把它擦掉
 *   Band4  P4R 的 1 MORE   左下一个圆头，橙色顺着一根细线长到右上，荧光绿跟上，最后柠檬黄盖过来
 * 只亮几格的零件用 ch-win（--a 起、--d 长），到点才出来的用 ch-at，都在 cheer.css；关掉动效时前者不出现、后者直接就位。
 */
import { useId, type CSSProperties } from 'react';
import { wordEm } from './fit';

const at = (a: number, d?: number) => ({ '--a': `${a}ms`, ...(d && { '--d': `${d}ms` }) } as CSSProperties);
/** 估出来的字宽放不下 max 就缩 */
const sized = (word: string, max: number, size: number, gap: number) => Math.min(size, max / wordEm(word, gap));

export const Cut3 = ({ word, max, size: top, tilt, cy, cls, box }: { word: string; max: number; size: number; tilt: number; cy: number; cls: string; box: string }) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), size = sized(word, max, top, -0.03), w = wordEm(word, -0.03) * size, l = 195 - w / 2, h = size * 0.09;
  const text = (props: Record<string, string | number>) => <text x="195" y={size * 0.36} textAnchor="middle" fontSize={size} {...props}>{word}</text>;
  const cut = (a: number, b: number) => `M${l + a * w} ${-h / 2}H${l + b * w}l${-h * 0.36} ${h}H${l + a * w - h * 0.36}Z`;
  const band = (y0: number, y1: number) => `M-600 ${y0 * size}H1000V${y1 * size}H-600Z`;
  return (
    <svg className={`sh3-cut ${cls}`} viewBox={box}>
      <defs>
        <clipPath id={`u${id}`}><path d={band(-2, 0)} /></clipPath><clipPath id={`d${id}`}><path d={band(0, 2)} /></clipPath>
        <clipPath id={`s${id}`}><path d={band(-0.31, -0.25) + band(-0.06, 0.01) + band(0.2, 0.25)} /></clipPath>
      </defs>
      <g className="sh3-drift"><g transform={`translate(0 ${cy})`}>
        {[2, 4, 6].map((d) => <g key={d} className="ch-at" style={at(33)} transform={`translate(${d} ${d}) rotate(${tilt} 195 0)`}>{text({ fill: 'var(--sh3-c)', stroke: 'var(--sh3-c)', strokeWidth: 2 })}</g>)}
        <g transform={`rotate(${tilt} 195 0)`}>
          <g className="ch-win" style={at(0, 34)} clipPath={`url(#s${id})`}>{text({ dx: -12, dy: -4, fill: 'var(--sh3-a)' })}</g>
          <g className="ch-win" style={at(67, 67)}>{text({ dx: -11, dy: -3, fill: 'none', stroke: '#fff', strokeWidth: 1.6 })}</g>
          <g className="sh3-half" style={{ '--s': `${size * 0.3}px` } as CSSProperties} clipPath={`url(#u${id})`}>{text({ fill: 'var(--sh3-a)' })}</g>
          <g className="sh3-half" style={{ '--s': `${size * -0.3}px` } as CSSProperties} clipPath={`url(#d${id})`}>{text({ fill: 'var(--sh3-a)' })}</g>
          <g className="ch-at" style={at(133)}>{text({ fill: 'var(--sh3-a)' })}</g>
          <g fill="var(--sh3-d)"><path className="ch-win" style={at(0, 34)} d={cut(-0.05, 1.05)} /><path className="ch-win" style={at(33, 101)} d={cut(-0.09, 0.3) + cut(0.6, 1.08)} /><path className="ch-win" style={at(133, 34)} d={cut(0.44, 0.68)} /></g>
        </g>
      </g></g>
    </svg>
  );
};

const ALL = 'M-300-240H690V410H-300Z', BOX = { maskUnits: 'userSpaceOnUse' as const, x: -300, y: -240, width: 990, height: 650 };
export const Weak4 = ({ word }: { word: string }) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), size = sized(word, 288, 96, -0.05), o = { cx: 202, cy: 92 };
  // 原作这一处的字又高又正：大字本身是斜体，西文扳回来，中文只拔高
  const flat = `translate(195 128) ${/^[ -~]*$/.test(word) ? 'skewX(12)' : ''} scale(1 1.18) translate(-195 -128)`;
  const text = (color: string, d = 0, rim = 0) => <text x={195 + d} y={128 + d} textAnchor="middle" fontSize={size} fill={color} stroke={color} strokeWidth={size * 0.05 + rim} transform={flat}>{word}</text>;
  return (
    <>
      <div className="sh4-w"><svg viewBox="0 0 390 170">
        <defs>
          <mask id={`g${id}`} {...BOX}>
            <path d={ALL} fill="#fff" />
            <g fill="none" stroke="#000" strokeWidth="0"><circle className="sh4-g1" r="215" {...o} /><circle className="sh4-g2" r="84" {...o} /><circle className="sh4-g3" r="152" {...o} /></g>
            <circle className="sh4-hole" r="0" {...o} />
          </mask>
          <mask id={`w${id}`} {...BOX}><g className="sh4-zoom">{text('#fff')}</g></mask>
        </defs>
        <g mask={`url(#g${id})`}>
          <g className="sh4-zoom">{[4, 2.6, 1.3].map((d) => <g key={d}>{text('var(--sh4-edge)', d, 2.4)}</g>)}</g>
          <g mask={`url(#w${id})`}>
            <path d={ALL} fill="var(--sh4-a)" /><path d="M-300-240H973L108 128-300 302Z" fill="var(--sh4-b)" />
            <circle className="sh4-lm" r="120" {...o} /><circle className="sh4-cy" r="0" {...o} />
          </g>
        </g>
      </svg></div>
      <svg viewBox="0 0 390 170">
        <g fill="none">
          <circle className="ch-win sh4-r1" style={at(0, 200)} r="182" {...o} stroke="var(--sh4-ring)" /><circle className="ch-win" style={at(0, 67)} r="166" {...o} stroke="var(--ch4-cy)" strokeWidth="9" />
          <circle className="ch-win sh4-r2" style={at(0, 133)} r="128" {...o} stroke="var(--sh4-ring)" />
          <g transform={`translate(${o.cx} ${o.cy}) rotate(-31)`} stroke="var(--ch4-cy)" strokeWidth="4.500">{[230, -230].map((x) => <path key={x} className="ch-win sh4-ln" style={at(33, 200)} pathLength={1} d={`M0 0H${x}`} />)}</g>
          <circle className="ch-win sh4-rz" r="164" {...o} stroke="var(--sh4-ring)" strokeWidth="3" />
        </g>
      </svg>
    </>
  );
};

/** (x, y) 是黄带左头那个圆心，h 是粗细，tail 是橙色往左多伸几个 h */
export const Band4 = ({ x, y, h, tail = 2.6, far = 1500 }: { x: number; y: number; h: number; tail?: number; far?: number }) => {
  const line = (x0: number, y0: number, w: number, color: string, a: number, d: number) => <path className="ch4-grow" style={at(a, d)} pathLength={1} d={`M${x0} ${y0}H${far}`} stroke={`var(${color})`} strokeWidth={w} strokeLinecap="round" />;
  const thin = Math.max(2, h * 0.045);
  return (
    <g fill="none">
      {line(x - tail * h, y, thin, '--ch4-pipe-2', 0, 60)}
      {line(x + 0.45 * h, y - 0.26 * h, h, '--ch4-pipe-1', 50, 130)}
      {line(x - tail * h, y, h, '--ch4-pipe-0', 0, 150)}
      {line(x, y, h, '--ch4-pipe-2', 100, 110)}
      {line(x + 0.5 * h, y + 0.5 * h + thin, thin * 1.7, '--ch4-red', 50, 130)}
      {line(x + 0.2 * h, y + 0.72 * h + thin, thin * 0.8, '--ch4-pipe-1', 60, 130)}
      {line(x + 3.4 * h, y + 0.26 * h, thin * 1.2, '--ch4-cy', 130, 120)}
      <path className="ch-at ch4-dash" style={{ ...at(67), '--gap': `${thin * 3.4}px` } as CSSProperties} d={`M${x + 0.7 * h} ${y - 0.88 * h}H${far}`} stroke="var(--ch4-pk)" strokeWidth={thin * 1.1} strokeDasharray={`${thin * 2.4} ${thin}`} />
      <circle className="ch-win" style={at(0, 67)} cx={x - 0.6 * h} cy={y} r={h * 0.2} stroke="var(--ch4-pipe-2)" strokeWidth={thin} /><circle className="ch-at" style={at(67)} cx={x + 0.1 * h} cy={y + 0.86 * h} r={h * 0.24} stroke="var(--ch4-pipe-2)" strokeWidth={thin * 1.4} />
    </g>
  );
};
