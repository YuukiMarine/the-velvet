/**
 * 靛蓝色房间 —— 走进天鹅绒房间。12-27 按作者的意思改回 P3R 自己那段过场（作者最早那一版照的也是它）：
 *   一片靛蓝退下去，镜头斜着冲进走廊，一路打滚；两边一扇扇白门掠过去，门光在地上交叉出青色（走廊的画法见 corridor.ts）
 *   → 尽头一扇门，玻璃蝶停在门边等了一下，自己先飞进去，镜头跟着扑进白光
 *   → 里面是雕花的铁格子墙，身后那扇门的光斜斜地打在墙上，名字写在光里 → 门关上，光收成一条缝。
 * 时间：原作整段约三秒，到进门为止压到两秒出头；名字停一秒多。
 */
import { type CSSProperties } from 'react';
import { Butterfly } from '@/components/hero/Butterfly';
import { emOf, fitPx } from '@/components/cheer/fit';
import { copyText } from '@/i18n/core';
import { LATTICE, paintCorridor } from './corridor';
import { bigRows, Ink, latinLine, Sheet, Splash, T, type SplashProps } from './kit';
import './splash-velvet.css';

const MS = 3700, IN = 2230;

/** 名字下面那道花：两边对称地卷出去 */
const curl = (cx: number, cy: number, r: number, from: number, turns: number) => Array.from({ length: 20 }, (_, i) => { const t = i / 19, a = from + t * turns * Math.PI * 2, q = r * (1 - 0.8 * t); return `${i ? 'L' : 'M'}${(cx + Math.cos(a) * q).toFixed(1)} ${(cy + Math.sin(a) * q).toFixed(1)}`; }).join('');
const CREST = 'M-104 0H-60M60 0H104M-60 0C-44 0-40-9-28-9M60 0C44 0 40-9 28-9M-60 0C-44 0-40 9-28 9M60 0C44 0 40 9 28 9' + [-1, 1].flatMap((s) => [-1, 1].map((t) => curl(s * 22, t * 9, 6, s > 0 ? 0 : Math.PI, s * t * 1.1))).join('');
/** 身后那扇门的光：打在墙上是歪着的一块门，落到地上越近越宽。墙和地在 y = 176 那条线上交界 */
const PATCH = 'M-108-352L92-384L134 160L-66 192Z', SPILL = 'M-66 192L134 160L330 640L-250 640Z';

export const SplashVelvet = (p: SplashProps) => {
  const name = copyText('靛蓝色房间'), one = fitPx(name, 318, 66, 0.62), rows = one >= 40 || emOf(name, 0.62) <= 3 ? [{ text: name, px: one }] : bigRows(318, [66, 66]), latin = latinLine(280, 15, 0.46), beat = Math.min(70, 350 / name.length);
  let n = -1;
  return (
    <Splash name="velvet" ms={MS} {...p}>
      <div data-show="" className="spl-full spl-a spl-off sv-hall" style={T(IN + 30)}>
        <Ink until={IN + 30} s={p.s} paint={paintCorridor} />
        <i className="spl-a spl-off2 sv-edge" style={T(1500, 420)} />
        <div className="spl-full spl-a sv-haze" style={T(0, 380)} />
        <div className="spl-full spl-a sv-white" style={T(1880, 260)} />
      </div>
      <div className="spl-full spl-a spl-on sv-room" style={T(IN)}>
        <Sheet>
          <defs>
            <pattern id="sv-iron" width="120" height="240" patternUnits="userSpaceOnUse" patternTransform="rotate(-9) scale(.94)"><path d={LATTICE} fill="none" stroke="#2138b8" strokeWidth="1.700" /></pattern>
            <pattern id="sv-iron2" width="120" height="240" patternUnits="userSpaceOnUse" patternTransform="rotate(-9) scale(.94)"><path d={LATTICE} fill="none" stroke="#0c1470" strokeWidth="1.900" /></pattern>
            <linearGradient id="sv-lit" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1b2fd8" stopOpacity=".5" /><stop offset=".62" stopColor="#2b52ff" stopOpacity=".92" /><stop offset="1" stopColor="#2f6bff" /></linearGradient>
            <linearGradient id="sv-pour" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1477f9" /><stop offset=".55" stopColor="#2ad4fa" /></linearGradient>
          </defs>
          <rect x="-1200" y="-900" width="2400" height="1076" fill="url(#sv-iron)" opacity=".7" />
          <path d="M-1200 365L1200-15V900H-1200Z" fill="#0b0529" /><path d="M-1200 365L1200-15" stroke="#2433ff" strokeWidth="2" opacity=".8" />
          <g className="spl-a sv-shut" style={T(MS - 440, 250)}><path d={PATCH} fill="url(#sv-lit)" /><path d={PATCH} fill="url(#sv-iron2)" opacity=".62" /><path d={SPILL} fill="url(#sv-pour)" /></g>
        </Sheet>
        <i className="sv-edge" />
        <div className="sv-title">
          {rows.map((r) => <div key={r.text} style={{ fontSize: `calc(var(--u) * ${r.px})` }}>{Array.from(r.text).map((c, i) => { n += 1; return <b key={i} className="spl-a sv-ch" style={T(Math.round(IN + 130 + n * beat), 460)}>{c === ' ' ? '\u00a0' : c}</b>; })}</div>)}
          <svg aria-hidden viewBox="-110 -20 220 40" fill="none" className="spl-a sv-crest" style={T(IN + 470, 460)}><path d={CREST} stroke="#c9dcff" strokeWidth="1.500" strokeLinecap="round" /><path d="M0-9L7 0 0 9-7 0Z" fill="#ffffff" /></svg>
          <em className="spl-a spl-fade" style={{ ...T(IN + 580, 380), ...latin.style, paddingLeft: latin.style.letterSpacing } as CSSProperties}>{latin.text}</em>
          <div className="spl-a sv-perch" style={T(IN + 80, 860)}><div data-flap="slow"><Butterfly halo={0} /></div></div>
        </div>
        <div data-show="" className="spl-full spl-a sv-clear" style={T(IN, 380)} />
      </div>
      <div className="spl-full spl-a spl-fade sv-close" style={T(MS - 240, 230)} />
    </Splash>
  );
};
