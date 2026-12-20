/**
 * EntrySheet — 记一笔的确认卡 / 改一笔（第 38 批 k 从 pages/Ledger 拆出来）。
 *
 * 三种来路共用这一张卡：
 *   · new    一句话 / 拍小票解析出来的草稿，或空着点「记一笔」手动填；
 *   · refund 从一笔支出点「这笔退款了」：带着原来的类目 / 账户 / 金额开一张退款；
 *   · edit   点流水里的一行：金额 / 日期 / 账户 / 类目 / 备注照改，奖励不重算（以前只能删了重记）。
 *
 * 三种方向：支出（可标成退款 / 报销）、收入、转账（钱在自己的账户之间挪，含还信用卡——不算收入也不算支出）。
 *
 * 排布口径（PRD_V2.6 §6）：按**填写频次**排，不按数据结构排——方向、金额、类目、账户、日期在前，
 * 备注沉底（可选自由文本，不该卡在结构化字段中间）。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, toLocalDateKey, type LedgerEntryPatch } from '@/store';
import { SheetModal } from '@/components/SheetModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AccountPicker } from '@/components/ledger/AccountPicker';
import { TagPicker, DateQuickPicker } from '@/components/ledger/pickers';
import {
  catMeta, CATEGORY_KEYS, isGrowthCategory, fmtMoney, fmtPlain, sanitizeMoneyInput, moneyFromInput,
  DEFAULT_INCOME_SOURCES, incomeTypeFromSource, INCOME_META,
} from '@/utils/ledgerFormat';
import { coveredByAnchor } from '@/utils/ledgerMath';
import { defaultAccountFor, findAccount, isDebtKind } from '@/utils/ledgerAccounts';
import type { LedgerParsed } from '@/utils/ledgerParse';
import type { AttributeId, LedgerAccount, LedgerEntry, LedgerExpenseType, Settings, SpendWorth } from '@/types';

type Dir = 'expense' | 'income' | 'transfer';
const DIRS: Array<{ key: Dir; label: string }> = [
  { key: 'expense', label: '支出' }, { key: 'income', label: '收入' }, { key: 'transfer', label: '转账' },
];
const ATTR_IDS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];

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
  | { kind: 'edit'; entry: LedgerEntry };

export interface EntryDone {
  kind: 'create' | 'edit' | 'delete';
  /** 落账摘要（给庆祝弹层当标题）；改 / 删没有 */
  summary: string;
  /** 这笔落在哪天（页面跳到那个月） */
  date: string;
}

interface Draft {
  direction: Dir;
  amount: string;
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
function guessIncomeSource(p: LedgerParsed, sources: readonly string[]): string {
  const hay = `${p.category ?? ''} ${p.note ?? ''}`;
  const hit = sources.find(s => s && hay.includes(s));
  if (hit) return hit;
  return p.incomeType === 'labor' && sources.includes('工资') ? '工资' : '';
}

function buildDraft(
  req: EntryRequest, entries: readonly LedgerEntry[], accounts: readonly LedgerAccount[], settings: Settings,
): { draft: Draft; auto: boolean } {
  const today = toLocalDateKey();
  const base: Draft = {
    direction: 'expense', amount: '', type: 'food', incomeSource: '', category: '', channel: '', toChannel: '',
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
        amount: fmtPlain(e.amount),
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
        amount: fmtPlain(e.amount),
        type: e.type ?? 'other',
        category: e.category ?? '',
        // 钱默认退回原来付款的那个账户
        channel: findAccount(accounts, e.channel)?.name ?? '',
        note: `${label}退款`.slice(0, 24),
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
      amount: p?.amount ? fmtPlain(p.amount) : '',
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

const chipOn = 'bg-primary/10 border-primary/40 text-primary';
const chipOff = 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-400';
const labelCls = 'text-xs text-gray-500 dark:text-gray-400';

export function EntrySheet({ request, onClose, onDone, onRefund, $ }: {
  request: EntryRequest | null;
  onClose: () => void;
  onDone: (r: EntryDone) => void;
  /** 改一笔支出时点了「这笔退款了」：页面关掉这张，另开一张退款 */
  onRefund?: (entry: LedgerEntry) => void;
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

  const [draft, setDraft] = useState<Draft | null>(null);
  const [editing, setEditing] = useState<LedgerEntry | null>(null);
  const [mode, setMode] = useState<EntryRequest['kind']>('new');
  /** 账户是预选的、用户还没碰过：切方向时跟着换成那个方向常用的账户 */
  const autoChannel = useRef(false);
  const [subCatOpen, setSubCatOpen] = useState(false);
  // 保存进行中闸——双击会记两笔。state 给按钮变灰，ref 挡同一 tick 的第二下（state 还没来得及重渲）
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [err, setErr] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);

  // 只在「来了一个新请求」时填表；关着的时候留着上一张的内容，让收起动画不闪空
  useEffect(() => {
    if (!request) return;
    const st = useAppStore.getState();
    const built = buildDraft(request, st.ledgerEntries, st.ledgerAccounts, st.settings);
    autoChannel.current = built.auto;
    setDraft(built.draft);
    setEditing(request.kind === 'edit' ? request.entry : null);
    setMode(request.kind);
    setSubCatOpen(!!built.draft.category);
    setErr(null);
    setConfirmDel(false);
  }, [request]);

  const up = (patch: Partial<Draft>) => setDraft(d => (d ? { ...d, ...patch } : d));
  const incomeSources = settings.ledgerIncomeSources ?? DEFAULT_INCOME_SOURCES;
  const subCategories = settings.ledgerCategories ?? [];
  const addOption = (key: 'ledgerIncomeSources' | 'ledgerCategories', cur: string[]) =>
    (v: string) => { if (!cur.includes(v)) void updateSettings({ [key]: [...cur, v] } as Partial<Settings>); };

  const switchDirection = (dir: Dir) => {
    setDraft(d => {
      if (!d || d.direction === dir) return d;
      const next: Draft = { ...d, direction: dir };
      if (autoChannel.current) next.channel = defaultAccountFor(ledgerEntries, ledgerAccounts, dir);
      if (dir !== 'transfer') next.toChannel = '';
      if (dir !== 'expense') { next.refund = false; next.refundOf = undefined; }
      return next;
    });
  };
  const pickChannel = (name: string) => { autoChannel.current = false; up({ channel: name }); };

  const amount = draft ? moneyFromInput(draft.amount) : 0;
  const isTransfer = draft?.direction === 'transfer';
  const transferOk = !isTransfer || (!!draft?.channel && !!draft?.toChannel && draft.channel !== draft.toChannel);
  const canSave = !!draft && amount > 0 && transferOk && !saving;
  const repay = isTransfer && isDebtKind(findAccount(ledgerAccounts, draft?.toChannel)?.kind);
  const isEdit = mode === 'edit' && !!editing;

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

  const save = async () => {
    if (!draft || !canSave || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setErr(null);
    try {
      const note = draft.note.trim() || undefined;
      if (isEdit && editing) {
        const patch: LedgerEntryPatch = draft.direction === 'transfer'
          ? { direction: 'transfer', amount, date: draft.date, note, channel: draft.channel, toChannel: draft.toChannel }
          : draft.direction === 'income'
            ? {
                direction: 'income', amount, date: draft.date, note, channel: draft.channel || undefined,
                incomeType: incomeTypeFromSource(draft.incomeSource), category: draft.incomeSource.trim() || undefined,
              }
            : {
                direction: 'expense', amount, date: draft.date, note, channel: draft.channel || undefined,
                type: draft.type, category: draft.category.trim() || undefined,
                refund: draft.refund || undefined, evalWorth: draft.refund ? undefined : draft.evalWorth,
              };
        const saved = await updateLedgerEntry(editing.id, patch);
        if (!saved) { setErr('没改成——检查一下金额、日期和账户'); return; }
        onDone({ kind: 'edit', summary: '', date: saved.date });
        return;
      }
      const base = { amount, date: draft.date, source: draft.source, note };
      let saved: LedgerEntry;
      if (draft.direction === 'transfer') {
        saved = await addLedgerEntry({ direction: 'transfer', ...base, channel: draft.channel, toChannel: draft.toChannel });
      } else if (draft.direction === 'income') {
        saved = await addLedgerEntry({
          direction: 'income', ...base,
          incomeType: incomeTypeFromSource(draft.incomeSource),
          category: draft.incomeSource.trim() || undefined,
          channel: draft.channel || undefined,
        });
      } else {
        saved = await addLedgerEntry({
          direction: 'expense', ...base,
          type: draft.type,
          category: draft.category.trim() || undefined,
          channel: draft.channel || undefined,
          ...(draft.refund
            ? { refund: true, ...(draft.refundOf ? { refundOf: draft.refundOf } : {}) }
            : { attribute: isGrowthCategory(draft.type) ? draft.attribute : undefined, evalWorth: draft.evalWorth }),
        });
      }
      // 转账 / 退款这里是空操作（store 里只奖励真实的支出和收入）
      await rewardForLedgerEntry(saved, { attribute: draft.attribute, attrPoints: draft.attrPoints, evalWorth: draft.evalWorth });
      if (saved.direction === 'expense' && !saved.refund && draft.registerAsset) {
        await addAsset({ name: saved.note || '新资产', category: 'other', price: amount, purchaseDate: saved.date, status: 'inuse', linkedEntryId: saved.id });
      }
      const label = draft.direction === 'transfer'
        ? `${draft.channel} → ${draft.toChannel}`
        : draft.note.trim()
          || (draft.direction === 'income' ? draft.incomeSource.trim() : draft.category.trim() || draft.channel)
          || (draft.direction === 'income' ? '收入' : draft.refund ? '退款' : '支出');
      const sign = draft.direction === 'transfer' ? '' : draft.direction === 'income' || draft.refund ? '+' : '−';
      onDone({ kind: 'create', summary: `${sign}${$}${fmtMoney(amount)} · ${label}`, date: saved.date });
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

  const title = mode === 'edit' ? '改这一笔' : mode === 'refund' ? '记一笔退款' : '确认这一笔';
  const saveLabel = saving ? '保存中…'
    : amount > 0 && !transferOk ? '先选好转出和转入的账户'
    : isEdit ? '保存修改' : '保存';
  const primaryBtn = 'py-3.5 rounded-2xl font-bold text-sm bg-primary text-white disabled:opacity-40 active:scale-[0.98]';
  const editedLabel = editing
    ? (editing.note || (editing.direction === 'income' ? (editing.category || INCOME_META[editing.incomeType ?? 'other'].label)
        : editing.direction === 'transfer' ? '转账' : catMeta(editing.type).label))
    : '';

  return (
    <>
      <SheetModal
        isOpen={!!request}
        onClose={onClose}
        busy={saving}
        title={title}
        footer={
          isEdit ? (
            <div className="flex gap-2">
              <button
                type="button" onClick={() => setConfirmDel(true)} disabled={saving}
                className="shrink-0 px-5 py-3.5 rounded-2xl font-bold text-sm text-red-500 bg-red-50 dark:bg-red-900/20 disabled:opacity-40 active:scale-[0.98]"
              >
                删除
              </button>
              <button type="button" onClick={() => void save()} disabled={!canSave} className={`flex-1 min-w-0 ${primaryBtn}`}>{saveLabel}</button>
            </div>
          ) : (
            <button type="button" onClick={() => void save()} disabled={!canSave} className={`w-full ${primaryBtn}`}>{saveLabel}</button>
          )
        }
      >
        {draft && (
          <div className="p5-ledgerform space-y-3" data-testid="entry-form">
            {/* 方向：选中态用**实底**而不是 primary/10 淡染——淡染在黄频道（浅底 + 橙字）几乎读不出选没选中，
                而这是整张表最不能猜错的一位 */}
            <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="这一笔是">
              {DIRS.map(d => (
                <button
                  key={d.key} type="button" aria-pressed={draft.direction === d.key}
                  onClick={() => switchDirection(d.key)}
                  className={`rounded-lg border py-1.5 text-xs font-bold transition-colors ${
                    draft.direction === d.key ? 'border-primary bg-primary text-white' : chipOff
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>

            {/* 金额。手动填才自动弹键盘：解析出金额时用户是来核对的，键盘一弹半张卡被盖住 */}
            <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-4 py-2 dark:border-gray-700 dark:bg-gray-800">
              <span className="text-xl font-black text-gray-400">{$}</span>
              <input
                type="text" inputMode="decimal" autoFocus={mode === 'new' && !draft.amount}
                aria-label="金额"
                value={draft.amount}
                onChange={e => up({ amount: sanitizeMoneyInput(e.target.value) })}
                placeholder="0"
                className="min-w-0 flex-1 bg-transparent text-2xl font-black tabular-nums text-gray-900 outline-none dark:text-white"
              />
            </div>

            {draft.direction === 'expense' && (
              <>
                {/* 类别 */}
                <div className="flex flex-wrap gap-2">
                  {CATEGORY_KEYS.map(t => (
                    <button
                      key={t} type="button" onClick={() => up({ type: t })}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${draft.type === t ? chipOn : chipOff}`}
                    >
                      {catMeta(t).icon} {catMeta(t).label}
                    </button>
                  ))}
                </div>
                {/* 退款 / 报销：钱回到账户、冲减这一类的支出（不算收入——算收入的话预算和「攒下」都会虚高） */}
                <button
                  type="button" aria-pressed={draft.refund}
                  onClick={() => up({ refund: !draft.refund, ...(draft.refund ? { refundOf: undefined } : {}) })}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                    draft.refund
                      ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-300 dark:border-emerald-700 text-emerald-700 dark:text-emerald-300'
                      : 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-500'
                  }`}
                >
                  <span className={`w-4 h-4 rounded flex items-center justify-center text-[10px] flex-shrink-0 ${draft.refund ? 'bg-emerald-500 text-white' : 'border border-gray-300 dark:border-gray-600'}`}>
                    {draft.refund ? '✓' : ''}
                  </span>
                  <span className="min-w-0 text-left">这是退款 / 报销 <span className="font-normal opacity-70">钱回到账户，冲减这一类的支出</span></span>
                </button>
                <div className="space-y-1.5">
                  <div className={labelCls}>{draft.refund ? '退回到哪个账户' : '从哪个账户付'} <span className="text-gray-400 font-normal">可选</span></div>
                  <AccountPicker value={draft.channel} onChange={pickChannel} />
                </div>
              </>
            )}

            {draft.direction === 'income' && (
              <div className="space-y-1.5">
                <div className={labelCls}>来源</div>
                <TagPicker
                  options={incomeSources} value={draft.incomeSource}
                  onChange={v => up({ incomeSource: v })}
                  onAdd={addOption('ledgerIncomeSources', incomeSources)}
                  addPlaceholder="新来源" accent="emerald"
                />
                {!isEdit && incomeTypeFromSource(draft.incomeSource) === 'labor' && (
                  <div className="text-xs text-emerald-500 font-semibold">劳动所得 · 记账 +10 SP</div>
                )}
                <div className={`${labelCls} pt-1`}>到哪个账户 <span className="text-gray-400 font-normal">可选</span></div>
                <AccountPicker value={draft.channel} onChange={pickChannel} accent="emerald" />
              </div>
            )}

            {draft.direction === 'transfer' && (
              <div className="space-y-1.5">
                <div className={labelCls}>从哪个账户转出</div>
                <AccountPicker value={draft.channel} onChange={pickChannel} exclude={draft.toChannel || undefined} />
                <div className={`${labelCls} pt-1`}>转到哪个账户</div>
                <AccountPicker value={draft.toChannel} onChange={v => up({ toChannel: v })} exclude={draft.channel || undefined} />
                <p className="text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
                  {repay
                    ? '这是一笔还款：欠款减少，不算支出（当初刷卡时已经算过了），总余额不变。'
                    : '钱在自己的账户之间挪：不算收入也不算支出，总余额不变。付给别人的钱请记成支出。'}
                </p>
              </div>
            )}

            {/* 日期：今天 / 昨天 快捷 + 选择器（「补记昨天那笔」是最常见的动作之一） */}
            <div className="space-y-1.5">
              <div className={labelCls}>日期</div>
              <DateQuickPicker value={draft.date} onChange={d => up({ date: d })} />
              {covered && (
                <p className="text-[11px] leading-relaxed text-amber-600 dark:text-amber-400" data-testid="anchor-hint">
                  这一天在账户上次对账之前：这笔会算进当时的收支，但不改变现在的余额（对账那一刻已经包含它了）。
                </p>
              )}
            </div>

            {/* 学习（成长类目）→ 自选属性加点（奖励只在落账那一刻结算一次，改的时候不再出现） */}
            {!isEdit && draft.direction === 'expense' && !draft.refund && isGrowthCategory(draft.type) && (
              <div className="rounded-xl bg-emerald-50 dark:bg-emerald-900/15 border border-emerald-200 dark:border-emerald-800/40 p-3 space-y-2">
                <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  这笔学习投入，让哪一维成长？<span className="font-normal text-emerald-600/60"> 选了才加点</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ATTR_IDS.map(id => (
                    <button
                      key={id} type="button"
                      onClick={() => up({ attribute: draft.attribute === id ? undefined : id })}
                      className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                        draft.attribute === id
                          ? 'bg-emerald-500 text-white border-emerald-500'
                          : 'bg-white dark:bg-gray-800 border-emerald-200 dark:border-emerald-800/60 text-gray-500 dark:text-gray-400'
                      }`}
                    >
                      {settings.attributeNames[id]}
                    </button>
                  ))}
                </div>
                {draft.attribute && (
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-gray-500 dark:text-gray-400">加点</span>
                    {[1, 2].map(p => (
                      <button
                        key={p} type="button" onClick={() => up({ attrPoints: p })}
                        className={`w-7 h-7 rounded-lg font-bold transition-colors ${
                          draft.attrPoints === p ? 'bg-emerald-500 text-white' : 'bg-gray-100 dark:bg-gray-800 text-gray-500'
                        }`}
                      >+{p}</button>
                    ))}
                    <span className="text-gray-400">每日封顶 +2</span>
                  </div>
                )}
              </div>
            )}

            {/* 消费评估（spendEvalEnabled 开时显示） */}
            {draft.direction === 'expense' && !draft.refund && settings.spendEvalEnabled && (
              <div className="flex items-center gap-2">
                <span className={labelCls}>这笔值得吗？</span>
                {(['worth', 'notWorth'] as const).map(w => (
                  <button
                    key={w} type="button"
                    onClick={() => up({ evalWorth: draft.evalWorth === w ? undefined : w })}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${
                      draft.evalWorth === w
                        ? (w === 'worth'
                            ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-300 border-emerald-300 dark:border-emerald-700'
                            : 'bg-rose-100 dark:bg-rose-900/30 text-rose-600 dark:text-rose-300 border-rose-300 dark:border-rose-700')
                        : chipOff
                    }`}
                  >
                    {w === 'worth' ? '值得' : '不值'}
                  </button>
                ))}
                {!isEdit && draft.evalWorth === 'worth' && <span className="text-xs text-emerald-500 font-semibold">+1 SP</span>}
              </div>
            )}

            {/* 流→存桥接：大额支出可登记为固定资产 */}
            {!isEdit && draft.direction === 'expense' && !draft.refund && amount >= 300 && (
              <button
                type="button" aria-pressed={draft.registerAsset}
                onClick={() => up({ registerAsset: !draft.registerAsset })}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl border text-sm font-medium transition-colors ${
                  draft.registerAsset
                    ? 'bg-amber-50 dark:bg-amber-900/20 border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                    : 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-500'
                }`}
              >
                <span className={`w-4 h-4 rounded flex items-center justify-center text-[10px] flex-shrink-0 ${draft.registerAsset ? 'bg-amber-500 text-white' : 'border border-gray-300 dark:border-gray-600'}`}>
                  {draft.registerAsset ? '✓' : ''}
                </span>
                同时登记为固定资产
              </button>
            )}

            {/* 支出：细分类目（chips，可手动加；默认折叠） */}
            {draft.direction === 'expense' && (
              subCatOpen ? (
                <div className="space-y-1.5">
                  <div className={labelCls}>细分类目 <span className="text-gray-400 font-normal">可选</span></div>
                  <TagPicker
                    options={subCategories} value={draft.category}
                    onChange={v => up({ category: v })}
                    onAdd={addOption('ledgerCategories', subCategories)}
                    addPlaceholder="如：早餐"
                  />
                </div>
              ) : (
                <button
                  type="button" onClick={() => setSubCatOpen(true)}
                  className="text-xs font-semibold text-gray-400 hover:text-primary transition-colors"
                >
                  ＋ 细分类目（可选）
                </button>
              )
            )}

            {/* 备注沉底 */}
            <input
              value={draft.note}
              onChange={e => up({ note: e.target.value })}
              placeholder="备注（可选）"
              aria-label="备注"
              maxLength={60}
              className="w-full rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-sm text-gray-800 placeholder-gray-400 outline-none focus:border-primary dark:border-gray-700 dark:bg-gray-800 dark:text-white"
            />

            {isEdit && editing && (
              <div className="space-y-2 pt-1">
                {editing.direction === 'expense' && !editing.refund && onRefund && (
                  <button
                    type="button" onClick={() => onRefund(editing)}
                    className="w-full py-2 rounded-xl border border-dashed border-gray-300 dark:border-gray-600 text-xs font-semibold text-gray-500 dark:text-gray-400 hover:text-primary hover:border-primary/40 transition-colors"
                  >
                    ↩️ 这笔后来退款 / 报销了——记一笔退款
                  </button>
                )}
                <p className="text-[11px] text-gray-400 dark:text-gray-500">改动不会重算这笔当时拿到的奖励。</p>
              </div>
            )}

            {err && <p className="text-xs text-rose-500" role="alert">{err}</p>}
          </div>
        )}
      </SheetModal>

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
