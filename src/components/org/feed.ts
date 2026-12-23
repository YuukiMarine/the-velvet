/** 据点几个分区共用的：这个人叫什么、哪天、第几周、分享带出来的小签、公告板的排法、举报的理由 */
import { copyTable, copyText, getLocale } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import type { OrgReportReason } from '@/services/orgs';
import { toLocalDateKey } from '@/store';
import type { Org, OrgPost, OrgPostSnapshot, OrgView } from '@/types';
import { ORG_BOARD_DAYS, SHARE_KIND_LABEL, displayCodename, orgWeekKey } from '@/utils/orgLogic';
import { raidStateOf, type RaidState } from '@/utils/orgRaid';

export const REPORT_REASONS: { id: OrgReportReason; label: string }[] = copyTable([
  { id: 'harass', label: '骚扰 / 攻击' }, { id: 'inappropriate', label: '不当内容' }, { id: 'ads', label: '广告 / 引流' }, { id: 'other', label: '其他' },
]);
/** 服务层抛出来的话是写给人看的，照放；断网、程序自己的错（TypeError 之类）只会是英文术语，换成 fallback */
export const errText = (e: unknown, fallback: string) => (e instanceof Error && e.message && ![TypeError, RangeError, ReferenceError].some((x) => e instanceof x) ? e.message : fallback);

/** 名单里的人写现在的代号（自己写「我」），已经离开的写当时的代号 */
export const nameOf = (view: OrgView, userId: string, was?: string) => {
  const m = view.members.find((x) => x.userId === userId);
  return m ? (m.userId === view.me.userId ? copyText('我') : displayCodename(m)) : was || copyText('已退出的成员');
};

export const md = (key: string) => `${Number(key.slice(5, 7))}/${Number(key.slice(8, 10))}`;
/** 今天 / 昨天 / 9月28日 周日（跨年带年份） */
export const dayLabel = (d: Date, now = new Date()): string => {
  const at = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), diff = Math.round((at(now) - at(d)) / 86400000);
  if (diff === 0) return copyText('今天');
  if (diff === 1) return copyText('昨天');
  const lang = getLocale() === 'zh-CN' ? 'zh-CN' : 'en-US';
  return `${d.toLocaleDateString(lang, { ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' as const }), month: 'long', day: 'numeric' })} ${d.toLocaleDateString(lang, { weekday: 'short' })}`;
};
/** 组织的第几周（建组织那周算第 1 周） */
export const orgWeekNo = (org: Pick<Org, 'createdAt' | 'tz'>, week: string): number => Math.round((Date.parse(week) - Date.parse(orgWeekKey(org.createdAt, org.tz))) / (7 * 86400000)) + 1;

/** 各属性加点（用分享者自己的属性名）、类型、补记、不是今天的写上日期 */
export const snapChips = (snap: OrgPostSnapshot | null | undefined): string[] => snap ? [
  ...Object.entries(snap.pts).filter(([, v]) => typeof v === 'number').map(([k, v]) => `${snap.names[k as keyof typeof snap.names] ?? k} ${v! > 0 ? '+' : ''}${v}`),
  ...(snap.kind ? [copyText(SHARE_KIND_LABEL[snap.kind])] : []), ...(snap.backfilled ? [copyText('补记')] : []), ...(snap.date !== toLocalDateKey(new Date()) ? [md(snap.date)] : []),
] : [];

export type BoardFilter = 'all' | 'moment' | 'operation' | 'minutes';
export type FeedItem = { id: string; at: Date; kind: 'moment' | 'operation' | 'minutes'; post: OrgPost } | { id: string; at: Date; kind: 'operation'; raid: RaidState };
/**
 * 公告板上有什么、怎么排：最新的一份纪要拎出来放最上面，其余新的在前。
 * 满月团战的战报不是服务器上的动态，是按团战现算的一张（打下来了、或者三晚结束了才有）。
 */
export const boardFeed = (view: OrgView, hidden: Set<string>, blocked: Set<string>, now = Date.now()) => {
  const all = view.posts ?? [];
  const posts = all.filter((p) => !hidden.has(p.id) && (p.kind === 'minutes' ? !!p.minutes : p.kind === 'operation' ? !!p.opCard : !blocked.has(p.userId)));
  const pinned = posts.find((p) => p.kind === 'minutes');
  const raids = (view.raids ?? []).map((r) => raidStateOf(r, view.raidHits, view.org.tz))
    .filter((s) => (s.defeated || s.window.end.getTime() <= now) && s.hitters.length > 0)
    .map((raid) => ({ id: `raid-${raid.raid.id}`, at: raid.defeatedAt ?? raid.window.end, kind: 'operation' as const, raid }))
    .filter((x) => now - x.at.getTime() < ORG_BOARD_DAYS * 86400000);
  const items: FeedItem[] = [...posts.filter((p) => p !== pinned).map((post) => ({ id: post.id, at: post.createdAt, kind: post.kind, post })), ...raids].sort((a, b) => b.at.getTime() - a.at.getTime());
  const n = (kind: BoardFilter) => items.filter((x) => x.kind === kind).length;
  return {
    pinned, items, off: all.filter((p) => p.kind === 'moment' && blocked.has(p.userId)).length,
    counts: { all: items.length + (pinned ? 1 : 0), moment: n('moment'), operation: n('operation'), minutes: n('minutes') + (pinned ? 1 : 0) } satisfies Record<BoardFilter, number>,
  };
};

export const dueText = (left: number) => (left <= 0 ? copyText('今天截止') : left === 1 ? copyText('明天截止') : copyFill('还剩 {0} 天', left));
