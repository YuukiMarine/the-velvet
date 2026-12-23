/**
 * 潜入战场的两张底图（蓝、粉、自定义还是原来的碎钟，在 InfiltrationOverlay.tsx 里）。整段 2.3 秒，都画在 390×844 的画板上：
 *   黄 —— P4 的午夜电视：没开的电视到了零点自己亮起来，屏幕像水面一样漾开，人被吸进去，穿过一圈圈圆角框
 *   红 —— P5 进宫殿：红黑的波纹把现实推开，城堡、月亮拼成一张剪贴画，宣告卡甩上来，剪字砸上去，最后一把短刀飞来把卡钉住
 */
import { useId, type CSSProperties } from 'react';
import { fitPx } from '@/components/cheer/fit';
import { Crack, Dagger } from '@/components/hero/Dagger';
import { starPts } from '@/components/p5r/kit';
import { Ransom } from '@/components/p5r/Ransom';
import { useT } from '@/i18n/core';
import { CASE, HOLE, Knobs } from './WarnScenes';

const at = (i: number) => ({ '--i': i }) as CSSProperties;
const FULL = { x: -1500, y: -900, width: 3400, height: 2700 };

// ── 黄 ──────────────────────────────────────────────────────────────────────

const RAIN = Array.from({ length: 34 }, (_, i) => { const x = -420 + ((i * 197) % 1230), y = -120 + ((i * 331) % 1040), n = 46 + ((i * 53) % 60); return `M${x} ${y}l-${(n * 0.16).toFixed(0)} ${n}`; }).join('');
const FRAMES = ['b', 'c', 'a', 'k', 'd', 'w', 'e', 'a', 'k'];

export const EnterP4 = () => {
  const t = useT(), word = t('battle.infiltrate');
  return (
    <>
      <svg aria-hidden className="ch-art nf4" viewBox="0 0 390 844">
        <rect {...FULL} className="base" />
        <g>{FRAMES.map((c, i) => <rect key={i} className="nf4-ring" style={at(i)} x="0" y="212" width="390" height="390" rx="70" fill="none" stroke={`var(--nf-${c})`} strokeWidth="42" />)}</g>
        <g className="nf4-room">
          <g transform="translate(75 310) scale(2.700)">
            <path fillRule="evenodd" className="wall" d={`M-900-900H1000V1000H-900Z${HOLE}`} />
            <path className="ant" d="M46 2 20-40M52 2 86-34" /><path fillRule="evenodd" className="set" d={CASE + HOLE} /><Knobs /><path className="line" d={CASE + HOLE} />
            <path className="floor" d="M-900 82H1000V1000H-900Z" /><path className="desk" d="M-26 82H126l12 12H-38Z" />
          </g>
          <path className="nf4-rain" d={RAIN} />
          <g className="nf4-off" transform="translate(75 310) scale(2.700)"><path className="glass" d={HOLE} /><path fill="#fff" opacity=".07" d="M12 10h26L14 72h-6Z" /><text x="40" y="50" textAnchor="middle">0:00</text></g>
          <g className="nf4-hum" transform="translate(75 310) scale(2.700)">{[0, 1, 2].map((i) => <ellipse key={i} style={at(i)} cx="40" cy="41" rx="34" ry="30" />)}</g>
        </g>
      </svg>
      <p aria-hidden className="nf-w nf4-w"><b style={{ fontSize: fitPx(word, 344, 70, 0.6) }}>{word}</b></p>
      <p className="nf-sub nf4-sub">潜入 · 影时间</p>
      <i aria-hidden className="nf-flash" />
    </>
  );
};

// ── 红 ──────────────────────────────────────────────────────────────────────

/** 晃着的一圈：半径 r，边上起伏不齐 */
const wave = (r: number, k: number) => `M${Array.from({ length: 72 }, (_, i) => { const a = (i / 72) * Math.PI * 2, q = r * (1 + 0.075 * Math.sin(5 * a + k) + 0.04 * Math.sin(11 * a + k * 2)); return `${(195 + Math.cos(a) * q).toFixed(1)} ${(422 + Math.sin(a) * q).toFixed(1)}`; }).join('L')}Z`;
const WAVES = [1180, 900, 690, 530, 400, 290, 190, 100];
const CASTLE = 'M-900 1800V640H-120V560l20-66 20 66v70h42V520l24-88 24 88v96h34V470l-8-10 34-128 34 128-8 10v120h30v-52l18-60 18 60v60h34V430l-10-12 40-150 40 150-10 12v176h32v-66l20-66 20 66v40h52V520l26-92 26 92v90H1300V1800Z';
const LIT = 'M108 500h11v26h-11ZM108 548h11v26h-11ZM242 470h12v30h-12ZM242 524h12v30h-12ZM-8 556h9v22h-9ZM398 566h9v22h-9ZM196 600h9v22h-9Z';

export const EnterP5 = () => {
  const t = useT(), id = useId().replace(/[^a-z0-9]/gi, ''), word = t('battle.infiltrate');
  return (
    <>
      <svg aria-hidden className="ch-art nf5" viewBox="0 0 390 844">
        <defs>
          <pattern id={`${id}s`} width="104" height="104" patternUnits="userSpaceOnUse" patternTransform="rotate(-16)"><rect width="104" height="104" fill="#fff" />{[74, 60, 46, 32, 18].map((r, i) => <polygon key={r} points={starPts(52, 56, r, 0)} fill={i % 2 ? '#fff' : '#0a0a0a'} />)}</pattern>
          <pattern id={`${id}d`} width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><circle cx="4" cy="4" r="2" fill="#000" /></pattern>
        </defs>
        <rect {...FULL} fill="#6f6f72" /><rect {...FULL} fill={`url(#${id}d)`} opacity=".5" />
        <g>{WAVES.map((r, i) => <path key={r} className="nf5-wave" style={at(WAVES.length - i)} d={wave(r, i * 1.3)} fill={i % 2 ? '#0a0a0a' : 'var(--nf-red)'} />)}</g>
        <rect className="nf5-red" {...FULL} fill="var(--nf-red)" /><path className="nf5-red" d="M-900 420 500-40 1400 200V-900H-900Z" fill="var(--nf-deep)" />
        <g className="nf5-moon"><circle cx="262" cy="236" r="116" fill="var(--nf-moon)" /><circle cx="262" cy="236" r="116" fill={`url(#${id}d)`} opacity=".12" /><circle cx="222" cy="206" r="17" fill="var(--nf-moon2)" /><circle cx="292" cy="270" r="24" fill="var(--nf-moon2)" /><circle cx="300" cy="188" r="11" fill="var(--nf-moon2)" /></g>
        <g className="nf5-castle"><path d={CASTLE} fill="#0a0a0a" /><path d={LIT} fill="var(--nf-moon)" /></g>
        <path className="nf5-r" d="M900 300 268 700 330 1300 1500 1800Z" fill="#0a0a0a" /><path className="nf5-r" d="M900 320 286 704 352 1300 1500 1800Z" fill={`url(#${id}s)`} />
        <g className="nf5-l"><path d="M-900 640 196 742 96 1300-900 1800Z" fill="#fff" stroke="#0a0a0a" strokeWidth="9" /><path d="M-900 800 176 800 96 1300-900 1800Z" fill={`url(#${id}d)`} opacity=".5" /><g fill="#0a0a0a"><circle cx="164" cy="764" r="9" /><circle cx="146" cy="784" r="4.500" /><circle cx="176" cy="786" r="3" /><path d="M-40 844C10 816 60 840 104 822 128 814 140 836 130 860L-60 900Z" /></g></g>
        <g className="nf5-cut"><path d="M-900 650 420 462 900 300V420L300 560-900 760Z" fill="var(--nf-cream)" /><path d="M-900 560 300 520 900 512V590L200 580-900 690Z" fill="var(--nf-cyan)" /><path d="M-900 480 560 470 210 560-900 700Z" fill="var(--nf-hot)" /></g>
        <g className="nf5-card"><g transform="translate(112 352) rotate(-13) scale(1.080)"><rect x="-58" y="-78" width="124" height="166" fill="#000" /><rect x="-64" y="-86" width="124" height="166" fill="var(--nf-red)" stroke="#fff" strokeWidth="5" /><path d="M-64 30 60-30V80H-64Z" fill={`url(#${id}d)`} opacity=".55" /><rect x="-54" y="-76" width="104" height="146" fill="none" stroke="#000" strokeWidth="3" /><polygon points={starPts(-2, -4, 46, -90)} fill="#000" /><polygon points={starPts(-2, -4, 31, -90)} fill="#fff" /><polygon points={starPts(-2, -4, 17, -90)} fill="#000" /></g></g>
        <g transform="translate(110 348) scale(.62)"><Crack className="nf5-crack" fill="#fff" /></g>
        <g className="nf5-knife"><g transform="rotate(-13 110 348)"><Dagger x="67" y="65" width="86" height="287" halo={14} /></g></g>
      </svg>
      <p aria-hidden className="nf-w nf5-w" style={{ fontSize: fitPx(word, 350, 60, 0.77) }}><Ransom text={word} seed="enter" /></p>
      <p className="nf-sub nf5-sub"><b>潜入</b><b>影时间</b></p>
      <i aria-hidden className="nf5-shut" />
    </>
  );
};
