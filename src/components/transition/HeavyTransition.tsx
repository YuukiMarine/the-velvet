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
import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { MorphSVGPlugin } from 'gsap/MorphSVGPlugin';
import { gsap } from '@/utils/gsap';
import { useBoldness } from '@/utils/boldness';
import { zClass } from '@/utils/zIndex';
import { buildStar, STAR_SPIKES } from './starPath';
import { IrisAct, SplashAct } from './curtains';
import { PageWave } from './PageWave';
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
  const effectRef = useRef<HeavyTransitionRequest['effect']>(undefined);

  useEffect(
    () =>
      _registerTransitionLayer((r) => {
        // 忙 / D0 → director 直接执行 midpoint。连点底栏例外：上一道浪让位，每一下都有自己的浪
        if (!boldRef.current || (busyRef.current && !(r.effect === 'water' && effectRef.current === 'water'))) return false;
        busyRef.current = true;
        effectRef.current = r.effect;
        setReq(r);
        return true;
      }),
    [],
  );

  if (!req) return null;
  const done = () => {
    busyRef.current = false;
    setReq((now) => (now?.id === req.id ? null : now));
  };
  const props = { midpoint: req.midpoint, onDone: done };
  // 指定效果优先于频道默认（底栏切页那道浪）
  if (req.effect === 'water') return <PageWave key={req.id} {...props} origin={req.origin} skin={req.channel === 'neutral' ? 'p0' : req.channel} />;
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
