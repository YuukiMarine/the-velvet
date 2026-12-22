/**
 * ReceiptSheet — 一张小票的核对表（第 38 批 s，样稿 E3）。
 *
 * 先对总数：各项加起来 = 小票实付，打绿勾；对不上就标橙，写明多了 / 少了多少，并给一键找平。
 * 默认逐项记（饭团进餐饮、洗衣液进购物），也能合成一笔；整张小票共用一个账户、一个日期。
 * 首屏的相机键和助手里发的小票照片，点「逐条看」出来的都是这一张。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, toLocalDateKey } from '@/store';
import { SheetModal } from '@/components/SheetModal';
import { AccountPop } from '@/components/ledger/ui/AccountPop';
import { DayPicker } from '@/components/ledger/ui/DayPicker';
import { LkKeypad, useKeypadKeys } from '@/components/ledger/ui/Keypad';
import { LkPop } from '@/components/ledger/ui/Pop';
import { LkIcon, accountIcon, categoryIcon } from '@/components/ledger/ui/icons';
import { LkBtn, LkCategories, LkIc, LkMeta, LkSeg, cx } from '@/components/ledger/ui/parts';
import { useTyping } from '@/components/ledger/ui/useTyping';
import { catMeta, fmtMoney, roundMoney } from '@/utils/ledgerFormat';
import { defaultAccountFor, findAccount } from '@/utils/ledgerAccounts';
import { dayChip } from '@/utils/ledgerCalendar';
import { evalExpr, exprText, isPending, toExpr } from '@/utils/ledgerKeypad';
import { allocate, checkReceipt, itemNote, mainType, receiptNote, settleReceipt, type Receipt } from '@/utils/ledgerReceipt';
import { springSoft } from '@/utils/motion';
import type { LedgerExpenseType } from '@/types';

export interface ReceiptRequest {
  receipt: Receipt;
  /** 小票照片（只在这张表里当缩略图看，不存） */
  image?: string;
  /** 打开时先选哪种记法（助手的卡片上已经选过） */
  how?: 'each' | 'one';
}

interface Item { key: number; name: string; type: LedgerExpenseType; expr: string }
const ONE = -1;
let itemSeq = 0;

export function ReceiptSheet({ request, onClose, onDone, $ }: {
  request: ReceiptRequest | null;
  onClose: () => void;
  /** ids = 记下的是哪几笔（助手那张卡的「撤销」要用） */
  onDone: (n: number, date: string, total: number, ids: string[]) => void;
  $: string;
}) {
  const { ledgerEntries, ledgerAccounts, addLedgerEntry, rewardForLedgerEntry } = useAppStore(useShallow(s => ({
    ledgerEntries: s.ledgerEntries, ledgerAccounts: s.ledgerAccounts, addLedgerEntry: s.addLedgerEntry, rewardForLedgerEntry: s.rewardForLedgerEntry,
  })));
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [image, setImage] = useState<string | undefined>();
  const [items, setItems] = useState<Item[]>([]);
  /** 票面各项加起来、摊进去的优惠：只在打开时算一次，写在缩略图旁边 */
  const [face, setFace] = useState({ n: 0, listed: 0, discount: 0 });
  /** 合成一笔时的那一笔 */
  const [one, setOne] = useState<Item>({ key: ONE, name: '', type: 'other', expr: '' });
  const [how, setHow] = useState<'each' | 'one'>('each');
  const [channel, setChannel] = useState('');
  const [date, setDate] = useState('');
  /** 正在改哪一项的金额 */
  const [editing, setEditing] = useState<number | null>(null);
  const [bad, setBad] = useState(0);
  const [picking, setPicking] = useState<null | 'day' | 'account' | number>(null);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  /** 这张小票已经记下的（中途没存上、再点一次时接着攒） */
  const saved = useRef<{ ids: string[]; total: number }>({ ids: [], total: 0 });
  const [err, setErr] = useState<string | null>(null);
  const { yielding, stop: stopTyping, bind: typingBind } = useTyping(!!request);
  const today = toLocalDateKey();
  const markedDays = useMemo(() => new Set(ledgerEntries.filter(e => e.direction !== 'adjust').map(e => e.date)), [ledgerEntries]);

  useEffect(() => {
    if (!request) return;
    const st = useAppStore.getState();
    const r = request.receipt;
    const s = settleReceipt(r);
    setReceipt(r);
    setImage(request.image);
    setItems(s.rows.map(i => ({ key: ++itemSeq, name: i.name, type: i.type, expr: toExpr(i.amount) })));
    setFace({ n: r.items.length, listed: s.listed, discount: s.discount });
    setOne({ key: ONE, name: receiptNote(r), type: mainType(s.rows), expr: toExpr(r.paid > 0 ? r.paid : s.rows.reduce((t, i) => t + i.amount, 0)) });
    setHow(request.how ?? 'each');
    saved.current = { ids: [], total: 0 };
    setChannel(r.channel ?? defaultAccountFor(st.ledgerEntries, st.ledgerAccounts, 'expense'));
    setDate(r.date ?? toLocalDateKey());
    setEditing(null); setPicking(null); setErr(null);
  }, [request]);

  const list = how === 'one' ? [one] : items;
  const patch = (key: number, p: Partial<Item>) => {
    if (key === ONE) setOne(o => ({ ...o, ...p }));
    else setItems(xs => xs.map(x => (x.key === key ? { ...x, ...p } : x)));
  };
  const drop = (key: number) => { setItems(xs => (xs.length > 1 ? xs.filter(x => x.key !== key) : xs)); setEditing(null); };
  const check = checkReceipt(list.map(i => evalExpr(i.expr)), receipt?.paid ?? 0);
  const cur = list.find(i => i.key === editing);
  const padUp = !!cur && !yielding;
  const empty = list.filter(i => !(evalExpr(i.expr) > 0)).length;
  const pending = list.some(i => isPending(i.expr));
  const canSave = !saving && list.length > 0 && !empty && !pending;

  /** 对不上时的一键找平：多了 → 按实付摊进各项；少了 → 差的那点单独记一行 */
  const level = () => {
    if (!receipt) return;
    if (check.state === 'over') {
      const parts = allocate(list.map(i => evalExpr(i.expr)), receipt.paid);
      if (how === 'one') patch(ONE, { expr: toExpr(receipt.paid) });
      else setItems(xs => xs.map((x, k) => ({ ...x, expr: toExpr(parts[k]) })));
    } else if (check.state === 'under') {
      if (how === 'one') patch(ONE, { expr: toExpr(receipt.paid) });
      else setItems(xs => [...xs, { key: ++itemSeq, name: '没读出来的', type: mainType(xs.map(x => ({ name: x.name, type: x.type, amount: evalExpr(x.expr) }))), expr: toExpr(check.gap) }]);
    }
    setEditing(null);
  };

  const finish = () => onDone(saved.current.ids.length, date, roundMoney(saved.current.total), saved.current.ids);
  /** 存了一半就关掉：已经记下的那几笔照样算数 */
  const close = () => (saved.current.ids.length ? finish() : onClose());

  const save = async () => {
    if (!receipt || !canSave || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setErr(null);
    const done = new Set<number>();
    try {
      for (const i of list) {
        const entry = await addLedgerEntry({
          direction: 'expense', amount: evalExpr(i.expr), type: i.type, date, source: 'ai',
          note: (how === 'one' ? i.name.trim() : itemNote(i.name, receipt.merchant)) || undefined, channel: channel || undefined,
        });
        done.add(i.key);
        saved.current.ids.push(entry.id);
        saved.current.total += entry.amount;
        await rewardForLedgerEntry(entry);
      }
      finish();
    } catch {
      setItems(xs => xs.filter(x => !done.has(x.key)));
      // 逐项记了一半：这时候改成「合成 1 笔」，只合剩下的
      if (done.size > 0) setOne(o => ({ ...o, expr: toExpr(Math.max(0, roundMoney(evalExpr(o.expr) - list.filter(i => done.has(i.key)).reduce((t, i) => t + evalExpr(i.expr), 0)))) }));
      setErr(done.size > 0 ? `记上了 ${done.size} 笔，剩下的没存上——再点一次` : '没存上，再试一次');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const setExpr = (expr: string) => { if (cur) patch(cur.key, { expr }); };
  const shake = () => setBad(n => n + 1);
  const at = list.findIndex(i => i.key === editing);
  const next = list[at + 1];
  useKeypadKeys(!!request && padUp && picking == null, { expr: cur?.expr ?? '', onExpr: setExpr, onBad: shake, onGo: () => setEditing(null) });

  const account = findAccount(ledgerAccounts, channel);
  const day = date ? dayChip(date, today) : { main: '' };
  const pickItem = typeof picking === 'number' ? list.find(i => i.key === picking) : undefined;
  const at2 = receipt?.date ? `${Number(receipt.date.slice(5, 7))}/${Number(receipt.date.slice(8))}${receipt.time ? ` ${receipt.time}` : ''}` : '';

  return (
    <>
      <SheetModal
        isOpen={!!request}
        onClose={close}
        busy={saving}
        title={`小票 · ${face.n} 项`}
        tight
        titleSide={<div className="lk"><button type="button" className="lk-iconbtn" aria-label="关闭" onClick={close}><LkIcon name="x" size={22} /></button></div>}
        footer={padUp || yielding ? undefined : (
          <div className="lk lk-form">
            <LkBtn tone="pri" disabled={!canSave} onClick={() => void save()}>
              {saving ? '保存中…' : empty ? `还有 ${empty} 项没写金额` : `记下 ${list.length} 笔 · ${$}${fmtMoney(check.total)}`}
            </LkBtn>
          </div>
        )}
        dock={
          <AnimatePresence initial={false}>
            {padUp && cur && (
              <motion.div key="pad" initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} transition={springSoft} style={{ overflow: 'hidden' }}>
                <LkKeypad
                  expr={cur.expr} onExpr={setExpr} onBad={shake} goLabel="好了" onGo={() => setEditing(null)}
                  side={how === 'one' || items.length <= 1
                    ? { label: '收起', run: () => setEditing(null) }
                    : next ? { label: '下一项', run: () => setEditing(next.key) } : { label: '收起', run: () => setEditing(null) }}
                />
              </motion.div>
            )}
          </AnimatePresence>
        }
      >
        {receipt && (
          <div className="lk lk-form space-y-2.5" data-testid="receipt-form" {...typingBind}>
            <div className="lk-card lk-s flex items-center gap-3">
              <span className="lk-paper" aria-hidden>
                {image ? <img src={image} alt="" /> : <><i style={{ width: '70%' }} /><i /><i style={{ width: '80%' }} /><i /><i style={{ width: '60%' }} /><i style={{ width: '90%' }} /><i style={{ width: '50%' }} /></>}
              </span>
              <span className="min-w-0 flex-1">
                <span className="lk-strong block truncate text-[15px]">{[receipt.merchant || '一张小票', at2].filter(Boolean).join(' · ')}</span>
                <span className="lk-fine lk-tn block">{face.n} 项 {$}{fmtMoney(face.listed)}{face.discount > 0 ? ` · 优惠 −${$}${fmtMoney(face.discount)}` : ''}</span>
                <span className={cx('lk-verdict lk-tn', check.state)} data-testid="receipt-check" role="status">
                  <LkIcon name={check.state === 'match' ? 'okc' : check.state === 'unknown' ? 'info' : 'alert'} size={16} sw={2.1} />
                  {check.state === 'match' ? `合计 ${$}${fmtMoney(check.total)}，和小票实付对得上`
                    : check.state === 'unknown' ? `合计 ${$}${fmtMoney(check.total)}，没读到小票实付`
                      : `合计 ${$}${fmtMoney(check.total)}，比实付${check.state === 'over' ? '多' : '少'} ${$}${fmtMoney(check.gap)}`}
                </span>
              </span>
            </div>
            {(check.state === 'over' || check.state === 'under') && (
              <button type="button" className="lk-linkrow lk-s warn" onClick={level}>
                <LkIcon name="scale" size={18} />
                <span className="min-w-0 flex-1">{how === 'one' ? `改成实付的 ${$}${fmtMoney(receipt.paid)}` : check.state === 'over' ? `按实付 ${$}${fmtMoney(receipt.paid)} 摊进各项` : `差的 ${$}${fmtMoney(check.gap)} 单独加一行`}</span>
                <LkIcon name="right" size={17} sw={2.2} />
              </button>
            )}

            <LkSeg
              wide label="怎么记" value={how} onChange={v => { setHow(v); setEditing(null); }}
              items={[{ key: 'each', label: `逐项记 ${items.length} 笔`, icon: 'split' }, { key: 'one', label: '合成 1 笔', icon: 'merge' }]}
            />

            <div className="lk-card lk-s lk-items">
              {list.map(i => (
                <div key={i.key} className="lk-item" data-receipt-item={i.name}>
                  <LkIc name={categoryIcon(i.type)} tone={i.type} sm />
                  <input
                    data-plain value={i.name} maxLength={20} aria-label="名字" enterKeyHint="done" className="nm"
                    onChange={e => patch(i.key, { name: e.target.value })}
                    onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
                  />
                  <button type="button" className="lk-s lk-cg" aria-label={`类别：${catMeta(i.type).label}`} onClick={() => setPicking(i.key)}>{catMeta(i.type).label}<LkIcon name="down" size={12} sw={2.2} /></button>
                  <button
                    type="button" key={`${i.key}:${editing === i.key ? bad : 0}`} aria-label={`金额 ${exprText(i.expr) || '0'}，点一下改`} aria-pressed={editing === i.key}
                    className={cx('am lk-tn', editing === i.key && 'on', editing === i.key && bad > 0 && 'bad', !i.expr && 'empty')}
                    onClick={() => { stopTyping(); (document.activeElement as HTMLElement | null)?.blur?.(); setEditing(editing === i.key ? null : i.key); }}
                  >
                    {editing === i.key ? exprText(i.expr) || '0' : (Math.max(0, evalExpr(i.expr))).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </button>
                  {editing === i.key && how === 'each' && items.length > 1 && (
                    <button type="button" className="lk-iconbtn" aria-label={`不记「${i.name}」`} onClick={() => drop(i.key)}><LkIcon name="trash" size={18} /></button>
                  )}
                </div>
              ))}
            </div>
            <p className="lk-fine">{how === 'each' && face.discount > 0 ? '优惠已按金额比例摊进各项；' : ''}点名字、类别、金额都能改。</p>

            <div className="lk-metas">
              <LkMeta icon={account ? accountIcon(account) : 'wallet'} text={account?.name ?? '不指定账户'} dim={account?.tail} aria-label={`付款账户：${account?.name ?? '不指定'}`} onClick={() => setPicking('account')} />
              <LkMeta icon="cal" text={day.main} dim={day.sub} aria-label="日期" onClick={() => setPicking('day')} />
            </div>
            {err && <p className="lk-err" role="alert">{err}</p>}
          </div>
        )}
      </SheetModal>

      <DayPicker open={picking === 'day'} onClose={() => setPicking(null)} value={date || today} onPick={setDate} today={today} marked={markedDays} />
      <AccountPop open={picking === 'account'} onClose={() => setPicking(null)} title="从哪个账户付" value={channel} onPick={setChannel} allowNone today={today} $={$} />
      <LkPop open={typeof picking === 'number'} onClose={() => setPicking(null)} title={pickItem?.name ? `「${pickItem.name}」算哪一类` : '算哪一类'} testId="category-picker">
        {pickItem && <LkCategories value={pickItem.type} onChange={type => { patch(pickItem.key, { type }); setPicking(null); }} />}
      </LkPop>
    </>
  );
}
