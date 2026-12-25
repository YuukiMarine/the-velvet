import { describe, expect, it } from 'vitest';
import type { Activity, AttributeId, LedgerEntry, NavigatorMessageRow, PeriodSummary, Todo, TodoCompletion } from '@/types';
import {
  activityKind, buildChatMd, buildJournalMd, buildLedgerCsv, buildRecordsCsv, buildSummariesMd, buildTodosCsv, csvCell, dayKey,
  exportFilename, inRange, ledgerKind, mdLines, rangeLabel, resolveRange, toCsv, todoStatus, type AttrNames, type ExportRange,
} from '@/utils/readableExport';

const TODAY = '2026-12-20';
const ALL: ExportRange = { id: 'all' };
// 用户改过名字的属性：表头 / 文案都要跟着走
const NAMES: AttrNames = { knowledge: '学识', guts: '胆量', dexterity: '灵巧', kindness: '温柔', charm: '魅力' };
const zero = { knowledge: 0, guts: 0, dexterity: 0, kindness: 0, charm: 0 };

/** 本地时间（测试不看时区） */
const at = (y: number, m: number, d: number, hh = 0, mm = 0): Date => new Date(y, m - 1, d, hh, mm);
let seq = 0;
const act = (date: Date, description: string, pts: Partial<Record<AttributeId, number>> = {}, over: Partial<Activity> = {}): Activity => ({
  id: `a${++seq}`, userId: 'u', date, description, method: 'local', pointsAwarded: { ...zero, ...pts }, ...over,
});

/** 够用的 CSV 解析（认引号、引号里的逗号 / 换行、两个引号）：拿来验证写出去的东西读得回来 */
function parseCsv(text: string): string[][] {
  const s = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i += 1; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\r' && s[i + 1] === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i += 1; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
/** 解析成「表头 → 值」的对象数组 */
const table = (text: string): Array<Record<string, string>> => {
  const [head, ...rest] = parseCsv(text);
  return rest.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
};

describe('时间范围', () => {
  it('今年 / 本月 / 上月：含两端', () => {
    expect(resolveRange('all', TODAY)).toEqual({ id: 'all' });
    expect(resolveRange('year', TODAY)).toEqual({ id: 'year', from: '2026-01-01', to: '2026-12-31' });
    expect(resolveRange('month', TODAY)).toEqual({ id: 'month', from: '2026-12-01', to: '2026-12-31' });
    expect(resolveRange('lastMonth', TODAY)).toEqual({ id: 'lastMonth', from: '2026-11-01', to: '2026-11-30' });
  });

  it('一月的上月是去年十二月；二月按当年的天数', () => {
    expect(resolveRange('lastMonth', '2027-01-05')).toEqual({ id: 'lastMonth', from: '2026-12-01', to: '2026-12-31' });
    expect(resolveRange('month', '2028-02-10').to).toBe('2028-02-29');
    expect(resolveRange('month', '2027-02-10').to).toBe('2027-02-28');
    expect(resolveRange('lastMonth', '2028-03-31')).toEqual({ id: 'lastMonth', from: '2028-02-01', to: '2028-02-29' });
  });

  it('自定义：填反了换过来；只填一头就只限那一头；乱填的不认', () => {
    expect(resolveRange('custom', TODAY, { from: '2026-03-31', to: '2026-01-01' })).toEqual({ id: 'custom', from: '2026-01-01', to: '2026-03-31' });
    expect(resolveRange('custom', TODAY, { from: '2026-06-01' })).toEqual({ id: 'custom', from: '2026-06-01', to: undefined });
    expect(resolveRange('custom', TODAY, { from: '去年', to: '' })).toEqual({ id: 'custom', from: undefined, to: undefined });
  });

  it('inRange：两端都算在内，没填的那头不设限', () => {
    const r = resolveRange('month', TODAY);
    expect(inRange('2026-12-01', r)).toBe(true);
    expect(inRange('2026-12-31', r)).toBe(true);
    expect(inRange('2026-11-30', r)).toBe(false);
    expect(inRange('2027-01-01', r)).toBe(false);
    expect(inRange('1999-01-01', ALL)).toBe(true);
    expect(inRange('2026-05-31', { id: 'custom', from: '2026-06-01' })).toBe(false);
    expect(inRange('2099-01-01', { id: 'custom', from: '2026-06-01' })).toBe(true);
  });

  it('给人看的说法 / 文件名里的写法', () => {
    expect(rangeLabel(ALL)).toBe('全部');
    expect(rangeLabel(resolveRange('year', TODAY))).toBe('2026 年');
    expect(rangeLabel(resolveRange('lastMonth', TODAY))).toBe('2026 年 11 月');
    expect(rangeLabel({ id: 'custom', from: '2026-01-01', to: '2026-03-31' })).toBe('2026-01-01 ~ 2026-03-31');
    expect(rangeLabel({ id: 'custom', from: '2026-01-01' })).toBe('2026-01-01 ~ 至今');
    expect(rangeLabel({ id: 'custom', to: '2026-03-31' })).toBe('最早 ~ 2026-03-31');
    // 自定义但两头都空 = 全部
    expect(rangeLabel({ id: 'custom' })).toBe('全部');

    expect(exportFilename('records', ALL, TODAY, 'csv')).toBe('the-velvet-records-all-2026-12-20.csv');
    expect(exportFilename('ledger', resolveRange('lastMonth', TODAY), TODAY, 'csv')).toBe('the-velvet-ledger-2026-11.csv');
    expect(exportFilename('journal', resolveRange('year', TODAY), TODAY, 'md')).toBe('the-velvet-journal-2026.md');
    expect(exportFilename('chat', { id: 'custom', from: '2026-01-01', to: '2026-03-31' }, TODAY, 'md')).toBe('the-velvet-chat-2026-01-01_2026-03-31.md');
    expect(exportFilename('chat', { id: 'custom', from: '2026-06-01' }, TODAY, 'md')).toBe('the-velvet-chat-2026-06-01_2026-12-20.md');
    // 文件名只有 ASCII
    expect(exportFilename('summaries', resolveRange('month', TODAY), TODAY, 'md')).toMatch(/^[\x21-\x7e]+$/);
  });

  it('dayKey 按本地日期', () => {
    expect(dayKey(at(2026, 1, 5, 23, 59))).toBe('2026-01-05');
    expect(dayKey(at(2026, 12, 31, 0, 0))).toBe('2026-12-31');
  });
});

describe('CSV 单元格', () => {
  it('数字原样写；空的写空；NaN 不写', () => {
    expect(csvCell(12)).toBe('12');
    expect(csvCell(-3.5)).toBe('-3.5');
    expect(csvCell(0)).toBe('0');
    expect(csvCell(Number.NaN)).toBe('');
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell('')).toBe('');
  });

  it('带逗号 / 引号 / 换行 / 首尾空白的包起来，引号写两遍', () => {
    expect(csvCell('买菜, 做饭')).toBe('"买菜, 做饭"');
    expect(csvCell('他说"好"')).toBe('"他说""好"""');
    expect(csvCell('第一行\n第二行')).toBe('"第一行\n第二行"');
    expect(csvCell(' 前面有空格')).toBe('" 前面有空格"');
    expect(csvCell('普通的一句话')).toBe('普通的一句话');
  });

  it('文本以 = + - @ 制表符开头的补单引号（表格软件会把它当公式）；数字不受影响', () => {
    expect(csvCell('=HYPERLINK("http://x","点我")')).toBe('"\'=HYPERLINK(""http://x"",""点我"")"');
    expect(csvCell('+1 今天早起')).toBe("'+1 今天早起");
    expect(csvCell('-5kg 达成')).toBe("'-5kg 达成");
    expect(csvCell('@某人 一起跑步')).toBe("'@某人 一起跑步");
    // 补了单引号之后开头不再是空白，不用再包引号
    expect(csvCell('\t缩进开头')).toBe("'\t缩进开头");
    expect(csvCell(-5)).toBe('-5');
    // 中间有这些符号的不动
    expect(csvCell('跑步 5km = 新纪录')).toBe('跑步 5km = 新纪录');
  });

  it('整份：带 BOM、CRLF、末尾有换行；读得回来', () => {
    const text = toCsv(['内容', '点数'], [['a,b', 1], ['他说"好"\n第二行', -2], ['', null]]);
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text.endsWith('\r\n')).toBe(true);
    expect(text.slice(1).split('\r\n')[0]).toBe('内容,点数');
    expect(parseCsv(text)).toEqual([['内容', '点数'], ['a,b', '1'], ['他说"好"\n第二行', '-2'], ['', '']]);
  });
});

describe('成长记录 CSV', () => {
  const acts = [
    act(at(2026, 12, 20, 21, 5), '晚上读了两章书', { knowledge: 2 }, { important: true, wishId: 'w1', weather: { icon: '☀️', temp: 11.6, text: '晴' } }),
    act(at(2026, 12, 20, 9, 30), '背单词 · 专注 25 分钟', { knowledge: 1 }, { trial: { id: 't', sec: 1500, plannedMin: 25, passed: true, mode: 'countdown', base: 1 } }),
    act(at(2026, 12, 19, 8, 0), '完成任务：晨跑', { guts: 2, dexterity: 1 }, { method: 'todo', levelUps: [{ attribute: 'guts', fromLevel: 2, toLevel: 3 }] }),
    act(at(2026, 11, 3, 0, 5), '胆量有三天没动了', { guts: -1 }, { category: 'countercurrent' }),
    act(at(2026, 11, 2, 12, 0), '上周去爬了山', { guts: 3 }, { backfilled: true }),
    act(at(2025, 12, 31, 23, 59), '去年的最后一条', { charm: 1 }),
    act(at(2026, 12, 18, 14, 0), '提前收工的一场 · 专注 12 分钟', {}, { trial: { id: 't2', sec: 740, plannedMin: 25, passed: false, mode: 'countdown', base: 0 } }),
  ];

  it('表头用现在的属性名；一条一行，从早到晚', () => {
    const f = buildRecordsCsv({ activities: acts, names: NAMES, range: ALL, today: TODAY, wishTitles: { w1: '读完一百本书' } });
    expect(f.filename).toBe('the-velvet-records-all-2026-12-20.csv');
    expect(f.mime).toBe('text/csv;charset=utf-8');
    expect(f.count).toBe(7);
    const rows = parseCsv(f.text);
    expect(rows[0]).toEqual(['日期', '时间', '星期', '内容', '类型', '方式', '学识', '胆量', '灵巧', '温柔', '魅力', '合计', '重要', '补记', '专注分钟', '试炼', '升级', '愿望', '天气']);
    expect(rows.slice(1).map((r) => `${r[0]} ${r[1]}`)).toEqual([
      '2025-12-31 23:59', '2026-11-02 12:00', '2026-11-03 00:05', '2026-12-18 14:00', '2026-12-19 08:00', '2026-12-20 09:30', '2026-12-20 21:05',
    ]);
  });

  it('每一列写对：加点 / 合计 / 标记 / 试炼 / 升级 / 愿望 / 天气', () => {
    const t = table(buildRecordsCsv({ activities: acts, names: NAMES, range: ALL, today: TODAY, wishTitles: { w1: '读完一百本书' } }).text);
    const by = (desc: string) => t.find((r) => r['内容'].includes(desc))!;

    expect(by('晚上读了')).toMatchObject({ 星期: '周日', 类型: '记录', 方式: '手动', 学识: '2', 胆量: '0', 合计: '2', 重要: '是', 补记: '', 愿望: '读完一百本书', 天气: '晴 12°' });
    expect(by('背单词')).toMatchObject({ 类型: '试炼', 专注分钟: '25', 试炼: '通过', 学识: '1' });
    expect(by('提前收工')).toMatchObject({ 类型: '试炼', 专注分钟: '12', 试炼: '提前收工', 合计: '0' });
    expect(by('晨跑')).toMatchObject({ 方式: '任务', 胆量: '2', 灵巧: '1', 合计: '3', 升级: '胆量 Lv.2→3' });
    // 系统事件也在里面，类型列分得开；负数就是负数
    expect(by('三天没动')).toMatchObject({ 类型: '逆流', 胆量: '-1', 合计: '-1' });
    expect(by('爬了山')).toMatchObject({ 补记: '是' });
  });

  it('范围按本地日期筛；日期读不出来的略过', () => {
    const broken = { ...act(at(2026, 12, 1), '坏日期'), date: new Date('not a date') } as Activity;
    const fromBackup = { ...act(at(2026, 12, 2), '日期是字符串'), date: at(2026, 12, 2, 10, 0).toISOString() as unknown as Date };
    const f = buildRecordsCsv({ activities: [...acts, broken, fromBackup], names: NAMES, range: resolveRange('month', TODAY), today: TODAY });
    expect(f.filename).toBe('the-velvet-records-2026-12.csv');
    expect(table(f.text).map((r) => r['内容'])).toEqual(['日期是字符串', '提前收工的一场 · 专注 12 分钟', '完成任务：晨跑', '背单词 · 专注 25 分钟', '晚上读了两章书']);
    expect(buildRecordsCsv({ activities: acts, names: NAMES, range: resolveRange('year', '2024-06-01'), today: '2024-06-01' }).count).toBe(0);
  });

  it('activityKind：每一种系统事件都有名字', () => {
    const cats: Array<NonNullable<Activity['category']>> = [
      'skill_unlock', 'achievement_unlock', 'level_up', 'weekly_goal', 'countercurrent', 'trial_fine', 'shadow_defeat', 'confidant',
      'calling_card_clear', 'ledger', 'terminal_clear', 'bigdeal_step', 'bigdeal_clear', 'wish_fulfilled', 'return',
    ];
    for (const c of cats) expect(activityKind(act(at(2026, 1, 1), 'x', {}, { category: c }))).not.toBe('记录');
    expect(new Set(cats.map((c) => activityKind(act(at(2026, 1, 1), 'x', {}, { category: c })))).size).toBe(cats.length);
  });
});

describe('任务清单 CSV', () => {
  const todo = (id: string, title: string, over: Partial<Todo> = {}): Todo => ({
    id, title, attribute: 'knowledge', points: 2, frequency: 'single', isActive: true, createdAt: at(2026, 12, 1, 9, 0), ...over,
  });
  const todos: Todo[] = [
    todo('t3', '写完年终总结', { createdAt: at(2026, 12, 10), deadline: '2026-12-31', deadlineTime: '18:00', important: true }),
    todo('t1', '背单词', { repeatDaily: true, createdAt: at(2026, 11, 1), wishId: 'w1' }),
    todo('t2', '喝八杯水', { frequency: 'count', targetCount: 8, repeatDaily: true, attribute: 'kindness', points: 1, extraBoosts: [{ attribute: 'charm', points: 1 }], createdAt: at(2026, 11, 2) }),
    todo('t4', '读完三本书', { frequency: 'count', targetCount: 3, isLongTerm: true, createdAt: at(2026, 11, 3) }),
    todo('t5', '周末去爬山', { weekdays: [6, 0], createdAt: at(2026, 11, 4) }),
    todo('t6', '明年再说', { startDate: '2027-01-01', createdAt: at(2026, 11, 5) }),
    todo('t7', '做完了的', { isActive: false, completedAt: at(2026, 11, 20, 8, 0), archivedAt: at(2026, 11, 20, 8, 0), createdAt: at(2026, 11, 6) }),
    todo('t8', '放弃了的', { isActive: false, archivedAt: at(2026, 11, 21), createdAt: at(2026, 11, 7) }),
    todo('t9', '搬家', {
      isBigDeal: true, createdAt: at(2026, 11, 8),
      steps: [{ id: 's1', title: '找房', done: true, source: 'manual' }, { id: 's2', title: '打包', source: 'manual' }, { id: 's3', title: '搬', source: 'ai' }],
    }),
    todo('t10', '考完驾照', { isBigDeal: true, isActive: false, clearedActivityId: 'a-x', completedAt: at(2026, 10, 1), createdAt: at(2026, 6, 1), steps: [{ id: 's1', title: '科一', done: true, source: 'manual' }] }),
  ];
  const completions: TodoCompletion[] = [
    { id: 'c1', todoId: 't1', date: '2026-12-18', count: 1 },
    { id: 'c2', todoId: 't1', date: '2026-12-20', count: 1 },
    { id: 'c3', todoId: 't1', date: '2026-12-19', count: 0 },   // 取消打卡留下的 0：不算
    { id: 'c4', todoId: 't2', date: '2026-12-20', count: 5 },
    { id: 'c5', todoId: 't2', date: '2026-12-19', count: 8 },
  ];
  const f = buildTodosCsv({ todos, completions, names: NAMES, today: TODAY, wishTitles: { w1: '英语过六级' } });
  const t = table(f.text);
  const by = (title: string) => t.find((r) => r['任务'] === title)!;

  it('一条任务一行，按创建时间排；文件名只带导出那天', () => {
    expect(f.filename).toBe('the-velvet-todos-2026-12-20.csv');
    expect(f.count).toBe(10);
    expect(t.map((r) => r['任务'])).toEqual(['考完驾照', '背单词', '喝八杯水', '读完三本书', '周末去爬山', '明年再说', '做完了的', '放弃了的', '搬家', '写完年终总结']);
  });

  it('状态：进行中 / 未开始 / 已完成 / 已归档 / 已收官', () => {
    expect(by('背单词')['状态']).toBe('进行中');
    expect(by('明年再说')['状态']).toBe('未开始');
    expect(by('做完了的')).toMatchObject({ 状态: '已完成', 完成日期: '2026-11-20', 归档日期: '2026-11-20' });
    expect(by('放弃了的')).toMatchObject({ 状态: '已归档', 完成日期: '', 归档日期: '2026-11-21' });
    expect(by('考完驾照')).toMatchObject({ 状态: '已收官', 类型: '大事', 步骤: '1 步做完 1 步' });
    expect(todoStatus(todo('x', '到今天开始的', { startDate: TODAY }), TODAY)).toBe('进行中');
  });

  it('类型 / 属性 / 加成 / 目标 / 星期 / 截止 / 步骤', () => {
    expect(by('背单词')).toMatchObject({ 类型: '单次 · 每日重复', 属性: '学识', 点数: '2', 目标次数: '', 愿望: '英语过六级' });
    expect(by('喝八杯水')).toMatchObject({ 类型: '多次 · 每日重复', 属性: '温柔', 额外加成: '魅力 +1', 目标次数: '8' });
    expect(by('读完三本书')).toMatchObject({ 类型: '长期', 目标次数: '3' });
    expect(table(buildTodosCsv({ todos: [todo('s', '多走走', { stepGoal: 8000, repeatDaily: true })], completions: [], names: NAMES, today: TODAY }).text)[0]).toMatchObject({ 类型: '走到 8000 步 · 每日重复', 目标次数: '' });
    expect(by('周末去爬山')['每周哪几天']).toBe('周日 周六');
    expect(by('写完年终总结')).toMatchObject({ 截止: '2026-12-31 18:00', 重要: '是', 创建日期: '2026-12-10' });
    expect(by('搬家')).toMatchObject({ 类型: '大事', 步骤: '3 步做完 1 步' });
  });

  it('打卡汇总：累计次数、完成过的天数、最近一次；0 次的行不算', () => {
    expect(by('背单词')).toMatchObject({ 累计完成次数: '2', 完成过的天数: '2', 最近一次完成: '2026-12-20' });
    expect(by('喝八杯水')).toMatchObject({ 累计完成次数: '13', 完成过的天数: '2', 最近一次完成: '2026-12-20' });
    expect(by('周末去爬山')).toMatchObject({ 累计完成次数: '0', 完成过的天数: '0', 最近一次完成: '' });
  });
});

describe('记账流水 CSV', () => {
  let n = 0;
  const entry = (date: string, direction: LedgerEntry['direction'], amount: number, over: Partial<LedgerEntry> = {}): LedgerEntry => ({
    id: `e${++n}`, direction, amount, currency: 'CNY', date, source: 'manual', createdAt: at(2026, 12, 20, 10, n), ...over,
  });
  const entries: LedgerEntry[] = [
    entry('2026-12-20', 'expense', 35.5, { type: 'food', category: '午饭', channel: '微信', note: '和同事, 吃面', evalWorth: 'worth' }),
    entry('2026-12-20', 'expense', 0.1 + 0.2, { type: 'transport', channel: '支付宝' }),
    entry('2026-12-19', 'income', 12000, { incomeType: 'labor', category: '工资', channel: '招行储蓄卡', source: 'ai' }),
    entry('2026-12-19', 'expense', 99, { refund: true, type: 'shopping', channel: '信用卡', note: '退货' }),
    entry('2026-12-18', 'transfer', 3000, { channel: '招行储蓄卡', toChannel: '信用卡', note: '还信用卡' }),
    entry('2026-12-17', 'adjust', -20, { channel: '现金', balanceAfter: 180 }),
    entry('2026-12-01', 'adjust', 500, { channel: '现金', adjustKind: 'initial', balanceAfter: 500 }),
    entry('2026-11-30', 'expense', 60, { type: 'study', channel: '微信', evalWorth: 'notWorth' }),
    entry('2026-11-30', 'income', 8, { channel: '微信' }),
  ];

  it('一笔一行，按日期再按记入时间排；范围按账面日期', () => {
    const f = buildLedgerCsv({ entries, range: resolveRange('month', TODAY), today: TODAY });
    expect(f.filename).toBe('the-velvet-ledger-2026-12.csv');
    expect(f.count).toBe(7);
    const rows = parseCsv(f.text);
    expect(rows[0]).toEqual(['日期', '类型', '金额', '收支', '币种', '分类', '细类', '账户', '转入账户', '备注', '值不值', '对账后余额', '记入方式', '记入时间']);
    expect(rows.slice(1).map((r) => `${r[0]} ${r[1]}`)).toEqual([
      '2026-12-01 期初余额', '2026-12-17 对账', '2026-12-18 转账', '2026-12-19 收入', '2026-12-19 退款', '2026-12-20 支出', '2026-12-20 支出',
    ]);
    expect(buildLedgerCsv({ entries, range: ALL, today: TODAY }).count).toBe(9);
  });

  it('类型 / 分类 / 账户 / 备注 / 值不值 / 余额', () => {
    const t = table(buildLedgerCsv({ entries, range: ALL, today: TODAY }).text);
    expect(t.find((r) => r['细类'] === '午饭')).toMatchObject({ 类型: '支出', 金额: '35.5', 收支: '-35.5', 币种: 'CNY', 分类: '餐饮', 账户: '微信', 备注: '和同事, 吃面', 值不值: '值', 记入方式: '手动' });
    // 浮点误差抹到分
    expect(t.find((r) => r['分类'] === '交通')).toMatchObject({ 金额: '0.3', 收支: '-0.3' });
    expect(t.find((r) => r['类型'] === '收入' && r['细类'] === '工资')).toMatchObject({ 金额: '12000', 收支: '12000', 分类: '劳动所得', 记入方式: '助手 / 识别' });
    expect(t.find((r) => r['类型'] === '收入' && r['金额'] === '8')!['分类']).toBe('其它收入');
    expect(t.find((r) => r['类型'] === '退款')).toMatchObject({ 金额: '99', 收支: '99', 分类: '购物', 备注: '退货' });
    expect(t.find((r) => r['类型'] === '转账')).toMatchObject({ 金额: '3000', 收支: '', 账户: '招行储蓄卡', 转入账户: '信用卡', 分类: '' });
    expect(t.find((r) => r['类型'] === '对账')).toMatchObject({ 金额: '-20', 收支: '', 对账后余额: '180' });
    expect(t.find((r) => r['类型'] === '期初余额')).toMatchObject({ 金额: '500', 收支: '', 对账后余额: '500' });
    expect(t.find((r) => r['分类'] === '提升')!['值不值']).toBe('不值');
    expect(t.every((r) => /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(r['记入时间']))).toBe(true);
  });

  it('「收支」一列求和就是结余：转账 / 对账 / 期初不算', () => {
    const t = table(buildLedgerCsv({ entries, range: resolveRange('month', TODAY), today: TODAY }).text);
    const net = t.reduce((sum, r) => sum + (r['收支'] === '' ? 0 : Number(r['收支'])), 0);
    expect(Math.round(net * 100) / 100).toBe(12000 + 99 - 35.5 - 0.3);
  });

  it('ledgerKind', () => {
    expect(ledgerKind(entry('2026-12-20', 'expense', 1))).toBe('支出');
    expect(ledgerKind(entry('2026-12-20', 'expense', 1, { refund: true }))).toBe('退款');
    expect(ledgerKind(entry('2026-12-20', 'adjust', 1, { adjustKind: 'reconcile' }))).toBe('对账');
  });
});

describe('Markdown 多行文本', () => {
  it('段内换行 = 硬换行，空行分段，续行按缩进走；首尾空行去掉', () => {
    expect(mdLines('一行', '  ')).toBe('一行');
    expect(mdLines('第一行\n第二行', '  ')).toBe('第一行  \n  第二行');
    expect(mdLines('\n\n第一段\n\n\n第二段\n', '  ')).toBe('第一段\n\n  第二段');
    expect(mdLines('甲\r\n乙\n\n丙', '> ')).toBe('甲  \n> 乙\n>\n> 丙');
    expect(mdLines('甲  \n乙', '')).toBe('甲  \n乙');
    expect(mdLines('   \n  ', '')).toBe('');
  });

  it('行首的 # 和 > 照字面留着（补反斜杠），不变成标题 / 引用；别处的不动', () => {
    expect(mdLines('# 不是标题\n> 不是引用\n  ## 缩进的也一样', '')).toBe('\\# 不是标题  \n\\> 不是引用  \n  \\## 缩进的也一样');
    expect(mdLines('C# 和 a > b', '')).toBe('C# 和 a > b');
  });
});

describe('成长档案 Markdown', () => {
  const acts = [
    act(at(2026, 11, 30, 22, 10), '十一月的最后一条', { charm: 1 }),
    act(at(2026, 12, 19, 8, 0), '完成任务：晨跑', { guts: 2, dexterity: 1 }, { method: 'todo', levelUps: [{ attribute: 'guts', fromLevel: 2, toLevel: 3 }] }),
    act(at(2026, 12, 20, 9, 30), '背单词 · 专注 25 分钟', { knowledge: 1 }, { trial: { id: 't', sec: 1500, plannedMin: 25, passed: true, mode: 'countdown', base: 1 } }),
    act(at(2026, 12, 20, 14, 0), '写论文 · 专注 12 分钟', {}, { trial: { id: 't2', sec: 720, plannedMin: 45, passed: false, mode: 'countdown', base: 0 } }),
    act(at(2026, 12, 20, 21, 5), '晚上读了两章书\n顺手做了笔记', { knowledge: 2 }, { important: true }),
    act(at(2026, 12, 20, 0, 5), '胆量有三天没动了', { guts: -1 }, { category: 'countercurrent' }),
    act(at(2026, 12, 18, 12, 0), '上周去爬了山', { guts: 3 }, { backfilled: true }),
    act(at(2025, 6, 1, 12, 0), '去年的', { charm: 5 }),
  ];
  const attrs = [
    { id: 'knowledge' as AttributeId, name: '学识', level: 4, points: 230, title: '博闻' },
    { id: 'guts' as AttributeId, name: '胆量', level: 2, points: 40 },
  ];
  const f = buildJournalMd({ activities: acts, names: NAMES, range: resolveRange('year', TODAY), today: TODAY, userName: '阿澈', attrs });
  const lines = f.text.split('\n');

  it('开头：谁、哪天导出、什么范围；属性面板一张表', () => {
    expect(f.filename).toBe('the-velvet-journal-2026.md');
    expect(f.mime).toBe('text/markdown;charset=utf-8');
    expect(f.count).toBe(7);
    expect(lines[0]).toBe('# 成长档案');
    expect(f.text).toContain('> 阿澈 · 靛蓝色房间 · The Velvet · 导出于 2026-12-20  \n> 范围：2026 年');
    expect(f.text).toContain('## 现在的我\n\n| 属性 | 等级 | 累计点数 |\n| --- | --- | --- |\n| 学识 | Lv.4 博闻 | 230 |\n| 胆量 | Lv.2 | 40 |');
  });

  it('这段时间的小结：自己记的 / 有记录的日子 / 各项净变化 / 试炼', () => {
    expect(f.text).toContain('- 一共 7 条，其中自己记下的 6 条；有记录的日子 4 天');
    // 胆量：+2 +3 -1 = +4（系统扣的也算进净变化）
    expect(f.text).toContain('- 各项变化：学识 +3 · 胆量 +4 · 灵巧 +1 · 魅力 +1');
    expect(f.text).toContain('- 逆境试炼：2 场，通过 1 场，一共专注 37 分钟');
  });

  it('按月、按天、从早到晚；月标题下有这个月的小计', () => {
    const heads = lines.filter((l) => /^#{2,3} /.test(l));
    expect(heads).toEqual([
      '## 现在的我', '## 这段时间',
      '## 2026 年 11 月', '### 11 月 30 日 周一',
      '## 2026 年 12 月', '### 12 月 18 日 周五', '### 12 月 19 日 周六', '### 12 月 20 日 周日',
    ]);
    // 上一个月的最后一条和下一个月的标题之间空一行
    expect(f.text).toContain('## 2026 年 11 月\n\n1 条 · 魅力 +1\n\n### 11 月 30 日 周一\n\n- **22:10** 十一月的最后一条 — 魅力 +1\n\n## 2026 年 12 月\n');
    expect(f.text).toContain('## 2026 年 12 月\n\n6 条 · 学识 +3 · 胆量 +4 · 灵巧 +1\n');
    const day = f.text.slice(f.text.indexOf('### 12 月 20 日'));
    expect(day.split('\n').filter((l) => l.startsWith('- ')).map((l) => l.slice(0, 11))).toEqual(['- **00:05**', '- **09:30**', '- **14:00**', '- **21:05**']);
  });

  it('一条记录一行：标记、加点、星标、补记、多行、升级', () => {
    expect(f.text).toContain('- **00:05** 〔逆流〕胆量有三天没动了 — 胆量 -1');
    expect(f.text).toContain('- **09:30** 〔试炼 · 通过〕背单词 · 专注 25 分钟 — 学识 +1');
    // 没出点的不带破折号
    expect(f.text).toContain('- **14:00** 〔试炼 · 提前收工〕写论文 · 专注 12 分钟\n');
    expect(f.text).toContain('- **21:05** 晚上读了两章书  \n  顺手做了笔记 — 学识 +2 ★');
    expect(f.text).toContain('- **12:00** 上周去爬了山 — 胆量 +3（补记）');
    expect(f.text).toContain('- **08:00** 完成任务：晨跑 — 胆量 +2 · 灵巧 +1\n  - ↑ 胆量 升到 Lv.3');
  });

  it('范围里什么都没有：说一句，不留空标题', () => {
    const empty = buildJournalMd({ activities: acts, names: NAMES, range: resolveRange('year', '2024-01-01'), today: TODAY });
    expect(empty.count).toBe(0);
    expect(empty.text).toContain('这个范围里还没有记录。');
    expect(empty.text).not.toContain('## 现在的我');
    expect(empty.text.split('\n').filter((l) => l.startsWith('## '))).toEqual(['## 这段时间']);
    expect(empty.text.endsWith('\n')).toBe(true);
    expect(empty.text).not.toMatch(/\n{3,}/);
  });
});

describe('成长总结 Markdown', () => {
  const sum = (id: string, period: PeriodSummary['period'], startDate: string, endDate: string, label: string, content: string, over: Partial<PeriodSummary> = {}): PeriodSummary => ({
    id, period, startDate, endDate, label, content, promptPresetId: 'p', promptPresetName: '伊戈尔', totalPoints: 34, attributePoints: {}, activityCount: 12,
    createdAt: at(2026, 12, 20), ...over,
  });
  const list = [
    sum('m12', 'month', '2026-12-01', '2026-12-31', '2026年12月', '# 这个月\n\n稳。\n\n## 细看\n\n- 一\n- 二'),
    sum('w51', 'week', '2026-12-14', '2026-12-20', '2026年第51周', '这一周不错。', {
      followUp: { question: '下周怎么排？', answer: '先睡好。', createdAt: at(2026, 12, 20, 10, 0) },
      followUps: [
        { question: '下周怎么排？', answer: '先睡好。', createdAt: at(2026, 12, 20, 10, 0) },
        { question: '还有呢？', answer: '## 两件事\n\n少熬夜。', createdAt: at(2026, 12, 20, 10, 5) },
      ],
    }),
    sum('w49', 'week', '2026-11-30', '2026-12-06', '2026年第49周', '跨月的一周。', { totalPoints: -3, promptPresetName: '' }),
    sum('y', 'year', '2026-01-01', '2026-12-31', '2026年', '一年。'),
    sum('old', 'week', '2025-12-01', '2025-12-07', '2025年第49周', '去年的。', { followUp: { question: '只有老字段', answer: '也要带上', createdAt: at(2025, 12, 8) } }),
  ];

  it('按开始日期排，同一天开始的先周后月后年；范围按有没有交集', () => {
    const all = buildSummariesMd({ summaries: list, range: ALL, today: TODAY });
    expect(all.count).toBe(5);
    expect(all.text.split('\n').filter((l) => l.startsWith('## '))).toEqual(['## 2025年第49周', '## 2026年', '## 2026年第49周', '## 2026年12月', '## 2026年第51周']);
    // 十二月：跨月的那一周和全年的也算
    const dec = buildSummariesMd({ summaries: list, range: resolveRange('month', TODAY), today: TODAY });
    expect(dec.filename).toBe('the-velvet-summaries-2026-12.md');
    expect(dec.count).toBe(4);
    expect(dec.text).not.toContain('2025年第49周');
    const nov = buildSummariesMd({ summaries: list, range: resolveRange('lastMonth', TODAY), today: TODAY });
    expect(nov.text.split('\n').filter((l) => l.startsWith('## '))).toEqual(['## 2026年', '## 2026年第49周']);
  });

  it('每一篇：一行说明 + 正文（里面的标题降两级）+ 追问', () => {
    const f = buildSummariesMd({ summaries: list, range: ALL, today: TODAY });
    expect(f.text).toContain('> 范围：全部 · 共 5 篇');
    expect(f.text).toContain('## 2026年12月\n\n*2026-12-01 ~ 2026-12-31 · 月总结 · 记录 12 条 · 共 +34 点 · 执笔：伊戈尔*\n\n### 这个月\n\n稳。\n\n#### 细看\n\n- 一\n- 二\n\n---');
    expect(f.text).toContain('*2026-11-30 ~ 2026-12-06 · 周总结 · 记录 12 条 · 共 -3 点*');
    // 老的单个追问和新的列表合起来，不重复
    const week = f.text.slice(f.text.indexOf('## 2026年第51周'));
    expect(week.match(/\*\*追问\*\*/g)?.length).toBe(2);
    expect(week).toContain('**追问**：下周怎么排？\n\n先睡好。\n\n**追问**：还有呢？\n\n#### 两件事\n\n少熬夜。');
    expect(f.text).toContain('**追问**：只有老字段\n\n也要带上');
  });

  it('没有总结：说一句', () => {
    const f = buildSummariesMd({ summaries: [], range: ALL, today: TODAY });
    expect(f.count).toBe(0);
    expect(f.text).toContain('这个范围里还没有总结。');
  });
});

describe('和助手的对话 Markdown', () => {
  const T = at(2026, 12, 20, 10, 25).getTime();
  const MIN = 60_000;
  let k = 0;
  const msg = (role: NavigatorMessageRow['role'], offsetMin: number, text: string | undefined, over: Partial<NavigatorMessageRow> = {}): NavigatorMessageRow => ({
    id: `m${++k}`, sessionId: 's1', role, text, createdAt: T + offsetMin * MIN + k, ...over,
  });
  const base = {
    sessionPreset: { s1: 'cat', s2: 'bear' }, presetNames: { cat: '黑猫', bear: '小熊' }, userName: '阿澈', today: TODAY,
    describeCard: (m: NavigatorMessageRow) => (m.draftJson ? ['开一场试炼', '「写论文」', '试炼 45 分钟 · 记在学识'] : ['卡片']),
  };

  it('按天排；谁在说话标在前面；同一个人连着说不重复标，隔了五分钟再标一次', () => {
    const f = buildChatMd({
      ...base, range: ALL,
      messages: [
        msg('user', 0, '早'),
        msg('user', 1, '今天想把论文写完'),
        msg('cat', 1, '那就先开一场。'),
        msg('user', 30, '写完了一半'),
        msg('user', 24 * 60, '第二天的话'),
      ],
    });
    expect(f.filename).toBe('the-velvet-chat-all-2026-12-20.md');
    expect(f.count).toBe(5);
    expect(f.text.startsWith('# 和黑猫的对话\n')).toBe(true);
    expect(f.text).toContain('> 范围：全部 · 共 5 条');
    expect(f.text).toContain('## 2026 年 12 月 20 日 周日\n\n**阿澈** · 10:25\n\n早\n\n今天想把论文写完\n\n**黑猫** · 10:26\n\n那就先开一场。\n\n**阿澈** · 10:55\n\n写完了一半\n\n## 2026 年 12 月 21 日 周一\n\n**阿澈** · 10:25\n\n第二天的话\n');
  });

  it('助手一条回复切出来的几泡按当时的标点接回一段；没有记录的老消息补句读', () => {
    const f = buildChatMd({
      ...base, range: ALL,
      messages: [
        msg('user', 0, '在吗'),
        msg('cat', 0, '在', { sep: '。' }),
        msg('cat', 0, '刚晒完太阳', { sep: '\n\n' }),
        msg('cat', 0, '你呢？'),
        msg('user', 1, '我也是'),
        msg('cat', 1, '老消息没有记录'),
        msg('cat', 1, '所以补一个句号'),
      ],
    });
    expect(f.text).toContain('**黑猫** · 10:25\n\n在。刚晒完太阳\n\n你呢？\n\n**阿澈**');
    expect(f.text).toContain('老消息没有记录。所以补一个句号\n');
  });

  it('卡片写成引用块：种类、确认没有、卡面、回执；之后谁开口重新标', () => {
    const f = buildChatMd({
      ...base, range: ALL,
      messages: [
        msg('user', 0, '帮我开个番茄钟'),
        msg('cat', 0, '卡开好了。'),
        msg('card', 0, undefined, { draftJson: '{"kind":"trial"}', cardStatus: 'done', receipt: '开始计时了。', userEdited: true }),
        msg('cat', 1, '去吧。'),
        msg('card', 2, undefined, { draftJson: '{"kind":"trial"}', cardStatus: 'done', undone: true }),
        msg('card', 3, undefined, { draftJson: '{"kind":"trial"}', cardStatus: 'cancelled' }),
        msg('card', 4, undefined, { cardStatus: 'pending' }),
      ],
    });
    expect(f.text).toContain('**黑猫** · 10:25\n\n卡开好了。\n\n> 〔开一场试炼 · 已确认 · 手改过〕  \n> 「写论文」  \n> 试炼 45 分钟 · 记在学识  \n> ↳ 开始计时了。\n\n**黑猫** · 10:26\n\n去吧。\n');
    expect(f.text).toContain('> 〔开一场试炼 · 已撤销〕  \n> 「写论文」');
    expect(f.text).toContain('> 〔开一场试炼 · 已取消〕');
    expect(f.text).toContain('> 〔卡片 · 没有确认〕\n');
  });

  it('图片只留记号（带当时的转述）；来源列在回复后面；早前的摘要标出来', () => {
    const f = buildChatMd({
      ...base, range: ALL,
      messages: [
        msg('summary', -10, '之前聊了搬家的事'),
        msg('user', 0, undefined, { imageDataUrl: 'data:image/png;base64,AAAA', imageDesc: '一张\n课程表' }),
        msg('user', 0, '看看这个', { imageDataUrl: '1' }),
        msg('cat', 0, '周三最满。', { sources: [{ url: 'https://example.com/a', title: '课表[官方]' }, { url: 'https://example.com/b', title: '', site: 'example.com' }] }),
        msg('cat', 0, '要我排一下吗'),
        msg('user', 1, '   '),
      ],
    });
    expect(f.text).toContain('> 〔早前的对话收进了记忆〕之前聊了搬家的事\n');
    expect(f.text).toContain('**阿澈** · 10:25\n\n〔图片：一张 课程表〕\n\n〔图片〕\n\n看看这个\n');
    expect(f.text).toContain('**黑猫** · 10:25\n\n周三最满。\n\n来源：[课表 官方](https://example.com/a)、[example.com](https://example.com/b)\n\n要我排一下吗\n');
    // data URL 本身绝不写进文件
    expect(f.text).not.toContain('base64');
    // 空消息不出标头
    expect(f.text.trimEnd().endsWith('要我排一下吗')).toBe(true);
  });

  it('多行的话保留换行；范围按本地日期；不同人格各叫各的名字', () => {
    const f = buildChatMd({
      ...base, range: { id: 'custom', from: '2026-12-21', to: '2026-12-21' },
      messages: [
        msg('user', 0, '不在范围里'),
        msg('user', 24 * 60, '清单：\n- 买菜\n- 洗衣服'),
        msg('cat', 24 * 60, '好。', { sessionId: 's2' }),
        msg('cat', 24 * 60 + 10, '还在吗', { sessionId: 's1' }),
        msg('cat', 24 * 60 + 11, '没名字的会话', { sessionId: 'nope' }),
      ],
    });
    expect(f.count).toBe(4);
    expect(f.filename).toBe('the-velvet-chat-2026-12-21_2026-12-21.md');
    expect(f.text.startsWith('# 和助手的对话\n')).toBe(true);
    expect(f.text).not.toContain('不在范围里');
    expect(f.text).toContain('**阿澈** · 10:25\n\n清单：  \n- 买菜  \n- 洗衣服\n\n**小熊** · 10:25\n\n好。\n\n**黑猫** · 10:35\n\n还在吗\n\n**助手** · 10:36\n\n没名字的会话\n');
  });

  it('没有名字就叫「我」；什么都没有也说一句', () => {
    const f = buildChatMd({ ...base, userName: '  ', range: ALL, messages: [msg('user', 0, '嗨')] });
    expect(f.text).toContain('**我** · 10:25');
    const empty = buildChatMd({ ...base, range: ALL, messages: [] });
    expect(empty.count).toBe(0);
    expect(empty.text).toContain('这个范围里还没有对话。');
    expect(empty.text.startsWith('# 和助手的对话\n')).toBe(true);
  });
});
