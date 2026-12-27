import { motion } from 'motion/react';
import { useShellChannel } from '@/ui/useUiChannel';
import { P4_FLOWER_PATH } from '@/ui/p4Kit';
import { P5R, P5_FONT, starPts } from '@/components/p5r/kit';
// 卡背与卡面共用同一套撕边轮廓（都是 200×320），形状语言必须同源
import { roughRectPts as backRectPts } from './TarotFaces';
import { latinName } from '@/i18n/core';
import { usePackImage } from '@/themepack/runtime';
import { useSvgId } from '@/ui/svgId';

/** P4 卡背用的六瓣小花（与 P4Flower 同一条并集轮廓，只是内联进 SVG 并按 r 缩放） */
const P4BackFlower = ({ cx, cy, r = 10, color = '#f0b428' }: { cx: number; cy: number; r?: number; color?: string }) => (
  <g transform={`translate(${cx}, ${cy}) scale(${r / 12})`}>
    <path d={P4_FLOWER_PATH} fill={color} fillRule="nonzero" />
  </g>
);

/** P4 卡背底色：原为奶油白，按用户口径换成中性灰（与黄/黑主调拉开层次） */
const P4_FACE = '#d7d5cf';

/** 牌背顶上那行英文名：两颗小星之间约 124 宽。长名字先收字距、再收字号，不压星、不出牌 */
const latinFit = (size: number, gap: number): { fontSize: number; letterSpacing: number } => {
  const n = Math.max(1, latinName().length), room = 124, w = 0.66;
  const letterSpacing = Math.max(0.4, Math.min(gap, room / n - size * w));
  return { fontSize: Math.min(size, Math.round((room / n - letterSpacing) / w * 10) / 10), letterSpacing: Math.round(letterSpacing * 10) / 10 };
};

interface CardBackProps {
  width?: number;
  onClick?: () => void;
  selected?: boolean;
  className?: string;
  hoverable?: boolean;
  /** 禁用点击态但保留外观 */
  disabled?: boolean;
}

/**
 * 统一卡背：深色 + 金色荆棘纹 + 中央眼睛
 * 作为翻开前的卡牌外观，尺寸/比例与 TarotCardSVG 相同 (2:3.2)
 * 频道皮肤：P4 奶油靶心卡 / P3 深蓝星盘卡 / neutral 金色深卡。
 */
export function CardBack({
  width = 160,
  onClick,
  selected = false,
  className = '',
  hoverable = true,
  disabled = false,
}: CardBackProps) {
  const height = Math.round(width * 1.6);
  const VB_W = 200;
  const VB_H = 320;
  const interactive = !!onClick && !disabled;
  const channel = useShellChannel();
  const isP4 = channel === 'p4';
  const isP3 = channel === 'p3';
  const art = usePackImage('tarot.back');
  const id = useSvgId('back');

  // 主题包给了卡背图就用它的，不分频道
  if (art) {
    return (
      <motion.div
        onClick={interactive ? onClick : undefined}
        whileHover={hoverable && interactive ? { y: -4 } : undefined}
        whileTap={interactive ? { scale: 0.97 } : undefined}
        className={`relative inline-block select-none ${interactive ? 'cursor-pointer' : ''} ${className}`}
        style={{ width, height, opacity: disabled ? 0.5 : 1 }}
      >
        <img src={art} alt="" draggable={false} className="block h-full w-full object-cover" style={{ borderRadius: width * 0.06 }} />
        {selected && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="pointer-events-none absolute inset-0"
            style={{ boxShadow: '0 0 0 4px var(--ui-accent)', borderRadius: width * 0.06 }}
          />
        )}
      </motion.div>
    );
  }

  // ── P5R 卡背（PRD_V2.6 §5）：纸面 + 黑撕边 + 猩红三环星 + 半调网点 ──
  // 此前红频道没有分支，翻牌前看到的是通用金框深紫卡——整个占卜入口都在破功。
  if (channel === 'p5') {
    return (
      <motion.div
        onClick={interactive ? onClick : undefined}
        whileHover={hoverable && interactive ? { y: -4 } : undefined}
        whileTap={interactive ? { scale: 0.97 } : undefined}
        className={`relative inline-block select-none ${interactive ? 'cursor-pointer' : ''} ${className}`}
        style={{ width, height, opacity: disabled ? 0.5 : 1 }}
      >
        {selected && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="pointer-events-none absolute inset-0"
            style={{ boxShadow: `0 0 0 4px ${P5R.red}`, borderRadius: 12 }}
          />
        )}
        <svg viewBox={`0 0 ${VB_W} ${VB_H}`} width={width} height={height} style={{ display: 'block' }}>
          <defs>
            <pattern id={`${id}-dots`} width="7" height="7" patternUnits="userSpaceOnUse">
              <circle cx="1.6" cy="1.6" r="1.4" fill={P5R.paper} opacity="0.16" />
            </pattern>
            <clipPath id={`${id}-clip`}>
              <polygon points={backRectPts(3.1, 5, 5)} />
            </clipPath>
          </defs>
          {/* 硬影 → 纸描边 → 黑卡面（卡背反过来：黑面纸边，与卡面拉开） */}
          <polygon points={backRectPts(7.7, 0, 6)} fill={P5R.redDeep} transform="translate(4,5)" />
          <polygon points={backRectPts(2.3, 0, 6)} fill={P5R.paper} />
          <polygon points={backRectPts(3.1, 5, 5)} fill={P5R.ink} />
          <g clipPath={`url(#${id}-clip)`}>
            <rect x="0" y="0" width={VB_W} height={VB_H} fill={`url(#${id}-dots)`} />
            {/* 斜插红块 */}
            <polygon points={`0,86 ${VB_W},54 ${VB_W},${VB_H - 54} 0,${VB_H - 86}`} fill={P5R.red} opacity="0.22" />
          </g>
          {/* 中央三环星（纸 → 红 → 黑 → 纸小星） */}
          <polygon points={starPts(VB_W / 2, VB_H / 2, 76, -90 - 6)} fill={P5R.paper} />
          <polygon points={starPts(VB_W / 2, VB_H / 2, 62, -90 - 6)} fill={P5R.red} />
          <polygon points={starPts(VB_W / 2, VB_H / 2, 42, -90 - 6)} fill={P5R.ink} />
          <polygon points={starPts(VB_W / 2, VB_H / 2, 20, -90 - 6)} fill={P5R.paper} />
          {/* 角落小星 */}
          <polygon points={starPts(30, 34, 11, -90 + 16)} fill={P5R.red} />
          <polygon points={starPts(VB_W - 30, VB_H - 34, 11, -90 - 22)} fill={P5R.red} />
          <text
            x={VB_W / 2}
            y="34"
            textAnchor="middle"
            fontFamily={P5_FONT}
            {...latinFit(11, 4)}
            fontWeight="900"
            fill={P5R.paper}
          >
            {latinName()}
          </text>
          <text
            x={VB_W / 2}
            y={VB_H - 22}
            textAnchor="middle"
            fontFamily={P5_FONT}
            fontSize="8"
            fontWeight="900"
            letterSpacing="3"
            fill={P5R.grey}
          >
            ARCANA
          </text>
        </svg>
      </motion.div>
    );
  }

  // ── P4 卡背（p4-astrology-reference-v2 1:1）：奶油底黑细框 + 黄圆黑星靶心 + 角落黄花 ──
  if (isP4) {
    return (
      <motion.div
        onClick={interactive ? onClick : undefined}
        whileHover={hoverable && interactive ? { y: -4 } : undefined}
        whileTap={interactive ? { scale: 0.97 } : undefined}
        className={`relative inline-block select-none ${interactive ? 'cursor-pointer' : ''} ${className}`}
        style={{ width, height, opacity: disabled ? 0.5 : 1 }}
      >
        {selected && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="absolute inset-0 pointer-events-none"
            style={{ boxShadow: '0 0 0 4px var(--ui-accent)', borderRadius: 14 }}
          />
        )}
        <svg viewBox={`0 0 ${VB_W} ${VB_H}`} width={width} height={height} style={{ display: 'block' }}>
          {/* 全实心构图（用户口径：不要描边线条，一律纯色块面）——
              外框 = 黑底板上压一层灰卡面；内框 = 黑矩形上再压一层灰矩形；
              圆规环 = 两枚同心实心圆叠出的细环。原先那套 stroke/strokeDasharray 全退役。 */}
          <rect x="0" y="0" width={VB_W} height={VB_H} rx="16" fill="#131313" />
          <rect x="4" y="4" width={VB_W - 8} height={VB_H - 8} rx="13" fill={P4_FACE} />
          <rect x="12" y="12" width={VB_W - 24} height={VB_H - 24} rx="9" fill="#131313" />
          <rect x="14" y="14" width={VB_W - 28} height={VB_H - 28} rx="8" fill={P4_FACE} />
          {/* 圆规环 */}
          <circle cx={VB_W / 2} cy={VB_H / 2} r="76" fill="rgba(19,19,19,0.3)" />
          <circle cx={VB_W / 2} cy={VB_H / 2} r="74.5" fill={P4_FACE} />
          {/* 黄色靶心圆 + 灰环 + 黑圆 + 灰四角星（环也由实心同心圆叠出） */}
          <circle cx={VB_W / 2} cy={VB_H / 2} r="56" fill="#ffd900" />
          <circle cx={VB_W / 2} cy={VB_H / 2} r="42.5" fill={P4_FACE} />
          <circle cx={VB_W / 2} cy={VB_H / 2} r="37.5" fill="#ffd900" />
          <circle cx={VB_W / 2} cy={VB_H / 2} r="27" fill="#131313" />
          <path
            d={`M ${VB_W / 2} ${VB_H / 2 - 15} C ${VB_W / 2 + 3} ${VB_H / 2 - 4}, ${VB_W / 2 + 4} ${VB_H / 2 - 3}, ${VB_W / 2 + 15} ${VB_H / 2}
               C ${VB_W / 2 + 4} ${VB_H / 2 + 3}, ${VB_W / 2 + 3} ${VB_H / 2 + 4}, ${VB_W / 2} ${VB_H / 2 + 15}
               C ${VB_W / 2 - 3} ${VB_H / 2 + 4}, ${VB_W / 2 - 4} ${VB_H / 2 + 3}, ${VB_W / 2 - 15} ${VB_H / 2}
               C ${VB_W / 2 - 4} ${VB_H / 2 - 3}, ${VB_W / 2 - 3} ${VB_H / 2 - 4}, ${VB_W / 2} ${VB_H / 2 - 15} Z`}
            fill={P4_FACE}
          />
          {/* 角落黄花 + 黑星点 */}
          <P4BackFlower cx={44} cy={52} r={16} />
          <P4BackFlower cx={VB_W - 44} cy={52} r={16} />
          <P4BackFlower cx={44} cy={VB_H - 52} r={16} />
          <P4BackFlower cx={VB_W - 44} cy={VB_H - 52} r={16} />
          {[[VB_W / 2, 36], [VB_W / 2, VB_H - 36]].map(([cx, cy], i) => (
            <polygon key={i} points={`${cx},${cy - 5} ${cx + 3.5},${cy} ${cx},${cy + 5} ${cx - 3.5},${cy}`} fill="#131313" />
          ))}
        </svg>
      </motion.div>
    );
  }

  // ── P3R 卡背（p3-astrology 设计稿）：深蓝夜幕 + 青/洋红角 + 中央星盘白眼 ──
  if (isP3) {
    return (
      <motion.div
        onClick={interactive ? onClick : undefined}
        whileHover={hoverable && interactive ? { y: -4 } : undefined}
        whileTap={interactive ? { scale: 0.97 } : undefined}
        className={`relative inline-block select-none ${interactive ? 'cursor-pointer' : ''} ${className}`}
        style={{ width, height, opacity: disabled ? 0.5 : 1 }}
      >
        {selected && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="pointer-events-none absolute inset-0"
            style={{ boxShadow: '0 0 24px 4px rgba(53,209,232,0.55), 0 0 48px 8px rgba(53,209,232,0.28)', borderRadius: 14 }}
          />
        )}
        <svg viewBox={`0 0 ${VB_W} ${VB_H}`} width={width} height={height} style={{ display: 'block' }}>
          <defs>
            <linearGradient id={`${id}-sea`} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#2b63ff" />
              <stop offset="100%" stopColor="#1443d6" />
            </linearGradient>
          </defs>
          {/* 底板 + 白描边 */}
          <rect x="2" y="2" width={VB_W - 4} height={VB_H - 4} rx="10" fill={`url(#${id}-sea)`} stroke="#ffffff" strokeWidth="2.5" />
          {/* 内白细框 */}
          <rect x="12" y="12" width={VB_W - 24} height={VB_H - 24} rx="6" fill="none" stroke="rgba(255,255,255,0.7)" strokeWidth="1" />
          {/* 左上青角 / 右下洋红角 */}
          <path d={`M6 6 L66 6 L6 60 Z`} fill="var(--p3r-cyan, #35d1e8)" opacity="0.92" />
          <path d={`M${VB_W - 6} ${VB_H - 6} L${VB_W - 46} ${VB_H - 6} L${VB_W - 6} ${VB_H - 40} Z`} fill="var(--p3r-magenta, #f0417f)" opacity="0.88" />
          {/* 对角细虚线 */}
          <line x1="22" y1="298" x2="178" y2="24" stroke="rgba(255,255,255,0.32)" strokeWidth="0.7" strokeDasharray="3 4" />
          <line x1="14" y1="236" x2="186" y2="86" stroke="rgba(255,255,255,0.18)" strokeWidth="0.6" strokeDasharray="2 5" />
          {/* 中央星盘 + 白眼 */}
          <g transform={`translate(${VB_W / 2}, ${VB_H / 2})`} stroke="rgba(255,255,255,0.9)" fill="none">
            <circle r="62" strokeWidth="0.8" strokeDasharray="2 4" opacity="0.7" />
            <circle r="50" strokeWidth="1.1" />
            <circle r="38" strokeWidth="0.6" strokeDasharray="1 3" opacity="0.8" />
            {/* 十字准线 */}
            <line x1="0" y1="-72" x2="0" y2="-44" strokeWidth="0.6" opacity="0.6" />
            <line x1="0" y1="44" x2="0" y2="72" strokeWidth="0.6" opacity="0.6" />
            <line x1="-72" y1="0" x2="-44" y2="0" strokeWidth="0.6" opacity="0.6" />
            <line x1="44" y1="0" x2="72" y2="0" strokeWidth="0.6" opacity="0.6" />
            {/* 轨道节点 */}
            <circle cx="50" cy="0" r="3" fill="#ffffff" stroke="none" />
            <circle cx="-35.4" cy="-35.4" r="2.2" fill="#ffffff" stroke="none" />
            <circle cx="0" cy="-62" r="2.6" strokeWidth="1" />
            <circle cx="-50" cy="0" r="1.8" fill="#ffffff" stroke="none" opacity="0.85" />
            <circle cx="26.9" cy="26.9" r="2" fill="#ffffff" stroke="none" opacity="0.9" />
            {/* 眼睛：白杏仁 + 蓝瞳 + 白月牙 */}
            <path d="M -27 0 Q 0 -17 27 0 Q 0 17 -27 0 Z" fill="#ffffff" stroke="none" />
            <circle r="8.5" fill="#1443d6" stroke="none" />
            <path d="M 2 -6.2 A 6.6 6.6 0 1 1 2 6.2 A 8.6 8.6 0 0 0 2 -6.2 Z" fill="#ffffff" stroke="none" />
          </g>
          {/* 四角小四角星 */}
          {[
            [24, 28], [VB_W - 24, 28], [24, VB_H - 28], [VB_W - 24, VB_H - 28],
          ].map(([cx, cy], i) => (
            <path
              key={i}
              d={`M${cx} ${cy - 5} L${cx + 1.4} ${cy - 1.4} L${cx + 5} ${cy} L${cx + 1.4} ${cy + 1.4} L${cx} ${cy + 5} L${cx - 1.4} ${cy + 1.4} L${cx - 5} ${cy} L${cx - 1.4} ${cy - 1.4} Z`}
              fill="#ffffff"
              opacity={i % 2 ? 0.75 : 0.95}
            />
          ))}
        </svg>
      </motion.div>
    );
  }

  return (
    <motion.div
      onClick={interactive ? onClick : undefined}
      whileHover={hoverable && interactive ? { y: -4 } : undefined}
      whileTap={interactive ? { scale: 0.97 } : undefined}
      className={`relative inline-block select-none ${interactive ? 'cursor-pointer' : ''} ${className}`}
      style={{ width, height, opacity: disabled ? 0.5 : 1 }}
    >
      {selected && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="absolute inset-0 pointer-events-none"
          style={{
            boxShadow: `0 0 24px 4px #D4AF3788, 0 0 48px 8px #D4AF3744`,
            borderRadius: 14,
          }}
        />
      )}

      <svg viewBox={`0 0 ${VB_W} ${VB_H}`} width={width} height={height} style={{ display: 'block' }}>
        <defs>
          <linearGradient id={`${id}-bg`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%"  stopColor="#2A1F4A" />
            <stop offset="50%" stopColor="#140B28" />
            <stop offset="100%" stopColor="#2A1F4A" />
          </linearGradient>
          <linearGradient id={`${id}-gold`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%"   stopColor="#F6E5B5" />
            <stop offset="50%"  stopColor="#D4AF37" />
            <stop offset="100%" stopColor="#A0802A" />
          </linearGradient>
          <radialGradient id={`${id}-glow`} cx="50%" cy="50%" r="40%">
            <stop offset="0%"   stopColor="#D4AF37" stopOpacity="0.25" />
            <stop offset="100%" stopColor="#D4AF37" stopOpacity="0" />
          </radialGradient>
          <pattern id={`${id}-dots`} width="8" height="8" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="0.6" fill="#F6E5B5" opacity="0.08" />
          </pattern>
        </defs>
        <rect x="2" y="2" width={VB_W - 4} height={VB_H - 4} rx="10"
              fill={`url(#${id}-bg)`} stroke={`url(#${id}-gold)`} strokeWidth="2" />
        <rect x="2" y="2" width={VB_W - 4} height={VB_H - 4} rx="10"
              fill={`url(#${id}-dots)`} />
        <rect x="10" y="10" width={VB_W - 20} height={VB_H - 20} rx="6"
              fill="none" stroke={`url(#${id}-gold)`} strokeWidth="0.8" opacity="0.8" />
        <rect x="18" y="18" width={VB_W - 36} height={VB_H - 36} rx="4"
              fill="none" stroke={`url(#${id}-gold)`} strokeWidth="0.4" opacity="0.5" />
        <circle cx={VB_W / 2} cy={VB_H / 2} r="90" fill={`url(#${id}-glow)`} />
        <g transform={`translate(${VB_W / 2}, ${VB_H / 2})`} stroke={`url(#${id}-gold)`} fill="none">
          <circle r="58" strokeWidth="0.6" opacity="0.8" />
          <circle r="48" strokeWidth="0.4" strokeDasharray="1 3" opacity="0.6" />
          <circle r="36" strokeWidth="0.8" />
          {Array.from({ length: 12 }).map((_, i) => {
            const a = (i * Math.PI * 2) / 12;
            const x1 = Math.cos(a) * 40;
            const y1 = Math.sin(a) * 40;
            const x2 = Math.cos(a) * 56;
            const y2 = Math.sin(a) * 56;
            return (
              <line key={i} x1={x1} y1={y1} x2={x2} y2={y2}
                    strokeWidth={i % 3 === 0 ? 1.1 : 0.5}
                    opacity={i % 3 === 0 ? 1 : 0.5} />
            );
          })}
          <path d="M -22 0 Q 0 -14 22 0 Q 0 14 -22 0 Z" strokeWidth="1.2" fill="#140B28" />
          <circle r="7" fill={`url(#${id}-gold)`} stroke="none" />
          <circle r="3" fill="#140B28" stroke="none" />
          <circle cx="-1" cy="-1" r="1" fill="#F6E5B5" stroke="none" />
        </g>
        {[
          [14, 14], [VB_W - 14, 14], [14, VB_H - 14], [VB_W - 14, VB_H - 14],
        ].map(([cx, cy], i) => (
          <g key={i}>
            <polygon points={`${cx},${cy - 4} ${cx + 4},${cy} ${cx},${cy + 4} ${cx - 4},${cy}`}
                     fill={`url(#${id}-gold)`} />
          </g>
        ))}
        <text x={VB_W / 2} y="34" textAnchor="middle"
              fontFamily="Georgia, serif" {...latinFit(9, 3)}
              fill="#F6E5B5" opacity="0.7">
          {latinName()}
        </text>
        <text x={VB_W / 2} y={VB_H - 22} textAnchor="middle"
              fontFamily="Georgia, serif" fontSize="7" letterSpacing="2"
              fill="#F6E5B5" opacity="0.5">
          ARCANA
        </text>
      </svg>
    </motion.div>
  );
}

export default CardBack;
