/**
 * 红频道的主角：一把环首短刀，刀尖朝下。300×1000 的画板，刀尖落在 (150, 986)，环心在 (150, 54)。
 * 线条照 P5 的墨线：外面一圈粗黑、再外面一圈白，左半边亮、右半边整块压黑，明暗交界上铺网点，只有宝石是红的。
 * 摆它的规矩：整把刀都要露出来，字绕着它的轮廓走，不压在刀上；刀尖一定扎在什么东西上，扎进去的地方配一个 Crack。
 */
import { useId, type SVGProps } from 'react';

const RING = 'M150 4a50 50 0 1 1 0 100 50 50 0 0 1 0-100Zm0 22a28 28 0 1 0 0 56 28 28 0 0 0 0-56Z';
const NECK = 'M129 98h42l9 12-8 13h-44l-8-13Z';
const GRIP = 'M127 120C115 152 109 188 115 224c5 32 12 62 15 92h40c3-30 10-60 15-92 6-36 0-72-12-104Z';
const COLLAR = 'M118 314h64l8 12-7 16h-66l-7-16Z';
/** 右边那只护手：先往上扬，再往刀尖方向卷回来 */
const ARM = 'M172 336C196 320 234 314 264 332c30 18 36 58 11 76-18 13-45 3-46-17-1-16 16-25 27-14-14 0-12 15-1 15 16 0 20-23 4-33-20-12-49 0-83 41Z';
const HUB = 'M150 316 192 350 173 394 150 418 127 394 108 350Z';
const BLADE = 'M112 388c-13 38-18 82-12 132 10 90 34 260 50 466 16-206 40-376 50-466 6-50 1-94-12-132-14-10-62-10-76 0Z';
const FLIP = 'matrix(-1 0 0 1 300 0)';

export const Dagger = ({ halo = 13, ...rest }: { /** 外面那圈白边有多宽，0 = 不要 */ halo?: number } & SVGProps<SVGSVGElement>) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), sil = `ds${id}`, grip = `dg${id}`, dots = `dd${id}`, blade = `db${id}`;
  return (
    <svg aria-hidden viewBox="0 0 300 1000" fill="none" overflow="visible" {...rest}>
      <defs>
        <g id={sil} strokeLinejoin="round"><path fillRule="evenodd" d={RING} /><path d={NECK} /><path d={GRIP} /><path d={COLLAR} /><path d={ARM} /><path d={ARM} transform={FLIP} /><path d={BLADE} /><path d={HUB} /></g>
        <clipPath id={grip}><path d={GRIP} /></clipPath><clipPath id={blade}><path d={BLADE} /></clipPath>
        <pattern id={dots} width="11" height="11" patternUnits="userSpaceOnUse" patternTransform="rotate(32)"><circle cx="5.500" cy="5.500" r="3.200" fill="var(--hd-ink, #050505)" /></pattern>
      </defs>
      {halo > 0 && <use href={`#${sil}`} fill="var(--hd-halo, #fff)" stroke="var(--hd-halo, #fff)" strokeWidth={14 + halo * 2} />}
      <use href={`#${sil}`} fill="var(--hd-ink, #050505)" stroke="var(--hd-ink, #050505)" strokeWidth="14" />
      {/* 刀身：左亮右黑，亮的那半靠脊线铺一窄条网点 */}
      <path d="M114 392c-12 38-16 80-11 128 10 90 32 250 47 438V386c-18-2-30 0-36 6Z" fill="var(--hd-lit, #fff)" />
      <path d="M150 386h-17c-5 110-1 300 17 500Z" fill={`url(#${dots})`} />
      <path d="M118 398c-8 40-9 78-5 120 6 62 14 130 22 200-9-66-20-136-26-198-5-44-2-84 9-122Z" fill="var(--hd-ink, #050505)" />
      <path d="M188 410c8 40 9 74 4 116-9 78-24 200-36 330 5-124 15-236 22-326 4-46 8-82 10-120Z" fill="var(--hd-lit, #fff)" />
      <g clipPath={`url(#${blade})`}><path className="hd-glint" d="M60 300h180v44L60 414Z" fill="var(--hd-lit, #fff)" opacity="0" /></g>
      {/* 护手 */}
      {[undefined, FLIP].map((at) => <path key={at ?? 'r'} transform={at} d="M184 338c24-11 52-15 74-3 22 13 27 40 14 54 7-19-2-40-22-46-22-6-42 4-66 21Z" fill="var(--hd-lit, #fff)" />)}
      <path d="M150 328 182 352 167 388 150 405 133 388 118 352Z" fill="var(--hd-red, #e4001b)" /><path d="M150 328 118 352l15 36 17-24Z" fill="var(--hd-lit, #fff)" /><path d="M150 364 167 388 150 405 133 388Z" fill="var(--hd-ink, #050505)" opacity=".34" />
      {/* 柄：黑底缠白条 */}
      <g clipPath={`url(#${grip})`} fill="var(--hd-lit, #fff)">
        {[156, 192, 228, 264, 300].map((y) => <path key={y} d={`M104 ${y}C128 ${y - 3} 162 ${y - 18} 196 ${y - 40}V${y - 26}C166 ${y + 1} 134 ${y + 14} 104 ${y + 18}Z`} />)}
        <path d="M170 118h26v200h-36c8-36 16-62 16-96s-3-68-6-104Z" fill={`url(#${dots})`} />
      </g>
      <path d="M125 321h28l-3 14h-23l-5-9ZM136 105h19l-2 12h-18l-5-7Z" fill="var(--hd-lit, #fff)" />
      <path d="M150 11a43 43 0 0 0-39 60c-3-26 9-46 38-50 11-1 22 2 31 9-7-11-17-19-30-19Z" fill="var(--hd-lit, #fff)" />
    </svg>
  );
};

/** 刀身上扫过去的那道光，单独一张、和 Dagger 一样大：给要让它一直闪、又不想把刀后面的东西顶成另一层的地方用 */
export const DaggerShine = () => {
  const blade = `dh${useId().replace(/[^a-z0-9]/gi, '')}`;
  return <svg aria-hidden viewBox="0 0 300 1000" fill="none"><clipPath id={blade}><path d={BLADE} /></clipPath><g clipPath={`url(#${blade})`}><path className="hd-glint" d="M60 300h180v44L60 414Z" fill="var(--hd-lit, #fff)" opacity="0" /></g></svg>;
};

const wob = (i: number, k: number) => Math.abs((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1);
/** 扎进去的地方炸开的一圈裂口：长短粗细由序号定，每次一个样。中心在 (0, 0)，半径约 100 */
const RAYS = Array.from({ length: 13 }, (_, i) => {
  const a = (i / 13) * Math.PI * 2 + (wob(i, 1) - 0.5) * 0.34, r = 46 + wob(i, 2) * 54, w = 0.09 + wob(i, 3) * 0.1;
  const p = (q: number, t: number) => `${(Math.cos(t) * q).toFixed(1)} ${(Math.sin(t) * q).toFixed(1)}`;
  return `M${p(9, a - w * 2.4)}L${p(r, a)}L${p(9, a + w * 2.4)}Z`;
}).join('');
export const Crack = (props: SVGProps<SVGGElement>) => <g {...props}><path d={RAYS} /><circle r="13" /></g>;
