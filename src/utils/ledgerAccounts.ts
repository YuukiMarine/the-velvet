/**
 * ledgerAccounts.ts — 记账账户（第 38 批 k）的纯逻辑：账户类型、从旧「渠道」搬家、把一句话 / 助手给的名字对到账户上、
 * 信用账户的额度与还款日。不碰 store、不碰数据库。
 *
 * 账户按**名字**和流水关联（entry.channel / toChannel），所以名字唯一；改名 / 合并在 store 里连流水一起改。
 */
import type { LedgerAccount, LedgerAccountKind, LedgerEntry } from '@/types';
import { roundMoney } from '@/utils/ledgerFormat';
import type { BalanceBook } from '@/utils/ledgerMath';

export const ACCOUNT_NAME_MAX = 16;

/** 展示顺序：先是手里的钱，再是欠的钱 */
export const ACCOUNT_KINDS: LedgerAccountKind[] = ['debit', 'ewallet', 'cash', 'credit', 'other'];
export const ACCOUNT_KIND_META: Record<LedgerAccountKind, { label: string; icon: string; hint: string }> = {
  debit: { label: '储蓄卡', icon: '💳', hint: '银行借记卡、存折' },
  ewallet: { label: '网络钱包', icon: '📱', hint: '支付宝、微信零钱' },
  cash: { label: '现金', icon: '💵', hint: '钱包里的现金' },
  credit: { label: '信用账户', icon: '🧾', hint: '信用卡、花呗、白条——花的是欠的钱' },
  other: { label: '其它', icon: '🗂️', hint: '饭卡、交通卡、理财…' },
};
export const kindMeta = (k?: LedgerAccountKind) => ACCOUNT_KIND_META[k ?? 'other'] ?? ACCOUNT_KIND_META.other;
/** 账户图标的底色：借流水那几种（ledger-ui.css 的 .lk-k-*） */
const KIND_TONE: Record<LedgerAccountKind, string> = { debit: 'move', ewallet: 'in', cash: 'food', credit: 'shopping', other: 'other' };
export const accountTone = (k?: LedgerAccountKind): string => KIND_TONE[k ?? 'other'] ?? 'other';

/** 账户名清洗：去首尾空白、连续空白并成一个、截到上限 */
export function normalizeAccountName(raw: string): string {
  return String(raw ?? '').replace(/\s+/g, ' ').trim().slice(0, ACCOUNT_NAME_MAX);
}
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const CREDIT_RE = /信用|花呗|白条|借呗|分期|贷|月付|先享后付|credit/i;
const STORED_CARD_RE = /饭卡|交通卡|公交卡|地铁卡|校园卡|一卡通|购物卡|会员卡|礼品卡|储值|加油卡|羊城通|八达通/;
const EWALLET_RE = /支付宝|微信|零钱|余额宝|钱包|云闪付|财付通|paypal|alipay|wechat|apple\s?pay/i;
const CASH_RE = /现金|cash/i;
const DEBIT_RE = /卡|银行|储蓄|借记|存折|工资|活期|定期/;

/** 按名字猜类型（旧渠道搬家、流水里冒出的新名字用）；猜不出给「其它」 */
export function guessAccountKind(name: string): LedgerAccountKind {
  const n = String(name ?? '');
  if (CREDIT_RE.test(n)) return 'credit';
  if (STORED_CARD_RE.test(n)) return 'other';
  if (EWALLET_RE.test(n)) return 'ewallet';
  if (CASH_RE.test(n)) return 'cash';
  if (DEBIT_RE.test(n)) return 'debit';
  return 'other';
}
/** 负债账户：余额为负是常态，显示成「欠 ¥x」 */
export const isDebtKind = (k?: LedgerAccountKind): boolean => k === 'credit';

/** 卡号后四位清洗：只留数字，取最后 4 位 */
export function normalizeTail(raw: string): string {
  return String(raw ?? '').replace(/\D/g, '').slice(-4);
}
/** 展示名：招行储蓄卡 ·1234 */
export function accountLabel(a: Pick<LedgerAccount, 'name' | 'tail'>): string {
  return a.tail ? `${a.name} ·${a.tail}` : a.name;
}
export function findAccount(accounts: readonly LedgerAccount[], name?: string): LedgerAccount | undefined {
  const n = normalizeAccountName(name ?? '');
  return n ? accounts.find(a => same(a.name, n)) : undefined;
}

/** 流水里用到、但账户表里还没有的名字（按第一次出现的先后） */
export function missingAccountNames(entries: readonly LedgerEntry[], accounts: readonly LedgerAccount[]): string[] {
  const known = new Set(accounts.map(a => a.name.toLowerCase()));
  const out: string[] = [];
  const see = (raw?: string) => {
    const n = normalizeAccountName(raw ?? '');
    if (!n || known.has(n.toLowerCase())) return;
    known.add(n.toLowerCase());
    out.push(n);
  };
  for (const e of entries) { see(e.channel); if (e.direction === 'transfer') see(e.toChannel); }
  return out;
}

/**
 * 把一串名字变成账户行（搬家 / 补登记共用）。已经有的名字跳过；order 接在现有的后面。
 * lastUsed：旧版记的「上次用的渠道」，给它一个 lastUsedAt 让它在选择器里排第一。
 */
export function buildAccounts(
  names: readonly string[],
  existing: readonly LedgerAccount[],
  makeId: () => string,
  opts: { now?: number; lastUsed?: string } = {},
): LedgerAccount[] {
  const now = opts.now ?? Date.now();
  const known = new Set(existing.map(a => a.name.toLowerCase()));
  let order = existing.reduce((m, a) => Math.max(m, a.order ?? 0), -1) + 1;
  const last = normalizeAccountName(opts.lastUsed ?? '');
  const out: LedgerAccount[] = [];
  for (const raw of names) {
    const name = normalizeAccountName(raw);
    if (!name || known.has(name.toLowerCase())) continue;
    known.add(name.toLowerCase());
    out.push({
      id: makeId(), name, kind: guessAccountKind(name), order: order++,
      ...(last && same(last, name) ? { lastUsedAt: now } : {}),
      createdAt: new Date(now),
    });
  }
  return out;
}

// ── 选择器 / 列表的顺序 ─────────────────────────────────────

/** 选择器里的顺序：没停用的；最近用过的在前，其余按手动顺序 */
export function pickerAccounts(accounts: readonly LedgerAccount[]): LedgerAccount[] {
  return accounts.filter(a => !a.archived).sort((a, b) =>
    (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0) || a.order - b.order || a.name.localeCompare(b.name));
}
/** 账户页的顺序：手动顺序 */
export const orderedAccounts = (accounts: readonly LedgerAccount[]): LedgerAccount[] =>
  [...accounts].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

/**
 * 新记一笔时预选哪个账户：同方向**最近落账**的那一笔用的账户（支出看支出、收入看收入——
 * 工资进的卡和平时刷的卡往往不是同一张；以前只记一个「上次渠道」，收入会预选到花呗上）。
 * 那个账户停用 / 删掉了就往前找；转账两头都不猜。
 */
export function defaultAccountFor(
  entries: readonly LedgerEntry[], accounts: readonly LedgerAccount[], direction: 'expense' | 'income' | 'transfer',
): string {
  if (direction === 'transfer') return '';
  const active = new Set(accounts.filter(a => !a.archived).map(a => a.name));
  const stamp = (e: LedgerEntry) => { const t = new Date(e.createdAt as unknown as string | number | Date).getTime(); return Number.isFinite(t) ? t : 0; };
  let best: LedgerEntry | null = null;
  for (const e of entries) {
    if (e.direction !== direction || !e.channel || !active.has(e.channel)) continue;
    if (direction === 'expense' && e.refund) continue;
    if (!best || stamp(e) > stamp(best)) best = e;
  }
  return best?.channel ?? '';
}

// ── 余额视图 ─────────────────────────────────────────────────

export const UNASSIGNED_LABEL = '未分配';
export interface AccountBalance {
  /** 账户名（未分配那一行是「未分配」） */
  name: string;
  balance: number;
  /** 负债账户（信用卡一类） */
  isDebt: boolean;
  /** 没填账户的流水归的那一行 */
  unassigned: boolean;
  /** 对应的账户行；未分配没有 */
  account?: LedgerAccount;
}

/** 账户行 + 重放出来的余额 → 列表（手动顺序；有未分配流水时末尾多一行） */
export function accountBalances(accounts: readonly LedgerAccount[], book: BalanceBook): AccountBalance[] {
  const out: AccountBalance[] = orderedAccounts(accounts).map(a => ({
    name: a.name, balance: book.byAccount.get(a.name) ?? 0, isDebt: isDebtKind(a.kind), unassigned: false, account: a,
  }));
  // 流水里有、账户表里还没登记的名字（正常情况下 ensure 之后不会有；兜底别让钱凭空消失）
  const known = new Set(accounts.map(a => a.name));
  for (const [name, balance] of book.byAccount) {
    if (!known.has(name)) out.push({ name, balance, isDebt: isDebtKind(guessAccountKind(name)), unassigned: false });
  }
  if (book.hasUnassigned) out.push({ name: UNASSIGNED_LABEL, balance: book.unassigned, isDebt: false, unassigned: true });
  return out;
}

/** 资产（余额为正的合计）/ 负债（余额为负的合计，取正数）/ 净值 */
export function summarizeBalances(list: readonly AccountBalance[]): { assets: number; debts: number; net: number } {
  let assets = 0;
  let debts = 0;
  for (const a of list) { if (a.balance >= 0) assets += a.balance; else debts += -a.balance; }
  return { assets: roundMoney(assets), debts: roundMoney(debts), net: roundMoney(assets - debts) };
}

// ── 把文字对到账户上 ─────────────────────────────────────────

/** 银行全称 → 简称（长的在前）：「招商银行信用卡」和「招行信用卡」是一回事 */
const BANK_FULL: Array<[string, string]> = [
  ['中国邮政储蓄银行', '邮储'], ['邮政储蓄银行', '邮储'], ['邮储银行', '邮储'], ['邮政储蓄', '邮储'],
  ['中国建设银行', '建行'], ['中国工商银行', '工行'], ['中国农业银行', '农行'], ['中国民生银行', '民生'], ['中国光大银行', '光大'],
  ['招商银行', '招行'], ['建设银行', '建行'], ['工商银行', '工行'], ['农业银行', '农行'], ['中国银行', '中行'], ['交通银行', '交行'],
  ['浦发银行', '浦发'], ['中信银行', '中信'], ['光大银行', '光大'], ['民生银行', '民生'], ['兴业银行', '兴业'],
  ['平安银行', '平安'], ['广发银行', '广发'], ['华夏银行', '华夏'],
];
/** 「X行」式的简称：后面跟什么都行；其余几个本身是常用词（平安夜、民生问题），后面得像在说卡才算 */
const BANK_SHORT_HANG = ['招行', '建行', '工行', '农行', '中行', '交行'];
const BANK_SHORT = [...BANK_SHORT_HANG, '邮储', '浦发', '中信', '光大', '民生', '兴业', '平安', '广发', '华夏'];
const DEBIT_WORDS = ['储蓄卡', '借记卡', '银行卡', '工资卡'];
/** 名字里带这些词的账户，一句话里只说这个词也认（这一类正好只有一个账户时） */
const SHARED_WORDS = [
  '花呗', '白条', '借呗', '月付', '信用卡', ...DEBIT_WORDS, '零钱通', '零钱', '余额宝', '云闪付', '现金',
  '饭卡', '交通卡', '公交卡', '校园卡', '一卡通',
];
/** 只说了类型的词 → 这一类正好只有一个账户才认 */
const KIND_OF_WORD: Record<string, LedgerAccountKind> = {
  信用卡: 'credit', 刷卡: 'credit', 现金: 'cash', 储蓄卡: 'debit', 借记卡: 'debit', 银行卡: 'debit', 工资卡: 'debit',
};
/** 花呗 / 白条这类不是「信用卡」：只说「信用卡」时不往它们身上对 */
const NOT_A_CARD_RE = /花呗|白条|借呗|月付|分期|贷/;
/** 太泛的词：不拿去做模糊匹配（「支付」不是「支付宝」） */
const FUZZY_STOP = new Set(['支付', '付款', '付钱', '信用', '储蓄', '银行', '账户', '转账', '收款', '卡']);

const recentFirst = (a: LedgerAccount, b: LedgerAccount) =>
  Number(!!a.archived) - Number(!!b.archived) || (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0) || a.order - b.order;

/** 比较用的写法：小写、去空白和「的」、银行全称换成简称 */
function canon(raw: string): string {
  let t = String(raw ?? '').toLowerCase().replace(/[\s的]/g, '');
  for (const [full, short] of BANK_FULL) if (t.includes(full)) t = t.split(full).join(short);
  return t;
}
const canonKeys = (a: LedgerAccount): string[] => [a.name, ...(a.aliases ?? [])].map(canon).filter(Boolean);
/** 这个名字是哪家银行的（简称）；不像银行卡就是 '' */
function bankOf(canonKey: string): string {
  for (const b of BANK_SHORT) if (canonKey.startsWith(b)) return b;
  const m = /^([\u4e00-\u9fff]{2,4}银行)/.exec(canonKey);
  return m ? m[1] : '';
}
/** 一个名字在句子里可能出现的几种写法（原样 + 银行全称 / 简称互换），小写 */
function surfaceForms(key: string): string[] {
  const k = key.toLowerCase();
  const out = new Set<string>([k]);
  for (const [full, short] of BANK_FULL) {
    if (k.includes(full)) out.add(k.split(full).join(short));
    else if (k.includes(short)) out.add(k.replace(short, full));
  }
  return [...out];
}
/** needle 的每个字是不是按顺序出现在 hay 里（简称匹配用） */
function isSubsequence(needle: string, hay: string): boolean {
  let i = 0;
  for (let j = 0; j < hay.length && i < needle.length; j++) if (hay[j] === needle[i]) i++;
  return i === needle.length;
}

export interface AccountMention { name: string; index: number; length: number }
const overlaps = (list: readonly AccountMention[], index: number, length: number) =>
  list.some(k => index < k.index + k.length && k.index < index + length);

/** 银行名前面得是句首 / 空白 / 数字 / 标点，或「从 / 用 / 到 / 还…」这类字（免得从「途中行李」里读出中行） */
const BRAND_LEAD_RE = /(^|[\s\d,，。.;；、:：!！?？()（）从用到进至入刷还给在和跟转存走拿由向往自账])$/;
const BRAND_TAIL_RE = /^($|[\s\d,，。.;；、:：!！?？()（）卡的银信储借付刷转还取存充扣买支])/;
/** 「还」后面跟这些字是「还没 / 还有」的还，不是还钱 */
const REPAY_WORD_RE = /还(?![没有是行好要在得可会能想不未算挺蛮真很])/;

/** 名字 / 别名 / 尾号、银行名、类型词——按这三层找（不含最后的模糊兜底） */
function coreMentions(src: string, active: readonly LedgerAccount[]): AccountMention[] {
  const lower = src.toLowerCase();
  const found: AccountMention[] = [];
  // ① 名字 / 别名（含银行全称、简称互换）/ 「尾号 1234」：每个账户取最长的那个写法
  for (const a of active) {
    const keys = [a.name, ...(a.aliases ?? [])].filter(k => k && k.length >= 2).flatMap(surfaceForms);
    if (a.tail) keys.push(`尾号${a.tail}`, `尾号 ${a.tail}`);
    let best: AccountMention | null = null;
    for (const k of keys) {
      const i = lower.indexOf(k);
      if (i >= 0 && (!best || k.length > best.length)) best = { name: a.name, index: i, length: k.length };
    }
    if (best) found.push(best);
  }
  // ② 只说了银行名（「招行」「招商银行」「招行卡」「招行的信用卡」）：这家银行的卡里挑——
  //    后面说了哪种卡就按哪种；前面是「还」就挑信用卡；还分不出就取最近用过的（确认卡上还能改）
  const byBank = new Map<string, LedgerAccount[]>();
  for (const a of active) {
    for (const b of new Set(canonKeys(a).map(bankOf).filter(Boolean))) byBank.set(b, [...(byBank.get(b) ?? []), a]);
  }
  for (const [bank, cards] of byBank) {
    const forms = [bank, ...BANK_FULL.filter(([, short]) => short === bank).map(([full]) => full)].sort((x, y) => y.length - x.length);
    const needsTail = !BANK_SHORT_HANG.includes(bank) && !bank.endsWith('银行');
    let hit: { index: number; length: number } | null = null;
    for (const f of forms) {
      for (let i = lower.indexOf(f); i >= 0 && !hit; i = lower.indexOf(f, i + 1)) {
        if (overlaps(found, i, f.length) || !BRAND_LEAD_RE.test(src.slice(0, i))) continue;
        if (needsTail && f === bank && !BRAND_TAIL_RE.test(src.slice(i + f.length))) continue;
        hit = { index: i, length: f.length };
      }
      if (hit) break;
    }
    if (!hit) continue;
    let j = hit.index + hit.length;
    if (src[j] === '的') j++;
    let pool = cards;
    let hinted = false;
    if (src.startsWith('信用卡', j)) { pool = cards.filter(a => isDebtKind(a.kind)); j += 3; hinted = true; }
    else {
      const w = DEBIT_WORDS.find(x => src.startsWith(x, j));
      if (w) { pool = cards.filter(a => !isDebtKind(a.kind)); j += w.length; hinted = true; }
      else if (src[j] === '卡') j++;
      else j = hit.index + hit.length;
    }
    if (!hinted && REPAY_WORD_RE.test(src.slice(Math.max(0, hit.index - 2), hit.index) + 'x')) {
      const debt = cards.filter(a => isDebtKind(a.kind));
      if (debt.length) pool = debt;
    }
    pool = pool.filter(a => !found.some(f => f.name === a.name));
    if (!pool.length || overlaps(found, hit.index, j - hit.index)) continue;
    found.push({ name: [...pool].sort(recentFirst)[0].name, index: hit.index, length: j - hit.index });
  }
  // ③ 只说了一个词（「花呗」「信用卡」「现金」）：名字里带这个词的账户正好一个；没有带的，就看这一类是不是正好一个
  for (const w of [...SHARED_WORDS, '刷卡']) {
    const i = lower.indexOf(w);
    if (i < 0 || overlaps(found, i, w.length)) continue;
    // 「浦发信用卡」里的信用卡说的是浦发那张；浦发没登记就不往别的卡上对
    const before = canon(src.slice(Math.max(0, i - 8), i));
    if (w.endsWith('卡') && (BANK_SHORT.some(b => before.endsWith(b)) || before.endsWith('银行'))) continue;
    const named = active.filter(a => canonKeys(a).some(k => k.includes(w)));
    let pick: LedgerAccount | undefined = named.length === 1 ? named[0] : undefined;
    if (!named.length && KIND_OF_WORD[w]) {
      const ofKind = active.filter(a => a.kind === KIND_OF_WORD[w] && !(KIND_OF_WORD[w] === 'credit' && NOT_A_CARD_RE.test(a.name)));
      if (ofKind.length === 1) pick = ofKind[0];
    }
    if (pick && !found.some(f => f.name === pick!.name)) found.push({ name: pick.name, index: i, length: w.length });
  }
  return found;
}

/** 模糊兜底：互相包含（「龙卡」⊂「建行龙卡」）、简称（「招行卡」是「招行储蓄卡」里按顺序挑出来的几个字）。有几个候选时取最近用过的 */
function fuzzyResolve(text: string, active: readonly LedgerAccount[]): string {
  const c = canon(text);
  if (c.length < 2 || FUZZY_STOP.has(c)) return '';
  const hits = active.filter(a => canonKeys(a).some(k => k.length >= 2 && (c.includes(k) || k.includes(c))));
  if (hits.length) return [...hits].sort(recentFirst)[0].name;
  const loose = active.filter(a => canonKeys(a).some(k => isSubsequence(c, k)));
  return loose.length ? [...loose].sort(recentFirst)[0].name : '';
}

/** 重叠的只留更长的（「招行信用卡」别再被「招行」分走），按出现位置排 */
function prune(found: AccountMention[]): AccountMention[] {
  const kept: AccountMention[] = [];
  for (const f of [...found].sort((x, y) => y.length - x.length || x.index - y.index)) {
    if (!overlaps(kept, f.index, f.length)) kept.push(f);
  }
  return kept.sort((x, y) => x.index - y.index);
}

/**
 * 把一个「账户名」对到账户表上——助手 / 模型给的是自由文本（「微信支付」「招商银行信用卡(5678)」「尾号 1234」）。
 * 对不上返回 ''：宁可留成未分配让用户自己选，也不凭空多开一个账户（以前写「微信支付」就多出一个渠道）。
 */
export function resolveAccountName(text: string, accounts: readonly LedgerAccount[]): string {
  const t = normalizeAccountName(text);
  if (!t) return '';
  const exact = accounts.find(a => same(a.name, t));
  if (exact) return exact.name;
  const alias = accounts.find(a => (a.aliases ?? []).some(x => same(x, t)));
  if (alias) return alias.name;
  const c = canon(t);
  const canonical = accounts.find(a => canonKeys(a).includes(c));
  if (canonical) return canonical.name;
  // 尾号
  const digits = (/\d{4}/.exec(t) ?? [''])[0];
  if (digits) {
    const byTail = accounts.filter(a => a.tail === digits);
    if (byTail.length === 1) return byTail[0].name;
  }
  const active = accounts.filter(a => !a.archived);
  const ms = prune(coreMentions(t, active));
  if (ms.length) return [...ms].sort((x, y) => y.length - x.length || x.index - y.index)[0].name;
  return fuzzyResolve(t, active);
}

/** 像是在说账户的词（模糊兜底时只看带这些字的词，免得把「午饭」「咖啡」拿去对账户） */
const ACCOUNTISH_RE = /卡|行|宝|信|付|包|呗|条|钱|金/;

/** 一句话里提到了哪些账户，按出现位置排；同一处取最长的那个匹配。停用的账户不参与 */
export function accountMentions(text: string, accounts: readonly LedgerAccount[]): AccountMention[] {
  const src = String(text ?? '');
  const active = accounts.filter(a => !a.archived);
  const found = coreMentions(src, active);
  // 还没对上的词：按空白 / 标点 / 数字切开，带「卡 / 行 / 宝…」的拿去模糊对一下（「龙卡 加油 300」）
  const re = /[^\s\d,，。.;；、:：!！?？¥￥()（）]+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    const tok = m[0];
    if (tok.length < 2 || tok.length > 8 || !ACCOUNTISH_RE.test(tok) || overlaps(found, m.index, tok.length)) continue;
    const name = fuzzyResolve(tok, active);
    if (name && !found.some(f => f.name === name)) found.push({ name, index: m.index, length: tok.length });
  }
  return prune(found);
}

/** 一句话里提到的那个账户（提到多个取第一个）；没提返回 '' */
export function detectAccountInText(text: string, accounts: readonly LedgerAccount[]): string {
  return accountMentions(text, accounts)[0]?.name ?? '';
}

/** 把提到账户的那几个字从句子里拿掉（剩下的再去找金额、动词、备注） */
export function stripMentions(text: string, mentions: readonly AccountMention[]): string {
  let out = String(text ?? '');
  for (const m of [...mentions].sort((a, b) => b.index - a.index)) out = `${out.slice(0, m.index)} ${out.slice(m.index + m.length)}`;
  return out;
}

/** 明说在还信用卡 / 花呗这类：就算没登记这个账户也是还款（转入留空，确认卡上选或新建）。「房贷还款」不在此列，按支出记 */
const CREDIT_REPAY_RE = /还.{0,8}(信用卡|花呗|白条|借呗|月付)|(信用卡|花呗|白条|借呗|月付).{0,4}还款/;
/** 像是在说账户的词（模型把转入写成「房东」「妈妈」时，那是付给别人的钱，不是转账） */
export const ACCOUNT_WORD_RE = /卡|银行|零钱|钱包|余额|现金|支付宝|微信|花呗|白条|借呗|月付|自己|本人/;
/** 明摆着是自己的钱挪地方：提现、取现、转给自己 */
const OWN_MOVE_RE = /提现|转给自己|自己转|取现|取钱|取款/;
const CASH_OUT_RE = /取现|取钱|取款/;
const MOVE_RE = /转|划|充|存|取/;
/** 钱要去的地方：前面紧挨着「到 / 进 / 入 / 至 / 转 / 充 / 存」（「转到微信」「充值饭卡」）… */
const destLead = (s: string, m: AccountMention) => /(到|进|入|至|转|充值|充|存)\s*$/.test(s.slice(0, m.index));
/** …或后面紧跟「充值 / 存了」（「饭卡充值」）。两种都有时前一种更准：「微信充值饭卡」充的是饭卡 */
const destTail = (s: string, m: AccountMention) => /^\s*(充值|充了|充钱|存了|存入|到账)/.test(s.slice(m.index + m.length));
const isDestination = (s: string, m: AccountMention) => destLead(s, m) || destTail(s, m);
/** 钱出来的地方：前面是「从 / 用」，或后面紧跟「转 / 取了 / 提现 / 扣」 */
const isSource = (s: string, m: AccountMention) =>
  /(从|由|用|拿)\s*$/.test(s.slice(0, m.index)) || /^\s*(转|取了|取出|取现|取钱|取款|提现|扣)/.test(s.slice(m.index + m.length));
/** 只提到一个账户时，光凭它就能说明是挪钱的说法：「微信转出 500」「招行卡取了 500」 */
const isSourceMove = (s: string, m: AccountMention) => /^\s*(转出|转走|取了|取出|取现|取钱|取款|提现)/.test(s.slice(m.index + m.length));

function pairOf(s: string, ms: readonly AccountMention[]): { from: string; to: string } {
  if (!ms.length) return { from: '', to: '' };
  const dest = ms.find(m => destLead(s, m)) ?? ms.find(m => destTail(s, m));
  if (ms.length === 1) return dest ? { from: '', to: dest.name } : { from: ms[0].name, to: '' };
  const src = ms.find(m => m !== dest && isSource(s, m));
  if (dest) return { from: (src ?? ms.find(m => m !== dest)!).name, to: dest.name };
  if (src) return { from: src.name, to: ms.find(m => m !== src)!.name };
  return { from: ms[0].name, to: ms[1].name };
}

/**
 * 一句话是不是**自己账户之间**挪钱（转账、还信用卡 / 花呗、提现、取现、充值到自己的卡）；是就读出转出 / 转入账户，
 * 读不出的那头留空，交给确认卡让用户自己选。不是返回 null。
 *
 * 「微信转账给房东 2000」是付给别人的钱（支出），不能算——所以光有「转账」两个字不够，要看钱的去处是不是自己的账户：
 *   · 还款：句子里的「还」对着一个负债账户，或明说还的是信用卡 / 花呗 / 白条（没登记就转入留空）。「房贷还款 5000」不算，按支出记；
 *   · 明说提现 / 取现 / 转给自己；
 *   · 提到两个账户，且有转 / 划 / 充 / 存 / 取；
 *   · 只提到一个账户，但它是去处（「转 500 到微信」「饭卡充值 200」），或明说从它转出 / 取出。
 */
export function transferIntent(text: string, accounts: readonly LedgerAccount[] = []): { from: string; to: string } | null {
  const s = String(text ?? '');
  const ms = accountMentions(s, accounts);
  const kindOf = (name: string) => accounts.find(a => a.name === name)?.kind;
  const otherThan = (skip: string) => ms.find(m => m.name !== skip)?.name ?? '';
  if (REPAY_WORD_RE.test(s)) {
    const debt = ms.find(m => isDebtKind(kindOf(m.name)));
    if (debt) return { from: otherThan(debt.name), to: debt.name };
    if (CREDIT_REPAY_RE.test(s)) return { from: ms[0]?.name ?? '', to: '' };
  }
  if (OWN_MOVE_RE.test(s)) {
    if (!CASH_OUT_RE.test(s)) return pairOf(s, ms);
    // 取现：钱进现金。提到了现金账户就是它；没提、现金账户正好一个也是它
    const cash = accounts.filter(a => a.kind === 'cash' && !a.archived);
    const to = ms.find(m => kindOf(m.name) === 'cash')?.name ?? (cash.length === 1 ? cash[0].name : '');
    return { from: to ? otherThan(to) : (ms[0]?.name ?? ''), to };
  }
  if (!ms.length || !MOVE_RE.test(stripMentions(s, ms))) return null;
  if (ms.length >= 2) return pairOf(s, ms);
  const m = ms[0];
  if (isDestination(s, m)) return { from: '', to: m.name };
  if (isSourceMove(s, m)) return { from: m.name, to: '' };
  return null;
}
export const looksLikeTransfer = (text: string, accounts: readonly LedgerAccount[] = []): boolean => transferIntent(text, accounts) !== null;
/** 转出 / 转入账户；不是转账的话两头都是空 */
export const parseTransferAccounts = (text: string, accounts: readonly LedgerAccount[]): { from: string; to: string } =>
  transferIntent(text, accounts) ?? { from: '', to: '' };

// ── 信用账户：额度与账单日 / 还款日 ───────────────────────────

const pad2 = (n: number) => String(n).padStart(2, '0');
const parseKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const toKey = (dt: Date) => `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
const clampDay = (y: number, m0: number, day: number) => Math.min(day, new Date(y, m0 + 1, 0).getDate());

/** 每月第 day 天（月末不足就取当月最后一天）在 todayKey 当天或之后的下一次；返回日期和还有几天 */
export function nextMonthlyDay(day: number, todayKey: string): { dateKey: string; daysLeft: number } | null {
  if (!Number.isFinite(day) || day < 1 || day > 31) return null;
  const today = parseKey(todayKey);
  const y = today.getFullYear();
  const m0 = today.getMonth();
  let dt = new Date(y, m0, clampDay(y, m0, day));
  if (dt.getTime() < today.getTime()) {
    const ny = m0 === 11 ? y + 1 : y;
    const nm = (m0 + 1) % 12;
    dt = new Date(ny, nm, clampDay(ny, nm, day));
  }
  return { dateKey: toKey(dt), daysLeft: Math.round((dt.getTime() - today.getTime()) / 86400000) };
}

export interface CreditInfo {
  /** 现在欠多少（≥0） */
  owed: number;
  /** 还能刷多少；没填额度就没有 */
  available?: number;
  /** 额度用了几成 0–1；没填额度就没有 */
  usedRatio?: number;
  /** 离还款日还有几天（今天 = 0）；没填就没有 */
  dueIn?: number;
  dueDate?: string;
  /** 离账单日还有几天 */
  billIn?: number;
}
export function creditInfo(a: LedgerAccount, balance: number, todayKey: string): CreditInfo {
  const owed = roundMoney(Math.max(0, -balance));
  const info: CreditInfo = { owed };
  if (typeof a.creditLimit === 'number' && a.creditLimit > 0) {
    info.available = roundMoney(a.creditLimit - owed);
    info.usedRatio = Math.max(0, Math.min(1, owed / a.creditLimit));
  }
  const due = a.dueDay != null ? nextMonthlyDay(a.dueDay, todayKey) : null;
  if (due) { info.dueIn = due.daysLeft; info.dueDate = due.dateKey; }
  const bill = a.billDay != null ? nextMonthlyDay(a.billDay, todayKey) : null;
  if (bill) info.billIn = bill.daysLeft;
  return info;
}

/** 账户一行的副标题：类型 · 尾号 · 信用账户的还款提示（已经按类型分好组的地方不用再写类型） */
export function accountSubline(a: LedgerAccount, balance: number, todayKey: string, withKind = true): string {
  const parts: string[] = withKind ? [kindMeta(a.kind).label] : [];
  if (a.tail) parts.push(`尾号 ${a.tail}`);
  if (isDebtKind(a.kind)) {
    const c = creditInfo(a, balance, todayKey);
    if (c.dueIn != null && c.owed > 0) parts.push(c.dueIn === 0 ? '今天还款' : c.dueIn === 1 ? '明天还款' : `${c.dueIn} 天后还款`);
    else if (c.dueIn != null) parts.push(`每月 ${a.dueDay} 号还款`);
  }
  return parts.join(' · ');
}
