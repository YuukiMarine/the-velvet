/**
 * 成员牌：名册里点开的放大牌，专辑墙上翻过来的那一面，也是定代号时看到的样子。
 *   正面 —— 牌面铺满，下沿压一块平整的名牌：座位、代号、等级、牌名和状态、本周出勤、连续天数、称号；
 *   背面 —— 和同伴牌背同一副牌框（cooperation/wall/CardFaces 的 CardShell），右上角写等级，三页：五维（首页那个星形雷达）、面具、称号，底下是加入日期。
 * 五维和面具的属性名都用这个人自己起的名字（成员牌上推过来的），不是本机的。
 * 颜色在 components/shuffle.css（--rt-*）和 bond-wall.css（--cf-*），外面那层 .bw-pN 把它们带进来；字号跟着牌宽走。
 */
import { useMemo, useState, type CSSProperties, type ReactNode, type SyntheticEvent } from 'react';
import { MaskArt } from '@/components/battle/codex/MaskArt';
import { wordEm } from '@/components/cheer/fit';
import { CardShell, cutsOf } from '@/components/cooperation/wall/CardFaces';
import { TagShell } from '@/components/cooperation/PactTag';
import { StarChartP3, type StarItem, type StarPalette } from '@/components/StarChartP3';
import { copyTable, copyText, dateLang } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import type { OrgMember, OrgMinutesSnapshot, OrgView } from '@/types';
import { IconMark, Mark } from '@/ui/Mark';
import { memberAttrNames, shownPersonas } from '@/utils/orgLogic';
import { titleBook } from '@/utils/orgTitles';
import { useSkin } from './base/Base';
import { SKILL_KIND, goalFacts, memberFacts, memberHonors, seatNo, useMemberFace } from './member';
import '@/components/cooperation/wall/bond-wall.css';
import './member-card.css';
import { titleShown } from '@/utils/attributeLevelTitles';

const vars = (o: Record<string, string | number | undefined>) => o as CSSProperties;

/** 本周出勤七格，周一打头（bit0 = 周一）。--bw-dot / --bw-dot-off 是有、没有两种颜色 */
export const Week = ({ days, today }: { days: number; today: number }) => {
  const on = Array.from({ length: 7 }, (_, i) => !!(days & (1 << i)));
  return (
    <span className="mw" role="img" aria-label={copyFill('本周出勤 {0} 天', on.filter(Boolean).length)}>
      {on.map((x, i) => <u key={i} data-on={x || undefined} data-now={i === today || undefined}><i /><small>{new Date(2024, 0, 1 + i).toLocaleDateString(dateLang(), { weekday: 'narrow' })}</small></u>)}
    </span>
  );
};
export const Honors = ({ titles, absent, max = 4 }: { titles: string[]; absent: boolean; max?: number }) => (titles.length > 0 || absent ? (
  <div className="mw-won" data-honors>
    {titles.slice(0, max).map((x, i) => <TagShell key={x} tone="hot" seed={i}>{x}</TagShell>)}
    {titles.length > max && <TagShell tone="plain">{`+${titles.length - max}`}</TagShell>}
    {absent && <TagShell tone="plain">本周缺席</TagShell>}
  </div>
) : null);

/** name：定代号的时候先看看写出来什么样 */
export const MemberCardFront = ({ view, member, minutes, width, name }: { view: OrgView; member: OrgMember; minutes?: OrgMinutesSnapshot | null; width: number; name?: string }) => {
  const skin = useSkin(), f = memberFacts(view, member), { titles, absent } = memberHonors(minutes, member.userId), url = useMemberFace(member).url, codename = name ?? f.codename;
  // 定代号时那张小的：只写名字、等级、牌名，多露出一点牌面
  const mini = width < 150;
  return (
    <div className={`oz bw-${skin}`} data-mini={mini || undefined} style={vars({ '--cw': width })}>
      <div className="cf cf-guest" style={skin === 'p5' ? cutsOf(member.seat) : undefined}>
        {url ? <img src={url} alt="" draggable={false} /> : <span aria-hidden className="cf-initial">{(Array.from(codename)[0] ?? '?').toUpperCase()}</span>}
        <div className="oz-foot">
          <span className="oz-no"><b>{seatNo(member.seat)}</b>{f.leader && <em>LEADER</em>}</span>
          <div className="oz-say">
            <p className="oz-name">{codename}</p>
            {f.lv !== undefined && <p className="oz-lv"><small>LV</small><b>{f.lv}</b></p>}
            <p className="oz-line"><span>{f.card ? <>{f.card.roman && <i>{f.card.roman}</i>}{copyText(f.card.name)}</> : <>还没选代表牌</>}</span>{f.status && !mini && <span><IconMark inline icon={f.status.emoji} /> {f.status.label}</span>}</p>
            {!mini && <Week days={f.week} today={f.today} />}
            {!mini && <p className="oz-run"><b>{f.streak}</b><small>连续天数</small></p>}
            {!mini && <Honors titles={titles} absent={absent} max={3} />}
          </div>
        </div>
      </div>
    </div>
  );
};

/** 星形雷达压在深色牌背上：两端的环色每个频道一对，数据星和字跟着牌走 */
const RINGS = { p3: ['--rt-frame, #7f96c2', '--rt-grid, #3b4a6c'], p4: ['--oz-ring0, #8d8a78', '--oz-ring1, #4a4840'], p5: ['--oz-ring0, #6a6a6a', '--oz-ring1, #262626'], p0: ['--oz-ring0, #dbe4f5', '--oz-ring1, #a9bde6'] };
const paletteOf = (skin: keyof typeof RINGS): StarPalette => ({ data: 'var(--cf-lit)', ink: 'var(--cf-ink)', inkSoft: 'var(--cf-sub)', accent: 'var(--cf-lit)', arm: 'var(--cf-line)', ringPale: `var(${RINGS[skin][0]})`, ringDeep: `var(${RINGS[skin][1]})`, focus: 'var(--cf-lit)' });

const TABS = copyTable([['stats', '五维'], ['masks', '面具'], ['titles', '称号']] as const);
/** 点页签、点星角别把牌翻回去（放大牌点哪都翻面；墙上按在按钮上本来就不翻） */
const hush = (e: SyntheticEvent) => e.stopPropagation();

export const MemberCardBack = ({ view, member, width }: { view: OrgView; member: OrgMember; width: number }) => {
  const skin = useSkin(), f = memberFacts(view, member), g = goalFacts(view, member), [tab, setTab] = useState<(typeof TABS)[number][0]>('stats');
  const masks = shownPersonas(member.card), one = masks.length === 1 ? masks[0] : null, names = memberAttrNames(member.card), attrs = member.card.attrs ?? [];
  // 小牌（墙上那张、小手机）放不下的先不写：星角上的称号、称号册最多五条；再小就不画星，五维写成五行
  const small = width < 262, tiny = width < 165, most = small ? 5 : 8;
  // 称号册：这个人在这个组织拿过的称号和次数（全部纪要现算）
  const book = useMemo(() => titleBook([...(view.ledger ?? []), ...(view.posts ?? [])].filter((x) => x.kind === 'minutes' && x.minutes).map((x) => x.minutes!), member.userId, view.org.custom), [view.ledger, view.posts, view.org.custom, member.userId]);
  const best = (m: (typeof masks)[number]) => [...m.skills].sort((a, b) => b.power - a.power)[0];
  const stars: StarItem[] = attrs.map((a) => ({ id: a.id, name: a.name, level: a.locked ? 0 : a.level, maxLevel: a.max ?? 10, stars: a.stars, title: titleShown(a.title ?? '') }));
  const lv = f.lv ?? (attrs.length ? attrs.reduce((n, a) => n + (a.locked ? 0 : a.level), 0) : '—');
  const none = (text: ReactNode) => <p className="oz-none">{text}</p>;
  return (
    <div className={`oz bw-${skin}`} data-tiny={tiny || undefined} style={vars({ '--cw': width })}>
      <CardShell corner={<><small>LV</small>{lv}</>} seed={member.seat}>
        {/* 右上角让给等级，代号长了就缩字号，不截断 */}
        <p className="cf-name" style={{ fontSize: `${Math.min(1.35, 7.5 / wordEm(f.codename)).toFixed(2)}em` }}>{f.codename}</p>
        <p className="cf-sub">SEAT {seatNo(member.seat)}{f.card && ` · ${copyText(f.card.name)}`}</p>
        <div role="tablist" aria-label="成员牌背面" className="oz-tabs">
          {TABS.map(([id, label]) => <button key={id} type="button" role="tab" aria-selected={tab === id} onPointerDown={hush} onPointerUp={hush} onClick={(e) => { hush(e); setTab(id); }}>{copyText(label)}</button>)}
        </div>
        <div role="tabpanel" className="oz-body" data-star-room data-tab={tab} data-small={small || undefined}>
          {tab === 'stats' && (attrs.length === 0 ? none(f.mine ? <>五维会在下次同步时推上来。</> : <>Ta 的 App 还没更新，五维要等 Ta 更新后才看得到。</>) : (
            <>
              {tiny
                ? <ul className="oz-kv">{stars.map((s) => <li key={s.id}><span>{s.name}</span><b>{s.level}</b></li>)}</ul>
                : <div className="oz-star" onPointerDown={hush}><StarChartP3 items={stars} palette={paletteOf(skin)} compact showTitles={!small} onSelect={(_id, e) => e.stopPropagation()} /></div>}
              <p className="oz-sum">总点数<b>{attrs.some((a) => a.points !== undefined) ? attrs.reduce((n, a) => n + (a.points ?? 0), 0).toLocaleString() : '—'}</b></p>
            </>
          ))}
          {tab === 'masks' && (
            <>
              {masks.length === 0 && none(f.mine ? <>还没展示面具。在据点设置里可以打开。</> : <>Ta 没有展示面具。</>)}
              {masks.length > 0 && (
                <ul className="oz-masks" data-many={!one || undefined}>
                  {masks.map((m, i) => {
                    const top = one ? undefined : best(m);
                    return (
                      <li key={`${m.attribute}-${i}`}>
                        <MaskArt id={m.attribute} look={skin} />
                        <b>{m.name}</b>
                        <small>{names[m.attribute] ?? m.attribute} · Lv.{m.level}{top && !small && <em>{top.name} {copyText(SKILL_KIND[top.type] ?? top.type)} {top.power}</em>}</small>
                      </li>
                    );
                  })}
                </ul>
              )}
              {one && (one.skills.length > 0 ? <ul className="oz-kv">{one.skills.map((s, i) => <li key={i}><span>{s.name}</span><b>{copyText(SKILL_KIND[s.type] ?? s.type)} {s.power}</b></li>)}</ul> : none(<>还没有解锁的技能</>))}
              <p className="oz-goal"><b>{g.goal?.label ?? copyText('本周目标')}</b>{g.result && <em>{g.result}</em>}<span data-none={!g.goal || undefined}>{g.goal ? `「${g.goal.text}」` : f.mine ? <>周日会议上写一句下周目标，会出现在这里</> : <>这周还没有目标</>}</span></p>
            </>
          )}
          {tab === 'titles' && (book.length > 0 ? (
            <ul className="oz-kv" data-title-book>
              {book.slice(0, most).map((x) => (
                <li key={x.key} data-gone={x.retired || undefined}>
                  <span>{x.name}<small>{[copyFill('最近：{0}月{1}日那周', Number(x.last.slice(5, 7)), Number(x.last.slice(8, 10))), !!x.bestWeeks && x.bestWeeks > 1 && copyFill('最长连续 {0} 周', x.bestWeeks), x.retired && copyText('已停用')].filter(Boolean).join(' · ')}</small></span>
                  <b>×{x.count}</b>
                </li>
              ))}
              {book.length > most && <li><small>还有 {book.length - most} 种</small></li>}
            </ul>
          ) : none(view.ledger ? <>还没拿过称号。每周一的会议纪要里发，挂一周，这里记着拿过几次。</> : <>称号册还没拉到，稍后再看。</>))}
        </div>
        <p className="oz-since"><Mark inline name="calendar" size={11} /> 加入于 {member.createdAt.toLocaleDateString(dateLang(), small ? { year: 'numeric', month: 'numeric', day: 'numeric' } : { year: 'numeric', month: 'long', day: 'numeric' })}</p>
      </CardShell>
    </div>
  );
};
