/**
 * 存成一张图（第 38 批 bb）：3:4，全部画在画布上。只有数字和这一年的牌，没有一句日记原文——发给谁看都不怕。
 */
import type { YearRecap } from '@/types';
import { TAROT_BY_ID, cardNameOf } from '@/constants/tarot';
import { tarotArtUrl, type TarotArtSet } from '@/constants/tarotArt';
import { BLACK_FONT, CAT_D, type Ctx, SANS_FONT, SERIF_FONT, clamp, rr } from './art/kit';
import type { YearModel } from './art/model';
import { tile } from './art/red';
import { SEA_COL } from './art/sea';
import { loadImage, painterOf, paintStill, warmFonts } from './paint';
import { type SkinId, worldOf } from './show';
import { posterFigs, posterTitle } from './words';

export const POSTER_W = 390;
export const POSTER_H = 520;
// @copy
const BRAND = '靛蓝色房间';
const ROUND_FONT = `"Velvet Round SC",${SANS_FONT}`;


interface TextOpt { al?: CanvasTextAlign; ls?: number; sk?: number; sh?: readonly [number, number, string] }
function text(c: Ctx, s: string, x0: number, y0: number, font: string, col: string, o: TextOpt = {}): number {
  let x = x0, y = y0;
  c.save();
  c.font = font; c.textAlign = o.al ?? 'left';
  if (o.ls && 'letterSpacing' in c) (c as Ctx & { letterSpacing: string }).letterSpacing = `${o.ls}px`;
  if (o.sk) { c.translate(x, y); c.transform(1, 0, -o.sk, 1, 0, 0); x = 0; y = 0; }
  if (o.sh) { c.fillStyle = o.sh[2]; c.fillText(s, x + o.sh[0], y + o.sh[1]); }
  c.fillStyle = col; c.fillText(s, x, y);
  const w = c.measureText(s).width;
  c.restore();
  return w;
}
/** 名字长了就收小，再长就省掉尾巴 @copy */
function fitName(c: Ctx, s: string, font: (px: number) => string, px: number, room: number): { s: string; px: number; w: number } {
  let p = px, t = s;
  const w = () => { c.font = font(p); return c.measureText(t).width; }, name = [...s].slice(0, -3); // 后三个字是「的一年」
  while (p > px * 0.72 && w() > room) p -= 0.5;
  while (name.length > 1 && w() > room) { name.pop(); t = `${name.join('')}…的一年`; }
  return { s: t, px: p, w: w() };
}
const cat = (c: Ctx, x: number, y: number, k: number, col: string): void => { c.save(); c.translate(x, y); c.scale(k, k); c.fillStyle = col; c.fill(new Path2D(CAT_D)); c.restore(); };
function cardAt(c: Ctx, im: HTMLImageElement | null, x: number, y: number, rot: number, edge: string, round: boolean, k: number): void {
  if (!im) return;
  const w = 84, h = w * 1.6;
  c.save();
  c.translate(x, y); c.rotate(rot);
  c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 16 * k; c.shadowOffsetY = 7 * k;
  c.fillStyle = edge;
  if (round) { rr(c, -w / 2 - 4, -h / 2 - 4, w + 8, h + 8, 9); c.fill(); } else c.fillRect(-w / 2 - 4, -h / 2 - 4, w + 8, h + 8);
  c.shadowColor = 'rgba(0,0,0,0)';
  c.drawImage(im, -w / 2, -h / 2, w, h);
  c.restore();
}

export interface PosterInit { skin: SkinId; recap: YearRecap; M: YearModel; user?: string; set: TarotArtSet }

export async function drawPoster(cv: HTMLCanvasElement, { skin, recap, M, user, set }: PosterInit, k: number): Promise<void> {
  const world = worldOf(skin), title = posterTitle(user), year = String(recap.year), figs = posterFigs(recap), card = recap.card ? TAROT_BY_ID[recap.card.id] : undefined;
  const [im] = await Promise.all([card ? loadImage(tarotArtUrl(card.id, set) ?? '') : null, warmFonts(`${title}${BRAND}${card ? cardNameOf(card) : ''}${figs.map(f => f.unit + f.label).join('')}`)]);
  const c = paintStill(cv, skin, painterOf(skin, M), POSTER_W, POSTER_H, k, world === 'sea'
    ? { sky: 'night', stars: 0.9, ma: 1, mx: 338, my: 58, mr: 25, mf: 0.26, lit: 366, sy: 338, tz: 0.93, mirror: 0.4 }
    : { ch: 'town', lit: 366, sy: 338, tz: 0.93 });
  if (!c) return;
  const wide = (font: string, s: string): number => { c.font = font; return c.measureText(s).width; };
  // 数字：两列两行；位数多的那个收小一点，单位不跟旁边的打架
  const put = (y0: number, font: string, main: string, unitFont: string, unit: string, labFont: string, lab: string, o: TextOpt) => {
    figs.forEach((f, i) => {
      const x = 24 + (i % 2) * 118, y = y0 + Math.floor(i / 2) * 56;
      const room = 108 - wide(unitFont, f.unit), full = wide(`900 34px ${font}`, f.n) - 1.5 * f.n.length;
      const px = Math.floor(34 * clamp(room / Math.max(1, full), 0.55, 1));
      const w = text(c, f.n, x, y, `900 ${px}px ${font}`, main, { ...o, ls: -1.5 });
      text(c, f.unit, x + w + 5, y, unitFont, unit);
      text(c, f.label, x + 1, y + 17, labFont, lab);
    });
  };
  const roman = card ? `${card.roman} ${cardNameOf(card)}` : '';
  if (world === 'sea') {
    const C = SEA_COL[skin as 'p3' | 'pink' | 'n'], soft = skin === 'n', sk = soft ? 0 : 0.2, sub = skin === 'pink' ? '#f6cde0' : soft ? 'rgba(255,255,255,.8)' : '#bfe6ef';
    const nm = fitName(c, title, px => `900 ${px}px ${SANS_FONT}`, 14, 240), tw = nm.w + 28;
    if (soft) { rr(c, 24, 26, tw, 27, 13); c.fillStyle = 'rgba(255,255,255,.18)'; c.fill(); }
    else { c.beginPath(); c.moveTo(31, 26); c.lineTo(24 + tw, 26); c.lineTo(17 + tw, 53); c.lineTo(24, 53); c.closePath(); c.fillStyle = C.key; c.fill(); }
    text(c, nm.s, 38, 44.5, `900 ${nm.px}px ${SANS_FONT}`, soft ? '#fff' : skin === 'pink' ? '#3a0a24' : '#04182a');
    text(c, year, 18, 142, `900 100px ${BLACK_FONT}`, '#fff', { sk, ls: -5 });
    put(396, BLACK_FONT, '#fff', `900 14px ${SANS_FONT}`, '#fff', `800 12px ${SANS_FONT}`, sub, { sk });
    cardAt(c, im, 324, 398, soft ? 0 : 0.075, '#f3fbff', soft, k);
    text(c, roman, 324, 489, `900 13px ${SANS_FONT}`, '#fff', { al: 'center' });
    cat(c, 24, 488, 0.72, C.key); text(c, BRAND, 45, 502, `900 12.5px ${SANS_FONT}`, sub);
  } else if (world === 'tv') {
    const nm = fitName(c, title, px => `900 ${px}px ${SERIF_FONT}`, 17, 250);
    c.save(); c.translate(24, 24); c.rotate(-0.035);
    rr(c, 0, 0, nm.w + 34, 32, 16); c.fillStyle = '#131313'; c.fill();
    text(c, nm.s, 17, 22, `900 ${nm.px}px ${SERIF_FONT}`, '#ffd900');
    c.restore();
    text(c, year, 18, 152, `900 104px ${BLACK_FONT}`, '#131313', { ls: -4, sh: [5, 5, '#fff6d0'] });
    put(392, BLACK_FONT, '#ffd900', `900 14px ${SANS_FONT}`, '#fff6d0', `800 12px ${SANS_FONT}`, '#cbbd8a', {});
    cardAt(c, im, 324, 394, 0.075, '#fff6d0', true, k);
    text(c, roman, 324, 487, `900 15px ${SERIF_FONT}`, '#fff6d0', { al: 'center' });
    cat(c, 24, 486, 0.72, '#f9a11b'); text(c, BRAND, 45, 500, `900 12.5px ${SANS_FONT}`, '#cbbd8a');
  } else {
    const chars = [...title], step = Math.min(32, 336 / chars.length);
    chars.forEach((x, i) => tile(c, x, 24 + i * step, 22, step * 0.9, step, i * 2 + 1, [-0.07, 0.05, -0.03, 0.06][i % 4]));
    [...year].forEach((x, i) => tile(c, x, 20 + i * 74, [70, 62, 72, 60][i % 4], 70, 96, [0, 1, 4, 3][i % 4], [-0.05, 0.04, -0.03, 0.05][i % 4]));
    put(394, BLACK_FONT, '#f8f8f6', `900 14px ${BLACK_FONT}`, '#f8f8f6', `700 12px ${ROUND_FONT}`, '#b9b2a4', { sh: [3, 3, '#c00008'] });
    cardAt(c, im, 324, 396, 0.09, '#f8f8f6', false, k);
    text(c, roman, 324, 490, `900 15px ${BLACK_FONT}`, '#f8f8f6', { al: 'center' });
    cat(c, 24, 488, 0.72, '#e4000c'); text(c, BRAND, 45, 502, `900 12.5px ${BLACK_FONT}`, '#b9b2a4');
  }
}
