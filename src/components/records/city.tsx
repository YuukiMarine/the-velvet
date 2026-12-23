/**
 * 红频道月历的三样道具：城市远景、剪字、匕首。全是代码画的——楼按固定的种子排出来，每次打开都一样。
 */

/** 剪下来的字：黑外沿、白边、字面，同一个字印三遍。描边画在 SVG 里，老 WebView 也不会把字吃掉 */
export const CutText = ({ text, size, w, h, mid = false, className = '' }: { text: string; size: number; w: number; h: number; mid?: boolean; className?: string }) => (
  <svg className={`mc-cut ${className}`} viewBox={`0 0 ${w} ${h}`} style={{ aspectRatio: `${w} / ${h}` }} aria-hidden>
    {['edge', 'rim', 'face'].map((k) => <text key={k} className={`mc-${k}`} x={mid ? w / 2 : 0} y={h / 2 + size * 0.36} fontSize={size} textAnchor={mid ? 'middle' : undefined}>{text}</text>)}
  </svg>
);

const W = 390, FLOOR = 128;
type Pt = [number, number];
const path = (pts: Pt[]) => `M${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join('L')}Z`;

/** 一排楼。镜头是鱼眼的：越靠边的楼越往外倒，地平线中间高两边低 */
const block = (seed: number, step: number, tall: [number, number], drop: number) => {
  let s = seed;
  const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
  let body = '', side = '', win = '';
  for (let x = -26; x < W + 20;) {
    const w = step * (0.6 + rnd() * 0.9), h = tall[0] + rnd() * (tall[1] - tall[0]), mid = x + w / 2, lean = ((mid - W / 2) / (W / 2)) * 0.34;
    const foot = FLOOR + 6, top = FLOOR - drop - h - 26 * (1 - ((mid - W / 2) / (W / 2)) ** 2) + 26, p = (u: number, v: number): Pt => [x + u * w + lean * (foot - v), v];
    const shape = rnd(), cut = top + 6 + rnd() * 5;
    body += path(shape < 0.3 ? [p(0, foot), p(0, cut), p(0.42, cut), p(0.42, top), p(1, top), p(1, foot)] : shape < 0.45 ? [p(0, foot), p(0, top + 7), p(0.3, top), p(0.7, top), p(1, top + 7), p(1, foot)] : shape < 0.56 ? [p(0, foot), p(0, top), p(0.46, top), p(0.5, top - 13), p(0.54, top), p(1, top), p(1, foot)] : [p(0, foot), p(0, top + 1.5), p(1, top - 1.5), p(1, foot)]);
    if (rnd() < 0.8) side += path([p(0.66, foot), p(0.66, top + 7.5), p(1, top + 7), p(1, foot)]);
    if (rnd() < 0.55) for (let v = top + 12; v < top + 34; v += 6) win += path([p(0.14, v), p(0.14, v + 2.4), p(0.5, v + 2.4), p(0.5, v)]);
    x += w * (0.72 + rnd() * 0.3);
  }
  return { body, side, win };
};
const FAR = block(20160915, 21, [26, 58], 14), MID = block(777, 26, [12, 44], 6), NEAR = block(4242, 38, [2, 24], -8);

/** 格子底下的城：从高处往下看，一大片黑屋顶 */
const ROOFS: Pt[][] = [
  [[-10, 30], [92, 8], [118, 66], [14, 98]], [[128, 0], [206, -8], [222, 52], [142, 66]], [[236, 14], [330, 2], [352, 70], [252, 84]], [[352, 26], [420, 12], [430, 118], [372, 96]],
  [[24, 118], [128, 84], [152, 168], [44, 206]], [[168, 88], [262, 100], [250, 176], [172, 172]], [[284, 104], [372, 122], [360, 204], [276, 190]],
  [[-20, 214], [58, 224], [46, 330], [-20, 330]], [[78, 212], [190, 196], [206, 300], [92, 320]], [[222, 204], [330, 220], [316, 330], [214, 318]], [[350, 226], [420, 214], [420, 340], [338, 330]],
];
const roofs = ROOFS.map(path).join(''), lit = ROOFS.filter((_, i) => i % 2 === 0).map(([a, b, c, d]) => path([a, b, [b[0] + (c[0] - b[0]) * 0.16, b[1] + (c[1] - b[1]) * 0.16], [a[0] + (d[0] - a[0]) * 0.16, a[1] + (d[1] - a[1]) * 0.16]])).join('');

export const City = () => (
  <span aria-hidden className="mc-city">
    <svg className="mc-floor" viewBox="0 0 390 330" preserveAspectRatio="none"><path className="mc-roof" d={roofs} /><path className="mc-ledge" d={lit} /></svg>
    <svg className="mc-sky" viewBox={`0 0 ${W} ${FLOOR}`} preserveAspectRatio="xMidYMax slice">
      <path className="mc-cloud" d="M196 34c-2-8 8-13 16-11 4-9 20-11 27-4 8-3 17 1 18 7 8-1 13 5 9 10l7 3-14 1c-10 5-50 5-60-1l-13-1Z" />
      <path className="mc-cloud" d="M330 48c0-6 8-9 13-7 4-7 17-7 21 0 7-1 11 4 8 8l6 2-12 2c-9 3-28 3-36 0l-9-2Z" />
      <path className="mc-far" d={FAR.body} /><path className="mc-far2" d={FAR.side} />
      <path className="mc-mast" d="M300 128 306 62 307.500 24 308.500 6 309.500 24 311 62 317 128ZM303 78h11v3h-11ZM304.500 58h8v3h-8Z" />
      <path className="mc-mid" d={MID.body} /><path className="mc-mid2" d={MID.side} /><path className="mc-win" d={MID.win} />
      <path className="mc-mast" d="M344 128c6-26 9-46 10-66l1-18 1 18c1 20 4 40 10 66h-6l-5-22-5 22Zm8-46h6v3h-6Z" />
      <path className="mc-near" d={NEAR.body} /><path className="mc-near2" d={NEAR.side} />
    </svg>
  </span>
);

/** 今天那一格上插的匕首 */
export const Dagger = () => (
  <svg className="mc-dagger" viewBox="0 0 44 84" aria-hidden>
    <path className="mc-dg-line" d="M22 83 14 38h16Z" /><path className="mc-dg-lit" d="M22 78 16.500 38H22Z" />
    <path className="mc-dg-line" d="M3 27c-4 5 1 11 6 8 3 5 9 5 13 5s10 0 13-5c5 3 10-3 6-8-3-3-8-1-7 3-3 1-8 1-12 1s-9 0-12-1c1-4-4-6-7-3Z" /><path className="mc-dg-lit" d="M7.500 29.500c-1.500 1.500 0 3.700 2 2.900C12 36.500 17 37 22 37s10-.5 12.500-4.600c2 .8 3.500-1.400 2-2.900M10 33.500" />
    <path className="mc-dg-line" d="M16 6h12l1.500 24h-15Z" /><path className="mc-dg-lit" d="m17.500 11 9.500-3.500.2 3.800L17 15.200Zm-.4 7.500L27.500 14.500l.2 3.900L16.700 23Zm-.4 7.500L28 21.800l.2 3.900-9 3.300h-2.700Z" />
    <path className="mc-dg-line" d="M22 0c5 0 8.500 1.800 8.500 4.600S27 9 22 9s-8.500-1.600-8.500-4.400S17 0 22 0Z" /><path className="mc-dg-lit" d="M22 1.800c3.700 0 6.500 1 6.500 2.700S25.700 7 22 7s-6.500-.8-6.500-2.500S18.300 1.800 22 1.800Z" />
  </svg>
);
