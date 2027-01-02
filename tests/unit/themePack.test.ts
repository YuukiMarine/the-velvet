/** 主题包：载入时的校验、示例包、和「一份坏包做不到什么」 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkPartValue, clipKeeps, PART_RULES } from '@/themepack/partValue';
import { parsePack, validatePack } from '@/themepack/validate';
import { LIMITS, PART_PROPERTIES } from '@/themepack/contract';
import { zhCN } from '@/i18n/zh-CN';
import builtin from '@/themepack/builtin/paper-lantern.json';
import { BUILTIN_PACKS } from '@/themepack/builtin';
import { scanCopy } from '../../scripts/copyScan';
import { readPackFolder } from '../../scripts/packFolder';

const DOC = readFileSync('public/theme-pack/index.html', 'utf8');
/** 文档里的代码块，还原成文字 */
const blocks = [...DOC.matchAll(/<pre[^>]*><code>([\s\S]*?)<\/code><\/pre>/g)].map((m) => m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'));
const minimal = () => JSON.parse(blocks[0]) as Record<string, unknown>;
const load = (patch: Record<string, unknown>) => validatePack({ ...minimal(), ...patch }, { messages: zhCN });
const svg = (body: string) => `data:image/svg+xml;base64,${Buffer.from(body).toString('base64')}`;

describe('主题包：文档和示例', () => {
  it('文档里的最小示例一字不改就能装，也没有提示', () => {
    const r = parsePack(blocks[0], { messages: zhCN });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.pack?.name).toBe('我的第一个');
  });

  it('文档里的每个片段拼进最小示例都成立', () => {
    const parts = blocks.filter((b) => /^"[a-z]+":/.test(b.trim()));
    expect(parts.length).toBeGreaterThanOrEqual(4);
    for (const b of parts) {
      const piece = JSON.parse(`{${b}}`) as Record<string, unknown>;
      const r = load('source' in piece ? { copy: piece } : piece);
      expect(r.errors, b).toEqual([]);
      expect(r.warnings, b).toEqual([]);
    }
  });

  const names = readdirSync('theme-packs', { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);

  it('theme-packs/ 里的每一份都随 App 带着', () => {
    expect(BUILTIN_PACKS.map((p) => p.id).sort()).toEqual(names.map((n) => `velvet.${n}`).sort());
  });

  it.each(names)('内置的「%s」和源文件夹是同一份，没有任何提示', async (name) => {
    const { raw, errors } = readPackFolder(`theme-packs/${name}`);
    expect(errors).toEqual([]);
    const r = validatePack(raw, { messages: zhCN, builtin: true });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    const mine = await BUILTIN_PACKS.find((p) => p.id === `velvet.${name}`)!.load();
    expect(JSON.parse(JSON.stringify(r.pack)), `改完 theme-packs/ 要跑 npm run theme:pack -- theme-packs/${name} --builtin`).toEqual(mine);
  });

  it('内置包里按原句改的字，界面上都还有那一句', async () => {
    const known = new Set(scanCopy('src').map((h) => h.source));
    for (const p of BUILTIN_PACKS) {
      const pack = await p.load();
      expect(Object.keys(pack.copy.source ?? {}).filter((s) => !known.has(s)), `${pack.name}：界面改了字，这几句要跟着改`).toEqual([]);
    }
  }, 60_000);

  it('导出内置包拿去改：换掉前缀就装得回来', () => {
    expect(validatePack(builtin).errors.map((e) => e.path)).toEqual(['id']);
    expect(validatePack({ ...builtin, id: 'my.paper-lantern' }, { messages: zhCN }).errors).toEqual([]);
  });
});

describe('主题包：字体', () => {
  const minimalWith = (fonts: unknown, type?: unknown) => load({ assets: { fonts }, ...(type ? { type } : {}) });
  it('直接写 serif、round 就用 App 自带的那两款，不用带文件；两格可以用同一份', () => {
    const r = minimalWith({ display: 'serif', numeral: 'display', body: 'round' });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.pack!.assets.fonts).toEqual({ display: 'serif', numeral: 'display', body: 'round' });
  });
  it('写了个不认识的名字：装不上，说清楚是哪一格', () => {
    expect(minimalWith({ display: 'comic' }).errors.map((w) => w.path)).toEqual(['assets.fonts.display']);
    // 指着一格没有字体的，只提醒，不挡
    expect(minimalWith({ numeral: 'display' }).warnings.map((w) => w.path)).toEqual(['assets.fonts.numeral']);
  });
  it('像素字这类只有一种粗细的，可以叫浏览器别硬加粗', () => {
    expect(minimalWith({}, { noFakeBold: true }).pack!.type.noFakeBold).toBe(true);
    expect(minimalWith({}, { noFakeBold: '要' }).pack!.type.noFakeBold).toBeUndefined();
  });
});

describe('主题包：装不上的情况说得清楚', () => {
  it('不是 JSON、不是对象、太大', () => {
    expect(parsePack('{').errors[0].message).toContain('JSON');
    expect(parsePack('[]').errors[0].message).toContain('主题包');
    expect(parsePack('x'.repeat(LIMITS.total + 1)).errors[0].message).toContain('太大');
  });

  it('缺字段、格式版本太新、id 冒充官方', () => {
    expect(validatePack({}).errors.map((e) => e.path)).toEqual(expect.arrayContaining(['format', 'id', 'name', 'version', 'author', 'license', 'colors.light']));
    expect(load({ format: 2 }).errors[0].message).toContain('更新');
    expect(load({ id: 'velvet.mine' }).errors[0].path).toBe('id');
    expect(load({ id: 'NoDots' }).errors[0].path).toBe('id');
  });

  it('颜色：少写的列出来，写错的单独报，看不清的不收', () => {
    const r = load({ colors: { light: { stage: '#fff', surface: 'white', ink: '#111111' } } });
    expect(r.errors).toEqual([
      { path: 'colors.light.surface', message: '颜色要写成 #RRGGBB' },
      { path: 'colors.light', message: '缺少：accent' },
    ]);
    const pale = load({ colors: { light: { stage: '#ffffff', surface: '#ffffff', ink: '#bbbbbb', accent: '#2266cc' } } });
    expect(pale.pack).toBeNull();
    expect(pale.errors.every((e) => e.message.includes('看不清'))).toBe(true);
  });

  it('频道打底可以不写颜色，neutral 不行；写了半套照样报', () => {
    const only = load({ extends: 'red', colors: undefined });
    expect(only.errors).toEqual([]);
    expect(only.pack?.colors).toBeNull();
    // 导出再装回来还是「没写」，不会变成写死的一套
    expect(validatePack(JSON.parse(JSON.stringify(only.pack))).pack?.colors).toBeNull();
    expect(load({ colors: undefined }).errors.map((e) => e.path)).toEqual(['colors.light']);
    expect(load({ extends: 'red', colors: { light: { accent: '#2266cc' } } }).pack).toBeNull();
  });

  it('不认识的字段、槽位、零件：跳过并提示，其余照装', () => {
    const r = load({ later: 1, layout: { menu: 'red', roof: 'blue', nav: 'green' }, parts: { card: { position: 'fixed', border: '2px solid #333333' }, page: { color: '#000000' } }, shape: { radius: 99 } });
    expect(r.pack?.layout).toEqual({ menu: 'red' });
    expect(r.pack?.parts).toEqual({ card: { border: '2px solid #333333' } });
    expect(r.pack?.shape.radius).toBe(28);
    expect(r.warnings.map((w) => w.path).sort()).toEqual(['later', 'layout.nav', 'layout.roof', 'parts.card.position', 'parts.page', 'shape.radius'].sort());
  });
});

describe('主题包：碰不到不该碰的', () => {
  it('素材不能外链，SVG 不能带脚本', () => {
    const bad = (v: string) => load({ assets: { images: { logo: v } } }).errors.map((e) => e.path);
    expect(bad('https://example.com/a.png')).toEqual(['assets.images.logo']);
    expect(bad('data:text/html;base64,PGI+')).toEqual(['assets.images.logo']);
    for (const s of ['<svg><script>1</script></svg>', '<svg onload="x()"/>', '<svg><image href="//a.b/c.png"/></svg>', '<svg><foreignObject/></svg>', '<svg><a href="javascript:1"/></svg>']) {
      expect(bad(svg(s)), s).toEqual(['assets.images.logo']);
    }
    expect(bad(svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><path d="M0 0h1v1z"/></svg>'))).toEqual([]);
  });

  it('原型链上的键不会混进来', () => {
    const r = validatePack(JSON.parse(`{"__proto__":{"x":1},${JSON.stringify(minimal()).slice(1, -1)},"copy":{"terms":{"__proto__":"a","constructor":"b","shadow":"夜雾"}},"parts":{"constructor":{"color":"#000000"}}}`), { messages: zhCN });
    expect(Object.keys(r.pack!.copy.terms)).toEqual(['shadow']);
    expect(Object.keys(r.pack!.parts)).toEqual([]);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });

  it('文案：比原文长太多的不收，正常的译文放得下', () => {
    const r = load({ copy: { source: { 黑猫: '守'.repeat(41), 今天: 'Today', '还没有记录': 'Nothing has been written down here yet' }, messages: { 'menu.goal': 'x'.repeat(200) } } });
    expect(Object.keys(r.pack!.copy.source)).toEqual(['今天', '还没有记录']);
    expect(r.pack!.copy.messages).toEqual({});
    expect(r.warnings.map((w) => w.path)).toEqual(['copy.messages.menu.goal', 'copy.source.黑猫']);
  });

  it('文案：占位符一个不能少，不可见的方向控制符去掉', () => {
    const r = load({ copy: { messages: { 'menu.goal': '目标', 'menu.about.note': '第 {v} 版', nope: 'x' }, source: { '还差 {0} pt': '就差一点', '还可以追问 {0} 次': '还能问 {0} 回' }, terms: { shadow: '夜\u202e雾' } } });
    expect(r.pack!.copy.messages).toEqual({ 'menu.about.note': '第 {v} 版' });
    expect(r.pack!.copy.source).toEqual({ '还可以追问 {0} 次': '还能问 {0} 回' });
    expect(r.pack!.copy.terms).toEqual({ shadow: '夜雾' });
    expect(r.warnings).toHaveLength(3);
  });
});

describe('主题包：零件的样式值', () => {
  const ok: Array<[string, string]> = [
    ['background', 'linear-gradient(90deg, #111111, rgba(0, 0, 0, 0.4) 60%)'], ['color', 'var(--vt-ink-hex)'], ['border', '2px dashed rgb(10, 20, 30)'],
    ['transform', 'rotate(-2deg) skewX(-8deg)'], ['transform', 'translate(2px, -1px) scale(1.04)'], ['filter', 'saturate(1.3) drop-shadow(0 2px 4px rgba(0, 0, 0, 0.3))'],
    ['clip-path', 'polygon(6px 0, 100% 0, calc(100% - 6px) 100%, 0 100%)'], ['clip-path', 'inset(0 4px round 8px)'], ['box-shadow', '3px 4px 0 #111111, inset 0 1px 0 var(--vt-line-hex)'], ['letter-spacing', '0.06em'],
  ];
  const no: Array<[string, string]> = [
    ['background', 'url(https://a.b/c.png)'], ['background', 'red; display: none'], ['background', 'var(--p5-red)'], ['color', 'transparent'], ['color', 'rgba(0, 0, 0, 0)'],
    ['transform', 'scale(0)'], ['transform', 'translate(-9999px, 0)'], ['transform', 'rotate(90deg)'], ['transform', 'scale(var(--vt-x))'], ['transform', 'rotate(1deg'],
    ['filter', 'brightness(0)'], ['filter', 'opacity(0)'], ['filter', 'contrast(0)'], ['clip-path', 'inset(50%)'], ['clip-path', 'polygon(0 0, 1px 0, 0 1px)'], ['clip-path', 'circle(1px)'],
    ['clip-path', 'polygon(0 0, 100vw 0, 0 100vh)'], ['box-shadow', '0 0 0 9999px #000000'], ['border', '200px solid #000000'], ['border-width', '9em'], ['letter-spacing', '-1em'],
  ];
  it('正常的收', () => { for (const [p, v] of ok) expect(checkPartValue(p, v), `${p}: ${v}`).toBeNull(); });
  it('能藏东西、盖东西、连外网的都不收', () => { for (const [p, v] of no) expect(checkPartValue(p, v), `${p}: ${v}`).toBeTypeOf('string'); });
  it('裁切按剩下的面积算', () => {
    expect(clipKeeps('polygon(0 0, 100% 0, 100% 100%, 0 100%)')).toBeCloseTo(1);
    expect(clipKeeps('polygon(0 0, 100% 0, 0 100%)')).toBeCloseTo(0.5);
    expect(clipKeeps('inset(25%)')).toBeCloseTo(0.25);
  });
  it('每条开放的属性在文档里都有一行', () => { expect(Object.keys(PART_RULES).sort()).toEqual([...PART_PROPERTIES].sort()); });

  it('写死的字色昼夜都要看得清', () => {
    const r = load({ parts: { title: { color: '#1d2b22' }, card: { background: '#222222' }, 'nav.center': { background: 'var(--vt-surface-hex)', color: 'var(--vt-accent-hex)' } } });
    expect(r.pack!.parts).toEqual({ 'nav.center': { background: 'var(--vt-surface-hex)', color: 'var(--vt-accent-hex)' } });
    expect(r.warnings.map((w) => w.path)).toEqual(['parts.title.color', 'parts.card.background']);
    expect(r.warnings[0].message).toContain('夜间');
  });
});
