/**
 * No.1 这台设备：把记录带走（主备份 / 图片包 / 表格和文档），最下面是清空。
 * 主备份是给 App 恢复用的整库 JSON；图片包单独一份（叠进主备份的话，大段图片会拖慢导入）；
 * 表格和文档能直接打开看，只出不进。
 */
import { useEffect, useMemo, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Btn, Card, LinkValue, Note, Row, Say, Segmented } from '@/pages/settings/kit';
import { copyBackupToClipboard, downloadBackup, downloadImagesBackup, readBackupFile } from '@/services/backup';
import { READABLE_ITEMS, countReadable, saveReadable, type ReadableItem, type ReadableKind } from '@/services/readableExport';
import { copyTable, copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { toLocalDateKey, useAppStore } from '@/store';
import { FormError, FormNote, WhenInput } from '@/ui/dialog/parts';
import { estimateImagesBundleBytes, importImagesBundle } from '@/utils/activityImages';
import { isNative, isShareCancel } from '@/utils/native';
import { rangeLabel, resolveRange, type ExportRangeId } from '@/utils/readableExport';
import { PickFile } from './PickFile';
import { picturesIn } from './pictures';
import { SavedFile, useSavedLink } from './SavedFile';

const why = (e: unknown, or: string) => (e instanceof Error ? e.message : or);
const fmtBytes = (n: number) => (n < 1024 * 1024 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

const Backup = () => {
  const native = isNative();
  const [link, setLink] = useSavedLink(), [busy, setBusy] = useState(false), [copied, setCopied] = useState(false), [note, setNote] = useState(''), [error, setError] = useState('');
  const save = async () => {
    setBusy(true); setNote(''); setError('');
    try {
      const file = await downloadBackup();
      setLink(file);
      if (!file) setNote(copyText('分享面板打开了，选一个存放的地方（文件管理、云盘、发给自己都行）'));
    } catch (e) {
      // 在分享面板上点了取消不算失败
      if (!isShareCancel(e)) setError(copyFill('没存成：{0}', why(e, String(e))));
    } finally { setBusy(false); }
  };
  const copy = async () => {
    setNote(''); setError('');
    try {
      const size = await copyBackupToClipboard();
      setCopied(true);
      setNote(copyFill('已复制到剪贴板：{0}', size));
      window.setTimeout(() => setCopied(false), 2000);
    } catch { setError(copyText('没复制成，改用下载吧')); }
  };
  return (
    <Card title="备份" meta="整份记录，能恢复">
      <Row>
        {!native && <Say>记录只存在这个浏览器里，清浏览器缓存会一起清掉。隔一阵就留一份。</Say>}
        <div className="sv-keys">
          <Btn onClick={() => void save()} disabled={busy} testId="backup-save">{busy ? '正在打包…' : native ? '分享备份' : '下载备份'}</Btn>
          <Btn tone="soft" onClick={() => void copy()}>{copied ? '已复制' : native ? '复制文本' : '复制 JSON'}</Btn>
        </div>
        <SavedFile link={link} onClose={() => setLink(null)} />
        <FormNote>{note}</FormNote><FormError>{error}</FormError>
      </Row>
      <Row><Note tone="warn" word="收好它">备份里有你填过的 API Key，别随手发给别人。背景图和头像不在里面。</Note></Row>
    </Card>
  );
};

const Pictures = () => {
  const [stat, setStat] = useState<{ count: number; bytes: number } | null>(null), [busy, setBusy] = useState(false);
  const [link, setLink] = useSavedLink(), [note, setNote] = useState(''), [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    void estimateImagesBundleBytes().then((s) => { if (alive) setStat(s); }).catch(() => undefined);
    return () => { alive = false; };
  }, [note]);
  const run = async (work: () => Promise<void>, or: string) => {
    if (busy) return;
    setBusy(true); setNote(''); setError('');
    try { await work(); } catch (e) { if (!isShareCancel(e)) setError(why(e, or)); } finally { setBusy(false); }
  };
  const give = () => run(async () => {
    const file = await downloadImagesBackup();
    setLink(file);
    setNote(file ? copyFill('图片包好了：{0} 张', file.count) : copyText('分享面板打开了，选一个存放的地方'));
  }, copyText('没存成'));
  const take = (file: File) => run(async () => { setNote(picturesIn(await importImagesBundle(await readBackupFile(file)))); }, copyText('没导进来'));
  return (
    <Card title="记录配图" meta={stat ? <>{stat.count} 张 · 约 {fmtBytes(stat.bytes)}</> : undefined}>
      <Row>
        <Say>图片不在备份里，也不上云。换设备时先恢复备份，再导图片包，图片会按记录挂回去。</Say>
        <div className="sv-keys">
          <Btn onClick={() => void give()} disabled={busy || !stat?.count}>{busy ? '处理中…' : '导出图片包'}</Btn>
          <PickFile tone="soft" disabled={busy} onFile={(f) => void take(f)}>{isNative() ? '从文件导入' : '导入图片包'}</PickFile>
        </div>
        <SavedFile link={link} onClose={() => setLink(null)} />
        <FormNote>{note}</FormNote><FormError>{error}</FormError>
      </Row>
    </Card>
  );
};
const RANGES = copyTable([
  { value: 'all', label: '全部' },
  { value: 'year', label: '今年' },
  { value: 'month', label: '本月' },
  { value: 'lastMonth', label: '上月' },
  { value: 'custom', label: '自定义' },
] satisfies Array<{ value: ExportRangeId; label: string }>);

const Readable = () => {
  const [open, setOpen] = useState(false), [rangeId, setRangeId] = useState<ExportRangeId>('all'), [from, setFrom] = useState(''), [to, setTo] = useState('');
  const [counts, setCounts] = useState<Record<ReadableKind, number> | null>(null), [busy, setBusy] = useState<ReadableKind | null>(null);
  const [link, setLink] = useSavedLink(), [note, setNote] = useState(''), [error, setError] = useState('');
  const today = toLocalDateKey(), range = useMemo(() => resolveRange(rangeId, today, { from, to }), [rangeId, today, from, to]);
  // 每一项在这个范围里有多少：点开、换范围时数一遍
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void countReadable(range).then((c) => { if (alive) setCounts(c); }).catch(() => { if (alive) setCounts(null); });
    return () => { alive = false; };
  }, [open, range]);
  const run = async (item: ReadableItem) => {
    if (busy) return;
    setBusy(item.kind); setNote(''); setError('');
    try {
      const r = await saveReadable(item.kind, range), name = copyText(item.title);
      if (!r.file.count) { setNote(copyFill('「{0}」在这个范围里没有内容', name)); return; }
      setLink(r.link);
      setNote(r.link ? copyFill('「{0}」好了：{1} {2}', name, r.file.count, copyText(item.unit)) : copyText('分享面板打开了，选一个存放的地方'));
    } catch (e) {
      if (!isShareCancel(e)) setError(copyFill('没存成：{0}', why(e, String(e))));
    } finally { setBusy(null); }
  };
  return (
    <Card title="表格和文档" meta="CSV · Markdown">
      <Row label="导出成能直接看的文件" desc="和备份不同，它们不能再导回来" control={<LinkValue go={false}>{open ? '收起' : '展开'}</LinkValue>} open={open} onClick={() => setOpen((v) => !v)} attrs={{ 'data-testid': 'readable-export' }}>
        <Segmented value={rangeId} options={RANGES.map((r) => ({ ...r, label: copyText(r.label) }))} onChange={setRangeId} ariaLabel="时间范围" size="sm" />
        {rangeId === 'custom' && <div className="sv-dates"><WhenInput label="从哪天" date={from} max={to || undefined} onDate={setFrom} /><WhenInput label="到哪天" date={to} min={from || undefined} onDate={setTo} /></div>}
        <Say testId="readable-range">范围：{rangeLabel(range)}{rangeId === 'custom' && !range.from && !range.to ? '（两个日期都空着就是全部）' : ''}</Say>
      </Row>
      {open && READABLE_ITEMS.map((it) => {
        const n = counts?.[it.kind], unit = copyText(it.unit);
        return (
          <Row
            key={it.kind} free attrs={{ 'data-testid': `readable-${it.kind}` }} label={copyText(it.title)}
            desc={<>{copyText(it.desc)}<br />{it.format}{n === undefined ? '' : n ? ` · ${n} ${unit}` : it.ranged ? <> · 这个范围里没有</> : <> · 还没有</>}</>}
            control={<Btn small disabled={!!busy || !n} onClick={() => void run(it)} ariaLabel={`导出${it.title}`}>{busy === it.kind ? '生成中…' : isNative() ? '分享' : '导出'}</Btn>}
          />
        );
      })}
      {open && (
        <Row>
          <SavedFile link={link} onClose={() => setLink(null)} />
          <FormNote>{note}</FormNote><FormError>{error}</FormError>
          <Say>记账流水和聊天原文平时只存在这台设备上。导出的文件在你手里，放在哪、给谁看，由你决定。</Say>
        </Row>
      )}
    </Card>
  );
};

/** 这份记录里攒了多少：总点数，点开看五项各多少 */
const Inside = () => {
  const attributes = useAppStore((s) => s.attributes), born = useAppStore((s) => s.user?.createdAt);
  const [open, setOpen] = useState(false);
  return (
    <Card title="这份记录" meta={born ? <>从 {toLocalDateKey(new Date(born))} 开始</> : undefined}>
      <Row label="总点数" desc="五项属性加起来" open={open} onClick={() => setOpen((v) => !v)} control={<LinkValue go={false}>{attributes.reduce((n, a) => n + (a.points ?? 0), 0)}</LinkValue>}>
        <dl className="sv-facts">{attributes.map((a) => <div key={a.id}><dt>{a.displayName}</dt><dd>{a.points}<small>Lv {a.level}</small></dd></div>)}</dl>
      </Row>
    </Card>
  );
};

const Wipe = () => {
  const resetAllData = useAppStore((s) => s.resetAllData);
  const [ask, setAsk] = useState(false);
  return (
    <Card title="清空">
      <Row label="重置所有数据" desc="这台设备上的记录、成就、技能、属性全部删掉，没法恢复" free control={<Btn tone="danger" small onClick={() => setAsk(true)} testId="account-reset">重置</Btn>} />
      <ConfirmDialog
        isOpen={ask} tone="danger" title="重置所有数据？" confirmText="确认重置"
        description={'这台设备上的都会清空：\n• 记录、任务、愿望、配图\n• 五项属性、成就、技能\n• 同伴、战场、塔罗、记账\n• 和助手的聊天、全部设置\n\n没法撤销。舍不得的话先下载一份备份。'}
        onConfirm={() => { void resetAllData().then(() => setAsk(false)); }} onCancel={() => setAsk(false)}
      />
    </Card>
  );
};

export const HereCards = () => <><Backup /><Pictures /><Readable /><Inside /><Wipe /></>;
