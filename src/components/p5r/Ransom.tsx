/**
 * 勒索信字：每个字母像从不同的报纸上剪下来——字体、大小写、大小、歪斜、正反色都不一样（P5 的字标做法）。
 * 随机数由文字本身算出来，同一个词每次都长一个样，不会一刷新就换一副面孔。
 * 每个字母背后垫一层粗黑描边，相邻的连成一整块黑底，压在什么图上都看得清。
 * 歪斜写在 --t 上、由里面的 <bdi> 和 ::before 各自去转：外层一旦带 transform 就自成一层，后一个字母的黑边会啃掉前一个字母。
 */
import type { CSSProperties } from 'react';
import './ransom.css';

/** 字体名、对应的字号修正（几套字的实际高矮差很多）、能不能用小写 */
const FACES: Array<[family: string, k: number, low: boolean]> = [
  ['"Velvet Red Slab"', 0.94, true], ['"Velvet Red Narrow"', 1.02, false], ['"Velvet Red Fat"', 0.86, true], ['"Velvet Yellow Display"', 1.06, false], ['"Velvet Red Slab"', 1, false],
];
const rng = (text: string) => {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; };
};

export const Ransom = ({ text, seed = '', className = '', style, tiles = 0.22, even = false }: {
  text: string; seed?: string; className?: string; style?: CSSProperties;
  /** 有多少字母是「连纸剪下来」的方块；大于 1 = 个个都是，打头那个也算 */
  tiles?: number;
  /** 数字用：一样高，不挑首字放大 */
  even?: boolean;
}) => {
  const r = rng(text + seed);
  let last = -1;
  return (
    <span className={`rsm ${className}`} style={style} aria-label={text} role="img">
      {Array.from(text).map((c, i) => {
        if (c === ' ') return <span key={i} className="rsm-gap" />;
        let f = Math.floor(r() * FACES.length);
        if (f === last) f = (f + 1) % FACES.length;
        last = f;
        const [family, k, low] = FACES[f], small = low && i > 0 && r() < 0.42;
        const tile = (i > 0 || tiles > 1) && r() < tiles ? (r() < 0.6 ? 'paper' : 'ink') : undefined;
        const ch = small ? c.toLowerCase() : c.toUpperCase();
        return (
          <span
            key={i} aria-hidden className="rsm-l" data-t={ch} data-tile={tile}
            style={{ fontFamily: `${family}, "Noto Sans SC Black", "Velvet Sans SC", sans-serif`, fontWeight: c.codePointAt(0)! > 0x2e7f ? 900 : undefined, fontSize: `${(k * (even ? 1 : i === 0 ? 1.22 : 0.9 + r() * 0.24)).toFixed(2)}em`, '--t': `translateY(${((r() - 0.5) * 0.14).toFixed(3)}em) rotate(${((r() - 0.5) * 11).toFixed(1)}deg)` } as CSSProperties}
          >
            <bdi>{ch}</bdi>
          </span>
        );
      })}
    </span>
  );
};
