/** 构建时的文案接入：显示用的包上，别的一个不碰 */
import { transformSync } from '@babel/core';
import { beforeAll, describe, expect, it } from 'vitest';
import copyPlugin from '../../scripts/copyPlugin';
import type { CopyHit } from '../../scripts/copyPlugin';
import { groupHits, scanCopy } from '../../scripts/copyScan';
import { enSource } from '@/i18n/en.source';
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
  it('折行和缩进收掉：中文接中文不留空，挨着英文的照 React 的规则留一个', () => {
    expect(run('const A = () => <p>\n  第一句。\n  第二句\n</p>;').hits).toEqual(['第一句。第二句']);
    expect(run('const A = () => <p>\n  一行中文\n  used by\n  React 的\n</p>;').hits).toEqual(['一行中文 used by React 的']);
  });
});

describe('合成整句', () => {
  it('片段、只放子节点的自家组件、motion 标签，和原生标签一样合', () => {
    expect(run('const A = ({ n }) => <Fold title={<>总点数 {n}</>} />;').hits).toEqual(['总点数 {0}']);
    expect(run('const A = ({ n }) => <LkBtn>歇 {n} 分钟</LkBtn>;').hits).toEqual(['歇 {0} 分钟']);
    expect(run('const A = ({ n }) => <motion.p>还可 <b>{n}</b> 张</motion.p>;').hits).toEqual(['还可 {0} 张']);
  });
  it('译文调换顺序时，标签和里面的数一起走', () => {
    expect(run('const A = ({ n }) => <p>第 <b>{n}</b> 条</p>;').out).toContain('__copyNodes("第 {0} 条", <b>{n}</b>)');
  });
});

describe('英文大字', () => {
  it('界面上直接写的、写在 word / ghost 里的：接；小写的、单个字母、别的属性：不接', () => {
    expect(run('const A = () => <Sheet ghost="AWAKEN" word="STATUS" name="PERSONA"><b>MAX</b><i>ok</i><u>A</u></Sheet>;').hits.sort()).toEqual(['AWAKEN', 'MAX', 'STATUS']);
    expect(run("const A = ({ n }) => <p>RANK {n > 3 ? 'UP' : 'ok'}</p>;").hits.sort()).toEqual(['RANK {0}', 'UP']);
  });
  it('页头背后的大字（words）一行一个词；Lv 也算词；字体名不算', () => {
    expect(run("const A = ({ s, n }) => <><Ghost words={['ACTION', <i>SYSTEM</i>]} /><small>Lv</small><b>{`Lv ${n}`}</b><p style={{ p3: { fontFamily: '\"Noto Sans SC Black\", sans-serif' } }[s]}>x</p></>;").hits.sort()).toEqual(['ACTION', 'Lv', 'Lv {0}', 'SYSTEM']);
    expect(run("const A = ({ s }) => <p>{{ a: '\"Velvet Sans SC\", sans-serif' }[s]}</p>;").hits).toEqual([]);
  });
  it('变量里的英文多半是 id，不接', () => {
    expect(run("const A = ({ k }) => { const word = k === 'SHOP' ? 'SALE' : 'NONE'; return <p>{word}</p>; };").hits).toEqual([]);
  });
  it('样式和代码里的字一个不碰', () => {
    const { hits, out } = run("const A = ({ n }) => <><style>{'.a { color: RED } /* 说明 */'}</style><code>GET {n} 模型</code></>;");
    expect(hits).toEqual([]);
    expect(out).not.toContain('__copy');
  });
  it('常量表里只认 word / ghost / en 这几个字段，和整张都是英文字的小表', () => {
    const hits = run("import { copyTable } from '@/i18n/core'; const T = copyTable({ a: { id: 'SHOP', word: 'SALE', label: '卖' }, w: { x: 'LOW', y: 'HIGH' }, m: { x: 'LOW ONE', y: 3 } });").hits;
    expect(hits.sort()).toEqual(['HIGH', 'LOW', 'SALE', '卖'].sort());
  });
});

describe('顺着变量找', () => {
  it('只拿去显示的局部变量、文件里的小函数、当场执行的函数', () => {
    expect(run("const A = ({ n }) => { const say = n ? '有' : '没有'; return <p title={say}>{say}</p>; };").hits.sort()).toEqual(['有', '没有'].sort());
    expect(run("const label = (n) => (n ? `共 ${n} 条` : '空的'); const A = ({ n }) => <p>{label(n)}</p>;").hits.sort()).toEqual(['共 {0} 条', '空的'].sort());
    expect(run("const A = ({ n }) => <p>{(() => { if (n) return '好了'; return '还没'; })()}</p>;").hits.sort()).toEqual(['好了', '还没'].sort());
  });
  it('同一个变量还拿去比较：整个不碰，不然换了包逻辑就断了', () => {
    const { hits, out } = run("const A = ({ n }) => { const k = n ? '有' : '没有'; if (k === '有') save(k); return <p>{k}</p>; };");
    expect(hits).toEqual([]);
    expect(out).not.toContain('__copy');
  });
  it('报错、提示这类 setXxx 里的话', () => {
    expect(run("const A = () => { setErr('没连上'); setKind('支出'); showToast(`存了 ${1} 条`); return null; };").hits.sort()).toEqual(['存了 {0} 条', '没连上'].sort());
  });
  it('文件里的常量表：label 用的时候现取，别的在显示处查；id 不动', () => {
    const { out } = run("const TABS = [{ id: '甲', label: '全部' }]; const TIPS = ['先喝水']; const A = ({ i }) => <div>{TABS.map((t) => <b onClick={() => go(t.id)}>{t.label}</b>)}<p>{TIPS[i]}</p></div>;");
    expect(out).toMatch(/get label\(\) \{\s*return __copy\("全部"\);/);
    expect(out).toContain('__copyAny(TIPS[i])');
    expect(out).toContain("id: '甲'");
    expect(out).toContain('go(t.id)');
  });
});

describe('不碰的', () => {
  it('逻辑里的字符串、非显示属性、小写英文', () => {
    const { hits, out } = run("const KIND = '支出'; const A = ({ k, on }) => <p className=\"x\" data-kind=\"支出\" onClick={() => on('支出')}>{k === '支出' ? 1 : 2}ok</p>;");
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
    expect(hits.length).toBeGreaterThan(9000);
    const g = groupHits(hits, 'test');
    expect(g.count).toBe(new Set(hits.map((h) => h.source)).size);
    for (const list of Object.values(g.files)) expect(new Set(list).size).toBe(list.length);
  });
  it('不在界面文件里的句子也在清单上：系统提醒、记录里的话、报错、战斗、助手的回执', () => {
    const all = new Set(hits.map((h) => h.source));
    for (const s of ['今天是「{0}」的周日会议：给这周打个分，写一句下周目标。', '成就解锁: {0}', '逆流 {0} -1（连日无增长）', '亲密度到达 Lv.{0}', '{0}的指引', '知识大师', '魔术师']) expect([s, all.has(s)]).toEqual([s, true]);
  });
  it('英文按原句译的，每一句都还在源码里：改了中文原句，译文要跟着换键', () => {
    const all = new Set(hits.map((h) => h.source));
    expect(Object.keys(enSource).filter((s) => !all.has(s))).toEqual([]);
  });
  it('词表里的每个品牌词都还在界面上用着：改了用词要一起改 i18n/terms.ts', () => {
    const all = `${hits.map((h) => h.source).join('\n')}\n${Object.values(zhCN).join('\n')}`;
    // app.latin 没有中文，不走构建接入，由 latinName() 直接取
    const gone = Object.entries(TERMS).filter(([id, v]) => id !== 'app.latin' && !all.includes(v.zh) && !Object.values(zhCN).some((m) => m.includes(`{@${id}}`)));
    expect(gone.map(([id]) => id)).toEqual([]);
  });
});
