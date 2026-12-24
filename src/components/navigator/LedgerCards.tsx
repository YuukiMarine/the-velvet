/**
 * LedgerCards — 聊天里的记账卡（第 38 批 t，样稿 D1 / D2 / D3）：记一笔 / 改一笔 / 小票 / 几笔账 / 预算提醒。
 *
 * 用记账页同一套零件画，颜色和形状跟着 ledger-ui.css 那张变量表换皮；蓝 / 粉整张斜切，一个圆角都没有。
 * 等他点头的是一张卡，办完收成一行「已记 … 撤销」，聊天不会被一摞大卡占满。
 * 「旧值」每次现读账本：卡片躺了一阵、那笔在别处改过或者删了，卡上也不会写错。
 */
import { useRef, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { toLocalDateKey, useAppStore } from '@/store';
import type { NavigatorMessage } from '@/store/navigator';
import type { LedgerAccount, LedgerEntry, NavigatorActionRow } from '@/types';
import { LkIcon, entryIcon, type LkIconName } from '@/components/ledger/ui/icons';
import { LkBar, LkBtn, LkHint, LkSeg, cx } from '@/components/ledger/ui/parts';
import { findAccount, isDebtKind, resolveAccountName } from '@/utils/ledgerAccounts';
import { alertNumbers, endWord, type BudgetAlertDraft } from '@/utils/ledgerAlerts';
import { rowLine, rowMissing } from '@/utils/ledgerBatch';
import { dayWord } from '@/utils/ledgerCalendar';
import { DEFAULT_INCOME_SOURCES, catMeta, fmtMoney, sym } from '@/utils/ledgerFormat';
import { settleReceipt } from '@/utils/ledgerReceipt';
import { entryLine } from '@/utils/ledgerRow';
import { ledgerCardLine, ledgerDraftProblem, type LedgerDraft } from '@/utils/navigatorLedger';
import {
  entryTitle, entryWhen, ledgerChangeParts, ledgerEditDiff, ledgerEditKept, ledgerEditProblem, ledgerEditRows,
  type EditLedgerDraft, type LedgerChange,
} from '@/utils/navigatorLedgerEdit';
import { batchReady, batchRows, batchTotalText, receiptCheck, receiptItems, receiptReady, type LedgerBatchDraft, type ReceiptDraft } from '@/utils/navigatorReceipt';
import type { LedgerCardDraft } from '@/utils/navigatorRegistry';
import { copyText } from '@/i18n/core';

export interface LedgerCardActs {
  confirm: () => void;
  /** 去表单里填 / 改 */
  form: () => void;
  cancel: () => void;
  undo: () => void;
  /** 卡上动了点什么：小票换了记法、点了是哪一笔 */
  patch: (d: LedgerCardDraft) => void;
  /** 预算提醒的三个按钮，点完卡都收成一行 */
  askSpend: (d: BudgetAlertDraft) => void;
  budget: () => void;
  seen: () => void;
}

interface Book { entries: readonly LedgerEntry[]; accounts: readonly LedgerAccount[]; sources: readonly string[]; $: string; today: string }

/** 一屏先列这么多行，其余点开再看 */
const SHOW = 6;

const Ic = ({ name, tone, flow, size = 17 }: { name: LkIconName; tone?: string; flow?: 'out' | 'in' | 'move'; size?: number }) => (
  <span className={cx('lk-ic lk-s', tone && `lk-k-${tone}`, flow === 'in' && 'hot', flow === 'move' && 'off')}><LkIcon name={name} size={size} /></span>
);

const Head = ({ icon, title, right }: { icon: LkIconName; title: string; right?: ReactNode }) => (
  <div className="nlc-hd"><Ic name={icon} /><span className="lk-cut flex-1">{title}</span>{right}</div>
);

/** 一排按钮：主按钮 + 次按钮 + 「算了」 */
function Acts({ busy, busyLabel, main, form, off }: {
  busy: boolean;
  busyLabel?: string;
  main: { label: string; icon?: LkIconName; run: () => void } | null;
  form?: { label: string; run: () => void } | null;
  off: { label: string; run: () => void };
}) {
  return (
    <div className="nlc-acts">
      {main && <LkBtn tone="pri" size="sm" disabled={busy} icon={busy ? undefined : main.icon} onClick={main.run}>{busy ? busyLabel ?? '记录中…' : main.label}</LkBtn>}
      {form && <LkBtn size="sm" disabled={busy} onClick={form.run}>{form.label}</LkBtn>}
      <button type="button" className="nlc-txt" disabled={busy} onClick={off.run}>{off.label}</button>
    </div>
  );
}

// ── 记一笔 ───────────────────────────────────────────────────
function NewCard({ d, b, busy, act }: { d: LedgerDraft; b: Book; busy: boolean; act: LedgerCardActs }) {
  const line = ledgerCardLine(d, b.accounts, b.today, b.$);
  const problem = ledgerDraftProblem({ ...d, channel: resolveAccountName(d.channel, b.accounts), toChannel: resolveAccountName(d.toChannel ?? '', b.accounts) });
  const repay = d.direction === 'transfer' && isDebtKind(findAccount(b.accounts, d.toChannel)?.kind);
  return (
    <>
      <div className="lk-li">
        <Ic name={entryIcon(d)} tone={line.tone} flow={line.flow} size={21} />
        <span className="mid">
          <span className="t1">{line.title}</span>
          <span className="t2 lk-tn">{[line.sub, line.day].filter(Boolean).join(' · ')}</span>
        </span>
        <b className={cx('am lk-tn', line.flow === 'in' && 'in', line.flow === 'move' && 'move')}>{d.amount > 0 ? line.amount : '？'}</b>
      </div>
      {problem ? <LkHint tone="warn" className="nlc-hint">{problem}</LkHint>
        : d.refund ? <LkHint tone="good" icon="refund" className="nlc-hint">冲减「{catMeta(d.type).label}」的支出，不算收入</LkHint>
          : d.direction === 'transfer' ? <LkHint className="nlc-hint">{repay ? '还款不算支出，刷卡那天已经算过了' : '自己的账户之间挪钱，不算收入也不算支出'}</LkHint> : null}
      <Acts
        busy={busy}
        main={problem ? { label: '补全', icon: 'pen', run: act.form } : { label: '确认', icon: 'check', run: act.confirm }}
        form={problem ? null : { label: '编辑', run: act.form }}
        off={{ label: '取消', run: act.cancel }}
      />
    </>
  );
}

// ── 改一笔 ───────────────────────────────────────────────────
function EditCard({ d, b, busy, act }: { d: EditLedgerDraft; b: Book; busy: boolean; act: LedgerCardActs }) {
  const byId = (id: string) => b.entries.find(e => e.id === id);
  const e = d.entryId ? byId(d.entryId) : undefined;
  const pool = d.entryId ? [] : (d.candidates ?? []).map(byId).filter((x): x is LedgerEntry => !!x);

  if (!e && !pool.length) {
    return (
      <>
        <Head icon="pen" title={d.title ? `改记账 · ${d.title}` : '改记账'} />
        <LkHint tone="warn" className="nlc-hint">{d.entryId ? '这笔已经不在账本里了，没法改' : '像的那几笔都不在账本里了，没法改'}</LkHint>
        <Acts busy={busy} main={null} off={{ label: '知道了', run: act.cancel }} />
      </>
    );
  }
  if (!e) {
    // 有几笔都像：先点是哪一笔，再看「旧 → 新」
    return (
      <>
        <Head icon="pen" title="改记账 · 你说的是哪一笔？" />
        <div className="nlc-pool">
          {pool.map(x => {
            const line = entryLine(x, { $: b.$, accounts: b.accounts });
            return (
              <button key={x.id} type="button" className="lk-li lk-s" data-candidate={x.id} disabled={busy} onClick={() => act.patch({ ...d, entryId: x.id, title: entryTitle(x, b.accounts) })}>
                <Ic name={entryIcon(x)} tone={line.tone} flow={line.flow} />
                <span className="mid"><span className="t1">{line.title}</span><span className="t2 lk-tn">{[entryWhen(x, b.today), line.sub].filter(Boolean).join(' · ')}</span></span>
                <b className="am lk-tn">{b.$}{fmtMoney(x.amount)}</b>
              </button>
            );
          })}
        </div>
        <Acts busy={busy} main={null} off={{ label: '都不是，算了', run: act.cancel }} />
      </>
    );
  }

  const diff = ledgerEditDiff(e, d.patch);
  const rows = ledgerEditRows(e, diff, b.today, b.$);
  const problem = ledgerEditProblem(e, diff);
  const lost = d.unknownAccount ? `账户表里没有「${d.unknownAccount}」，要换账户就在表单里选` : '';
  const ready = rows.length > 0 && !problem;
  return (
    <>
      <Head icon="pen" title={`改记账 · ${entryTitle(e, b.accounts)}`} right={<span className="r lk-tn">{entryWhen(e, b.today)}</span>} />
      {rows.length > 0 && (
        <dl className="nlc-diff lk-tn">
          {rows.map(r => (
            <div key={r.key} data-diff={r.key}>
              <dt>{r.label}</dt>
              <dd><s>{r.from}</s><LkIcon name="arrow" size={15} sw={2} /><span className="new lk-s">{r.to}</span></dd>
            </div>
          ))}
        </dl>
      )}
      {problem || lost ? <LkHint tone="warn" className="nlc-hint">{problem ?? lost}</LkHint> : null}
      {rows.length > 0 ? <p className="nlc-same lk-tn">{ledgerEditKept(e, diff, b.today, b.$)}</p>
        : !lost && <p className="nlc-same">这笔已经是这样了，不用改。</p>}
      {(d.candidates?.length ?? 0) > 1 && (
        <button type="button" className="nlc-txt back" disabled={busy} onClick={() => act.patch({ ...d, entryId: '', title: undefined })}><LkIcon name="left" size={14} sw={2.2} />不是这笔</button>
      )}
      <Acts
        busy={busy} busyLabel="正在改…"
        main={ready ? { label: '确认', icon: 'check', run: act.confirm } : lost || problem ? { label: '在表单里改', icon: 'pen', run: act.form } : null}
        form={ready ? { label: '在表单里改', run: act.form } : null}
        off={{ label: ready || lost || problem ? '算了' : '知道了', run: act.cancel }}
      />
    </>
  );
}

// ── 小票 / 几笔账：一行一项 ───────────────────────────────────
interface Row { key: string | number; icon: LkIconName; tone: string; flow?: 'out' | 'in' | 'move'; name: string; what: string; amount: string; lack?: string | null }
function Rows({ rows }: { rows: Row[] }) {
  const [all, setAll] = useState(false);
  const more = rows.length - SHOW;
  return (
    <div className="nlc-rows lk-tn">
      {(all || more <= 1 ? rows : rows.slice(0, SHOW)).map(r => (
        <div key={r.key} className={cx('nlc-row', r.lack && 'lack')} data-card-row>
          <Ic name={r.icon} tone={r.tone} flow={r.flow} size={15} />
          <span className="nm lk-cut">{r.name}</span>
          <span className="cg">{r.lack ? `还差：${r.lack}` : r.what}</span>
          <span className={cx('am', r.flow === 'in' && 'in')}>{r.amount}</span>
        </div>
      ))}
      {!all && more > 1 && <button type="button" className="nlc-more" onClick={() => setAll(true)}>还有 {more} 项<LkIcon name="down" size={14} sw={2.2} /></button>}
    </div>
  );
}

function ReceiptCard({ d, b, busy, act }: { d: ReceiptDraft; b: Book; busy: boolean; act: LedgerCardActs }) {
  const items = receiptItems(d);
  const check = receiptCheck(d);
  const ready = receiptReady(d);
  const off = check.state === 'over' || check.state === 'under';
  const n = d.receipt.items.length;
  const { discount } = settleReceipt(d.receipt);
  const account = resolveAccountName(d.receipt.channel ?? '', b.accounts) || '不指定账户';
  const when = `${dayWord(d.receipt.date ?? b.today, b.today)}${d.receipt.time ? ` ${d.receipt.time}` : ''}`;
  const money = (x: number) => x.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <>
      <Head
        icon="receipt" title={`小票 · ${n} 项`}
        right={n > 1 && <LkSeg className="mini" label="怎么记" value={d.how} onChange={how => act.patch({ ...d, how })} items={[{ key: 'each', label: '逐项' }, { key: 'one', label: '合成' }]} />}
      />
      <Rows key={d.how} rows={items.map((i, k) => ({ key: k, icon: i.type, tone: i.type, name: i.name, what: catMeta(i.type).label, amount: money(i.amount) }))} />
      <div className={cx('nlc-tot lk-tn', off && 'bad')}>
        <span className="wh"><span className="lk-cut">{[d.how === 'each' && d.receipt.merchant, account].filter(Boolean).join(' · ')}</span><span>{when}</span></span>
        <span className="s" data-check={check.state}>合计 <b>{b.$}{fmtMoney(check.total)}</b>{check.state === 'match' ? <LkIcon name="check" size={17} sw={2.8} className="ok" /> : off ? <LkIcon name="alert" size={16} sw={2.2} /> : null}</span>
      </div>
      {off ? <LkHint tone="warn" className="nlc-hint">比小票实付{check.state === 'over' ? '多' : '少'} {b.$}{fmtMoney(check.gap)}，先看看是哪一项</LkHint>
        : check.state === 'unknown' ? <p className="nlc-same">票上没读到实付，记之前对一下总数。</p>
          : discount > 0 && d.how === 'each' ? <p className="nlc-same lk-tn">优惠 {b.$}{fmtMoney(discount)} 已经摊进各项。</p> : null}
      <Acts
        busy={busy}
        main={ready ? { label: items.length > 1 ? '全部记上' : '记上', icon: 'check', run: act.confirm } : { label: '先看看', icon: 'search', run: act.form }}
        form={ready ? { label: d.how === 'one' ? '看一眼' : '逐条看', run: act.form } : null}
        off={{ label: '算了', run: act.cancel }}
      />
    </>
  );
}

function BatchCard({ d, b, busy, act }: { d: LedgerBatchDraft; b: Book; busy: boolean; act: LedgerCardActs }) {
  const rows = batchRows(d, b.accounts, b.sources, b.today);
  const ready = batchReady(rows);
  const days = [...new Set(rows.map(r => r.date))];
  return (
    <>
      <Head icon="receipt" title={`记 ${rows.length} 笔`} right={days.length === 1 ? <span className="r lk-tn">{dayWord(days[0], b.today)}</span> : undefined} />
      <Rows
        rows={rows.map(r => {
          const line = rowLine(r, b.accounts, b.today);
          return { key: r.key, icon: line.icon, tone: line.tint, flow: line.tone, name: line.title, what: days.length > 1 ? `${line.what} · ${dayWord(r.date, b.today).split(' ')[0]}` : line.what, amount: line.money, lack: rowMissing(r) };
        })}
      />
      <div className="nlc-tot lk-tn"><span className="lk-cut"><b className="sm">{batchTotalText(rows, b.$)}</b></span></div>
      <Acts
        busy={busy}
        main={ready ? { label: '全部记上', icon: 'check', run: act.confirm } : { label: '去补全', icon: 'pen', run: act.form }}
        form={ready ? { label: '逐条看', run: act.form } : null}
        off={{ label: '算了', run: act.cancel }}
      />
    </>
  );
}

// ── 预算提醒 ─────────────────────────────────────────────────
const md = (day: string): string => `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`;
function AlertCard({ d, busy, act }: { d: BudgetAlertDraft; busy: boolean; act: LedgerCardActs }) {
  const n = alertNumbers(d);
  const over = d.spent > d.limit;
  // 已经整天过完的占多少：第 1 天刚开始就是 0，和「还剩几天（含今天）」凑成一整期
  const passed = Math.round(((d.dayNo - 1) / d.days) * 100);
  // 月中才开始记账的那个月是从开始那天算的：不能说「这个月过了」
  const span = d.monthly && d.start.endsWith('-01') ? '这个月' : '这期';
  const warn = over ? `离${endWord(d)}还有 ${n.daysLeft} 天` : d.why === 'day' ? `今天花了 ¥${n.today}，是平时一天的 ${n.times} 倍` : n.beyond ? `照现在的速度：${endWord(d)}超 ¥${n.beyond}` : '';
  return (
    <>
      <Head icon="bars" title={d.monthly ? '本月预算' : '本期预算'} right={<span className="r lk-tn">{md(d.start)} – {md(d.end)}</span>} />
      <div className="nlc-kv lk-tn"><span>已花 <b>¥{n.spent}</b> / ¥{n.limit}</span><b>{n.pct}%</b></div>
      <div className="nlc-bar" role="img" aria-label={`已花 ${n.pct}%，${span}过了 ${passed}%`}>
        <LkBar value={d.spent / d.limit} tone={over ? 'bad' : undefined} className={over ? undefined : 'heat'} />
        <u style={{ left: `${passed}%` }} />
      </div>
      <div className="nlc-kv lk-tn"><span>竖线 = {span}过了 {passed}%</span><span>{over ? <>超了 <b>¥{n.over}</b></> : <>还剩每天 <b>¥{n.leftPerDay}</b></>}</span></div>
      {warn && <LkHint tone="warn" icon="info" className="nlc-hint">{warn}</LkHint>}
      <div className="nlc-acts">
        <LkBtn tone="pri" size="sm" disabled={busy} onClick={() => act.askSpend(d)}>看看花在哪</LkBtn>
        <LkBtn size="sm" disabled={busy} onClick={act.budget}>调预算</LkBtn>
        <button type="button" className="nlc-txt" disabled={busy} onClick={act.seen}>知道了</button>
      </div>
    </>
  );
}

// ── 办完 / 取消 / 撤销之后的那一行 ──────────────────────────────
function changeOf(row: NavigatorActionRow | undefined): LedgerChange | null {
  if (!row?.undoJson) return null;
  try {
    const u = JSON.parse(row.undoJson) as { kind?: string } & Partial<LedgerChange>;
    return u.kind === 'editLedger' && u.before && u.after ? { before: u.before, after: u.after } : null;
  } catch { return null; }
}

/** 「已记 午饭 ¥28 · 餐饮 · 微信」：放不下时后半段整个挪到第二行，隔开两段的那个点不会吊在行尾 */
const twoPart = (main: ReactNode, sub?: ReactNode) => <span className="in"><span>{main}</span>{sub ? <span className="sub">{sub}</span> : null}</span>;

function lineText(m: NavigatorMessage, d: LedgerCardDraft, b: Book, row: NavigatorActionRow | undefined): ReactNode {
  const said = (m.receipt ?? '').replace(/。$/, '');
  const done = m.cardStatus === 'done' && !m.undone;
  if (d.kind === 'budgetAlert') {
    const n = alertNumbers(d);
    return twoPart(copyText(d.monthly ? '本月预算' : '本期预算'), <>已花 <b>¥{n.spent}</b>（{n.pct}%）</>);
  }
  if (d.kind === 'ledger') {
    const line = ledgerCardLine(d, b.accounts, b.today, b.$, true);
    const what = `${line.title} ${line.amount.replace(/^−/, '')}`;
    if (!done) return m.undone ? `已撤销：${what}` : `没记：${what}`;
    return twoPart(<>已记 <b>{what}</b></>, [line.sub, d.date && line.day].filter(Boolean).join(' · '));
  }
  if (d.kind === 'editLedger') {
    const e = b.entries.find(x => x.id === d.entryId);
    const what = d.title || (e ? entryTitle(e, b.accounts) : '一笔账');
    if (!done) return m.undone ? `改回去了：${what}` : `没改：${what}`;
    const change = changeOf(row);
    const parts = change ? ledgerChangeParts(change, b.today, b.$, true) : [];
    return parts.length ? twoPart(<>已改 <b>{what}</b></>, parts.join('，')) : said || `已改 ${what}`;
  }
  const what = d.kind === 'receipt' ? `小票 ${d.receipt.items.length} 项` : `${d.rows.length} 笔账`;
  if (!done) return m.undone ? `已撤销：${what}` : `没记：${what}`;
  const [, n, total] = /^已记下 (\d+) 笔(?:：(.+))?$/.exec(said) ?? [];
  return n ? twoPart(<>已记 <b>{n} 笔</b></>, total) : said || `已记 ${what}`;
}

export function LedgerCard({ m, draft: d, busy, night, undoable, row, act }: {
  m: NavigatorMessage;
  draft: LedgerCardDraft;
  busy: boolean;
  /** 自定义主题的聊天窗恒暗：卡片也用夜里那套颜色 */
  night: boolean;
  /** 还在撤销的时限里 */
  undoable: boolean;
  /** 操作日志里的那一行：「已改」那行写改了什么要用 */
  row?: NavigatorActionRow;
  act: LedgerCardActs;
}) {
  const s = useAppStore(useShallow(st => ({
    entries: st.ledgerEntries, accounts: st.ledgerAccounts, sources: st.settings.ledgerIncomeSources, currency: st.settings.currency,
  })));
  const b: Book = { entries: s.entries, accounts: s.accounts, sources: s.sources ?? DEFAULT_INCOME_SOURCES, $: sym(s.currency), today: toLocalDateKey() };
  // 眼看着它从一张卡收成一行才放动效；翻旧聊天时直接就是那一行
  const born = useRef(m.cardStatus).current;
  // 过了那一期的预算提醒：那几个按钮没有意义了，收成一行
  const open = m.cardStatus === 'pending' && !(d.kind === 'budgetAlert' && b.today > d.end);
  if (open) {
    return (
      <div className={cx('lk nlc', night && 'lk-night')} data-ledger-card={d.kind} data-state="pending">
        <div className="lk-card lk-s nlc-card">
          {d.kind === 'ledger' ? <NewCard d={d} b={b} busy={busy} act={act} />
            : d.kind === 'editLedger' ? <EditCard d={d} b={b} busy={busy} act={act} />
              : d.kind === 'receipt' ? <ReceiptCard d={d} b={b} busy={busy} act={act} />
                : d.kind === 'ledgerBatch' ? <BatchCard d={d} b={b} busy={busy} act={act} />
                  : <AlertCard d={d} busy={busy} act={act} />}
        </div>
      </div>
    );
  }
  const done = m.cardStatus === 'done' && !m.undone;
  return (
    <div className={cx('lk nlc', night && 'lk-night')} data-ledger-card={d.kind} data-state={m.undone ? 'undone' : m.cardStatus}>
      <div className={cx('nlc-line lk-s', !done && 'off', born === 'pending' && 'pop')} role="status">
        <LkIcon name={d.kind === 'budgetAlert' ? 'bars' : done ? 'okc' : m.undone ? 'refund' : 'x'} size={18} sw={2.1} />
        <span className="tx lk-tn">{lineText(m, d, b, row)}</span>
        {done && undoable && <button type="button" className="u" disabled={busy} onClick={act.undo} aria-label="撤销这次操作">撤销</button>}
      </div>
    </div>
  );
}
