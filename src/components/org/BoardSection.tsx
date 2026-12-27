/**
 * 公告板：分享来的动态、达成的目标和作战、满月团战的战报、会议纪要，新的在前，按天隔开。
 *   蓝 —— P3R 手机信箱里一行一封；黄 —— P4R 的对话框；红 —— P5R 的 IM，黑底白框的气泡贴在红板上
 * 动态和达成卡下面有六个标签可以贴，一人一个；长按或者点「⋯」是举报 / 屏蔽此人 / 删除。
 * 屏蔽的人整条不显示、Ta 贴的标签不计数、纪要里也不列；举报过的本机不再显示；纪要和达成卡不能删（据点经验的来源）。
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActionSheet } from '@/components/ActionSheet';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Ransom } from '@/components/p5r/Ransom';
import { PaneTabs } from '@/components/todo/PaneHead';
import { copyText, t } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { deletePostFromUi, markBoardSeen, reactToPost, setMemberBlocked } from '@/services/orgSync';
import { useAppStore } from '@/store';
import { useCloudSocialStore } from '@/store/cloudSocial';
import type { OrgPost, OrgReactionTag, OrgView } from '@/types';
import { AltButton } from '@/ui/dialog/parts';
import { Mark } from '@/ui/Mark';
import { agoText } from '@/utils/ago';
import { ORG_TAGS, reactionSummary } from '@/utils/orgLogic';
import { OP_KIND_LABEL } from '@/utils/orgOps';
import { fullMoonDayOf, type RaidState } from '@/utils/orgRaid';
import { useSkin } from './base/Base';
import { boardFeed, dayLabel, errText, md, nameOf, snapChips, type BoardFilter } from './feed';
import { Letter, Shell } from './Letter';
import { Minutes } from './Minutes';
import { SecHead } from './OrgHome';
import { ReportSheet } from './ReportSheet';
import { Team } from './Team';

const FILTERS: BoardFilter[] = ['all', 'moment', 'operation', 'minutes'];

/** 六个标签排一行，放不下就横着滑；下面一行写谁贴了什么 */
const Tags = ({ view, id, blocked, onReact }: { view: OrgView; id: string; blocked: Set<string>; onReact: (tag: OrgReactionTag) => void }) => {
  const { mine, byTag } = reactionSummary(view.reactions, id, view.me.userId, blocked), used = ORG_TAGS.filter((x) => byTag.get(x.id)?.length);
  return (
    <>
      <div role="group" aria-label="贴个标签" className="of-tags">
        {ORG_TAGS.map((x) => { const n = byTag.get(x.id)?.length ?? 0, label = copyText(x.label); return <button key={x.id} type="button" aria-pressed={mine?.tag === x.id} aria-label={n ? copyFill('{0}，{1} 人', label, n) : label} onClick={() => onReact(x.id)}>{label}{n > 0 && <b>{n}</b>}</button>; })}
      </div>
      {used.length > 0 && <p className="of-who">{used.map((x) => `${byTag.get(x.id)!.map((u) => nameOf(view, u)).join('、')}：${copyText(x.label)}`).join(' · ')}</p>}
    </>
  );
};

interface CardProps { view: OrgView; blocked: Set<string>; fresh: boolean; onReact: (tag: OrgReactionTag) => void; onMore: () => void }
const Moment = ({ post, view, blocked, fresh, onReact, onMore }: CardProps & { post: OrgPost }) => {
  const by = post.snapshot?.by;
  return (
    <Letter
      m={view.members.find((x) => x.userId === post.userId)} tarotId={by?.tarotId} name={nameOf(view, post.userId, by?.codename)} time={agoText(post.createdAt)} text={post.text} chips={snapChips(post.snapshot)}
      mine={post.userId === view.me.userId} fresh={fresh} onMore={onMore} foot={<Tags view={view} id={post.id} blocked={blocked} onReact={onReact} />}
    />
  );
};

/** 达成了：目标、作战、满月团战共用这一张 */
const Win = ({ kind, raid, fresh, onMore, title, day, name, line, word, foot, children }: { kind: string; raid?: string; fresh: boolean; onMore?: () => void; title: ReactNode; day: ReactNode; name: ReactNode; line?: ReactNode; word: string; foot?: ReactNode; children: ReactNode }) => (
  <Shell kind={kind} raid={raid} fresh={fresh} onMore={onMore} foot={foot}>
    <header><Mark name={kind === 'raid' ? 'fullmoon' : 'medal'} size={17} /><b>{title}</b><time>{day}</time></header>
    <span aria-hidden className="of-word">{useSkin() === 'p5' ? <Ransom text={word} seed={`org-win-${word}`} even /> : word}</span>
    <div className="of-say"><p className="of-text">{name}</p>{line && <p className="of-got">{line}</p>}{children}</div>
  </Shell>
);
const OpWin = ({ post, view, blocked, fresh, onReact, onMore }: CardProps & { post: OrgPost }) => {
  const c = post.opCard!;
  return (
    <Win kind="win" fresh={fresh} onMore={onMore} title={copyFill('{0}达成', copyText(OP_KIND_LABEL[c.kind]))} day={md(c.day)} name={c.title} word={t('org.clear')} foot={<Tags view={view} id={post.id} blocked={blocked} onReact={onReact} />}>
      <Team short label="做完的人" rows={c.participants.filter((x) => !blocked.has(x.userId)).map((x) => ({ id: x.userId, m: view.members.find((y) => y.userId === x.userId), name: nameOf(view, x.userId, x.codename), tarotId: x.tarotId, text: x.task }))} />
    </Win>
  );
};
const RaidWin = ({ view, state }: { view: OrgView; state: RaidState }) => {
  const { raid } = state;
  return (
    <Win
      kind="raid" raid={raid.id} fresh={false} title={state.defeated ? <>满月团战 击退</> : copyFill('满月团战 还差 {0}%', Math.round((state.left / raid.hpMax) * 100))} day={copyFill('{0} 满月', md(fullMoonDayOf(raid.slot, view.org.tz)))}
      name={<>「{copyText(raid.boss.name)}」</>} word={state.defeated ? t('org.clear') : t('org.word.raid')} line={<><span>全队打掉 {state.dealt} / {raid.hpMax}</span>{state.defeated && state.finisher && <span>最后一击：{nameOf(view, state.finisher)}</span>}</>}
    >
      <Team short label="出过手的人" rows={state.hitters.map((id) => { const s = state.stats.get(id)!, n = s.nights.length; return { id, m: view.members.find((y) => y.userId === id), name: nameOf(view, id), text: s.allout ? copyFill('出手 {0} 晚 · 总攻击', n) : copyFill('出手 {0} 晚', n) }; })} />
    </Win>
  );
};

export const BoardSection = ({ view, blocked, onFlash, onShare }: { view: OrgView; blocked: Set<string>; onFlash: (s: string) => void; /** 选一条记录分享上来 */ onShare: () => void }) => {
  const skin = useSkin(), hidden = useCloudSocialStore((s) => s.orgHiddenPosts), go = useAppStore((s) => s.setCurrentPage), me = view.me.userId, leader = view.org.leaderId === me;
  // 打开这一刻往前看过的都不算新的；第一次来就一条都不标
  const [since] = useState(() => Date.parse(useCloudSocialStore.getState().orgSeen[view.org.id] ?? '') || Infinity);
  const [filter, setFilter] = useState<BoardFilter>('all'), [menuFor, setMenuFor] = useState<OrgPost | null>(null), [reportFor, setReportFor] = useState<OrgPost | null>(null), [deleteFor, setDeleteFor] = useState<OrgPost | null>(null);
  // 看着就算看过了，新东西到了也跟着记一笔。放在这里而不是页面上：切分区时旧的那一区先退场，页面那边会抢先记下，「新的」标记就一条都不亮了
  const { posts, reactions } = view, orgId = view.org.id;
  useEffect(() => { if (posts) markBoardSeen(orgId); }, [orgId, posts, reactions]);
  const feed = useMemo(() => boardFeed(view, new Set(hidden), blocked), [view, hidden, blocked]), { pinned, counts, off } = feed;
  if (!view.posts) return <><SecHead id="board" /><p className="og-none">公告板还没拉到，稍后点右上角刷新。</p></>;

  const items = feed.items.filter((x) => filter === 'all' || x.kind === filter), top = pinned?.minutes && (filter === 'all' || filter === 'minutes') ? pinned.minutes : null;
  const card = (p: OrgPost) => ({
    view, blocked, fresh: p.createdAt.getTime() > since && (p.kind !== 'moment' || p.userId !== me), onMore: () => setMenuFor(p),
    onReact: (tag: OrgReactionTag) => void reactToPost(view.org.id, p.id, tag).catch((e) => onFlash(errText(e, copyText('没贴上，稍后再试')))),
  });
  const menu = (p: OrgPost) => {
    const isOff = blocked.has(p.userId), own = p.userId === me;
    return [
      ...(own ? [] : [
        { label: copyText('举报这条'), onClick: () => setReportFor(p.kind === 'operation' ? { ...p, text: p.opCard?.title ?? '' } : p) },
        { label: isOff ? copyText('解除屏蔽') : copyText('屏蔽此人（只在本机生效）'), onClick: () => { setMemberBlocked(p.userId, !isOff); onFlash(isOff ? copyText('已解除屏蔽') : copyText('已屏蔽，不再显示 Ta 的动态和标签')); } },
      ]),
      ...(p.kind === 'moment' && (own || leader) ? [{ label: own ? copyText('删除这条') : copyText('删除这条（队长）'), tone: 'danger' as const, onClick: () => setDeleteFor(p) }] : []),
    ];
  };
  const day = (i: number) => dayLabel(items[i].at);

  return (
    <>
      <SecHead id="board" note={counts.all > 0 ? copyFill('{0} 条', counts.all) : undefined} side={counts.all > 0 && <button type="button" className="bg-primary font-bold" onClick={onShare}>分享记录</button>} />
      {counts.all > 0 ? (
        <>
          <div className="of-tabs"><PaneTabs label="公告板筛选" value={filter} onPick={setFilter} items={FILTERS.map((id) => ({ id, label: `${t(`org.feed.${id}`)} ${counts[id]}` }))} /></div>
          {top && <Minutes fold org={view.org} minutes={top} blocked={blocked} />}
          {items.length > 0 && (
            <ul className={`ofs of-${skin}`}>
              {items.map((x, i) => [
                (i === 0 || day(i) !== day(i - 1)) && <li key={`d-${x.id}`} className="of-day"><b>{day(i)}</b></li>,
                'raid' in x ? <RaidWin key={x.id} view={view} state={x.raid} />
                  : x.kind === 'minutes' ? <li key={x.id} className="of" data-kind="minutes"><Minutes fold org={view.org} minutes={x.post.minutes!} blocked={blocked} /></li>
                    : x.kind === 'operation' ? <OpWin key={x.id} post={x.post} {...card(x.post)} /> : <Moment key={x.id} post={x.post} {...card(x.post)} />,
              ])}
            </ul>
          )}
          {!items.length && !top && <p className="og-none">{filter === 'moment' ? '最近 30 天没有人分享动态' : filter === 'operation' ? '最近 30 天还没有达成的目标、作战或团战' : '最近 30 天还没有会议纪要'}</p>}
        </>
      ) : (
        <div className="og-blank">
          <h3>还没有动态</h3><p>把一条记录分享到这里，大家就能给你贴标签打气。分享出去的只有你写的那一句和加点，不带记录原文。</p>
          <div><AltButton onClick={() => go('activities')}>去记录页</AltButton><button type="button" className="bg-primary font-bold" onClick={onShare}>分享记录</button></div>
        </div>
      )}
      <p className="og-foot">{off > 0 && <>已屏蔽 {off} 条，据点设置里可以解除。</>}公告板只显示最近 30 天，长按一条可以举报或屏蔽。</p>

      <ActionSheet isOpen={!!menuFor} onClose={() => setMenuFor(null)} title={menuFor ? `「${menuFor.kind === 'operation' ? menuFor.opCard?.title ?? '' : menuFor.text}」` : undefined} actions={menuFor ? menu(menuFor) : []} />
      <ReportSheet post={reportFor} done={copyText('已举报，这条不再显示；会在 2 天内处理')} onClose={() => setReportFor(null)} onSay={onFlash} />
      <ConfirmDialog
        isOpen={!!deleteFor} tone="danger" title="删除这条动态？" description={deleteFor ? copyFill('「{0}」和它上面的标签会一起删除。', deleteFor.text) : undefined} confirmText="删除" onCancel={() => setDeleteFor(null)}
        onConfirm={() => { const p = deleteFor; setDeleteFor(null); if (p) void deletePostFromUi(view.org.id, p.id).then(() => onFlash(copyText('删掉了')), (e) => onFlash(errText(e, copyText('没删掉，稍后再试')))); }}
      />
    </>
  );
};
