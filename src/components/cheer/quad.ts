/**
 * 把一块 w×h 的方片贴到任意四边形上（左上、右上、右下、左下），带透视。
 * 结果直接给 transform，transform-origin 要是 0 0。
 */
export type Quad = [[number, number], [number, number], [number, number], [number, number]];

export const quad = (w: number, h: number, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]: Quad): string => {
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / det, i = (dx1 * sy - sx * dy1) / det;
  const row = [
    (x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w,
    (x3 - x0 + i * x3) / h, (y3 - y0 + i * y3) / h, 0, i / h,
    0, 0, 1, 0,
    x0, y0, 0, 1,
  ];
  return `matrix3d(${row.map((n) => Number(n.toFixed(7))).join(',')})`;
};
