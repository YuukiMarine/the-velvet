/**
 * AssetBoard — F5 心相记账「资产」板块（Phase ③）。
 *
 * 把记账从「流水」升成「财富镜」：固定资产（登记的耐用品）∶流动资产（=总余额）的净值视图。
 * 登记不存照片，类目只有一个图标。条目可加「附加费用」（如手机壳）。
 * 流→存桥接在录入确认卡里（大额支出勾「登记为资产」）。
 * 清单和流水同一种行，顶上和记账页同一块钱牌，两张表在 AssetSheets。
 */
import { useMemo, useState } from 'react';
import { useAppStore } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { AssetAddSheet, AssetDetailSheet, assetTotal, slashDay } from '@/components/ledger/AssetSheets';
import { LkIcon, assetGlyph, assetTone } from '@/components/ledger/ui/icons';
import { LkGroup, LkIc, cx } from '@/components/ledger/ui/parts';
import { Split, Wallet } from '@/components/ledger/wallet/Wallet';
import { copyText } from '@/i18n/core';
import { sym, fmtMoney, ASSET_CATEGORIES, ASSET_STATUS } from '@/utils/ledgerFormat';
import type { LedgerAsset } from '@/types';

export function AssetBoard() {
  const { settings, assets, getTotalBalance, getFixedAssetTotal, getSavings, updateSettings } = useAppStore(useShallow(s => ({ settings: s.settings, assets: s.assets, getTotalBalance: s.getTotalBalance, getFixedAssetTotal: s.getFixedAssetTotal, getSavings: s.getSavings, updateSettings: s.updateSettings })));
  const $ = sym(settings.currency);
  const liquid = getTotalBalance();
  const fixed = getFixedAssetTotal();
  const net = liquid + fixed;
  // 存款 = 自律攒下（历月预算结余累积），是流动资产里被「锁住」的一份，不额外计入总财富（避免双算）
  const rawSavings = getSavings();
  const canShow = rawSavings > 0 && liquid > 0;
  const savingsShown = !settings.ledgerSavingsHidden && canShow;
  const savingsAmt = savingsShown ? Math.min(rawSavings, liquid) : 0;
  // 负的（透支 / 信用卡）不占长度，数照样带符号写
  const share = fixed / Math.max(1, Math.max(0, liquid) + fixed);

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
    <div className="lk lk-stage space-y-3.5" data-testid="asset-board">
      <Wallet
        $={$} word="Assets" label={<>总财富</>} amount={net} line={{ label: copyText('固定资产'), value: fixed }}
        gauge={{ big: `${Math.round(share * 100)}%`, small: copyText('买成了东西'), ratio: share }}
        keys={[{ icon: 'plus', label: copyText('登记一件资产'), onTap: () => setAddOpen(true) }]}
      >
        <Split
          $={$}
          parts={[
            { label: <>流动资产</>, value: liquid - savingsAmt },
            ...(savingsShown ? [{ label: <>存款</>, value: savingsAmt }] : []),
            { label: <>固定资产</>, value: fixed },
          ]}
        />
      </Wallet>

      {/* 存款条目（自律攒下，默认显示，可点关；关后可恢复） */}
      {savingsShown ? (
        <LkGroup>
          <div className="lk-li">
            <LkIc name="pig" tone="in" className="hot" />
            <span className="mid"><span className="t1">存款</span><span className="t2">自律攒下 · 过完的每一期省下的加起来</span></span>
            <b className="am in lk-tn">{$}{fmtMoney(savingsAmt)}</b>
            <button type="button" className="lk-iconbtn" aria-label="收起存款条目" onClick={() => updateSettings({ ledgerSavingsHidden: true })}><LkIcon name="x" size={17} /></button>
          </div>
        </LkGroup>
      ) : settings.ledgerSavingsHidden && canShow ? (
        <button type="button" className="lk-linkrow lk-s ghost" onClick={() => updateSettings({ ledgerSavingsHidden: false })}>
          <LkIcon name="pig" size={18} /><span className="lk-tn">显示存款条目（{$}{fmtMoney(Math.min(rawSavings, liquid))}）</span>
        </button>
      ) : null}

      {assets.length === 0 ? (
        <div className="lk-empty"><LkIcon name="laptop" size={34} sw={1.5} /><span>还没有登记的固定资产。<br />把买过的设备 / 乐器登记进来，看看钱变成了什么。</span></div>
      ) : grouped.map((g, gi) => (
        <LkGroup key={g.cat.key} i={gi + 1} name={g.cat.label} sums={g.items.length > 1 && <span><i>{$}{fmtMoney(g.items.reduce((sum, a) => sum + assetTotal(a), 0))}</i></span>}>
          {g.items.map(a => (
            <button key={a.id} type="button" className="lk-li" onClick={() => setDetailId(a.id)}>
              <LkIc name={assetGlyph(a.category)} tone={a.status === 'soldout' ? 'book' : assetTone(a.category)} className={cx(a.status === 'soldout' && 'off')} />
              <span className="mid">
                <span className="t1">{a.name}</span>
                <span className="t2 lk-tn">
                  <i className={cx('lk-state', a.status)}>{ASSET_STATUS[a.status]?.label ?? ''}</i> · {slashDay(a.purchaseDate)}
                  {a.addOns?.length ? ` · 附加 ${a.addOns.length} 项` : ''}
                </span>
              </span>
              <b className={cx('am lk-tn', a.status === 'soldout' && 'gone')}>{$}{fmtMoney(assetTotal(a))}</b>
            </button>
          ))}
        </LkGroup>
      ))}

      <AssetAddSheet isOpen={addOpen} onClose={() => setAddOpen(false)} $={$} />
      <AssetDetailSheet assetId={detailId} onClose={() => setDetailId(null)} $={$} />
    </div>
  );
}
