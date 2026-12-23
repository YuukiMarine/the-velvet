/** 构建时的文案接入：显示用的包上，别的一个不碰 */
import { transformSync } from '@babel/core';
import { beforeAll, describe, expect, it } from 'vitest';
import copyPlugin from '../../scripts/copyPlugin';
import type { CopyHit } from '../../scripts/copyPlugin';
import { groupHits, scanCopy } from '../../scripts/copyScan';
import { TERMS } from '@/i18n/terms';
import { zhCN } from '@/i18n/zh-CN';

const run = (code: string): { out: string; hits: string[] } => {
  const hits: string[] = [];
  const r = transformSync(code, {
    filename: '/x/src/a.tsx', babelrc: false, configFile: false, retainLines: false, parserOpts: { plugins: ['typescript', 'jsx'] },
    generatorOpts: { jsescOption: { minimal: true } }, plugins: [[copyPlugin, { onHit: (h: CopyHit) => hits.push(h.source) }]],
  });
  return { out: r!.code!, hits };
};

describe('接上的', () => {
  it('写死的字、白名单属性', () => {
    const { out, hits } = run('const A = () => <button aria-label="关闭">再来一次</button>;');
    expect(hits.sort()).toEqual(['关闭', '再来一次'].sort());
    expect(out).toContain('import { __copy } from "@/i18n/source";');
    expect(out).toContain('aria-label={__copy("关闭")}');
  });
  it('一句话里夹着数字：整句当一条，占位符按先后编号', () => {
    expect(run('const A = ({ n }) => <p>还剩 {n} 天</p>;').hits).toEqual(['还剩 {0} 天']);
    expect(run('const A = ({ n }) => <p title={`共 ${n} 条`} />;').hits).toEqual(['共 {0} 条']);
  });
  it('每一句只记一次，不管里面套了几层', () => {
    expect(run("const A = ({ a, n }) => <div>共 <b>{a ? '很多' : `${n} 条`}</b>，<i>看看</i></div>;").hits.sort()).toEqual(['共 {0}，{1}', '很多', '{0} 条', '看看'].sort());
  });
  it('三元、&&、|| 里的每一句', () => {
    expect(run("const A = ({ a, b }) => <p>{a ? '开' : b && '关'}</p>;").hits.sort()).toEqual(['关', '开'].sort());
    expect(run("const A = ({ name }) => <p>{name || '未命名'}</p>;").hits).toEqual(['未命名']);
  });
  it('选项列表里直接写的 label / hint；value 和函数里的字不碰', () => {
    const { hits, out } = run("const A = ({ on }) => <Chips items={[{ value: '支出', label: '花出去的' }, ...(on ? [{ value: 'b', label: '收进来的', hint: '工资' }] : [])]} actions={[{ label: '改名', onClick: () => save({ title: '新名字' }) }]} />;");
    expect(hits.sort()).toEqual(['花出去的', '收进来的', '工资', '改名'].sort());
    expect(out).toContain("value: '支出'");
    expect(out).toContain("title: '新名字'");
  });
  it('组件参数里的缺省字；别处的解构缺省不碰', () => {
    const { out, hits } = run("const A = ({ title = '确认操作', onClose, id = '甲' }) => { const { label = '乙' } = onClose; return <p title={title}>{label}{id}</p>; };");
    expect(hits).toEqual(['确认操作']);
    expect(out).toContain('title = __copy("确认操作")');
  });
  it('手写的查找只记进清单，不再套一层；别的文件自己起的同名函数不算', () => {
    const { hits, out } = run("import { copyTable, copyText } from '@/i18n/core'; import { copyFill } from '@/i18n/source'; const T = copyTable({ a: { id: '甲', label: '标签' }, f: () => '不带参数', g: (n) => '带参数' }); const s = copyText(x ? '一句' : T.a.label); const u = copyFill('还有 {0} 天', n);");
    expect(hits.sort()).toEqual(['标签', '不带参数', '一句', '还有 {0} 天'].sort());
    expect(out).not.toContain('__copy');
    expect(run("async function copyText(s) {} copyText('复制的内容');").hits).toEqual([]);
  });
  it('折行和缩进按 React 的规则收掉', () => {
    expect(run('const A = () => <p>\n  第一行\n  第二行\n</p>;').hits).toEqual(['第一行 第二行']);
  });
});

describe('不碰的', () => {
  it('逻辑里的字符串、非显示属性、纯英文', () => {
    const { hits, out } = run("const KIND = '支出'; const A = ({ k, on }) => <p className=\"x\" data-kind=\"支出\" onClick={() => on('支出')}>{k === '支出' ? 1 : 2}OK</p>;");
    expect(hits).toEqual([]);
    expect(out).not.toContain('__copy');
  });
  it('变量里的内容：那可能是用户写的', () => {
    expect(run('const A = ({ note }) => <p title={note}>{note}</p>;').hits).toEqual([]);
  });
  it('自定义组件不合并子节点（它可能要数个数）', () => {
    expect(run('const A = ({ n }) => <Tabs>共 {n} 条</Tabs>;').hits).toEqual(['共 ', ' 条']);
  });
});

describe('全库', () => {
  let hits: CopyHit[] = [];
  beforeAll(() => { hits = scanCopy('src'); }, 60_000);
  it('接上了几千处，清单按文件去重', () => {
    expect(hits.length).toBeGreaterThan(5000);
    const g = groupHits(hits, 'test');
    expect(g.count).toBe(new Set(hits.map((h) => h.source)).size);
    for (const list of Object.values(g.files)) expect(new Set(list).size).toBe(list.length);
  });
  it('词表里的每个品牌词都还在界面上用着：改了用词要一起改 i18n/terms.ts', () => {
    const all = `${hits.map((h) => h.source).join('\n')}\n${Object.values(zhCN).join('\n')}`;
    // app.latin 没有中文，不走构建接入，由 latinName() 直接取
    const gone = Object.entries(TERMS).filter(([id, v]) => id !== 'app.latin' && !all.includes(v.zh) && !Object.values(zhCN).some((m) => m.includes(`{@${id}}`)));
    expect(gone.map(([id]) => id)).toEqual([]);
  });
});
