/**
 * 胜利结算：共战封印成功 / 对方撤走，和战场里自己击破心魔。整屏一张画，底下是奖励明细，看完自己按键走（不自动关）。
 * 自己击破的那次要先挑奖励：底下换成调用方给的内容（children），领之前没有关闭键、返回键也不理（locked）。
 *   蓝  P3R 升级那一屏的斜带，黄色大字，右边飞着一只玻璃蝶，明细排成五维那种青字行
 *   黄  P4R 谢幕舞台（大屏里是眼镜特写），深色卡片上的明细
 *   红  P5R 红底碎星，剪报大字，黑底粗白边的明细框，一把短刀把它钉在墙上
 */
import type { CSSProperties, ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ModalPortal } from '@/components/ModalPortal';
import { copyText, useT } from '@/i18n/core';
import { inSlot } from '@/themepack/SlotScope';
import { useDialogBase } from '@/ui/dialog/base';
import { CloseKey } from '@/ui/dialog/sheetSkins';
import { boardProps, formAttr, useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { useFeedbackOnce } from '@/utils/useFeedbackOnce';
import { zClass } from '@/utils/zIndex';
import { Dagger } from '@/components/hero/Dagger';
import { DaggerHero, FlyHero } from '@/components/hero/Hero';
import { usePackImage } from '@/themepack/runtime';
import { useBoardScale } from './Cheer';
import { StageP4, StarP5 } from './Finish';
import { fitPx } from './fit';
import { Leaving } from './leave';
import { Tiles } from './p5';
import { showIn } from './showIn';
import './cheer.css';
import './finish.css';
import './victory.css';
import './motion.css';

export interface VictoryRow { id: string; label: ReactNode; sub?: ReactNode; value: ReactNode }
export interface VictoryProps {
  isOpen: boolean;
  onClose: () => void;
  /** false = 对方撤走了 */
  won: boolean;
  heading: ReactNode;
  sub: ReactNode;
  streak?: number;
  rows?: VictoryRow[];
  button?: ReactNode;
  /** 自己排底下那一块（挑奖励），就不用 rows / button */
  children?: ReactNode;
  /** 领奖之前不许走开 */
  locked?: boolean;
  onShown?: () => void;
}
const FULL = { x: -1500, y: -900, width: 3400, height: 2700 };

const VictoryInner = ({ isOpen, onClose, won, heading, sub, streak = 0, rows = [], button, children, locked = false, onShown }: VictoryProps) => {
  const t = useT(), skin = useUiChannel(), k = useBoardScale(isOpen), bold = useBoldness(), word = t(won ? 'cheer.victory' : 'cheer.retreat'), own = usePackImage('hero.bust');
  const { ref } = useDialogBase(isOpen, onClose, locked);
  useFeedbackOnce(isOpen, onShown);
  return (
    <ModalPortal>
      <AnimatePresence>
        {isOpen && (
          <Leaving>{({ out, quick, sweep }) => (
          <motion.div
            ref={ref} role="dialog" aria-modal="true" aria-label={children ? copyText('击破结算') : t(won ? 'cheer.victory.title' : 'cheer.retreat.title')}
            data-form={formAttr(skin)} data-still={!bold || undefined} data-won={won || undefined} data-out={out || undefined} data-claim={!!children || undefined}
            className={`ch-root cw fixed inset-0 ${zClass.celebration} overflow-hidden outline-none`}
            initial={{ opacity: 0 }} animate={showIn(skin, 0.12)} exit={quick ? { opacity: 0 } : undefined} transition={{ duration: 0.12 }}
          >
            <div className="ch-b" style={{ '--k': k } as CSSProperties}>
              <div className="cw-art">
                {skin === 'p3' && (
                  <svg aria-hidden className="ch-art" viewBox="0 0 390 844">
                    <rect {...FULL} fill="var(--ch3-floor)" />
                    <g transform="rotate(-10 195 240)"><g className="ch3-slide ch-clip" data-tilt=""><path d="M-1500-900H1900V96H-1500Z" fill="var(--ch3-navy)" /><path d="M-1500 90H1900v7H-1500Z" fill="var(--ch3-line)" /><path d="M-1500 97H1900v132H-1500Z" fill="var(--ch3-band)" /><path d="M-1500 229H1900v330H-1500Z" fill="var(--ch3-deep)" /><path d="M120 229 420 559H-1500V229Z" fill="var(--ch3-lit)" opacity=".5" /></g></g>
                    <path d="M-100 700 500 420v900H-100Z" fill="var(--ch3-navy)" opacity=".34" />
                  </svg>
                )}
                {skin === 'p4' && <StageP4 />}
                {skin === 'p5' && <StarP5 ink={false} />}
                {skin === 'p3' && <div className="cw-fly"><FlyHero slot="hero.bust" pic="cw-bust" className="cw-wing" open={[0.7, 1]} data-flap="" /></div>}
                {own && skin !== 'neutral' && skin !== 'p3' && <DaggerHero slot="hero.bust" pic="cw-bust" />}
              </div>
              <p aria-hidden className="cw-word" style={{ fontSize: fitPx(word, skin === 'p4' ? 320 : 344, skin === 'p4' ? 78 : 92, 0.72) }}>{skin === 'p5' ? <Tiles text={word} cls="ch5-row" size={fitPx(word, 340, 64, 0.98)} /> : word}</p>
              <div className="cw-hd"><b>{heading}</b><small>{sub}</small>{streak >= 2 && <em data-coop-streak={streak}>连胜 ×{streak}</em>}</div>
              {children ? <div {...boardProps(skin, 'cw-b cw-claim')}>{children}</div> : <div className="cw-b">
                {skin === 'p5' && !own && <div aria-hidden className="cw-knife"><Dagger /></div>}
                <ul>{rows.map((r, i) => <li key={r.id} style={{ '--i': i } as CSSProperties}><span>{r.label}{r.sub && <small data-reward-sub>{r.sub}</small>}</span><b data-cn={typeof r.value !== 'string' || undefined}>{r.value}</b></li>)}</ul>
                <button type="button" onClick={onClose} className="w-full rounded-xl bg-primary py-3 font-bold text-white">{button}</button>
              </div>}
            </div>
            {!locked && <div className={`ch-x vs-${skin}`}><CloseKey onClose={onClose} /></div>}
            {sweep}
          </motion.div>
          )}</Leaving>
        )}
      </AnimatePresence>
    </ModalPortal>
  );
};
export const Victory = inSlot('celebrate', VictoryInner);
