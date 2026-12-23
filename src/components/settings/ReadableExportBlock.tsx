/**
 * ReadableExportBlock — 「导出成表格 / 文档」（第 38 批 o）。
 *
 * 备份是给 App 恢复用的整库 JSON；这一块出的是能直接打开看的文件：CSV（表格软件）和 Markdown（笔记软件 / 打印）。
 * 只出不进。默认收着（数据管理那一段已经够长），点开才看到范围和六样东西。
 * 三个频道的账号页共用这一块，皮和旁边的「图片包」一个路数。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Mark } from '@/ui/Mark';
import { toLocalDateKey } from '@/store';
import { useUiChannel } from '@/ui/useUiChannel';
import { isNative, isShareCancel } from '@/utils/native';
import { READABLE_ITEMS, countReadable, saveReadable, type ReadableItem, type ReadableKind } from '@/services/readableExport';
import { rangeLabel, resolveRange, type ExportRangeId } from '@/utils/readableExport';

const RANGES: Array<{ id: ExportRangeId; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'year', label: '今年' },
  { id: 'month', label: '本月' },
  { id: 'lastMonth', label: '上月' },
  { id: 'custom', label: '自定义' },
];

export function ReadableExportBlock() {
  const ch = useUiChannel();
  const p5 = ch === 'p5';
  const p3 = ch === 'p3';
  const [open, setOpen] = useState(false);
  const [rangeId, setRangeId] = useState<ExportRangeId>('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [counts, setCounts] = useState<Record<ReadableKind, number> | null>(null);
  const [busy, setBusy] = useState<ReadableKind | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [link, setLink] = useState<{ url: string; filename: string; size: string } | null>(null);
  const linkUrl = useRef<string | null>(null);

  const today = toLocalDateKey();
  const range = useMemo(() => resolveRange(rangeId, today, { from, to }), [rangeId, today, from, to]);

  // 每一项在这个范围里有多少：点开、换范围时数一遍
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void countReadable(range).then((c) => { if (alive) setCounts(c); }).catch(() => { if (alive) setCounts(null); });
    return () => { alive = false; };
  }, [open, range]);

  // 网页端留下的下载链接：离开这一页时收回
  useEffect(() => () => { if (linkUrl.current) URL.revokeObjectURL(linkUrl.current); }, []);

  const run = async (item: ReadableItem) => {
    if (busy) return;
    setBusy(item.kind);
    setMsg(null);
    try {
      const r = await saveReadable(item.kind, range);
      if (!r.file.count) {
        setMsg(`「${item.title}」在这个范围里没有内容。`);
        return;
      }
      if (r.link) {
        if (linkUrl.current) URL.revokeObjectURL(linkUrl.current);
        linkUrl.current = r.link.url;
        setLink(r.link);
        setMsg(`「${item.title}」已生成：${r.file.count} ${item.unit}，${r.link.size}`);
      } else {
        setLink(null);
        setMsg('分享面板已打开，选一个保存的位置（文件 / 云盘 / 发给自己）');
      }
    } catch (e) {
      // 在分享面板上点了取消不算失败
      if (!isShareCancel(e)) setMsg(`导出失败：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
    }
  };

  const ink = p5 ? '#050505' : p3 ? 'var(--p3r-ink, #0a1230)' : undefined;
  const sub = p5 ? '#6b6862' : p3 ? 'var(--p3r-grey, #8a97ad)' : undefined;
  const inkCls = ink ? '' : 'text-gray-800 dark:text-gray-100';
  const subCls = sub ? '' : 'text-gray-500 dark:text-gray-400';
  const inkStyle = ink ? { color: ink } : undefined;
  const subStyle = sub ? { color: sub } : undefined;
  const solid = p5 ? 'bg-[#050505] text-[color:var(--p5-paper,#f0e9df)]' : p3 ? 'bg-[color:var(--p3r-solid,#1b57ff)] text-white' : 'bg-primary text-white';
  const ghost = p5
    ? 'border-2 border-[#050505] text-[#050505]'
    : p3
      ? 'border-2 border-[color:var(--p3r-blue,#1b57ff)] text-[color:var(--p3r-blue,#1b57ff)]'
      : 'border border-gray-300 text-gray-700 dark:border-gray-600 dark:text-gray-200';
  const line = p5 ? 'border-[#050505]' : p3 ? 'border-[rgba(var(--p3r-blue-rgb,27,87,255),0.35)]' : 'border-gray-200 dark:border-gray-700';
  const rowLine = p5 ? 'border-[rgba(5,5,5,0.2)]' : p3 ? 'border-[rgba(var(--p3r-blue-rgb,27,87,255),0.18)]' : 'border-gray-100 dark:border-gray-700';
  // 夜间配色下让系统画的日历小图标也跟着变浅（color-scheme）
  const field = p5
    ? 'border-2 border-[#050505] bg-white text-[#050505]'
    : p3
      ? 'border border-[rgba(var(--p3r-blue-rgb,27,87,255),0.35)] bg-white text-[color:var(--p3r-ink,#0a1230)] dark:[color-scheme:dark]'
      : 'border border-gray-300 bg-white text-gray-800 dark:border-gray-600 dark:bg-gray-900 dark:text-gray-100 dark:[color-scheme:dark]';

  return (
    <div className={`readable-export mt-3 rounded-xl border p-3 ${line}`} data-testid="readable-export">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex w-full items-center justify-between gap-3 text-left">
        <span className="min-w-0">
          <span className={`block text-[12px] font-black ${inkCls}`} style={inkStyle}>导出成表格 / 文档</span>
          <span className={`mt-0.5 block text-[11px] leading-relaxed ${subCls}`} style={subStyle}>
            CSV 和 Markdown：能直接打开看的文件。和备份不同，它们不能再导回来。
          </span>
        </span>
        <span aria-hidden className={`shrink-0 transition-transform ${open ? 'rotate-90' : ''} ${inkCls}`} style={inkStyle}><Mark name="play" size={11} /></span>
      </button>

      {open && (
        <div className="mt-3 space-y-2.5">
          <div role="group" aria-label="时间范围" className="flex flex-wrap gap-1.5">
            {RANGES.map((r) => (
              <button key={r.id} type="button" aria-pressed={rangeId === r.id} onClick={() => setRangeId(r.id)}
                className={`rounded-lg px-2.5 py-1.5 text-[12px] font-black ${rangeId === r.id ? solid : ghost}`}>
                {r.label}
              </button>
            ))}
          </div>
          {rangeId === 'custom' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input type="date" aria-label="从哪天" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)}
                className={`min-w-[8.75rem] flex-1 rounded-lg px-2 py-1.5 text-[12px] font-bold ${field}`} />
              <span className={`text-[12px] font-black ${inkCls}`} style={inkStyle}>~</span>
              <input type="date" aria-label="到哪天" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)}
                className={`min-w-[8.75rem] flex-1 rounded-lg px-2 py-1.5 text-[12px] font-bold ${field}`} />
            </div>
          )}
          <p className={`text-[11px] ${subCls}`} style={subStyle} data-testid="readable-range">
            范围：{rangeLabel(range)}{rangeId === 'custom' && !range.from && !range.to ? '（两个日期都没填 = 全部）' : ''}
          </p>

          <ul className={`border-t ${rowLine}`}>
            {READABLE_ITEMS.map((it) => {
              const n = counts?.[it.kind];
              const empty = n === 0;
              return (
                <li key={it.kind} className={`flex items-center gap-2.5 border-b py-2.5 ${rowLine}`} data-testid={`readable-${it.kind}`}>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-1.5">
                      <span className={`text-[13px] font-black ${inkCls}`} style={inkStyle}>{it.title}</span>
                      <span className={`text-[10px] font-black tracking-wide ${subCls}`} style={subStyle}>{it.format}</span>
                      {n !== undefined && (
                        <span className={`text-[11px] font-bold ${subCls}`} style={subStyle}>
                          {empty ? `没有${it.ranged ? '（这个范围）' : ''}` : `${n} ${it.unit}`}
                        </span>
                      )}
                    </div>
                    <p className={`mt-0.5 text-[11px] leading-relaxed ${subCls}`} style={subStyle}>{it.desc}</p>
                  </div>
                  <button type="button" onClick={() => void run(it)} disabled={!!busy || empty}
                    aria-label={`导出${it.title}`}
                    className={`shrink-0 rounded-lg px-3 py-2 text-[12px] font-black disabled:opacity-40 ${solid}`}>
                    {busy === it.kind ? '生成中…' : isNative() ? '分享' : '导出'}
                  </button>
                </li>
              );
            })}
          </ul>

          {link && (
            <a href={link.url} download={link.filename} target="_blank" rel="noopener noreferrer"
              className="block truncate text-[11px] font-bold text-primary underline underline-offset-2">
              {link.filename}（{link.size}）· 点击另存为
            </a>
          )}
          {msg && <p role="status" className={`text-[11px] ${subCls}`} style={subStyle}>{msg}</p>}
          <p className={`text-[11px] leading-relaxed ${subCls}`} style={subStyle}>
            记账流水和聊天原文平时只存在这台设备上。导出的文件在你手里——放在哪、给谁看，由你决定。
          </p>
        </div>
      )}
    </div>
  );
}
