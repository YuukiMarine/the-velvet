/**
 * 羁绊的两个平级视图（第 7 轮验收）：同伴 ⇄ 组织。
 * 页面标题本身就是开关（第 9 轮改成和「记录 / 任务」一样的两个词并排，点另一个切过去），
 * 组织里有新动静（新动态 / 新标签 / 会议日还没写 / 有新作战或作战刚达成 / 被请离之类的提示）时「组织」亮红点。
 * 没配云端的构建不出现开关；登录了但组织还没拉到（包括线上还没建组织的表）时也先不出现。
 */
import { useMemo, type ComponentProps } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store';
import { useCloudStore } from '@/store/cloud';
import { useCloudSocialStore } from '@/store/cloudSocial';
import { cloudEnabled } from '@/services/pocketbase';
import { PageTabs, type PageTab } from '@/components/PageTabs';
import { useUiChannel } from '@/ui/useUiChannel';
import { boardUnread, meetingPending } from '@/utils/orgLogic';
import { opsUnread } from '@/utils/orgOps';
import { raidStrikeAvailable } from '@/utils/orgRaid';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';

export type BondView = 'companions' | 'orgs';

/** 开关能不能用、要不要亮红点 */
export function useOrgSwitch(): { available: boolean; dot: boolean } {
  const signedIn = useCloudStore(s => !!s.cloudUser);
  const { orgs, orgsLoaded, orgsUnsupported, orgNotice, orgSeen, orgOpsSeen, orgBlocked } = useCloudSocialStore(useShallow(s => ({
    orgs: s.orgs, orgsLoaded: s.orgsLoaded, orgsUnsupported: s.orgsUnsupported, orgNotice: s.orgNotice, orgSeen: s.orgSeen, orgOpsSeen: s.orgOpsSeen, orgBlocked: s.orgBlocked,
  })));
  const blocked = useMemo(() => new Set(orgBlocked), [orgBlocked]);
  // 第 31 批：不再等组织拉完才露出「组织」——以前登录后要等整条社交同步跑完（几秒到几十秒、中间出错就更久），
  // 这段时间只看得到「同伴」，像是组织没了。还没拉到时据点页自己显示「正在找你的组织…」。
  // 只有服务器明确没有组织的表（自建的老后端）才藏起来
  void orgsLoaded;
  const available = cloudEnabled && !(signedIn && orgsUnsupported);
  const dot = available && (!!orgNotice || orgs.some(v => boardUnread(v, orgSeen[v.org.id], blocked) || meetingPending(v) || opsUnread(v, orgOpsSeen[v.org.id]) || raidStrikeAvailable(v)));
  return { available, dot };
}

/** 非 hook 版的「开关能不能用」（底导 / 侧栏再点「羁绊」时用；口径同 useOrgSwitch） */
export function orgSwitchAvailableNow(): boolean {
  const signedIn = !!useCloudStore.getState().cloudUser;
  return cloudEnabled && !(signedIn && useCloudSocialStore.getState().orgsUnsupported);
}

/**
 * 已在羁绊页再点底导 / 侧栏的「羁绊」：同伴 ⇄ 组织 互切（照「行动」再点 记录 ⇄ 任务 的口径）。
 * 开关不能用（没配云端 / 组织还没拉到）就原地不动。
 */
export function toggleBondView(currentPage: string): void {
  if (!orgSwitchAvailableNow()) return;
  goBondView(currentPage === 'hideout' ? 'companions' : 'orgs');
}

/** 切到另一边。进组织时停在上次看的那个（没有就第一个），并直接打开有新东西的那一区 */
export function goBondView(to: BondView): void {
  const app = useAppStore.getState();
  if (to === 'companions') {
    app.setCurrentPage('cooperation');
    return;
  }
  const social = useCloudSocialStore.getState();
  const cur = social.orgs.find(v => v.org.id === social.hideoutOrgId) ?? social.orgs[0];
  if (cur) {
    const blocked = new Set(social.orgBlocked);
    social.setHideoutOrgId(cur.org.id);
    social.setHideoutSection(meetingPending(cur) ? 'meeting'
      : opsUnread(cur, social.orgOpsSeen[cur.org.id]) ? 'ops'
        : boardUnread(cur, social.orgSeen[cur.org.id], blocked) ? 'board' : null);
  }
  app.setCurrentPage('hideout');
}

/**
 * 页面标题就是开关：「同伴 / 组织」两个词并排（红频道是「羁绊 / 组织」），画法和「记录 / 任务」是同一个件（PageTabs）。
 * 没配云端、组织还没拉到的时候只有「同伴」一个词，就是普通标题。
 */
export function useBondTabs(view: BondView): ComponentProps<typeof PageTabs<BondView>> {
  const channel = useUiChannel(), { available, dot } = useOrgSwitch();
  const mate = copyText(channel === 'p5' ? '羁绊' : '同伴'), org = copyText('组织');
  const aria = (label: string, on: boolean, news: boolean) => on ? copyFill('{0}（现在这页）', label) : copyFill(news ? '点一下切换到{0}（组织里有新动静）' : '点一下切换到{0}', label);
  const items: PageTab<BondView>[] = [
    { id: 'companions', label: mate, aria: aria(mate, view === 'companions', false) },
    { id: 'orgs', label: org, dot: available && dot, aria: aria(org, view === 'orgs', dot) },
  ];
  const word = view === 'orgs' ? 'HIDEOUT' : 'COOPERATION';
  return { items: available ? items : items.filter((x) => x.id === view), value: view, onPick: goBondView, label: copyText('同伴 / 组织切换'), word: channel === 'p4' ? word : view === 'orgs' ? 'hideout' : 'bond' };
}

export const BondTitle = ({ view }: { view: BondView }) => <PageTabs {...useBondTabs(view)} />;
