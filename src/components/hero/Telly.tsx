/**
 * 黄频道的主角：一台老电视，戴着一副黑框眼镜（P4 的两件东西合成一件，这一台是我们自己画的）。
 * 打光照原作：机身几乎全黑，只有朝光的那条边是烧亮的橙黄；屏幕是一块蓝天，眼镜片反着黄光。
 * 不用渐变，全是切开的色块——缩到五十像素也认得出来。
 *   ears   两根天线各往哪边歪（度，负的往左）。放进画面里时调它，别让天线戳到字
 *   lit    屏幕里换成别的东西（按 330×300 的格子画，屏幕在 32…294 × 34…266）；不给就是蓝天
 *   specs  要不要戴眼镜
 */
import type { CSSProperties, ReactNode, SVGProps } from 'react';
import { useSvgId } from '@/ui/svgId';
import './hero.css';

export const TV_CASE = 'M42 10H358C378 10 391 21 390 41L384 260C383 280 371 291 352 291H48C29 291 17 280 16 260L10 41C9 21 22 10 42 10Z';
export const TV_GLASS = 'M58 34C120 28 206 28 268 34 284 36 292 44 294 60 298 118 298 182 294 240 292 256 284 264 268 266 206 272 120 272 58 266 42 264 34 256 32 240 28 182 28 118 32 60 34 44 42 36 58 34Z';
const LENS_L = 'M24 104H146C151 104 154 108 153 113L144 166C142 179 133 186 120 186H54C41 186 32 179 29 166L17 113C16 108 19 104 24 104Z';
const LENS_R = 'M186 104H308C313 104 316 108 315 113L303 166C300 179 291 186 278 186H212C199 186 190 179 188 166L179 113C178 108 181 104 186 104Z';
const CASE = 'var(--tv-case, #22070f)', FRAME = 'var(--tv-frame, #160309)', RIM = 'var(--tv-rim, #ffb22e)', RIM2 = 'var(--tv-rim2, #e98a00)', KNOB = 'var(--tv-knob, #ffee00)';
const SKY = 'var(--tv-sky, #18a0ff)', SKY2 = 'var(--tv-sky2, #7ad4ff)', CLOUD = 'var(--tv-cloud, #fff)';

/** 眼镜单独拿出来：特写、终结画面里只要这一副 */
export const Specs = ({ children }: { children?: ReactNode }) => { const id = useSvgId('tv-lens'); return (
  <g className="tv-specs">
    <path fill="var(--tv-lens-c, #ff9d00)" d={LENS_L + LENS_R} />
    <clipPath id={id}><path d={LENS_L + LENS_R} /></clipPath>
    <g clipPath={`url(#${id})`}>
      <path fill="var(--tv-lens-b, #ffe32e)" d="M0 96H330V118L196 200H150L156 140 60 200H0Z" />
      <path fill="var(--tv-lens-a, #fffbe0)" d="M30 96H86L44 190H14ZM98 96H112L70 190H56ZM196 96H250L208 190H180ZM262 96H274L232 190H220Z" />
      {children}
      <path className="tv-glint" fill="#fff" d="M-90 90H-34L-78 196H-134Z" />
    </g>
    <path fill="none" stroke={FRAME} strokeWidth="14" strokeLinejoin="round" d={`${LENS_L}${LENS_R}M151 124C160 114 172 114 181 124`} />
    <path fill={FRAME} d="M20 98-6 92V112L22 122ZM312 98 334 92V112L310 122Z" />
  </g>
); };
const Sky = () => (
  <>
    <path fill={SKY} d="M20 20H306V280H20Z" /><path fill={SKY2} d="M20 196 306 128V280H20Z" />
    <path fill={CLOUD} d="M18 250c10-22 34-24 46-10 6-26 44-32 58-8 18-12 40-2 42 16 14-8 34 0 36 14 30-4 60 2 110-6v30H18ZM196 74c4-14 24-18 32-6 8-10 26-8 30 6 14-2 22 8 20 18H186c-6-8 0-18 10-18ZM56 62c4-8 16-10 22-2 8-4 18 0 18 10H46c0-6 4-9 10-8Z" />
  </>
);
const SCAN = Array.from({ length: 11 }, (_, i) => `M20 ${46 + i * 21}H306`).join('');

/** 小方格里的特写：屏幕上那块蓝天和一副眼镜（支援条、完成条右上角的小电视） */
export const TvFace = (props: SVGProps<SVGSVGElement>) => (
  <svg aria-hidden viewBox="-22 -8 374 357" fill="none" preserveAspectRatio="xMidYMid slice" {...props}>
    <g transform="translate(-70 -70) scale(1.5)"><Sky /></g><path stroke="#fff" strokeOpacity=".2" strokeWidth="6" d={Array.from({ length: 13 }, (_, i) => `M-30 ${4 + i * 28}H360`).join('')} />
    <Specs />
  </svg>
);

export const Telly = ({ ears = [-34, 30], specs = true, lit, cord = false, ...rest }: { ears?: readonly [number, number]; specs?: boolean; lit?: ReactNode; cord?: boolean } & SVGProps<SVGSVGElement>) => { const id = useSvgId('tv-glass'); return (
  <svg aria-hidden viewBox="-10 -150 420 470" fill="none" overflow="visible" {...rest}>
    {ears.map((a, i) => (
      <g key={i} className="tv-ear" style={{ '--a': `${a}deg`, transformOrigin: `${i ? 214 : 186}px -2px` } as CSSProperties}>
        <path stroke={CASE} strokeWidth="9" strokeLinecap="round" d={`M${i ? 214 : 186} -2V-128`} /><circle cx={i ? 214 : 186} cy="-132" r="11" fill={CASE} /><path stroke={RIM} strokeWidth="3" strokeLinecap="round" d={`M${i ? 217 : 189} -20V-118`} />
      </g>
    ))}
    <path fill={CASE} d="M160 12C162-16 238-16 240 12Z" />
    <path fill={CASE} d="M66 284 46 318H72L104 284ZM334 284 354 318H328L296 284Z" />
    {/* 朝光的边：同一个机身错开垫在后面 */}
    <path fill={RIM2} d={TV_CASE} transform="translate(13 -9)" /><path fill={RIM} d={TV_CASE} transform="translate(8 -6)" />
    <path fill={CASE} d={TV_CASE} />
    <path fill="var(--tv-face, #4a1a26)" d="M306 34H362C368 34 371 38 371 44L366 256C366 262 362 266 356 266H306C311 190 311 110 306 34Z" />
    <clipPath id={id}><path d={TV_GLASS} /></clipPath>
    <g clipPath={`url(#${id})`}>
      {lit ?? <Sky />}
      <path className="tv-scan" stroke="#fff" strokeOpacity=".28" strokeWidth="5" d={SCAN} />
      <path className="tv-snow" fill="#fff" d="M20 20H306V280H20Z" opacity="0" />
      <path fill="#fff" fillOpacity=".5" d="M54 42C96 37 128 36 160 36L96 74C72 88 50 96 40 98 40 70 40 46 54 42Z" />
    </g>
    <path stroke={FRAME} strokeWidth="9" d={TV_GLASS} />
    <circle cx="340" cy="74" r="21" fill={KNOB} /><path stroke={CASE} strokeWidth="7" strokeLinecap="round" d="M340 74 350 60" />
    <circle cx="340" cy="126" r="15" fill={RIM} /><path stroke={CASE} strokeWidth="6" strokeLinecap="round" d="M340 126V116" />
    <path stroke={CASE} strokeWidth="7" strokeLinecap="round" d="M320 170H358M320 188H358M320 206H357M320 224H357M320 242H356" />
    {specs && <Specs />}
    {cord && <path stroke={CASE} strokeWidth="9" strokeLinecap="round" d="M20 262C-30 280-60 300-50 340" />}
  </svg>
); };
