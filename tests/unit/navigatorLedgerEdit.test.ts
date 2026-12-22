import { describe, expect, it } from 'vitest';
import type { LedgerAccount, LedgerAccountKind, LedgerEntry } from '@/types';
import {
  editLedgerDigest, editLedgerDraftLine, editLedgerFromAction, entryWhen, ledgerChange, ledgerChangeParts, ledgerEditDiff, ledgerEditKept,
  ledgerEditCue, ledgerEditProblem, ledgerEditReceipt, ledgerEditRows, ledgerEditStorePatch, ledgerRefsBlock, pickLedgerRefs,
} from '@/utils/navigatorLedgerEdit';
import { dayWord } from '@/utils/ledgerCalendar';

let n = 0;
const acc = (name: string, kind: LedgerAccountKind, extra: Partial<LedgerAccount> = {}): LedgerAccount => {
  n += 1;
  return { id: `a${n}`, name, kind, order: n, createdAt: new Date(2026, 0, 1), ...extra };
};
const TODAY = '2026-12-21'; // 周一
/** at = 记下来的时刻（'MM-DD HH:MM'） */
const entry = (at: string, p: Partial<LedgerEntry> & { amount: number }): LedgerEntry => {
  n += 1;
  const [md, hm] = at.split(' ');
  const [m, d] = md.split('-').map(Number);
  const [h, mi] = hm.split(':').map(Number);
  return { id: `e${n}`, direction: 'expense', type: 'food', currency: 'CNY', source: 'manual', date: `2026-${md}`, createdAt: new Date(2026, m - 1, d, h, mi), ...p };
};

const WECHAT = acc('微信', 'ewallet', { aliases: ['零钱'] });
const HUABEI = acc('花呗', 'credit');
const CMB = acc('招行储蓄卡', 'debit', { tail: '1234' });
const CREDIT = acc('招行信用卡', 'credit', { tail: '5678' });
const ALL = [WECHAT, HUABEI, CMB, CREDIT];
const SECRETS = ['微信', '零钱', '花呗', '招行', '1234', '5678'];
const leaks = (text: string) => SECRETS.filter(x => text.includes(x));

const LUNCH = entry('12-21 12:31', { amount: 28, note: '午饭', channel: '微信' });
const MOVIE = entry('12-20 21:10', { amount: 54, note: '电影', type: 'fun', channel: '微信' });
const TICKET = entry('12-18 19:00', { amount: 40, note: '电影票', type: 'fun', channel: '花呗' });
const REPAY = entry('12-19 09:00', { amount: 3000, direction: 'transfer', type: undefined, channel: '招行储蓄卡', toChannel: '招行信用卡' });
const PAY = entry('12-10 10:00', { amount: 9000, direction: 'income', type: undefined, incomeType: 'labor', category: '工资', channel: '招行储蓄卡' });
const OLD = entry('11-20 18:00', { amount: 399, note: '跑鞋', type: 'shopping', channel: '花呗' });
const ANCIENT = entry('08-01 18:00', { amount: 60, note: '跑步袜', type: 'shopping' });
const ADJUST = entry('12-21 13:00', { amount: 5, direction: 'adjust', type: undefined, channel: '微信' });
const BOOK = [OLD, PAY, TICKET, REPAY, MOVIE, LUNCH, ADJUST, ANCIENT];

describe('挑给分诊看的几笔', () => {
  it('L1 永远是最近记下的那一笔；对账不在里面', () => {
    const refs = pickLedgerRefs(BOOK, '刚才那笔其实是 32', TODAY);
    expect(refs[0]).toMatchObject({ ref: 'L1', entry: LUNCH });
    expect(refs.map(r => r.entry)).not.toContain(ADJUST);
    expect(refs.map(r => r.ref)).toEqual(refs.map((_, i) => `L${i + 1}`));
  });

  it('提到备注 / 类目 / 旧金额的，往回找两个月；更早的不找', () => {
    const has = (said: string) => pickLedgerRefs(BOOK, said, TODAY).map(r => r.entry);
    expect(has('上个月那双跑鞋记错了')).toContain(OLD);
    expect(has('那笔 399 记错了')).toContain(OLD);
    expect(has('购物那笔改一下')).toContain(OLD);
    expect(has('刚才那笔改一下')).not.toContain(OLD);
    expect(has('跑步袜记错了')).not.toContain(ANCIENT);
  });

  it('最多十笔', () => {
    const many = Array.from({ length: 40 }, (_, i) => entry(`12-21 ${String(8 + (i % 12)).padStart(2, '0')}:${String(i).padStart(2, '0')}`, { amount: i + 1, note: '咖啡' }));
    expect(pickLedgerRefs(many, '那杯咖啡改一下', TODAY)).toHaveLength(10);
  });

  it('写给模型的那段不带账户名；「不给看记录」时只说有这么一笔', () => {
    const refs = pickLedgerRefs(BOOK, '电影那笔改一下', TODAY);
    const text = ledgerRefsBlock(refs, { accounts: ALL, todayKey: TODAY });
    expect(text).toContain('- L1 今天 12:31 支出 餐饮 ¥28「午饭」');
    expect(text).toContain('还款 ¥3000');
    expect(leaks(text)).toEqual([]);
    const blind = ledgerRefsBlock(refs, { accounts: ALL, todayKey: TODAY, blind: true });
    expect(blind).toContain('L1');
    expect(blind).not.toMatch(/28|午饭|L2/);
    expect(ledgerRefsBlock([], { accounts: ALL, todayKey: TODAY })).toBe('');
  });
});

describe('分诊给的动作 → 草稿', () => {
  const refs = pickLedgerRefs(BOOK, '电影', TODAY);
  const refOf = (e: LedgerEntry) => refs.find(r => r.entry === e)!.ref;
  const make = (a: Record<string, unknown>) => editLedgerFromAction(a, { refs, accounts: ALL, todayKey: TODAY });

  it('一笔：金额 + 账户（账户在本机对）', () => {
    expect(make({ refs: ['L1'], amount: 32, channel: '花呗' })).toEqual({ kind: 'editLedger', entryId: LUNCH.id, title: '午饭', patch: { amount: 32, channel: '花呗' } });
    expect(make({ refs: 'l1', amount: '¥32' })).toMatchObject({ entryId: LUNCH.id, patch: { amount: 32 } });
    expect(make({ ref: 1, amount: 32 })).toMatchObject({ entryId: LUNCH.id });
  });

  it('编号不在清单里 → 不开卡；要改的和现在一样 → 不开卡', () => {
    expect(make({ refs: ['L99'], amount: 32 })).toBeUndefined();
    expect(make({ amount: 32 })).toBeUndefined();
    expect(make({ refs: ['L1'], amount: 28 })).toBeUndefined();
    expect(make({ refs: ['L1'] })).toBeUndefined();
  });

  it('两笔都像 → 列出来让他点；其中一笔已经是那个数了 → 就是另一笔', () => {
    const two = make({ refs: [refOf(MOVIE), refOf(TICKET)], amount: 45 });
    expect(two).toMatchObject({ entryId: '', candidates: [MOVIE.id, TICKET.id], patch: { amount: 45 } });
    expect(make({ refs: [refOf(MOVIE), refOf(TICKET)], amount: 40 })).toEqual({ kind: 'editLedger', entryId: MOVIE.id, title: '电影', patch: { amount: 40 } });
  });

  it('账户对不上：不改这一项，记下他说的是什么', () => {
    expect(make({ refs: ['L1'], amount: 32, channel: '交行卡' })).toMatchObject({ entryId: LUNCH.id, patch: { amount: 32 }, unknownAccount: '交行卡' });
    const only = make({ refs: ['L1'], channel: '交行卡' });
    expect(only).toMatchObject({ entryId: LUNCH.id, patch: {}, unknownAccount: '交行卡' });
  });

  it('日期只收靠谱的', () => {
    expect(make({ refs: ['L1'], date: '2026-12-20' })).toMatchObject({ patch: { date: '2026-12-20' } });
    expect(make({ refs: ['L1'], date: '2099-01-01' })).toBeUndefined();
  });
});

describe('真要改的是哪几项', () => {
  it('和现在一样的、这种账没有的，都去掉', () => {
    expect(ledgerEditDiff(LUNCH, { amount: 28, type: 'food', channel: '微信', date: TODAY, note: '午饭' })).toEqual({});
    expect(ledgerEditDiff(LUNCH, { toChannel: '花呗' })).toEqual({});
    expect(ledgerEditDiff(PAY, { type: 'food', amount: 9500 })).toEqual({ amount: 9500 });
    expect(ledgerEditDiff(ADJUST, { amount: 9 })).toEqual({});
    expect(ledgerEditDiff(entry('12-21 08:00', { amount: 10.1 }), { amount: 10.1 })).toEqual({});
  });

  it('转账两头改成同一个：不让改', () => {
    expect(ledgerEditProblem(REPAY, ledgerEditDiff(REPAY, { toChannel: '招行储蓄卡' }))).toContain('同一个账户');
    expect(ledgerEditProblem(REPAY, ledgerEditDiff(REPAY, { toChannel: '花呗' }))).toBeNull();
    expect(ledgerEditProblem(LUNCH, { channel: '花呗' })).toBeNull();
  });

  it('换了类目，原来那个细分一起清掉', () => {
    const snack = entry('12-21 22:00', { amount: 20, category: '夜宵' });
    const patch = ledgerEditStorePatch(snack, { type: 'fun' });
    expect(patch).toHaveProperty('category', undefined);
    expect(ledgerEditStorePatch(snack, { amount: 3 })).not.toHaveProperty('category');
    expect(ledgerEditRows(snack, { type: 'fun' }, TODAY, '¥')[0]).toMatchObject({ from: '餐饮 · 夜宵', to: '娱乐' });
  });

  it('卡上写旧 → 新，没动的念一遍', () => {
    const diff = ledgerEditDiff(LUNCH, { amount: 32, channel: '花呗' });
    expect(ledgerEditRows(LUNCH, diff, TODAY, '¥')).toEqual([
      { key: 'amount', label: '金额', from: '¥28', to: '¥32' },
      { key: 'channel', label: '账户', from: '微信', to: '花呗' },
    ]);
    expect(ledgerEditKept(LUNCH, diff, TODAY, '¥')).toBe('类别「餐饮」、日期「今天」不变');
    expect(ledgerEditKept(REPAY, { amount: 1 }, TODAY, '¥')).toBe('账户「招行储蓄卡 → 招行信用卡」、日期「前天」不变');
  });

  it('日子的写法', () => {
    expect(dayWord('2026-12-21', TODAY)).toBe('今天');
    expect(dayWord('2026-12-18', TODAY)).toBe('12/18 周五');
    expect(dayWord('2025-12-18', TODAY)).toBe('2025/12/18');
    expect(entryWhen(LUNCH, TODAY)).toBe('今天 12:31');
    // 补记的（记下来的那天不是账的那天）不写几点
    expect(entryWhen(entry('12-21 12:00', { amount: 1, date: '2026-12-20' }), TODAY)).toBe('昨天');
  });
});

describe('改完：改前值和回执', () => {
  const after: LedgerEntry = { ...LUNCH, amount: 32, channel: '花呗' };
  it('只记动了的几项；原来没有的存 null', () => {
    expect(ledgerChange(LUNCH, after)).toEqual({ before: { amount: 28, channel: '微信' }, after: { amount: 32, channel: '花呗' } });
    const bare = entry('12-21 08:00', { amount: 5 });
    expect(ledgerChange(bare, { ...bare, note: '豆浆' })).toEqual({ before: { note: null }, after: { note: '豆浆' } });
    expect(ledgerChange(LUNCH, { ...LUNCH })).toEqual({ before: {}, after: {} });
  });
  it('卡上带账户名，回执（会给模型看）不带', () => {
    const c = ledgerChange(LUNCH, after);
    expect(ledgerChangeParts(c, TODAY, '¥', true)).toEqual(['¥28 → ¥32', '微信 → 花呗']);
    const receipt = ledgerEditReceipt('午饭', c, TODAY);
    expect(receipt).toBe('已改记账「午饭」：¥28 → ¥32，账户换了。');
    expect(leaks(receipt)).toEqual([]);
  });
  it('在表单里改了方向 / 清了备注也说得出来', () => {
    const c = ledgerChange(LUNCH, { ...LUNCH, direction: 'income', type: undefined, incomeType: 'other', note: undefined });
    expect(ledgerChangeParts(c, TODAY, '¥', true)).toEqual(['支出 → 收入', '备注清掉了']);
  });
});

describe('给模型看的一句：不带账户名', () => {
  it('卡片实录 / 本轮开的卡', () => {
    const d = { kind: 'editLedger' as const, entryId: LUNCH.id, patch: { amount: 32, channel: '花呗' } };
    const texts = [...editLedgerDigest(d, LUNCH, ALL), editLedgerDraftLine(d, LUNCH, ALL, TODAY)];
    expect(texts[0]).toBe('「午饭」¥28：金额改成 ¥32、账户换一个');
    expect(texts[1]).toContain('确认后才改');
    expect(texts.flatMap(leaks)).toEqual([]);
    expect(editLedgerDigest(d, undefined, ALL)[0]).toContain('不在了');
    const which = { kind: 'editLedger' as const, entryId: '', candidates: ['a', 'b'], patch: { amount: 45 } };
    expect(editLedgerDraftLine(which, undefined, ALL, TODAY)).toContain('有 2 笔都像');
  });
});

describe('什么时候把「改账」接进分诊', () => {
  const cue = (t: string) => ledgerEditCue(t, BOOK, TODAY);
  it('要改账的说法都接得住', () => {
    for (const s of ['刚才那笔其实是 32', '记错了，应该是 45', '上一笔改成花呗', '不是 28 是 32', '午饭是用花呗付的', '把昨天的电影改到前天', '那笔多记了 10 块', '午饭改一下']) {
      expect(cue(s), s).toBe(true);
    }
  });
  it('普通记账、闲聊里的「其实」「不对」不触发', () => {
    for (const s of ['午饭 28', '今天好累啊', '打车花了 30', '帮我记一下早餐 15', '这个月花了多少', '其实我还挺喜欢下雨的', '不对，我说的是另一件事']) expect(cue(s), s).toBe(false);
  });
});
