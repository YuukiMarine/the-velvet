/** .ts 里的句子：注释写 @copy 的才接；@keep 的留原样；接错的地方构建时就停下 */
import { transformSync } from '@babel/core';
import { describe, expect, it } from 'vitest';
import copyPlugin from '../../scripts/copyPlugin';
import type { CopyHit } from '../../scripts/copyPlugin';

const run = (code: string): { out: string; hits: string[] } => {
  const hits: string[] = [];
  const r = transformSync(code, {
    filename: '/x/src/a.ts', babelrc: false, configFile: false, parserOpts: { plugins: ['typescript'] },
    generatorOpts: { jsescOption: { minimal: true } }, plugins: [[copyPlugin, { onHit: (h: CopyHit) => hits.push(h.source) }]],
  });
  return { out: r!.code!, hits: hits.sort() };
};
const same = (a: string[], b: string[]) => expect(a).toEqual(b.sort());

describe('标了 @copy 的', () => {
  it('一列句子、一张表：用到哪句查哪句；没标的不动', () => {
    const { out, hits } = run("// @copy\nexport const TIPS = ['先喝口水', '走两步'] as const;\nexport const OTHER = ['不动'];");
    same(hits, ['先喝口水', '走两步']);
    expect(out).toContain("__copyList(['先喝口水', '走两步'])");
    const t = run("/** 说明 @copy */\nexport const KINDS = [{ id: '甲', name: '总点数', make: (n: number) => `共 ${n} 点`, lines: ['一'], deep: { a: '深' } }];");
    same(t.hits, ['总点数', '共 {0} 点', '一', '深']);
    expect(t.out).toContain("id: '甲'");
    expect(t.out).toMatch(/get name\(\) \{\s*return __copy\("总点数"\);/);
  });
  it('函数里说给人听的话；比较、case、includes、日志、replace 的头一个参数不碰', () => {
    const { out, hits } = run("// @copy\nfunction f(k: string) { if (k === '组织') return '好的'; if (['甲'].includes(k)) throw new Error(`没加上：${k || '不知道'}`); console.log('日志'); switch (k) { case '丙': return '丙啊'; } return k.replace('旧', '新'); }");
    same(hits, ['好的', '没加上：{0}', '不知道', '丙啊', '新']);
    for (const s of ["'组织'", "'甲'", "'日志'", "case '丙'", "replace('旧'"]) expect(out).toContain(s);
  });
  it('对象里的一项、类里的一个方法、一条语句：标哪儿接哪儿', () => {
    same(run("export const s = { // @copy\n add: () => { say('记好了'); }, other: () => '不动' };").hits, ['记好了']);
    same(run("class A { /** @copy */ go(x: number) { this.log(`打了 ${x} 点`); } no() { return '不动'; } }").hits, ['打了 {0} 点']);
  });
  it('没导出的一句话：在用到的地方查', () => {
    expect(run("// @copy\nconst HINT = '先等等';\nexport const f = () => HINT + '！';").out).toContain("__copyAny(HINT) + '！'");
  });
});

describe('@keep：给 AI、给服务器、存进库里的字', () => {
  it('标在语句前、字前都行', () => {
    const { hits, out } = run("// @copy\nasync function f(x: string) {\n  if (!x) throw new Error('没写');\n  // @keep\n  const prompt = `用户说：${x}`;\n  await save({ skill: /* @keep */ '总攻击', hint: '打出去了', prompt });\n}");
    same(hits, ['没写', '打出去了']);
    expect(out).toContain('`用户说：${x}`');
    expect(out).toContain("'总攻击'");
  });
  it('表里的一项', () => { same(run("// @copy\nexport const T = { a: '甲', /* @keep */ b: '乙' };").hits, ['甲']); });
});

describe('接错了构建就停', () => {
  const why = (code: string) => { try { run(code); return ''; } catch (e) { return (e as Error).message.split('\n')[0]; } };
  it('记号下面没有句子', () => { expect(why('// @copy\nexport const n = 3;')).toContain('没有能接上的句子'); });
  it('一个变量又拿来显示又拿来比较', () => {
    expect(why("// @copy\nconst f = () => { const k = Math.random() ? '记录' : '成就'; if (k === '记录') return 1; return k; };")).toContain('换成标志位');
  });
  it('一句话导出给别的文件用：那边接不到', () => { expect(why("// @copy\nexport const HINT = '先等等';")).toContain('copyText(HINT)'); });
  it('加载时就被别的表抄走一份', () => { expect(why("// @copy\nconst A = ['一'];\nexport const B = A.map((x) => x);")).toContain('不会跟着主题包变'); });
});
