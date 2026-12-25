/**
 * 表单弹窗（SheetModal）的面板画法：底图、标题条、关闭键。行为都在 SheetModal 里。
 *
 * 对照的画面：
 *   P3R  技能列表那一屏——亮蓝到深蓝的斜切大面、水影，黑色大字压在底下；白色标题条两头是蓝和青，尾巴是个箭头
 *   P4R  Stats 那一屏——一只大圆盘：柠檬黄底、橙色圆环，环上一圈衬线大字；深灰斜签「✦ 标题」，内容放在浅黄卡片上
 *   P5   剪报——黑边一格一格错开的纸，后面压一块红；标题是剪下来的字
 */
import { useId, type CSSProperties, type ReactNode } from 'react';
import { P4Sparkle } from '@/ui/p4Kit';
import { P5CollageTitle } from '@/components/p5r/kit';
import { Plate } from './Plate';
import { fitName, latinWord, t } from '@/i18n/core';
import type { UIChannel } from '@/ui/channel';
import './sheet.css';

/** 大字按 VELVET 的宽度排，词长了就等比缩（--fit），缩到一半还放不下的只能露一截 */
const fit = (word: string) => ({ '--fit': Math.max(0.5, fitName(word, 'VELVET')) }) as CSSProperties;

const P3Back = ({ ghost }: { ghost: string }) => (
  <div aria-hidden className="vs3-art" style={fit(ghost)}>
    <i className="vs3-slab" />
    <div className="vs3-face">
      <svg viewBox="0 0 390 560" preserveAspectRatio="xMidYMin slice" className="vs3-water">
        <path className="vs3-w1" d="M150 0h240v250c-26 12-34 44-62 40-30-4-22-50-52-62-26-10-46 20-70 2-30-22 6-58-16-86-18-22-52-14-60-46-6-28 16-46 20-98z" />
        <path className="vs3-w2" d="M0 236c30 8 34 44 62 48 34 4 40-34 70-26 36 10 14 66 44 90 28 22 60-10 84 16 26 30-4 62 22 92 24 28 74 10 108 34v70H0z" />
        <path className="vs3-w1" d="M0 452c22-10 26-40 50-36 30 6 16 48 40 62 26 14 50-18 72 2 24 24-6 46 10 80H0z" />
        <path className="vs3-w3" d="M306 118c14-20 40-12 46 8s-20 34-34 26-20-22-12-34zM232 402c8-12 24-8 28 4s-12 22-22 16-10-14-6-20z" />
      </svg>
      <span className="vs3-ghost">{ghost}</span>
    </div>
  </div>
);
const em = (s: string, latin: number) => Array.from(s).reduce((n, c) => n + (c.codePointAt(0)! > 0x2e7f ? 1 : latin), 0);
/**
 * 黄：大字印在标题签和关闭键之间那一段弧上，标题长它就跟着收小，收到一半还放不下就不印——压在签底下只剩半截更难看。
 * 签的宽度按字数估（两头留白 66、字号 19）。圆盘跟着面板放大，签和内容卡不跟：平板上弧线右头会落到卡片后面，字就早一点收尾。
 */
const dialFit = (word: string, title: string, width: number): [size: number, end: string] => {
  const u = width / 390, big = u > 1.2;
  const k = Math.min(1, ((big ? 286 : 322) - (title ? 66 + em(title, .56) * 19 : 20) / u) / Math.max(1, em(word, .7) * 54));
  return [k < .5 ? 0 : k, big ? '72%' : '80%'];
};
const P4Back = ({ ghost, title, width }: { ghost: string; title: string; width: number }) => {
  const arc = useId(), [k, end] = dialFit(ghost, title, width);
  return (
    <div aria-hidden className="vs4-art" style={{ '--fit': k || 1 } as CSSProperties}>
      <div className="vs4-face" />
      {/* 圆盘比屏幕大得多，露出来的只是顶上这一段弧 */}
      <svg viewBox="0 0 390 150" className="vs4-dial">
        <circle cx="195" cy="452" r="452" className="vs4-c0" /><circle cx="195" cy="452" r="446" className="vs4-c1" /><circle cx="195" cy="452" r="440" className="vs4-c2" />
        <circle cx="195" cy="452" r="394" className="vs4-c3" /><circle cx="195" cy="452" r="388" className="vs4-c4" /><circle cx="195" cy="452" r="380" className="vs4-c5" /><circle cx="195" cy="452" r="376" className="vs4-c1" />
        {ghost && k > 0 && <><path id={arc} d="M-30 71.7A442 442 0 0 1 420 71.7" fill="none" transform="translate(0 38)" /><text className="vs4-ghost"><textPath href={`#${arc}`} startOffset={end} textAnchor="end">{ghost}</textPath></text></>}
      </svg>
    </div>
  );
};
const P5Back = () => (
  <div aria-hidden className="vs5-art"><i className="vs5-red" /><i className="vs5-torn" /><i className="vs5-paper" /><i className="vs5-dots" /></div>
);
export const SheetBack = ({ skin, ghost, title = '', width = 390, sided = false }: { skin: UIChannel; ghost?: string; title?: string; /** 面板有多宽 */ width?: number; /** 标题右边还摆着别的东西：黄频道的弧上没地方再印大字 */ sided?: boolean }) => {
  const word = ghost ?? latinWord();
  return skin === 'p3' ? <P3Back ghost={word} /> : skin === 'p4' ? <P4Back ghost={sided ? '' : word} title={title} width={width} /> : skin === 'p5' ? <P5Back /> : null;
};

/** 关闭键：三作里都是「圆键 + 字」的按键提示，手机上只留圆键 */
export const CloseKey = ({ onClose, disabled = false }: { onClose: () => void; disabled?: boolean }) => (
  <button type="button" aria-label={t('dialog.close')} onClick={onClose} disabled={disabled} className="vs-x">
    <svg viewBox="0 0 24 24" aria-hidden><circle cx="12" cy="12" r="11" className="vs-x0" /><circle cx="12" cy="12" r="9.2" className="vs-x1" /><path d="M8.2 8.2 15.8 15.8M15.8 8.2 8.2 15.8" /></svg>
  </button>
);

/** 弹窗里还有一层时标题左边的返回键：蓝压在条子的蓝头上，黄顶掉那颗星，红是一小块黑纸，自定义是圆片 */
const BackKey = ({ onBack, disabled }: { onBack: () => void; disabled: boolean }) => (
  <button type="button" aria-label={t('dialog.back')} data-testid="sheet-back" onClick={onBack} disabled={disabled} className="vs-back">
    <svg viewBox="0 0 24 24" aria-hidden><path d="M16.5 4 6 12l10.5 8z" /></svg>
  </button>
);

export const SheetHead = ({ skin, title, titleId, side, onBack, onClose, busy, closable, center }: {
  skin: UIChannel; title?: string; titleId: string; side?: ReactNode; onBack?: () => void; onClose: () => void; busy: boolean; closable: boolean; center: boolean;
}) => {
  // 红：八个字以内用一块块剪下来的字，再长就换成名牌（不然要叠成三四行）
  const n = Array.from(title ?? '').length, tiles = n <= 8;
  // 一块字占 1.2 倍字号加 3px 缝；窄屏上整行放不下就把字号收小，不折行
  const room = Math.min(window.innerWidth, 448) - (center ? 32 : 0) - (onBack ? 132 : 84);
  const tile = Math.min(side || n > 7 ? 28 : n > 5 ? 32 : 40, side ? 28 : Math.floor((room / Math.max(1, n) - 3) / 1.2));
  const end = (side || closable) && <>{side}{closable && <CloseKey onClose={onClose} disabled={busy} />}</>;
  if (!title && !end) return null;
  return (
    <div className={`vs-head ${side ? 'vs-head-side' : ''} ${onBack ? 'vs-head-back' : ''} ${title ? '' : 'vs-head-bare'}`}>
      {onBack && <BackKey onBack={onBack} disabled={busy} />}
      {title ? (
        <h2 id={titleId} className="vs-title">
          {skin === 'p4' && !onBack && <P4Sparkle size={16} color="var(--vs4-star, #fff200)" className="shrink-0" />}
          {skin !== 'p5' ? <span>{title}</span> : tiles ? <><span className="sr-only">{title}</span><P5CollageTitle text={title} size={tile} star={!side && n < 5} /></> : <span className="vs5-plate"><span><Plate text={title} /></span></span>}
        </h2>
      ) : <span />}
      {end}
    </div>
  );
};
