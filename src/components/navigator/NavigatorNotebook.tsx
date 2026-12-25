/**
 * 记事本弹窗：它记住的关于你的事，全在这里看、改、删。所有内容只存本机。数据和动作在 useNotebook。
 *   画像      它维护的五块（每次对话都会带上，归档时增量更新，手改立即生效）；每块标着最后是谁、哪天、按什么改的，能锁住；「现在整理一次」先给看改了哪几块，确认才写
 *   记忆      零散记忆：搜索 + 筛选；人格隔离开着时每条能多选归哪几位
 *   约好的事  按日子排：改日子、删、归谁
 *   说法      你们之间的梗，跟人格走
 *   日记      它写给自己看的日记、对你的印象、它自己的变化
 *   足迹      它替你做过的事，撤销过的划掉
 * 入口：设置 → 助手，和对话窗的头像菜单。
 */
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { ActionSheet } from '@/components/ActionSheet';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AltButton, Chips, Entry, MiniTag, TinyKey } from '@/ui/dialog/parts';
import { Mark } from '@/ui/Mark';
import { isRecentStale, memoOwners, PROFILE_KEYS, PROFILE_LABELS, PROFILE_LIMITS } from '@/utils/navigatorMemory';
import type { PromiseMemo } from '@/utils/navigatorPromise';
import { dayLabelCN, relativeDayCN } from '@/utils/navigatorClock';
import { toLocalDateKey } from '@/store';
import { Glyph, type GlyphName } from '@/pages/settings/glyph';
import { copyTable, copyText } from '@/i18n/core';
import type { NavigatorMemo, ProfileBlocks } from '@/types';
import { PresetAvatar } from './PresetAvatar';
import { metaTagText, promiseStatusLabel, useNotebook, type MemoFilter, type Notebook } from './useNotebook';
import './notebook.css';
import { copyFill } from '@/i18n/source';

type Tab = 'profile' | 'memos' | 'promises' | 'bits' | 'diary' | 'trail';
const WHEN_TEXT: Record<string, string> = copyTable({ morning: '上午', day: '', evening: '晚上' });
const BLOCK_GLYPH: Record<keyof ProfileBlocks, GlyphName> = { identity: 'mask', goals: 'wish', preferences: 'tag', recent: 'clock', rules: 'bubble' };
const BLOCK_HINT: Record<keyof ProfileBlocks, string> = copyTable({
  identity: '它对你的整体印象：身份、处境…（也可以你直接写）', goals: '长期在追的事', preferences: '喜欢什么、受不了什么', recent: '最近这阵子的状态', rules: '例：我说累的时候别催我',
});
const SOURCE: Record<string, { glyph: GlyphName; label: string }> = copyTable({ chat: { glyph: 'bubble', label: '聊天里' }, observation: { glyph: 'eye', label: '观察' }, manual: { glyph: 'pen', label: '手记' }, image: { glyph: 'image', label: '图片' } });
const FIELD = 'w-full px-4 py-2 text-[15px]';
const DOTS = <Glyph name="dots" size={18} />, TRASH = <Glyph name="trash" size={17} />;

/** 每页开头那句说明，右边可以有一个按键 */
const Lead = ({ children, action }: { children: ReactNode; action?: ReactNode }) => <div className="nb-lead"><p>{children}</p>{action}</div>;
const None = ({ children }: { children: ReactNode }) => <p className="vf-group nb-none">{children}</p>;
/** 改一个字段，旁边一个「存」 */
const Edit = ({ children, onSave, onCancel }: { children: ReactNode; onSave: () => void; onCancel: () => void }) => (
  <div className="nb-edit">{children}<div><AltButton className="vf-sm" onClick={onCancel}>取消</AltButton><button type="button" className="vf-sm rounded-xl bg-primary px-5 font-bold text-white" onClick={onSave}>存</button></div></div>
);

/** 归谁（多选）：亮着 = 这位读得到；全亮 = 共享；最后一位点不灭（要么留一位，要么设共享） */
const Owners = ({ nb, m }: { nb: Notebook; m: NavigatorMemo }) => {
  const all = nb.personas.map((p) => p.id), mine = memoOwners(m).filter((o) => all.includes(o));
  const shared = memoOwners(m).length === 0 || all.every((id) => mine.includes(id)), lit = shared ? all : mine;
  const pick = (id: string) => {
    if (id === '') void nb.setOwners(m.id, []);
    else if (!lit.includes(id)) void nb.setOwners(m.id, [...lit, id]);
    else if (lit.length > 1) void nb.setOwners(m.id, lit.filter((x) => x !== id));
  };
  return (
    <div className="nb-own" data-owner-picker>
      <Chips label="这条归谁" value={shared ? ['', ...all] : mine} onPick={pick} items={[
        { value: '', label: '共享', aria: copyText('共享：所有人格都读得到') },
        ...nb.personas.map((p) => ({ value: p.id, aria: `${p.name}读得到`, label: <PresetAvatar avatar={p.avatar} className="h-4 w-4" /> })),
      ]} />
    </div>
  );
};

const ProfileTab = ({ nb }: { nb: Notebook }) => {
  const { refresh, profile } = nb;
  return (
    <>
      <Lead>每次对话都会带上这段画像。{nb.settings.navigatorProfileAuto === false ? '「画像自动更新」关着：只有你自己改。' : '它整理聊天时只改有变化的块，锁住的不动；你的手改优先。'}</Lead>
      <div className="nb-two">
        <AltButton disabled={refresh?.state === 'running'} onClick={() => void nb.runRefresh()}>{refresh?.state === 'running' ? '整理中…' : '现在整理一次'}</AltButton>
        {nb.profileHasPrev && <AltButton aria-label="撤回到上一版画像" onClick={() => void nb.revertProfile()}>撤回上一版</AltButton>}
      </div>
      {refresh?.state === 'note' && <Entry fresh face={<Mark name="ask" size={20} />} text={refresh.text} side={<TinyKey label="知道了" onTap={() => nb.setRefresh(null)}><Mark name="cross" size={13} /></TinyKey>} />}
      {refresh?.state === 'review' && (
        <div className="vf-group nb-review" data-profile-review>
          <b>它想这样改（{refresh.p.changed.length} 块），你看一眼</b>
          {refresh.p.changed.map((key) => (
            <div key={key} data-review-block={key}>
              <small>{PROFILE_LABELS[key]} · {!refresh.p.next[key] ? '超过 30 天没更新、材料里也没有新的' : refresh.p.fromByKey[key] === 'records' ? '按你的记录' : '按最近的聊天'}</small>
              {profile[key] && <del>{profile[key]}</del>}
              <p>{refresh.p.next[key] || '（过时了，清掉）'}</p>
            </div>
          ))}
          <div className="nb-two">
            <AltButton onClick={() => nb.setRefresh(null)}>不用了</AltButton>
            <button type="button" aria-label="写进画像" className="w-full rounded-xl bg-primary py-3 font-bold text-white" onClick={() => void nb.acceptRefresh()}>写进去</button>
          </div>
        </div>
      )}
      <div className="nb-list nb-blocks" data-profile-blocks>
        {PROFILE_KEYS.map((key) => {
          const locked = nb.profileLocks.includes(key), text = profile[key] ?? '', tag = metaTagText(nb.profileMeta[key], key === 'recent' && isRecentStale(nb.profileMeta)), name = PROFILE_LABELS[key];
          return (
            <div key={key} data-profile-block={key}>
              <div className="nb-top">
                <span className="vf-l"><Glyph name={BLOCK_GLYPH[key]} size={15} /> {name}</span>
                <small>{text.length}/{PROFILE_LIMITS[key]}</small>
                <TinyKey on={locked} label={locked ? `解锁「${name}」` : `锁住「${name}」`} onTap={() => void nb.toggleLock(key)}><Glyph name={locked ? 'lock' : 'unlock'} size={18} /></TinyKey>
              </div>
              <textarea value={text} onChange={(e) => nb.setBlock(key, e.target.value.slice(0, PROFILE_LIMITS[key]))} onBlur={() => void nb.commitProfile()} aria-label={`画像 · ${name}`} placeholder={copyText(BLOCK_HINT[key])} rows={key === 'identity' || text.length > 56 ? 3 : 2} className={`${FIELD} resize-none`} />
              {(tag || locked) && <p className="vf-h">{tag && <span data-profile-meta={key}>{tag}</span>}{tag && locked && '；'}{locked && '锁着：它不会再改这一块，只有你改。'}</p>}
            </div>
          );
        })}
      </div>
      <p className="vf-h">{nb.isolated ? (nb.scope ? `这是「${nb.personaName(nb.scope)}」自己的画像；它还没写过时会先读共享的那份。` : '这是共享的画像，各人格都读得到。') : '改坏了能撤回上一版。'}</p>
    </>
  );
};

const MemosTab = ({ nb, onMenu }: { nb: Notebook; onMenu: (id: string) => void }) => {
  const filters: { id: MemoFilter; label: string; n: number }[] = [
    { id: 'all', label: '全部', n: nb.memos.length }, { id: 'pinned', label: '置顶', n: nb.memos.filter((m) => m.pinned).length },
    { id: 'topic', label: '有话头', n: nb.memos.filter((m) => !!m.followUp).length }, { id: 'archived', label: '已作废', n: nb.archived.length },
  ];
  const day = (m: NavigatorMemo) => dayLabelCN(toLocalDateKey(new Date(m.createdAt)), nb.today);
  return (
    <>
      <Lead action={nb.memos.length >= 2 ? <AltButton className="vf-sm" aria-label="整理重复的记忆" onClick={() => void nb.runTidy()}>整理</AltButton> : undefined}>按相关性取用；置顶的永不遗忘。</Lead>
      <input type="search" value={nb.query} onChange={(e) => nb.setQuery(e.target.value)} placeholder="搜一搜它记得的事" aria-label="搜记忆" className={FIELD} />
      <Chips label="筛选记忆" cols={4} value={nb.filter} onPick={nb.setFilter} items={filters.map((f) => ({ value: f.id, label: <>{f.label} <small>{f.n}</small></>, attrs: { 'data-memo-filter': f.id } }))} />
      {nb.filter === 'archived' ? (
        nb.shownArchived.length === 0 ? <None>没有作废的记忆。</None> : (
          <div className="nb-list" data-archived-list>
            {nb.shownArchived.map((m) => <Entry key={m.id} gone text={m.text} note={m.supersededBy ? '被新的替代' : m.muted ? '你让它忘的' : '作废'} side={<AltButton className="vf-sm" aria-label={`恢复记忆：${m.text}`} onClick={() => void nb.restoreMemo(m.id)}>恢复</AltButton>} />)}
          </div>
        )
      ) : nb.shownMemos.length === 0 ? <None>{nb.memos.length === 0 ? '还没有记忆。多聊几天，它会自己记住重要的事。' : '没有对得上的。'}</None> : (
        <div className="nb-list" data-memo-list>
          {nb.shownMemos.map((m) => {
            const from = SOURCE[m.source] ?? SOURCE.chat, edit = nb.memoEdit?.id === m.id ? nb.memoEdit : null;
            return (
              <Entry key={m.id} attrs={{ 'data-memo': m.id }} fresh={!!m.pinned} face={<Glyph name={m.pinned ? 'pin' : from.glyph} size={19} />} text={!edit && m.text}
                note={!edit && <>{m.pinned && '置顶 · '}{copyText(from.label)} · {day(m)}{' \u2002'}<span className="nb-imp" role="img" aria-label={`重要度 ${m.importance}`}>{[1, 2, 3, 4, 5].map((i) => <i key={i} data-on={i <= m.importance || undefined} />)}</span></>}
                side={!edit && <TinyKey label="更多操作" onTap={() => onMenu(m.id)}>{DOTS}</TinyKey>}>
                {edit ? <Edit onSave={() => void nb.saveMemoEdit()} onCancel={() => nb.setMemoEdit(null)}><input autoFocus value={edit.text} aria-label="改这条记忆" className={FIELD} onChange={(e) => nb.setMemoEdit({ id: m.id, text: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void nb.saveMemoEdit(); }} /></Edit> : (
                  <>
                    {(m.followUp || !!m.cues?.length) && (
                      <p className="nb-cues">{m.followUp && <MiniTag>有话头</MiniTag>}{m.cues?.slice(0, 5).map((c) => <span key={c}>#{c}</span>)}</p>
                    )}
                    {nb.isolated && <Owners nb={nb} m={m} />}
                  </>
                )}
              </Entry>
            );
          })}
        </div>
      )}
    </>
  );
};

const PromisesTab = ({ nb, onMenu }: { nb: Notebook; onMenu: (id: string) => void }) => (
  <>
    <Lead>聊天时说到带日子的事（面试、考试、体检……），它会记下，过后问你一句结果，只问一次。</Lead>
    {nb.promises.length === 0 ? <None>还没有约好的事。</None> : (
      <div className="nb-list" data-promise-list>
        {nb.promises.map((m) => {
          const open = (m.promiseState ?? 'waiting') === 'waiting', [, mo, d] = m.dueDate.split('-'), edit = nb.dateEdit?.id === m.id ? nb.dateEdit : null;
          return (
            <Entry key={m.id} attrs={{ 'data-promise': m.promiseTopic }} fresh={open} wide face={<><b>{Number(mo)}/{Number(d)}</b><i>{relativeDayCN(m.dueDate, nb.today)}</i></>} text={m.promiseTopic}
              note={!edit && <>{dayLabelCN(m.dueDate, nb.today)}{copyText(WHEN_TEXT[m.dueWhen ?? 'day'] ?? '')} · {promiseStatusLabel(m)}</>} side={!edit && <TinyKey label="更多操作" onTap={() => onMenu(m.id)}>{DOTS}</TinyKey>}>
              {edit ? <Edit onSave={() => void nb.saveDateEdit()} onCancel={() => nb.setDateEdit(null)}><input type="date" autoFocus value={edit.date} min={nb.today} aria-label={`「${m.promiseTopic}」改到哪天`} className={FIELD} onChange={(e) => nb.setDateEdit({ id: m.id, date: e.target.value })} /></Edit> : nb.isolated && <Owners nb={nb} m={m} />}
            </Entry>
          );
        })}
      </div>
    )}
  </>
);

const BitsTab = ({ nb }: { nb: Notebook }) => (
  <>
    <Lead>你们之间的说法：昵称、代号、只有你们懂的梗。它偶尔会用，不想再听到的就删。标着「习惯」的是你平时怎么说话，它回你的时候会照着来一点。</Lead>
    {nb.bits.length === 0 ? <None>还没有，聊多了自然会有。</None> : (
      <div className="nb-list" data-bits-list>
        {nb.bits.map((b) => <Entry key={b.id} attrs={{ 'data-bit': b.text }} text={b.bitKind === 'style' ? b.text : `「${b.text}」`} note={[b.bitKind === 'style' && copyText('习惯'), b.bitMeaning, b.bitOrigin].filter(Boolean).join(' · ')} side={<TinyKey label={`这个梗别提了：${b.text}`} onTap={() => void nb.dropBit(b.id)}>{TRASH}</TinyKey>} />)}
      </div>
    )}
  </>
);

const DiaryTab = ({ nb, onDrop }: { nb: Notebook; onDrop: (id: string) => void }) => {
  const [open, setOpen] = useState<string | null>(null);
  const views = [
    { id: 'impression', lead: copyText('它对你的印象：读自己的日记攒出来的主观看法，不是事实。不对的就删。'), none: copyText('还没有，攒够几篇日记它会自己整理。'), rows: nb.impressions, attr: { 'data-impression-list': '' } },
    { id: 'growth', lead: copyText('它自己的变化：这些天学会了怎么对你、改了什么做法。基础设定不会被它自己改。'), none: copyText('还没有。'), rows: nb.growth, attr: { 'data-growth-list': '' } },
  ];
  return (
    <>
      <Lead>它每天写给自己看的日记：你开过口的日子，第二天它会补上。能看、能删，不能改。</Lead>
      {nb.diaries.length === 0 ? <None>还没有日记。今天聊过，明天它就会写。</None> : (
        <div className="nb-list" data-diary-list>
          {nb.diaries.map((d) => {
            const day = dayLabelCN(d.dateKey, nb.today), on = open === d.sessionId;
            return (
              <Entry key={d.sessionId} attrs={{ 'data-diary': d.dateKey }} side={<TinyKey label={`删掉 ${day} 的日记`} onTap={() => onDrop(d.sessionId)}>{TRASH}</TinyKey>}>
                <button type="button" className="nb-diary" aria-expanded={on} onClick={() => setOpen(on ? null : d.sessionId)}>
                  <small>{day} · {relativeDayCN(d.dateKey, nb.today)}{d.diary.heavy ? ' · 那天很沉' : ''}</small>
                  <span data-on={on || undefined}>{on ? d.diary.text : d.diary.brief}</span>
                  {on && d.diary.seed && <small>明天想说：{d.diary.seed}</small>}
                </button>
              </Entry>
            );
          })}
        </div>
      )}
      {views.map((v) => (
        <div key={v.id} className="nb-list">
          <Lead>{v.lead}</Lead>
          {v.rows.length === 0 ? <None>{v.none}</None> : <div className="nb-list" {...v.attr}>{v.rows.map((m) => <Entry key={m.id} text={m.text} note={m.basis} side={<TinyKey label={`删掉这一条：${m.text}`} onTap={() => void nb.dropEvolve(m.id)}>{TRASH}</TinyKey>} />)}</div>}
        </div>
      ))}
    </>
  );
};

const TrailTab = ({ nb }: { nb: Notebook }) => (
  <>
    <Lead>它替你做过的事：卡片确认过的操作，撤销过的划掉。</Lead>
    {nb.actions.length === 0 ? <None>它还没替你做过事。</None> : (
      <div className="nb-list" data-actions-list>
        {nb.actions.map((a) => <Entry key={a.id} attrs={{ 'data-action-row': '' }} gone={!!a.undoneAt} text={<><b>{a.label}</b>　{a.summary}</>}
          note={`${dayLabelCN(toLocalDateKey(new Date(a.createdAt)), nb.today)} ${new Date(a.createdAt).toTimeString().slice(0, 5)}${a.undoneAt ? ` · ${copyText('已撤销')}` : a.undoError ? ` · ${copyText('撤销失败')}` : ''}`} />)}
      </div>
    )}
  </>
);

/** 删之前问一句 */
interface Ask { title: string; description: string; run: () => Promise<void> }

export const NavigatorNotebook = ({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) => {
  const nb = useNotebook(isOpen), [tab, setTab] = useState<Tab>('profile'), [menu, setMenu] = useState<string | null>(null), [ask, setAsk] = useState<Ask | null>(null);
  // 人格多了条子会横向滚：打开时把当前那枚滚到看得见的地方
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isOpen || !nb.isolated) return;
    const id = window.setTimeout(() => { const chip = bar.current?.querySelector<HTMLElement>('[aria-pressed="true"]'); if (bar.current && chip) bar.current.scrollLeft = Math.max(0, chip.offsetLeft - 12); }, 350);
    return () => window.clearTimeout(id);
  }, [isOpen, nb.isolated, nb.scope]);

  // 「⋯」点的是哪一条（记忆和约定同一张表，id 不会撞）
  const memo = nb.memos.find((m) => m.id === menu), due: PromiseMemo | undefined = nb.promises.find((m) => m.id === menu), name = memo?.text ?? due?.promiseTopic ?? '';
  const tabs: { id: Tab; label: string; n?: number }[] = [
    { id: 'profile', label: '画像' }, { id: 'memos', label: '记忆', n: nb.memos.length }, { id: 'promises', label: '约好的事', n: nb.openPromises },
    { id: 'bits', label: '说法', n: nb.bits.length }, { id: 'diary', label: '日记', n: nb.diaries.length }, { id: 'trail', label: '足迹' },
  ];
  const groups = nb.merges?.length ?? 0;
  return (
    <>
      <SheetModal isOpen={isOpen} onClose={() => { void nb.commitProfile(); onClose(); }} position="bottom" title="记事本">
        <div className="nb" data-notebook>
          {/* 记忆隔离开着：按人格翻看 */}
          {nb.isolated && (
            <div ref={bar} className="nb-scope" data-testid="memory-scope">
              <Chips label="看谁的记事本" value={nb.scope} onPick={nb.setScope} items={[{ value: '', label: '共享' }, ...nb.personas.map((p) => ({ value: p.id, label: <span className="inline-flex items-center gap-1.5"><PresetAvatar avatar={p.avatar} className="h-4 w-4" />{p.name}</span> }))]} />
            </div>
          )}
          <Chips label="记事本分页" cols={3} value={tab} onPick={(id) => { setTab(id); setMenu(null); }} items={tabs.map((x) => ({ value: x.id, label: <>{x.label}{!!x.n && <small> {x.n > 99 ? '99+' : x.n}</small>}</>, attrs: { 'data-notebook-tab': x.id } }))} />
          {tab === 'profile' ? <ProfileTab nb={nb} /> : tab === 'memos' ? <MemosTab nb={nb} onMenu={setMenu} /> : tab === 'promises' ? <PromisesTab nb={nb} onMenu={setMenu} /> : tab === 'bits' ? <BitsTab nb={nb} />
            : tab === 'diary' ? <DiaryTab nb={nb} onDrop={(id) => setAsk({ title: '删掉这篇日记？', description: '删掉之后它不会再补写这一天。', run: () => nb.dropDiary(id) })} /> : <TrailTab nb={nb} />}
        </div>
      </SheetModal>
      {/* 标题只为认出是哪一条，截到小屏上也放得下一行 */}
      <ActionSheet isOpen={isOpen && !!(memo || due)} onClose={() => setMenu(null)} title={name.length > 9 ? `${name.slice(0, 8)}…` : name} actions={memo ? [
        { label: memo.pinned ? '取消置顶' : '置顶', icon: <Glyph name="pin" size={17} />, onClick: () => void nb.togglePin(memo) },
        { label: '改', icon: <Glyph name="pen" size={17} />, onClick: () => nb.setMemoEdit({ id: memo.id, text: memo.text }) },
        { label: '删', icon: TRASH, tone: 'danger', onClick: () => setAsk({ title: '删除这条记忆？', description: '它会忘掉这件事。', run: () => nb.dropMemo(memo.id) }) },
      ] : due ? [
        ...((due.promiseState ?? 'waiting') === 'waiting' ? [{ label: '改日子', icon: <Glyph name="calendar" size={17} />, onClick: () => nb.setDateEdit({ id: due.id, date: due.dueDate }) }] : []),
        { label: '删掉', icon: TRASH, tone: 'danger', onClick: () => setAsk({ title: '删掉这个约定？', description: '删掉之后它就不会再问你这件事了。', run: () => nb.dropPromise(due.id) }) },
      ] : []} />
      <ConfirmDialog isOpen={nb.merges !== null} tone={groups ? 'warning' : 'default'} title={groups ? `合并 ${groups} 组重复的记忆？` : '没有发现重复的记忆'}
        description={groups ? (nb.merges ?? []).slice(0, 6).map((m) => copyFill('「{0}」并入「{1}」', m.drop.text, m.keep.text)).join('；') + (groups > 6 ? `；…等 ${groups} 组` : '') : '每条都不一样，不用整理。'}
        actions={groups ? undefined : [{ label: '好', tone: 'primary', onClick: () => nb.setMerges(null) }]} confirmText="合并" onConfirm={() => void nb.applyTidy()} onCancel={() => nb.setMerges(null)} />
      <ConfirmDialog isOpen={!!ask} tone="danger" title={ask?.title} description={ask?.description} confirmText="删掉" onConfirm={() => { if (ask) void ask.run(); setAsk(null); }} onCancel={() => setAsk(null)} />
    </>
  );
};
