import { useState } from 'react';
import { motion } from 'motion/react';
import { TarotCardData, TarotOrientation, SUIT_META, cardNameOf } from '@/constants/tarot';
import type { MarkName } from '@/ui/Mark';
import { tarotArtUrl } from '@/constants/tarotArt';
import { useTarotArtSet } from '@/ui/useTarotArtSet';
import { P3Face } from './P3Face';
import { P4Face } from './P4Face';
import { P5Face } from './P5Face';
import type { TarotFaceProps } from './TarotFaces';
import { copyText } from '@/i18n/core';

interface TarotCardSVGProps {
  card: TarotCardData;
  orientation?: TarotOrientation;
  width?: number;
  /** 选中态（外发光） */
  selected?: boolean;
  /** 点击 */
  onClick?: () => void;
  /** 是否显示正/逆位角标 */
  showOrientationTag?: boolean;
  /** 禁用 hover 效果 */
  staticCard?: boolean;
  /** 用自定义图替换整张卡面（羁绊同伴「头像同步为卡面」用），仍保留正逆位翻转与角标 */
  faceOverride?: string;
  className?: string;
}

/** 每张大阿卡纳的中心意象（实拍卡面没载出来时才看得到） */
const MAJOR_MARKS: Record<string, MarkName> = {
  fool: 'cards', magician: 'gleam', high_priestess: 'scroll', empress: 'venus', emperor: 'rank', hierophant: 'mitre', lovers: 'heart', chariot: 'swords',
  strength: 'lion', hermit: 'candle', wheel_of_fortune: 'wheel', justice: 'scales', hanged_man: 'hang', death: 'skull', temperance: 'flask', devil: 'horns',
  tower: 'tower', star: 'star', moon: 'moon', sun: 'sun', judgement: 'trident', world: 'orbit',
};

const COURT_LETTERS: Record<number, string> = {
  11: 'P', 12: 'N', 13: 'Q', 14: 'K',
};


export function TarotCardSVG({
  card,
  orientation = 'upright',
  width = 160,
  selected = false,
  onClick,
  showOrientationTag = true,
  staticCard = false,
  faceOverride,
  className = '',
}: TarotCardSVGProps) {
  const height = Math.round(width * 1.6);
  const flipped = orientation === 'reversed';

  // 大阿卡纳走三套实拍卡面之一；无图 / 加载失败则退回下面的程序化卡面。
  // 自定义主题下这一套由用户挑（settings.customTarotSet），其余频道钉死。
  const artSet = useTarotArtSet();
  // 记住**哪个 URL** 挂了而不是一个 bool：换卡面套时上一套的失败记录不该跟着过来
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const artUrl = tarotArtUrl(card.id, artSet);
  const artSrc = faceOverride ?? (artUrl && artUrl !== failedSrc ? artUrl : null);

  const accent = card.accent;
  const isMajor = card.arcana === 'major';
  const rankLabel = isMajor
    ? (card.roman ?? String(card.number))
    : (card.number >= 11 ? COURT_LETTERS[card.number] : String(card.number));
  const suitMark = card.suit ? SUIT_META[card.suit].mark : undefined;
  const court = !isMajor && card.number >= 11 ? COURT_LETTERS[card.number] : undefined;
  const centerMark: MarkName = isMajor ? MAJOR_MARKS[card.id] ?? 'gleam' : suitMark ?? 'gleam';

  /** 频道卡面共用的一份入参（P3Face / P4Face / P5Face 只画脸，翻转与角标仍由本组件管） */
  const faceProps: TarotFaceProps = {
    cardId: card.id,
    name: cardNameOf(card),
    nameEn: copyText(card.nameEn),
    rankLabel,
    isMajor,
    centerMark,
    court,
    suitMark,
    accent,
  };

  return (
    <motion.div
      onClick={onClick}
      whileHover={!staticCard ? { y: -4 } : undefined}
      whileTap={!staticCard ? { scale: 0.97 } : undefined}
      className={`relative inline-block select-none ${onClick ? 'cursor-pointer' : ''} ${className}`}
      style={{ width, height }}
    >
      {/* 选中态外发光 */}
      {selected && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="absolute inset-0 rounded-xl pointer-events-none"
          style={{
            boxShadow: `0 0 24px 4px ${accent}88, 0 0 48px 8px ${accent}44`,
            borderRadius: 14,
          }}
        />
      )}

      {artSrc ? (
        <img
          src={artSrc}
          alt={`${cardNameOf(card)} ${copyText(card.nameEn)}`}
          width={width}
          height={height}
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setFailedSrc(artSrc)}
          style={{
            width,
            height,
            objectFit: 'cover',
            display: 'block',
            borderRadius: 10,
            transform: flipped ? 'rotate(180deg)' : 'none',
            transition: 'transform 0.45s ease',
          }}
        />
      ) : (
        /* 程序化卡面，三套各画各的（PRD_V2.6 §5；蓝那套 12-26 补上）。
           走到这里的是**小阿卡纳 56 张**（本来就没实拍图）与实拍图加载失败的兜底。 */
        <svg
          viewBox="0 0 200 320"
          width={width}
          height={height}
          style={{
            transform: flipped ? 'rotate(180deg)' : 'none',
            transition: 'transform 0.45s ease',
            display: 'block',
          }}
        >
          {artSet === 'p5' ? <P5Face {...faceProps} /> : artSet === 'p4' ? <P4Face {...faceProps} /> : <P3Face {...faceProps} />}
        </svg>
      )}

      {/* 正/逆位角标（不参与卡面翻转） */}
      {showOrientationTag && (
        <div
          className="absolute top-1.5 right-1.5 text-[9px] font-bold px-1.5 py-0.5 rounded-md"
          style={{
            background: flipped ? '#7F1D1D' : '#1E3A8A',
            color: '#F6E5B5',
            border: '1px solid rgba(246,229,181,0.3)',
            letterSpacing: '1px',
          }}
        >
          {flipped ? 'R' : 'U'}
        </div>
      )}
    </motion.div>
  );
}
