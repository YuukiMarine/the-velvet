/**
 * 潜入战场的三张底图。1.9 秒停住，塔搭好了才收场，都画在 390×844 的画板上：
 *   蓝、粉、自定义 —— P3 的影时间：两根针并到零点，咚的一声，绿光从地面漫上来，灯全灭了，街上站起一排棺材；收场从表心钻进去
 *   黄 —— P4 的午夜电视：没开的电视到了零点自己亮起来，屏幕像水面一样漾开，人被吸进去，穿过一圈圈圆角框
 *   红 —— P5 进宫殿：红黑的波纹把现实推开，城堡、月亮拼成一张剪贴画，宣告卡甩上来，剪字砸上去，最后一把短刀飞来把卡钉住
 */
import { useId, useState, type CSSProperties } from 'react';
import { fitPx } from '@/components/cheer/fit';
import { Crack, Dagger } from '@/components/hero/Dagger';
import { starPts } from '@/components/p5r/kit';
import { Ransom } from '@/components/p5r/Ransom';
import { useT } from '@/i18n/core';
import { easeOut, Paint, span, type Pen } from '@/ui/Paint';
import { CASE, HOLE } from './WarnScenes';

const at = (i: number) => ({ '--i': i }) as CSSProperties;
const FULL = { x: -1500, y: -900, width: 3400, height: 2700 };

// ── 蓝、粉、自定义 ──────────────────────────────────────────────────────────

const ROOFS = 'M-900 1800V650H-160V604h70v-40h54v64H0V566h44v-62h16v-26h20v26h16v84h30v-40h46v70h42V540h22v-30h28v30h18v70h34v-84h38v-52h12v52h32v92h48v-60h64v44h70v40H1300V1800Z';
const FAR = 'M-900 1800V600H-90V540h52v34h60v-70h34v-40h30v40h26v92h44v-62h60v40h36v-88h26v-34h26v34h34v96h50v-50h70v64H1300V1800Z';
const LAMPS = [[-30, 590], [-14, 590], [58, 520], [58, 540], [76, 520], [76, 560], [140, 566], [156, 566], [214, 566], [232, 590], [300, 548], [300, 570], [316, 548], [360, 640], [376, 640], [440, 610]].map(([x, y]) => `M${x} ${y}h8v11h-8Z`).join('');
const TICKS = Array.from({ length: 60 }, (_, i) => { const a = (i * Math.PI) / 30, big = i % 5 === 0, r = i % 15 === 0 ? 106 : big ? 114 : 126; return { d: `M${(Math.sin(a) * r).toFixed(1)} ${(-Math.cos(a) * r).toFixed(1)}L${(Math.sin(a) * 132).toFixed(1)} ${(-Math.cos(a) * 132).toFixed(1)}`, big }; });
const HOURS = TICKS.filter((x) => x.big).map((x) => x.d).join(''), MINUTES = TICKS.filter((x) => !x.big).map((x) => x.d).join('');
/** 一口竖着的棺材，脚在 0,0 */
const COFFIN = 'M-17 0-25-58-15-86H15L25-58 17 0Z', LID = 'M-11-7-18-56-10-77H10L18-56 11-7Z';
const COFFINS = [[26, 836, 1.5], [88, 792, 0.98], [318, 796, 1.02], [372, 842, 1.56], [-70, 820, 1.3], [470, 824, 1.32]] as const;

/** 同一条街画两遍：零点之前、零点之后。后一张盖在上面，从下往上露出来 */
const Midnight = ({ dark = false }: { dark?: boolean }) => (
  <svg aria-hidden className={`ch-art nf3 ${dark ? 'nf3-b' : 'nf3-a'}`} viewBox="0 0 390 844">
    <rect {...FULL} className="sky" /><path className="sky2" d="M-900 1800V420C-300 560 60 610 420 560 780 510 1000 470 1300 440V1800Z" />
    {dark && <><circle className="glow" cx="195" cy="318" r="262" /><circle className="glow" cx="195" cy="318" r="214" /></>}
    <path className="far" d={FAR} /><path className="near" d={ROOFS} />{!dark && <path className="lamp" d={LAMPS} />}
    <g transform="translate(195 318)">
      <g className="nf3-clock">
        <circle r="156" className="ring" /><circle r="142" className="dial" /><circle r="142" fill="none" className="rim" /><path d={MINUTES} className="t1" /><path d={HOURS} className="t2" />
        <path className="hand nf3-h" d="M-8 22-6-66 0-84 6-66 8 22Z" /><path className="hand nf3-m" d="M-5 30-4-108 0-126 4-108 5 30Z" /><circle r="13" className="hub" /><circle r="5" className="dial" />
      </g>
    </g>
    <path className="street" d="M-900 1800V764C-300 744 60 738 400 742 780 746 1000 758 1300 770V1800Z" />
    {dark && <>
      <g className="pool"><ellipse cx="60" cy="838" rx="96" ry="13" /><ellipse cx="342" cy="842" rx="104" ry="14" /><ellipse cx="206" cy="800" rx="58" ry="7" /></g>
      {COFFINS.map(([x, y, k], i) => <g key={x} transform={`translate(${x} ${y}) scale(${k})`}><g className="nf3-box" style={at(i)}><path d={COFFIN} className="box" /><path d={LID} className="lid" /><path d="M0-64 6-50 0-36-6-50ZM0-30V-16" className="mark" /></g></g>)}
    </>}
  </svg>
);

export const EnterP3 = () => {
  const t = useT(), word = t('battle.infiltrate');
  return (
    <>
      <div className="nf3-lay"><Midnight /></div>
      <div className="nf3-lay nf3-rise"><Midnight dark /></div>
      <svg aria-hidden className="ch-art nf3-tide" viewBox="0 0 390 844"><path className="t0" d="M-900 40C-600-20-360 76-90 24 60-6 150 62 300 20 480-30 700 64 1300 10V150C900 190 620 120 380 162 200 194 60 132-120 170-380 206-640 140-900 180Z" /><path className="t1" d="M-900 84C-560 30-330 116-60 70 90 44 190 104 340 66 520 24 760 106 1300 58V128C960 164 660 106 420 140 240 166 100 112-90 146-360 184-620 120-900 156Z" /></svg>
      <i aria-hidden className="nf3-dong" />
      <p aria-hidden className="nf-w nf3-w"><b style={{ fontSize: fitPx(word, 350, 74, 0.62) }}>{word}</b></p>
      <p className="nf-sub nf3-sub">潜入 · 影时间</p>
      <i aria-hidden className="nf3-in" />
    </>
  );
};

// ── 黄 ──────────────────────────────────────────────────────────────────────

/** 雨丝：从哪儿落、多长 */
const RAIN = Array.from({ length: 34 }, (_, i) => ({ x: -420 + ((i * 197) % 1230), y: -120 + ((i * 331) % 1040), n: 46 + ((i * 53) % 60) }));
const FRAMES = ['b', 'c', 'a', 'k', 'd', 'w', 'e', 'a', 'k'];
/** 每毫秒往里钻多少：放大的倍数匀速涨，看着才不是越冲越快。最后半秒慢下来停住：那时候外面在搭塔，停着才看不出卡 */
const DIVE = Math.log(120) / 1080;
/** 电视自己亮起来 / 开始往里钻 / 穿进去了 / 开始慢下来 / 停住 */
const ON = 400, GO = 500, IN = 1220, EASE = 1300, REST = 1880;
const ANTENNA = 'M46 2 20-40M52 2 86-34', FLOOR = 'M-900 82H1000V1000H-900Z', DESK = 'M-26 82H126l12 12H-38Z', WALL = `M-900-900H1000V1000H-900Z${HOLE}`, VENT = 'M81 46h12M81 52h12M81 58h12M81 64h12';

/**
 * 整段画在一块画布上（12-31 作者：黄色的入场会闪）。以前每一圈方框、每样家具各占一层，手机显存装不下就丢画面；
 * 另外两处是自己写出来的闪：电视关屏时忽明忽暗，收尾整屏刷白。现在照老显像管的开机：一道亮线上下拉开；收场是最后一圈方框追上来（enter.css 的 .nf4-in），落进塔的暗色里
 */
const midnight = () => {
  const path = Object.fromEntries(Object.entries({ hole: HOLE, set: CASE + HOLE, wall: WALL, antenna: ANTENNA, floor: FLOOR, desk: DESK, vent: VENT }).map(([k, d]) => [k, new Path2D(d)]));
  /** 一圈圆角方框，中心在电视屏幕的正中 */
  const frame = (c: CanvasRenderingContext2D, s: number) => { c.beginPath(); c.roundRect(195 - 195 * s, 407 - 195 * s, 390 * s, 390 * s, 70 * s); };
  return ({ c, x0, y0, x1, y1, ink }: Pen, t: number) => {
    const full = () => c.fillRect(x0, y0, x1 - x0, y1 - y0);
    c.fillStyle = ink('--nf-base'); full();
    // 一圈圈往外冲的方框：小的在里面，冲出屏幕就从中心再来
    const p = span(t, EASE, REST), flow = Math.min(t, EASE) + (REST - EASE) * (p - p * p / 2);
    for (let i = 0; i < FRAMES.length; i++) {
      const s = 0.05 * Math.exp(DIVE * ((flow + i * 120) % 1080)), w = 42 * s;
      if (s * 195 - w > Math.max(195 - x0, 407 - y0, x1 - 195, y1 - 407) * 1.5) continue;
      c.strokeStyle = ink(`--nf-${FRAMES[i]}`); c.lineWidth = w; frame(c, s); c.stroke();
    }
    // 屋子和电视：往屏幕里钻的时候连镜头一起放大，穿进去以后就不画了
    if (t < IN) {
      const z = Math.exp(Math.log(10) * span(t, GO, IN) ** 2.2), open = easeOut(span(t, ON, ON + 130), 2);
      c.save(); c.translate(183, 421); c.scale(z, z); c.translate(-183, -421); c.save(); c.translate(75, 310); c.scale(2.7, 2.7); c.lineCap = 'round';
      c.fillStyle = ink('--nf-wall'); c.fill(path.wall, 'evenodd');
      c.strokeStyle = ink('--nf-edge'); c.lineWidth = 2.4; c.stroke(path.antenna);
      c.fillStyle = ink('--nf-set'); c.fill(path.set, 'evenodd');
      c.fillStyle = ink('--nf-knob'); for (const [y, r] of [[17, 5.5], [32, 4.2]]) { c.beginPath(); c.arc(87, y, r, 0, 7); c.fill(); }
      c.lineWidth = 2.2; c.stroke(path.vent); c.lineWidth = 1.2; c.stroke(path.set);
      c.fillStyle = ink('--nf-floor'); c.fill(path.floor); c.fillStyle = ink('--nf-desk'); c.fill(path.desk);
      // 关着的屏幕：亮线从当中上下拉开
      if (open < 1) {
        c.save(); c.clip(path.hole); c.fillStyle = ink('--nf-glass'); const gap = 34 * open;
        c.fillRect(4, 4, 74, 37 - gap); c.fillRect(4, 41 + gap, 74, 40);
        if (open > 0) { c.fillStyle = '#fff'; c.fillRect(4, 41 - gap - 1.1, 74, 1.5); c.fillRect(4, 41 + gap - 0.4, 74, 1.5); } else {
          c.fillStyle = 'rgba(255, 255, 255, .07)'; c.beginPath(); c.moveTo(12, 10); c.lineTo(38, 10); c.lineTo(14, 72); c.lineTo(8, 72); c.fill();
          c.fillStyle = ink('--nf-a'); c.font = '400 21px "Velvet Yellow Display", "Velvet Heavy Serif SC", serif'; c.textAlign = 'center'; c.fillText('0:00', 40, 50);
        }
        c.restore();
      }
      // 像水面一样漾开的三圈
      c.save(); c.clip(path.hole); c.strokeStyle = '#fff'; c.lineWidth = 1.4;
      for (let i = 0; i < 3; i++) { const p = span(t, ON + 20 + i * 130, ON + 620 + i * 130); if (p <= 0 || p >= 1) continue; const k = 0.1 + 0.9 * easeOut(p, 2); c.globalAlpha = 0.9 * (1 - p); c.beginPath(); c.ellipse(40, 41, 34 * k, 30 * k, 0, 0, 7); c.stroke(); }
      c.restore(); c.restore();
      // 窗外的雨
      c.strokeStyle = ink('--nf-rain'); c.lineWidth = 1.6; c.globalAlpha = 0.3; c.beginPath();
      const fall = (t % 500) / 500; for (const { x, y, n } of RAIN) { const a = x + 12 - 12 * fall, b = y - 76 + 76 * fall; c.moveTo(a, b); c.lineTo(a - n * 0.16, b + n); } c.stroke();
      c.restore(); c.globalAlpha = 1;
    }
    return t < REST;
  };
};

export const EnterP4 = () => {
  const t = useT(), word = t('battle.infiltrate'), [draw] = useState(midnight);
  return (
    <>
      <Paint draw={draw} still={REST} />
      <p aria-hidden className="nf-w nf4-w"><b style={{ fontSize: fitPx(word, 344, 70, 0.6) }}>{word}</b></p>
      <p className="nf-sub nf4-sub">潜入 · 影时间</p>
      <i aria-hidden className="nf4-in" />
    </>
  );
};

// ── 红 ──────────────────────────────────────────────────────────────────────

/** 晃着的一圈：半径 r，边上起伏不齐 */
const wave = (c: CanvasRenderingContext2D, r: number, k: number) => { c.beginPath(); for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2, q = r * (1 + 0.075 * Math.sin(5 * a + k) + 0.04 * Math.sin(11 * a + k * 2)); c.lineTo(195 + Math.cos(a) * q, 422 + Math.sin(a) * q); } c.closePath(); };
const WAVES = [1180, 900, 690, 530, 400, 290, 190, 100];
/** 红黑的波纹从当中推开：后出的在上面。0.56 秒整屏的红盖上来，就不用再画了 */
const ripples = ({ c, x0, y0, x1, y1, ink }: Pen, t: number) => {
  c.clearRect(x0, y0, x1 - x0, y1 - y0);
  WAVES.forEach((r, i) => { const p = span(t, (WAVES.length - i) * 45, (WAVES.length - i) * 45 + 620); if (p <= 0 || p >= 1) return; c.fillStyle = i % 2 ? '#0a0a0a' : ink('--nf-red'); wave(c, r * (0.02 + 0.98 * p * (1.6 - 0.6 * p)), i * 1.3); c.fill(); });
  return t < 600;
};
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
      </svg>
      <Paint draw={ripples} />
      <svg aria-hidden className="ch-art nf5" viewBox="0 0 390 844">
        <rect className="nf5-red ch-clip" {...FULL} fill="var(--nf-red)" /><path className="nf5-red ch-clip" d="M-900 420 500-40 1400 200V-900H-900Z" fill="var(--nf-deep)" />
        <g className="nf5-moon"><circle cx="262" cy="236" r="116" fill="var(--nf-moon)" /><circle cx="262" cy="236" r="116" fill={`url(#${id}d)`} opacity=".12" /><circle cx="222" cy="206" r="17" fill="var(--nf-moon2)" /><circle cx="292" cy="270" r="24" fill="var(--nf-moon2)" /><circle cx="300" cy="188" r="11" fill="var(--nf-moon2)" /></g>
        <g className="nf5-castle ch-clip"><path d={CASTLE} fill="#0a0a0a" /><path d={LIT} fill="var(--nf-moon)" /></g>
        <path className="nf5-r ch-clip" d="M900 300 268 700 330 1300 1500 1800Z" fill="#0a0a0a" /><path className="nf5-r ch-clip" d="M900 320 286 704 352 1300 1500 1800Z" fill={`url(#${id}s)`} />
        <g className="nf5-l ch-clip"><path d="M-900 640 196 742 96 1300-900 1800Z" fill="#fff" stroke="#0a0a0a" strokeWidth="9" /><path d="M-900 800 176 800 96 1300-900 1800Z" fill={`url(#${id}d)`} opacity=".5" /><g fill="#0a0a0a"><circle cx="164" cy="764" r="9" /><circle cx="146" cy="784" r="4.500" /><circle cx="176" cy="786" r="3" /><path d="M-40 844C10 816 60 840 104 822 128 814 140 836 130 860L-60 900Z" /></g></g>
        <g className="nf5-cut"><path className="ch-clip" d="M-900 650 420 462 900 300V420L300 560-900 760Z" fill="var(--nf-cream)" /><path className="ch-clip" d="M-900 560 300 520 900 512V590L200 580-900 690Z" fill="var(--nf-cyan)" /><path className="ch-clip" d="M-900 480 560 470 210 560-900 700Z" fill="var(--nf-hot)" /></g>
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
