/**
 * 年度信的信纸（第 38 批 bb）：开场末页拆开的、归档里翻出来的，是同一张纸。
 *
 * 纸跟着皮肤走：蓝 / 粉 / 自定义是天亮以后的海边、黄是奶油纸、红是撕了边的旧纸；最上面那一条是天亮以后的同一座城。
 * 信照旧那么长，那张表也留着，只是换成和纸配套的样子（表头、线、底色在 letter.css 里）。
 * 大小全部用 em：外面给多大的字，整张纸就跟着多大（舞台上 17px × 缩放，归档里 15px）。
 */
import { type ReactNode, useEffect, useMemo, useRef } from 'react';
import DOMPurify from 'dompurify';
import { renderMarkdown } from '@/utils/markdown';
import { W, ems } from './art/kit';
import { type YearSeed, buildYearModel } from './art/model';
import { dawnBit, painterOf, paintStill, warmFonts } from './paint';
import { Seal } from './Seal';
import { type SkinId, worldOf } from './show';
import type { WriterFace } from './writer';
import './letter.css';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';

/** 信纸上 1em = 设计稿的 17px */
export const PAPER_EM = 17;
const HEAD_H = 210;

/**
 * 正文：先按平常的写法排好，再把标题 / 表格 / 引用换成信纸自己的类名——
 * 那几样在全站各皮肤下都另有样子（黑框表格、蓝描边……），不换就会和纸打架。
 */
function paperHtml(text: string): string {
  return DOMPurify.sanitize(renderMarkdown(text)
    .replace(/<h\d class="[^"]*">/g, '<div class="lp-h" role="heading" aria-level="3">').replace(/<\/h\d>/g, '</div>')
    .replace(/<div class="md-table-wrap"><table class="md-table">/g, '<div class="lp-tw"><table class="lp-tb">')
    .replace(/<blockquote class="[^"]*">/g, '<blockquote class="lp-q">').replace(/<hr class="[^"]*"\/>/g, '<hr class="lp-hr"/>'));
}
const cnDate = (d: Date | string): string => { const x = new Date(d); return `${x.getFullYear()} 年 ${x.getMonth() + 1} 月 ${x.getDate()} 日`; };

/** 纸最上面那一条 */
function Head({ skin, seed, night }: { skin: SkinId; seed: YearSeed; night: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const M = useMemo(() => buildYearModel(seed), [seed]);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const painter = painterOf(skin, M);
    let was = 0;
    const draw = (force: boolean) => {
      const h = cv.clientHeight, w = cv.clientWidth;
      if (!h || !w || (!force && was === w)) return;
      was = w;
      const u = h / HEAD_H, wide = Math.max(W, w / u), k = u * Math.min(2, window.devicePixelRatio || 1);
      const c = paintStill(cv, skin, painter, wide, HEAD_H, k, night && worldOf(skin) === 'sea'
        ? { sky: 'night', stars: 0.9, ma: 1, mx: 330, my: 44, mr: 17, mf: 0.26, lit: 366, sy: 172, tz: 0.86, mirror: 0.6 } : dawnBit(skin), 2.4, (wide - W) / 2);
      // 海面淡进纸里，不留一条硬边
      if (c && worldOf(skin) === 'sea') {
        const paper = getComputedStyle(cv).getPropertyValue('--paper').trim() || '244, 250, 254', g = c.createLinearGradient(0, 176, 0, HEAD_H);
        g.addColorStop(0, `rgba(${paper}, 0)`); g.addColorStop(1, `rgba(${paper}, 1)`);
        c.fillStyle = g; c.fillRect(-(wide - W) / 2, 176, wide, HEAD_H - 176 + 1);
      }
    };
    draw(true);
    let live = true;
    // 红色皮肤的夜里有字，字体到了再画一遍
    void warmFonts(String(M.year)).then(() => { if (live) draw(true); });
    const ro = new ResizeObserver(() => draw(false));
    ro.observe(cv);
    return () => { live = false; ro.disconnect(); };
  }, [skin, M, night]);
  return <canvas ref={ref} className="lp-top" aria-hidden />;
}

export interface LetterPaperProps {
  skin: SkinId;
  seed: YearSeed | null;
  user?: string;
  writer: WriterFace;
  /** 写信那天；还没写完就不写日期 */
  date?: Date | string;
  text: string;
  /** 正在写：末尾一个光标，落款先不盖 */
  writing?: boolean;
  /** 断在半截、还能接着写的：也先不落款 */
  unsigned?: boolean;
  /** 夜间模式下的归档：纸也暗下来 */
  night?: boolean;
  /** 1em 是多少像素 */
  em: number;
  children?: ReactNode;
}

export function LetterPaper({ skin, seed, user, writer, date, text, writing = false, unsigned = false, night = false, em, children }: LetterPaperProps) {
  const world = worldOf(skin), to = copyFill('给{0}', user?.trim() || copyText('你')), html = useMemo(() => paperHtml(text), [text]);
  return (
    <article className={`lp w-${world} k-${skin}${writing ? ' writing' : ''}${night ? ' night' : ''}`} style={{ fontSize: em }} data-testid="annual-letter">
      {seed && <Head skin={skin} seed={seed} night={night} />}
      <div className={`lp-in${seed ? '' : ' bare'}`}>
        <div className="lp-ttl" role="heading" aria-level={2} aria-label={to}>
          {world === 'red' ? [...to].map((c, i) => <b key={i} aria-hidden className={`t${(i * 2 + 2) % 5}`} style={{ transform: `rotate(${[-4, 3, -2, 4][i % 4]}deg)` }}>{c}</b>) : <span aria-hidden className={ems(to) > 9.5 ? 'sm' : undefined}>{to}</span>}
        </div>
        {date && <p className="lp-dt">{cnDate(date)}</p>}
        <div className="lp-b" dangerouslySetInnerHTML={{ __html: html }} />
        {!writing && !unsigned && text.trim() && <div className="lp-sig"><span>{writer.name}</span><i className="lp-seal" aria-hidden><Seal who={writer} /></i></div>}
        {children}
      </div>
    </article>
  );
}
