/**
 * AssetBoard — F5 心相记账「资产」板块（Phase ③）。
 *
 * 把记账从「流水」升成「财富镜」：固定资产（登记的耐用品）∶流动资产（=总余额）的净值视图。
 * 登记不存照片，类目只有一个图标。条目可加「附加费用」（如手机壳）。
 * 流→存桥接在录入确认卡里（大额支出勾「登记为资产」）。
 * 第 38 批 s：清单换成和流水同一种行，两张表拆到 AssetSheets。
 */
import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { useAppStore } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { AssetAddSheet, AssetDetailSheet, assetTotal, slashDay } from '@/components/ledger/AssetSheets';
import { Donut } from '@/components/ledger/Donut';
import { LkIcon, assetGlyph, assetTone } from '@/components/ledger/ui/icons';
import { LkBtn, LkIc, cx } from '@/components/ledger/ui/parts';
import { fitSize, sym, fmtMoney, fmtSigned, ASSET_CATEGORIES, ASSET_STATUS } from '@/utils/ledgerFormat';
import type { LedgerAsset } from '@/types';

const rise = (i: number) => ({
  initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 },
  transition: { delay: 0.04 + Math.min(i, 6) * 0.05, type: 'spring' as const, stiffness: 380, damping: 30 },
});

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
  const segs = [
    { key: 'liquid', hex: '#818cf8', amt: liquid - savingsAmt, label: '流动资产' },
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
    <div className="lk lk-stage space-y-3.5" data-testid="asset-board">
      {/* 净值：总财富甜甜圈环（流动 / 存款 / 固定） */}
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 12 }} animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ type: 'spring', stiffness: 300, damping: 24 }}
        className="lk-card lk-s flex items-center gap-4" style={{ paddingTop: 16, paddingBottom: 16 }}
      >
        {/* 第 13 轮 P0：净值 / 流动资金可能是负的（透支 / 信用卡）——环只画正的部分，数字带符号显示（原来 fmtMoney 取绝对值，负数显示成正数） */}
        <Donut segments={segs.map(sg => ({ value: Math.max(0, sg.amt), color: sg.hex }))} total={Math.max(0, net)} variant="card" track={net <= 0}>
          <span className="lk-lbl" style={{ fontSize: 11.5 }}>总财富</span>
          <b className="lk-num" style={{ fontSize: fitSize(fmtSigned(net, $), 78, 17), color: net < 0 ? 'var(--lk-bad)' : 'var(--lk-ink)' }}>{fmtSigned(net, $)}</b>
        </Donut>
        <div className="min-w-0 flex-1 space-y-2.5">
          {segs.map(sg => (
            <div key={sg.key} className="flex items-center gap-2 text-[13.5px]">
              <span aria-hidden className="lk-dot lk-s" style={{ ['--bg' as string]: sg.hex }} />
              <span className="flex-none" style={{ color: 'var(--lk-sub)' }}>{sg.label}</span>
              <b className="lk-tn lk-cut ml-auto" style={{ color: sg.amt < 0 ? 'var(--lk-bad)' : 'var(--lk-ink)' }}>{fmtSigned(sg.amt, $)}</b>
            </div>
          ))}
        </div>
      </motion.div>

      {/* 存款条目（自律攒下，默认显示，可点关；关后可恢复） */}
      {savingsShown ? (
        <motion.div {...rise(1)} className="lk-card lk-s lk-li">
          <LkIc name="pig" tone="in" />
          <span className="mid"><span className="t1">存款</span><span className="t2">自律攒下 · 过完的每一期省下的加起来</span></span>
          <b className="am in lk-tn">{$}{fmtMoney(savingsAmt)}</b>
          <button type="button" className="lk-iconbtn" aria-label="收起存款条目" onClick={() => updateSettings({ ledgerSavingsHidden: true })}><LkIcon name="x" size={17} /></button>
        </motion.div>
      ) : settings.ledgerSavingsHidden && canShow ? (
        <button type="button" className="lk-linkrow lk-s ghost" onClick={() => updateSettings({ ledgerSavingsHidden: false })}>
          <LkIcon name="pig" size={18} /><span className="lk-tn">显示存款条目（{$}{fmtMoney(Math.min(rawSavings, liquid))}）</span>
        </button>
      ) : null}

      <LkBtn size="sm" icon="plus" onClick={() => setAddOpen(true)}>登记一件资产</LkBtn>

      {assets.length === 0 ? (
        <div className="lk-empty"><LkIcon name="laptop" size={34} sw={1.5} /><span>还没有登记的固定资产。<br />把买过的设备 / 乐器登记进来，看看钱变成了什么。</span></div>
      ) : grouped.map((g, gi) => (
        <motion.section key={g.cat.key} {...rise(gi + 1)}>
          <div className="lk-dayhead"><b>{g.cat.label}</b><span className="lk-tn">{$}{fmtMoney(g.items.reduce((sum, a) => sum + assetTotal(a), 0))}</span></div>
          <div className="lk-list lk-s"><div className="lk-rows">
            {g.items.map(a => (
              <button key={a.id} type="button" className="lk-li" onClick={() => setDetailId(a.id)}>
                <LkIc name={assetGlyph(a.category)} tone={a.status === 'soldout' ? 'book' : assetTone(a.category)} />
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
          </div></div>
        </motion.section>
      ))}

      <AssetAddSheet isOpen={addOpen} onClose={() => setAddOpen(false)} $={$} />
      <AssetDetailSheet assetId={detailId} onClose={() => setDetailId(null)} $={$} />
    </div>
  );
}
