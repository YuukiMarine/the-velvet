/** 画画的人（第 38 批 bb）：三个世界各一位，放映机每帧叫一次 draw，换页时再叫一次 over */
import type { Ctx, View } from './kit';
import type { Scene } from './scene';
import type { Town } from './town';

export interface PaintCtx {
  c: Ctx;
  S: Scene;
  /** 开场以来的秒数（水波、星、猫的脚步跟着它走） */
  t: number;
  V: View;
  /** 一格版面 = 画布上多少像素 */
  px: number;
  /** 手机吃力的时候：少画几条倒影、少几圈柔光 */
  lite: boolean;
}
export interface Painter {
  draw(p: PaintCtx): void;
  /** 换页时盖在字上面的那一下；p 从 0 到 1 */
  over(c: Ctx, p: number, V: View, t: number): void;
  town: Town;
}
