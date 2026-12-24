/**
 * navigatorLedgerEdit.ts — 助手「改一笔已经记下的账」这张卡的纯逻辑（第 38 批 t，样稿 D2）。
 *
 * 「刚才那笔其实是 32」「午饭是花呗付的」「昨天那笔电影记错了，是 45」→ 一张「旧 → 新」的确认卡。
 *   · 分诊只看得到本机挑出来的十来笔，用编号 L1、L2… 指认：金额、类目、备注、哪天——**不带账户**；
 *   · 只改不删；支出改收入、退款、收入来源这几样走表单；
 *   · 两三笔都像 → 列出来让他点，不替他猜；
 *   · 卡上只写变了的，没提到的原样留着。「旧值」每次现读账本：卡片躺了一阵、那笔在别处改过也不会写错。
 * 不碰 store，单测直接跑。
 */
import type { LedgerAccount, LedgerEntry, LedgerExpenseType } from '@/types';
import { CATEGORY_KEYS, INCOME_META, catMeta, fmtMoney } from '@/utils/ledgerFormat';
import { findAccount, isDebtKind, resolveAccountName } from '@/utils/ledgerAccounts';
import { dayWord } from '@/utils/ledgerCalendar';
import { saneDate } from '@/utils/ledgerParse';
import { entryLine } from '@/utils/ledgerRow';
import { looseAmount } from '@/utils/navigatorLedger';
import { relativeDayCN, shiftKey } from '@/utils/navigatorClock';

/** 他想改成什么（只带提到的那几项） */
export interface LedgerEditPatch {
  amount?: number;
  type?: LedgerExpenseType;
  /** 账户名（账户表里有的）。支出 = 付款 / 收入 = 到账 / 转账 = 转出 */
  channel?: string;
  /** 转账的转入账户 */
  toChannel?: string;
  date?: string;
  note?: string;
}

export interface EditLedgerDraft {
  kind: 'editLedger';
  /** '' = 有几笔都像，还没点是哪一笔（见 candidates） */
  entryId: string;
  /** 都像的那几笔（≤ 3），让他点 */
  candidates?: string[];
  patch: LedgerEditPatch;
  /** 他说了一个账户、账户表里对不上：这一项不改，卡上说一声 */
  unknownAccount?: string;
  /** 开卡时这笔叫什么（备注改掉了、那笔后来删了，卡上仍叫得出它） */
  title?: string;
}

// ── 给分诊看的「最近记的账」 ───────────────────────────────────

export interface LedgerRef { ref: string; entry: LedgerEntry }

const MAX_REFS = 10;
/** 最近记下的几笔一定在（「刚才那笔」「上一笔」） */
const NEWEST = 4;
/** 提到备注 / 类目 / 旧金额的，往回找这么多天 */
const HIT_DAYS = 60;

const stampOf = (e: LedgerEntry): number => {
  const t = new Date(e.createdAt as unknown as string | number | Date).getTime();
  return Number.isFinite(t) ? t : 0;
};

/** 他这句话里提没提到这一笔：备注 / 细分连着两个字对得上、类目名、或者旧金额 */
function mentioned(e: LedgerEntry, said: string, numbers: readonly number[]): boolean {
  if (numbers.includes(e.amount)) return true;
  if (e.direction === 'expense' && e.type && e.type !== 'other' && said.includes(catMeta(e.type).label)) return true;
  for (const raw of [e.note, e.category]) {
    const t = (raw ?? '').toLowerCase();
    if ((t.match(/[a-z][a-z0-9]{2,}/g) ?? []).some(w => said.includes(w))) return true;
    const han = t.replace(/[^\u4e00-\u9fff]/g, '');
    for (let i = 0; i + 2 <= han.length; i++) if (said.includes(han.slice(i, i + 2))) return true;
  }
  return false;
}

/** 挑给分诊看的几笔，从新到旧编号：最近记下的 + 他提到的 + 这三天的。对账不算流水，不在里面 */
export function pickLedgerRefs(entries: readonly LedgerEntry[], said: string, todayKey: string): LedgerRef[] {
  const rows = entries.filter(e => e.direction !== 'adjust').sort((a, b) => stampOf(b) - stampOf(a));
  const chosen = new Set<LedgerEntry>(rows.slice(0, NEWEST));
  const take = (more: LedgerEntry[]) => { for (const e of more) { if (chosen.size >= MAX_REFS) return; chosen.add(e); } };
  const text = said.toLowerCase();
  const numbers = (text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
  const floor = shiftKey(todayKey, -HIT_DAYS);
  const near = shiftKey(todayKey, -2);
  take(rows.filter(e => e.date >= floor && mentioned(e, text, numbers)));
  take(rows.filter(e => e.date >= near));
  return rows.filter(e => chosen.has(e)).map((entry, i) => ({ ref: `L${i + 1}`, entry }));
}

const hm = (e: LedgerEntry): string => {
  const d = new Date(stampOf(e));
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const recordedOn = (e: LedgerEntry): string => {
  const d = new Date(stampOf(e));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** 当天记的带上几点（「中午那笔」对得上）；补记的只写哪天 */
export const entryWhen = (e: LedgerEntry, todayKey: string): string =>
  `${dayWord(e.date, todayKey)}${recordedOn(e) === e.date ? ` ${hm(e)}` : ''}`;

/** 一笔账怎么叫（卡片标题、回执里都用它） */
export const entryTitle = (e: LedgerEntry, accounts: readonly LedgerAccount[]): string => entryLine(e, { $: '', accounts }).title;

// @copy
const whatOf = (e: LedgerEntry, accounts: readonly LedgerAccount[]): string => {
  if (e.direction === 'transfer') return isDebtKind(findAccount(accounts, e.toChannel)?.kind) ? '还款' : '转账';
  if (e.direction === 'income') return `收入（${INCOME_META[e.incomeType ?? 'other'].label}）`;
  return `${e.refund ? '退款' : '支出'} ${catMeta(e.type).label}`;
};

/**
 * 分诊数据里的那一段。**不带账户名**（账户、余额只留本机）。
 * blind =「让助手了解你的记录」关着：只告诉它有最近这一笔，里面是什么不给看——「刚才那笔改成 32」照样能改。
 */
export function ledgerRefsBlock(refs: readonly LedgerRef[], o: { accounts: readonly LedgerAccount[]; todayKey: string; blind?: boolean }): string {
  if (!refs.length) return '';
  if (o.blind) return `【最近记的账（editLedger 用）】\n- ${refs[0].ref} 最近记下的那一笔（内容没有开放给助手看）`;
  const lines = refs.map(({ ref, entry: e }) =>
    `- ${ref} ${relativeDayCN(e.date, o.todayKey)}${recordedOn(e) === e.date ? ` ${hm(e)}` : `（${e.date}）`} ${whatOf(e, o.accounts)} ¥${e.amount}${e.note ? `「${e.note.slice(0, 20)}」` : e.category ? `「${e.category}」` : ''}`);
  return `【最近记的账（editLedger 用；从新到旧，L1 = 最近记下的那一笔）】\n${lines.join('\n')}`;
}

// ── 分诊给的动作 → 草稿 ───────────────────────────────────────

const cleanNote = (raw: unknown): string => (typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim().slice(0, 30) : '');

export function editLedgerFromAction(
  a: Record<string, unknown>,
  ctx: { refs: readonly LedgerRef[]; accounts: readonly LedgerAccount[]; todayKey: string },
): EditLedgerDraft | undefined {
  // 编号只认清单里的（防幻觉）
  const asked = (Array.isArray(a.refs) ? a.refs : [a.refs ?? a.ref])
    .map(x => String(x ?? '').trim().toUpperCase()).map(x => (/^\d+$/.test(x) ? `L${x}` : x));
  const hits = [...new Set(asked)].map(k => ctx.refs.find(r => r.ref === k)?.entry).filter((e): e is LedgerEntry => !!e);
  if (!hits.length) return undefined;

  const patch: LedgerEditPatch = {};
  const amount = a.amount === undefined || a.amount === null || a.amount === '' ? 0 : looseAmount(a.amount);
  if (amount > 0) patch.amount = amount;
  if (CATEGORY_KEYS.includes(a.type as LedgerExpenseType)) patch.type = a.type as LedgerExpenseType;
  const note = cleanNote(a.note);
  if (note) patch.note = note;
  const date = saneDate(a.date, ctx.todayKey);
  if (date) patch.date = date;
  let unknownAccount = '';
  for (const k of ['channel', 'toChannel'] as const) {
    const said = typeof a[k] === 'string' ? (a[k] as string).trim() : '';
    if (!said) continue;
    const name = resolveAccountName(said, ctx.accounts);
    if (name) patch[k] = name; else if (!unknownAccount) unknownAccount = said.slice(0, 12);
  }

  // 有几笔都像时，只留下真有东西可改的（已经是 45 的那笔，就不会是「应该是 45」说的那笔）
  const fit = hits.filter(e => Object.keys(ledgerEditDiff(e, patch)).length > 0);
  const pool = (fit.length ? fit : unknownAccount ? hits : []).slice(0, 3);
  if (!pool.length) return undefined;
  return {
    kind: 'editLedger',
    entryId: pool.length === 1 ? pool[0].id : '',
    ...(pool.length > 1 ? { candidates: pool.map(e => e.id) } : { title: entryTitle(pool[0], ctx.accounts) }),
    patch,
    ...(unknownAccount ? { unknownAccount } : {}),
  };
}

// ── 改什么 ───────────────────────────────────────────────────

/** 真要改的那几项：和现在一样的、这种账没有的（给收入改类目、给支出改转入）都去掉 */
export function ledgerEditDiff(e: LedgerEntry, p: LedgerEditPatch): LedgerEditPatch {
  const out: LedgerEditPatch = {};
  if (e.direction === 'adjust') return out;
  if (p.amount != null && p.amount > 0 && Math.round(p.amount * 100) !== Math.round(e.amount * 100)) out.amount = p.amount;
  if (p.type && e.direction === 'expense' && p.type !== (e.type ?? 'other')) out.type = p.type;
  if (p.channel && p.channel !== (e.channel ?? '')) out.channel = p.channel;
  if (p.toChannel && e.direction === 'transfer' && p.toChannel !== (e.toChannel ?? '')) out.toChannel = p.toChannel;
  if (p.date && p.date !== e.date) out.date = p.date;
  const note = (p.note ?? '').trim();
  if (note && note !== (e.note ?? '').trim()) out.note = note;
  return out;
}

/** 改完会不会不成立（转账两头变成同一个账户）；null = 可以改 @copy */
export function ledgerEditProblem(e: LedgerEntry, diff: LedgerEditPatch): string | null {
  if (e.direction !== 'transfer') return null;
  const from = diff.channel ?? e.channel ?? '';
  return from && from === (diff.toChannel ?? e.toChannel ?? '') ? '转出和转入不能是同一个账户' : null;
}

/** 交给 updateLedgerEntry 的那几项：换了类目，原来那个细分（「夜宵」）就不对了，一起清掉 */
export const ledgerEditStorePatch = (e: LedgerEntry, diff: LedgerEditPatch): LedgerEditPatch & { category?: string } =>
  ({ ...diff, ...(diff.type && e.category ? { category: undefined } : {}) });

export interface LedgerEditRow { key: string; label: string; from: string; to: string }

// @copy
const accountWord = (name: unknown): string => (typeof name === 'string' && name ? name : '不指定');

/** 卡上「旧 → 新」的几行（只在本机显示，带账户名） @copy */
export function ledgerEditRows(e: LedgerEntry, diff: LedgerEditPatch, todayKey: string, $: string): LedgerEditRow[] {
  const rows: LedgerEditRow[] = [];
  if (diff.amount != null) rows.push({ key: 'amount', label: '金额', from: `${$}${fmtMoney(e.amount)}`, to: `${$}${fmtMoney(diff.amount)}` });
  if (diff.type) rows.push({ key: 'type', label: '类别', from: [catMeta(e.type).label, e.category].filter(Boolean).join(' · '), to: catMeta(diff.type).label });
  if (diff.channel) {
    rows.push({ key: 'channel', label: e.direction === 'transfer' ? '转出' : e.direction === 'income' ? '到账' : '账户', from: accountWord(e.channel), to: diff.channel });
  }
  if (diff.toChannel) rows.push({ key: 'toChannel', label: '转入', from: accountWord(e.toChannel), to: diff.toChannel });
  if (diff.date) rows.push({ key: 'date', label: '日期', from: dayWord(e.date, todayKey), to: dayWord(diff.date, todayKey) });
  if (diff.note) rows.push({ key: 'note', label: '备注', from: e.note || '没写', to: diff.note });
  return rows;
}

/** 「类别「餐饮」、日期「今天」不变」：没动的几项念一遍，免得他担心别处被改 @copy */
export function ledgerEditKept(e: LedgerEntry, diff: LedgerEditPatch, todayKey: string, $: string): string {
  const kept: string[] = [];
  if (diff.amount == null) kept.push(`金额「${$}${fmtMoney(e.amount)}」`);
  if (!diff.type && e.direction === 'expense') kept.push(`类别「${catMeta(e.type).label}」`);
  if (e.direction === 'transfer') {
    if (!diff.channel && !diff.toChannel) kept.push(`账户「${accountWord(e.channel)} → ${accountWord(e.toChannel)}」`);
  } else if (!diff.channel && e.channel) kept.push(`账户「${e.channel}」`);
  if (!diff.date) kept.push(`日期「${dayWord(e.date, todayKey)}」`);
  return kept.length ? `${kept.join('、')}不变` : '';
}

// ── 改完之后：改前值（撤销用）、回执 ────────────────────────────

const CHANGE_KEYS = ['direction', 'amount', 'type', 'category', 'incomeType', 'channel', 'toChannel', 'date', 'note', 'refund', 'refundOf', 'evalWorth', 'attribute'] as const;

/** 原来没有的字段存 null（JSON 会丢 undefined） */
export interface LedgerChange { before: Record<string, unknown>; after: Record<string, unknown> }

/** 两版之间动了哪几项。卡片确认和「在表单里改」都用它记改前值 */
export function ledgerChange(was: LedgerEntry, now: LedgerEntry): LedgerChange {
  const out: LedgerChange = { before: {}, after: {} };
  for (const k of CHANGE_KEYS) {
    const a = was[k] ?? null;
    const b = now[k] ?? null;
    if (a === b) continue;
    out.before[k] = a;
    out.after[k] = b;
  }
  return out;
}

// @copy
const DIR_WORD: Record<string, string> = { expense: '支出', income: '收入', transfer: '转账' };

/**
 * 改了什么，一项一句。names = 带不带账户名：卡片上（只在本机）带；
 * 回执会进卡片实录给模型看，不带——只说「账户换了」。
 * @copy
 */
export function ledgerChangeParts(c: LedgerChange, todayKey: string, $: string, names: boolean): string[] {
  const { before: b, after: a } = c;
  const has = (k: string) => k in a;
  const type = (v: unknown) => catMeta((v ?? 'other') as LedgerExpenseType).label;
  const parts: string[] = [];
  if (has('direction')) parts.push(`${DIR_WORD[String(b.direction)] ?? '支出'} → ${DIR_WORD[String(a.direction)] ?? '支出'}`);
  if (has('amount')) parts.push(`${$}${fmtMoney(Number(b.amount))} → ${$}${fmtMoney(Number(a.amount))}`);
  if (has('type') && !has('direction')) parts.push(`${type(b.type)} → ${type(a.type)}`);
  if (has('refund') && !has('direction')) parts.push(a.refund ? '记成退款' : '不是退款');
  if (has('channel') || has('toChannel')) {
    parts.push(names
      ? [has('channel') && `${accountWord(b.channel)} → ${accountWord(a.channel)}`, has('toChannel') && `转入 ${accountWord(b.toChannel)} → ${accountWord(a.toChannel)}`].filter(Boolean).join('，')
      : '账户换了');
  }
  if (has('date')) parts.push(`${dayWord(String(b.date), todayKey)} → ${dayWord(String(a.date), todayKey)}`);
  if (has('note')) parts.push(a.note ? `备注改成「${String(a.note)}」` : '备注清掉了');
  if (!parts.length && (has('category') || has('incomeType'))) parts.push('细分改了');
  return parts;
}

/** 改完的回执（会进卡片实录，所以不带账户名） @copy */
export function ledgerEditReceipt(title: string, c: LedgerChange, todayKey: string): string {
  const parts = ledgerChangeParts(c, todayKey, '¥', false);
  return parts.length ? `已改记账「${title}」：${parts.join('，')}。` : `「${title}」没有变化。`;
}

// ── 给模型看的一句 ────────────────────────────────────────────

// @copy
const wantText = (p: LedgerEditPatch): string => [
  p.amount != null && `金额改成 ¥${p.amount}`,
  p.type && `类别改成${catMeta(p.type).label}`,
  (p.channel || p.toChannel) && '账户换一个',
  p.date && `日期改到 ${p.date}`,
  p.note && `备注改成「${p.note}」`,
].filter(Boolean).join('、');

/** 卡片实录里的那行（不带账户名）。entry = 账本里现在的那一笔，已经删了就没有 */
export function editLedgerDigest(d: EditLedgerDraft, entry: LedgerEntry | undefined, accounts: readonly LedgerAccount[]): string[] {
  if (!d.entryId) return [`有 ${d.candidates?.length ?? 0} 笔都像，等他点是哪一笔（想${wantText(d.patch) || '改账户'}）`];
  if (!entry) return ['要改的那笔账已经不在了'];
  return [`「${entryTitle(entry, accounts)}」¥${entry.amount}：${wantText(d.patch) || '想换的账户没对上，等他在表单里选'}`];
}

/** 给表演阶段的一行（「这一轮开了哪些卡」） */
export function editLedgerDraftLine(d: EditLedgerDraft, entry: LedgerEntry | undefined, accounts: readonly LedgerAccount[], todayKey: string): string {
  const lost = d.unknownAccount ? '；他说的那个账户在账户表里没对上，卡片上请他自己选' : '';
  if (!d.entryId) return `- 改一笔记过的账：有 ${d.candidates?.length ?? 0} 笔都像，卡片上列出来了，请他点一下是哪一笔（别替他挑）${lost}`;
  const which = entry ? `「${entryTitle(entry, accounts)}」（${relativeDayCN(entry.date, todayKey)}，¥${entry.amount}）` : '';
  return `- 改一笔记过的账${which}：${wantText(d.patch) || '换账户'}（确认后才改）${lost}`;
}

// ── 分诊协议里的那几段（记账开着、有账、而且话里像在改账才接进去） ──

/** 一说就知道是冲着某笔账来的 */
const STRONG_CUE_RE = /(记|写|填|输|算|扣)错|(上|刚才|刚刚|刚|那|这|前|后)一?笔|刚记|多记|少记|多写|少写|(用|走|刷|拿).{0,10}(付|刷|买|扣)的/;
/** 平常说话也会有的改口词：还得带着数、说到钱、或者点到最近记过的某一笔 */
const WEAK_CUE_RE = /改成|改为|改到|改一下|改下|改改|改回|修改|更正|纠正|不对|不是.{0,10}是|其实|应该是|实际|刚才那|刚刚那|(看|搞|弄)错/;
const MONEY_CUE_RE = /\d|[¥￥元块]|钱|账/;

/** 要不要把 editLedger 那一段接进分诊协议（连同最近记的账）。said = 这一句 + 上一轮说的 */
export const ledgerEditCue = (said: string, entries: readonly LedgerEntry[], todayKey: string): boolean => {
  if (STRONG_CUE_RE.test(said)) return true;
  if (!WEAK_CUE_RE.test(said)) return false;
  const floor = shiftKey(todayKey, -HIT_DAYS);
  return MONEY_CUE_RE.test(said) || entries.some(e => e.direction !== 'adjust' && e.date >= floor && mentioned(e, said.toLowerCase(), []));
};

export const LEDGER_EDIT_ACTION_PROTOCOL =
  `{"kind":"editLedger","refs":["L1"],"amount":32,"type":"food|transport|shopping|fun|home|study|other","channel":"账户原话","toChannel":"转入账户原话","date":"YYYY-MM-DD","note":"新摘要"}（**改一笔已经记下的账**：「刚才那笔其实是 32」「午饭是花呗付的」「昨天那笔电影记错了，是 45」。refs 是【最近记的账】里的编号：「刚才那笔 / 上一笔」= L1；说不准是哪一笔就把像的都列上（最多 3 个），让他自己点；清单里没有就不出。后面**只带他说要改的字段**，没提到的一律省略。channel / toChannel 照原话写账户名）`;

export const LEDGER_EDIT_RULE_PROTOCOL =
  `- 他说某笔账记错了、要改：【本会话卡片】里那张记账卡还是「待用户确认」→ 出一张修正后的新 ledger；已经记下了（【已确认生效】，或在【最近记的账】里）→ 出 editLedger，**不要再出 ledger**（那会多记一笔）。只改账，不删账；支出改成收入 / 转账、改成退款，都不出卡。只是在说另一笔新的花销，照旧出 ledger。`;

export const LEDGER_EDIT_EXAMPLES = [
  `【最近记的账】有 L1「午饭」¥28，末句：刚才那笔其实是 32，用花呗付的 → {"actions":[{"kind":"editLedger","refs":["L1"],"amount":32,"channel":"花呗"}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}`,
  `【最近记的账】有 L2「电影」¥54、L5「电影票」¥40，末句：那笔电影记错了，应该是 45 → {"actions":[{"kind":"editLedger","refs":["L2","L5"],"amount":45}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}`,
  `【最近记的账】有 L1「午饭」¥28，末句：刚又买了杯咖啡 18 → {"actions":[{"kind":"ledger","direction":"expense","amount":18,"note":"咖啡","type":"food"}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}`,
].join('\n');

/** 工具版分诊多出来的那个工具（kind 与文本协议一致，校验走同一个 editLedgerFromAction） */
export const LEDGER_EDIT_TOOL = {
  name: 'edit_ledger', kind: 'editLedger',
  description: '改一笔已经记下的账（「刚才那笔其实是 32」「午饭是花呗付的」）。refs 取自【最近记的账】的编号；说不准就把像的都列上（最多 3 个）。只传他说要改的字段。还没确认的记账卡不用它（重开一张 add_ledger）；不删账，也不把支出改成收入 / 转账 / 退款。',
  parameters: {
    type: 'object',
    properties: {
      refs: { type: 'array', items: { type: 'string' }, description: '编号，如 ["L1"]；「刚才那笔 / 上一笔」= L1' },
      amount: { type: 'number', description: '改成多少' },
      type: { type: 'string', enum: [...CATEGORY_KEYS] },
      channel: { type: 'string', description: '改成哪个账户（照原话写）；转账时是转出账户' },
      toChannel: { type: 'string', description: '只有转账才填：改成转入哪个账户' },
      date: { type: 'string', description: '改到哪天 YYYY-MM-DD' },
      note: { type: 'string', description: '改成什么摘要' },
    },
    required: ['refs'],
  },
};

/** 有账可改时接在工具版系统提示后面的一条 */
export const TOOLS_SYSTEM_LEDGER_EDIT = `
- 用户说**已经记下的某笔账**记错了、要改（「刚才那笔其实是 32」「午饭是花呗付的」）时调 edit_ledger，编号取自【最近记的账】；不要再调 add_ledger（那会多记一笔）。他说的是一笔新的花销才用 add_ledger。`;
