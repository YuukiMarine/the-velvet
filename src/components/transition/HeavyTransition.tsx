/**
 * HeavyTransition / TransitionLayer —— 重转场演出层（PRD_V2.5_FINAL §4.3）。
 *
 * App 顶层挂 <TransitionLayer/>，向 transitionDirector 注册；仪式点调
 * playHeavyTransition(midpoint) 触发当前频道的演出：
 *   P5 star-tear   ：主题色条+黑条 -20° 斜扫铺满 → midpoint → 幕布被星形「反撕」离场
 *                    （clip 幕布为星形，expanded→collapsed morph，新页从四缘向中心显现）；
 *   P4 iris        ：四角星从正中炸开，黑、天空、黄三圈撑满 → midpoint → 黄幕正中再开一颗星（curtains.tsx）；
 *   P3 splash      ：水柱从上砸下来灌满 → midpoint → 从中间裂开、流走（curtains.tsx）；
 *   neutral fade   ：黑幕淡入淡出。
 * 总时长 0.7~1.0s（guide §7.1 重 cut-in 档）；只用 transform/clip-path/opacity。
 *
 * D0：Layer 拒接请求 → director 同步执行 midpoint，零演出（guide 降级铁律）。
 * 演出中再次触发同样拒接（midpoint 直接执行），防双层幕布。
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { motion } from 'motion/react';
import { MorphSVGPlugin } from 'gsap/MorphSVGPlugin';
import { gsap } from '@/utils/gsap';
import { useBoldness } from '@/utils/boldness';
import { zClass } from '@/utils/zIndex';
import { buildStar, STAR_SPIKES } from './starPath';
import { IrisAct, SplashAct } from './curtains';
import { _registerTransitionLayer, type HeavyTransitionRequest } from '@/ui/transitionDirector';

interface ActProps {
  midpoint: () => void;
  onDone: () => void;
}

/** 时间轴工具：挂载即按 [ms, fn] 顺序执行，卸载全清 */
const useTimeline = (steps: [number, () => void][]) => {
  const stepsRef = useRef(steps);
  useEffect(() => {
    const ids = stepsRef.current.map(([ms, fn]) => window.setTimeout(fn, ms));
    return () => ids.forEach(clearTimeout);
  }, []);
};

// ── P5：星形反撕（GSAP MorphSVG，同 StarTearOverlay 技法、方向相反）────────────
// 「TAKE YOUR TIME」剪报拼贴（P5 装载语法）：大小写不一、逐字块贴、微旋错落。
// null = 词间距；palette 索引显式给定——幕布字区是黑底，不排纯黑砖（黑上黑隐身）。
const TYT_PALETTE = [
  { bg: '#f0e9df', fg: '#c00008' },
  { bg: '#c00008', fg: '#f8f8f6' },
  { bg: '#9b9791', fg: '#050505' },
  { bg: '#f0e9df', fg: '#050505' },
] as const;
const TYT_TILES: (readonly [string, number, number, number] | null)[] = [
  // [字, 字号, 旋转deg, palette 序号]（总宽须 <430px，450 屏起点 3.5% 不裁尾）
  ['T', 25, -6, 0], ['A', 20, 5, 1], ['k', 23, -3, 2], ['E', 19, 7, 3], null,
  ['y', 20, -7, 1], ['O', 24, 4, 0], ['U', 19, -4, 3], ['r', 22, 6, 2], null,
  ['T', 23, -5, 1], ['i', 18, 8, 0], ['M', 25, -4, 3], ['E', 20, 5, 2],
];

const StarTearAct = ({ midpoint, onDone }: ActProps) => {
  const curtainRef = useRef<HTMLDivElement>(null);
  const bar1Ref = useRef<HTMLDivElement>(null);
  const bar2Ref = useRef<HTMLDivElement>(null);
  const sliverRef = useRef<HTMLDivElement>(null);
  const stampRef = useRef<HTMLDivElement>(null);
  const tytRef = useRef<HTMLDivElement>(null);
  const morphRef = useRef<SVGPathElement>(null);

  useEffect(() => {
    gsap.registerPlugin(MorphSVGPlugin);
    const w = window.innerWidth;
    const h = window.innerHeight;
    const maxDim = Math.max(w, h);
    const expanded = buildStar(w / 2, h / 2, STAR_SPIKES, maxDim * 2.2, maxDim * 1.18, 0.42, 23);
    const collapsed = buildStar(w / 2, h / 2, STAR_SPIKES, 4, 2, 0.2, 7);

    const path = morphRef.current!;
    const curtain = curtainRef.current!;
    path.setAttribute('d', expanded);

    const syncClip = () => {
      const d = path.getAttribute('d');
      if (!d) return;
      curtain.style.clipPath = `path('${d}')`;
      (curtain.style as CSSStyleDeclaration & { webkitClipPath?: string }).webkitClipPath = `path('${d}')`;
    };
    syncClip();

    const tl = gsap.timeline({ onComplete: onDone });
    // 三层斜扫入（红 / 黑 / 纸斜条）——节奏比旧版收紧约 0.1s（用户口径「太慢」）
    tl.fromTo(bar1Ref.current, { xPercent: -140, skewX: -20 }, { xPercent: 0, skewX: -20, duration: 0.18, ease: 'power3.out' }, 0);
    tl.fromTo(bar2Ref.current, { xPercent: -140, skewX: -20 }, { xPercent: 0, skewX: -20, duration: 0.18, ease: 'power3.out' }, 0.04);
    tl.fromTo(sliverRef.current, { xPercent: 150 }, { xPercent: 0, duration: 0.2, ease: 'power3.out' }, 0.06);
    // 中心星印：纸白巨星带红芯砸下（盖在黑幕上，随幕布一起被反撕带走）
    tl.fromTo(stampRef.current, { scale: 0, rotation: -40 }, { scale: 1, rotation: -8, duration: 0.18, ease: 'back.out(2.2)' }, 0.14);
    // 拼贴字逐块贴上（yPercent/opacity 单独 tween，静态 rotate 由 GSAP 原样保留）
    tl.fromTo(
      tytRef.current!.children,
      { yPercent: 130, opacity: 0 },
      { yPercent: 0, opacity: 1, duration: 0.15, stagger: 0.013, ease: 'back.out(2)' },
      0.12,
    );
    // 全遮时刻：切页（被幕布挡住）
    tl.call(midpoint, undefined, 0.26);
    // 幕布星形反撕离场：星 expanded → collapsed，可见幕布从四缘向中心缩没
    tl.to(path, { duration: 0.38, morphSVG: { shape: collapsed, shapeIndex: 0 }, ease: 'power2.in', onUpdate: syncClip }, 0.34);

    return () => { tl.kill(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className={`fixed inset-0 ${zClass.transition} pointer-events-auto`} aria-hidden>
      <div ref={curtainRef} className="absolute inset-0">
        <div ref={bar1Ref} className="absolute top-0 bottom-0" style={{ background: 'var(--color-primary)', left: '-30%', width: '160%', zIndex: 1 }} />
        <div ref={bar2Ref} className="absolute top-0 bottom-0" style={{ background: '#0b0b12', left: '-30%', width: '160%', zIndex: 2 }} />
        {/* 纸斜条：横贯中部的一道米白撕纸（P5 拼贴语法的第三色） */}
        <div
          ref={sliverRef}
          className="absolute top-0 bottom-0"
          style={{ background: '#f0e9df', left: '-30%', width: '160%', zIndex: 3, clipPath: 'polygon(0 46%, 100% 34%, 100% 44%, 0 56%)' }}
        />
        {/* 中心星印：纸白巨星 + 红芯 + 黑锁边（随幕布反撕一起离场） */}
        <div ref={stampRef} className="absolute left-1/2 top-1/2" style={{ zIndex: 4, width: 190, height: 190, marginLeft: -95, marginTop: -95 }}>
          <svg viewBox="0 0 100 100" width={190} height={190} style={{ overflow: 'visible' }}>
            <polygon points={STAMP_OUTER} fill="#f0e9df" />
            <polygon points={STAMP_MID} fill="#0b0b12" />
            <polygon points={STAMP_CORE} fill="var(--color-primary)" />
          </svg>
        </div>
        {/* TAKE YOUR TIME 拼贴：星印下方沿撕纸斜率贴一行，随幕布反撕带走 */}
        <div
          ref={tytRef}
          className="absolute flex items-end"
          style={{ zIndex: 5, left: '3.5%', top: '66%', gap: 3, transform: 'rotate(-13deg)' }}
        >
          {TYT_TILES.map((t, i) =>
            t === null ? (
              <span key={i} aria-hidden style={{ width: 11 }} />
            ) : (
              <span
                key={i}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: t[1] + 9,
                  height: t[1] + 13,
                  background: TYT_PALETTE[t[3]].bg,
                  color: TYT_PALETTE[t[3]].fg,
                  fontSize: t[1],
                  fontWeight: 900,
                  fontFamily: '"Noto Sans SC Black", "Velvet Sans SC", sans-serif',
                  lineHeight: 1,
                  transform: `rotate(${t[2]}deg)`,
                  boxShadow: '2.5px 2.5px 0 rgba(0,0,0,0.5)',
                }}
              >
                {t[0]}
              </span>
            ),
          )}
        </div>
      </div>
      <svg width="0" height="0" className="absolute" aria-hidden>
        <path ref={morphRef} d="M0 0Z" />
      </svg>
    </div>
  );
};

/** 星印三层点集（模块级算一次；正五角星，逐层缩半径） */
const starPts5 = (R: number): string => {
  const pts: string[] = [];
  for (let i = 0; i < 5; i++) {
    const a = ((-90 + i * 72) * Math.PI) / 180;
    const b = ((-90 + i * 72 + 36) * Math.PI) / 180;
    pts.push(`${(50 + R * Math.cos(a)).toFixed(1)},${(50 + R * Math.sin(a)).toFixed(1)}`);
    pts.push(`${(50 + R * 0.42 * Math.cos(b)).toFixed(1)},${(50 + R * 0.42 * Math.sin(b)).toFixed(1)}`);
  }
  return pts.join(' ');
};
const STAMP_OUTER = starPts5(50);
const STAMP_MID = starPts5(41);
const STAMP_CORE = starPts5(33);

// ── water：纯粗波纹擦洗（P8.4 试验，底部栏切换指定）──────────────────────────
// 无蒙版无填充：2 圈粗蓝系波纹从点击点外扩、速率各异；切页与波纹**同帧开始**
// （0ms midpoint，不等波列——先动画后切页会不跟手，用户口径）。新页本体由
// App 层 CircleRevealOnEnter 以同一原点做扩散圆形蒙版揭示（真正的"蒙版转场"）。
// 波纹层不拦截指针，连点由 busyRef 兜底。
// 环宽与起手直径：initial 的 width/height 是**内径**，外径还要加两倍边框——
// 旧口径 24px 内径 + 60px 边框 = 144px 的近实心大圆盘（用户上报"有点大"），收到 76px。
//
// ⚠️ 波纹终径不再按「屏高一半」写死（旧口径 h×1.0 直径）：那是按 19.5:9 长屏调的——
// 半径 0.5h 在长屏上 ≈ 1.08w，环会扫出左右屏缘、读作满潮；可 3:4 竖屏上 0.5h 只有
// 0.67w，环在屏中央就衰减没了，正是用户上报的「蒙版扩散到屏幕一半就消失」。
// 现在终径 = 2×(原点到最远屏角距离)（与新页圆形揭示的 R 同一几何），任意纵横比都铺满；
// 淡出改成后置关键帧（前 55% 只轻微衰减），环消失时刻贴近满屏时刻。
// w 是 390px 基准宽（标准手机）下的环宽，实际渲染按短边比例缩放（见 WaterRippleAct 内
// rippleScale）：此前写死 px，在小窗手机上环粗得抢戏、平板上又细成线，观感不一致（用户上报）。
// o/衰减：初始透明度压低 + 前 45% 就衰过半（旧口径 55% 处才 0.82），环到中场已经很淡——
// 「圆环有点抢眼，衰减再快一些」（用户口径）。
// v2.7.0.4：环宽各 +20%（34→41 / 54→65，用户口径「稍微宽一点点」）。外径不受影响——
// 全站 box-sizing:border-box，width 就是外径，加粗只往内长，满潮直径与揭示圆仍同几何。
// 「越扩越宽」是元素画成终态环 + 只做 scale 的自然结果（起手 ~7% 的细线 → 满潮时的
// 全宽），这一轮把淡出关键帧再往后压（见 index.css 的 nav-ripple-fade）：最宽的那一
// 刻原本已经淡到快看不见，观感就是"没变宽"。
const RIPPLE_LINES = [
  { w: 41, reach: 1.00, d: 0.50, delay: 0.00, o: 0.72 },
  { w: 65, reach: 0.86, d: 0.62, delay: 0.07, o: 0.62 },
];

/** 波纹配色随频道走：P3 蓝青（原口径）／P4 橙黄（黄舞台上蓝波纹是异色，用户口径）／
 *  P5 主题红＋墨／neutral 主题色。两条波纹 = [粗内圈, 细外圈]。 */
type RingPaint = [color: string, alpha: number];
const RIPPLE_PALETTE: Record<string, [RingPaint, RingPaint]> = {
  p3: [['#1b57ff', 0.78], ['#35d1e8', 0.65]],
  p4: [['#f9a11b', 0.85], ['#fff6d0', 0.72]],
  p5: [['#d71920', 0.78], ['#131313', 0.55]],
};
/** 中性皮用主题色：画在 canvas 上，color-mix 用不了，直接读 --color-primary */
const primaryColor = (): string =>
  (typeof document !== 'undefined' ? getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim() : '') || '#6366f1';
const rippleColors = (channel: string): [RingPaint, RingPaint] =>
  RIPPLE_PALETTE[channel] ?? [[primaryColor(), 0.78], ['#94a3b8', 0.6]];

/**
 * 波纹环画在 <canvas> 上，而不是带 border 的 span（第 11 轮，安卓录屏「切页瞬间整页黑一两帧」的减负）。
 * span 环是合成器里一张按**终态**尺寸（一千多 px 见方）整张光栅的层：两圈环的瓦片数是整页内容的八倍，
 * 和旧页改 fixed 后的重新光栅挤在同一帧，手机来不及就把旧页那张画成了空的。canvas 是一张固定
 * 512×512 的纹理，放大缩小全由合成器采样，不光栅、不占瓦片；环本身是半透明软边，放大后看不出差别。
 * 几何与 border 版完全一致：外缘半径 dia/2，环宽 width（画在 border-box 里侧）。
 */
const RIPPLE_TEX = 512;
const RippleRing = ({ ox, oy, dia, width, paint, from, dur, delay, o }: {
  ox: number; oy: number; dia: number; width: number; paint: RingPaint; from: string; dur: number; delay: number; o: number;
}) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    const k = RIPPLE_TEX / dia; // CSS px → 纹理像素
    ctx.clearRect(0, 0, RIPPLE_TEX, RIPPLE_TEX);
    ctx.globalAlpha = paint[1];
    ctx.strokeStyle = paint[0];
    ctx.lineWidth = width * k;
    ctx.beginPath();
    ctx.arc(RIPPLE_TEX / 2, RIPPLE_TEX / 2, RIPPLE_TEX / 2 - (width * k) / 2, 0, Math.PI * 2);
    ctx.stroke();
  }, [dia, width, paint]);
  return (
    <canvas
      ref={ref}
      width={RIPPLE_TEX}
      height={RIPPLE_TEX}
      className="nav-ripple absolute"
      style={{ left: ox, top: oy, width: dia, height: dia, '--nr-from': from, '--nr-dur': `${dur}ms`, '--nr-delay': `${delay}s`, '--nr-o': o } as CSSProperties}
    />
  );
};

const WaterRippleAct = ({ midpoint, onDone, origin, channel }: ActProps & { origin?: { x: number; y: number }; channel: string }) => {
  useTimeline([
    [0, midpoint],
    [760, onDone],
  ]);
  const w = window.innerWidth;
  const h = window.innerHeight;
  const ox = origin?.x ?? w / 2;
  const oy = origin?.y ?? h - 40;
  // 满潮直径：原点到最远屏角 ×2（与 PageShell 圆形揭示的 R 同一几何，纵横比无关）
  const fullDia = Math.hypot(Math.max(ox, w - ox), Math.max(oy, h - oy)) * 2.1;
  // 环宽随屏幕短边等比（390 = 标准手机基准），钳在 [0.8, 1.5]：小窗不糊、平板/桌面不细成线，
  // 各终端的「环宽 : 屏幕」比例一致（用户口径）
  const rippleScale = Math.min(1.5, Math.max(0.8, Math.min(w, h) / 390));
  const colors = rippleColors(channel);
  return (
    <div className={`fixed inset-0 ${zClass.transition} pointer-events-none overflow-hidden`} aria-hidden>
      {RIPPLE_LINES.map((ln, k) => {
        // 元素画成**终态环**（刹车点直径 + 终态描边宽），动画只做合成器 scale+opacity：
        // 此前 framer 逐帧改 width/height（布局属性），切页挂载把主线程整段吃掉时
        // 环一帧都动不了——定格成一块半透明圆盘、主线程回来后又瞬移到透明，正是
        // 用户上报的「圆形没有缩放动画、结束后直接消失」。CSS 合成器动画在主线程
        // 满载时照常走：起手 ~76px 小环绽出、边扩边淡、到点已全透明，卸载无感。
        // 描边宽随 scale 等比（起手薄、扩开渐厚）：水纹越荡越宽，观感比恒宽更「水」。
        const dia = Math.round(fullDia * ln.reach * 0.63);
        return (
          <RippleRing
            key={k}
            ox={ox}
            oy={oy}
            dia={dia}
            width={Math.round(ln.w * rippleScale)}
            paint={colors[k]}
            from={Math.max(0.03, 76 / dia).toFixed(3)}
            // 0.45 → 0.53：整体放缓约 18%（用户口径「波纹速度稍微慢一点点」），
            // 与 App.tsx 的 REVEAL_MS 460→540 同幅，蒙版与波纹仍是同一套节奏
            dur={Math.round(ln.d * 0.53 * 1000)}
            delay={ln.delay}
            o={ln.o}
          />
        );
      })}
    </div>
  );
};

// ── neutral：黑幕淡切 ──────────────────────────────────────────────────────
const FadeAct = ({ midpoint, onDone }: ActProps) => {
  const [phase, setPhase] = useState<'in' | 'out'>('in');
  useTimeline([
    [220, () => { midpoint(); setPhase('out'); }],
    [560, onDone],
  ]);
  return (
    <motion.div
      className={`fixed inset-0 ${zClass.transition} pointer-events-auto bg-black`}
      aria-hidden
      initial={{ opacity: 0 }}
      animate={{ opacity: phase === 'in' ? 1 : 0 }}
      transition={{ duration: phase === 'in' ? 0.18 : 0.28 }}
    />
  );
};

// ── Layer：订阅 director，按频道分发演出 ──────────────────────────────────
export const TransitionLayer = () => {
  const bold = useBoldness();
  const boldRef = useRef(bold);
  boldRef.current = bold;
  const [req, setReq] = useState<HeavyTransitionRequest | null>(null);
  const busyRef = useRef(false);

  useEffect(
    () =>
      _registerTransitionLayer((r) => {
        if (busyRef.current || !boldRef.current) return false; // 忙 / D0 → director 直接执行 midpoint
        busyRef.current = true;
        setReq(r);
        return true;
      }),
    [],
  );

  if (!req) return null;
  const done = () => {
    busyRef.current = false;
    setReq(null);
  };
  const props = { midpoint: req.midpoint, onDone: done };
  // 指定效果优先于频道默认（底部栏切换 → 水波纹试验）
  if (req.effect === 'water') return <WaterRippleAct key={req.id} {...props} origin={req.origin} channel={req.channel} />;
  switch (req.channel) {
    case 'p5':
      return <StarTearAct key={req.id} {...props} />;
    case 'p4':
      return <IrisAct key={req.id} {...props} />;
    case 'p3':
      return <SplashAct key={req.id} {...props} />;
    default:
      return <FadeAct key={req.id} {...props} />;
  }
};
