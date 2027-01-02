/**
 * 把三套频道（p3 / p4 / p5）散在各处的颜色变量收成一张表，写进 src/themepack/formPalette.ts。
 *
 * 主题包借用某个频道的形制时，css.ts 拿这张表整套换色相再发出去——所以频道里新加的颜色只要写成
 * `var(--p5-red, #c00008)` 或者在 css 里定义成变量，主题包就自动跟得上，不用两头改。
 *
 *   npm run theme:palette     改了频道颜色之后跑一次（tests/unit/formPalette.test.ts 会比对，忘了跑会红）
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export type Form = 'p3' | 'p4' | 'p5';
/** at：挂在哪（空 = 根）；dark：只在夜间 */
export interface PaletteBlock { at: string; dark: boolean; vars: Record<string, string> }
export type FormPalette = Record<Form, PaletteBlock[]>;

const files = (dir: string, ext: RegExp): string[] =>
  readdirSync(dir).sort().flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p, ext) : ext.test(name) ? [p] : [];
  });

/** 顶层逗号切开选择器（:is(a, b) 里的不算） */
const splitSelectors = (s: string): string[] => {
  const out: string[] = [];
  let depth = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '(' || s[i] === '[') depth++;
    else if (s[i] === ')' || s[i] === ']') depth--;
    else if (s[i] === ',' && !depth) { out.push(s.slice(from, i)); from = i + 1; }
  }
  return [...out, s.slice(from)].map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean);
};

/** 变量名自己就说明了归谁（写在 :root 上、或者只出现在 var() 后备值里的那些） */
const formOfVar = (name: string): Form | null =>
  // 主色缺省就是蓝频道的那支
  /^--(?:p3|p3r|p3nav|sea|m3|c3|q3|k3|vs3|vl3|rw3|rk3|ru3|ttl3|tut3|hb)-|^--color-(?:primary|secondary)/.test(name) ? 'p3'
    : /^--(?:p4|p4dec|sn4|m4|c4|q4|k4|vs4|vl4|rw4|ru4|ttl4|tut4|tv)-/.test(name) ? 'p4'
      : /^--(?:p5|m5|c5|q5|k5|vs5|vl5|rw5|rk5|ru5|ttl5|tut5|hd)-/.test(name) ? 'p5' : null;
const formOfScope = (rest: string): Form | null => {
  const m = /\[data-(?:form|ch)="(p[345])"\]/.exec(rest) ?? /\.(?:m|c|q|vs-p|vl-p|dt-p|pg-p|rt-p|pt-p|mc-p|rc-p|aw-p|sk-p|kx-p|bw-p|hk-p|mt-p|mk-p|cz-p|cz|ly|ah-s|ah|cg|tgl-p|lt-p|wr-p|nf-p|wk-p|zt-p|ss|su|wl-p|bd-p|tp-p|ar-p|sv-p|syb-p|oc-p|og-p|or-p|rw-p|nav-p|sn-p|ru|ttl|tut-|k|p|tr-strip\.p)([345])(?![\w])/.exec(rest) ?? /\.p([345])-/.exec(rest);
  return m ? (m[1].startsWith('p') ? m[1] : `p${m[1]}`) as Form : null;
};

interface Rule { selector: string; decls: Array<[string, string]> }
const rulesOf = (css: string): Rule[] => {
  const out: Rule[] = [];
  // 朴素界面的旧蓝（data-classic）借蓝频道的颜色用，不是另一套：和蓝合写的那半当蓝，单独写的不收
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/:is\((\[data-ui-channel=["']p3["']\]), \[data-classic\]\)/g, '$1');
  const walk = (from: number, to: number) => {
    let i = from;
    while (i < to) {
      const open = src.indexOf('{', i);
      if (open < 0 || open >= to) return;
      let depth = 1, j = open + 1;
      while (depth && j < to) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; }
      const head = src.slice(i, open).split(';').pop()!.trim();
      // @layer / @supports 往里走；@media、@keyframes 是有条件的，不进表
      if (/^@(?:layer|supports)/.test(head)) walk(open + 1, j - 1);
      else if (!head.startsWith('@')) {
        const decls = [...src.slice(open + 1, j - 1).matchAll(/(--[\w-]+)\s*:\s*((?:[^;"']|"[^"]*"|'[^']*')+)/g)].map((m): [string, string] => [m[1], m[2].replace(/\s+/g, ' ').trim()]);
        if (decls.length) out.push({ selector: head, decls });
      }
      i = j;
    }
  };
  walk(0, src.length);
  return out;
};

/** 值里有没有颜色；光靠形状 / 尺寸的变量只有「借来的那一块」才需要 */
export const hasColor = (v: string): boolean => /#[0-9a-fA-F]{3,8}\b|%23[0-9a-fA-F]{3,6}\b|rgba?\(\s*\d|^\d{1,3}(?:\s*,\s*|\s+)\d{1,3}(?:\s*,\s*|\s+)\d{1,3}$/.test(v);

export const collectFormPalette = (srcDir: string): FormPalette => {
  const out: FormPalette = { p3: [], p4: [], p5: [] };
  const put = (form: Form, at: string, dark: boolean, name: string, value: string, keep = false) => {
    let b = out[form].find((x) => x.at === at && x.dark === dark);
    if (!b) { b = { at, dark, vars: {} }; out[form].push(b); }
    if (!(keep && name in b.vars)) b.vars[name] = value;
  };
  // ① css 里的定义
  for (const file of files(srcDir, /\.css$/)) {
    // 年报是自带场景的整屏演出，有一套固定色，不归形制管
    // 朴素界面的旧蓝只是借蓝频道的颜色，备用值不是定义
    if (/components\/(?:annual|classic)\//.test(file.replace(/\\/g, '/'))) continue;
    for (const rule of rulesOf(readFileSync(file, 'utf8'))) {
      for (const sel of splitSelectors(rule.selector)) {
        // .vs-final、data-gold：顶阙那几屏的金是固定含义（终局镀过金），不跟着包的主色转；data-a：五项属性徽章的颜色认的是哪一项，也不转
        if (/data-theme="(?:pink|custom)"|data-classic|data-boldness|\.vs-final|data-gold|\[data-a=/.test(sel.replace(/:not\([^)]*\)/g, ''))) continue;
        // 没有频道（自定义、朴素界面）的规则不归任何一套版式，哪怕写着颜色名
        if (/:not\(\[data-ui-channel\]/.test(sel)) continue;
        const root = /^(?::root(?:\[[^\]]*\]|\.dark|:not\([^)]*\))*|(?:html)?\.dark(?=\s))/.exec(sel)?.[0] ?? '';
        const rest = sel.slice(root.length).trim();
        const dark = /\.dark/.test(root.replace(/:not\([^)]*\)/g, ''));
        const byRoot = /data-ui-channel="(p[345])"/.exec(root)?.[1] ?? { yellow: 'p4', red: 'p5' }[/data-theme="(\w+)"/.exec(root)?.[1] ?? ''];
        const scope = (byRoot ?? formOfScope(rest)) as Form | null | undefined;
        for (const [name, value] of rule.decls) {
          const form = scope ?? (rest ? null : formOfVar(name));
          if (form) put(form, rest, dark, name, value);
        }
      }
    }
  }
  // ② 只写在 var(--x, 后备值) 里的默认值：同一个变量有几种后备时取用得最多的
  const seen = new Map<string, Map<string, number>>();
  for (const file of files(srcDir, /\.(?:css|tsx?)$/)) {
    // 生成出来的那份自己不算，不然要跑两遍才稳定；旧蓝借的颜色也不算
    if (/themepack\/formPalette\.ts$|components\/classic\//.test(file.replace(/\\/g, '/'))) continue;
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(/var\(\s*(--[\w-]+)\s*,/g)) {
      if (!formOfVar(m[1])) continue;
      let depth = 1, j = m.index! + m[0].length;
      const from = j;
      while (depth && j < text.length) { if (text[j] === '(') depth++; else if (text[j] === ')') depth--; j++; }
      const value = text.slice(from, j - 1).replace(/\s+/g, ' ').trim();
      if (!hasColor(value) || /\$\{|\n/.test(value)) continue;
      const tally = seen.get(m[1]) ?? new Map<string, number>();
      tally.set(value, (tally.get(value) ?? 0) + 1);
      seen.set(m[1], tally);
    }
  }
  for (const name of [...seen.keys()].sort()) {
    const form = formOfVar(name)!;
    const best = [...seen.get(name)!].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
    put(form, '', false, name, best, true);
  }
  // 根和 [data-form] 上的整份留着（借到别的皮肤里用时，圆角、字体这些也要一起带过去）；
  // 挂在具体部件上的只留写死了颜色的，剩下那些引用的就是根上的变量，会自己跟着变
  for (const f of ['p3', 'p4', 'p5'] as const) {
    out[f] = out[f].flatMap((b) => {
      if (!b.at || /^\[data-form="p\d"\]$/.test(b.at)) return [b];
      const vars = Object.fromEntries(Object.entries(b.vars).filter(([, v]) => hasColor(v)));
      return Object.keys(vars).length ? [{ ...b, vars }] : [];
    });
  }
  for (const f of ['p3', 'p4', 'p5'] as const) out[f].sort((a, b) => a.at.localeCompare(b.at) || Number(a.dark) - Number(b.dark));
  return out;
};

export const renderFormPalette = (p: FormPalette): string => {
  const q = (s: string) => `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
  const block = (b: PaletteBlock) =>
    `    { at: ${q(b.at)}, dark: ${b.dark}, vars: {\n${Object.entries(b.vars).map(([k, v]) => `      ${q(k)}: ${q(v)},`).join('\n')}\n    } },`;
  return `/** 三套频道的颜色变量表。scripts/formPalette.ts 生成，不要手改：npm run theme:palette */
export interface PaletteBlock { at: string; dark: boolean; vars: Record<string, string> }
export const FORM_PALETTE: Record<'p3' | 'p4' | 'p5', PaletteBlock[]> = {
${(['p3', 'p4', 'p5'] as const).map((f) => `  ${f}: [\n${p[f].map(block).join('\n')}\n  ],`).join('\n')}
};
`;
};

export const PALETTE_FILE = 'src/themepack/formPalette.ts';
// vite-node 不把脚本路径放进 argv，用「不在跑单测」来认是不是直接执行
if (!process.env.VITEST) {
  const table = collectFormPalette('src');
  writeFileSync(PALETTE_FILE, renderFormPalette(table));
  for (const f of ['p3', 'p4', 'p5'] as const) console.log(f, table[f].map((b) => `${b.at || ':root'}${b.dark ? ' 夜' : ''}=${Object.keys(b.vars).length}`).join('  '));
}
