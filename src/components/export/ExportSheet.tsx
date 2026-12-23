/**
 * 导出（第 38 批 o 做的是六样各点各的，ff 重做）：挑几样，打成一个压缩包；只挑一样就直接给那个文件。
 *
 * 备份是给 App 恢复用的整库 JSON；这里出的是能直接打开看的：文档（Markdown）和表格（CSV）。只出不进。
 * 挑好以后在后台一样样备好、压好（大小是真的，不是估的），按下去只剩拼接。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { CatSilhouetteIcon } from '@/components/Navigation';
import { DayPicker } from '@/components/ledger/ui/DayPicker';
import { LkIcon, type LkIconName } from '@/components/ledger/ui/icons';
import { LkBtn, LkHint, LkPick, LkSeg } from '@/components/ledger/ui/parts';
import { LkToastHost, showLkToast } from '@/components/ledger/ui/toast';
import { READABLE_ITEMS, countReadable, prepareReadable, readableSize, shareReadable, type ReadableKind, type ReadableLink, type ReadablePrepared } from '@/services/readableExport';
import { toLocalDateKey } from '@/store';
import { fileSize, isShareCancel } from '@/utils/native';
import { resolveRange, type ExportRangeId } from '@/utils/readableExport';
import './export.css';

const RANGES: Array<{ key: ExportRangeId; label: string }> = [
  { key: 'all', label: '全部' }, { key: 'year', label: '今年' }, { key: 'month', label: '本月' }, { key: 'lastMonth', label: '上月' }, { key: 'custom', label: '自选' },
];
const ICON: Record<ReadableKind, LkIconName | 'cat'> = {
  journal: 'study', records: 'bars', todos: 'okc', ledger: 'receipt', summaries: 'pen', chat: 'cat', trials: 'glass', tarot: 'arcana', wishes: 'flag',
};
const FIRST: ReadableKind[] = ['journal', 'records', 'todos', 'ledger', 'summaries'];
/** 平时只存在本机的两样：发出去之前提一句 */
const LOCAL_ONLY: ReadableKind[] = ['ledger', 'chat'];
/** 12 月 5 日；不是今年的带上年份 */
const short = (day: string, today: string) => { const [y, m, d] = day.split('-').map(Number); return `${y === Number(today.slice(0, 4)) ? '' : `${y} 年 `}${m} 月 ${d} 日`; };
const titleOf = (k: ReadableKind) => READABLE_ITEMS.find(x => x.kind === k)!.title;

export default function ExportSheet({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const today = toLocalDateKey();
  const [rangeId, setRangeId] = useState<ExportRangeId>('all');
  const [from, setFrom] = useState(''), [to, setTo] = useState('');
  const [day, setDay] = useState<'from' | 'to' | null>(null);
  const [on, setOn] = useState<ReadableKind[]>(FIRST);
  const [counts, setCounts] = useState<Record<ReadableKind, number> | null>(null);
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const [link, setLink] = useState<ReadableLink>(null);
  const range = useMemo(() => resolveRange(rangeId, today, { from, to }), [rangeId, today, from, to]);

  /** 备好的（换了范围整个作废）；正在备的只有一条线，挨个来 */
  const ready = useRef(new Map<ReadableKind, ReadablePrepared>()), linkUrl = useRef<string | null>(null);
  const [, bump] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    ready.current = new Map();
    setCounts(null); setErr('');
    void countReadable(range).then(c => { if (alive) setCounts(c); }).catch(() => { if (alive) setErr('读不出数据，关掉再打开试一次'); });
    return () => { alive = false; };
  }, [isOpen, range]);
  useEffect(() => () => { if (linkUrl.current) URL.revokeObjectURL(linkUrl.current); }, []);

  /** 真的会导出的：挑了、而且这段时间里有东西 */
  const take = useMemo(() => READABLE_ITEMS.map(x => x.kind).filter(k => on.includes(k) && !!counts?.[k]), [on, counts]), key = take.join(',');
  const prepare = useCallback(async (list: ReadableKind[], alive: () => boolean) => {
    const box = ready.current;
    for (const k of list) {
      if (box.has(k)) continue;
      const p = await prepareReadable(k, range);
      if (!alive() || box !== ready.current) return;
      box.set(k, p);
      bump(n => n + 1);
    }
  }, [range]);
  // 停下来不点了再备：连着勾几样不会备一半又换
  useEffect(() => {
    if (!isOpen || !key) return;
    let alive = true;
    const t = window.setTimeout(() => { void prepare(key.split(',') as ReadableKind[], () => alive).catch(() => undefined); }, 260);
    return () => { alive = false; window.clearTimeout(t); };
  }, [isOpen, key, prepare]);

  // 换了范围 / 换了挑的：上一次的回话过时了
  useEffect(() => { setLink(null); }, [key, range]);

  const have = take.map(k => ready.current.get(k)).filter((x): x is ReadablePrepared => !!x), all = have.length === take.length && take.length > 0;
  const run = async () => {
    if (busy || !take.length) return;
    setBusy(true); setErr('');
    try {
      await prepare(take, () => true);
      const list = take.map(k => ready.current.get(k)).filter((x): x is ReadablePrepared => !!x);
      const l = await shareReadable(list, range);
      if (l) {
        if (linkUrl.current) URL.revokeObjectURL(linkUrl.current);
        linkUrl.current = l.url;
        setLink(l);
      } else showLkToast({ text: '交出去了', icon: 'okc' });
    } catch (e) {
      if (!isShareCancel(e)) setErr(`没导出来：${e instanceof Error ? e.message : String(e)}`); // 在分享面板上点了取消不算失败
    } finally { setBusy(false); }
  };

  const filled = READABLE_ITEMS.map(x => x.kind).filter(k => !!counts?.[k]), everything = filled.length > 0 && filled.every(k => on.includes(k));
  const one = take.length === 1 ? READABLE_ITEMS.find(x => x.kind === take[0])! : null, local = take.filter(k => LOCAL_ONLY.includes(k));
  const caption = !counts ? '正在数……' : !take.length ? (filled.length ? '在上面挑几样' : '这段时间里还没有东西')
    : !all ? '正在算有多大……'
      : one ? `一份${one.format}，${fileSize(readableSize(have))}，点开就能看` : `压缩包 ${fileSize(readableSize(have))}，里面的表格和文档点开就能看`;

  return (
    <SheetModal isOpen={isOpen} onClose={onClose} title="导出" tight busy={busy}
      titleSide={<div className="lk shrink-0"><button type="button" className="lk-link" disabled={!filled.length} onClick={() => setOn(everything ? [] : READABLE_ITEMS.map(x => x.kind))}>{everything ? '都不要' : '全选'}</button></div>}
      footer={<div className="lk"><LkBtn tone="pri" main icon="export" className="w-full" disabled={busy || !take.length} data-testid="export-go" onClick={() => void run()}>
        {busy ? '正在打包……' : one ? `导出${one.title}` : take.length ? `打包这 ${take.length} 样` : '先挑一样'}
      </LkBtn></div>}
    >
      <div className="lk lk-form xp" data-testid="export-sheet">
        <LkSeg wide label="哪段时间" value={rangeId} onChange={setRangeId} items={RANGES} />
        {rangeId === 'custom' && (
          <div className="xp-days">
            <LkPick icon="cal" text={from ? short(from, today) : ''} empty="从最早" aria-label="从哪天" onClick={() => setDay('from')} />
            <LkPick icon="cal" text={to ? short(to, today) : ''} empty="到今天" aria-label="到哪天" onClick={() => setDay('to')} />
          </div>
        )}
        <div className="xp-grid" role="group" aria-label="导出哪几样">
          {READABLE_ITEMS.map((x) => {
            const n = counts?.[x.kind], none = n === 0, ic = ICON[x.kind];
            return (
              <button key={x.kind} type="button" className="xp-tile lk-s" data-testid={`export-${x.kind}`} disabled={none} aria-pressed={!none && on.includes(x.kind)} title={x.desc}
                aria-label={`${x.title}，${x.format}，${none ? '这段时间没有' : n === undefined ? '' : `${n} ${x.unit}`}。${x.desc}`}
                onClick={() => setOn(v => (v.includes(x.kind) ? v.filter(k => k !== x.kind) : [...v, x.kind]))}>
                <span className="ic">{ic === 'cat' ? <CatSilhouetteIcon className="h-[22px] w-[22px]" /> : <LkIcon name={ic} size={22} sw={2} />}</span>
                <span className="ck"><LkIcon name="check" size={13} sw={3.4} /></span>
                <b>{x.title}</b>
                <i className="lk-tn">{none ? '没有' : n === undefined ? '…' : `${n.toLocaleString('en-US')} ${x.unit}`}<em>{x.format}</em></i>
              </button>
            );
          })}
        </div>
        {link ? (
          <LkHint tone="good" role="status" data-testid="export-done">
            下载好了（{link.size}）。没看到的话，<a href={link.url} download={link.filename} target="_blank" rel="noopener noreferrer" className="xp-again">点这里再存一次</a>
          </LkHint>
        ) : <p className="lk-fine text-center" data-testid="export-size">{caption}</p>}
        {err && <p className="lk-err" role="alert">{err}</p>}
        {local.length > 0 && <p className="lk-fine text-center">{local.map(titleOf).join('和')}平时只存在这台设备上，发给谁由你决定</p>}
      </div>
      <DayPicker open={day !== null} onClose={() => setDay(null)} title={day === 'to' ? '到哪天' : '从哪天'} verb={day === 'to' ? '到' : '从'} today={today} max={today}
        value={day === 'to' ? to : from} onPick={(d) => (day === 'to' ? setTo : setFrom)(d)} />
      {isOpen && <LkToastHost />}
    </SheetModal>
  );
}
