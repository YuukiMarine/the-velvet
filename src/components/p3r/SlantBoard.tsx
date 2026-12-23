/**
 * 蓝频道整页的底板：P3R 委托列表（REQUEST）那种上沿斜着抬到右上角的大板子，大词一半压在白页上、一半沉进板里。
 * 记账用它自带的靛蓝格子；试炼换成夜空（bed + className 里改颜色）。别的频道原样把里面的东西放出来。
 */
import type { CSSProperties, ReactNode } from 'react';
import { wordEm } from '@/components/cheer/fit';
import { boardProps, useUiChannel } from '@/ui/useUiChannel';
import './slantBoard.css';

export const SlantBoard = ({ word, bed, className = '', children }: { /** 骑在上沿上的大词；星象页的牌会站到那里，就不写 */ word?: string; /** 板面上的画，不给就是格子 */ bed?: ReactNode; className?: string; children: ReactNode }) => {
  const channel = useUiChannel();
  if (channel !== 'p3') return <>{children}</>;
  return (
    <div {...boardProps(channel, `bd-p3 ${className}`)}>
      <div aria-hidden className="bd-bed">
        <div><i /><b>{bed ?? <u />}</b></div>
        {word && <span className="bd-word" style={{ '--w': Math.min(58, 224 / wordEm(word)).toFixed(1) } as CSSProperties}><em>{word}</em><em>{word}</em></span>}
      </div>
      {children}
    </div>
  );
};
