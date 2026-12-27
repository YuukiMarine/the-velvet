/**
 * 圆环的几块画在哪、怎么放大（画法见 pageWave.ts）。
 * 换了皮、换了昼夜才重画一次；走的时候只写 transform 和 opacity，浏览器不用排版、也不用重画。
 */
import { DROP, paintDrop, ringPieces, waveInk, type RingMoment, type RingPiece, type WaveSkin } from './pageWave';

interface Part { el: HTMLCanvasElement; piece: RingPiece; /** 图里「1」占多少像素 */ unit: number }

export class RingStage {
  private parts: Part[] = [];
  private tint = '';

  /** under 垫在新页底下、盖着旧页；over 盖在新页上面；drop 在底栏上面 */
  constructor(private under: HTMLElement, private over: HTMLElement, private drop: HTMLCanvasElement) {}

  /** 按当前的皮把几块画好。皮没换就什么都不做 */
  prepare(skin: WaveSkin): void {
    const ink = waveInk(skin), tint = [skin, ink.a, ink.b, ink.c, ink.d, ink.e].join('|');
    if (tint === this.tint) return;
    this.tint = tint; this.under.textContent = ''; this.over.textContent = '';
    this.parts = ringPieces(skin).map((piece) => {
      const el = document.createElement('canvas'), unit = piece.side / 2 / piece.reach, ctx = el.getContext('2d');
      el.width = el.height = piece.side; el.className = 'ring-part'; el.style.width = el.style.height = `${piece.side}px`;
      if (ctx) { ctx.translate(piece.side / 2, piece.side / 2); piece.draw(ctx, ink, unit); }
      (piece.over ? this.over : this.under).appendChild(el);
      return { el, piece, unit };
    });
  }

  /** 手指一落，当场先溅起一小朵 */
  splash(skin: WaveSkin, x: number, y: number, u: number): void {
    const c = this.drop, ctx = c.getContext('2d'), dpr = Math.min(window.devicePixelRatio || 1, 2), size = DROP * u;
    if (!ctx) return;
    c.width = c.height = Math.round(size * dpr);
    Object.assign(c.style, { width: `${size}px`, height: `${size}px`, left: `${x - size / 2}px`, top: `${y - size / 2}px`, visibility: 'visible' });
    ctx.setTransform(dpr, 0, 0, dpr, (size / 2) * dpr, (size / 2) * dpr); paintDrop(ctx, skin, waveInk(skin), u);
    const turn = skin === 'p4' ? 'rotate(-40deg) scale(.1)' : 'scale(.2)', rest = skin === 'p4' ? 'rotate(8deg) scale(1)' : 'scale(1)';
    c.animate?.([{ transform: turn }, { transform: rest }], { duration: 100, easing: 'cubic-bezier(.2, 1.5, .4, 1)', fill: 'both' });
  }

  /** 环从这里往外走 */
  show(x: number, y: number): void {
    for (const host of [this.under, this.over]) Object.assign(host.style, { left: `${x}px`, top: `${y}px`, visibility: 'visible' });
  }

  put(m: RingMoment): void {
    // 环冲出去了，手指底下那一小朵就让位
    if (m.k > 0.06 && this.drop.style.visibility !== 'hidden') this.drop.style.visibility = 'hidden';
    for (const { el, piece, unit } of this.parts) {
      const size = Math.max(0, piece.size(m)), [x, y] = piece.off?.(m) ?? [0, 0], turn = piece.turn?.(m) ?? 0;
      el.style.transform = `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)${turn ? ` rotate(${turn}deg)` : ''} scale(${(size / unit).toFixed(4)})`;
      if (piece.fade) el.style.opacity = piece.fade(m).toFixed(2);
    }
  }

  hide(): void { for (const el of [this.under, this.over, this.drop]) el.style.visibility = 'hidden'; }
}
