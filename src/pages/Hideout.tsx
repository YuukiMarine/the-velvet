/**
 * 「组织」页（和「同伴」平级，页面标题点一下切过去）。最上面是据点的画（components/org/base）：成员都在画里，四块牌子换下面的分区。
 *   没登录、还没有组织、还在找：画照样在，人还没来，牌子换成一句话和按钮；加入了两个组织：标题下面多一排切换。
 *   名册：成员按座位排，点一下放大翻面，「⋯」查看 / 同调 / 屏蔽；点「名册」这个标题在名单和专辑墙之间换，记在设置里。
 *   公告板：分享来的动态、达成的作战、会议纪要；看着就算看过了，红点熄掉。
 *   会议：周日全天到周一凌晨 4 点开；其余时间看这周大家的目标和上一次的纪要。
 *   作战：进行中的、发起、最近 30 天结束的；同样看着就算看过了。
 * 底下是邀请码（收着的）和还空着的名额。
 */
import { Suspense, lazy, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { openAccountAt } from '@/components/account/saves';
import { ActionSheet } from '@/components/ActionSheet';
import { FlipCardView } from '@/components/codex/FlipCardView';
import { HeadKey } from '@/components/HeadKey';
import { LkToastHost, showLkToast } from '@/components/ledger/ui/toast';
import { useBoldness } from '@/utils/boldness';
import { Base, BaseEmpty, BasePic, SECTIONS, useBase, useSkin, type HideoutSection } from '@/components/org/base/Base';
import { useBondTabs } from '@/components/org/BondTitle';
import { BoardSection } from '@/components/org/BoardSection';
import { BorrowMaskSheet } from '@/components/org/BorrowMaskSheet';
import { shareInvite } from '@/components/org/invite';
import { MeetingSection } from '@/components/org/MeetingSection';
import { MemberCardBack, MemberCardFront } from '@/components/org/MemberCard';
import { OpsSection } from '@/components/org/OpsSection';
import { Invite, NoticeBar, OrgSwitcher, SlotLinks } from '@/components/org/OrgHome';
import { OrgOnboardingSheet } from '@/components/org/OrgOnboardingSheet';
import { OrgSettingsSheet } from '@/components/org/OrgSettingsSheet';
import { OrgTitlesSheet } from '@/components/org/OrgTitlesSheet';
import { RaidSheet } from '@/components/org/RaidSheet';
import { RecentRecordPicker } from '@/components/org/RecentRecordPicker';
import { Roster } from '@/components/org/Roster';
import { SlantBoard } from '@/components/p3r/SlantBoard';
import { PagePanel } from '@/components/PageTabs';
import { TabbedPage } from '@/components/TabbedPage';
import { copyText } from '@/i18n/core';
import { markOpsSeen, refreshOps } from '@/services/orgOpsSync';
import { markBoardSeen, refreshBoard, refreshOrg, setMemberBlocked } from '@/services/orgSync';
import { useAppStore } from '@/store';
import { useCloudStore } from '@/store/cloud';
import { useCloudSocialStore } from '@/store/cloudSocial';
import type { Activity, OrgMember } from '@/types';
import { Mark } from '@/ui/Mark';
import { triggerLightHaptic } from '@/utils/feedback';
import { boardUnread, displayCodename, latestMinutes, meetingPending, shownPersonas, tarotConflictLosers } from '@/utils/orgLogic';
import { opsUnread } from '@/utils/orgOps';
import { raidStrikeAvailable } from '@/utils/orgRaid';

// 分享到据点：和记录页长按进去的是同一张编辑页，按需分包
const ShareToOrgSheet = lazy(() => import('@/components/org/ShareToOrgSheet').then((m) => ({ default: m.ShareToOrgSheet })));
const say = (text: string) => { if (text) showLkToast({ text }); };

export const Hideout = () => {
  const signedIn = useCloudStore((s) => !!s.cloudUser), tabs = useBondTabs('orgs'), skin = useSkin(), bold = useBoldness();
  const orgs = useCloudSocialStore((s) => s.orgs), loaded = useCloudSocialStore((s) => s.orgsLoaded), orgId = useCloudSocialStore((s) => s.hideoutOrgId);
  const orgSeen = useCloudSocialStore((s) => s.orgSeen), orgOpsSeen = useCloudSocialStore((s) => s.orgOpsSeen), blockedList = useCloudSocialStore((s) => s.orgBlocked);
  const wall = useAppStore((s) => s.settings.orgRosterView === 'wall'), updateSettings = useAppStore((s) => s.updateSettings);
  const view = signedIn && loaded ? orgs.find((v) => v.org.id === orgId) : undefined, base = useBase(view);
  const blocked = useMemo(() => new Set(blockedList), [blockedList]);

  // 从羁绊页切过来、分享完「去公告板看看」时，先打开有新东西的那一区（读一次就清掉，不然下次进来还停在那一区）
  const [section, setSection] = useState<HideoutSection>(() => useCloudSocialStore.getState().hideoutSection ?? 'roster');
  const asked = useCloudSocialStore((s) => s.hideoutSection);
  useEffect(() => { if (asked) { setSection(asked); useCloudSocialStore.getState().setHideoutSection(null); } }, [asked]);
  const [flip, setFlip] = useState<string | null>(null), [menuFor, setMenuFor] = useState<OrgMember | null>(null), [borrowFor, setBorrowFor] = useState<OrgMember | null>(null);
  const [sheet, setSheet] = useState<'settings' | 'card' | 'create' | 'join' | 'raid' | 'titles' | 'pick' | null>(null), close = () => setSheet(null);
  const [shareFor, setShareFor] = useState<Activity | null>(null), [shareMounted, setShareMounted] = useState(false), [refreshing, setRefreshing] = useState(false);

  // 选着的组织不在了（退出、解散、被请离），或者还没选过：换成第一个（自建的排前面）
  useEffect(() => { if (orgs.length && !orgs.some((v) => v.org.id === orgId)) useCloudSocialStore.getState().setHideoutOrgId(orgs[0].org.id); }, [orgs, orgId]);

  // 进页面、换组织时刷一次这个组织（别人刚加入、刚换了牌、新动态）
  const refresh = (id: string) => { setRefreshing(true); void refreshOrg(id).finally(() => setRefreshing(false)); };
  useEffect(() => { if (orgId) refresh(orgId); }, [orgId]);
  // 切到公告板、作战时再拉一次；进页面那次已经带上了，首屏不重复拉
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (section === 'board' && orgId) void refreshBoard(orgId);
    if (section === 'ops' && orgId) void refreshOps(orgId);
  }, [section, orgId]);
  // 看着就算看过了：新东西到了也跟着记一笔，红点不会在眼皮底下亮起来
  const posts = view?.posts, reactions = view?.reactions, ops = view?.ops, ledger = view?.ledger;
  useEffect(() => { if (section === 'board' && orgId && posts) markBoardSeen(orgId); }, [section, orgId, posts, reactions]);
  useEffect(() => { if (section === 'ops' && orgId && ops) markOpsSeen(orgId); }, [section, orgId, ops, ledger, posts]);

  const news = useMemo(() => Object.fromEntries(orgs.map((v) => [v.org.id, boardUnread(v, orgSeen[v.org.id], blocked) || meetingPending(v) || opsUnread(v, orgOpsSeen[v.org.id]) || raidStrikeAvailable(v)])), [orgs, orgSeen, orgOpsSeen, blocked]);
  const leader = !!view && view.org.leaderId === view.me.userId, minutes = view ? latestMinutes(view) : null, flipMember = view?.members.find((m) => m.id === flip);
  const invite = () => { if (view) void shareInvite(view).then(say); };
  const conflict = !!view && tarotConflictLosers(view.members).has(view.me.id);

  const menu = (m: OrgMember) => {
    const off = blocked.has(m.userId);
    return [
      { label: copyText('查看成员牌'), onClick: () => setFlip(m.id) },
      ...(m.id === view?.me.id ? [{ label: copyText('修改我的牌'), onClick: () => setSheet('card') }] : [
        ...(shownPersonas(m.card).length ? [{ label: copyText('同调'), onClick: () => setBorrowFor(m) }] : []),
        { label: off ? copyText('解除屏蔽') : copyText('屏蔽此人（只在本机生效）'), onClick: () => { setMemberBlocked(m.userId, !off); say(off ? copyText('已解除屏蔽') : copyText('已屏蔽，之后不再显示 Ta 的动态')); } },
        ...(leader ? [{ label: copyText('转让队长 / 请离…'), onClick: () => setSheet('settings') }] : []),
      ]),
    ];
  };

  const empty = (title: ReactNode, text?: ReactNode, keys?: ReactNode) => <BaseEmpty title={title} text={text}>{keys}</BaseEmpty>;
  const body = !signedIn ? empty(<>登录之后才能用组织</>, <>和几个朋友建一个据点：名册、公告板、周日会议，最多 7 人。组织放在云端，要先登录账号。</>, <button type="button" className="bg-primary" onClick={() => openAccountAt('cloud')}>去登录</button>)
    : !loaded ? empty(<>正在找你的组织…</>)
      : !orgs.length ? empty(<>还没有组织</>, <>和几个朋友建一个据点：名册上挂着大家的代表牌，公告板上互相打气，每周日开个小会写下周目标。最多 7 人；每人最多自建一个、加入一个。</>, <><button type="button" className="vf-alt" onClick={() => setSheet('join')}>输入邀请码</button><button type="button" className="bg-primary" onClick={() => setSheet('create')}>建立组织</button></>)
        : view && (
          <>
            <Base
              {...base} view={view} section={section} onSection={(s) => { triggerLightHaptic(); setSection(s); }} blocked={blocked} onSeat={(m) => setFlip(m.id)} onRaid={() => setSheet('raid')}
              dots={{ board: section !== 'board' && boardUnread(view, orgSeen[view.org.id], blocked), meeting: meetingPending(view), ops: section !== 'ops' && opsUnread(view, orgOpsSeen[view.org.id]) }}
              hint={conflict || !view.me.tarotId ? { text: conflict ? copyText('你的代表牌和别人同时选中了同一张，先选的人留下了。重新选一张吧。') : copyText('还没选代表牌：选一张，名册上才有你的牌面。'), onTap: () => setSheet('card') } : undefined}
            />
            <PagePanel name="org" value={section} order={SECTIONS}>
              {section === 'roster' && <Roster view={view} minutes={minutes} blocked={blocked} wall={wall} onWall={() => { triggerLightHaptic(); void updateSettings({ orgRosterView: wall ? 'grid' : 'wall' }); }} onOpen={(m) => setFlip(m.id)} onMore={setMenuFor} onSync={setBorrowFor} onInvite={invite} />}
              {section === 'board' && <BoardSection key={view.org.id} view={view} blocked={blocked} onFlash={say} onShare={() => setSheet('pick')} />}
              {section === 'meeting' && <MeetingSection view={view} blocked={blocked} onFlash={say} />}
              {section === 'ops' && <OpsSection view={view} blocked={blocked} onFlash={say} />}
            </PagePanel>
            <Invite view={view} onSay={say} onShare={invite} />
            <SlotLinks orgs={orgs} onCreate={() => setSheet('create')} onJoin={() => setSheet('join')} />
          </>
        );

  return (
    <TabbedPage
      {...tabs} seed={431}
      side={view && <><HeadKey label={refreshing ? '刷新中' : '刷新'} spin={refreshing} onTap={() => { if (!refreshing) refresh(view.org.id); }}><Mark name="again" size={17} /></HeadKey><HeadKey label="据点设置" onTap={() => setSheet('settings')}><Mark name="gear" size={18} /></HeadKey></>}
    >
      <NoticeBar />
      {view && orgs.length > 1 && <OrgSwitcher orgs={orgs} current={view.org.id} dots={news} onPick={(id) => useCloudSocialStore.getState().setHideoutOrgId(id)} />}
      <SlantBoard className="oc-board vf-page" bed={<BasePic {...base} />}><div className={`oc-page og-${skin} vf-page`} data-still={!bold || undefined}>{body}</div></SlantBoard>
      <LkToastHost />

      {view && (
        <>
          <FlipCardView
            open={!!flipMember} bare onClose={() => setFlip(null)} resetKey={flip ?? undefined} label={flipMember ? `${displayCodename(flipMember)} 的成员牌` : '成员牌'}
            front={(w) => flipMember && <MemberCardFront view={view} member={flipMember} minutes={minutes} width={w} />}
            back={(w) => flipMember && <MemberCardBack view={view} member={flipMember} width={w} />}
            footer={flipMember && flipMember.id !== view.me.id && shownPersonas(flipMember.card).length > 0 ? <button type="button" className="bg-primary px-8 py-2.5 font-bold text-white" onClick={() => { setFlip(null); setBorrowFor(flipMember); }}>同调</button> : undefined}
          />
          <BorrowMaskSheet view={view} member={borrowFor} open={!!borrowFor} onClose={() => setBorrowFor(null)} onFlash={say} />
          <RaidSheet view={view} open={sheet === 'raid'} onClose={close} onFlash={say} />
          <OrgTitlesSheet view={view} open={sheet === 'titles'} onClose={close} onFlash={say} />
          <ActionSheet isOpen={!!menuFor} onClose={() => setMenuFor(null)} title={menuFor ? displayCodename(menuFor) : undefined} actions={menuFor ? menu(menuFor) : []} />
          <RecentRecordPicker open={sheet === 'pick'} onClose={close} onPick={(a) => { close(); setShareMounted(true); setShareFor(a); }} />
          {shareMounted && <Suspense fallback={null}><ShareToOrgSheet activity={shareFor} initialOrgId={view.org.id} onClose={() => setShareFor(null)} /></Suspense>}
        </>
      )}
      {/* 退出、解散之后留在这页：还有别的组织就换过去，没有了就显示建立 / 加入 */}
      <OrgSettingsSheet view={view} open={sheet === 'settings' && !!view} onClose={close} onEditCard={() => setSheet('card')} onEditTitles={() => setSheet('titles')} onGone={close} />
      <OrgOnboardingSheet mode={sheet === 'card' || sheet === 'create' || sheet === 'join' ? sheet : null} orgId={sheet === 'card' ? view?.org.id : undefined} onClose={close} onDone={(id) => { if (sheet !== 'card') useCloudSocialStore.getState().setHideoutOrgId(id); close(); }} />
    </TabbedPage>
  );
};
