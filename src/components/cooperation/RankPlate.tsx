/**
 * 羁绊等级牌：同伴详情顶上那一块，牌面 + RANK + 到下一级还差多少。
 *
 * 对照的画面：
 *   P3R  习得技能那一屏——白色斜带压着一道洋红线，阿卡那名是灰色大斜体，等级补零、零是淡的，进度条的头是一小截黄
 *   P4R  社群升级那一屏——金色底，衬线的 RANK，会发光的黑色大数字，一排十颗星，最底下一条深色圆带
 *   P5   升级那一屏——黑色斜带、白牌黑字的阿卡那、黄绿色的等级、灰色的 NEXT
 */
import type { CSSProperties, ReactNode } from 'react';
import type { ConfidantBuff } from '@/types';
import './rank-plate.css';

const STAR = 'M12 1.500 15 8.700 22.800 9.300 16.900 14.400 18.700 22 12 17.900 5.300 22 7.100 14.400 1.200 9.300 9 8.700z';

export const RankPlate = ({ arcana, rank, max = 10, label, gap, pct, face, onFace, faceLabel }: {
  /** 阿卡那的英文名 */
  arcana: string;
  rank: number;
  max?: number;
  /** 等级的叫法（友人、挚友……），名片有状态时两样轮着显示 */
  label: ReactNode;
  /** 到下一级还差几点；null = 满级 */
  gap: number | null;
  pct: number;
  face: ReactNode;
  /** 点牌面换头像；不给就点不动 */
  onFace?: () => void;
  faceLabel?: string;
}) => {
  const word = arcana.replace(/^The /, '');
  return (
    <div className="rk" style={{ '--pct': `${Math.round(pct)}%`, '--fit': Math.min(1, 9 / word.length).toFixed(3) } as CSSProperties}>
      <i aria-hidden className="rk-line" />
      <i aria-hidden className="rk-bg" />
      <span aria-hidden className="rk-ar"><small>ARCANA</small><b>{word}</b></span>
      <p className="rk-no" data-wide={rank > 9 || undefined}><small>RANK</small> <b>{rank < 10 && <i aria-hidden>0</i>}{rank}</b></p>
      <div className="rk-tag">{label}</div>
      <p className="rk-nx">{gap === null ? <b>MAX</b> : <><small>NEXT</small> <b>{gap}</b></>}</p>
      <span aria-hidden className="rk-st">{Array.from({ length: max }, (_, i) => <svg key={i} viewBox="0 0 24 24" data-on={i < rank || undefined}><path d={STAR} /></svg>)}</span>
      <span className="rk-bar" role="progressbar" aria-label="到下一级的进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}><i /></span>
      {onFace ? (
        <button type="button" data-plain className="rk-card" onClick={onFace} aria-label={faceLabel}>
          {face}
          <svg aria-hidden viewBox="0 0 24 24" className="rk-ed"><path d="M4 17.500V20h2.500L17.800 8.700l-2.500-2.500zM16.700 4.800l2.500 2.500 1.100-1.100a1.300 1.300 0 0 0 0-1.900l-.7-.6a1.300 1.300 0 0 0-1.800 0z" /></svg>
        </button>
      ) : <div className="rk-card">{face}</div>}
    </div>
  );
};

/** 能力一览：到手的写清楚；下一个写明几级给；再往后的只留问号 */
export const RankSkills = ({ skills, rank }: { skills: Array<{ buff: ConfidantBuff; title: string; description: string }>; rank: number }) => {
  const next = skills.find((s) => s.buff.unlockAtLevel > rank)?.buff.id;
  return (
    <ol className="rk-abs">
      {skills.map(({ buff, title, description }) => {
        const got = buff.unlockAtLevel <= rank, soon = buff.id === next;
        return (
          <li key={buff.id} data-state={got ? 'got' : soon ? 'next' : 'far'}>
            <span className="rk-lv"><small>{soon ? 'NEXT' : 'RANK'}</small><b>{buff.unlockAtLevel}</b></span>
            <span className="rk-tx">
              <b>{got || soon ? title : <><span aria-hidden>??????</span><span className="sr-only">到了这一级才知道</span></>}</b>
              {(got || soon) && <small>{description}</small>}
            </span>
          </li>
        );
      })}
    </ol>
  );
};
