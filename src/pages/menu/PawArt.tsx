/** P5 主菜单的主图：一只大白爪伸到脸前，后面是网点脸的黑猫，中间一道红。人换成猫，构图和配色照原作 */
import { starPts } from '@/components/p5r/kit';

export const PawArt = ({ className = '' }: { className?: string }) => (
  <svg aria-hidden viewBox="0 0 390 780" preserveAspectRatio="xMidYMid slice" className={className} fill="none">
    <defs>
      <pattern id="paw-dots" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(38)"><circle cx="4.500" cy="4.500" r="2.900" fill="#fff" /></pattern>
      <pattern id="paw-stars" width="150" height="150" patternUnits="userSpaceOnUse" patternTransform="rotate(-14)">
        <rect width="150" height="150" fill="#fff" />
        {[[75, 75, 0], [0, 0, 24], [150, 0, 24], [0, 150, 24], [150, 150, 24]].map(([x, y, rot], k) => (
          <g key={k}>{[74, 60, 46, 32, 18].map((R, i) => <polygon key={R} points={starPts(x, y, R, -90 + rot)} fill={i % 2 ? '#fff' : '#050505'} />)}<polygon points={starPts(x, y, 8, -90 + rot)} fill="#fff" /></g>
        ))}
      </pattern>
    </defs>
    {/* 星带：右上斜着压下来 */}
    <path className="paw-strip" fill="url(#paw-stars)" stroke="#050505" strokeWidth="5" d="M196-20 262 128 246 236 330 420 300 560 400 800H420V-20Z" />
    {/* 黑猫 */}
    <g className="paw-cat"><g transform="translate(0 -46)">
      <path fill="#050505" stroke="#fff" strokeWidth="5" strokeLinejoin="round" d="M176 236 164 98l78 52c24-8 52-8 74 2l76-46 12 160c10 40 2 76-14 104l30 60 6 366H176l-30-230 60-140c-30-46-40-92-30-190Z" />
      <path fill="url(#paw-dots)" d="M214 196c40-22 104-26 156-4l12 78c4 42-14 80-44 100h-88c-38-26-52-84-36-174Z" />
      <path fill="#050505" d="M200 236c40-10 58 0 84 18 26-20 60-26 106-16l-8 40c-30 34-64 32-96 6-26 26-58 26-78-6Z" />
      <path fill="#fff" d="M222 252c18-6 32-2 44 10-14 10-32 8-44-10ZM312 262c14-14 32-18 52-12-12 18-32 22-52 12Z" />
      <path fill="var(--m5-eye, #e60000)" d="M240 253h9l-1 13-6-2ZM338 254h9l-1 10-7 2Z" />
    </g></g>
    {/* 红色一道：原作里那条手臂 */}
    <path className="paw-red" fill="var(--m5-eye, #e60000)" d="M380 262c14 10 10 27-4 38L268 398l108 34c20 6 20 30 0 33l-204 30-30-120Z" />
    {/* 白爪：四个趾头张开，掌心对着人 */}
    <g className="paw-hand" strokeLinejoin="round">
      <path fill="#fff" stroke="#050505" strokeWidth="9" d="M44 800C70 700 12 640 8 540c-2-54 10-96 4-140C4 344-22 300-8 268c12-24 40-18 54 6 10 18 14 40 24 54-6-52-22-110-14-160 6-32 44-36 58-6 14 36 14 88 22 138 6-48 10-104 30-138 16-24 48-14 52 16 4 42-14 96-20 146 14-22 30-46 54-54 24-6 40 12 34 36-14 52-60 96-70 152-8 60 6 100-14 162-16 56-10 110 18 180Z" />
      <path fill="#050505" d="M96 470c30-24 70-14 84 20 12 34-12 62-44 60-14 0-26 6-40 8-30 2-48-26-36-52 8-18 20-24 36-36Z" />
      <path fill="var(--m5-eye, #e60000)" d="M100 480c26-18 58-10 68 18 8 24-10 42-34 40-14 0-26 6-38 6-22 0-34-18-26-36 6-14 18-18 30-28Z" />
      <path fill="#050505" d="M10 300c10-8 24 2 26 18 2 14-10 20-20 12-10-8-14-22-6-30ZM80 196c12-6 24 6 24 24 0 16-14 20-22 10-8-10-12-28-2-34ZM176 200c12 4 14 22 6 34-8 10-22 6-22-10 0-16 6-28 16-24ZM238 292c10 6 8 22-2 32-10 8-22 2-20-12 2-14 12-26 22-20Z" />
    </g>
  </svg>
);
