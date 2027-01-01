/**
 * 对白：三作里「谁在说话」的那几种框，排成手机上一条条往下走的聊天。放在 SheetModal（stage="talk"）里用。
 *
 * 对照的画面（形状、颜色、时序照着重画，没有用原作素材）：
 *   P3R  对方 = 藏青对白框：背后右上角错出一块亮蓝，左上一只蓝楔子指着说话的人，名字是青色；说完了右下角跳一个箭头
 *        自己 = 选项窗里点亮的那一条：藏青框、白条蓝字；旁白 = 发蓝光的一团墨
 *   P4R  对方 = 棕色半透明框：左边整圆，黄帽子从左边绕上来托着名字，底下一圈橙光；右下角一枚旋钮
 *        自己 = 选中的那条：黑底柠檬黄字，压一道绿线；旁白 = 套着一圈灰边的黑椭圆
 *   P5   用户手绘的尖角气泡和黑折线（P5Talk），名字挂一块斜贴的名牌；旁白 = 一条没裁齐的黑带
 */
import { useId, type ReactNode } from 'react';
import { useUiChannel } from '@/ui/useUiChannel';
import type { UIChannel } from '@/ui/channel';
import { Plate } from '@/ui/dialog/Plate';
import { BubbleIn, P5Bubble } from './P5Talk';
import './talk.css';

/** 「说完了，该你了」：P3R 的蓝箭头 / P4R 的旋钮 / P5 的白尖角。还在说的时候只有旋钮留着（一直转） */
const Cue = ({ ch, live }: { ch: UIChannel; live: boolean }) => {
  if (ch === 'neutral' || (live && ch !== 'p4')) return null;
  return (
    <svg aria-hidden className="tk-cue" data-live={live || undefined} viewBox={ch === 'p3' ? '0 0 30 18' : ch === 'p4' ? '0 0 44 44' : '0 0 40 46'}>
      {ch === 'p3' && <><path d="M0 0h30L15 18z" className="tk-c0" /><path d="M5 1.5 15 13 25 1.5" className="tk-c1" /></>}
      {ch === 'p4' && <><g className="tk-ring"><path d="M22 3a19 19 0 0 1 17.8 12.4M41 22a19 19 0 0 1-31 14.7M6.4 32.9A19 19 0 0 1 12 5.8" /></g><circle cx="22" cy="22" r="11" className="tk-c0" /><path d="M14.2 29.8A11 11 0 0 1 29.8 14.2z" className="tk-c1" /></>}
      {ch === 'p5' && <><path d="M31 0 40 17 0 46z" className="tk-c0" /><path d="M30 5 36 17 8 38z" className="tk-c1" /></>}
    </svg>
  );
};

export interface TalkBoxProps {
  side: 'them' | 'me';
  /** 对方的名字：连着说的几段只在第一段上写。不给就没有名牌 */
  name?: string;
  time?: string;
  /** 自己那边时间旁的小字（@ 了谁） */
  tags?: ReactNode;
  /** 框底下的一行小字（已打断） */
  foot?: ReactNode;
  /** 对方的最后一段：带上「该你了」的记号 */
  last?: boolean;
  /** 正在说 */
  live?: boolean;
  /** 窗口开着的时候新来的：播入场。打开时就在的不播，不然几条一起甩 */
  fresh?: boolean;
  /** 读屏用：正在说的那条报一声（「残响正在说」） */
  label?: string;
  children: ReactNode;
}

export const TalkBox = ({ side, name, time, tags, foot, last = false, live = false, fresh = false, label, children }: TalkBoxProps) => {
  const ch = useUiChannel(), mine = side === 'me';
  const plate = !mine && name ? <span className="tk-name"><b>{ch === 'p5' ? <Plate text={name} /> : name}</b>{time && <time>{time}</time>}</span> : null;
  const cue = !mine && last && <Cue ch={ch} live={live} />, over = mine ? !!(time || tags) : !!time && !name;
  return (
    <div className={`tk-root tk-${side}`} data-head={plate ? '' : undefined} data-over={over && !mine ? '' : undefined} data-fresh={fresh || undefined} data-spine-side={mine ? 'user' : 'cat'} role={label ? 'status' : undefined} aria-label={label}>
      {/* 自己那边不写名字；对方也可以不写（谏言里的残响），只留一行小小的时刻 */}
      {over && <div className="tk-over">{tags}{time && <time>{time}</time>}</div>}
      {ch === 'p5' ? (
        <BubbleIn side={mine ? 'user' : 'cat'} still={!fresh}><P5Bubble side={mine ? 'user' : 'cat'}>{children}</P5Bubble>{plate}{cue}</BubbleIn>
      ) : (
        <div className="tk-box"><i className="tk-a" /><i className="tk-b" /><i className="tk-c" />{plate && <i className="tk-d" />}{plate}<div className="tk-text">{children}</div>{cue}</div>
      )}
      {foot && <small className="tk-foot">{foot}</small>}
    </div>
  );
};

/** 还没说出字来：三个点 */
export const TalkDots = () => <span aria-hidden className="tk-dots"><i /><i /><i /></span>;

/** 旁白、心里话 */
export const Murmur = ({ children }: { children: ReactNode }) => {
  const ch = useUiChannel(), id = useId();
  return (
    <div className="tk-mur">
      {ch === 'p3' && (
        <svg aria-hidden viewBox="0 0 340 150" preserveAspectRatio="none">
          <path id={id} d="M18 66c4-26 34-24 66-36 34-14 62-26 98-20 34 6 60-2 92 10 32 10 56 20 54 48-2 22 8 34-14 48-26 16-62 8-92 18-38 12-66 12-104 6-30-6-62 6-84-12C14 112 14 88 18 66z" className="tk-m0" />
          <use href={`#${id}`} className="tk-m1" /><use href={`#${id}`} className="tk-m2" />
        </svg>
      )}
      {ch === 'p4' && (
        <svg aria-hidden viewBox="0 0 340 150" preserveAspectRatio="none">
          <path d="M2 82C4 58 30 52 56 34 86 10 130 6 176 5c50-2 96 12 124 28 26 14 40 28 38 48-4 24-30 34-62 46-36 14-66 20-108 20-44 0-86-4-116-20C24 114 0 104 2 82z" className="tk-m0" />
          <ellipse cx="172" cy="76" rx="150" ry="61" className="tk-m1" /><ellipse cx="172" cy="76" rx="143" ry="57" className="tk-m2" />
        </svg>
      )}
      <p>{children}</p>
    </div>
  );
};
