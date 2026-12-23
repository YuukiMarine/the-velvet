import { usePackImage } from '@/themepack/runtime';

/** P4R 主菜单里压着半边画面的那个剪影：戴眼镜的黑猫，半身。打光照原作——一侧是烧亮的橙黄面，其余全黑 */
export const CatGlasses = ({ className = '' }: { className?: string }) => {
  const hero = usePackImage('hero.menu');
  if (hero) return <svg aria-hidden viewBox="0 0 390 1200" preserveAspectRatio="xMinYMin meet" className={className}><image href={hero} x="0" y="0" width="390" height="1200" preserveAspectRatio="xMinYMin meet" /></svg>;
  return (
  <svg aria-hidden viewBox="0 0 390 1200" preserveAspectRatio="xMinYMin meet" className={className} fill="none">
    <defs>
      <linearGradient id="cg-lens" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--p4-glow, #fffbe0)" /><stop offset=".45" stopColor="var(--p4-sunlit, #ffe93a)" /><stop offset="1" stopColor="var(--p4-mango, #ff9d00)" /></linearGradient>
      <pattern id="cg-hound" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(12)"><rect width="9" height="9" fill="var(--p4-milk, #fff6dd)" /><path d="M0 0h4.500v4.500H0ZM4.500 4.500H9V9H4.500ZM4.500 0 9 4.500H4.500ZM0 4.500 4.500 9H0Z" fill="#2a0a14" /></pattern>
    </defs>
    {/* 身体：右边那道折线是衣摆，下面几行字都落在它里面 */}
    <path fill="var(--p4-honey, #e98a00)" d="M-20 236 70 250 142 298 182 366 300 352 392 396V1210H-20Z" />
    <path fill="#22070f" d="M-20 248 64 260 134 308 174 378 296 366 370 408 376 520 396 556V1210H-20Z" />
    <path fill="var(--p4-apricot, #ffb22e)" d="M-20 470C30 452 62 486 74 536c10 44-18 96-46 134l-48 36ZM150 330c22 10 40 26 50 48-20-6-40-10-56-26Z" />
    <path fill="var(--p4-ember, #ff7a12)" d="M8 500c22 2 36 22 40 48 2 24-14 52-34 74l-34 20V506Z" opacity=".55" />
    <path stroke="var(--p4-milk, #fff6dd)" strokeWidth="3.500" strokeDasharray="13 9" d="M148 312c-46 48-78 112-82 222-2 80 14 190 60 300" />
    <path fill="url(#cg-hound)" d="M-6 236 62 250 112 300 88 336 38 296 -8 280Z" />
    {/* 头 */}
    <g transform="translate(-96 44) rotate(-9) scale(.86)">
      <path fill="var(--p4-apricot, #ffb22e)" d="M62 92 40 4 118 50a96 96 0 0 1 100 0l78-46-22 88a100 100 0 0 1 20 62c0 60-50 98-126 98S42 214 42 154c0-23 7-45 20-62Z" />
      <path fill="#22070f" d="M56 92 34 4l78 46a96 96 0 0 1 100 0l72-38-26 82a100 100 0 0 1 20 62c0 58-44 96-116 96S36 214 36 154c0-23 7-45 20-62Z" />
      <path fill="var(--p4-ember, #ff7a12)" d="M52 26l44 32-30 26ZM264 34l-14 52-32-28Z" />
      <path fill="var(--p4-wheat, #ffe08a)" d="M262 128c10 34 0 74-34 98 16-28 22-62 14-92Z" />
      {/* 眼镜 */}
      <path fill="url(#cg-lens)" d="M62 128h82c4 0 7 4 6 8l-8 36c-2 8-8 12-16 12H84c-8 0-14-5-16-12l-10-36c-1-4 1-8 4-8ZM176 128h82c4 0 6 4 5 8l-10 36c-2 7-8 12-16 12h-42c-8 0-14-4-16-12l-8-36c-1-4 1-8 5-8Z" />
      <path fill="#22070f" d="M92 134h26c4 18 0 34-13 42-13-8-17-24-13-42ZM204 134h26c4 18 0 34-13 42-13-8-17-24-13-42Z" />
      <path fill="var(--p4-neon, #ffee00)" d="M103 140h5v26l-2.500 5-2.500-5ZM215 140h5v26l-2.500 5-2.500-5Z" />
      <path fill="#fff" d="m72 132 20 0-14 46-8-10ZM186 132l16 0-16 44-6-9Z" opacity=".92" />
      <path stroke="#160309" strokeWidth="8" strokeLinejoin="round" d="M62 127h82c4 0 7 4 6 8l-8 37c-2 8-8 12-16 12H84c-8 0-14-5-16-12l-10-37c-1-4 1-8 4-8ZM176 127h82c4 0 6 4 5 8l-10 37c-2 7-8 12-16 12h-42c-8 0-14-4-16-12l-8-37c-1-4 1-8 5-8ZM149 138c8-5 14-5 21 0" />
      <path fill="var(--p4-apricot, #ffb22e)" d="M153 196h16l-8 8Z" /><path stroke="var(--p4-apricot, #ffb22e)" strokeWidth="3" strokeLinecap="round" d="M161 205c-2 9-10 12-18 9M161 205c2 9 10 12 18 9" />
      <path stroke="var(--p4-wheat, #ffe08a)" strokeWidth="2" strokeLinecap="round" d="M236 196l58-8M234 204l54 10" />
    </g>
  </svg>
  );
};
