/**
 * 守门：大字的字库后面要跟着粗黑体。
 *
 * 五套大字字库只有西文。界面上写死的英文大字（PERSONA、WEAK!、STATUS……）主题包都换得掉，换成中文就轮到后面那一款来画；
 * 后面直接是 sans-serif 的话，会落到手机自带的细字上，大字一下就塌了。index.css 里的 Velvet Heavy SC / Velvet Heavy Serif SC
 * 是同一份中文字库、永远按最粗的画，跟在大字字库后面即可。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALIAS_WIDTH, FONT_ALIASES } from '@/themepack/css';

const ROOT = join(__dirname, '../../src');
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : /\.(css|tsx?)$/.test(n) ? [p] : []; });
const files = walk(ROOT).map((p) => [relative(ROOT, p).split('\\').join('/'), readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')] as const);
const faces = [...files.find(([f]) => f === 'index.css')![1].matchAll(/@font-face\s*\{[^}]*\}/g)].map((m) => m[0]);
const LATIN = /["']Velvet (?:Blue Display|Yellow Display|Red Slab|Red Narrow|Red Fat)["']/;

describe('大字字库', () => {
  it('样式里：每一处后面都有粗黑体（或思源黑体最粗档）', () => {
    const bad: string[] = [];
    for (const [file, code] of files) {
      if (!file.endsWith('.css')) continue;
      for (const m of code.replace(/@font-face\s*\{[^}]*\}/g, '').matchAll(/(?:^|[;{\s])(?:font(?:-family)?|--[\w-]+)\s*:\s*([^;}]+)/g)) {
        if (LATIN.test(m[1]) && !/Velvet Heavy (?:Serif )?SC/.test(m[1])) bad.push(`${file} → ${m[1].trim().slice(0, 90)}`);
      }
    }
    expect(bad).toEqual([]);
  });
  it('主题包的字体按同名顶上去：名字和字重都跟 @font-face 写的一样，不然浏览器当成两款', () => {
    for (const [name, weight] of Object.values(FONT_ALIASES).flatMap((m) => Object.entries(m))) {
      const face = faces.find((f) => f.includes(`'${name}'`));
      expect(face, name).toBeTruthy();
      expect(/font-weight:\s*([\d ]+);/.exec(face!)?.[1].trim() ?? '400', name).toBe(weight);
    }
    // 大字字库一款都不能漏，漏了那一款的字就换不动
    expect(faces.map((f) => /font-family:\s*'(Velvet (?:Blue|Yellow|Red) (?!Text)[^']+)'/.exec(f)?.[1]).filter(Boolean).sort()).toEqual(Object.values(FONT_ALIASES).flatMap((m) => Object.keys(m)).sort());
  });
  it('每一款都量过平均字宽：包里的字比它宽多少就缩多少', () => {
    const names = Object.values(FONT_ALIASES).flatMap((m) => Object.keys(m));
    expect(Object.keys(ALIAS_WIDTH).sort()).toEqual(names.sort());
    for (const w of Object.values(ALIAS_WIDTH)) { expect(w).toBeGreaterThan(0.4); expect(w).toBeLessThan(0.8); }
  });
  it('两款后备都声明了，只有最粗一档', () => {
    for (const name of ['Velvet Heavy SC', 'Velvet Heavy Serif SC']) {
      const face = faces.find((f) => f.includes(`'${name}'`));
      expect(face, name).toMatch(/font-weight:\s*900;/);
    }
  });
});
