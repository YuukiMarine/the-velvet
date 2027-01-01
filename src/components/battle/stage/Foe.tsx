/**
 * 影子。等级分三档：贴着地爬的一滩（1–2）、披袍戴冠的（3–4）、背后张开一圈刃的（5 以上）。
 * 眼睛和纹路的颜色是它的弱点；弱点还没看出来时传 undefined，不然颜色先说漏了嘴。
 * 强敌和心魔身上带故障（glitch，12-31 作者要回来的）：隔两三秒抽一下，挨打也抽——身子按横条错开，两边翻出颜色，冒几块碎格。
 * 抽的那四分之一秒才有这些东西，平时不占层；由计时器直接改 data-glitch，不走 React。
 */
import { useEffect, useId, useRef, type CSSProperties } from 'react';
import type { AttributeId } from '@/types';
import { useBoldness } from '@/utils/boldness';
import './foe.css';

const OOZE = [
  'M16 236c18-16 46-10 76-15 48-8 94-9 122 2 26 4 36 14 12 21-42 13-150 14-196 2-18-3-24-6-14-10Z',
  'M78 232c-8-26-20-54-12-86 6-28 24-48 52-56 10-12 28-16 44-8 24 10 34 36 36 64 4 32-2 60-8 84Z',
  'M86 130c-26 2-48 14-60 34-8 18-10 38-12 54L3 236l15-6 1 15 11-14 13 11-3-16 13 6-11-18c-2-16 2-30 14-38 12-6 24-4 34 0Z',
  'M182 126c24 2 44 16 54 36 8 18 10 40 10 54l13 18-15-5-3 15-9-14-13 11 2-16-13 6 11-19c2-16-2-28-14-36-10-6-20-4-28 0Z',
];
const KING = [
  'M130 86c-26 6-46 22-56 48-12 34-22 72-34 112l22-12 10 20 20-18 16 22 22-20 22 20 16-22 20 18 10-20 22 12c-12-40-22-78-34-112-10-26-30-42-56-48Z',
  'M92 104 44 80l16 30-28 10 40 16ZM168 104l48-24-16 30 28 10-40 16Z',
  'M36 152 16 162 0 186l14-6-7 24 15-17-2 25 13-21 4 18 7-24 12-16ZM224 152l20 10 16 24-14-6 7 24-15-17 2 25-13-21-4 18-7-24-12-16Z',
];
const LORD = [
  'M130 122c-36-4-72 12-88 46-10 28-14 54-28 84l38-16 16 22 30-20 32 22 32-22 30 20 16-22 38 16c-14-30-18-56-28-84-16-34-52-50-88-46Z',
  'M60 150C30 146 6 160-6 186l-12 32 18-12-4 26 18-20 2 24 14-24 10 18 4-28 20-18ZM200 150c30-4 54 10 66 36l12 32-18-12 4 26-18-20-2 24-14-24-10 18-4-28-20-18Z',
];
const BLADE = 'M0-52 8-98 0-128-8-98Z';
const FAN = Array.from({ length: 13 }, (_, i) => -114 + i * 19);
const TICKS = Array.from({ length: 12 }, (_, i) => i * 30);

/** 画在身子外面的头：袍子那位的脸、冠和领口 */
const HEADS = [
  [],
  ['M103 46c10-12 44-12 54 0 5 23-6 47-27 58-21-11-32-35-27-58Z', 'M98 48 88 6l22 20L130-4l20 30 22-20-10 42c-18-9-46-9-64 0Z', 'M96 98l20-14 14 11 14-11 20 14-13 17-21-9-21 9Z'],
  ['M90 82c14-20 66-20 80 0 7 38-10 72-40 90-30-18-47-52-40-90Z'],
];
/** 整个身子的外形（画布用，坐标同 svg：-24 -14 308 280） */
export const foeShape = (level: number): Path2D => {
  const form = level <= 2 ? 0 : level <= 4 ? 1 : 2, out = new Path2D();
  for (const d of [...[OOZE, KING, LORD][form], ...HEADS[form]]) out.addPath(new Path2D(d));
  if (form === 2) for (const a of FAN) out.addPath(new Path2D(BLADE), new DOMMatrix().translate(130, 122).rotate(a).scale(a % 38 === 0 ? 1.08 : 0.92));
  return out;
};

/** 错开的横条：从多高起、多高；哪一条往哪边错在 foe.css */
const BANDS: [y: number, h: number][] = [[34, 30], [92, 15], [132, 34], [196, 17]];
/** 冒出来的碎格 */
const BITS: [x: number, y: number, w: number, h: number][] = [[18, 62, 34, 7], [206, 44, 26, 9], [196, 150, 46, 6], [-4, 176, 30, 10], [90, 20, 22, 6], [150, 214, 38, 7], [44, 120, 14, 14], [214, 102, 12, 12]];
const BURST_MS = 270;

/** 抽一下、停一会儿、再抽。how：1 强敌，2 心魔（抽得勤、错得远） */
const useGlitch = (how: 0 | 1 | 2, hurt: boolean) => {
  const ref = useRef<HTMLSpanElement>(null), kick = useRef<(() => void) | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!how || !el) return;
    let timer = 0, last = 0;
    const rest = () => { el.removeAttribute('data-glitch'); timer = window.setTimeout(burst, how === 2 ? 1300 + Math.random() * 1700 : 2200 + Math.random() * 2600); };
    const burst = () => {
      window.clearTimeout(timer);
      last = last % 3 + 1; // 三种错法轮着来
      el.setAttribute('data-glitch', String(last));
      // 心魔有时候连抽两下
      timer = window.setTimeout(how === 2 && Math.random() < 0.34 ? () => { el.removeAttribute('data-glitch'); timer = window.setTimeout(burst, 90); } : rest, BURST_MS);
    };
    kick.current = burst;
    timer = window.setTimeout(burst, 700 + Math.random() * 900);
    return () => { window.clearTimeout(timer); kick.current = null; el.removeAttribute('data-glitch'); };
  }, [how]);
  // 挨打：先让发白那一下过去，再抽
  useEffect(() => { if (!hurt) return; const h = window.setTimeout(() => kick.current?.(), 170); return () => window.clearTimeout(h); }, [hurt]);
  return ref;
};

export const Foe = ({ level, hurt = false, weak, size, className = '', still = false, glitch = 0 }: { level: number; hurt?: boolean; weak?: AttributeId; size?: number; className?: string; still?: boolean; /** 身上的故障：1 强敌，2 心魔 */ glitch?: 0 | 1 | 2 }) => {
  const bold = useBoldness(), on = glitch && !still && bold ? glitch : 0, ref = useGlitch(on, hurt);
  const id = useId().replace(/[^a-z0-9]/gi, ''), form = level <= 2 ? 0 : level <= 4 ? 1 : 2, body = [OOZE, KING, LORD][form];
  const ink = 'var(--fo-ink, #0a0714)', rim = 'var(--fo-rim, #4a3bff)', mask = 'var(--fo-mask, #e8edf8)', dim = 'var(--fo-mask-dim, #8f9cc4)', hot = 'var(--fo-hot, #ff3b4e)';
  return (
    <span ref={ref} className={`fo ${className}`} data-hurt={hurt || undefined} data-still={still || undefined} data-gl={on || undefined} style={{ width: size, '--fo-hot': weak ? `var(--at-${weak})` : undefined } as CSSProperties}>
      <svg aria-hidden viewBox="-24 -14 308 280" fill="none" overflow="visible">
        <defs>
          <radialGradient id={`${id}g`}><stop offset="0" stopColor={hot} stopOpacity=".5" /><stop offset="1" stopColor={hot} stopOpacity="0" /></radialGradient>
          {on > 0 && BANDS.map(([y, h], i) => <clipPath key={i} id={`${id}c${i}`}><rect x="-120" y={y} width="500" height={h} /></clipPath>)}
          <g id={`${id}s`}>
            {form === 2 && <g transform="translate(130 122)">{FAN.map(a => <path key={a} d={BLADE} transform={`rotate(${a}) scale(${a % 38 === 0 ? 1.08 : .92})`} />)}</g>}
            {body.map(d => <path key={d.slice(0, 12)} d={d} />)}
          </g>
        </defs>
        <ellipse cx="130" cy="130" rx="150" ry="140" fill={`url(#${id}g)`} />
        <g className="fo-body">
          {on > 0 && <g className="fo-gl"><use className="fo-ga" href={`#${id}s`} /><use className="fo-gb" href={`#${id}s`} /></g>}
          <g id={`${id}w`}>
          {form === 1 && (
            <g className="fo-ring" stroke={hot} opacity=".8"><circle cx="130" cy="96" r="88" strokeWidth="3" /><circle cx="130" cy="96" r="74" strokeWidth="1.400" strokeDasharray="3 6" />{TICKS.map(a => <path key={a} d="M130 14v12" strokeWidth={a % 90 ? 3 : 7} transform={`rotate(${a} 130 96)`} />)}</g>
          )}
          <use href={`#${id}s`} fill={rim} stroke={rim} strokeWidth="4" strokeLinejoin="round" transform="translate(-5 -3)" />
          <use href={`#${id}s`} fill={ink} />
          {form === 0 && (
            <>
              <g stroke={rim} strokeWidth="3" strokeLinecap="round" opacity=".75"><path d="M92 214c-6-22-10-44-4-66M112 224c-4-18-8-34-6-52M170 222c6-22 10-48 6-70M146 228c2-14 2-26 0-40M42 160c-8 8-12 20-14 34M224 158c8 10 10 22 12 34" /></g>
              <g fill={rim} opacity=".6"><path d="M96 232c0-8 8-8 8 0v12c0 5-8 5-8 0ZM158 230c0-7 7-7 7 0v16c0 5-7 5-7 0Z" /></g>
              <g transform="translate(130 122) rotate(-9)">
                <path d="M-31-36C-14-47 17-47 33-35 40-9 30 26 2 44-26 26-37-9-31-36Z" fill={mask} /><path d="M2-44c11 0 23 3 31 9C40-9 30 26 2 44Z" fill={dim} />
                <path d="M-25-9C-15-18-7-15-2-7-9 5-20 5-25-9ZM7-7C14-16 24-16 30-10 26 4 14 5 7-7Z" fill={ink} /><path d="M-18-8c4-4 8-4 11 0-3 5-8 5-11 0ZM13-8c4-4 9-4 12-1-3 5-9 5-12 1Z" fill={hot} />
                <path d="M-12 19c8 6 20 6 28-1" stroke={ink} strokeWidth="3" strokeLinecap="round" /><path d="M2-45-3-30 4-22" stroke={ink} strokeWidth="2.400" /><path d="M-6-31a8 8 0 1 0 9 11 7 7 0 0 1-9-11Z" fill={hot} opacity=".9" />
              </g>
            </>
          )}
          {form === 1 && (
            <>
              <g stroke={rim} strokeWidth="3" strokeLinecap="round" opacity=".8"><path d="M96 120c-10 36-18 74-24 114M116 112c-4 40-8 82-10 122M144 112c4 40 8 82 10 122M164 120c10 36 18 74 24 114" /></g>
              <path d="M130 108 116 168l14 74 14-74Z" fill={hot} opacity=".85" /><path d="M96 98l20-14 14 11 14-11 20 14-13 17-21-9-21 9Z" fill={dim} /><path d="M130 95l14-11 20 14-13 17-21-9Z" fill={mask} />
              <path d="M103 46c10-12 44-12 54 0 5 23-6 47-27 58-21-11-32-35-27-58Z" fill={mask} /><path d="M130 37c10 0 21 3 27 9 5 23-6 47-27 58Z" fill={ink} stroke={dim} strokeWidth="2" />
              <path d="M109 62c7-7 14-6 18 0-5 9-14 9-18 0Z" fill={ink} /><path d="M114 62c3-3 7-3 9 0-2 4-7 4-9 0Z" fill={hot} /><path d="M133 62c5-6 13-7 18 0-4 8-13 9-18 0Z" fill={hot} /><path d="M118 84c4 4 8 5 12 5" stroke={ink} strokeWidth="2.600" strokeLinecap="round" /><path d="M130 89c5 0 9-2 12-5" stroke={hot} strokeWidth="2.600" strokeLinecap="round" />
              <path d="M98 48 88 6l22 20L130-4l20 30 22-20-10 42c-18-9-46-9-64 0Z" fill={hot} /><path d="M130-4l20 30 22-20-10 42c-9-4-20-6-32-6Z" fill="#000" opacity=".28" /><circle cx="130" cy="26" r="5" fill={mask} />
            </>
          )}
          {form === 2 && (
            <>
              <g transform="translate(130 122)" stroke={hot} strokeWidth="2.400">{FAN.map(a => <path key={a} d="M0-60V-112" transform={`rotate(${a})`} opacity=".85" />)}</g>
              <g stroke={rim} strokeWidth="3" strokeLinecap="round" opacity=".85"><path d="M76 160c-14 26-20 52-28 78M104 152c-8 32-12 58-14 88M156 152c8 32 12 58 14 88M184 160c14 26 20 52 28 78" /></g>
              <path d="M52 178c52 24 104 24 156 0M44 204c58 26 114 26 172 0" stroke={dim} strokeWidth="6" strokeDasharray="13 7" strokeLinecap="round" opacity=".75" />
              <path d="M90 82c14-20 66-20 80 0 7 38-10 72-40 90-30-18-47-52-40-90Z" fill={mask} stroke={ink} strokeWidth="4" /><path d="M130 67c16 0 32 5 40 15 7 38-10 72-40 90Z" fill={ink} stroke={dim} strokeWidth="2.400" />
              <path d="M97 106c11-10 23-8 29 1-7 14-22 14-29-1Z" fill={ink} /><path d="M105 106c5-5 11-5 14 0-3 7-11 7-14 0Z" fill={hot} /><path d="M134 107c7-10 19-11 29-1-8 14-22 15-29 1Z" fill={hot} />
              <path d="M130 74c7 6 7 16 0 24-7-8-7-18 0-24Z" fill={hot} stroke={ink} strokeWidth="2.500" /><path d="M110 138l8 5 6-5 6 6" stroke={ink} strokeWidth="3" strokeLinejoin="round" /><path d="M130 144l6-6 6 5 8-5" stroke={hot} strokeWidth="3" strokeLinejoin="round" /><path d="M112 122l-5 12M148 122l5 12" stroke={hot} strokeWidth="3" strokeLinecap="round" />
            </>
          )}
          </g>
          {on > 0 && (
            <g className="fo-gl">
              {BANDS.map((_, i) => <g key={i} clipPath={`url(#${id}c${i})`}><g className="fo-gs" data-i={i}><use href={`#${id}w`} /></g></g>)}
              {BITS.map(([x, y, w, h], i) => <rect key={i} className="fo-gx" data-i={i % 4} x={x} y={y} width={w} height={h} fill={i % 3 === 0 ? hot : i % 3 === 1 ? 'var(--fo-gl-a, #35f0ff)' : 'var(--fo-gl-b, #ff2f7d)'} />)}
            </g>
          )}
          <use className="fo-flash" href={`#${id}s`} fill="#fff" />
        </g>
      </svg>
    </span>
  );
};
