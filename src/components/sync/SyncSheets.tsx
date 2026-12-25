/**
 * 同步的四张面板（第 38 批 gg）。平时用不着，用到才下载：
 *   先等一下      —— 一下少了很多：都留着 / 是我删的（要再点一次）；
 *   两份档案      —— 换手机登录：合成一份 / 只留一边（要再点一次）；换了账号、从账号页「只留一边」进来的也是这一张；
 *   云端有档案    —— 这台是空的（刚装好 / 清空过）：拿回来；
 *   同步记录      —— 每次上去几条、下来几条；两边都改过的先用新的，另一份留 7 天，在这里换。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { LkIcon, type LkIconName } from '@/components/ledger/ui/icons';
import { LkBtn, LkHint, cx } from '@/components/ledger/ui/parts';
import { showLkToast } from '@/components/ledger/ui/toast';
import { compareArchives, pullAll, readSyncOwner, settleArchives, settleGuarded, type GuardedTable } from '@/services/sync';
import { KEEP_DAYS, readSyncLog, rowsOfKept, swapKept, walkTo, type SyncLogRow } from '@/services/syncLog';
import type { ArchiveInfo } from '@/services/syncPlan';
import type { KeptRow } from '@/services/syncRows';
import { agoText, partText, partTitle, rowTitle, tableLabel, type SyncWordCtx } from '@/services/syncWords';
import { copyText } from '@/i18n/core';
import { useAppStore } from '@/store';
import { useCloudStore, type SyncAsk } from '@/store/cloud';
import { runSync } from './run';
import './sync.css';

const closeAsk = () => useCloudStore.getState().setAsk(null);

/** 现在问的是不是这一种；关掉的过程里还拿着最后那份，不然面板收起时里头先空了 */
function useAsk<K extends SyncAsk['kind']>(kind: K) {
  const ask = useCloudStore(s => s.ask);
  const mine = ask?.kind === kind ? (ask as Extract<SyncAsk, { kind: K }>) : null;
  const last = useRef(mine);
  if (mine) last.current = mine;
  return { open: !!mine, ask: last.current };
}

/** 「选一个就去做」：正在做哪个、哪个还要再点一次、没做成的原因。问的事一换就从头来 */
function useJob(ask: SyncAsk | null) {
  const [busy, setBusy] = useState(''), [sure, setSure] = useState(''), [err, setErr] = useState('');
  useEffect(() => { setSure(''); setErr(''); }, [ask]);
  const run = async (key: string, job: () => Promise<unknown>, done?: string) => {
    const before = useCloudStore.getState().ask;
    setBusy(key); setErr('');
    try {
      await job();
      // 做完又冒出别的要问（两个方向各少了一截）：问的已经换了，留着接着问
      if (useCloudStore.getState().ask === before) closeAsk();
      if (done) showLkToast({ text: done, icon: 'okc' });
    } catch (e) {
      setErr(e instanceof Error && e.message ? e.message : '没做成，稍后再试');
    } finally {
      setBusy(''); setSure('');
    }
  };
  return { busy, sure, setSure, err, run };
}

function Choice({ icon, title, sub, tone, busy, ...rest }: { icon: LkIconName; title: string; sub: ReactNode; tone?: 'pri' | 'dng' | 'sure'; busy?: boolean; disabled?: boolean; onClick: () => void; 'data-testid'?: string }) {
  return (
    <button type="button" className={cx('sy-choice lk-s lk-press', tone)} aria-busy={busy || undefined} {...rest}>
      <span className={cx('ic', busy && 'spin')}><LkIcon name={busy ? 'sync' : icon} size={22} sw={2} /></span>
      <span className="tx"><b>{title}</b><i>{sub}</i></span>
      {!busy && <LkIcon name="right" size={18} sw={2.4} className="go" />}
    </button>
  );
}
const Foot = ({ children, disabled }: { children: string; disabled: boolean }) => (
  <div className="lk text-center"><button type="button" className="lk-link" disabled={disabled} data-testid="sync-later" onClick={closeAsk}>{children}</button></div>
);

// ── 先等一下 ────────────────────────────────────────────────────────────────

const guardLabel = (key: string): string => (key === 'activities' ? '成长记录' : tableLabel(key));
function Scale({ t, push }: { t: GuardedTable; push: boolean }) {
  const max = Math.max(t.local, t.cloud, 1);
  const line = (who: string, n: number, less: boolean) => (
    <div className={cx('ln', less && 'less')}><i>{who}</i><span className="bar"><u style={{ width: `${Math.max(n / max * 100, 3)}%` }} /></span><b className="lk-num">{n}</b></div>
  );
  return <div className="sy-scale"><span className="cap">{guardLabel(t.key)}</span>{line(copyText('这台'), t.local, push)}{line(copyText('云端'), t.cloud, !push)}</div>;
}

function GuardSheet() {
  const { open, ask } = useAsk('guard');
  const { busy, sure, setSure, err, run } = useJob(ask);
  const push = ask?.tables[0]?.dir !== 'pull';
  // 一次只问一个方向：另一头也少了一截的话，选完接着问
  const tables = useMemo(() => (ask?.tables ?? []).filter(t => (t.dir === 'push') === push), [ask, push]);
  const lost = tables.reduce((s, t) => s + t.lost, 0), keys = tables.map(t => t.key);
  const nearlyGone = tables.every(t => (push ? t.local * 5 < t.cloud : t.cloud * 5 < t.local));
  return (
    <SheetModal isOpen={open} onClose={closeAsk} title="先等一下" tight busy={!!busy} footer={<Foot disabled={!!busy}>先不同步</Foot>}>
      <div className="lk lk-form sy-ask" data-testid="sync-guard">
        <div className="lk-card lk-s sy-scales">{tables.map(t => <Scale key={t.key} t={t} push={push} />)}</div>
        <p className="sy-say">{push
          ? <>这台少了 <b>{lost}</b> 条，{nearlyGone ? '像是刚装好，或者清过数据' : '可能是刚删过一批'}。直接同步，云端也会跟着少。</>
          : <>云端少了 <b>{lost}</b> 条，可能是在别的设备上删过。直接同步，这台也会跟着少。</>}</p>
        {err && <LkHint tone="bad" role="alert">{err}</LkHint>}
        <Choice icon="merge" tone="pri" title="都留着" sub={push ? '少的补回来，新记的也在' : '这台的不动，再传回云端'} busy={busy === 'keep'} disabled={!!busy} data-testid="guard-keep"
          onClick={() => void run('keep', () => settleGuarded('keep', keys))} />
        <Choice icon="trash" tone={sure ? 'sure' : 'dng'} title={sure ? '再点一次就删' : '是我删的'} sub={sure ? '删掉就找不回来了' : `${push ? '云端' : '这台'}那 ${lost} 条也一起删掉`} busy={busy === 'drop'} disabled={!!busy} data-testid="guard-drop"
          onClick={() => (sure ? void run('drop', () => settleGuarded('drop', keys)) : setSure('drop'))} />
      </div>
    </SheetModal>
  );
}

// ── 两份档案 / 云端有一份档案 ────────────────────────────────────────────────

/** 两边各是什么样；读不到就说没读到，不写成 0 */
function useArchives(open: boolean) {
  const [info, setInfo] = useState<{ local: ArchiveInfo; cloud: ArchiveInfo } | null>(null), [bad, setBad] = useState(false), [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    setInfo(null); setBad(false);
    compareArchives().then(i => { if (alive) setInfo(i); }, () => { if (alive) setBad(true); });
    return () => { alive = false; };
  }, [open, turn]);
  return { info, bad, again: () => setTurn(n => n + 1) };
}
const ArchiveCard = ({ cloud, info }: { cloud?: boolean; info?: ArchiveInfo }) => (
  <div className={cx('lk-card lk-s one', cloud && 'two', !info && 'wait')}>
    <span className="cap"><LkIcon name={cloud ? 'cloud' : 'phone'} size={17} sw={2} />{cloud ? '云端' : '这台'}</span>
    <b className="nm lk-cut">{info ? info.name || '还没起名字' : '…'}</b>
    <span className="big lk-num">{info ? <>{info.records}<small>条</small></> : '—'}</span>
    <i>{info ? (info.latest ? `最近一条 ${agoText(info.latest)}` : '还没有记录') : '正在看…'}</i>
  </div>
);
const NoLook = ({ again }: { again: () => void }) => (
  <LkHint tone="bad" role="alert">没连上云端，看不到那边有什么。<button type="button" className="sy-again" onClick={again}>再看一次</button></LkHint>
);

function ArchivesSheet() {
  const { open, ask } = useAsk('archives');
  const { busy, sure, setSure, err, run } = useJob(ask);
  const { info, bad, again } = useArchives(open);
  const me = useCloudStore(s => s.cloudUser?.id);
  const manual = !!ask?.manual;
  // 这台上的档案以前是跟别的账号同步的：可能是同一个人换了号，也可能是借别人手机登一下
  const others = useMemo(() => { const o = open ? readSyncOwner() : null; return !!o && !!me && o !== me; }, [open, me]);
  const off = !!busy || !info;
  // 新账号里还什么都没有：谈不上合，也没有「只留云端的」这回事
  const blank = !!info && !info.cloud.total;
  // @copy
  const one = (side: 'cloud' | 'local') => {
    if (sure !== side) { setSure(side); return; }
    void run(side, () => settleArchives(side), side === 'cloud' ? '这台换成云端那份了' : '云端换成这台这份了');
  };
  const gone = sure === 'cloud' ? <>这台的 <b>{info?.local.records}</b> 条会换掉，找不回来。</> : <>云端的 <b>{info?.cloud.records}</b> 条会换掉，找不回来。</>;
  return (
    <SheetModal isOpen={open} onClose={closeAsk} title={manual ? '只留一边' : others ? '换了账号' : '两份档案'} tight busy={!!busy} footer={<Foot disabled={!!busy}>{manual ? '先不动' : '稍后再说'}</Foot>}>
      <div className="lk lk-form sy-ask" data-testid="sync-archives">
        {others && <LkHint tone="warn">这台上的档案，之前是跟另一个账号同步的。{blank ? '现在这个账号里还是空的。' : '都是你的，才合到一起。'}</LkHint>}
        <div className="sy-two"><ArchiveCard info={info?.local} /><ArchiveCard cloud info={info?.cloud} /></div>
        {bad && <NoLook again={again} />}
        {err && <LkHint tone="bad" role="alert">{err}</LkHint>}
        {manual ? (
          <p className="sy-say">平时不用管这里：点「立即同步」，两边的改动会自己合到一起。</p>
        ) : blank ? (
          <Choice icon="cloud" tone="pri" title="传到这个账号" sub="这台的档案也存一份上去" busy={busy === 'both'} disabled={off} data-testid="archives-both" onClick={() => void run('both', () => settleArchives('both'))} />
        ) : (
          <>
            <Choice icon="merge" tone="pri" title="合成一份" sub="两边的记录都留着" busy={busy === 'both'} disabled={off} data-testid="archives-both" onClick={() => void run('both', () => settleArchives('both'))} />
            <p className="lk-fine">名字、设置和高塔，跟着记录多的那一份。</p>
          </>
        )}
        {sure && <LkHint tone="warn" data-testid="archives-sure">{gone}</LkHint>}
        {!blank && <div className="lk-btns">
          {(['cloud', 'local'] as const).map(side => (
            <LkBtn key={side} tone={sure === side ? 'dng' : 'sec'} disabled={off} data-testid={`archives-${side}`} onClick={() => one(side)}>
              {busy === side ? '正在换…' : sure === side ? '再点一次' : side === 'cloud' ? '只留云端的' : '只留这台的'}
            </LkBtn>
          ))}
        </div>}
      </div>
    </SheetModal>
  );
}

function RestoreSheet() {
  const { open, ask } = useAsk('restore');
  const { busy, err, run } = useJob(ask);
  const { info, bad, again } = useArchives(open);
  return (
    <SheetModal isOpen={open} onClose={closeAsk} title="云端有档案" tight busy={!!busy} footer={<Foot disabled={!!busy}>先不用</Foot>}>
      <div className="lk lk-form sy-ask" data-testid="sync-restore">
        <div className="sy-two solo"><ArchiveCard cloud info={info?.cloud} /></div>
        <p className="sy-say">这台上现在是空的。拿回来，就从上次的地方接着用。</p>
        {bad && <NoLook again={again} />}
        {err && <LkHint tone="bad" role="alert">{err}</LkHint>}
        <Choice icon="cloud" tone="pri" title="把云端的拿回来" sub={busy ? '正在拿，先别关掉' : '云端那份不会动'} busy={!!busy} disabled={!!busy} data-testid="restore-go" onClick={() => void run('go', pullAll, copyText('拿回来了'))} />
      </div>
    </SheetModal>
  );
}

// ── 同步记录 ────────────────────────────────────────────────────────────────

const ICONS: Record<string, LkIconName> = {
  users: 'user', settings: 'tune', activities: 'study', achievements: 'flag', skills: 'spark', todos: 'okc', callingCards: 'flag', wishes: 'spark',
  summaries: 'pen', weeklyGoals: 'target', confidants: 'user', navigatorPresets: 'note', navigatorMemos: 'note', battle: 'glass',
};
const pad = (n: number) => String(n).padStart(2, '0');
// @copy
function dayWord(at: number, now = Date.now()): string {
  const day = (t: number) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  const n = Math.round((day(now) - day(at)) / 86400_000);
  return n <= 0 ? '今天' : n === 1 ? '昨天' : `周${'日一二三四五六'[new Date(at).getDay()]}`;
}
type Line = { now: string; was: string };
/** 用着的 / 留着的各是什么样。用着的按库里现在的写（换过之后又改过也对）；后来整条没了 = null @copy */
function linesOf(k: KeptRow, rows: Map<string, Record<string, unknown>>, w: SyncWordCtx): Line[] | null {
  if (k.world) return [{ now: partText('battle', 'world', { where: k.world.now.where }, w), was: partText('battle', 'world', { where: k.world.was.where }, w) }];
  const row = rows.get(`${k.table}|${k.key}`);
  if (k.gone) return [row ? { now: '留着', was: '删掉' } : { now: '删掉了', was: '留着' }];
  if (!row) return null;
  const out = (k.parts ?? []).flatMap(p => { const at = walkTo(row, p.at); return at ? [{ now: partText(k.table, p.u, at, w), was: partText(k.table, p.u, p.was, w) }] : []; });
  return out.length ? out : null;
}
const Arrow = ({ up }: { up?: boolean }) => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden style={up ? undefined : { transform: 'rotate(180deg)' }}><path d="M12 20V5M5.5 11.5 12 5l6.5 6.5" /></svg>
);

function LogSheet() {
  const open = useCloudStore(s => s.logOpen), syncing = useCloudStore(s => s.syncStatus === 'syncing'), lastSyncAt = useCloudStore(s => s.lastSyncAt);
  const attributes = useAppStore(s => s.attributes);
  const w = useMemo<SyncWordCtx>(() => ({ attr: id => attributes.find(a => a.id === id)?.displayName ?? id }), [attributes]);
  const [log, setLog] = useState<SyncLogRow[] | null>(null), [rows, setRows] = useState<Map<string, Record<string, unknown>>>(new Map()), [busy, setBusy] = useState('');
  const close = () => useCloudStore.getState().setLogOpen(false);
  const load = useCallback(async () => {
    const l = await readSyncLog();
    setRows(await rowsOfKept(l.flatMap(x => x.kept)));
    setLog(l);
  }, []);
  useEffect(() => { if (open) void load().catch(() => setLog([])); }, [open, lastSyncAt, load]);
  const swap = async (l: SyncLogRow, k: KeptRow) => {
    setBusy(k.id);
    try {
      if (!(await swapKept(l.id, k.id))) showLkToast({ text: '这一条后来变过，换不了', icon: 'info' });
      await load();
    } finally { setBusy(''); }
  };
  const titleOf = (k: KeptRow): string => {
    if (k.world) return '高塔';
    if (k.parts && (k.table === 'settings' || k.table === 'users')) return partTitle(k.table, k.parts[0].u, w);
    const row = rows.get(`${k.table}|${k.key}`);
    return row ? rowTitle(k.table, row) : k.title;
  };
  return (
    <SheetModal isOpen={open} onClose={close} title="同步记录" tight titleSide={<div className="lk"><span className="lk-fine">另一份留 {KEEP_DAYS} 天</span></div>}>
      <div className="lk lk-form sy-log" data-testid="sync-log">
        {log && !log.length && (
          <div className="sy-none">
            <LkIcon name="cloud" size={34} sw={1.6} />
            <b>这 {KEEP_DAYS} 天还没有动静</b>
            <span className="lk-fine">每次上去几条、下来几条，都会记在这里。两边都改过的那种，也在这里换回另一份。</span>
            <LkBtn size="sm" disabled={syncing} onClick={() => void runSync()}>{syncing ? '正在合…' : '现在同步一次'}</LkBtn>
          </div>
        )}
        {log?.map((l, i) => {
          const d = new Date(l.at), day = dayWord(l.at);
          return (
            <section key={l.id}>
              <div className="hd" role="heading" aria-level={3}>
                <b>{i && dayWord(log[i - 1].at) === day ? '' : day}</b><i className="lk-tn">{pad(d.getHours())}:{pad(d.getMinutes())}</i>
                <span className="n">{l.up > 0 && <em aria-label={`上去 ${l.up} 条`}><Arrow up />{l.up} 条</em>}{l.down > 0 && <em aria-label={`下来 ${l.down} 条`}><Arrow />{l.down} 条</em>}</span>
              </div>
              {l.kept.map(k => {
                const lines = linesOf(k, rows, w);
                return (
                  <div key={k.id} className="lk-card lk-s ln" data-testid="sync-kept">
                    <LkIcon name={ICONS[k.table] ?? 'other'} size={19} sw={2} />
                    <span className="tx">
                      <b className="lk-cut">{titleOf(k)}</b>
                      {lines ? lines.map((x, n) => <i key={`${n}${x.now}`}><u>{x.now}</u><s>{x.was}</s></i>) : <i><s className="off">后来删掉了</s></i>}
                    </span>
                    {lines && <LkBtn size="xs" disabled={!!busy} aria-label={`${titleOf(k)}：换成 ${lines.map(x => x.was).join('、')}`} onClick={() => void swap(l, k)}>{busy === k.id ? '在换…' : '换一份'}</LkBtn>}
                  </div>
                );
              })}
            </section>
          );
        })}
      </div>
    </SheetModal>
  );
}

export default function SyncSheets() {
  return <><GuardSheet /><ArchivesSheet /><RestoreSheet /><LogSheet /></>;
}
