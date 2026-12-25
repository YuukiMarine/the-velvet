/**
 * 标题页中间那张五边形（第 39 批 k）：五项属性各占一个角，轮流有一个角往外长一截、冒一个「+N」。
 * 说的就是底下那句「记一笔，五项属性里有一项就长几点」。纯装饰，读屏不念。
 */
import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { SEA, TITLE_FONT } from './sea';

const LABELS = ['知识', '胆量', '灵巧', '温柔', '魅力'];
/** 每个角现在长到哪（0–1） */
const BASE = [0.6, 0.42, 0.68, 0.48, 0.55];
/** 轮到它时冒的数 */
const GAIN = [2, 1, 3, 1, 2];
const CX = 110, CY = 112, R = 74;

const at = (i: number, r: number): [number, number] => {
  const a = ((-90 + i * 72) * Math.PI) / 180;
  return [CX + r * R * Math.cos(a), CY + r * R * Math.sin(a)];
};
const poly = (radii: number[]) => radii.map((r, i) => at(i, r).map((n) => n.toFixed(1)).join(',')).join(' ');
const FIVE = [0, 1, 2, 3, 4];

export const PentaHero = ({ anim, className }: { anim: boolean; className?: string }) => {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!anim) return;
    const id = window.setInterval(() => setTick((t) => t + 1), 2300);
    return () => window.clearInterval(id);
  }, [anim]);
  const hot = anim ? tick % 5 : -1;
  const radii = BASE.map((r, i) => (i === hot ? r + 0.2 : r));
  const [hx, hy] = hot >= 0 ? at(hot, radii[hot]) : [0, 0];
  return (
    <svg viewBox="0 0 220 224" className={className} aria-hidden>
      <polygon points={poly(FIVE.map(() => 1))} fill="rgba(6,21,92,0.38)" stroke="rgba(255,255,255,0.62)" strokeWidth="1.4" />
      <polygon points={poly(FIVE.map(() => 0.66))} fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="1" />
      <polygon points={poly(FIVE.map(() => 0.33))} fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="1" />
      {FIVE.map((i) => {
        const [x, y] = at(i, 1);
        return <line key={i} x1={CX} y1={CY} x2={x} y2={y} stroke="rgba(255,255,255,0.2)" strokeWidth="1" />;
      })}
      <motion.polygon
        fill="rgba(53,209,232,0.3)"
        stroke={SEA.cyan}
        strokeWidth="2"
        strokeLinejoin="round"
        initial={false}
        animate={{ points: poly(radii) }}
        transition={anim ? { type: 'spring', stiffness: 210, damping: 15 } : { duration: 0 }}
      />
      {FIVE.map((i) => {
        const [x, y] = at(i, 1);
        const [lx, ly] = at(i, 1.25);
        return (
          <g key={i}>
            <rect x={x - 3} y={y - 3} width="6" height="6" fill={i === hot ? SEA.magenta : '#fff'} transform={`rotate(45 ${x} ${y})`} />
            <text x={lx} y={ly + 4} textAnchor="middle" fontSize="12" fontWeight="900" fill={i === hot ? '#fff' : SEA.cyanPale}>{LABELS[i]}</text>
          </g>
        );
      })}
      {hot >= 0 && (
        <motion.text
          key={tick}
          x={hx}
          y={hy}
          textAnchor="middle"
          fontSize="19"
          fontWeight="900"
          fontStyle="italic"
          fill="#fff"
          stroke={SEA.blue}
          strokeWidth="3"
          paintOrder="stroke"
          style={{ fontFamily: TITLE_FONT }}
          // SVG 上的 y 在这里是位移（不是 y 属性）：从那个角往上飘
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: [0, 1, 1, 0], y: [10, -4, -10, -18] }}
          transition={{ duration: 1.9, times: [0, 0.18, 0.7, 1], ease: 'easeOut' }}
        >
          +{GAIN[hot]}
        </motion.text>
      )}
    </svg>
  );
};
