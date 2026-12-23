/**
 * 终结画面里主角那个位置：黑猫半身。同一副骨架，三种上色。
 *   p3  青底上的墨蓝阴影面，耳机线和散开的领结往后飘，一只爪子按着领口
 *   p4  戴眼镜，一侧被舞台灯烧成橙黄，千鸟格领子
 *   p5  外面一圈白边，面罩和红手套，嘴角带笑
 */
import { useId, type SVGProps } from 'react';
import { usePackImage } from '@/themepack/runtime';

const HEAD = 'M116 156C104 118 100 66 108 14c26 14 50 34 68 58 24-8 52-8 76 2 18-22 42-40 70-52 4 50-4 98-20 136 4 58-38 98-94 98-54 0-94-42-92-100Z';
/** 画板只到 540，身子一直画到 940：摆高一点时底边不会露出来 */
const BODY = 'M150 236c-6 26-26 40-58 54-34 16-52 48-60 100L18 540-10 940h450L404 540l-10-152c-6-50-28-78-62-92-34-14-54-30-62-58-38 22-82 22-120-2Z';
/** 举到领口的那只爪子（袖子 + 爪） */
const ARM = 'M66 540c14-60 40-112 82-148l44 44c-30 28-46 62-50 104l-30 400H20Z';
const PAW = 'M140 402c-14-20-10-46 8-58 6-14 22-20 34-12 12-8 28-2 32 12 14 2 22 16 18 30-2 30-24 54-52 58-18 2-32-10-40-30Z';

export const CatBust = ({ look, ...rest }: { look: 'p3' | 'p4' | 'p5' } & SVGProps<SVGSVGElement>) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), hero = usePackImage('hero.bust');
  const sil = `cat-${id}`, face = `face-${id}`, body = `body-${id}`, hound = `hound-${id}`;
  const ink = look === 'p3' ? 'var(--ch-cat, #070a22)' : look === 'p4' ? 'var(--ch-cat, #1b0c10)' : '#060606';
  const shade = look === 'p3' ? 'var(--ch-cat-lit, #1d3f8f)' : look === 'p4' ? 'var(--ch-rim, #ffb400)' : '#3b3b3d';
  const eye = look === 'p3' ? 'var(--ch-eye, #4be3ff)' : look === 'p4' ? 'var(--ch-sun, #fff200)' : 'var(--p5-red-lit, #e4001b)';
  // 主题包换了主角：原样摆上去，底边对齐（站姿和朝向由画的人决定）
  if (hero) return <svg aria-hidden viewBox="-40 -30 480 570" fill="none" {...rest}><image href={hero} x="-40" y="-30" width="480" height="570" preserveAspectRatio="xMidYMax meet" /></svg>;
  return (
    <svg aria-hidden viewBox="-40 -30 480 570" fill="none" overflow="visible" {...rest}>
      <defs>
        <clipPath id={face}><path d={HEAD} /></clipPath>
        <clipPath id={body}><path d={BODY} /></clipPath>
        <pattern id={hound} width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(14)"><rect width="14" height="14" fill="#fff6dd" /><path d="M0 0h7v7H0ZM7 7h7v7H7ZM7 0l7 7H7ZM0 7l7 7H0Z" fill="#1b0c10" /></pattern>
        <g id={sil}><path d={BODY} /><path d={HEAD} transform="rotate(-7 210 180)" /></g>
      </defs>
      {look === 'p5' && <use href={`#${sil}`} fill="#fff" stroke="#fff" strokeWidth="26" strokeLinejoin="round" />}
      {look === 'p4' && <use href={`#${sil}`} fill={shade} stroke={shade} strokeWidth="7" strokeLinejoin="round" transform="translate(9 -5)" />}
      {/* 散开的领结 / 耳机线：在身后飘 */}
      {look === 'p3' && (
        <g stroke={ink} strokeWidth="9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M176 300c-44-30-88-14-122-34-26-16-40-46-76-40" /><path d="M180 312c-52 0-84 34-124 26-34-6-52-30-88-14" strokeWidth="6" />
          <path d="M-30 330c26-10 44 4 66 0" strokeWidth="4" /><circle cx="-26" cy="226" r="11" fill={ink} />
        </g>
      )}
      {/* 身体 */}
      <path d={BODY} fill={ink} />
      <g clipPath={`url(#${body})`}>
        {look === 'p3' && <><path d="M262 230c40 30 90 34 118 80l24 240 60 400H280l20-410c14-90 4-190-38-310Z" fill={shade} /><path d="M168 252 222 330l46-86 16 70-79 406-55-396Z" fill="var(--ch-shirt, #e9f3ff)" /><path d="M222 330 268 244l16 70-79 406Z" fill="var(--ch-shirt-dim, #a9c9ee)" /></>}
        {look === 'p4' && <><path d="M276 232c44 34 86 38 116 84l24 230 40 400H362l8-400c-6-86-28-180-94-314Z" fill={shade} opacity=".95" /><path d="M150 236c20 40 46 64 74 78 26-14 40-40 50-76l32 40-60 112-22 40-26-42-74-112Z" fill={`url(#${hound})`} /><path d="M186 268c12 20 24 36 38 46 12-10 24-24 34-46l-30 118Z" fill="#fffdf2" /></>}
        {look === 'p5' && <><path d="M150 232c34 34 88 34 122 2l14 44c-40 40-108 40-150 0Z" fill="#4a4a4c" /><path d="M32 400c40-30 60-60 92-70L64 640H0Z" fill="#2b2b2d" /><path d="M392 380c-24-28-52-44-78-52l40 312h70Z" fill="#2b2b2d" /><path d="M214 312 96 900M214 312l170 588" stroke="#6a6a6c" strokeWidth="5" /></>}
      </g>
      {/* 头 */}
      <g transform="rotate(-7 210 180)">
        <path d={HEAD} fill={ink} />
        <g clipPath={`url(#${face})`}>
          {look === 'p3' && <path d="M330 10c-30 60-34 130-56 168-22 40-62 66-112 84h170Z" fill={shade} opacity=".72" />}
          {look === 'p4' && <path d="M340 0c-22 54-30 118-36 156-10 58-50 92-96 100h140Z" fill={shade} />}
          {look === 'p5' && <path d="M330 10c-26 66-30 130-56 172-22 36-56 58-96 74h170Z" fill={shade} opacity=".8" />}
        </g>
        <path d="M122 36c18 12 32 24 44 40l-36 34c-6-24-8-48-8-74ZM308 42c-18 10-32 22-44 36l32 30c8-22 12-42 12-66Z" fill={look === 'p5' ? 'var(--p5-red-lit, #e4001b)' : look === 'p4' ? 'var(--ch-ear, #ff7a12)' : 'var(--ch-ear, #3f8fe0)'} opacity={look === 'p3' ? .8 : 1} />
        {/* 眼睛 */}
        {look === 'p5' ? (
          <>
            <path d="M108 126c30-22 70-18 98 10 30-28 72-32 102-10-2 38-22 62-52 66-22 2-38-12-50-30-12 18-28 32-50 30-30-4-48-28-48-66Z" fill="#fff" />
            <path d="M126 142c22-14 46-12 66 8-8 18-22 28-38 26-16-2-26-14-28-34ZM290 142c-22-14-46-12-66 8 8 18 22 28 38 26 16-2 26-14 28-34Z" fill="#060606" />
            <path d="M138 150c14-8 30-6 42 4-10 12-20 16-28 14-8-2-12-8-14-18ZM278 150c-14-8-30-6-42 4 10 12 20 16 28 14 8-2 12-8 14-18Z" fill={eye} /><circle cx="160" cy="156" r="5" fill="#060606" /><circle cx="256" cy="156" r="5" fill="#060606" />
          </>
        ) : (
          <>
            <path d="M126 146c18-22 50-22 66 4-14 28-48 30-66-4ZM290 146c-18-22-50-22-66 4 14 28 48 30 66-4Z" fill={eye} />
            <path d="M159 134c8 6 8 30 0 36-8-6-8-30 0-36ZM257 134c8 6 8 30 0 36-8-6-8-30 0-36Z" fill={ink} />
            <path d="M144 142l10-6-6 14ZM242 142l10-6-6 14Z" fill="#fff" />
          </>
        )}
        {look === 'p4' && <path d="M108 128h84c6 0 9 5 8 10l-9 40c-2 8-8 12-16 12h-42c-8 0-14-5-16-12l-13-40c-2-5 0-10 4-10ZM226 128h84c4 0 6 5 4 10l-13 40c-2 7-8 12-16 12h-42c-8 0-14-4-16-12l-9-40c-1-5 2-10 8-10ZM199 142c7-5 13-5 20 0" stroke="#fff6dd" strokeWidth="7" strokeLinejoin="round" />}
        {/* 鼻子和嘴 */}
        <path d="M200 192h18l-9 9Z" fill={look === 'p5' ? '#fff' : eye} />
        <path d={look === 'p5' ? 'M209 202c-6 14-22 18-36 8M209 202c10 16 34 14 50-6' : 'M209 202c-3 11-14 14-24 9M209 202c3 11 14 14 24 9'} stroke={look === 'p5' ? '#fff' : eye} strokeWidth="4" strokeLinecap="round" />
        <path d="M112 186l-56-6M116 200l-52 10M302 184l58-10M300 198l54 6" stroke={look === 'p5' ? '#fff' : eye} strokeWidth="3" strokeLinecap="round" opacity=".85" />
        {/* 耳机 */}
        {look === 'p3' && <><path d="M112 138C104 60 160 34 210 34s104 28 96 106" stroke="var(--ch-phone, #dfeaf7)" strokeWidth="9" /><rect x="92" y="124" width="28" height="54" rx="12" fill="var(--ch-phone, #dfeaf7)" /><rect x="298" y="122" width="28" height="54" rx="12" fill="var(--ch-phone-dim, #9fc3ea)" /></>}
      </g>
      {/* 按着领口的爪子 */}
      {look !== 'p4' && (
        <>
          {look === 'p5' && <path d={ARM} stroke="#fff" strokeWidth="14" strokeLinejoin="round" />}
          <path d={ARM} fill={look === 'p5' ? '#060606' : ink} />
          <path d="M92 520c14-46 34-84 66-114" stroke={shade} strokeWidth="6" strokeLinecap="round" />
          <path d={PAW} fill={look === 'p5' ? 'var(--p5-red-lit, #e4001b)' : 'var(--ch-shirt, #e9f3ff)'} stroke={look === 'p5' ? '#060606' : ink} strokeWidth="6" strokeLinejoin="round" />
          <path d="M160 350c2 10 2 18-2 26M186 342c2 10 2 20-2 28M212 350c0 10-2 18-8 24" stroke={look === 'p5' ? '#060606' : ink} strokeWidth="5" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
};
