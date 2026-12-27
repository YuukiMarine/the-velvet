/**
 * 同伴名单的底（列表视图）。行在 MateRow.tsx，样子在 mate-list.css：
 *   蓝 —— P3R 的社群 LIST：从水面沉到深海的蓝底，横穿一道白；整列往右下错，收尾是斜着的 COMMU
 *   红 —— P5R 的 COOPERATION：黑底，整列往左下错，收尾是勒索信字压在黑胶条上
 *   黄 —— P4R 还没公开社群列表。排法取自它自己的人格一览（牌名标签、等级、名字，空位画虚线，
 *         每行角度不一样），行的底取自 Status 页，轮到的那条取自贩卖机的货单
 */
import type { ReactNode } from 'react';
import { Ransom } from '@/components/p5r/Ransom';
import { t, useCopyVersion } from '@/i18n/core';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { useRail } from './useRail';
import { useSvgId } from '@/ui/svgId';
import './mate-list.css';

/** 蓝：水面的亮斑、斜穿过去的白、几块碎片。这一层贴着屏幕不动，行从上面滑过去；宽屏往两边画出去 */
const Sea = () => { const id = useSvgId('rw3'); return (
  <svg className="rw3-sea" viewBox="0 0 390 844" aria-hidden>
    <defs>
      <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="844">
        <stop offset="0" stopColor="var(--rw3-top)" /><stop offset=".3" stopColor="var(--rw3-mid)" /><stop offset="1" stopColor="var(--rw3-low)" />
      </linearGradient>
    </defs>
    <path d="M-1600-400H1990V1244H-1600Z" fill={`url(#${id})`} />
    <g fill="var(--rw3-wave)">
      <path d="M150 62c30-13 58-4 86-10 24-5 52-12 78-3 14 5 2 13-14 14-30 2-36 12-66 11-22-1-36 9-60 5-16-3-40-9-24-17Z" /><path d="M232 98c22-9 46-3 66-8 18-4 44-7 62 1 12 6-6 11-20 11-22 1-30 9-54 7-20-2-74-1-54-11Z" /><path d="M36 26c20-8 44-2 60-6 14-4 34-4 46 3 8 6-10 9-22 9-18 0-24 8-44 6-16-2-54-5-40-12Z" /><path d="M296 128c12-5 26-2 38-5 10-2 24-2 32 3 6 4-8 6-16 6-12 1-16 5-30 4-10-1-34-4-24-8Z" />
    </g>
    <path d="M-1600 2155 1990-894V-657L-1600 2549Z" fill="var(--rw3-white)" />
    <path d="M330 40l44-52 60 8-38 60Z" fill="var(--rw3-quad)" /><path d="M-40 560 62 520 44 640-30 690Z" fill="var(--rw3-quad)" />
    <g fill="var(--rw3-shard)"><path d="m352 600 22-34 8 30-14 22Z" /><path d="m322 652 14-10 6 18-12 8Z" /></g>
  </svg>
); };

/** 收尾的画：原作列表页最显眼的那个大词 */
const Tail = ({ channel }: { channel: 'p3' | 'p4' | 'p5' }) => (
  <div aria-hidden className="rw-tail">
    {channel === 'p3' ? <b>{t('mate.word.p3')}</b>
      : channel === 'p4' ? <><i /><i /><i /><b>{t('mate.word.p4')}</b></>
        : <><i /><i /><Ransom text={t('mate.word.p5')} seed="mate" /></>}
  </div>
);

export const MateList = ({ children }: { children: ReactNode }) => {
  const channel = useUiChannel(), bold = useBoldness();
  useCopyVersion();
  // 减少动态时不跟着滚动横移，整列就改成直的
  const rail = useRail(!bold ? 0 : channel === 'p3' ? 3.4 : channel === 'p4' ? 1.7 : channel === 'p5' ? -4 : 0, channel === 'p4');
  return (
    <div className={`rw rw-${channel === 'neutral' ? 'p0' : channel}`} data-still={bold ? undefined : ''}>
      {channel === 'p3' && <div aria-hidden className="rw-bed"><div><Sea /></div></div>}
      <div ref={rail} className="rw-rail">{children}</div>
      {channel !== 'neutral' && <Tail channel={channel} />}
    </div>
  );
};

/** 一组的标题：原作列表上面那个 LIST。word 是外文大词，children 是中文 */
export const MateCap = ({ word, children }: { word: string; children?: ReactNode }) => {
  const channel = useUiChannel();
  return <h3 className="rw-cap">{channel === 'p5' ? <Ransom text={word} tiles={0} seed="cap" /> : <b aria-hidden>{word}</b>}{children && <span>{children}</span>}</h3>;
};
