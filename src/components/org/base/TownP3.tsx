/**
 * 蓝频道的据点：从天上往下看一座港城（P3R 的 TOWNMAP）——珊瑚色的晚霞、成片的小楼、海面上一道道反光，
 * 中间岛上亮着灯的那栋就是据点。每升一级岛上多一样：神社、学校和风车、车站和电车、圆顶、钟楼。
 * 夜里翻成影时间：绿天、大月亮、灯全灭，只剩据点还亮着。颜色全走 --oc-*（org.css）。
 */
import { memo } from 'react';
import { FAR, ISLE, NEAR, RAIL, SHORE, SIDE, box, panes, shape, type P, type Row } from './town';

const Rows = ({ rows }: { rows: Row[] }) => <>{rows.map((r, i) => (
  <g key={i}>{[0, 1].map((k) => <g key={k} data-t={k}><path className="oc3-l" d={r.l[k]} /><path className="oc3-r" d={r.r[k]} /><path className="oc3-t" d={r.t[k]} /></g>)}{r.w && <path className="oc3-w" d={r.w} />}</g>
))}</>;
const Box = ({ x, y, a, b, h, lit, cls }: { x: number; y: number; a: number; b: number; h: number; lit?: [number, number, number]; cls?: string }) => {
  const f = box(x, y, a, b, h);
  return <g className={cls}><path className="oc3-l" d={shape(f.left)} /><path className="oc3-r" d={shape(f.right)} /><path className="oc3-t" d={shape(f.top)} />{lit && <path className="oc3-lit" d={panes(f.left, lit[0], lit[2]) + panes(f.right, lit[1], lit[2])} />}</g>;
};
const line = (pts: readonly P[]) => `M${pts.map((p) => p.join(' ')).join('L')}`;
const SEA = `${shape(SHORE).slice(0, -1)}L760 340L-340 340Z`;
/** 桥墩：每隔一段插一对 */
const PIERS = [[56, 134], [88, 164], [128, 180], [152, 214], [196, 240], [230, 249], [262, 258], [300, 273]] as const;
const Mill = ({ x, y, s, a }: { x: number; y: number; s: number; a: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}><path d="M-1.300 0-.7-40H.7L1.300 0Z" /><g transform="translate(0 -40)"><g className="oc3-mill">{[0, 120, 240].map((d) => <path key={d} transform={`rotate(${a + d})`} d="M-.4 0-1.900-7-.3-27 1 0Z" />)}</g></g></g>
);

export const TownP3 = memo(({ level }: { level: number }) => (
  <>
    <defs>
      <linearGradient id="oc3-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--oc-sky0)" /><stop offset="1" stopColor="var(--oc-sky1)" /></linearGradient>
      <linearGradient id="oc3-sea" x1="0" y1="90" x2="0" y2="320" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="var(--oc-sea0)" /><stop offset=".45" stopColor="var(--oc-sea1)" /><stop offset="1" stopColor="var(--oc-sea2)" /></linearGradient>
      <linearGradient id="oc3-haze" x1="0" y1="34" x2="0" y2="132" gradientUnits="userSpaceOnUse"><stop offset="0" stopColor="var(--oc-haze)" stopOpacity=".92" /><stop offset=".4" stopColor="var(--oc-haze)" stopOpacity=".5" /><stop offset="1" stopColor="var(--oc-haze)" stopOpacity="0" /></linearGradient>
      <pattern id="oc3-w1" width="61" height="17" patternUnits="userSpaceOnUse"><path d="M2 1.500h9M20 1h15M44 3h7M8 5h14M31 6h8M50 7h11M0 9h7M15 10h11M36 10.500h16M4 13h10M24 14h7M41 15h13" stroke="var(--oc-glint)" strokeWidth=".7" opacity=".7" /></pattern>
      <pattern id="oc3-w2" width="97" height="37" patternUnits="userSpaceOnUse"><path d="M3 3h13M30 2h22M66 5h9M84 8h13M12 10h18M45 12h9M62 14h21M2 18h9M25 19h24M58 22h11M80 21h15M10 27h19M40 29h12M63 31h20M4 34h11" stroke="var(--oc-glint)" strokeWidth=".9" opacity=".3" /></pattern>
      <clipPath id="oc3-in"><path d={SEA} /></clipPath>
      <g id="oc3-far"><Rows rows={FAR} /></g>
    </defs>
    <rect x="-340" y="-90" width="1100" height="150" fill="url(#oc3-sky)" />
    <g fill="var(--oc-cloud)"><path d="M-300-40h330l42 8 24 12 14 14-40-2-18 8-50-6-30 6-60-8-60 6-152-4Z" /><path d="M214 12 246 4l24-14 40-6 60 4 90-8 200 2v26l-120 2-60 8-70-6-52 8-40-8-38 6-30-2Z" /><path d="M96 24l34-5 26 5-30 5Z" /></g>
    <g fill="var(--oc-cloud2)"><path d="M-300-6 -30-2 30 4l34-4-22 8-70 6-140-4Z" /><path d="M250 16l48-4 50 6 66-6 44 4-60 7-56-3-50 4Z" /></g>
    <path d="M-340 40H760V340H-340Z" fill="var(--oc-land)" />
    {[-478, -240, 0, 238, 476].map((x) => <use key={x} href="#oc3-far" x={x} />)}
    <rect x="-340" y="34" width="1100" height="98" fill="url(#oc3-haze)" />
    <Rows rows={SIDE} /><path d={SEA} fill="url(#oc3-sea)" /><path d={line(SHORE)} fill="none" stroke="var(--oc-coast)" strokeWidth="1.300" opacity=".55" />
    <g clipPath="url(#oc3-in)"><path d="M-340 90H760V178H-340Z" fill="url(#oc3-w1)" /><path d="M-340 176H760V340H-340Z" fill="url(#oc3-w2)" /></g>
    {/* 左下角的港口：一排排集装箱 */}
    <path d="M-340 340V250L-120 246-70 226-34 238-28 258-52 300-48 340Z" fill="var(--oc-land)" stroke="var(--oc-coast)" strokeWidth="1" />
    <path d="M-60 236 -96 330M-74 236-114 330M-90 240-134 330M-108 246-154 330M-128 252-176 330M-150 254-200 330" stroke="var(--oc-coast)" strokeWidth="4" strokeDasharray="5 2.500" opacity=".7" />

    {/* 岛 */}
    <path d={shape(ISLE.map(([x, y]): P => [x, y + 7]))} fill="var(--oc-quay)" /><path d={shape(ISLE)} fill="var(--oc-land2)" stroke="var(--oc-coast)" strokeWidth="1.600" strokeLinejoin="round" />
    <g fill="none" stroke="var(--oc-road)" strokeWidth="1.300"><path d="M96 200 148 190 214 178 300 160 372 164M118 270 196 262 262 238 330 222 430 214M148 152 160 190 170 252 188 318M240 148 262 196 300 250 330 304M330 146 344 190 372 240 394 280M92 236 140 232 176 226" /></g>
    <Rows rows={NEAR.slice(0, 7)} />
    {level >= 2 && (
      <g>
        <g className="oc3-tree"><ellipse cx="236" cy="169" rx="9" ry="6" /><ellipse cx="268" cy="172" rx="10" ry="6.500" /><ellipse cx="252" cy="163" rx="9" ry="6" /></g>
        <path className="oc3-red" d="M241 160h24l1.500 3h-27ZM243.500 165.500h19v1.800h-19ZM245.500 163h2v12h-2ZM258.500 163h2v12h-2Z" />
      </g>
    )}
    {level >= 3 && (
      <g>
        <g className="oc3-pale"><Mill x={330} y={176} s={0.82} a={14} /><Mill x={352} y={180} s={1} a={50} /><Mill x={378} y={176} s={0.86} a={86} /></g>
        <ellipse className="oc3-lawn" cx="350" cy="206" rx="34" ry="9" />
        <Box x={334} y={198} a={11} b={5} h={13} lit={[1, 6, 2]} cls="oc3-school" /><Box x={372} y={204} a={13} b={5} h={13} lit={[1, 7, 2]} cls="oc3-school" /><Box x={353} y={201} a={5} b={5} h={18} cls="oc3-school" />
        <g className="oc3-sakura"><circle cx="340" cy="209" r="4" /><circle cx="350" cy="212" r="4.600" /><circle cx="361" cy="212" r="3.800" /></g>
      </g>
    )}
    {level >= 5 && (
      <g><path className="oc3-dome" d="M282 160C282 142 326 142 326 160 318 167 290 167 282 160Z" /><path className="oc3-rib" d="M304 146.500V165M293 148.500C289 154 289 160 291 164.500M315 148.500C319 154 319 160 317 164.500" /><path className="oc3-lit" d="M284 162c10 5 30 5 40 0v7c-10 5-30 5-40 0Z" /></g>
    )}

    {/* 高架穿过去，再是前面几排楼 */}
    <g className="oc3-rail"><path d={PIERS.map(([x, y]) => `M${x - 2.6} ${y - 5}h2v15h-2ZM${x + 1.6} ${y - 5}h2v15h-2Z`).join('')} className="oc3-pier" /><path d={line(RAIL.map(([x, y]): P => [x, y + 3]))} stroke="var(--oc-green)" strokeWidth="4" /><path d={line(RAIL)} stroke="var(--oc-rail)" strokeWidth="5" /><path d={line(RAIL)} stroke="var(--oc-road)" strokeWidth=".9" strokeDasharray="2 2" /></g>
    {level >= 4 && (
      <g>
        <path d="M206 240.500 246 250.500" stroke="var(--oc-pale)" strokeWidth="6.500" strokeLinecap="round" fill="none" /><path d="M207 241 245 250.500" stroke="var(--oc-pin)" strokeWidth="1.800" strokeDasharray="3.500 2" fill="none" />
        <g className="oc3-pale"><path d="M258 258 276 246 296 254V270L278 281 258 272Z" /><path className="oc3-roof" d="M254 258 276 243 300 253 280 266Z" /></g><path className="oc3-w" d="M262 263v8M266 264.500v8M270 266v8M274 268v8" stroke="var(--oc-dark)" strokeWidth="1.800" />
      </g>
    )}
    <Rows rows={NEAR.slice(7)} />

    {/* 据点：整座城只有它的灯是满的 */}
    <ellipse cx="196" cy="214" rx="30" ry="10" fill="var(--oc-lamp)" opacity=".3" />
    <Box x={196} y={214} a={13} b={11} h={25} lit={[4, 4, 4]} cls="oc3-hq" />
    {level >= 6 && (
      <g><Box x={128} y={210} a={5.5} b={5.5} h={40} cls="oc3-school" /><path className="oc3-roof" d="M119 171 128 156 137 171 128 176Z" /><circle cx="125" cy="181" r="4" fill="var(--oc-lamp)" /><path d="M125 181v-2.600M125 181h1.800" stroke="var(--oc-dark)" strokeWidth=".8" /></g>
    )}
  </>
));
TownP3.displayName = 'TownP3';
