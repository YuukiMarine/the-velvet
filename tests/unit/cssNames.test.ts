/**
 * 守门：样式名不许撞。
 *
 * 样式表是全站共用的一锅：一个组件写了 `.tg { position: absolute }`，别的组件里叫 .tg 的小标签也跟着飞走
 * （拔河画面和年度卡片真出过这事）。规则两条：
 * ① 动画名全站不重；
 * ② 三个字母以内的短类名，如果样式里是「谁都能命中」的写法（前面没有自己的根类），只许一个组件目录用。
 *    真要几处共用，登记到 SHARED，写一句是谁和谁共用；
 * ③ 页面自己的样式要改弹窗、表单的标准件（vf- / vs- / tgl），前面得带上自己的类名，不然全站的表单跟着变
 *    （星象页改大了自己的选项字号，任务表单里的「BIG DEAL」就出格了）；
 * ④ 根类名（-root 结尾）只许一个组件目录拿来起头；样式里默认藏起来的类名，别的目录不许用
 *    （试炼页也有一个 .sh-root，写着 display: none，战斗里的 WEAK!、1 MORE!、结束画面就全不见了）；
 * ⑤ 要改别的组件里的东西，选择器里得带上自己的类名
 *    （拔河的样式写了一句「.ch5-row b 不要动画」，想的是自己那三个 TAP!，结果全站的剪字都不砸了）；
 * ⑥ 朴素界面的旧蓝是一张换皮的样式，本来就要改别人的东西，③⑤ 不管它；换来的条件是每一条都得写在 [data-classic] 底下，
 *    关了开关就一条都不生效。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '../../src');
const SHARED: Record<string, string> = {
  lk: '记账那套零件，星象和试炼也用',
  cf: '名片卡背：同伴牌墙和组织名册同一套',
  hu: '共战和围猎同一个舞台',
};

const walk = (dir: string, ext: RegExp): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p, ext) : ext.test(n) ? [p] : []; });
const rel = (p: string) => relative(ROOT, p).split('\\').join('/');
const css = walk(ROOT, /\.css$/).map((p) => [rel(p), readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')] as const);

/** 按最外层的逗号拆开选择器 */
const split = (s: string) => {
  const out: string[] = []; let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) { if ('(['.includes(s[i])) depth++; else if (')]'.includes(s[i])) depth--; else if (s[i] === ',' && !depth) { out.push(s.slice(from, i)); from = i + 1; } }
  return [...out, s.slice(from)].map((x) => x.trim()).filter(Boolean);
};
/** `:is(.a, .b) .c` 展开成两条 */
const expand = (sel: string): string[] => {
  const m = /:(?:is|where)\(/.exec(sel); if (!m) return [sel];
  let depth = 1, j = m.index + m[0].length; const from = j;
  while (depth && j < sel.length) { if (sel[j] === '(') depth++; else if (sel[j] === ')') depth--; j++; }
  return split(sel.slice(from, j - 1)).flatMap((x) => expand(sel.slice(0, m.index) + x + sel.slice(j)));
};

/** 谁都能命中的类名：选择器里只有它自己，最多前面带根、频道、夜里这些全站条件 */
const openClasses = () => {
  const out = new Map<string, Set<string>>();
  for (const [file, text] of css) {
    for (const m of text.replace(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '').matchAll(/([^{}]+)\{/g)) {
      const head = (m[1].split(';').pop() ?? '').trim(); if (head.startsWith('@')) continue;
      for (const sel of split(head).flatMap(expand)) {
        const parts = sel.replace(/\s*[>+~]\s*/g, ' ').split(/\s+/).filter(Boolean), last = parts.pop() ?? '';
        const own = parts.filter((p) => !/^(?::root|html|\.dark|\[data-form|\[data-ui|\[data-theme)/.test(p));
        const names = [...last.replace(/:not\([^)]*\)/g, '').matchAll(/\.([A-Za-z_][\w-]*)/g)].map((x) => x[1]);
        if (own.length || names.length !== 1) continue;
        out.set(names[0], (out.get(names[0]) ?? new Set()).add(file));
      }
    }
  }
  return out;
};

/** 每个 tsx 里 className 上写过的字 */
const usedClasses = () => {
  const out = new Map<string, Set<string>>();
  for (const p of walk(ROOT, /\.tsx$/)) {
    const text = readFileSync(p, 'utf8');
    for (const m of text.matchAll(/\bclass(?:Name)?=(?:"([^"]*)"|\{([^\n]*))/g)) {
      const words = m[1] ?? [...m[2].split(/\s(?:style|onClick|aria-|data-|key|ref)[\w-]*=/)[0].matchAll(/'([^']*)'|"([^"]*)"|`([^`]*)`/g)].map((x) => (x[1] ?? x[2] ?? x[3]).replace(/\$\{[^}]*\}/g, ' ')).join(' ');
      for (const w of words.split(/\s+/)) if (/^[a-z][\w-]*$/i.test(w)) out.set(w, (out.get(w) ?? new Set()).add(rel(p)));
    }
  }
  return out;
};
/** 标准件住在这几个地方，别处的样式只能带着自己的类名去改 */
const KIT = /^(?:ui\/|index\.css$|components\/toggle\.css$)/, PART = /^(?:vf-[\w-]+|vs-(?:body|foot|note|x|p[345]|neutral)|tgl(?:-[\w-]+)?)$/;
const SKIN = 'components/classic/classic.css';
const folder = (f: string) => f.split('/').slice(0, 2).join('/');
const open = openClasses(), used = usedClasses();

describe('样式名不撞', () => {
  it('动画名全站不重', () => {
    const seen = new Map<string, Set<string>>();
    for (const [file, text] of css) for (const m of text.matchAll(/@keyframes\s+([\w-]+)/g)) seen.set(m[1], (seen.get(m[1]) ?? new Set()).add(file));
    expect([...seen].filter(([, f]) => f.size > 1).map(([n, f]) => `${n}: ${[...f].join(' / ')}`)).toEqual([]);
  });

  it('短类名只归一个组件', () => {
    const bad: string[] = [];
    for (const [name, files] of open) {
      if (name.length > 3 || SHARED[name]) continue;
      const homes = new Set([...files].map((f) => folder(f)));
      const strangers = [...(used.get(name) ?? [])].filter((f) => !homes.has(folder(f)));
      // 样式可以放在公用目录里给别处用，但用的人只能有一处
      if (new Set(strangers.map(dirname)).size + (used.get(name)?.size !== strangers.length ? 1 : 0) > 1) bad.push(`.${name}（${[...files].join('、')}）也命中了 ${strangers.join('、')}：把根类名改长，例如 .${name}-root`);
    }
    expect(bad).toEqual([]);
  });

  it('页面样式不碰全站的标准件', () => {
    const bad: string[] = [];
    for (const [file, text] of css) {
      if (KIT.test(file) || file === SKIN) continue;
      for (const m of text.replace(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '').matchAll(/([^{}]+)\{/g)) {
        const head = (m[1].split(';').pop() ?? '').trim(); if (head.startsWith('@')) continue;
        for (const sel of split(head).flatMap(expand)) {
          const names = [...sel.replace(/:not\([^)]*\)/g, '').matchAll(/\.([A-Za-z_][\w-]*)/g)].map((x) => x[1]).filter((n) => n !== 'dark' && n !== 'layout-wide');
          if (names.length && names.every((n) => PART.test(n))) bad.push(`${file}: ${sel}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('根类名和默认藏起来的类名不撞', () => {
    // 全站条件（根、频道、主题、夜里）不算自己的类；html[data-trial-setup] 这种是「某个状态下」，算
    const site = (p: string) => /^(?::root|html)?(?:\.dark|\[data-(?:form|ui|theme)[^\]]*\]|:not\([^)]*\))*$/.test(p);
    const heads = new Map<string, Set<string>>(), hidden = new Map<string, Set<string>>();
    for (const [file, text] of css) {
      for (const m of text.replace(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
        const head = (m[1].split(';').pop() ?? '').trim(); if (head.startsWith('@')) continue;
        for (const sel of split(head).flatMap(expand)) {
          const parts = sel.replace(/\s*[>+~]\s*/g, ' ').split(/\s+/).filter((p) => p && !site(p));
          const names = [...(parts[0] ?? '').replace(/:not\([^)]*\)/g, '').matchAll(/\.([A-Za-z_][\w-]*)/g)].map((x) => x[1]);
          if (names.length === 1 && names[0].endsWith('-root')) heads.set(names[0], (heads.get(names[0]) ?? new Set()).add(folder(file)));
          if (parts.length === 1 && names.length === 1 && /(?:^|;)\s*display:\s*none/.test(m[2])) hidden.set(names[0], (hidden.get(names[0]) ?? new Set()).add(folder(file)));
        }
      }
    }
    expect(heads.size).toBeGreaterThan(5);
    expect([...heads].filter(([, f]) => f.size > 1).map(([n, f]) => `.${n}: ${[...f].join(' / ')}`)).toEqual([]);
    expect([...hidden].flatMap(([n, f]) => [...(used.get(n) ?? [])].filter((u) => !f.has(folder(u)) && !f.has('index.css') && !SHARED[n]).map((u) => `.${n}（${[...f].join('、')} 里默认藏起来）${u} 也在用`))).toEqual([]);
  });

  it('改别的组件里的东西，得带上自己的类名', () => {
    const bad: string[] = [];
    for (const [file, text] of css) {
      if (KIT.test(file) || file === SKIN) continue;
      for (const m of text.replace(/@keyframes[^{]+\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '').matchAll(/([^{}]+)\{/g)) {
        const head = (m[1].split(';').pop() ?? '').trim(); if (head.startsWith('@')) continue;
        for (const sel of split(head).flatMap(expand)) {
          const names = [...sel.replace(/:not\([^)]*\)/g, '').matchAll(/\.([A-Za-z_][\w-]*)/g)].map((x) => x[1]).filter((n) => n !== 'dark' && n !== 'layout-wide');
          // 每个类名都有主，而且主人都不是自己这个目录
          if (names.length && names.every((n) => { const f = open.get(n); return f && !SHARED[n] && ![...f].some((x) => folder(x) === folder(file)); })) bad.push(`${file}: ${sel}（.${names[0]} 归 ${[...open.get(names[0])!].join('、')}）`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('旧蓝那张皮只在 [data-classic] 底下生效', () => {
    const text = css.find(([f]) => f === SKIN)?.[1] ?? '', heads = [...text.matchAll(/([^{}]+)\{/g)].map((m) => (m[1].split(';').pop() ?? '').trim()).filter((h) => !h.startsWith('@'));
    expect(heads.length).toBeGreaterThan(50);
    // .cl- 开头的是它自己的零件
    expect(heads.flatMap(split).filter((sel) => !/^(?::root)?(?:\.dark)?\[data-classic\]|^\.cl-/.test(sel))).toEqual([]);
  });

  it('登记的共用名都还在', () => {
    expect(Object.keys(SHARED).filter((n) => !open.has(n) || !used.has(n))).toEqual([]);
  });
});
