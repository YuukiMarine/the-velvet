/**
 * AssetBoard — F5 心相记账「资产」板块（Phase ③）。
 *
 * 把记账从「流水」升成「财富镜」：固定资产（登记的耐用品）∶流动资产（=总余额）的净值视图。
 * 登记不存照片，类目绑定 emoji 图标（ledgerFormat.ASSET_CATEGORIES）。条目可加「附加费用」
 * （如手机壳）。流→存桥接在录入确认卡里（大额支出勾「登记为资产」）。
 */
import { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { useAppStore, toLocalDateKey } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { SheetModal } from '@/components/SheetModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import {
  sym, fmtMoney, fmtSigned, fmtPlain, sanitizeMoneyInput, moneyFromInput, ASSET_CATEGORIES, assetIcon, ASSET_STATUS,
} from '@/utils/ledgerFormat';
import { Donut } from '@/components/ledger/Donut';
import type { LedgerAsset } from '@/types';

type AssetStatus = 'inuse' | 'idle' | 'soldout';
const STATUSES: AssetStatus[] = ['inuse', 'idle', 'soldout'];
const assetTotal = (a: LedgerAsset) => a.price + (a.addOns?.reduce((s, o) => s + o.amount, 0) ?? 0);

export function AssetBoard() {
  const { settings, assets, getTotalBalance, getFixedAssetTotal, addAsset, getSavings, updateSettings } = useAppStore(useShallow(s => ({ settings: s.settings, assets: s.assets, getTotalBalance: s.getTotalBalance, getFixedAssetTotal: s.getFixedAssetTotal, addAsset: s.addAsset, getSavings: s.getSavings, updateSettings: s.updateSettings })));
  const $ = sym(settings.currency);
  const liquid = getTotalBalance();
  const fixed = getFixedAssetTotal();
  const net = liquid + fixed;
  // 存款 = 自律攒下（历月预算结余累积），是流动资产里被「锁住」的一份，不额外计入总财富（避免双算）
  const rawSavings = getSavings();
  const savingsShown = !settings.ledgerSavingsHidden && rawSavings > 0 && liquid > 0;
  const savingsAmt = savingsShown ? Math.min(rawSavings, liquid) : 0;
  const liquidFree = liquid - savingsAmt;
  const segs = [
    { key: 'liquid', hex: '#818cf8', amt: liquidFree, label: '流动资产' },
    ...(savingsShown ? [{ key: 'savings', hex: '#34d399', amt: savingsAmt, label: '存款' }] : []),
    { key: 'fixed', hex: '#fbbf24', amt: fixed, label: '固定资产' },
  ];

  const [addOpen, setAddOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);

  // 按资产类目分组（更细一级显示）
  const grouped = useMemo(() => {
    const m = new Map<string, LedgerAsset[]>();
    // 类目不认识的（旧版 / 导入进来的别的键）并到「其它」：不然它算进了总额，列表里却看不见、也就改不了删不掉
    const known = new Set(ASSET_CATEGORIES.map(c => c.key));
    for (const a of assets) { const k = known.has(a.category) ? a.category : 'other'; const arr = m.get(k) ?? []; arr.push(a); m.set(k, arr); }
    return ASSET_CATEGORIES.map(c => ({ cat: c, items: m.get(c.key) ?? [] })).filter(g => g.items.length > 0);
  }, [assets]);

  return (
    <div className="space-y-3">
      {/* 净值：总财富甜甜圈环（流动 / 存款 / 固定） */}
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 24 }}
        className="bg-white dark:bg-gray-800 rounded-2xl shadow-sm p-4"
      >
        <div className="flex items-center gap-4">
          {/* 第 13 轮 P0：净值 / 流动资金可能是负的（透支 / 信用卡）——环只画正的部分，数字带符号显示（原来 fmtMoney 取绝对值，负数显示成正数） */}
          <Donut segments={segs.map(sg => ({ value: Math.max(0, sg.amt), color: sg.hex }))} total={Math.max(0, net)} variant="card" track={false}>
            <span className="text-[10px] text-gray-400">总财富</span>
            <span className={`text-sm font-black tabular-nums ${net < 0 ? 'text-rose-500' : 'text-gray-800 dark:text-white'}`}>{fmtSigned(net, $)}</span>
          </Donut>
          <div className="flex-1 space-y-2 text-sm">
            {segs.map(sg => (
              <div key={sg.key} className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: sg.hex }} />
                <span className="text-gray-600 dark:text-gray-300">{sg.label}</span>
                <span className={`ml-auto font-bold tabular-nums ${sg.amt < 0 ? 'text-rose-500' : 'text-gray-800 dark:text-gray-100'}`}>{fmtSigned(sg.amt, $)}</span>
              </div>
            ))}
          </div>
        </div>
      </motion.div>

      {/* 存款条目（自律攒下，默认显示，可点关；关后可恢复） */}
      {savingsShown ? (
        <motion.div
          initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.08, type: 'spring', stiffness: 360, damping: 28 }}
          className="flex items-center gap-3 bg-emerald-50 dark:bg-emerald-900/15 border border-emerald-200/70 dark:border-emerald-800/40 rounded-xl px-4 py-3"
        >
          <span className="text-2xl flex-shrink-0">🐷</span>
          <div className="flex-1 min-w-0">
            <div className="text-sm font-bold text-emerald-700 dark:text-emerald-300">存款</div>
            <div className="text-xs text-emerald-600/70 dark:text-emerald-400/70 truncate">自律攒下 · 历月预算结余累积</div>
          </div>
          <span className="text-base font-black tabular-nums text-emerald-600 dark:text-emerald-300 flex-shrink-0">{$}{fmtMoney(savingsAmt)}</span>
          <button onClick={() => updateSettings({ ledgerSavingsHidden: true })} aria-label="收起存款条目" className="text-emerald-400/60 hover:text-emerald-600 dark:hover:text-emerald-300 text-lg leading-none px-1 flex-shrink-0">×</button>
        </motion.div>
      ) : (settings.ledgerSavingsHidden && rawSavings > 0 && liquid > 0) ? (
        <button
          onClick={() => updateSettings({ ledgerSavingsHidden: false })}
          className="w-full py-2 rounded-xl border border-dashed border-emerald-300/60 dark:border-emerald-700/50 text-xs font-semibold text-emerald-500/80 hover:text-emerald-600 hover:border-emerald-400 transition-colors"
        >
          🐷 显示存款条目（{$}{fmtMoney(Math.min(rawSavings, liquid))}）
        </button>
      ) : null}

      <button
        onClick={() => setAddOpen(true)}
        className="w-full py-2.5 rounded-xl border border-dashed border-gray-300 dark:border-gray-600 text-sm text-gray-500 dark:text-gray-400 hover:border-primary/50 hover:text-primary transition-colors"
      >
        ＋ 登记一件资产
      </button>

      {assets.length === 0 ? (
        <div className="text-center text-sm text-gray-400 py-8 leading-relaxed">
          还没有登记的固定资产。<br />把买过的设备 / 乐器登记进来，看看钱变成了什么。
        </div>
      ) : (
        <div className="space-y-3">
          {grouped.map(g => (
            <div key={g.cat.key}>
              <div className="flex items-center gap-1.5 px-1 mb-1.5 text-xs font-semibold text-gray-400 dark:text-gray-500">
                <span>{g.cat.icon} {g.cat.label}</span>
                <span className="ml-auto tabular-nums">{$}{fmtMoney(g.items.reduce((sum, a) => sum + assetTotal(a), 0))}</span>
              </div>
              <div className="bg-white dark:bg-gray-800 rounded-xl shadow-sm divide-y divide-gray-50 dark:divide-gray-700/40">
                {g.items.map(a => (
                  <button
                    key={a.id}
                    onClick={() => setDetailId(a.id)}
                    className="w-full flex items-center gap-3 px-3 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-700/30 transition-colors first:rounded-t-xl last:rounded-b-xl"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium text-gray-800 dark:text-gray-100 truncate">{a.name}</div>
                      <div className="text-xs text-gray-400 dark:text-gray-500 truncate">
                        <span className={ASSET_STATUS[a.status].cls}>{ASSET_STATUS[a.status].label}</span>
                        {' · '}{a.purchaseDate}
                        {a.addOns?.length ? ` · +${a.addOns.length} 附加` : ''}
                      </div>
                    </div>
                    <span className={`text-sm font-bold tabular-nums flex-shrink-0 ${a.status === 'soldout' ? 'text-gray-400 line-through' : 'text-gray-800 dark:text-gray-100'}`}>
                      {$}{fmtMoney(assetTotal(a))}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <AssetAddSheet isOpen={addOpen} onClose={() => setAddOpen(false)} $={$} onSave={async (input) => { await addAsset(input); setAddOpen(false); }} />
      <AssetDetailSheet assetId={detailId} onClose={() => setDetailId(null)} $={$} />
    </div>
  );
}

// ── 登记 ──────────────────────────────────────────────────

function AssetAddSheet({ isOpen, onClose, $, onSave }: {
  isOpen: boolean; onClose: () => void; $: string;
  onSave: (input: Omit<LedgerAsset, 'id' | 'createdAt'>) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('other');
  const [price, setPrice] = useState('');
  const [date, setDate] = useState(toLocalDateKey());
  const [status, setStatus] = useState<AssetStatus>('inuse');
  const canSave = name.trim() !== '' && Number(price) > 0;

  const save = async () => {
    if (!canSave) return;
    await onSave({ name: name.trim(), category, price: Number(price), purchaseDate: date, status });
    setName(''); setCategory('other'); setPrice(''); setDate(toLocalDateKey()); setStatus('inuse');
  };

  return (
    <SheetModal
      isOpen={isOpen} onClose={onClose} title="登记资产"
      footer={<button onClick={save} disabled={!canSave} className="w-full py-3.5 rounded-2xl font-bold text-sm bg-primary text-white disabled:opacity-40 active:scale-[0.98]">保存</button>}
    >
      <div className="space-y-4">
        <input
          value={name} onChange={e => setName(e.target.value)} placeholder="名称（如 索尼相机）" autoFocus
          className="w-full px-4 py-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm text-gray-800 dark:text-white placeholder-gray-400 outline-none focus:border-primary"
        />
        <div className="flex flex-wrap gap-1.5">
          {ASSET_CATEGORIES.map(c => (
            <button
              key={c.key} onClick={() => setCategory(c.key)}
              className={`px-2.5 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                category === c.key ? 'bg-primary/10 border-primary/40 text-primary' : 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-400'
              }`}
            >
              {c.icon} {c.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
          <span className="text-xl font-black text-gray-400">{$}</span>
          <input
            type="number" inputMode="decimal" value={price} onChange={e => setPrice(e.target.value)} placeholder="购入价"
            className="flex-1 min-w-0 bg-transparent text-2xl font-black text-gray-900 dark:text-white tabular-nums outline-none"
          />
        </div>
        <div className="flex gap-2">
          <div className="flex rounded-xl bg-gray-100 dark:bg-gray-800 p-1 flex-1">
            {STATUSES.map(st => (
              <button
                key={st} onClick={() => setStatus(st)}
                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-colors ${status === st ? 'bg-white dark:bg-gray-700 text-gray-800 dark:text-white shadow-sm' : 'text-gray-400'}`}
              >
                {ASSET_STATUS[st].label}
              </button>
            ))}
          </div>
          <input
            type="date" value={date} onChange={e => setDate(e.target.value || toLocalDateKey())}
            className="px-3 py-2.5 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm text-gray-700 dark:text-gray-200 tabular-nums outline-none focus:border-primary"
          />
        </div>
      </div>
    </SheetModal>
  );
}

// ── 详情 / 编辑 ───────────────────────────────────────────

function AssetDetailSheet({ assetId, onClose, $ }: { assetId: string | null; onClose: () => void; $: string }) {
  const { assets, updateAsset, deleteAsset } = useAppStore(useShallow(s => ({ assets: s.assets, updateAsset: s.updateAsset, deleteAsset: s.deleteAsset })));
  const asset = assets.find(a => a.id === assetId) ?? null;
  const [addonName, setAddonName] = useState('');
  const [addonAmount, setAddonAmount] = useState('');
  const [confirmDel, setConfirmDel] = useState(false);
  // 改名称 / 价格 / 购入日 / 类目（第 38 批 k）：以前登记错了只能删掉重登，附加费用也跟着没了
  const [edit, setEdit] = useState<{ name: string; price: string; date: string; category: string } | null>(null);
  useEffect(() => { setEdit(null); }, [assetId]);
  const editPrice = edit ? moneyFromInput(edit.price) : 0;
  const canSaveEdit = !!edit && edit.name.trim() !== '' && editPrice > 0;
  const saveEdit = async () => {
    if (!asset || !edit || !canSaveEdit) return;
    await updateAsset(asset.id, {
      name: edit.name.trim().slice(0, 30),
      price: editPrice,
      purchaseDate: /^\d{4}-\d{2}-\d{2}$/.test(edit.date) ? edit.date : asset.purchaseDate,
      category: edit.category,
    });
    setEdit(null);
  };

  const addAddon = async () => {
    if (!asset || !addonName.trim() || !(Number(addonAmount) > 0)) return;
    await updateAsset(asset.id, { addOns: [...(asset.addOns ?? []), { name: addonName.trim(), amount: Number(addonAmount) }] });
    setAddonName(''); setAddonAmount('');
  };
  const removeAddon = async (idx: number) => {
    if (!asset) return;
    await updateAsset(asset.id, { addOns: (asset.addOns ?? []).filter((_, i) => i !== idx) });
  };

  return (
    <>
      <SheetModal isOpen={!!asset} onClose={onClose} title={asset?.name ?? '资产'}>
        {asset && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <span className="text-4xl">{assetIcon(asset.category)}</span>
              <div className="flex-1">
                <div className="text-2xl font-black text-gray-900 dark:text-white tabular-nums">{$}{fmtMoney(assetTotal(asset))}</div>
                <div className="text-xs text-gray-400">购入 {$}{fmtMoney(asset.price)} · {asset.purchaseDate}</div>
              </div>
              {!edit && (
                <button
                  type="button" data-testid="asset-edit"
                  onClick={() => setEdit({ name: asset.name, price: fmtPlain(asset.price), date: asset.purchaseDate, category: asset.category })}
                  className="shrink-0 px-3 py-1.5 rounded-lg text-xs font-semibold bg-primary/10 text-primary"
                >
                  ✎ 修改
                </button>
              )}
            </div>

            {edit && (
              <div className="space-y-2.5 rounded-xl border border-gray-200 dark:border-gray-700 p-3" data-testid="asset-edit-form">
                <input
                  value={edit.name} onChange={e => setEdit({ ...edit, name: e.target.value })} placeholder="名称" aria-label="资产名称"
                  className="w-full px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm text-gray-800 dark:text-white placeholder-gray-400 outline-none focus:border-primary"
                />
                <div className="flex flex-wrap gap-1.5">
                  {ASSET_CATEGORIES.map(c => (
                    <button
                      key={c.key} type="button" onClick={() => setEdit({ ...edit, category: c.key })}
                      className={`px-2.5 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                        edit.category === c.key ? 'bg-primary/10 border-primary/40 text-primary' : 'bg-gray-50 dark:bg-gray-800 border-gray-200 dark:border-gray-700 text-gray-400'
                      }`}
                    >
                      {c.icon} {c.label}
                    </button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <div className="flex flex-1 min-w-0 items-center gap-1.5 px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700">
                    <span className="text-sm font-bold text-gray-400">{$}</span>
                    <input
                      type="text" inputMode="decimal" value={edit.price} aria-label="购入价"
                      onChange={e => setEdit({ ...edit, price: sanitizeMoneyInput(e.target.value) })} placeholder="购入价"
                      className="flex-1 min-w-0 bg-transparent text-sm font-bold text-gray-900 dark:text-white tabular-nums outline-none"
                    />
                  </div>
                  <input
                    type="date" value={edit.date} aria-label="购入日期" onChange={e => setEdit({ ...edit, date: e.target.value || asset.purchaseDate })}
                    className="px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm text-gray-700 dark:text-gray-200 tabular-nums outline-none focus:border-primary"
                  />
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setEdit(null)} className="flex-1 py-2 rounded-lg text-sm font-semibold bg-gray-100 dark:bg-gray-700 text-gray-600 dark:text-gray-200">取消</button>
                  <button type="button" onClick={saveEdit} disabled={!canSaveEdit} className="flex-1 py-2 rounded-lg text-sm font-semibold bg-primary text-white disabled:opacity-40">保存</button>
                </div>
              </div>
            )}

            {/* 状态 */}
            <div className="flex rounded-xl bg-gray-100 dark:bg-gray-800 p-1">
              {STATUSES.map(st => (
                <button
                  key={st} onClick={() => updateAsset(asset.id, { status: st })}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-colors ${asset.status === st ? 'bg-white dark:bg-gray-700 text-gray-800 dark:text-white shadow-sm' : 'text-gray-400'}`}
                >
                  {ASSET_STATUS[st].label}
                </button>
              ))}
            </div>

            {/* 附加费用 */}
            <div>
              <div className="text-xs font-semibold text-gray-600 dark:text-gray-300 mb-2">附加费用</div>
              {asset.addOns?.length ? (
                <div className="space-y-1.5 mb-2">
                  {asset.addOns.map((o, i) => (
                    <div key={i} className="flex items-center gap-2 text-sm">
                      <span className="flex-1 text-gray-700 dark:text-gray-200 truncate">{o.name}</span>
                      <span className="tabular-nums text-gray-500">{$}{fmtMoney(o.amount)}</span>
                      <button onClick={() => removeAddon(i)} aria-label="删除附加费用" className="text-gray-300 hover:text-red-500 px-1">×</button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-gray-400 mb-2">如手机壳、配件、维修费…</p>
              )}
              <div className="flex gap-2">
                <input
                  value={addonName} onChange={e => setAddonName(e.target.value)} placeholder="名称"
                  className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm text-gray-800 dark:text-white placeholder-gray-400 outline-none focus:border-primary"
                />
                <input
                  type="number" inputMode="decimal" value={addonAmount} onChange={e => setAddonAmount(e.target.value)} placeholder="金额"
                  className="w-24 px-3 py-2 rounded-lg bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 text-sm text-gray-800 dark:text-white tabular-nums placeholder-gray-400 outline-none focus:border-primary"
                />
                <button onClick={addAddon} disabled={!addonName.trim() || !(Number(addonAmount) > 0)} className="px-3 py-2 rounded-lg text-sm font-semibold bg-primary/10 text-primary disabled:opacity-40">加</button>
              </div>
            </div>

            <button onClick={() => setConfirmDel(true)} className="w-full py-2.5 rounded-xl text-sm font-semibold text-red-500 bg-red-50 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-900/30 transition-colors">
              删除这件资产
            </button>
          </div>
        )}
      </SheetModal>

      <ConfirmDialog
        isOpen={confirmDel}
        tone="danger"
        title="删除这件资产？"
        description={asset?.name}
        confirmText="删除"
        onConfirm={async () => { if (asset) await deleteAsset(asset.id); setConfirmDel(false); onClose(); }}
        onCancel={() => setConfirmDel(false)}
      />
    </>
  );
}
