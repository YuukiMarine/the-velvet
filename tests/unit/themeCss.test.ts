/** 主题包 → 样式：随手给的颜色也要看得清；借频道形制只换色相 */
import { describe, expect, it } from 'vitest';
import { contrast, fromLch, hueGap, mix, parseHex, ramp, toHex, toLch } from '@/themepack/color';
import { borrowedForms, compilePackCss, darkSetOf, ownForm, resolveRoles, ROOT } from '@/themepack/css';
import { FORM_PALETTE } from '@/themepack/formPalette';
import { formTurn, recolorValue } from '@/themepack/recolor';
import { validatePack } from '@/themepack/validate';
import { PARTS, type ThemePack } from '@/themepack/contract';

const pack = (patch: Record<string, unknown> = {}): ThemePack => {
  const r = validatePack({
    format: 1, id: 'test.one', name: '测试', version: '1.0.0', author: '测试', license: '自己做的',
    colors: { light: { stage: '#f4f1ea', surface: '#ffffff', ink: '#22201c', accent: '#8a5a2b' } }, ...patch,
  });
  expect(r.errors).toEqual([]);
  return r.pack!;
};
const ACCENTS = ['#c62828', '#ad1457', '#6a1b9a', '#283593', '#0277bd', '#00838f', '#2e7d32', '#827717', '#e65100', '#4e342e', '#37474f', '#ffb300', '#00e5a0', '#111111'];

describe('取色', () => {
  it('十六进制来回不变，三位的展开', () => {
    for (const h of ACCENTS) expect(toHex(parseHex(h))).toBe(h);
    expect(parseHex('#abc')).toEqual([170, 187, 204]);
    expect(mix('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mix('#000000', '#ffffff', 1)).toBe('#ffffff');
  });
  it('换色相不改明度，装不下就降浓度', () => {
    for (const h of ACCENTS) {
      const c = toLch(h), out = toLch(fromLch({ ...c, h: (c.h + 140) % 360 }));
      expect(Math.abs(out.l - c.l)).toBeLessThan(0.02);
    }
    expect(hueGap(350, 10)).toBe(20);
    expect(hueGap(10, 350)).toBe(-20);
  });
  it('一族十一档从浅到深', () => {
    const l = Object.values(ramp('#2e7d32')).map((h) => toLch(h).l);
    expect([...Object.keys(ramp('#2e7d32'))]).toHaveLength(11);
    const by = Object.entries(ramp('#2e7d32')).sort((a, b) => Number(a[0]) - Number(b[0])).map(([, h]) => toLch(h).l);
    expect(by).toEqual([...l].sort((a, b) => b - a));
  });
});

describe('补齐没写的颜色', () => {
  it('随手给一个主色，小字、主按钮上的字、夜间全都看得清', () => {
    for (const accent of ACCENTS) {
      const p = pack({ colors: { light: { stage: '#f4f1ea', surface: '#ffffff', ink: '#22201c', accent } } });
      for (const set of [p.colors!.light, darkSetOf(p.colors!)]) {
        const r = resolveRoles(set);
        expect(contrast(r.ink, r.surface), `${accent} 正文`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(r.ink, r.stage), `${accent} 页面正文`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(r.muted, r.surface), `${accent} 次级`).toBeGreaterThanOrEqual(4.5);
        expect(contrast(r.faint, r.surface), `${accent} 小字`).toBeGreaterThanOrEqual(4);
        expect(contrast(r.onAccent, r.accent), `${accent} 主按钮`).toBeGreaterThanOrEqual(3);
      }
    }
  });
  it('日间那套本来就是深底：夜间照用同一套', () => {
    const p = pack({ colors: { light: { stage: '#0f1216', surface: '#1a1f26', ink: '#eef2f7', accent: '#66d9a0' } } });
    expect(darkSetOf(p.colors!)).toEqual(p.colors!.light);
  });
});

describe('编译出来的样式', () => {
  it('只有变量和开放的零件，没有外链', () => {
    const css = compilePackCss(pack({ parts: { card: { border: '1px solid #cccccc' } } }));
    expect(css).toContain('--color-primary:#8a5a2b!important');
    expect(css).toContain(`${ROOT} ${PARTS.card.selector}{border:1px solid #cccccc}`);
    expect(css).not.toMatch(/https?:|url\(|@import|<|undefined|NaN/);
    expect((css.match(/\{/g) ?? []).length).toBe((css.match(/\}/g) ?? []).length);
  });
  it('圆头也切方：小标签、开关一起方，转圈的还是圆的；没写就不动', () => {
    const square = compilePackCss(pack({ shape: { radius: 0, shadow: 'none', pill: 'square' } }));
    expect(square).toContain('--vt-pill:0px');
    expect(square).toContain('.rounded-full:not(.animate-spin){border-radius:0}');
    expect(compilePackCss(pack())).not.toContain('--vt-pill');
    // 写错了当没写
    expect(pack({ shape: { radius: 4, shadow: 'none', pill: 'triangle' } }).shape.pill).toBeUndefined();
  });
  it('一直是暗的那几块（助手的聊天窗、暗场景上的弹窗），白天也用夜间那套颜色', () => {
    const css = compilePackCss(pack({ colors: { light: { stage: '#f4f1ea', surface: '#ffffff', ink: '#22201c', accent: '#8a5a2b' }, dark: { stage: '#101010', surface: '#202020', ink: '#f0f0f0', accent: '#ffcc66' } } }));
    const night = css.split('\n').find((l) => l.startsWith(`${ROOT}.dark,${ROOT} :is(.dark,.vt-night){`));
    expect(night).toContain('--vt-accent-hex:#ffcc66');
    expect(night).toContain('--vt-stage-hex:#101010');
  });
  it('等级徽章的颜色写在元素自己身上，包里的样子压得过去', () => {
    expect(compilePackCss(pack({ parts: { level: { background: '#8a5a2b' } } }))).toContain(`${PARTS.level.selector}{background:#8a5a2b!important}`);
  });
  it('共用的圆角只在素净打底时跟着包走，借蓝黄红的形制时一动不动', () => {
    expect(compilePackCss(pack({ shape: { radius: 4, shadow: 'none' } }))).toContain('--vt-n-xl:');
    expect(compilePackCss(pack({ extends: 'red', shape: { radius: 4, shadow: 'none' } }))).not.toContain('--vt-n-xl:');
  });
  it('写了删除色、完成色，整族红绿跟着换；点了名的听点名的', () => {
    const css = compilePackCss(pack({ colors: { light: { stage: '#f4f1ea', surface: '#ffffff', ink: '#22201c', accent: '#8a5a2b', danger: '#7a1f3d', ok: '#1f7a5c' } }, palette: { rose: '#aa3366' } }));
    expect(css).toContain('--vt-red-500:122,31,61');
    expect(css).toContain('--vt-green-500:31,122,92');
    expect(css).toContain('--vt-rose-500:170,51,102');
    expect(css).not.toContain('--vt-rose-500:122,31,61');
  });
  it('只借了一块的频道，公用件的样式圈在那一块里，不染到别处', () => {
    const css = compilePackCss(pack({ layout: { dialog: 'red' } }), FORM_PALETTE);
    const heads = css.split('\n').map((l) => l.slice(0, l.indexOf('{'))).filter((h) => h.includes('.lk') || h.includes('.nlc'));
    expect(heads.length).toBeGreaterThan(5);
    for (const h of heads) for (const one of h.split(new RegExp(`,(?=${ROOT.slice(0, 5)})`))) expect(one).toContain('[data-form="p5"]');
  });
  it('以频道打底、借一块频道，各自该有的作用范围', () => {
    const red = pack({ extends: 'red' }), mixed = pack({ layout: { menu: 'blue', nav: 'yellow', dialog: 'blue' } });
    expect(ownForm(red)).toBe('p5');
    expect(borrowedForms(red)).toEqual([]);
    expect(borrowedForms(mixed).sort()).toEqual(['p3', 'p4']);
    const css = compilePackCss(mixed, FORM_PALETTE);
    expect(css).toContain('[data-form="p3"]');
    expect(css).toContain('[data-form="p4"]');
    expect(css).not.toContain('[data-form="p5"]');
    for (const c of [css, compilePackCss(red, FORM_PALETTE)]) expect(c).not.toMatch(/undefined|NaN/);
  });
});

describe('借频道形制：只换色相和浓淡', () => {
  const turned = (form: 'p3' | 'p4' | 'p5', color: string, accent: string, dark = false) =>
    recolorValue(color, formTurn(form, { light: { stage: '#f4f1ea', surface: '#ffffff', ink: '#22201c', accent } }, dark));
  it('明暗层次原样，所以白字压在哪还能压在哪', () => {
    for (const accent of ACCENTS) for (const [form, c] of [['p3', '#1b57ff'], ['p3', '#0a1a5c'], ['p4', '#f9a11b'], ['p5', '#c00008']] as const) {
      expect(Math.abs(toLch(turned(form, c, accent)).l - toLch(c).l), `${form} ${c} → ${accent}`).toBeLessThan(0.03);
    }
  });
  it('黑白灰不动，金色不动', () => {
    for (const c of ['#000000', '#ffffff', '#808080']) expect(turned('p3', c, '#2e7d32')).toBe(c);
    expect(turned('p3', '#ffd34d', '#2e7d32')).toBe('#ffd34d');
  });
  it('一条值里的几种写法都认得', () => {
    const out = recolorValue('linear-gradient(90deg,#1b57ff80 0%,rgba(27, 87, 255, 0.4) 100%)', formTurn('p3', { light: { stage: '#fff', surface: '#fff', ink: '#111', accent: '#2e7d32' } }, false));
    expect(out).toMatch(/^linear-gradient\(90deg,#[0-9a-f]{6}80 0%,rgba\(\d+, \d+, \d+, 0\.4\) 100%\)$/);
    expect(out).not.toContain('1b57ff');
    expect(recolorValue('27, 87, 255', formTurn('p3', { light: { stage: '#fff', surface: '#fff', ink: '#111', accent: '#2e7d32' } }, false))).toMatch(/^\d+, \d+, \d+$/);
  });
  it('没写颜色：打底的那套不重新上色，借来的那套带着原来的颜色', () => {
    const css = compilePackCss(pack({ extends: 'red', colors: null, layout: { menu: 'blue' } }), FORM_PALETTE);
    expect(css).not.toContain('--p5-red:');
    const menu = css.split('\n').find((l) => l.startsWith(`${ROOT} [data-form="p3"]{--color-primary`) || l.includes('--p3r-blue:'))!;
    expect(menu).toContain('[data-form="p3"]');
    expect(menu).toContain('--p3r-blue:#1b57ff');
    expect(css).not.toMatch(/undefined|NaN/);
  });
  it('红的形制换了颜色，「删除」不会跟着变绿', () => {
    const css = compilePackCss(pack({ extends: 'red', colors: { light: { stage: '#f4f1ea', surface: '#ffffff', ink: '#22201c', accent: '#2e7d32' } } }), FORM_PALETTE);
    const bad = [...css.matchAll(/--f[bc]-bad:(#[0-9a-f]{6})/g)].map((m) => toLch(m[1]).h);
    expect(bad.length).toBeGreaterThan(0);
    for (const h of bad) expect(Math.abs(hueGap(h, 30))).toBeLessThan(25);
  });
});
