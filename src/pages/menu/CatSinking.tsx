import { usePackImage } from '@/themepack/runtime';

/** 沉在海里的黑猫（P3R 主菜单里主角那个位置）：头朝下，戴着耳机，线往上飘。正着画、整只倒过来放 */
export const CatSinking = ({ className = '' }: { className?: string }) => {
  const hero = usePackImage('hero.menu');
  if (hero) return <svg aria-hidden viewBox="-10 0 250 470" preserveAspectRatio="xMidYMid meet" className={className}><image href={hero} x="-10" y="0" width="250" height="470" preserveAspectRatio="xMidYMid meet" /></svg>;
  return (
  <svg aria-hidden viewBox="-10 0 250 470" className={className} fill="none">
    {/* 外面一圈亮边：黑猫压在黑字上也分得开 */}
    <use href="#cat-sink-ink" className="cat-halo" />
    <path className="cat-cord" d="M66 128C40 176 26 232 52 286c22 46-26 74-18 124 3 22 16 38 34 52" />
    <g id="cat-sink-ink">
      <path className="cat-ink" d="M112 330c-4 38-30 62-24 100 5 28 34 38 52 22" stroke="currentColor" strokeWidth="15" strokeLinecap="round" />
      <path className="cat-ink" fill="currentColor" d="M88 150c-14 6-34-14-46-40-7-16-6-22-14-34-6-9-20-8-21 6-1 15 8 24 14 40 12 30 34 50 62 56-10 34-16 70-11 108-20 22-34 48-32 78 1 18-8 28 1 38 10 11 28 3 26-14-3-24 12-40 28-52 12 6 26 8 40 2 14 12 24 30 19 50-3 14-9 24 1 34 11 10 26-1 25-16-1-12 7-20 11-34 8-28-6-56-24-76 5-32 1-64-8-92 18 2 38 10 50 28 8 12 8 26 20 27 14 1 18-14 11-26-20-36-54-54-94-60Z" />
      <path className="cat-ink" fill="currentColor" d="M66.500 83.500 59 53.500l25 16a38 38 0 0 1 40 0l25-16-7.500 30a42 42 0 0 1 7.500 24.500c0 23-19.500 38-45 38s-45-15-45-38c0-9 2.750-17.500 7.500-24.500Z" transform="translate(5 6)" />
    </g>
    <path className="cat-rim" d="M80 188c-9 32-14 66-9 102 3 14 9 26 19 34-6-14-9-26-9-42-1-34 4-64 14-94-5 1-11 1-15 0ZM36 112c8 18 20 34 36 44-10-14-16-28-24-42-4-8-6-16-11-22-3 6-4 12-1 20ZM42 340c4-18 14-34 26-46 1 8 4 14 7 20-14 10-26 26-33 26ZM176 306c9 12 15 26 14 42-4-10-10-20-18-28Z" />
    <path className="cat-band" d="M64 112C54 34 168 34 158 112" />
    <path className="cat-rim" d="M69 72l12 9-7 12c-3-7-5-14-5-21ZM66 118c3 18 18 30 38 32-20 2-40-8-44-28 0-6 1-10 3-14 0 4 2 6 3 10Z" />
    <path className="cat-eye" d="M78 116c8-8 18-8 24 0-8 6-17 6-24 0ZM122 116c6-8 16-8 24 0-7 6-16 6-24 0Z" />
    <path className="cat-lid" d="M75 113c10-9 21-8 29 1M120 114c8-9 19-10 29-1" />
    <path className="cat-eye" d="M108 129h8l-4 5Z" />
    <g className="cat-cup"><ellipse cx="60" cy="118" rx="15" ry="19" /><ellipse cx="60" cy="118" rx="8" ry="11" className="cat-cup2" /><ellipse cx="163" cy="118" rx="11" ry="18" /><ellipse cx="165" cy="118" rx="5.500" ry="10" className="cat-cup2" /></g>
  </svg>
  );
};
