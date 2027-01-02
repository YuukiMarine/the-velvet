/**
 * 换装任务（第 51 批 b）：不碰界面、不发请求的那几样。
 * 最要紧的两条：模型写得再乱也弄不坏包；助手的聊天记录里只进一行进度，包和规范一个字都不进去。
 */
import { describe, expect, it } from 'vitest';
import { applyReply, bump, merge, ownId, readReply, slim, startFrom, svgUrl } from '@/tailor/draft';
import { tailorMessages, tailorSpec } from '@/tailor/spec';
import type { TailorJob } from '@/tailor/state';
import { validatePack } from '@/themepack/validate';
import { COLOR_ROLES, LAYOUT_SLOTS, NAV_ICON_IDS, PARTS } from '@/themepack/contract';
import type { ThemePack } from '@/themepack/contract';
import { TERMS } from '@/i18n/terms';
import { zhCN } from '@/i18n/zh-CN';
import { _triageProtocolForTest } from '@/utils/navigatorIntent';
import { DRESS_ACTION_PROTOCOL, DRESS_CUE_RE, DRESS_EXAMPLES, DRESS_RULE_PROTOCOL, dressContextLine, dressCue, dressDigest, dressDraftFromAction, dressDraftLine, dressTriageLine } from '@/utils/navigatorDress';

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M3 3h18"/></svg>';
const base = () => startFrom({ pack: null, base: 'neutral', accent: '#3b5bdb', author: '有里', fresh: true, seed: 'ab12c' }).raw;
const packOf = (raw: Record<string, unknown>): ThemePack => { const r = validatePack(raw, { messages: zhCN }); expect(r.errors).toEqual([]); return r.pack!; };

describe('改动怎么并进去', () => {
  it('一层层并，没写的不动，写 null 是去掉', () => {
    const a = { colors: { light: { stage: '#fff', ink: '#111' } }, parts: { card: { color: '#222' } } };
    expect(merge(a, { colors: { light: { ink: '#000' } }, parts: { card: null } })).toEqual({ colors: { light: { stage: '#fff', ink: '#000' } }, parts: {} });
    expect(a.colors.light.ink, '原来那份不能被改掉').toBe('#111');
  });
  it('原型链上的键不收', () => {
    const out = merge({}, JSON.parse('{"__proto__":{"polluted":1},"constructor":{"x":1},"name":"好"}') as Record<string, unknown>);
    expect(out).toEqual({ name: '好' });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
  it('版本号只动最后一位；读不懂的从头来', () => {
    expect([bump('1.0.0'), bump('2.3.9'), bump('乱'), bump(undefined)]).toEqual(['1.0.1', '2.3.10', '1.0.0', '1.0.0']);
  });
});

describe('模型回的话怎么读', () => {
  it('包在代码块里、前后有废话，都读得出来', () => {
    const r = readReply('好的：\n```json\n{"say":"换成暖色","ask":null,"change":{"shape":{"radius":4}},"draw":{}}\n```\n希望你喜欢');
    expect(r).toMatchObject({ say: '换成暖色', ask: null, change: { shape: { radius: 4 } } });
  });
  it('JSON 多了逗号要修的时候，图里的命名空间不能被当成注释砍掉', () => {
    const r = readReply(`{"say":"画了图标","change":{},"draw":{"icon.menu":${JSON.stringify(SVG)},},}`);
    expect(r!.draw['icon.menu']).toBe(SVG);
  });
  it('没写命名空间的补上；不认识的素材位、不是图的都不收', () => {
    const r = readReply(JSON.stringify({ say: '', change: {}, draw: { 'icon.menu': '<svg viewBox="0 0 24 24"><path d="M1 1"/></svg>', 'icon.别的': SVG, logo: 'logo.svg' } }))!;
    expect(Object.keys(r.draw)).toEqual(['icon.menu']);
    expect(r.draw['icon.menu']).toContain('xmlns="http://www.w3.org/2000/svg"');
  });
  it('图写进了 change.draw 里也收得到，不会当成不认识的字段', () => {
    const r = readReply(JSON.stringify({ say: '换了', ask: null, change: { shape: { radius: 4 }, draw: { 'icon.menu': SVG } } }))!;
    expect(r.change).toEqual({ shape: { radius: 4 } });
    expect(Object.keys(r.draw)).toEqual(['icon.menu']);
  });
  it('换字体只认自带那两款的名字；给模型看现在这份的时候也说得出是哪一款', () => {
    const r = readReply(JSON.stringify({ say: '', change: { fonts: { display: 'serif', numeral: 'Comic Sans', title: 'serif' }, assets: { fonts: { body: 'round', display: 'a.woff2' } } } }))!;
    expect(r.change).toEqual({ assets: { fonts: { display: 'serif', body: 'round' } } });
    const raw = applyReply(base(), r);
    expect(slim(raw)).toMatchObject({ assets: { fonts: { display: 'serif', body: 'round' } } });
    // 说了换回黑体
    expect(applyReply(raw, readReply(JSON.stringify({ say: '', change: { fonts: { body: null } } }))!)).toMatchObject({ assets: { fonts: { display: 'serif' } } });
  });
  it('把图写进 assets 里的照收，写文件名的丢掉，免得把原来的图冲了；写 null 是去掉', () => {
    const raw = applyReply(base(), readReply(JSON.stringify({ say: '', change: {}, draw: { logo: SVG, 'icon.menu': SVG } }))!);
    const r = readReply(JSON.stringify({ say: '', change: { assets: { images: { logo: 'new.png', 'icon.todos': SVG, 'icon.menu': null } } } }))!;
    const images = packOf(applyReply(raw, r)).assets.images;
    expect(Object.keys(images).sort()).toEqual(['icon.todos', 'logo']);
    expect(images.logo).toBe(svgUrl(SVG));
  });
  it('名字、版本、做法不归它管；一句都没写的算没读出来', () => {
    expect(readReply('{"say":"好","change":{"id":"velvet.x","version":"9.9.9","making":{"said":["假的"]},"name":"秋"}}')!.change).toEqual({ name: '秋' });
    expect(readReply('{"say":"好"}')).toBeNull();
    expect(readReply('抱歉，我做不到')).toBeNull();
  });
  it('它要问的时候：问句加几个现成的答案', () => {
    expect(readReply('{"say":"","ask":{"q":"标题要衬线还是黑体？","options":["衬线","黑体",3,"","你定"]},"change":{}}')!.ask).toEqual({ q: '标题要衬线还是黑体？', options: ['衬线', '黑体', '你定'] });
  });
});

describe('从哪儿改起', () => {
  const lantern = packOf({ ...base(), id: 'lin.lantern', name: '纸灯笼', author: '林' });
  it('别人的、官方的改成自己名下的，记下从哪份改来', () => {
    const { raw, origin } = startFrom({ pack: lantern, base: 'neutral', accent: '#000', author: '有里', fresh: false, seed: 'zz' });
    expect([raw.id, origin]).toEqual(['my.lantern-zz', '纸灯笼（林）']);
    expect(ownId('velvet.paper-lantern', 'zz')).toBe('my.paper-lantern-zz');
  });
  it('自己的接着用同一个 id', () => {
    expect(startFrom({ pack: { ...lantern, id: 'my.a', making: { from: '纸灯笼（林）', said: ['x'] } }, base: 'neutral', accent: '#000', author: '有里', fresh: false, seed: 'zz' })).toMatchObject({ raw: { id: 'my.a' }, origin: '纸灯笼（林）' });
  });
  it('没穿包：频道打底不带颜色，干净的那套给一份能用的；说了从头做就不管现在穿着什么', () => {
    expect(startFrom({ pack: null, base: 'blue', accent: '#000000', author: '我', fresh: false, seed: 'a' }).raw).toMatchObject({ extends: 'blue' });
    expect(startFrom({ pack: null, base: 'blue', accent: '#000000', author: '我', fresh: false, seed: 'a' }).raw).not.toHaveProperty('colors');
    packOf(startFrom({ pack: lantern, base: 'red', accent: '#3b5bdb', author: '我', fresh: true, seed: 'a' }).raw);
  });
});

describe('交给任务的那份说明', () => {
  it('规范里有的都写到了：加了东西这里跟着有', () => {
    const s = tailorSpec();
    for (const k of [...Object.keys(COLOR_ROLES), ...Object.keys(LAYOUT_SLOTS), ...Object.keys(PARTS), ...Object.keys(TERMS), ...NAV_ICON_IDS]) expect(s, k).toContain(k);
  });
  it('图和字体的内容不带，只说有没有；小图标带原文，改得动', () => {
    const raw = { ...base(), making: { said: ['x'] }, assets: { images: { logo: `data:image/png;base64,${'A'.repeat(5000)}`, 'icon.menu': svgUrl(SVG) }, fonts: { display: 'data:font/woff2;base64,AAAA' } } };
    expect(slim(raw)).toMatchObject({ assets: { images: { logo: '（有）', 'icon.menu': SVG }, fonts: { display: '（有）' } } });
    expect(slim(raw)).not.toHaveProperty('making');
  });
  it('一轮就两段：说明 + 现在这份和他说的。聊再久也不变长', () => {
    const m = tailorMessages({ raw: base(), said: Array.from({ length: 40 }, (_, i) => `第 ${i} 句`), now: '再亮一点', fresh: false });
    expect(m).toHaveLength(2);
    expect(String(m[1].content)).toContain('第 39 句');
    expect(String(m[1].content)).not.toContain('第 5 句');
  });
});

describe('助手这一侧', () => {
  const job = (p: Partial<TailorJob> = {}): TailorJob => ({
    id: 'card1', status: 'ready', startedAt: 0, touchedAt: 1000, lines: [], said: ['秋天的'], todo: [], raw: { secret: 'RAWPACK' }, pack: packOf(base()), draft: 2, turn: 2, origin: '', past: [], ask: null, got: 0, worn: 'no', flaws: [], ...p,
  });
  it('只看得到一行进度：包的内容、规范都不在里面', () => {
    for (const s of [dressContextLine(job(), 2000), dressTriageLine(job()), dressDigest({ kind: 'dress', text: '秋天的' }, 'card1', job())]) {
      expect(s).toContain('第 2 稿');
      expect(s.length).toBeLessThan(160);
      expect(s).not.toMatch(/RAWPACK|colors|svg|#[0-9a-f]{6}/i);
      expect(s).not.toContain('\n');
    }
  });
  it('做好半小时以后不再占着上下文；正做着、等他回答的一直在', () => {
    const late = 1000 + 31 * 60_000;
    expect(dressContextLine(job(), late)).toBe('');
    expect(dressContextLine(job({ status: 'writing' }), late)).not.toBe('');
    expect(dressContextLine(job({ status: 'asking', ask: { q: '衬线还是黑体？', options: [] } }), late)).toContain('衬线还是黑体？');
    expect(dressContextLine(null, late)).toBe('');
  });
  it('平常聊天不带这一种卡；说到界面、或者任务正等他回话才带', () => {
    expect(DRESS_CUE_RE.test('今天跑了五公里')).toBe(false);
    expect(dressCue('黑体吧', null, 2000)).toBe(false);
    expect(dressCue('黑体吧', job({ status: 'asking' }), 9e9)).toBe(true);
    expect(dressCue('帮我换一身秋天的', null, 2000)).toBe(true);
  });
  it('分诊协议：说到界面才多出这一种卡，平时一个字都不差', () => {
    const plain = _triageProtocolForTest(false), dress = _triageProtocolForTest(false, false, false, true);
    expect(plain).not.toContain('"dress"');
    expect(dress).toContain('"kind":"dress"');
    expect(dress.replace(`\n${DRESS_ACTION_PROTOCOL}`, '').replace(`${DRESS_RULE_PROTOCOL}\n`, '').replace(`\n${DRESS_EXAMPLES}`, '')).toBe(plain);
  });
  it('任务还活着就转话，不开新卡；说了从头来就是新的一份', () => {
    expect(dressDraftFromAction({ text: '夜里再亮一点' }, true)).toEqual({ kind: 'dress', text: '夜里再亮一点', relay: true });
    expect(dressDraftFromAction({ text: '重新做一份春天的', fresh: true }, true)).toEqual({ kind: 'dress', text: '重新做一份春天的', fresh: true });
    expect(dressDraftFromAction({ text: ' ' }, false)).toBeUndefined();
    expect(dressDraftLine({ kind: 'dress', text: 'x', relay: true })).toContain('不用他确认');
  });
});
