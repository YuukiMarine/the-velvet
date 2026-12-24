/**
 * 羁绊等级牌：同伴详情顶上那一块，牌面 + RANK + 十颗星 + 到下一级还差多少。
 *
 * 对照的画面：
 *   P3R  COMMU 详情那一屏——白色斜体大字站在牌子的上沿；白框黑带写关系，黑色小旗 ARCANA，粗斜体牌名，
 *        黑色大数字顶进黑带里、带一圈白边，一排十颗星；一张塔罗斜挂在牌子的右头
 *   P4R  社群升级那一屏——深棕的电视底，斜着一块金色面板；衬线的 RANK，发光的黑色大数字，十颗星，最底下一条深色圆带写名字
 *   P5R  协力者升级那一屏——红带和断开的锁链，白框的牌斜在左边；白边黑条写关系，灰边黑条写 ARCANA 和牌名，亮黄大数字带灰边
 */
import { useId, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { fitPx, wordEm } from '@/components/cheer/fit';
import { t, useCopyVersion, copyText } from '@/i18n/core';
import type { ConfidantBuff } from '@/types';
import { useUiChannel } from '@/ui/useUiChannel';
import { Links, MaxStar, bar, ring } from './chains';
import './rank-plate.css';

/** 第 i 颗星。位置写进路径里：渐变按整排算，不能用 transform 挪 */
const star = (i: number) => `M${i * 24 + 12} 1.500l3 7.200 7.800.6-5.900 5.100 1.800 7.600-6.700-4.100-6.700 4.100 1.800-7.600-5.900-5.100 7.800-.6z`;

/** 尺寸按 390 宽的手机定；更窄的屏整块等比缩 */
const shrink = () => Math.min(1, window.innerWidth / 390);
const onResize = (cb: () => void) => { window.addEventListener('resize', cb); return () => window.removeEventListener('resize', cb); };

/** 一排十颗星；正在长的那颗按进度亮一截 */
export const RankStars = ({ rank, max, pct = 0, className = 'rk-st' }: { rank: number; max: number; pct?: number; className?: string }) => {
  const id = `rk${useId().replace(/[^a-z0-9]/gi, '')}`, w = max * 24, at = rank >= max ? 1 : (rank * 24 + (pct > 0 ? 1.2 + pct * 0.216 : 0)) / w;
  const row = (fill: string) => Array.from({ length: max }, (_, i) => <path key={i} d={star(i)} fill={fill} />);
  return (
    <svg aria-hidden className={className} viewBox={`0 0 ${w} 24`}>
      <defs><linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" x2={w} y1="0" y2="0"><stop offset={at} stopColor="var(--rk-on)" /><stop offset={at} stopColor="var(--rk-on)" stopOpacity="0" /></linearGradient></defs>
      <g className="rk-s0">{row('var(--rk-off)')}</g><g className="rk-s1">{row(`url(#${id})`)}</g>
    </svg>
  );
};

/** 红：断开的锁链，挂在牌子后面 */
const CHAIN = [ring(212, 14, 26, 30, -34, 20, 14, 3), bar(262, 0, 46, -8, 12, 5), ring(326, 16, 28, 32, -38, 20, 15, 8)];
const TAIL = [ring(10, 176, 18, 15, -15, 24, 9, 6), bar(34, 200, 20, 16, 7, 2)];
const Iron = () => (
  <svg aria-hidden className="rk-iron" viewBox="0 0 368 216" preserveAspectRatio="xMidYMid slice">
    <path d="M250-40H420V26L150 260H20Z" fill="var(--p5-red-lit, #d40010)" /><path d="M-60 60 96 260H-60Z" fill="var(--p5-red-lit, #d40010)" />
    <Links links={CHAIN} edge={9} /><Links links={TAIL} edge={7} />
  </svg>
);

/** 大数字：红的要三层（灰边、黑边、黄字），用 svg 叠 */
const BigNo = ({ rank }: { rank: number }) => {
  const text = String(rank), size = text.length > 1 ? 88 : 108;
  return (
    <svg aria-hidden className="rk-n5" viewBox="0 0 128 112">
      {[0, 1, 2].map((k) => <text key={k} x={126} y={96} textAnchor="end" fontSize={size} transform="skewX(-6) translate(8 0)" className={`rk-n5-${k}`}>{text}</text>)}
    </svg>
  );
};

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
  useCopyVersion();
  const k = useSyncExternalStore(onResize, shrink), skin = useUiChannel(), word = arcana.replace(/^The /, ''), full = rank >= max;
  const big = skin === 'p3' ? t('mate.word.p3') : skin === 'p5' ? t('mate.word.p5') : skin === 'p4' ? copyText('Community') : '';
  return (
    <div className="rk-fit"><div className="rk" data-wide={rank > 9 || undefined} style={{ '--em': wordEm(word).toFixed(2), zoom: k < 1 && skin !== 'neutral' ? k : undefined } as CSSProperties}>
      {skin === 'p5' && <Iron />}
      {skin === 'p3' && <svg aria-hidden className="rk-word" viewBox="0 0 260 46"><text x="-5" y="45" fontSize={fitPx(big, 252, 56, 0.84)}>{big}</text></svg>}
      <i aria-hidden className="rk-line" />
      <i aria-hidden className="rk-bg" />
      <span aria-hidden className="rk-ar"><small>ARCANA</small><b>{word}</b></span>
      <p className="rk-no"><small>RANK</small> {skin === 'p5' ? <><span className="sr-only">{rank}</span><BigNo rank={rank} /></> : <b>{rank}</b>}</p>
      <div className="rk-tag">{(skin === 'p4' || skin === 'p5') && <i aria-hidden>{big}</i>}<span>{label}</span></div>
      <p className="rk-nx">{full || gap === null ? (skin === 'p5' ? <MaxStar /> : <b>{t('mate.max')}</b>) : <><small>NEXT</small> <b>{gap}</b></>}</p>
      <span className="rk-bar" role="progressbar" aria-label="到下一级的进度" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}><RankStars rank={rank} max={max} pct={pct} /></span>
      {onFace ? (
        <button type="button" data-plain className="rk-card" onClick={onFace} aria-label={faceLabel}>
          {face}
          <svg aria-hidden viewBox="0 0 24 24" className="rk-ed"><path d="M4 17.500V20h2.500L17.800 8.700l-2.500-2.500zM16.700 4.800l2.500 2.500 1.100-1.100a1.300 1.300 0 0 0 0-1.900l-.7-.6a1.300 1.300 0 0 0-1.800 0z" /></svg>
        </button>
      ) : <div className="rk-card">{face}</div>}
    </div></div>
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
