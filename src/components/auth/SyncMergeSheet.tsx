/**
 * 「和云端对一对」（查阅并合并，v2.7.0.6 第 3 轮）。
 *
 * 由 cloudStore.mergeOpen 驱动、挂在 App 顶层（同步时发现某几张表两边都改过、自动合不了时也会打开，顶上点名是哪几张）。
 * 打开就对一遍账：按表列出 只本机有 / 只云端有 / 两边不同 的条数，点一张表能看几条样本；
 * 然后三选一：合并（两边都留，冲突按选的一边）/ 以本机为准（覆盖云端）/ 以云端为准（覆盖本机）。
 * 没有删除记录之前，「只云端有」分不清是别处新加的还是本机删掉的：默认留，用户可以按表勾「丢掉」。
 * 高亮的只有合并；两颗整份覆盖的会抹掉一边，都用危险样式、都要再确认一次。
 */
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SheetModal } from '@/components/SheetModal';
import { DownloadIcon, UploadIcon } from '@/components/icons';
import { TalkDots } from '@/components/talk/Talk';
import { copyText } from '@/i18n/core';
import { tableLabel } from '@/services/backupFormat';
import { applyMerge, previewMerge, pullAll, pushAll, type MergePreview, type MergeTotals } from '@/services/sync';
import type { MergeSide, TableMergeStats } from '@/services/syncMerge';
import { useCloudStore } from '@/store/cloud';
import { AltButton, CheckRow, Chips, DangerButton, Field, Fold, FormError, MiniTag, SheetActions } from '@/ui/dialog/parts';

type Way = 'merge' | MergeSide;
type Done = { way: MergeSide } | { way: 'merge'; side: MergeSide; r: MergeTotals };

/** 几条样本，后面还有就点三个点 */
const Samples = ({ list, n }: { list: string[]; n: number }) => <>{list.join('；')}{n > list.length ? ' …' : ''}</>;

/** 差在哪：收着的时候也看得见 */
const Gap = ({ t }: { t: TableMergeStats }) => {
  const bits = [t.onlyLocal > 0 && <>本机多 {t.onlyLocal}</>, t.onlyCloud > 0 && <>云端多 {t.onlyCloud}</>, t.conflict > 0 && <>不同 {t.conflict}</>].filter(Boolean);
  return <>{bits.map((b, i) => <Fragment key={i}>{i > 0 && ' · '}{b}</Fragment>)}</>;
};

const Table = ({ t, open, onToggle, drop, onDrop }: { t: TableMergeStats; open: boolean; onToggle: () => void; drop: boolean; onDrop: (v: boolean) => void }) => (
  <Fold title={tableLabel(t.key)} note={<Gap t={t} />} open={open} onToggle={onToggle}>
    <dl className="vf-kv">
      <div><dd className="!mt-0">本机一共 {t.local} 条，云端一共 {t.cloud} 条</dd></div>
      {t.samples.onlyLocal.length > 0 && <div><dt><MiniTag>只本机有 {t.onlyLocal}</MiniTag></dt><dd><Samples list={t.samples.onlyLocal} n={t.onlyLocal} /></dd></div>}
      {t.samples.onlyCloud.length > 0 && <div><dt><MiniTag>只云端有 {t.onlyCloud}</MiniTag></dt><dd><Samples list={t.samples.onlyCloud} n={t.onlyCloud} /></dd></div>}
      {t.samples.conflict.length > 0 && <div><dt><MiniTag hot>两边不同 {t.conflict}</MiniTag></dt><dd><Samples list={t.samples.conflict} n={t.conflict} /></dd></div>}
    </dl>
    {t.onlyCloud > 0 && <CheckRow checked={drop} onChange={onDrop} title={<>合并时丢掉云端多出来的 {t.onlyCloud} 条</>} hint="确认是我在这台设备上删掉的" />}
  </Fold>
);

export function SyncMergeSheet() {
  const open = useCloudStore((s) => s.mergeOpen), hint = useCloudStore((s) => s.mergeHint), setOpen = useCloudStore((s) => s.setMergeOpen);
  const [preview, setPreview] = useState<MergePreview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<Way | null>(null);
  const [side, setSide] = useState<MergeSide>('local');
  const [drop, setDrop] = useState<Set<string>>(new Set());
  const [spread, setSpread] = useState<string | null>(null);
  const [ask, setAsk] = useState<MergeSide | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  const round = useRef(0);

  /** 对一遍账。上一回的结果来晚了不算数 */
  const load = useCallback(() => {
    const at = ++round.current;
    setPreview(null); setError(''); setDone(null); setDrop(new Set()); setSpread(null); setSide('local'); setAsk(null);
    previewMerge()
      .then((p) => { if (at === round.current) setPreview(p); })
      .catch((e) => { if (at === round.current) setError(e instanceof Error ? e.message : copyText('没对上账，请稍后再试')); });
  }, []);
  useEffect(() => {
    if (!open) return;
    load();
    return () => { round.current++; };
  }, [open, load]);

  const close = () => { if (!busy) setOpen(false); };
  const run = async (way: Way) => {
    if (busy) return;
    setAsk(null); setBusy(way); setError('');
    try {
      if (way === 'merge') setDone({ way, side, r: await applyMerge({ conflictWins: side, dropOnlyCloud: drop }) });
      else { await (way === 'local' ? pushAll({ force: true }) : pullAll()); setDone({ way }); }
    } catch (e) {
      setError(e instanceof Error ? e.message : copyText('没做成，请稍后再试'));
    } finally {
      setBusy(null);
    }
  };

  const tables = preview?.tables.filter((t) => t.onlyLocal || t.onlyCloud || t.conflict) ?? [];
  const conflicts = tables.reduce((s, t) => s + t.conflict, 0), same = !!preview && !tables.length;
  const waiting = !preview && !error;

  return (
    <>
      <SheetModal
        isOpen={open}
        onClose={close}
        position="bottom"
        title="和云端对一对"
        busy={!!busy}
        footer={
          done || same ? <SheetActions ok="知道了" onOk={close} />
            : preview ? <SheetActions cancel="先不动" onCancel={close} ok={busy === 'merge' ? '合并中…' : <>合并<small className="block text-[12px] leading-tight">两边都留</small></>} busy={!!busy} onOk={() => void run('merge')} />
              : <button type="button" onClick={close} className="w-full rounded-xl bg-gray-100 dark:bg-gray-800">先不看了</button>
        }
      >
        <div data-testid="cloud-merge">
          {done ? (
            <p className="text-[15px] leading-relaxed" role="status">
              {done.way === 'merge' ? <><b className="block text-[17px] font-black">合并好了</b>留下本机独有的 {done.r.onlyLocal} 条、云端独有的 {done.r.onlyCloud} 条，两边不同的 {done.r.conflict} 条按{done.side === 'local' ? '本机' : '云端'}。已经推到云端。</>
                : done.way === 'local' ? <><b className="block text-[17px] font-black">云端换好了</b>现在和这台设备上的一样。</>
                  : <><b className="block text-[17px] font-black">这台设备换好了</b>现在和云端的一样。</>}
            </p>
          ) : (
            <>
              {!!hint?.length && (
                <p className="mb-3.5 text-[13px] leading-relaxed"><b className="block text-[15px] font-black">{hint.map(tableLabel).join('、')}自动合不了</b>这台设备和云端都有改动。先看看差在哪，再决定怎么合。</p>
              )}
              {waiting && <p className="flex items-center gap-2.5 py-3 text-[14px]" role="status">正在对账<TalkDots /></p>}
              {/* 没对上账时说清楚是哪一步，重试放手边；合到一半出错则只说原因，下面的数字还在 */}
              <FormError>{error}</FormError>
              {!preview && error && <AltButton className="vf-sm mt-2.5" onClick={load}>重试</AltButton>}
              {same && <p className="py-2 text-[15px] leading-relaxed"><b className="block text-[17px] font-black">两边一样</b>没什么要合的。</p>}
              {tables.length > 0 && (
                <>
                  {tables.map((t) => (
                    <Table key={t.key} t={t} open={spread === t.key} onToggle={() => setSpread(spread === t.key ? null : t.key)}
                      drop={drop.has(t.key)} onDrop={(v) => setDrop((prev) => { const n = new Set(prev); if (v) n.add(t.key); else n.delete(t.key); return n; })} />
                  ))}
                  {conflicts > 0 && (
                    <Field group label={<>两边都改过的 {conflicts} 条，留哪边</>} className="mt-4">
                      <Chips label="两边都改过的，留哪边" cols={2} value={side} onPick={setSide} items={[{ value: 'local', label: '本机' }, { value: 'cloud', label: '云端' }]} />
                    </Field>
                  )}
                  <p className="mt-3.5 text-[13px] leading-relaxed">合并是两边都留：只有一边有的留下，两边不同的按上面选的来；成就和技能取解锁的那边，同一天的任务完成取次数多的。</p>
                  <DangerButton disabled={!!busy} onClick={() => setAsk('cloud')}><span className="inline-flex items-center gap-2"><DownloadIcon className="h-[18px] w-[18px]" />{busy === 'cloud' ? '下载中…' : '从云端下载并覆盖'}</span></DangerButton>
                  <DangerButton disabled={!!busy} onClick={() => setAsk('local')}><span className="inline-flex items-center gap-2"><UploadIcon className="h-[18px] w-[18px]" />{busy === 'local' ? '上传中…' : '上传本地数据覆盖云端'}</span></DangerButton>
                </>
              )}
            </>
          )}
        </div>
      </SheetModal>
      <ConfirmDialog
        isOpen={!!ask} tone="danger" title={ask === 'cloud' ? '用云端覆盖这台设备？' : '用这台设备覆盖云端？'}
        description={ask === 'cloud' ? '只在这台设备上有的记录会一起没掉，没法撤销。' : '只在云端有的记录会一起没掉，没法撤销。'}
        confirmText="覆盖" onCancel={() => setAsk(null)} onConfirm={() => { if (ask) void run(ask); }}
      />
    </>
  );
}
