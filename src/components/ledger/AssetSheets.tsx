/**
 * AssetSheets — 资产的两张表：登记一件、看 / 改一件（第 38 批 s 从 AssetBoard 拆出来，换成记账零件）。
 *
 * 以前这里还是系统日期框和系统数字键盘，和记一笔两个样子；现在共用数字键盘、日历和线条图标。
 */
import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore, toLocalDateKey } from '@/store';
import { SheetModal } from '@/components/SheetModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DayPicker } from '@/components/ledger/ui/DayPicker';
import { MoneyField, useMoneyPad, type PadField } from '@/components/ledger/ui/MoneyField';
import { LkIcon, assetGlyph, assetTone } from '@/components/ledger/ui/icons';
import { LkBtn, LkField, LkIc, LkPick, LkSeg } from '@/components/ledger/ui/parts';
import { useTyping } from '@/components/ledger/ui/useTyping';
import { ASSET_CATEGORIES, ASSET_STATUS, fmtMoney } from '@/utils/ledgerFormat';
import { dayText } from '@/utils/ledgerCalendar';
import { evalExpr, toExpr } from '@/utils/ledgerKeypad';
import type { LedgerAsset } from '@/types';
import { copyText } from '@/i18n/core';

type AssetStatus = LedgerAsset['status'];
const statusItems = () => (['inuse', 'idle', 'soldout'] as const).map(key => ({ key, label: ASSET_STATUS[key].label }));
export const assetTotal = (a: LedgerAsset): number => a.price + (a.addOns?.reduce((s, o) => s + o.amount, 0) ?? 0);
/** '2025-12-09' → '2025/12/9'（列表和卡片里放不下带周几的长写法） */
export const slashDay = (d: string): string => d.replace(/^(\d{4})-0?(\d+)-0?(\d+)$/, '$1/$2/$3');

interface Draft { name: string; category: string; price: string; date: string; status: AssetStatus }
const blank = (): Draft => ({ name: '', category: 'other', price: '', date: toLocalDateKey(), status: 'inuse' });
const canSave = (d: Draft): boolean => d.name.trim() !== '' && evalExpr(d.price) > 0;

/** 名字 / 类别 / 价格 / 哪天买的：登记和修改共用 */
function AssetFields({ d, set, $, priceField, onDay, autoFocus }: {
  d: Draft;
  set: (patch: Partial<Draft>) => void;
  $: string;
  priceField: ReturnType<ReturnType<typeof useMoneyPad>['bind']>;
  onDay: () => void;
  autoFocus?: boolean;
}) {
  const today = toLocalDateKey();
  return (
    <>
      <LkField label="名字" aria-label="资产名称" value={d.name} maxLength={30} autoFocus={autoFocus} placeholder="比如：索尼相机" enterKeyHint="done"
        onChange={e => set({ name: e.target.value })}
        onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); }}
      />
      <div className="lk-fld">
        <span className="lk-lbl">类别</span>
        <div className="lk-chips" role="group" aria-label="资产类别">
          {ASSET_CATEGORIES.map(c => (
            <button key={c.key} type="button" className="lk-chip lk-s" aria-pressed={d.category === c.key} onClick={() => set({ category: c.key })}><LkIcon name={assetGlyph(c.key)} size={16} />{c.label}</button>
          ))}
        </div>
      </div>
      <div className="lk-fld">
        <span className="lk-lbl">购入价</span>
        <MoneyField $={$} aria="购入价" size={26} {...priceField} />
      </div>
      <div className="lk-fld">
        <span className="lk-lbl">哪天买的</span>
        <LkPick icon="cal" aria-label={`购入日期：${dayText(d.date, today)}`} text={dayText(d.date, today)} empty="选一天" onClick={onDay} />
      </div>
    </>
  );
}

// ── 登记 ──────────────────────────────────────────────────
export function AssetAddSheet({ isOpen, onClose, $ }: { isOpen: boolean; onClose: () => void; $: string }) {
  const addAsset = useAppStore(s => s.addAsset);
  const [d, setD] = useState<Draft>(blank);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<Draft>) => setD(x => ({ ...x, ...patch }));
  const { yielding, stop, bind } = useTyping(isOpen);
  const pad = useMoneyPad(isOpen, [{ id: 'price', expr: d.price, onExpr: price => set({ price }) }], { yielding, onOpen: stop, paused: picking });

  // 填到一半关掉再打开：还在；没填过的话日期换成今天
  useEffect(() => {
    if (!isOpen) return;
    setD(x => (x.name || x.price ? x : blank()));
    setPicking(false);
    pad.set(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const save = async () => {
    if (!canSave(d) || busy) return;
    setBusy(true);
    try {
      await addAsset({ name: d.name.trim(), category: d.category, price: evalExpr(d.price), purchaseDate: d.date, status: d.status });
      onClose();
      setD(blank());
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SheetModal
        isOpen={isOpen} onClose={onClose} title="登记资产" tight busy={busy}
        footer={pad.up || yielding ? undefined : <div className="lk lk-form"><LkBtn tone="pri" disabled={!canSave(d) || busy} onClick={() => void save()}>{!d.name.trim() ? '先起个名字' : !(evalExpr(d.price) > 0) ? '再填个价格' : '登记'}</LkBtn></div>}
        dock={pad.dock}
      >
        <div className="lk lk-form space-y-3.5" data-testid="asset-form" {...bind}>
          <AssetFields d={d} set={set} $={$} priceField={pad.bind('price')} onDay={() => { pad.set(null); setPicking(true); }} autoFocus />
          <div className="lk-fld">
            <span className="lk-lbl">现在</span>
            <LkSeg wide items={statusItems()} value={d.status} onChange={status => set({ status })} label="这件东西的状态" />
          </div>
        </div>
      </SheetModal>
      <DayPicker open={picking} onClose={() => setPicking(false)} value={d.date} onPick={date => set({ date })} today={toLocalDateKey()} title="哪天买的" verb="买于" />
    </>
  );
}

// ── 详情 / 修改 ───────────────────────────────────────────
export function AssetDetailSheet({ assetId, onClose, $ }: { assetId: string | null; onClose: () => void; $: string }) {
  const { assets, updateAsset, deleteAsset } = useAppStore(useShallow(s => ({ assets: s.assets, updateAsset: s.updateAsset, deleteAsset: s.deleteAsset })));
  const live = assets.find(a => a.id === assetId);
  // 收起动画期间外面已经把选中的清掉了：留着最后一次的内容，别闪空
  const last = useRef<LedgerAsset | undefined>(live);
  if (live) last.current = live;
  const asset = live ?? last.current;
  const open = !!live;

  // 改名称 / 价格 / 购入日 / 类目：以前登记错了只能删掉重登，附加费用也跟着没了
  const [edit, setEdit] = useState<Draft | null>(null);
  const [addon, setAddon] = useState({ name: '', amount: '' });
  const [picking, setPicking] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const { yielding, stop, bind } = useTyping(open);
  const setE = (patch: Partial<Draft>) => setEdit(x => (x ? { ...x, ...patch } : x));

  const canAdd = addon.name.trim() !== '' && evalExpr(addon.amount) > 0;
  const addAddon = async () => {
    if (!asset || !canAdd) return;
    await updateAsset(asset.id, { addOns: [...(asset.addOns ?? []), { name: addon.name.trim().slice(0, 30), amount: evalExpr(addon.amount) }] });
    setAddon({ name: '', amount: '' });
    pad.set(null);
  };
  const fields: PadField[] = edit
    ? [{ id: 'price', expr: edit.price, onExpr: price => setE({ price }) }]
    : [{ id: 'addon', expr: addon.amount, onExpr: amount => setAddon(x => ({ ...x, amount })) }];
  const pad = useMoneyPad(open, fields, {
    yielding, onOpen: stop, paused: picking || confirmDel,
    ...(edit ? {} : { go: { label: copyText('加上'), run: () => void addAddon(), disabled: !canAdd } }),
  });

  useEffect(() => {
    setEdit(null); setAddon({ name: '', amount: '' }); setPicking(false); setConfirmDel(false); pad.set(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetId]);

  const saveEdit = async () => {
    if (!asset || !edit || !canSave(edit)) return;
    await updateAsset(asset.id, { name: edit.name.trim().slice(0, 30), price: evalExpr(edit.price), purchaseDate: edit.date, category: edit.category });
    pad.set(null);
    setEdit(null);
  };
  const startEdit = () => {
    if (!asset) return;
    pad.set(null);
    setEdit({ name: asset.name, category: asset.category, price: toExpr(asset.price), date: asset.purchaseDate, status: asset.status });
  };

  return (
    <>
      <SheetModal
        isOpen={open} onClose={onClose} title={edit ? '修改资产' : asset?.name ?? '资产'} tight
        footer={!edit || pad.up || yielding ? undefined : (
          <div className="lk lk-form lk-btns">
            <LkBtn onClick={() => { pad.set(null); setEdit(null); }}>取消</LkBtn>
            <LkBtn tone="pri" main disabled={!canSave(edit)} onClick={() => void saveEdit()}>保存</LkBtn>
          </div>
        )}
        dock={pad.dock}
      >
        {asset && (edit ? (
          <div className="lk lk-form space-y-3.5" data-testid="asset-edit-form" {...bind}>
            <AssetFields d={edit} set={setE} $={$} priceField={pad.bind('price')} onDay={() => { pad.set(null); setPicking(true); }} />
          </div>
        ) : (
          <div className="lk lk-form space-y-3.5" data-testid="asset-detail" {...bind}>
            <div className="lk-card lk-s lk-li" style={{ paddingTop: 14, paddingBottom: 14 }}>
              <LkIc name={assetGlyph(asset.category)} tone={assetTone(asset.category)} />
              <div className="mid">
                <b className="lk-num block" style={{ fontSize: 26, lineHeight: 1.15 }}>{$}{fmtMoney(assetTotal(asset))}</b>
                <span className="t2 lk-tn">购入 {$}{fmtMoney(asset.price)} · {slashDay(asset.purchaseDate)}</span>
              </div>
              <LkBtn size="xs" icon="pen" data-testid="asset-edit" onClick={startEdit}>修改</LkBtn>
            </div>

            <LkSeg wide items={statusItems()} value={asset.status} onChange={status => void updateAsset(asset.id, { status })} label="这件东西的状态" />

            <div className="lk-sec">
              <div className="lk-hd"><span className="lk-lbl">附加费用</span><span className="lk-fine">{asset.addOns?.length ? '算进总价里' : '手机壳、配件、维修费…'}</span></div>
              {!!asset.addOns?.length && (
                <div className="lk-card lk-s lk-items">
                  {asset.addOns.map((o, i) => (
                    <div key={i} className="lk-item">
                      <span className="mid"><span className="t1">{o.name}</span></span>
                      <b className="lk-num">{$}{fmtMoney(o.amount)}</b>
                      <button type="button" className="lk-iconbtn" aria-label={`删掉「${o.name}」`} onClick={() => void updateAsset(asset.id, { addOns: (asset.addOns ?? []).filter((_, k) => k !== i) })}><LkIcon name="x" size={17} /></button>
                    </div>
                  ))}
                </div>
              )}
              <div className="lk-duo">
                <LkField aria-label="附加费用的名字" value={addon.name} maxLength={30} placeholder="名字" enterKeyHint="next" onChange={e => setAddon(x => ({ ...x, name: e.target.value }))}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.blur(); stop(); pad.set('addon'); } }}
                />
                <MoneyField $={$} aria="附加费用的金额" size={20} className="slim" {...pad.bind('addon')} />
              </div>
              {(addon.name.trim() !== '' || addon.amount !== '') && !pad.up && !yielding && (
                <LkBtn size="sm" icon="plus" disabled={!canAdd} onClick={() => void addAddon()}>加上这一项</LkBtn>
              )}
            </div>

            <button type="button" className="lk-link dng" onClick={() => { pad.set(null); setConfirmDel(true); }}><LkIcon name="trash" size={17} />删除这件资产</button>
          </div>
        ))}
      </SheetModal>

      <DayPicker open={picking} onClose={() => setPicking(false)} value={edit?.date ?? ''} onPick={date => setE({ date })} today={toLocalDateKey()} title="哪天买的" verb="买于" />
      <ConfirmDialog
        isOpen={confirmDel}
        tone="danger"
        title="删除这件资产？"
        description={asset ? `「${asset.name}」会从资产里去掉；当时那笔支出还在流水里。` : undefined}
        confirmText="删除"
        onConfirm={async () => { if (asset) await deleteAsset(asset.id); setConfirmDel(false); onClose(); }}
        onCancel={() => setConfirmDel(false)}
      />
    </>
  );
}
