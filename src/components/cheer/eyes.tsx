/**
 * 换上面具那一下的眼神特写里，三块窗口各看见什么（Shout.tsx 的 EyeCut 用，坐标是 390×844 的画板）。
 *   蓝  蝶翼上的眼斑，像忽然睁开的一只眼
 *   黄  电视屏里占满整条的黑框眼镜，镜片过一道光
 *   红  横着的刀身，磨亮的那面映出一只红眼睛
 * 主题包给了 hero.bust 就露包里那张脸的眼睛那一条（PackEyes）。
 */
import { Specs } from '@/components/hero/Telly';
import { Dots } from './p5';

/** 半身像 480×570，眼睛在上面三分之一的正中：只取那一条 */
export const PackEyes = ({ src, x, y, width, height }: { src: string; x: number; y: number; width: number; height: number }) => (
  <svg viewBox="82 88 256 116" preserveAspectRatio="xMidYMid slice" x={x} y={y} width={width} height={height}><image href={src} x="-40" y="-30" width="480" height="570" preserveAspectRatio="xMidYMax meet" /></svg>
);

const FAN = ['-90 200', '-40 150', '30 130', '96 150', '170 170', '250 190', '330 200', '420 230'];
export const WingEye = ({ id }: { id: string }) => (
  <g className="ey3">
    <path d="M-80 120H500V600H-80Z" fill="var(--hb-e, #0a4dff)" />
    {FAN.map((p, i) => <path key={p} d={`M470 640L${p}L${FAN[i + 1] ?? '520 300'}Z`} fill={i % 3 === 0 ? 'var(--hb-e, #0a4dff)' : i % 3 === 1 ? 'var(--hb-d, #2199ff)' : 'var(--hb-c, #4fd8ff)'} />)}
    <path d={FAN.map((p) => `M470 640L${p}`).join('')} stroke="var(--hb-ink, #071246)" strokeWidth="7" />
    <path d="M-80 560C40 470 210 470 470 640V700H-80Z" fill="var(--hb-ink, #071246)" />
    <g transform="rotate(-5 158 378)">
      <path d="M22 384C70 292 236 274 306 366 246 470 86 474 22 384Z" fill="var(--hb-ink, #071246)" />
      <path d="M44 383C92 308 226 294 284 367 230 452 98 456 44 383Z" fill="var(--hb-a, #effdff)" />
      <clipPath id={`${id}i`}><path d="M44 383C92 308 226 294 284 367 230 452 98 456 44 383Z" /></clipPath>
      <g className="ey-iris" clipPath={`url(#${id}i)`}>
        <circle cx="164" cy="374" r="66" fill="var(--hb-e, #0a4dff)" /><circle cx="164" cy="374" r="54" fill="var(--hb-c, #4fd8ff)" />
        <path stroke="var(--hb-e, #0a4dff)" strokeWidth="5" d={Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return `M${(164 + Math.cos(a) * 34).toFixed(1)} ${(374 + Math.sin(a) * 34).toFixed(1)}L${(164 + Math.cos(a) * 50).toFixed(1)} ${(374 + Math.sin(a) * 50).toFixed(1)}`; }).join('')} />
        <circle cx="164" cy="374" r="29" fill="var(--hb-ink, #071246)" />
        <path d="M134 340c10-13 25-19 40-18-7 17-19 29-37 34-5-4-6-10-3-16Z" fill="#fff" /><circle cx="190" cy="396" r="8" fill="#fff" />
      </g>
      <path d="M44 383C92 308 226 294 284 367c-60-48-172-44-240 16Z" fill="var(--hb-ink, #071246)" />
    </g>
  </g>
);

export const LensEye = () => (
  <g className="ey4">
    <path d="M-60 250H460V530H-60Z" fill="var(--tv-sky, #18a0ff)" /><path d="M-60 430 460 372V540H-60Z" fill="var(--tv-sky2, #7ad4ff)" />
    <path fill="var(--tv-cloud, #fff)" d="M-30 478c14-30 46-32 62-14 8-34 58-42 76-10 24-16 54-2 56 22 18-10 46 0 48 18H-30ZM262 340c6-20 34-26 46-8 10-14 36-12 42 8 20-4 32 12 28 26H250c-8-12 0-26 12-26Z" />
    <g transform="translate(-24 188) scale(1.32 1.38)"><Specs /></g>
  </g>
);

export const BladeEye = ({ id }: { id: string }) => (
  <g className="ey5">
    <defs><Dots id={`${id}t`} r={2.200} s={6.500} /></defs>
    <path d="M-60 200H480V640H-60Z" fill="#000" />
    <g transform="rotate(-7.500 195 420)">
      <path d="M-120 344H300C372 362 432 388 484 420 432 456 372 482 300 498H-120Z" fill="#fff" />
      <path d="M-120 422H484C432 458 372 482 300 498H-120Z" fill="#c4c4c8" /><path d="M-120 422H484C432 458 372 482 300 498H-120Z" fill={`url(#${id}t)`} opacity=".5" />
      <path d="M330 340 268 502H236L298 340ZM232 340 214 388H202L220 340Z" fill="#fff" />
      <path d="M-120 418H484V425H-120Z" fill="#000" />
      <clipPath id={`${id}e`}><path d="M52 432C84 372 196 356 254 418 206 480 100 486 52 432Z" /></clipPath>
      <path d="M40 436C72 360 204 342 268 414c-14-2-22 0-30 5-46 60-140 66-186 13-4 0-8 1-12 4Z" fill="#000" />
      <g clipPath={`url(#${id}e)`}>
        <path d="M30 340H280V500H30Z" fill="#fff" />
        <g className="ey-iris"><circle cx="158" cy="418" r="42" fill="#000" /><circle cx="158" cy="418" r="34" fill="var(--p5-red-lit, #e4001b)" /><circle cx="158" cy="418" r="15" fill="#000" /><path d="M134 402c6-11 17-17 29-17-4 12-12 20-24 25-4-1-6-4-5-8Z" fill="#fff" /></g>
        <path d="M30 340H280V410C230 366 110 372 48 436Z" fill="#000" />
      </g>
    </g>
  </g>
);
