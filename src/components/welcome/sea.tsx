/**
 * 欢迎页的舞台：往水里沉（第 39 批 k）。
 *
 * 蓝皮平时是「白日水面」，这里是它的水下：上头亮、往下暗；两层光网、几道光柱、气泡、几片玻璃碎片；
 * 一块带格线的斜板随步骤换位置；角上一个切出屏幕的大字。
 * 这时候还没有档案，皮肤和夜间都没定，颜色全写在这里，不跟 --p3r-* 变量走。
 * 一直在动的都是 CSS 关键帧（只动 transform / opacity）；校直模式和系统的「减弱动态效果」下全部停住。
 */
import { AnimatePresence, motion } from 'motion/react';
import type { CSSProperties } from 'react';
import { CAUSTIC_PATH } from './caustic';

export type Scene = 'title' | 'name' | 'attrs' | 'blessing' | 'intro' | 'guide' | 'restore' | 'install';

export const SEA = {
  abyss: '#030a2c',
  navy: '#07124a',
  /** 压在水上的深色板（对话框、展开的说明） */
  glass: 'rgba(4,13,62,0.78)',
  blue: '#1b57ff',
  cyan: '#35d1e8',
  cyanPale: '#bfeef8',
  ink: '#0a1230',
  inkSoft: '#3d4a66',
  magenta: '#f0417f',
  /** 深色底上的次要字 */
  dim: 'rgba(214,234,255,0.74)',
  faint: 'rgba(214,234,255,0.46)',
  line: 'rgba(190,225,255,0.2)',
} as const;

export const TITLE_FONT = '"Noto Sans SC Black", "Velvet Sans SC", sans-serif';

/**
 * 光网要虚一点才像水里的光。虚化写在图里（feGaussianBlur），浏览器把这一块画一次就存着；
 * 要是用 CSS 的 filter: blur，两层满屏的图每一帧都得重新糊一遍，低端机吃不消。
 */
const causticImg = (blur: number) => `url("data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 600 600'><filter id='b' x='-10%' y='-10%' width='120%' height='120%'><feGaussianBlur stdDeviation='${blur}'/></filter><path filter='url(#b)' fill='#fff' fill-rule='evenodd' d='${CAUSTIC_PATH}'/></svg>`,
)}")`;
const CAUSTIC_NEAR = causticImg(1.5);
const CAUSTIC_FAR = causticImg(3);

/** 每一步的大字 */
const WORDS: Record<Scene, string[]> = {
  title: ['THE', 'VELVET'],
  name: ['NAME'],
  attrs: ['STATUS'],
  blessing: ['BLESSING'],
  intro: ['ABOUT'],
  guide: ['GUEST'],
  restore: ['RETURN'],
  install: ['INSTALL'],
};

/** 斜板左上角落在哪（vw / vh）、转多少度 */
const POSE: Record<Scene, { x: number; y: number; r: number }> = {
  title: { x: 16, y: 40, r: -9 },
  name: { x: 4, y: 31, r: -6 },
  attrs: { x: 24, y: 22, r: -11 },
  blessing: { x: 0, y: 37, r: -5 },
  intro: { x: 14, y: 12, r: 6 },
  guide: { x: 18, y: 16, r: -8 },
  restore: { x: 8, y: 27, r: -12 },
  install: { x: 22, y: 25, r: -7 },
};

/** 位置和节奏都是算出来的定值，不在渲染里掷随机数 */
const BUBBLES = Array.from({ length: 14 }, (_, i) => ({
  left: (i * 37 + 11) % 100,
  size: 5 + ((i * 7) % 5) * 3,
  dur: 11 + ((i * 5) % 7) * 1.6,
  delay: -((i * 2.9) % 17),
  dx: ((i % 5) - 2) * 14,
  /** 不动的时候停在哪（距底 %） */
  rest: 8 + ((i * 23) % 80),
}));

const SHARDS = [
  { left: '7%', top: '21%', w: 44, h: 30, clip: 'polygon(0 100%, 36% 0, 100% 64%)', fill: 'rgba(191,238,248,0.34)', dur: 9, delay: 0 },
  { left: '84%', top: '13%', w: 30, h: 38, clip: 'polygon(18% 0, 100% 42%, 0 100%)', fill: 'rgba(255,255,255,0.3)', dur: 11, delay: -3 },
  { left: '72%', top: '58%', w: 54, h: 26, clip: 'polygon(0 30%, 100% 0, 62% 100%)', fill: 'rgba(53,209,232,0.3)', dur: 10, delay: -5 },
  { left: '14%', top: '76%', w: 26, h: 34, clip: 'polygon(50% 0, 100% 100%, 0 70%)', fill: 'rgba(27,87,255,0.6)', dur: 12, delay: -1.5 },
  { left: '91%', top: '82%', w: 22, h: 22, clip: 'polygon(0 0, 100% 46%, 24% 100%)', fill: 'rgba(240,65,127,0.5)', dur: 8, delay: -4 },
  { left: '46%', top: '8%', w: 18, h: 24, clip: 'polygon(40% 0, 100% 80%, 0 100%)', fill: 'rgba(191,238,248,0.26)', dur: 13, delay: -7 },
];

const SHAFTS = [
  { right: '-6%', width: '34%', deg: 21, alpha: 0.22, dur: 9 },
  { right: '22%', width: '16%', deg: 17, alpha: 0.13, dur: 13 },
  { right: '46%', width: '24%', deg: 14, alpha: 0.09, dur: 11 },
];

const KEYFRAMES = `
@keyframes wl-caustic-a { 0%, 100% { transform: translate3d(0, 0, 0); opacity: 0.95; } 50% { transform: translate3d(26px, 16px, 0); opacity: 0.4; } }
@keyframes wl-caustic-b { 0%, 100% { transform: translate3d(0, 0, 0); opacity: 0.35; } 50% { transform: translate3d(-22px, 18px, 0); opacity: 0.9; } }
@keyframes wl-shaft { 0%, 100% { opacity: 0.5; } 50% { opacity: 1; } }
@keyframes wl-bubble {
  0% { transform: translate3d(0, 0, 0) scale(0.6); opacity: 0; }
  10% { opacity: 0.75; }
  80% { opacity: 0.5; }
  100% { transform: translate3d(var(--wl-dx, 10px), -112vh, 0) scale(1.05); opacity: 0; }
}
@keyframes wl-shard { 0%, 100% { transform: translate3d(0, 0, 0) rotate(0deg); } 50% { transform: translate3d(0, -12px, 0) rotate(7deg); } }
`;

const GRID = 96;
const PLANE_BG: CSSProperties = {
  backgroundImage: [
    `radial-gradient(circle, rgba(3,10,44,0.62) 0 3.5px, transparent 4.2px)`,
    `repeating-linear-gradient(0deg, rgba(190,225,255,0.11) 0 1px, transparent 1px ${GRID}px)`,
    `repeating-linear-gradient(90deg, rgba(190,225,255,0.11) 0 1px, transparent 1px ${GRID}px)`,
    'linear-gradient(120deg, rgba(40,104,255,0.56) 0%, rgba(14,52,200,0.3) 34%, rgba(8,28,120,0.1) 78%)',
  ].join(', '),
  backgroundSize: `${GRID}px ${GRID}px, auto, auto, auto`,
  // 圆点的图块中心挪到格线交点上
  backgroundPosition: `${GRID / 2}px ${GRID / 2}px, 0 0, 0 0, 0 0`,
};

export const SeaStage = ({ scene, anim }: { scene: Scene; anim: boolean }) => {
  const pose = POSE[scene];
  const words = WORDS[scene];
  return (
    <motion.div
      aria-hidden
      className="pointer-events-none absolute inset-0 overflow-hidden"
      initial={anim ? { opacity: 0 } : false}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.7, ease: 'easeOut' }}
    >
      {anim && <style>{KEYFRAMES}</style>}

      {/* 水色：上亮下暗 */}
      <div className="absolute inset-0" style={{ background: 'linear-gradient(172deg, #1550e6 0%, #0c35c0 14%, #08208a 40%, #051250 70%, #030a2c 100%)' }} />

      {/* 光网两层：大小、方向、快慢都不一样，叠在一起才会晃 */}
      <div className="absolute" style={{ inset: -40, opacity: 0.13 }}>
        <div className="absolute inset-0" style={{ backgroundImage: CAUSTIC_NEAR, backgroundSize: '620px 620px', animation: anim ? 'wl-caustic-a 9s ease-in-out infinite' : undefined }} />
      </div>
      <div className="absolute" style={{ inset: -120, opacity: 0.1, transform: 'rotate(24deg)' }}>
        <div className="absolute inset-0" style={{ backgroundImage: CAUSTIC_FAR, backgroundSize: '410px 410px', animation: anim ? 'wl-caustic-b 13s ease-in-out infinite' : undefined }} />
      </div>

      {/* 越往下越暗，光网到半屏就看不见了 */}
      <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgba(3,10,44,0) 0%, rgba(3,10,44,0.28) 34%, rgba(3,10,44,0.78) 68%, rgba(3,10,44,0.96) 100%)' }} />

      {/* 光柱 */}
      {SHAFTS.map((s, i) => (
        <div
          key={i}
          className="absolute"
          style={{
            top: '-22%',
            right: s.right,
            width: s.width,
            height: '128%',
            background: `linear-gradient(180deg, rgba(170,220,255,${s.alpha}) 0%, rgba(170,220,255,0) 74%)`,
            transform: `rotate(${s.deg}deg)`,
            transformOrigin: 'top right',
            animation: anim ? `wl-shaft ${s.dur}s ease-in-out ${-i * 2.4}s infinite` : undefined,
          }}
        />
      ))}

      {/* 斜板：换步骤时整块挪一下 */}
      <motion.div
        className="absolute left-0 top-0"
        style={{
          width: '170vmax',
          height: '170vmax',
          transformOrigin: '0 0',
          borderTop: '1px solid rgba(200,232,255,0.46)',
          borderLeft: '1px solid rgba(200,232,255,0.2)',
          ...PLANE_BG,
        }}
        initial={false}
        animate={{ x: `${pose.x}vw`, y: `${pose.y}vh`, rotate: pose.r, skewX: -20 }}
        transition={anim ? { type: 'spring', stiffness: 90, damping: 20, mass: 1.1 } : { duration: 0 }}
      />

      {/* 大字 */}
      <AnimatePresence initial={anim}>
        <motion.div
          key={scene}
          className="absolute select-none font-black italic leading-[0.86] tracking-tight"
          style={{ left: '-3vw', top: '5vh', fontFamily: TITLE_FONT, fontSize: 'clamp(84px, 27vw, 232px)', color: 'rgba(150,200,255,0.13)', rotate: -12, transformOrigin: '0 0' }}
          initial={anim ? { opacity: 0, x: -70 } : { opacity: 0 }}
          animate={{ opacity: 1, x: 0 }}
          exit={anim ? { opacity: 0, x: 50 } : { opacity: 0 }}
          transition={{ duration: anim ? 0.5 : 0.12, ease: [0.22, 0.9, 0.3, 1] }}
        >
          {words.map((w) => <div key={w}>{w}</div>)}
        </motion.div>
      </AnimatePresence>

      {/* 碎片 */}
      {SHARDS.map((s, i) => (
        <div
          key={i}
          className="absolute"
          style={{ left: s.left, top: s.top, width: s.w, height: s.h, clipPath: s.clip, background: s.fill, animation: anim ? `wl-shard ${s.dur}s ease-in-out ${s.delay}s infinite` : undefined }}
        />
      ))}

      {/* 气泡 */}
      {BUBBLES.map((b, i) => (
        <span
          key={i}
          className="absolute rounded-full"
          style={{
            left: `${b.left}%`,
            bottom: anim ? -24 : `${b.rest}%`,
            width: b.size,
            height: b.size,
            border: '1px solid rgba(220,242,255,0.6)',
            background: 'radial-gradient(circle at 32% 30%, rgba(255,255,255,0.5) 0 18%, rgba(255,255,255,0.06) 46%, rgba(255,255,255,0) 70%)',
            opacity: anim ? 0 : 0.32,
            animation: anim ? `wl-bubble ${b.dur}s linear ${b.delay}s infinite` : undefined,
            ['--wl-dx' as string]: `${b.dx}px`,
          }}
        />
      ))}
    </motion.div>
  );
};
