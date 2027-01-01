import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';
import oldWebView, { flatStroke, onRoot, splitTop, withoutMix } from '../../scripts/oldWebView.js';

const run = (css: string) => postcss([oldWebView()]).process(css, { from: undefined }).css.replace(/\s+/g, ' ').trim();

describe('老内核认不得的写法，构建时补一份', () => {
  it('dvh：前面先放 vh；自己已经写过兜底的不重复', () => {
    expect(run('.a { min-height: calc(100dvh - 88px); }')).toBe('.a { min-height: calc(100vh - 88px); min-height: calc(100dvh - 88px); }');
    expect(run('.a { height: 90vh; height: 90dvh; }')).toBe('.a { height: 90vh; height: 90dvh; }');
  });
  it('自定义属性什么都收，默认写老的，认得的内核再盖过去', () => {
    expect(run('.a { --u: min(100vw / 390, 100dvh / 844); color: red; }')).toBe('.a { --u: min(100vw / 390, 100vh / 844); color: red; } @supports (height: 1dvh) { .a { --u: min(100vw / 390, 100dvh / 844); } }');
    expect(run('@supports (height: 100dvh) { .a { height: 100dvh; } }')).toBe('@supports (height: 100dvh) { .a { height: 100dvh; } }');
  });
  it('color-mix：取占比大的那一色，淡到只剩一点就不画', () => {
    expect(withoutMix('color-mix(in srgb, var(--a) 72%, #fff)')).toBe('var(--a)');
    expect(withoutMix('color-mix(in srgb, var(--a) 26%, #10131c)')).toBe('#10131c');
    expect(withoutMix('color-mix(in srgb, var(--a, rgb(1, 2, 3)) 22%, transparent)')).toBe('transparent');
    expect(withoutMix('inset 0 3px 0 color-mix(in hsl, color-mix(in srgb, red 80%, blue), #000 10%), 0 0 1px red')).toBe('inset 0 3px 0 red, 0 0 1px red');
    expect(run('.a { background: color-mix(in srgb, red 60%, transparent); }')).toBe('.a { background: red; background: color-mix(in srgb, red 60%, transparent); }');
  });
  it('overflow: clip 前面放 hidden', () => {
    expect(run('.a { overflow: clip; }')).toBe('.a { overflow: hidden; overflow: clip; }');
  });
  it('描边字：旧内核改用一圈投影，原有的投影也跟着加粗', () => {
    const css = run(':root.dark .t, html.dark .u { color: #fff; -webkit-text-stroke: 4px #111; paint-order: stroke fill; }');
    expect(css).toContain(':root[data-flat-stroke].dark .t, html[data-flat-stroke].dark .u { -webkit-text-stroke-width: 0; text-shadow: 2px 0px 0 #111,');
    expect(splitTop(flatStroke('4px #111', null), ',')).toHaveLength(8);
    expect(splitTop(flatStroke('14px #fff', '12px 10px 0 #000'), ',')).toHaveLength(20 + 8 + 8);
    // 又描边又有投影：新老内核都走投影，不留描边
    const both = run('.n { -webkit-text-stroke: 6px #fff; paint-order: stroke fill; text-shadow: 6px 5px 0 #000; }');
    expect(both).not.toMatch(/stroke|data-flat/);
    expect(both).toContain('3px 0px 0 #fff');
    expect(both).toContain('9px 5px 0 #000');
    expect(flatStroke('calc(7 * var(--q)) #14110a', null)).toContain('calc((calc(7 * var(--q))) * 0.5)');
    expect(run('.svg text { paint-order: stroke; stroke-linejoin: round; }')).toBe('.svg text { paint-order: stroke; stroke-linejoin: round; }');
  });
  it('条件加在根上', () => {
    expect(onRoot('.a .b', '[x]')).toBe(':root[x] .a .b');
    expect(onRoot(':root[data-theme="pink"] .a', '[x]')).toBe(':root[x][data-theme="pink"] .a');
  });
});

describe('样式里别用补不了的新写法', () => {
  const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.css')).map((f) => [f, readFileSync(join('src', f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')] as const);
  it('容器查询、oklch、三角函数、light-dark 这些一律不用', () => {
    const bad = files.flatMap(([f, css]) => [...css.matchAll(/@container|@starting-style|\d(?:cq[wihb]|cqmin|cqmax)\b|\b(?:oklch|oklab|light-dark|anchor)\(|[\s:(,]linear\(|[\s:(,*+/-](?:sin|cos|tan|atan2|round|mod|rem|pow|hypot)\(/g)].map((m) => `${f}: ${m[0].trim()}`));
    expect(bad).toEqual([]);
  });
  it(':has 和单独的 translate / rotate / scale 只用在缺了也不碍事的装饰上', () => {
    // 命令转盘上斜着的字、按下去的反馈、命中数字蹦一下、黄频道按钮按下去歪一下、总攻击时台面晃一下：老内核里只是不斜、不蹦、不晃
    const decor = ['index.css', 'components/battle/stage/battle.css', 'components/battle/stage/all-out.css', 'components/cooperation/hunt.css', 'components/cheer/cheer.css', 'components/cooperation/rank-plate.css'];
    const used = files.filter(([, css]) => /:has\(|[;{]\s*(?:translate|rotate|scale):/.test(css)).map(([f]) => f.split('\\').join('/'));
    expect(used.filter((f) => !decor.includes(f))).toEqual([]);
  });
});
