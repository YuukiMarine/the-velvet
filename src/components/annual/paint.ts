/**
 * 年终总结在别处也要用的那座城（第 38 批 bb）：存成的一张图、入口那张卡、信纸最上面那一条，都从这里拿画家、画一帧静的。
 */
import { useAppStore } from '@/store';
import { useShellChannel } from '@/ui/useUiChannel';
import type { UIChannel } from '@/ui/channel';
import type { Ctx, View } from './art/kit';
import type { YearModel } from './art/model';
import type { Painter } from './art/painter';
import { redPainter } from './art/red';
import { BASE } from './art/scene';
import { type SeaSkin, seaPainter, skyKeys } from './art/sea';
import { tvPainter } from './art/tv';
import { type SkinId, type StageBit, worldOf } from './show';

/** 现在是哪一套：蓝 / 粉 / 自定义都是海，只是颜色和棱角不同 */
export const skinOf = (channel: UIChannel, theme?: string): SkinId => (channel === 'p4' ? 'p4' : channel === 'p5' ? 'p5' : channel === 'neutral' ? 'n' : theme === 'pink' ? 'pink' : 'p3');
export function useRecapSkin(): SkinId {
  const channel = useShellChannel(), theme = useAppStore(s => s.user?.theme);
  return skinOf(channel, theme);
}

export function painterOf(skin: SkinId, M: YearModel, o: { sky?: HTMLImageElement | null; lit?: number; waiting?: boolean } = {}): Painter {
  if (skin === 'p4') return tvPainter(M, o.sky ?? null);
  if (skin === 'p5') return redPainter(M);
  return seaPainter(M, skin, { lit: o.lit ?? 0, waiting: !!o.waiting });
}

/**
 * 画一帧不动的：w × h 是版面大小，k 是一格版面等于几个像素；left 是左边比 390 的版面多出多少（宽的画面，城还在正中）。
 * 画完坐标还停在版面上，接着往上写字就行。
 */
export function paintStill(cv: HTMLCanvasElement, skin: SkinId, painter: Painter, w: number, h: number, k: number, bit: StageBit, t = 2.4, left = 0): Ctx | null {
  const pw = Math.round(w * k), ph = Math.round(h * k);
  if (cv.width !== pw || cv.height !== ph) { cv.width = pw; cv.height = ph; }
  const c = cv.getContext('2d');
  if (!c) return null;
  const V: View = { s: 1, L: -left, R: w - left, T: 0, B: h, E: h, dk: 0 }, { sky, ...rest } = bit;
  c.setTransform(k, 0, 0, k, left * k, 0);
  painter.draw({ c, S: { ...BASE, ch: 'town', ...rest, ...(worldOf(skin) === 'sea' && sky ? skyKeys(skin as SeaSkin, sky) : {}) }, t, V, px: k, lite: false });
  c.setTransform(k, 0, 0, k, left * k, 0);
  c.globalAlpha = 1; c.globalCompositeOperation = 'source-over'; c.textBaseline = 'alphabetic';
  return c;
}
/** 天亮以后的同一座城：信纸最上面那一条（210 高） */
export const dawnBit = (skin: SkinId): StageBit => (worldOf(skin) === 'sea'
  ? { sky: 'dawn', town: 1, lit: 0, day: 1, sy: 172, tz: 0.86, sun: 0.95, sunX: 300, sunY: 66, sunR: 26, mirror: 0.5 }
  : { ch: 'town', lit: 366, sy: 178, tz: 0.86 });

const images = new Map<string, Promise<HTMLImageElement | null>>();
/** 取一张本地的图；取不到就是 null，画面照样出 */
export function loadImage(src: string): Promise<HTMLImageElement | null> {
  const had = images.get(src);
  if (had) return had;
  const job = new Promise<HTMLImageElement | null>(ok => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => { images.delete(src); ok(null); };
    i.src = src;
  });
  images.set(src, job);
  return job;
}
/** 画布上的字要先把字体叫齐：黑体是按字切片的，得告诉它要哪几个字 */
export async function warmFonts(text: string): Promise<void> {
  if (!('fonts' in document)) return;
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load('900 40px "Noto Sans SC Black"', `${text}0123456789+:`),
        document.fonts.load('900 16px "Velvet Sans SC"', text), document.fonts.load('900 16px "Velvet Serif SC"', text), document.fonts.load('700 16px "Velvet Round SC"', text),
      ]),
      new Promise(ok => window.setTimeout(ok, 2500)),
    ]);
  } catch { /* 没装上就用系统的黑体 */ }
}
