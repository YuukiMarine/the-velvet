/**
 * 站在指令盘旁边的主角：侧背对着你，脸朝敌人那边。同一副身形，三种穿法。
 *   p3  耳机、白领子，身后错出一层亮蓝
 *   p4  眼镜、千鸟格领子，一圈柠檬黄的边
 *   p5  长外套、面罩、红手套，错出一层红
 */
import { useId, type SVGProps } from 'react';
import { usePackImage } from '@/themepack/runtime';

const HEAD = 'M90 110C75 97 70 74 78 54 77 38 78 20 83 3c15 7 28 18 37 31 8-3 16-3 24-1 9-12 21-22 36-30 2 18 0 36-7 50 7 6 13 13 18 20 5 6 2 12-5 13-3 9-12 15-23 17-11 8-25 13-39 14-12 1-26-2-34-7Z';
const COAT = 'M97 113C80 119 63 123 53 139 44 158 41 186 37 208c-4 21 1 40 13 56l19-9c-7-15-7-31-1-49l11-31c1 32-5 62-12 94 26 13 66 15 97 2 2-31 0-61-3-88 13 5 29 0 45-13l13-13-11-14c-13 7-25 8-32-1-7-15-15-27-28-31-15 8-35 9-51 2Z';
const LEGS = 'M69 262C62 312 55 376 51 470h55c1-56 5-104 12-146 8 42 14 90 18 146h54c-3-66-14-142-28-206Z';
const TAIL = 'M73 262C33 268 1 299 3 345c1 32 27 47 41 33-13-10-18-28-13-49 6-24 25-37 48-41Z';
const PAW = 'M206 146c4-9 13-15 22-15 6 0 6 6 1 9 8-3 15-1 15 4 0 4-5 6-10 6 6 1 9 5 7 9-2 5-9 5-15 3 2 5-1 9-6 8-8-2-14-9-17-15Z';
const GRIP = 'M47 262c6-7 18-11 26-5 7 7 7 18 0 25-8 7-21 5-26-4-3-6-3-11 0-16Z';
/** 垂在身侧的刀：刀身、护手、柄 */
const BLADE = 'M52 279 65 285 27 426 15 440 14 421Z';
const HILT = 'M42 276 74 290 71 296 39 282ZM62 270 72 247 81 251 70 275Z';
const LONG = 'M97 260c30 14 48 14 66 3l26 150c-22 26-58 36-88 38-26-2-46-10-62-24 8-60 18-116 30-167Z';

export const CatFighter = ({ look, ...rest }: { look: 'p3' | 'p4' | 'p5' } & SVGProps<SVGSVGElement>) => {
  const id = useId().replace(/[^a-z0-9]/gi, ''), hero = usePackImage('hero.stand');
  const sil = `cf-${id}`, face = `cff-${id}`, coat = `cfc-${id}`, hound = `cfh-${id}`;
  if (hero) return <svg aria-hidden viewBox="-40 -10 300 480" {...rest}><image href={hero} x="-40" y="-10" width="300" height="480" preserveAspectRatio="xMidYMax meet" /></svg>;
  const ink = 'var(--bt-cat, #05071c)', lit = 'var(--bt-cat-lit, #1c3f96)', edge = 'var(--bt-cat-edge, #1f43ff)', eye = 'var(--bt-cat-eye, #3fe6ff)';
  return (
    <svg aria-hidden viewBox="-40 -10 300 480" fill="none" overflow="visible" {...rest}>
      <defs>
        <clipPath id={face}><path d={HEAD} /></clipPath><clipPath id={coat}><path d={COAT} /></clipPath>
        <pattern id={hound} width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(18)"><rect width="9" height="9" fill="#fff6dd" /><path d="M0 0h4.500v4.500H0ZM4.500 4.500H9V9H4.500ZM4.500 0 9 4.500H4.500ZM0 4.500 4.500 9H0Z" fill="#1b0c10" /></pattern>
        <g id={sil}><path d={TAIL} /><path d={BLADE} /><path d={HILT} />{look === 'p5' && <path d={LONG} />}<path d={LEGS} /><path d={COAT} /><path d={PAW} /><path d={GRIP} /><path d={HEAD} /></g>
      </defs>
      {look === 'p4' ? <use href={`#${sil}`} fill={edge} stroke={edge} strokeWidth="11" strokeLinejoin="round" />
        : <use href={`#${sil}`} fill={edge} stroke={edge} strokeWidth={look === 'p5' ? 5 : 3} strokeLinejoin="round" transform={look === 'p5' ? 'translate(7 5)' : 'translate(-9 3)'} />}
      {look === 'p5' && <use href={`#${sil}`} fill="#fff" stroke="#fff" strokeWidth="6" strokeLinejoin="round" />}
      <path d={TAIL} fill={ink} /><path d={BLADE} fill="var(--bt-blade, #c9d6ee)" /><path d="M58 282 65 285 27 426 15 440Z" fill="var(--bt-blade-dim, #7f93bd)" />
      {look === 'p5' && <><path d={LONG} fill={ink} /><path d="M124 270 118 448M150 270l22 158" stroke="#4a4a4c" strokeWidth="2.500" /></>}
      <path d={LEGS} fill={ink} /><path d="M150 268c14 60 26 134 30 202h-15c-3-66-10-136-24-200ZM104 330c-7 44-11 92-12 140h-12c2-50 8-100 18-146Z" fill={lit} opacity=".7" />
      <path d={COAT} fill={ink} />
      <g clipPath={`url(#${coat})`}>
        <path d="M150 112c18 12 26 30 32 42 12 6 24 2 40-10v36c-24 14-44 22-60 12-2 30 0 60-2 92h-22c6-54 6-112-8-164Z" fill={lit} opacity=".85" />
        <path d="M120 122c-4 46-6 96-10 152M58 150c-6 26-8 60-8 104M94 176c-2 34-6 62-12 92" stroke={lit} strokeWidth="2.500" opacity=".8" />
        {look === 'p3' && <path d="M92 108c18 12 42 12 60-2l8 16c-22 18-54 18-74 2Z" fill="var(--bt-shirt, #eaf4ff)" />}
        {look === 'p4' && <path d="M88 104c18 14 46 16 66 0l12 26c-26 22-62 22-88 4Z" fill={`url(#${hound})`} />}
        {look === 'p5' && <path d="M88 104c18 14 46 16 66 0l14 20c-10 6-20 6-28 2-12 10-30 10-42 0-8 4-16 4-24 0Z" fill="#3a3a3c" />}
      </g>
      <path d={HILT} fill="var(--bt-hilt, #e9eef8)" />
      <path d={PAW} fill={look === 'p5' ? edge : ink} /><path d={GRIP} fill={look === 'p5' ? edge : ink} />
      <path d="M55 268c5-3 11-4 16-1M54 275c5-2 11-2 16 0" stroke={look === 'p5' ? '#fff' : lit} strokeWidth="2.500" strokeLinecap="round" />
      <path d={HEAD} fill={ink} />
      <g clipPath={`url(#${face})`}><path d="M190 0c-14 24-10 46-22 64-10 18-28 34-52 54h90Z" fill={lit} opacity=".8" /></g>
      <path d="M90 20c10 6 18 13 24 22l-22 16c-4-13-4-26-2-38ZM170 18c-9 6-16 12-22 20l17 14c5-11 6-22 5-34Z" fill="var(--bt-ear, #3f8fe0)" opacity=".85" />
      {look === 'p5' ? <><path d="M140 62c16-10 34-8 48 6 0 14-10 22-22 20-12 0-22-10-26-26Z" fill="#fff" /><path d="M155 68c8-5 18-3 24 5-6 7-14 9-20 5-3-2-4-6-4-10Z" fill={edge} /></> : <><path d="M152 66c8-9 22-8 29 3-7 9-22 9-29-3Z" fill={eye} /><path d="M168 61c4 4 4 13 0 16-3-4-3-12 0-16Z" fill={ink} /></>}
      {look === 'p4' && <path d="M146 58h38l5 8-5 16h-26c-6 0-10-4-11-10ZM146 62 96 56" stroke="#fff6dd" strokeWidth="5" strokeLinejoin="round" />}
      <path d="M176 92l34 5M174 97l30 14" stroke={look === 'p5' ? '#fff' : eye} strokeWidth="2.200" strokeLinecap="round" />
      {look === 'p3' && <><path d="M108 74C94 40 106 18 134 20" stroke="var(--bt-phone, #e3edf8)" strokeWidth="6" strokeLinecap="round" /><ellipse cx="112" cy="80" rx="14" ry="18" fill="var(--bt-phone, #e3edf8)" transform="rotate(-10 112 80)" /><ellipse cx="112" cy="80" rx="7.500" ry="11" fill="var(--bt-phone-dim, #8fb4e2)" transform="rotate(-10 112 80)" /></>}
    </svg>
  );
};
