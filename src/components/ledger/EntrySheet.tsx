/**
 * EntrySheet — 记一笔 / 改这一笔 / 记一笔退款（第 38 批 k 从 pages/Ledger 拆出来，批 s 整张重排）。
 *
 * 几种来路共用这一张：
 *   · new    空着点「记一笔」手动填（数字键盘直接升起）；或一句话 / 小票解析出来的草稿（键盘收着——用户是来核对的）；
 *   · refund 从一笔支出点「记一笔退款」：带着原来的类别 / 账户 / 金额开一张退款；
 *   · edit   点流水里的一行：金额 / 日期 / 账户 / 类别 / 备注照改，奖励不重算；
 *   · resume 填到一半去管理账户，回来接着填；
 *   · card   助手确认卡上点「编辑」：卡上写的什么就带进来什么，不再替他预选账户（第 38 批 t）。
 * 助手那边开的（onDraft）只交回一张草稿、不落账：落账和奖励都等确认卡点了「确认」。
 *
 * 排布（样稿 A1–B4）：方向收进标题右边 → 类别七个图标一行 → 选了类别才有的细分 → 只在用得上时才插进来的几块
 * （加点 / 登记资产 / 值得吗）→ 账户、日期、退款一排小块 → 金额条贴着键盘。每一块都有默认值，只填金额就能存。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, toLocalDateKey, type LedgerEntryPatch } from '@/store';
import { SheetModal } from '@/components/SheetModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AccountPop } from '@/components/ledger/ui/AccountPop';
import { AmountBar, AmountDock } from '@/components/ledger/ui/AmountBar';
import { DayPicker } from '@/components/ledger/ui/DayPicker';
import { LkKeypad, useKeypadKeys } from '@/components/ledger/ui/Keypad';
import { TransferEnds } from '@/components/ledger/ui/TransferEnds';
import { LkIcon, accountIcon } from '@/components/ledger/ui/icons';
import { LkBtn, LkCategories, LkCheckRow, LkChips, LkHint, LkMeta, LkSeg } from '@/components/ledger/ui/parts';
import { showLkToast } from '@/components/ledger/ui/toast';
import { useTyping } from '@/components/ledger/ui/useTyping';
import { catMeta, isGrowthCategory, fmtMoney, DEFAULT_INCOME_SOURCES, incomeTypeFromSource, INCOME_META } from '@/utils/ledgerFormat';
import { coveredByAnchor } from '@/utils/ledgerMath';
import { defaultAccountFor, findAccount, isDebtKind } from '@/utils/ledgerAccounts';
import { dayChip, dayText } from '@/utils/ledgerCalendar';
import { evalExpr, isPending, toExpr } from '@/utils/ledgerKeypad';
import { subChoices } from '@/utils/ledgerSubs';
import { springSoft } from '@/utils/motion';
import type { LedgerParsed } from '@/utils/ledgerParse';
import type { LedgerDraft } from '@/utils/navigatorLedger';
import type { AttributeId, LedgerAccount, LedgerEntry, LedgerExpenseType, Settings, SpendWorth } from '@/types';
import { copyText } from '@/i18n/core';

type Dir = 'expense' | 'income' | 'transfer';
const DIRS: Array<{ key: Dir; label: string }> = [
  { key: 'expense', label: '支出' }, { key: 'income', label: '收入' }, { key: 'transfer', label: '转账' },
];
const ATTR_IDS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];
/** 多大的一笔才问要不要登记为资产 */
const ASSET_FROM = 300;

/** 打开这张卡的请求。每次都传一个新对象：同一笔连开两次也要重新填表 */
export type EntryRequest =
  | {
      kind: 'new';
      /** 一句话 / 拍小票解析出来的；没有 = 手动填 */
      parsed?: LedgerParsed | null;
      source?: 'manual' | 'ai';
      /** 没解析出金额时把原话放进备注 */
      note?: string;
      /** 从账户页点「转账 / 还款」进来时预填 */
      direction?: Dir;
      channel?: string;
      toChannel?: string;
    }
  | { kind: 'refund'; of: LedgerEntry }
  | { kind: 'edit'; entry: LedgerEntry }
  | { kind: 'card'; of: LedgerDraft }
  | { kind: 'resume'; parked: ParkedEntry };

/** 填到一半的一张表（去管理账户时先放着） */
export interface ParkedEntry {
  draft: EntryDraft;
  mode: EntryMode;
  editing: LedgerEntry | null;
  auto: boolean;
  parsed: boolean;
}
type EntryMode = 'new' | 'refund' | 'edit';

export interface EntryDone {
  kind: 'create' | 'edit' | 'delete';
  /** 落账摘要（给庆祝弹层当标题）；改 / 删没有 */
  summary: string;
  /** 这笔落在哪天（页面跳到那个月） */
  date: string;
  id?: string;
  /** 「再记」：表还开着、接着记下一笔——页面别关它，也别放庆祝 */
  more?: boolean;
}

export interface EntryDraft {
  direction: Dir;
  /** 数字键盘上的那串：'35'、'28+7' */
  expr: string;
  type: LedgerExpenseType;
  /** 收入来源标签（→ entry.category；据此派生 incomeType） */
  incomeSource: string;
  /** 支出细分类目（二级标签，可选） */
  category: string;
  /** 支出 = 付款账户；收入 = 到账账户；转账 = 转出账户 */
  channel: string;
  /** 转账的转入账户 */
  toChannel: string;
  refund: boolean;
  refundOf?: string;
  note: string;
  date: string;
  source: 'manual' | 'ai';
  /** 成长类目自选加点属性（只在新记时有） */
  attribute?: AttributeId;
  attrPoints: number;
  evalWorth?: SpendWorth;
  /** 流→存：同时登记为固定资产（只在新记时有） */
  registerAsset: boolean;
}

/** 解析结果里的收入 → 来源标签：备注 / 类目里提到哪个现成的来源就选哪个 */
function guessIncomeSource(p: Pick<LedgerParsed, 'category' | 'note' | 'incomeType'>, sources: readonly string[]): string {
  const hay = `${p.category ?? ''} ${p.note ?? ''}`;
  const hit = sources.find(s => s && hay.includes(s));
  if (hit) return hit;
  return p.incomeType === 'labor' && sources.includes('工资') ? '工资' : '';
}

function buildDraft(
  req: Exclude<EntryRequest, { kind: 'resume' }>, entries: readonly LedgerEntry[], accounts: readonly LedgerAccount[], settings: Settings,
): { draft: EntryDraft; auto: boolean } {
  const today = toLocalDateKey();
  const base: EntryDraft = {
    direction: 'expense', expr: '', type: 'food', incomeSource: '', category: '', channel: '', toChannel: '',
    refund: false, note: '', date: today, source: 'manual', attrPoints: 1, registerAsset: false,
  };
  if (req.kind === 'edit') {
    const e = req.entry;
    const dir: Dir = e.direction === 'income' ? 'income' : e.direction === 'transfer' ? 'transfer' : 'expense';
    return {
      auto: false,
      draft: {
        ...base,
        direction: dir,
        expr: toExpr(e.amount),
        type: e.type ?? 'other',
        // 老数据的劳动收入没有来源标签：补成「工资」，不然一保存就被改成「其它收入」
        incomeSource: dir === 'income' ? (e.category || (e.incomeType === 'labor' ? '工资' : '')) : '',
        category: dir === 'expense' ? (e.category ?? '') : '',
        channel: e.channel ?? '',
        toChannel: dir === 'transfer' ? (e.toChannel ?? '') : '',
        refund: dir === 'expense' && !!e.refund,
        refundOf: e.refundOf,
        note: e.note ?? '',
        date: e.date,
        source: e.source,
        evalWorth: e.evalWorth,
      },
    };
  }
  if (req.kind === 'refund') {
    const e = req.of;
    const label = e.note || catMeta(e.type).label;
    return {
      auto: false,
      draft: {
        ...base,
        refund: true, refundOf: e.id,
        expr: toExpr(e.amount),
        type: e.type ?? 'other',
        category: e.category ?? '',
        // 钱默认退回原来付款的那个账户
        channel: findAccount(accounts, e.channel)?.name ?? '',
        note: `${label}退款`.slice(0, 24),
      },
    };
  }
  if (req.kind === 'card') {
    const c = req.of;
    const channel = findAccount(accounts, c.channel)?.name ?? '';
    return {
      // 账户还是预选的那个（没动过）：切方向时照样跟着换
      auto: !!channel && channel === defaultAccountFor(entries, accounts, c.direction),
      draft: {
        ...base,
        direction: c.direction,
        expr: c.amount > 0 ? toExpr(c.amount) : '',
        type: c.direction === 'expense' ? c.type : 'other',
        incomeSource: c.direction === 'income' ? guessIncomeSource(c, settings.ledgerIncomeSources ?? DEFAULT_INCOME_SOURCES) || (c.category ?? '') : '',
        category: c.direction === 'expense' ? (c.category ?? '') : '',
        channel,
        toChannel: c.direction === 'transfer' ? (findAccount(accounts, c.toChannel)?.name ?? '') : '',
        refund: c.direction === 'expense' && !!c.refund,
        note: c.note,
        date: c.date ?? today,
      },
    };
  }
  const p = req.parsed ?? null;
  const direction: Dir = req.direction ?? p?.direction ?? 'expense';
  const given = req.channel ?? p?.channel ?? '';
  const sources = settings.ledgerIncomeSources ?? DEFAULT_INCOME_SOURCES;
  return {
    auto: !given,
    draft: {
      ...base,
      direction,
      expr: p?.amount ? toExpr(p.amount) : '',
      type: p?.type ?? (p ? 'other' : 'food'),
      incomeSource: p && direction === 'income' ? guessIncomeSource(p, sources) : '',
      category: direction === 'expense' ? (p?.category ?? '') : '',
      channel: given || defaultAccountFor(entries, accounts, direction),
      toChannel: direction === 'transfer' ? (req.toChannel ?? p?.toChannel ?? '') : '',
      refund: direction === 'expense' && !!p?.refund,
      note: p?.note ?? req.note ?? '',
      date: p?.date ?? today, // 「昨天买的…」直接落到昨天
      source: req.source ?? 'manual',
    },
  };
}

/** 表单里填的 → 助手的确认卡（不落账） */
function cardOf(d: EntryDraft, x: { amount: number; category?: string; incomeSource: string }, today: string): LedgerDraft {
  const expense = d.direction === 'expense';
  const category = expense ? x.category : d.direction === 'income' ? x.incomeSource : '';
  return {
    kind: 'ledger', direction: d.direction, amount: x.amount, note: d.note.trim(),
    type: expense ? d.type : 'other', incomeType: d.direction === 'income' ? incomeTypeFromSource(x.incomeSource) : 'other',
    channel: d.channel,
    ...(d.direction === 'transfer' ? { toChannel: d.toChannel } : {}),
    ...(category ? { category } : {}),
    ...(expense && d.refund ? { refund: true } : {}),
    ...(d.date !== today ? { date: d.date } : {}),
  };
}

export function EntrySheet({ request, onClose, onDone, onDraft, onRefund, onManageAccounts, $ }: {
  request: EntryRequest | null;
  onClose: () => void;
  onDone: (r: EntryDone) => void;
  /** 有它 = 从助手那边开的：新记的交回一张草稿，不落账（改账照样直接改） */
  onDraft?: (d: LedgerDraft) => void;
  /** 改一笔支出时点了「记一笔退款」：页面关掉这张，另开一张退款 */
  onRefund?: (entry: LedgerEntry) => void;
  /** 选账户时点了「管理」：把填到一半的表交出去，页面切到账户页，回来用 resume 接着填 */
  onManageAccounts?: (parked: ParkedEntry) => void;
  $: string;
}) {
  const {
    settings, ledgerEntries, ledgerAccounts, updateSettings,
    addLedgerEntry, updateLedgerEntry, deleteLedgerEntry, rewardForLedgerEntry, addAsset,
  } = useAppStore(useShallow(s => ({
    settings: s.settings, ledgerEntries: s.ledgerEntries, ledgerAccounts: s.ledgerAccounts, updateSettings: s.updateSettings,
    addLedgerEntry: s.addLedgerEntry, updateLedgerEntry: s.updateLedgerEntry, deleteLedgerEntry: s.deleteLedgerEntry,
    rewardForLedgerEntry: s.rewardForLedgerEntry, addAsset: s.addAsset,
  })));

  const [draft, setDraft] = useState<EntryDraft | null>(null);
  const [editing, setEditing] = useState<LedgerEntry | null>(null);
  const [mode, setMode] = useState<EntryMode>('new');
  /** 解析出来的草稿：默认收着键盘 */
  const [parsed, setParsed] = useState(false);
  /** 账户是预选的、用户还没碰过：切方向时跟着换成那个方向常用的账户 */
  const autoChannel = useRef(false);
  const [pad, setPad] = useState(false);
  const { yielding, stop: stopTyping, bind: typingBind } = useTyping(!!request);
  const [bad, setBad] = useState(0);
  const [picking, setPicking] = useState<null | 'day' | 'main' | 'from' | 'to'>(null);
  /** ＋细分 / ＋新来源 里打了、还没点对勾的字：直接保存也算数 */
  const typedTag = useRef('');
  // 保存进行中闸——双击会记两笔。state 给按钮变灰，ref 挡同一 tick 的第二下（state 还没来得及重渲）
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);

  // 只在「来了一个新请求」时填表；关着的时候留着上一张的内容，让收起动画不闪空
  useEffect(() => {
    if (!request) return;
    const st = useAppStore.getState();
    let d: EntryDraft;
    if (request.kind === 'resume') {
      const p = request.parked;
      // 去账户页改过名 / 删掉了的账户别再带回来
      const alive = (n: string) => findAccount(st.ledgerAccounts, n)?.name ?? '';
      d = { ...p.draft, channel: alive(p.draft.channel), toChannel: alive(p.draft.toChannel) };
      autoChannel.current = p.auto;
      setEditing(p.editing); setMode(p.mode); setParsed(p.parsed);
    } else {
      const built = buildDraft(request, st.ledgerEntries, st.ledgerAccounts, st.settings);
      d = built.draft;
      autoChannel.current = built.auto;
      setEditing(request.kind === 'edit' ? request.entry : null);
      setMode(request.kind === 'card' ? 'new' : request.kind);
      setParsed(request.kind === 'card' || (request.kind === 'new' && !!request.parsed));
    }
    setDraft(d);
    // 手动记：键盘直接升起。改账 / 核对解析结果：收着，点金额才弹——不然半张表被挡住
    setPad(!d.expr);
    setPicking(null); setErr(null); setConfirmDel(false);
    typedTag.current = '';
  }, [request]);

  const up = (patch: Partial<EntryDraft>) => setDraft(d => (d ? { ...d, ...patch } : d));
  const incomeSources = settings.ledgerIncomeSources ?? DEFAULT_INCOME_SOURCES;
  const subs = useMemo(
    () => (draft?.direction === 'expense' ? subChoices(draft.type, ledgerEntries, settings.ledgerCategories, draft.category) : []),
    [draft?.direction, draft?.type, draft?.category, ledgerEntries, settings.ledgerCategories],
  );
  const markedDays = useMemo(() => new Set(ledgerEntries.filter(e => e.direction !== 'adjust').map(e => e.date)), [ledgerEntries]);
  const addOption = (key: 'ledgerIncomeSources' | 'ledgerCategories', cur: readonly string[]) =>
    (v: string) => { if (!cur.includes(v)) void updateSettings({ [key]: [...cur, v] } as Partial<Settings>); };

  const switchDirection = (dir: Dir) => {
    typedTag.current = '';
    setDraft(d => {
      if (!d || d.direction === dir) return d;
      const next: EntryDraft = { ...d, direction: dir };
      if (autoChannel.current) next.channel = defaultAccountFor(ledgerEntries, ledgerAccounts, dir);
      if (dir !== 'transfer') next.toChannel = '';
      if (dir !== 'expense') { next.refund = false; next.refundOf = undefined; }
      return next;
    });
  };
  const pickAccount = (name: string) => {
    if (picking === 'to') { up({ toChannel: name }); return; }
    autoChannel.current = false;
    up({ channel: name });
    // 转账先选了转出、转入还空着：接着问另一头
    if (picking === 'from' && name && !draft?.toChannel) window.setTimeout(() => setPicking('to'), 240);
  };

  const today = toLocalDateKey();
  const amount = draft ? evalExpr(draft.expr) : 0;
  const isTransfer = draft?.direction === 'transfer';
  const transferOk = !isTransfer || (!!draft?.channel && !!draft?.toChannel && draft.channel !== draft.toChannel);
  const canSave = !!draft && amount > 0 && transferOk && !saving;
  const repay = isTransfer && isDebtKind(findAccount(ledgerAccounts, draft?.toChannel)?.kind);
  const isEdit = mode === 'edit' && !!editing;
  /** 只交回草稿：加点 / 登记资产 / 值不值得 这些落账那一刻才结算的都不出现 */
  const asCard = !!onDraft && !isEdit;
  const account = findAccount(ledgerAccounts, draft?.channel);
  const refunded = draft?.refundOf ? ledgerEntries.find(e => e.id === draft.refundOf) : undefined;
  const padUp = pad && !yielding;

  // 这笔排在它那个账户上次对账之前 → 不影响现在的余额，提示一句（免得补记了旧账发现余额没动）
  const covered = useMemo(() => {
    if (!draft) return false;
    const probe = {
      id: editing?.id ?? '\u0000draft', direction: draft.direction, amount: 1, currency: '', date: draft.date, source: 'manual',
      createdAt: editing?.createdAt ?? new Date(),
      ...(draft.channel ? { channel: draft.channel } : {}),
      ...(draft.direction === 'transfer' && draft.toChannel ? { toChannel: draft.toChannel } : {}),
    } as LedgerEntry;
    return coveredByAnchor(probe, ledgerEntries);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft?.direction, draft?.date, draft?.channel, draft?.toChannel, editing, ledgerEntries]);

  const save = async (again = false) => {
    if (!draft || !canSave || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setErr(null);
    try {
      const note = draft.note.trim() || undefined;
      // 打在「＋」里还没点对勾的那个也算（并且记进常用里）
      const typed = typedTag.current;
      const category = (draft.direction === 'expense' && typed ? typed : draft.category).trim() || undefined;
      const incomeSource = (draft.direction === 'income' && typed ? typed : draft.incomeSource).trim();
      if (typed && draft.direction === 'expense') addOption('ledgerCategories', settings.ledgerCategories ?? [])(typed);
      if (typed && draft.direction === 'income') addOption('ledgerIncomeSources', incomeSources)(typed);
      if (asCard) { onDraft(cardOf(draft, { amount, category, incomeSource }, today)); return; }
      if (isEdit && editing) {
        const patch: LedgerEntryPatch = draft.direction === 'transfer'
          ? { direction: 'transfer', amount, date: draft.date, note, channel: draft.channel, toChannel: draft.toChannel }
          : draft.direction === 'income'
            ? {
                direction: 'income', amount, date: draft.date, note, channel: draft.channel || undefined,
                incomeType: incomeTypeFromSource(incomeSource), category: incomeSource || undefined,
              }
            : {
                direction: 'expense', amount, date: draft.date, note, channel: draft.channel || undefined,
                type: draft.type, category,
                refund: draft.refund || undefined, evalWorth: draft.refund ? undefined : draft.evalWorth,
              };
        const saved = await updateLedgerEntry(editing.id, patch);
        if (!saved) { setErr('没改成——检查一下金额、日期和账户'); return; }
        onDone({ kind: 'edit', summary: '', date: saved.date, id: saved.id });
        return;
      }
      const base = { amount, date: draft.date, source: draft.source, note };
      let saved: LedgerEntry;
      if (draft.direction === 'transfer') {
        saved = await addLedgerEntry({ direction: 'transfer', ...base, channel: draft.channel, toChannel: draft.toChannel });
      } else if (draft.direction === 'income') {
        saved = await addLedgerEntry({
          direction: 'income', ...base,
          incomeType: incomeTypeFromSource(incomeSource),
          category: incomeSource || undefined,
          channel: draft.channel || undefined,
        });
      } else {
        saved = await addLedgerEntry({
          direction: 'expense', ...base,
          type: draft.type,
          category,
          channel: draft.channel || undefined,
          ...(draft.refund
            ? { refund: true, ...(draft.refundOf ? { refundOf: draft.refundOf } : {}) }
            : { attribute: isGrowthCategory(draft.type) ? draft.attribute : undefined, evalWorth: draft.evalWorth }),
        });
      }
      // 转账 / 退款这里是空操作（store 里只奖励真实的支出和收入）
      await rewardForLedgerEntry(saved, { attribute: draft.attribute, attrPoints: draft.attrPoints, evalWorth: draft.evalWorth });
      const withAsset = saved.direction === 'expense' && !saved.refund && draft.registerAsset && amount >= ASSET_FROM;
      if (withAsset) {
        await addAsset({ name: saved.note || copyText('新资产'), category: 'other', price: amount, purchaseDate: saved.date, status: 'inuse', linkedEntryId: saved.id });
      }
      const label = draft.direction === 'transfer'
        ? `${draft.channel} → ${draft.toChannel}`
        : draft.note.trim()
          || (draft.direction === 'income' ? incomeSource : category || catMeta(draft.type).label)
          || (draft.direction === 'income' ? '收入' : '支出');
      const sign = draft.direction === 'transfer' ? '' : draft.direction === 'income' || draft.refund ? '+' : '−';
      const summary = `${sign}${$}${fmtMoney(amount)} · ${label}`;
      if (again) {
        // 接着记：类别 / 账户 / 日期留着，金额 / 备注 / 细分清空
        typedTag.current = '';
        up({ expr: '', note: '', category: '', refund: false, refundOf: undefined, evalWorth: undefined, attribute: undefined, attrPoints: 1, registerAsset: false });
        showLkToast({
          text: `记好了：${summary}`,
          ...(withAsset ? {} : { action: { label: '撤销', run: () => deleteLedgerEntry(saved.id) } }),
        });
      }
      onDone({ kind: 'create', summary, date: saved.date, id: saved.id, more: again });
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : '没存上，再试一次');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const removeEntry = async () => {
    if (!editing || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    try {
      await deleteLedgerEntry(editing.id);
      setConfirmDel(false);
      onDone({ kind: 'delete', summary: '', date: editing.date });
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const setExpr = (expr: string) => up({ expr });
  const shake = () => setBad(n => n + 1);
  const goLabel = saving ? '保存中' : amount > 0 && !transferOk ? '选好两头账户' : asCard ? '写好了' : isEdit || parsed ? '保存' : '完成';
  // 有没算完的式子时键盘上是「=」；算出来 ≤ 0 就存不了
  useKeypadKeys(!!request && padUp && !picking && !confirmDel, {
    expr: draft?.expr ?? '', onExpr: setExpr, onBad: shake, onGo: () => void save(), goDisabled: !canSave,
  });

  const title = mode === 'edit' ? '改这一笔' : mode === 'refund' ? '记一笔退款' : parsed ? '核对一下' : '记一笔';
  const editedLabel = editing
    ? (editing.note || (editing.direction === 'income' ? (editing.category || INCOME_META[editing.incomeType ?? 'other'].label)
        : editing.direction === 'transfer' ? '转账' : catMeta(editing.type).label))
    : '';
  const day = draft ? dayChip(draft.date, today) : { main: '' };
  const expense = draft?.direction === 'expense';
  const canGrow = !isEdit && !asCard && expense && !draft?.refund && isGrowthCategory(draft?.type);
  const canAsset = !isEdit && !asCard && expense && !draft?.refund && amount >= ASSET_FROM;
  const canEval = !asCard && expense && !draft?.refund && !!settings.spendEvalEnabled;
  const evalRow = draft && canEval && (
    <div className="flex items-center gap-2" role="group" aria-label="这笔值得吗">
      <span className="lk-lbl mr-1">这笔值得吗？</span>
      {(['worth', 'notWorth'] as const).map(w => (
        <button key={w} type="button" className="lk-chip lk-s" aria-pressed={draft.evalWorth === w} onClick={() => up({ evalWorth: draft.evalWorth === w ? undefined : w })}>{w === 'worth' ? '值得' : '不值'}</button>
      ))}
      {!isEdit && draft.evalWorth === 'worth' && <span className="lk-lbl" style={{ color: 'var(--lk-good)' }}>+1 SP</span>}
    </div>
  );

  return (
    <>
      <SheetModal
        isOpen={!!request}
        onClose={onClose}
        busy={saving}
        title={title}
        tight
        titleSide={draft && mode !== 'refund' ? (
          <div className="lk"><LkSeg items={DIRS} value={draft.direction} onChange={switchDirection} label="这一笔是" /></div>
        ) : undefined}
        footer={padUp || yielding ? undefined : (
          <div className="lk lk-form lk-btns">
            {isEdit && <LkBtn tone="dng" disabled={saving} onClick={() => setConfirmDel(true)}>删除</LkBtn>}
            <LkBtn tone="pri" main disabled={!canSave || isPending(draft?.expr ?? '')} onClick={() => void save()}>
              {saving ? '保存中…' : amount > 0 && !transferOk ? '先选好转出和转入的账户' : asCard ? '写好了' : isEdit ? '保存修改' : '保存'}
            </LkBtn>
          </div>
        )}
        dock={
          <AnimatePresence initial={false}>
            {padUp && draft && (
              <motion.div key="pad" initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} transition={springSoft} style={{ overflow: 'hidden' }}>
                <LkKeypad
                  expr={draft.expr} onExpr={setExpr} onBad={shake}
                  goLabel={goLabel} goDisabled={!canSave} onGo={() => void save()}
                  side={mode === 'new' && !parsed && !asCard ? { label: '再记', run: () => void save(true), disabled: !canSave } : { label: '收起', run: () => setPad(false) }}
                />
              </motion.div>
            )}
          </AnimatePresence>
        }
      >
        {draft && (
          <div className="lk lk-form space-y-3" data-testid="entry-form" {...typingBind}>
            {/* 退某一笔：类别 / 细分跟着原来那笔走（冲减的就是它），不用再选一遍 */}
            {expense && refunded && mode === 'refund' && (
              <LkHint icon="refund">
                {`退 ${dayChip(refunded.date, today).main}的「${refunded.note || refunded.category || catMeta(refunded.type).label}」${$}${fmtMoney(refunded.amount)} · 冲减${catMeta(refunded.type).label}支出，不算收入`}
              </LkHint>
            )}
            {expense && !(refunded && mode === 'refund') && (
              <>
                <LkCategories value={draft.type} onChange={type => { typedTag.current = ''; up({ type, category: draft.type === type ? draft.category : '' }); }} />
                <LkChips
                  key={draft.type} scroll label="细分" options={subs} value={draft.category} onChange={category => up({ category })}
                  onAdd={addOption('ledgerCategories', settings.ledgerCategories ?? [])} addLabel="细分" addPlaceholder="如：夜宵"
                  onTyping={t => { typedTag.current = t; }}
                />
              </>
            )}

            {draft.direction === 'income' && (
              <div className="space-y-2">
                <div className="lk-lbl">来源</div>
                <LkChips
                  label="来源" options={incomeSources} value={draft.incomeSource} onChange={incomeSource => up({ incomeSource })}
                  onAdd={addOption('ledgerIncomeSources', incomeSources)} addLabel="新来源" addPlaceholder="如：稿费"
                  onTyping={t => { typedTag.current = t; }}
                />
                {!isEdit && incomeTypeFromSource(draft.incomeSource) === 'labor' && <LkHint tone="good" icon="coin">{draft.incomeSource}算劳动所得 · 记下 +10 SP</LkHint>}
              </div>
            )}

            {isTransfer && (
              <>
                <TransferEnds
                  from={draft.channel} to={draft.toChannel} need={amount > 0} $={$} onPick={setPicking}
                  onSwap={() => { autoChannel.current = false; up({ channel: draft.toChannel, toChannel: draft.channel }); }}
                />
                {repay
                  ? <LkHint>转进{findAccount(ledgerAccounts, draft.toChannel)?.name} = <b>还款</b>：欠款变少，不算支出（刷卡那天已经算过了）</LkHint>
                  : !transferOk && <p className="lk-fine">钱在自己的账户之间挪：不算收入也不算支出。付给别人的，记成支出。</p>}
              </>
            )}

            {/* 学习（成长类别）→ 自选属性加点（奖励只在落账那一刻结算一次，改的时候不再出现） */}
            {canGrow && (
              <div className="lk-card lk-s soft">
                <div className="flex items-center justify-between gap-2">
                  <span className="lk-lbl" aria-live="polite">
                    {draft.attribute ? `${settings.attributeNames[draft.attribute]} +${draft.attrPoints} · 每天封顶 +2` : '这笔学习，让哪一维成长？'}
                  </span>
                  <span className="flex gap-1" role="group" aria-label="加几点">
                    {[1, 2].map(p => (
                      <button key={p} type="button" className="lk-chip lk-s" disabled={!draft.attribute} aria-pressed={!!draft.attribute && draft.attrPoints === p} style={draft.attribute ? undefined : { opacity: 0.45 }} onClick={() => up({ attrPoints: p })}>+{p}</button>
                    ))}
                  </span>
                </div>
                <div className="lk-chips mt-2" role="group" aria-label="成长属性">
                  {ATTR_IDS.map(id => (
                    <button key={id} type="button" className="lk-chip lk-s" aria-pressed={draft.attribute === id} onClick={() => up({ attribute: draft.attribute === id ? undefined : id })}>{settings.attributeNames[id]}</button>
                  ))}
                </div>
              </div>
            )}
            {/* 流→存桥接：大额支出可登记为固定资产 */}
            {canAsset && (
              <div className="lk-card lk-s soft !py-0">
                <LkCheckRow checked={draft.registerAsset} onChange={registerAsset => up({ registerAsset })} label="同时登记为固定资产" sub="之后在「资产」里看日均成本" />
              </div>
            )}
            {!isEdit && evalRow}

            <div className="lk-metas">
              {!isTransfer && (
                <LkMeta
                  icon={account ? accountIcon(account) : 'wallet'} text={account ? account.name : draft.channel || '不指定账户'} dim={account?.tail}
                  aria-label={`${draft.direction === 'income' ? '收到' : draft.refund ? '退回' : '付款'}账户：${account?.name ?? '不指定'}`}
                  onClick={() => setPicking('main')}
                />
              )}
              <LkMeta icon="cal" text={day.main} dim={day.sub} aria-label={`日期：${dayText(draft.date, today)}`} onClick={() => setPicking('day')} />
              {/* 退款 / 报销：钱回到账户、冲减这一类的支出（不算收入——算收入的话预算和「攒下」都会虚高） */}
              {expense && mode !== 'refund' && (
                <LkMeta icon="refund" text="退款" chevron={false} pressed={draft.refund} onClick={() => up({ refund: !draft.refund, ...(draft.refund ? { refundOf: undefined } : {}) })} />
              )}
            </div>
            {expense && draft.refund && mode !== 'refund' && <LkHint tone="good" icon="refund">退款 / 报销：钱回到账户，冲减「{catMeta(draft.type).label}」的支出，不算收入</LkHint>}
            {covered && (
              <LkHint tone="warn" data-testid="anchor-hint">
                这一天在账户上次对账之前：会算进当时的收支，但不改变现在的余额（对账那一刻已经包含它了）
              </LkHint>
            )}

            <AmountDock>
              <AmountBar
                expr={draft.expr} onExpr={setExpr} note={draft.note} onNote={note => up({ note })} $={$}
                on={padUp} onActivate={() => { stopTyping(); setPad(true); }} bad={bad} autoFocus={mode === 'new' && !parsed}
              />
            </AmountDock>

            {/* 改账才有的几样，放在金额后面；键盘升着时先收起来 */}
            {isEdit && editing && !padUp && (
              <>
                {evalRow}
                {editing.direction === 'expense' && !editing.refund && onRefund && (
                  <button type="button" className="lk-linkrow lk-s" onClick={() => onRefund(editing)}>
                    <LkIcon name="refund" size={18} /><span className="min-w-0 flex-1">后来退款 / 报销了？记一笔退款</span><LkIcon name="right" size={17} sw={2.2} />
                  </button>
                )}
                <p className="lk-fine">改动不会重算这笔当时拿到的奖励。</p>
              </>
            )}
            {err && <p className="lk-err" role="alert">{err}</p>}
          </div>
        )}
      </SheetModal>

      <DayPicker open={picking === 'day'} onClose={() => setPicking(null)} value={draft?.date ?? today} onPick={date => up({ date })} today={today} marked={markedDays} />
      <AccountPop
        open={picking === 'main' || picking === 'from' || picking === 'to'} onClose={() => setPicking(null)}
        title={picking === 'from' ? '从哪个账户转出' : picking === 'to' ? '转到哪个账户' : draft?.direction === 'income' ? '收到哪个账户' : draft?.refund ? '退回哪个账户' : '从哪个账户付'}
        value={(picking === 'to' ? draft?.toChannel : draft?.channel) ?? ''}
        exclude={picking === 'from' ? draft?.toChannel || undefined : picking === 'to' ? draft?.channel || undefined : undefined}
        allowNone={picking === 'main'} onPick={pickAccount} today={today} $={$}
        onManage={onManageAccounts && draft ? () => onManageAccounts({ draft, mode, editing, auto: autoChannel.current, parsed }) : undefined}
      />

      <ConfirmDialog
        isOpen={confirmDel}
        tone="danger"
        title="删除这一笔？"
        description={editing
          ? `${editedLabel} · ${$}${fmtMoney(editing.amount)}${editing.reward && (editing.reward.sp > 0 || editing.reward.attr) ? '。当时拿到的记账奖励会一并收回。' : ''}`
          : undefined}
        confirmText="删除"
        busy={saving}
        onConfirm={() => void removeEntry()}
        onCancel={() => setConfirmDel(false)}
      />
    </>
  );
}
