/**
 * 黄频道菜单上那一大片黑：原作里是主角披着的黑外套，这里给戴眼镜的老电视也披上一件。
 * 颜色全压在暗处——菜单的黄字就写在它上面，只有缝线、纽扣、领子的格纹亮一点，而且都避开字。
 * 照原作来的几样：开着的前襟、虚线缝线、格纹领子、肘弯那几道衣褶、肩上翻出来的里子、越往下越偏暗红。胸口的校徽换成自己的六瓣花。
 *
 * 坐标同 .m4-art：390 宽的稿子，y 从电视头顶上面起算。两层：会跟着词列收上去的（影子的轮廓、里子、下摆），和跟着电视不动的（领子到胸口）。
 */
import { P4_FLOWER_PATH } from '@/ui/p4Kit';
import { useSvgId } from '@/ui/svgId';

const BODY = 'M118 184 180 374 298 361 372 404 378 516 396 552V1210H194L2 204Z';
const DIM = '#34101a', WARM = '#4b1a1b', EMBER = '#6b3119', LINING = '#4d3a22', THREAD = '#ffeeb8';

/** 轮廓、翻出来的里子、衣褶、下摆 */
export const CoatShade = () => {
  const id = useSvgId('coat');
  return (
    <svg className="m4-shade" viewBox="0 0 390 1200" preserveAspectRatio="xMinYMin meet" fill="none">
      <defs><clipPath id={id}><path d={BODY} /></clipPath><linearGradient id={`${id}-w`} x1="0" y1="420" x2="60" y2="960" gradientUnits="userSpaceOnUse"><stop stopColor={WARM} stopOpacity="0" /><stop offset="1" stopColor={WARM} /></linearGradient></defs>
      <path fill="var(--p4-honey, #e98a00)" d="M126 176 190 360 302 346 392 388V1210H196L2 200Z" /><path fill="#22070f" d={BODY} />
      <g clipPath={`url(#${id})`}>
        <path fill={`url(#${id}-w)`} d="M0 400H400V1210H0Z" />
        {/* 肩上翻出来的里子 */}
        <path fill={LINING} d="M176 364 300 352 378 396 384 470C352 436 318 424 286 424 250 424 220 432 196 446Z" /><path fill="#22070f" fillOpacity=".5" d="M196 446C220 432 250 424 286 424 318 424 352 436 384 470L378 440C348 410 318 402 288 402 252 402 222 410 190 424Z" />
        {/* 披着的那半边，几道长长的褶 */}
        <path fill={DIM} d="M206 470C250 560 268 700 262 900L236 1210H300C322 980 318 740 262 500Z" /><path fill={DIM} d="M330 462C372 560 380 700 366 860L400 900V470Z" fillOpacity=".75" />
        <path stroke={EMBER} strokeOpacity=".55" strokeWidth="2" d="M262 500C318 740 322 980 300 1210M206 470C250 560 268 700 262 900" />
      </g>
    </svg>
  );
};

/** 领子、前襟、胸口、袖弯 */
export const CoatFront = () => {
  const id = useSvgId('front');
  return (
    <svg className="m4-shade m4-front" viewBox="0 0 390 1200" preserveAspectRatio="xMinYMin meet" fill="none">
      <defs>
        {/* 千鸟格，斜着铺 */}
        <clipPath id={`${id}-c`}><path d={BODY} /></clipPath>
        <pattern id={id} width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)"><path fill="#2b0d15" d="M0 0H10V10H0Z" /><path fill="#9a7f4c" d="M0 0H5V5H10L5 10V5H0ZM5 0H7.500L5 2.500ZM0 7.500V5H2.500Z" /></pattern>
      </defs>
      <g clipPath={`url(#${id}-c)`}>
      {/* 敞开的前襟：里面那件，比外套亮一档 */}
      <path fill={DIM} d="M52 190 96 186C100 250 112 330 134 420L176 600 160 640 92 470C72 380 58 280 52 190Z" /><path fill={WARM} d="M64 196 88 194C92 250 102 320 120 392 96 330 74 264 64 196Z" />
      {/* 立着的领子 */}
      <path fill={`url(#${id})`} d="M22 186 54 180C56 212 62 240 72 264L48 272C36 246 26 216 22 186ZM94 180 124 186C128 212 126 238 118 260L100 252C98 226 96 204 94 180Z" />
      <path stroke="#9a7f4c" strokeWidth="1.5" d="M54 180C56 212 62 240 72 264M94 180C96 204 98 226 100 252" />
      {/* 两道前襟的边和缝线 */}
      <path stroke={EMBER} strokeWidth="2" d="M48 272C62 350 84 430 112 510L150 630M118 260C124 330 138 400 158 470" />
      <path stroke={THREAD} strokeOpacity=".62" strokeWidth="2.200" strokeDasharray="8 6" d="M40 276C54 354 76 434 104 516L140 632M126 262C130 300 136 334 144 368" />
      <path stroke={THREAD} strokeOpacity=".26" strokeWidth="1.800" strokeDasharray="7 6" d="M176 378C158 412 156 452 172 492 184 522 186 556 178 590" />
      {[[52, 306], [63, 356], [77, 406], [94, 456]].map(([x, y]) => <g key={y}><circle cx={x} cy={y} r="5" fill="#c48a14" /><circle cx={x - 1} cy={y - 1.2} r="2" fill="#ffe27a" /></g>)}
      {/* 胸口：自己的六瓣花 */}
      <g transform="translate(150 356) rotate(-12)" stroke={THREAD} strokeOpacity=".5"><circle r="15" strokeWidth="1.600" /><path d={P4_FLOWER_PATH} transform="scale(.92)" fill={THREAD} fillOpacity=".42" stroke="none" /></g>
      {/* 袖弯的褶：从一个点往外散开，长的那道一直拖到右下 */}
      <path fill={WARM} fillOpacity=".8" d="M186 560C204 520 236 498 272 500 246 520 226 540 214 566 246 556 276 560 300 578 262 578 236 584 214 592 250 640 276 700 290 770 250 700 222 646 186 604 180 590 180 574 186 560Z" /><path fill={EMBER} fillOpacity=".36" d="M192 564C208 532 232 514 258 510 236 526 220 544 208 572 228 566 250 566 268 574 244 576 224 582 204 588 226 622 246 660 260 700 232 656 212 626 188 600 184 588 186 576 192 564Z" />
      </g>
    </svg>
  );
};
