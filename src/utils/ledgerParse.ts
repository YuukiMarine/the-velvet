/**
 * ledgerParse.ts — 一句话记账的**离线**解析（第 38 批 k 从 ledgerAI 拆出来；不碰网络、不碰 store，单测直接跑）。
 *
 * 「招行卡 午饭 30」「昨天打车 28.5」「12月25日 咖啡 18」「还信用卡 3000」「奶茶退款 15」→ 一笔结构化的账。
 * 有 Key 时 ledgerAI 让模型来拆，模型给回来的东西也经这里规整（normalizeAIResult）——
 * 账户只在本机对（模型给的是句子里的原话，这里对到账户表上），账户列表不发给模型。
 */
import type { LedgerAccount, LedgerExpenseType, LedgerIncomeType } from '@/types';
import {
  ACCOUNT_WORD_RE, accountMentions, detectAccountInText, isDebtKind, resolveAccountName, transferIntent, type AccountMention,
} from '@/utils/ledgerAccounts';

export interface LedgerParsed {
  direction: 'expense' | 'income' | 'transfer';
  /** 金额（元，正数；解析不出给 0） */
  amount: number;
  /** 支出类目（direction='expense' 时） */
  type?: LedgerExpenseType;
  /** 收入类（direction='income' 时） */
  incomeType?: LedgerIncomeType;
  /** 二级类目，可空 */
  category?: string;
  /** ≤12 字摘要 */
  note: string;
  /** 句子里说了哪天 → 'YYYY-MM-DD'；没说就不带（用今天） */
  date?: string;
  /** 用的哪个账户（支出=付款 / 收入=到账 / 转账=转出）；账户表里对不上就不带 */
  channel?: string;
  /** 转账的转入账户 */
  toChannel?: string;
  /** 退款 / 报销：冲减支出 */
  refund?: boolean;
}

const EXPENSE_TYPES: LedgerExpenseType[] = ['food', 'transport', 'shopping', 'fun', 'home', 'study', 'other'];

// ── 日期 ─────────────────────────────────────────────────────

const pad2 = (n: number) => String(n).padStart(2, '0');
const keyOf = (y: number, m: number, d: number) => `${y}-${pad2(m)}-${pad2(d)}`;
const parseKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const shiftKey = (k: string, days: number) => { const dt = parseKey(k); dt.setDate(dt.getDate() + days); return keyOf(dt.getFullYear(), dt.getMonth() + 1, dt.getDate()); };
const validYMD = (y: number, m: number, d: number) => {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return false;
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
};
export const localTodayKey = (): string => { const n = new Date(); return keyOf(n.getFullYear(), n.getMonth() + 1, n.getDate()); };

const RELATIVE: Array<[RegExp, number]> = [
  [/大前天/, 3], [/前天/, 2], [/昨天|昨日|昨晚/, 1], [/今天|今日|今早|今晚/, 0],
];
/** 写了「几月几日」没写年：落在一个月以后的，当成去年的（一月初补记「12月30日」） */
const FUTURE_SLACK_DAYS = 31;

/**
 * 从一句话里取日期，并把那几个字从句子里拿掉（剩下的再去找金额——以前「12月25日 咖啡 18」会把 25 当成金额）。
 *   · 今天 / 昨天 / 前天 / 大前天；
 *   · 2026-12-25、2026年12月25日；
 *   · 12月25日、12月25号、12/25（没写年：按今年，离今天一个月以上的未来日子按去年）；
 *   · 25号（只说了几号：不晚于今天就是这个月的，否则是上个月的）。
 * 「3号线」「2号楼」「7日游」不是日期。
 */
export function extractDate(text: string, todayKey: string = localTodayKey()): { date?: string; rest: string } {
  const src = String(text ?? '');
  const cut = (index: number, length: number) => `${src.slice(0, index)} ${src.slice(index + length)}`;
  for (const [re, back] of RELATIVE) {
    const m = re.exec(src);
    if (m) return { date: shiftKey(todayKey, -back), rest: cut(m.index, m[0].length) };
  }
  const [ty, tm] = todayKey.split('-').map(Number);
  const limit = shiftKey(todayKey, FUTURE_SLACK_DAYS);
  const thisOrLastYear = (mo: number, d: number): string | undefined => {
    if (validYMD(ty, mo, d) && keyOf(ty, mo, d) <= limit) return keyOf(ty, mo, d);
    if (validYMD(ty - 1, mo, d)) return keyOf(ty - 1, mo, d);
    return validYMD(ty, mo, d) ? keyOf(ty, mo, d) : undefined;
  };

  let m = /(20\d{2})\s*[-/年.]\s*(\d{1,2})\s*[-/月.]\s*(\d{1,2})(?!\d)\s*[日号]?/.exec(src);
  if (m && validYMD(Number(m[1]), Number(m[2]), Number(m[3]))) {
    return { date: keyOf(Number(m[1]), Number(m[2]), Number(m[3])), rest: cut(m.index, m[0].length) };
  }
  // 「12月25日」；不带「日 / 号」时月和日得连着写（「12月 30 房租」的 30 是钱）
  m = /(\d{1,2})\s*月\s*(\d{1,2})\s*[日号]|(\d{1,2})月(\d{1,2})(?!\d)/.exec(src);
  if (m) {
    const date = thisOrLastYear(Number(m[1] ?? m[3]), Number(m[2] ?? m[4]));
    if (date) return { date, rest: cut(m.index, m[0].length) };
  }
  m = /(^|[^\d/.])(\d{1,2})\/(\d{1,2})(?![\d/.])/.exec(src);
  if (m) {
    const date = thisOrLastYear(Number(m[2]), Number(m[3]));
    if (date) { const at = m.index + m[1].length; return { date, rest: cut(at, m[0].length - m[1].length) }; }
  }
  // 「25号」；「25日」后面得是空白 / 标点（「7日游」「30日套餐」是天数）
  m = /(^|[^\d.])(\d{1,2})\s*(?:号(?![\d线楼门店桌台厅口房车位馆院区码牌])|日(?=$|[\s,，。;；、:：]))/.exec(src);
  if (m) {
    const d = Number(m[2]);
    let date: string | undefined;
    if (validYMD(ty, tm, d) && keyOf(ty, tm, d) <= todayKey) date = keyOf(ty, tm, d);
    else {
      const py = tm === 1 ? ty - 1 : ty;
      const pm = tm === 1 ? 12 : tm - 1;
      if (validYMD(py, pm, d)) date = keyOf(py, pm, d);
    }
    if (date) { const at = m.index + m[1].length; return { date, rest: cut(at, m[0].length - m[1].length) }; }
  }
  return { rest: src };
}

// ── 金额 ─────────────────────────────────────────────────────

/** 千分位合并："1,234.5" → "1234.5"（只合并「逗号后恰好三位数字」的写法，不碰「15,地铁4」这种分隔） */
export const mergeThousands = (text: string): string => text.replace(/(\d),(?=\d{3}(?!\d))/g, '$1');

/** 口语里的钱数先换成数字：「3块5」「3块5毛」→ 3.5元，「5毛」→ 0.5元 */
export function normalizeMoneyWords(text: string): string {
  return mergeThousands(String(text ?? ''))
    .replace(/(\d+)\s*[块元](\d)(?:[毛角]钱?|(?=$|[\s,，。;；、]))/g, (_m, a: string, b: string) => `${a}.${b}元`)
    .replace(/(^|[^\d.])(\d)\s*[毛角](?:钱|(?=$|[\s\d,，。;；、的]))/g, (_m, pre: string, d: string) => `${pre}0.${d}元`);
}

const NUM_RE = /([¥￥]\s*)?(\d+(?:\.\d+)?)(k(?![a-z])|w(?![a-z])|千(?![克米瓦卡焦帕])|万(?![达科象豪家宁能事]))?/gi;
/** 数字后面紧跟这些：是钱 */
const MONEY_AFTER_RE = /^\s*(元|块钱|块(?=$|[\s\d,，。;；、的])|rmb|人民币|[¥￥])/i;
/** 数字后面紧跟这些：是数量 / 时间 / 编号，不是钱（「2本书59」「8折」「3号线」「30天会员」） */
const COUNT_AFTER_RE = /^(个|杯|本|件|瓶|份|斤|次|张|盒|包|袋|支(?!付)|条|双|碗|只|人|位|天|晚|小时|分钟|公里|折|号|点|楼|层|路|栋|月|年|周|期|度|块|桌|箱|罐|听|根|台|部|套|颗|粒|片|串|顿|趟|站|米|克|升|寸|岁|代|%|％|(?:km|kg|gb|tb|ml|g|l|m)(?![a-z]))/i;

/**
 * 取文本里最像金额的数字。
 *   · 带货币标记的优先（¥12、12元、12块）：「买了 12 个鸡蛋 9 块」取 9；
 *   · 后面跟量词 / 时间 / 编号的不算（「2本书59」「8折 买鞋 399」）——除非只剩它；
 *   · 都没标记：取最大的；
 *   · 「8k」「2万」按倍数算；带小数点的、或 ≤6 位的才算——7 位以上的纯数字（手机号 / 单号）不当钱。
 */
export function extractAmount(text: string): number | null {
  const src = normalizeMoneyWords(text);
  const marked: number[] = [];
  const plain: number[] = [];
  const counted: number[] = [];
  NUM_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = NUM_RE.exec(src))) {
    if (!(m[2].includes('.') || m[2].length <= 6)) continue;
    const unit = (m[3] ?? '').toLowerCase();
    const n = Number(m[2]) * (unit === 'k' || unit === '千' ? 1000 : unit === 'w' || unit === '万' ? 10000 : 1);
    if (!Number.isFinite(n) || n <= 0) continue;
    const after = src.slice(NUM_RE.lastIndex);
    if (m[1] || MONEY_AFTER_RE.test(after)) marked.push(n);
    else if (!unit && COUNT_AFTER_RE.test(after)) counted.push(n);
    else plain.push(n);
  }
  const pool = marked.length ? marked : plain.length ? plain : counted;
  return pool.length ? Math.round(Math.max(...pool) * 100) / 100 : null;
}

/** 去掉数字与货币词，取前 12 字作摘要 */
export function shortNote(text: string): string {
  const cleaned = String(text ?? '')
    .replace(/\d+(?:\.\d+)?/g, '')
    .replace(/[元块钱¥￥$,，。.、:：\s]/g, '')
    .trim();
  return cleaned.slice(0, 12) || '记一笔';
}

// ── 归类 ─────────────────────────────────────────────────────

export const REFUND_RE = /退款|退钱|退货|退了|退回|报销/;
const INCOME_RE = /工资|薪水|薪资|兼职|劳务|红包|到账|收入|赚了|入账|奖金|年终奖|奖学金|助学金|利息|分红|稿费|提成|佣金|报酬|酬劳|加班费|退休金|养老金|补贴|津贴|压岁钱|收款|返现|返利|中奖|卖了|卖出|收到.{0,6}(转账|钱|款)/;
/** 别人给我的钱：一定是收入（「给我发红包」不是我发出去的） */
const TO_ME_RE = /给我|转我|发我|打我/;
/** 发出去的红包是支出 */
const GIVE_REDPACKET_RE = /(发|给|包|送|塞)了?[^，,。]{0,4}红包/;
const LABOR_RE = /工资|薪水|薪资|兼职|劳务|奖金|年终奖|提成|佣金|稿费|报酬|酬劳|加班费/;
const TYPE_KEYWORDS: Array<[LedgerExpenseType, RegExp]> = [
  ['food', /奶茶|咖啡|饭|餐|吃|外卖|食堂|零食|水果|超市|买菜|甜点|饮料|夜宵/],
  ['transport', /地铁|公交|打车|滴滴|出租|加油|油费|高铁|火车|机票|飞机|共享单车|停车/],
  ['study', /书|教材|课程|网课|培训|考证|健身|私教|学习|讲座|报班/],
  ['home', /房租|水费|电费|燃气|物业|家具|家居|宽带/],
  ['fun', /电影|游戏|演唱会|酒吧|唱歌|手办|订阅|会员|追星|展览|门票/],
  ['shopping', /衣服|鞋|裤|化妆|护肤|数码|手机|电脑|日用|淘宝|京东/],
];
const typeOf = (text: string): LedgerExpenseType => {
  for (const [t, re] of TYPE_KEYWORDS) if (re.test(text)) return t;
  return 'other';
};

/**
 * 把说账户的那几个字从句子里拿掉，连同贴着它的「用 / 刷…」「…付的 / 支付」：
 * 账户名别混进备注（「用微信付的奶茶」→「奶茶」），也别被拿去判收支（别名「工资卡」里有「工资」）。
 */
function stripContext(text: string, mentions: readonly AccountMention[]): string {
  let out = text;
  for (const m of [...mentions].sort((a, b) => b.index - a.index)) {
    let i = m.index;
    let j = m.index + m.length;
    const lead = /(^|[\s,，。;；、我])(使用|通过|用|刷|拿|走|从)\s*$/.exec(out.slice(0, i));
    if (lead) i -= lead[0].length - lead[1].length;
    const tail = /^\s*(付款|支付了?|付的|付了|付|刷的|刷了|买单|结账|扫码)/.exec(out.slice(j));
    if (tail) j += tail[0].length;
    out = `${out.slice(0, i)} ${out.slice(j)}`;
  }
  return out.replace(/尾号\s*\d{2,}/g, ' ').replace(/\d{1,2}[:：]\d{2}/g, ' ');
}

/**
 * 离线解析一笔：正则取日期 / 金额，关键词归类，账户按名字 / 别名 / 尾号 / 银行名对。取不出金额返回 null（页面转手动）。
 */
export function parseLedgerOffline(
  text: string, accounts: readonly LedgerAccount[] = [], todayKey: string = localTodayKey(),
): LedgerParsed | null {
  const { date, rest } = extractDate(normalizeMoneyWords(text), todayKey);
  const mentions = accountMentions(rest, accounts);
  const bare = stripContext(rest, mentions);
  const amount = extractAmount(bare);
  if (amount == null) return null;
  const when = date ? { date } : {};

  const move = transferIntent(rest, accounts);
  if (move) {
    return {
      direction: 'transfer', amount, note: '',
      ...(move.from ? { channel: move.from } : {}), ...(move.to && move.to !== move.from ? { toChannel: move.to } : {}), ...when,
    };
  }
  const acct = mentions.length ? { channel: mentions[0].name } : {};
  if (REFUND_RE.test(bare)) {
    return { direction: 'expense', refund: true, amount, type: typeOf(bare), category: '', note: shortNote(bare), ...acct, ...when };
  }
  if (TO_ME_RE.test(bare) || (INCOME_RE.test(bare) && !GIVE_REDPACKET_RE.test(bare))) {
    return { direction: 'income', amount, incomeType: LABOR_RE.test(bare) ? 'labor' : 'other', category: '', note: shortNote(bare), ...acct, ...when };
  }
  return { direction: 'expense', amount, type: typeOf(bare), category: '', note: shortNote(bare), ...acct, ...when };
}

const CJK = '\\u4e00-\\u9fff';
/** 「早餐15」「15早餐」「豆浆3.5元」：一个词带一个数，中间没空格 */
const GLUED_RE = new RegExp(`^(?:[${CJK}]+\\d+(?:\\.\\d+)?(?:元|块钱?)?|\\d+(?:\\.\\d+)?(?:元|块钱?)?[${CJK}]+)$`);
const DATE_TOKEN_RE = /^(?:\d{1,2}月\d{1,2}[日号]?|\d{1,2}[号日]|\d{1,2}\/\d{1,2})$/;

/** 「早餐15 地铁4 午饭30」这种只用空格隔开、每个词各带一个数的：按空格拆。拆不了返回 null */
function splitGlued(piece: string): string[] | null {
  const tokens = piece.split(/\s+/).filter(Boolean);
  const glued = tokens.map(t => GLUED_RE.test(t));
  const first = glued.indexOf(true);
  const last = glued.lastIndexOf(true);
  if (first < 0 || first === last) return null;
  for (let i = first; i <= last; i++) if (!glued[i]) return null;
  // 前面只许是交代日期 / 账户的词，后面只许是不带数字的词
  if (tokens.slice(0, first).some(t => /\d/.test(t) && !DATE_TOKEN_RE.test(t))) return null;
  if (tokens.slice(last + 1).some(t => /\d/.test(t))) return null;
  const out = tokens.slice(first, last + 1);
  out[0] = [...tokens.slice(0, first), out[0]].join(' ');
  out[out.length - 1] = [out[out.length - 1], ...tokens.slice(last + 1)].join(' ');
  return out;
}

/**
 * 切分多笔：按标点 /「和」「还有」切；只用空格隔开、每个词各带一个数的（「早餐15 地铁4」）也拆。
 * 「买了 12 个鸡蛋 9 块」这种普通的空格不切，免得误伤单笔描述。
 */
export function splitSegments(text: string): string[] {
  return normalizeMoneyWords(text)
    .split(/[、，,;；\n]+|\s+和\s+|\s+还有\s+/)
    .map(s => s.trim())
    .filter(Boolean)
    .flatMap(s => splitGlued(s) ?? [s]);
}

/**
 * 离线解析多笔：切段逐段解析。各段自己说了日期 / 账户的用自己的；
 * 没说的沿用前面说过的那个（「昨天 微信 早餐15，地铁4」两笔都是昨天、都走微信）。
 */
export function parseLedgerOfflineBatch(
  text: string, accounts: readonly LedgerAccount[] = [], todayKey: string = localTodayKey(),
): LedgerParsed[] {
  const out: LedgerParsed[] = [];
  let carryDate: string | undefined;
  let carryChannel = '';
  for (const seg of splitSegments(text)) {
    const r = parseLedgerOffline(seg, accounts, todayKey);
    if (!r) {
      // 这一段只交代了日期 / 账户，没有金额（「昨天，早餐15」「…，微信付的」）：给后面的段用，也补给刚才那笔
      const d = extractDate(seg, todayKey);
      const ch = detectAccountInText(d.rest, accounts);
      // 「…，都是微信付的」补给前面所有没说的；否则只补紧挨着的那一笔
      const targets = /都|全/.test(seg) ? out : out.slice(-1);
      if (d.date) { carryDate = d.date; for (const t of targets) if (!t.date) t.date = d.date; }
      if (ch) { carryChannel = ch; for (const t of targets) if (t.direction !== 'transfer' && !t.channel) t.channel = ch; }
      continue;
    }
    if (r.amount <= 0) continue;
    if (r.date) carryDate = r.date;
    else if (carryDate) r.date = carryDate;
    if (r.direction !== 'transfer') {
      if (r.channel) carryChannel = r.channel;
      else if (carryChannel) r.channel = carryChannel;
    }
    out.push(r);
  }
  return out;
}

/** 模型给的日期：格式对、是真日期、离今天不离谱（过去一年内 ~ 未来一个月）才收 */
export function saneDate(raw: unknown, todayKey: string): string | undefined {
  const s = typeof raw === 'string' ? raw.trim() : '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m || !validYMD(Number(m[1]), Number(m[2]), Number(m[3]))) return undefined;
  if (s < shiftKey(todayKey, -366) || s > shiftKey(todayKey, FUTURE_SLACK_DAYS)) return undefined;
  return s;
}

/**
 * 把模型吐的一个 JSON 对象规整成一笔账。账户在这里对：模型给的是句子里的原话（「招行卡」「微信支付」），
 * 对不上账户表就不带——宁可留成未分配让用户自己选，也不凭空多开一个账户。
 */
export function normalizeAIResult(
  parsed: Record<string, unknown>, accounts: readonly LedgerAccount[] = [], todayKey: string = localTodayKey(), fallbackText = '',
): LedgerParsed {
  const amount = Math.round(Math.max(0, Math.abs(Number(parsed.amount)) || 0) * 100) / 100;
  const noteRaw = typeof parsed.note === 'string' ? parsed.note.trim().slice(0, 12) : '';
  const category = typeof parsed.category === 'string' ? parsed.category.trim() : '';
  const channel = resolveAccountName(typeof parsed.channel === 'string' ? parsed.channel : '', accounts);
  const date = saneDate(parsed.date, todayKey);
  const tail = { ...(channel ? { channel } : {}), ...(date ? { date } : {}) };
  const note = noteRaw || shortNote(fallbackText);
  const asExpense = (refund: boolean): LedgerParsed => {
    const type: LedgerExpenseType = EXPENSE_TYPES.includes(parsed.type as LedgerExpenseType) ? (parsed.type as LedgerExpenseType) : 'other';
    return { direction: 'expense', amount, type, category, note, ...(refund ? { refund: true } : {}), ...tail };
  };
  if (parsed.direction === 'transfer') {
    const toRaw = typeof parsed.toChannel === 'string' ? parsed.toChannel.trim() : '';
    const toChannel = resolveAccountName(toRaw, accounts);
    // 转入写的是人 / 商家（「房东」「妈妈」）而不是账户：这是付给别人的钱——按支出记（转账不进预算，错了不容易发现）
    if (!toChannel && toRaw && !ACCOUNT_WORD_RE.test(toRaw)) return asExpense(false);
    return { direction: 'transfer', amount, note: noteRaw, ...(toChannel && toChannel !== channel ? { toChannel } : {}), ...tail };
  }
  // 退款 / 报销：冲减支出，不算收入（模型有时还是会写成 income）
  if (parsed.refund === true || (parsed.direction === 'income' && REFUND_RE.test(note))) return asExpense(true);
  if (parsed.direction === 'income') {
    return { direction: 'income', amount, incomeType: parsed.incomeType === 'labor' ? 'labor' : 'other', category, note, ...tail };
  }
  return asExpense(false);
}

/** 这笔转账是不是还款（钱进的是负债账户）：确认卡 / 流水的叫法用 */
export function isRepayment(toChannel: string | undefined, accounts: readonly LedgerAccount[]): boolean {
  return !!toChannel && isDebtKind(accounts.find(a => a.name === toChannel)?.kind);
}
