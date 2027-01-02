/**
 * 黄频道菜单上那一大片黑：原作里是主角站的地方。这里不放人，顺着它的斜边竖着写一行大字，和蓝频道左边那个 MAIN 一个路数。
 * 颜色全压在暗处——菜单的黄字就写在它上面；只有贴着左边那一行小字亮一点，那儿没有菜单的字。不动。
 *
 * 坐标同 .m4-art：390 宽的稿子，y 从电视头顶上面起算。字朝下写，底边挨着那片黑的左沿；太长的词压扁一点，再长就缩小。
 * 三句都走 id 文案，主题包能改。
 */
import { useT } from '@/i18n/core';
import { useWordEm } from '@/themepack/wordWidth';
import { useSvgId } from '@/ui/svgId';

const BODY = 'M118 184 180 374 298 361 372 404 378 516 396 552V1210H194L2 204Z';
/** 大字从肩膀写到屏幕底下，最多这么长 */
const ROOM = 676;

export const TvWall = () => {
  const id = useSvgId('wall'), t = useT(), em = useWordEm('800 100px "Velvet Yellow Display"');
  const word = t('menu.wall').toUpperCase(), wide = em(word), size = Math.min(176, (ROOM * 1.16) / wide);
  return (
    <svg className="m4-shade" viewBox="0 0 390 1200" preserveAspectRatio="xMinYMin meet" fill="none">
      <defs><clipPath id={id}><path d={BODY} /></clipPath></defs>
      <path fill="var(--p4-honey, #e98a00)" d="M126 176 190 360 302 346 392 388V1210H196L2 200Z" /><path fill="#22070f" d={BODY} />
      <g clipPath={`url(#${id})`}>
        <g transform="translate(6 206) rotate(79.2)">
          <text className="m4-wall-back" x="-120" y="-196">{t('menu.wall.back').toUpperCase()}</text>
          <text className="m4-wall" x="6" y="-20" fontSize={size} textLength={Math.min(ROOM, wide * size)} lengthAdjust="spacingAndGlyphs">{word}</text>
          <text className="m4-wall-line" x="10" y="-5">{t('menu.wall.line').toUpperCase()}</text>
        </g>
      </g>
    </svg>
  );
};
