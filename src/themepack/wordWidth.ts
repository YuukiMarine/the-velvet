/**
 * 大字有多宽（几个字宽，em），排版拿它决定缩多少。
 *
 * 平时按 wordEm 估——那些词和字体都是定好的，照着它调过。换了主题包，词和字体都可能不一样，就拿画布照着真字体量，再留一点边。
 * font 是 CSS 的写法：`400 100px "Velvet Blue Display"`，字号固定写 100px。
 */
import { useEffect, useState } from 'react';
import { wordEm } from '@/components/cheer/fit';
import { usePack, usePackFonts } from './runtime';

let ctx: CanvasRenderingContext2D | null | undefined;
const measure = (text: string, font: string): number => {
  ctx ??= document.createElement('canvas').getContext('2d');
  if (!ctx) return 0;
  ctx.font = `${font}, "Velvet Heavy SC", sans-serif`;
  return ctx.measureText(text).width / 100;
};

export const useWordEm = (font: string): ((text: string, gap?: number) => number) => {
  const pack = usePack(), turn = usePackFonts(), [, again] = useState(0);
  // 字体读完再量一次；没读完之前量到的是后备字体
  useEffect(() => {
    if (!pack || !document.fonts?.load) return;
    let on = true;
    document.fonts.load(font, 'AZ09').then(() => { if (on) again((n) => n + 1); }).catch(() => { /* 读不到就按后备字体的宽度排 */ });
    return () => { on = false; };
  }, [pack, turn, font]);
  return (text, gap = 0) => {
    const wide = pack ? measure(text, font) : 0;
    return wide ? Math.max(1, wide * 1.05 + gap * Array.from(text).length) : wordEm(text, gap);
  };
};
