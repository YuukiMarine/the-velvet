/**
 * 据点页最上面那张画：每个频道一处据点，成员都在画里，四块牌子就是下面四个分区的页签。
 *   蓝 —— P3R 的 TOWNMAP：港城俯瞰，圆图钉，左下压上来一块蓝色斜板写名字
 *   黄 —— P4R 的美食广场：成员围着大圆桌，棚子下挂着的、地上立着的木牌是页签，下面是地名和一条状态行
 *   红 —— P5R 的据点：左边一摞黑胶带是页签，栏杆前一排照片是人，右上倒数，右下「怪盗支持率」那条变成据点等级
 *   自定义 —— 等高线图
 * 画面随据点等级长大；满月团战那三晚换成影时间的颜色，天上升起月亮，中心换成首领（红频道是右上那块倒数牌）。
 * 点座位打开那个人的成员牌。常驻的动只有中心的脉冲和选中那块牌子的轻浮，有弹层盖着、移出视口、动效关掉时停。
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { MoonDot } from '@/components/trial/art';
import { P5R, roughQuad } from '@/components/p5r/kit';
import { Ransom } from '@/components/p5r/Ransom';
import { copyFill } from '@/i18n/source';
import { copyText, t, useCopyVersion } from '@/i18n/core';
import type { CopyKey } from '@/i18n/zh-CN';
import { Mark } from '@/ui/Mark';
import type { MarkName } from '@/ui/marks';
import { useAnyOverlayOpen } from '@/ui/overlayPause';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { displayCodename, meetingPending, meetingState, zonedDay } from '@/utils/orgLogic';
import { ORG_XP_MEETING, ORG_XP_OPS_PER_WEEK, ORG_XP_OP_BIG, ORG_XP_OP_SMALL, orgLevelOfView } from '@/utils/orgOps';
import { RAID_XP_PER_HITTER, myRaidOptions } from '@/utils/orgRaid';
import { orgLevelName } from '@/utils/orgTitles';
import { useMemberFace } from '../member';
import { OrgEmblem } from '../OrgEmblem';
import { useMinuteTick, useRaidNow } from '../useRaid';
import { ContourP0 } from './ContourP0';
import { CourtP4 } from './CourtP4';
import { StationP5 } from './StationP5';
import { TownP3 } from './TownP3';
import type { OrgMember, OrgView } from '@/types';
import '../org.css';

export type HideoutSection = 'roster' | 'board' | 'meeting' | 'ops';
export const SECTIONS: readonly HideoutSection[] = ['roster', 'board', 'meeting', 'ops'];
export const sectionName = (id: HideoutSection) => t(`org.tab.${id}` as CopyKey);
const ICON: Record<HideoutSection, MarkName> = { roster: 'person', board: 'memo', meeting: 'cup', ops: 'scope' };

type Skin = 'p3' | 'p4' | 'p5' | 'p0';
export const useSkin = (): Skin => { const c = useUiChannel(); return c === 'neutral' ? 'p0' : c; };
const vars = (o: Record<string, string | number>) => o as CSSProperties;
const no = (n: number) => String(n).padStart(2, '0');

type XY = readonly [number, number];
/** 七个座位：1 号在正上方，顺时针 */
const round = (x: number, y: number, rx: number, ry: number): XY[] => Array.from({ length: 7 }, (_, i) => { const a = ((-90 + (i * 360) / 7) * Math.PI) / 180; return [x + rx * Math.cos(a), y + ry * Math.sin(a)]; });
const LAY: Record<Skin, { h: number; hq: XY; seats: XY[]; tabs: XY[] }> = {
  p3: { h: 332, hq: [196, 157], seats: round(196, 184, 90, 76), tabs: [[46, 114], [298, 78], [46, 236], [318, 248]] },
  p4: { h: 312, hq: [195, 186], seats: round(195, 176, 92, 57), tabs: [[50, 94], [340, 94], [48, 226], [342, 226]] },
  p5: { h: 344, hq: [0, 0], seats: [[348, 140], [290, 136], [232, 142], [208, 205], [258, 210], [309, 205], [359, 209]], tabs: [[92, 116], [112, 158], [84, 201], [116, 244]] },
  p0: { h: 260, hq: [195, 130], seats: round(195, 130, 80, 50), tabs: [[62, 56], [328, 56], [62, 208], [328, 208]] },
};
const PIC = { p3: TownP3, p4: CourtP4, p5: StationP5, p0: ContourP0 };

/** 等级、团战：画和牌子都要用，页面算一次往下传 */
export interface BaseFacts { level: number; raid: { boss: string; left: number; defeated: boolean; dot: boolean; line: string } | null }
export const useBase = (view: OrgView | undefined): BaseFacts => {
  const tick = useMinuteTick(), { now, raid, state } = useRaidNow(view, tick);
  if (!view) return { level: 1, raid: null };
  const level = Math.max(1, Math.min(6, orgLevelOfView(view).level));
  if (now.phase !== 'open' || !raid || !state) return { level, raid: null };
  const opt = myRaidOptions(state, view.me.userId, now, view.members.length), left = state.left / raid.hpMax;
  return { level, raid: { boss: copyText(raid.boss.name), left, defeated: state.defeated, dot: opt.canStrike, line: state.defeated ? t('org.raid.won', { n: state.hitters.length }) : !now.night ? t('org.raid.wait') : opt.struckTonight ? t('org.raid.struck') : t('org.raid.go') } };
};

/** 底图。蓝频道的画铺在斜板的板面上（SlantBoard 的 bed），别的频道就在原地 */
export const BasePic = ({ level, raid }: BaseFacts) => {
  const skin = useSkin(), still = !useBoldness(), Pic = PIC[skin], h = LAY[skin].h;
  return (
    <div aria-hidden className={`oc-pic oc-${skin}`} data-still={still || undefined} data-raid={raid ? '' : undefined} data-level={level}>
      <svg viewBox={`0 0 390 ${h}`} style={vars({ '--h': h })}><Pic level={level} />{raid && <g className="oc-moon"><circle r="34" /><circle r="24" /><path d="M-9-8a5 5 0 1 0 .1 0ZM8 4a7 7 0 1 0 .1 0ZM4-15a3 3 0 1 0 .1 0Z" /></g>}</svg>
      {level >= 6 && <em className="oc-gold" />}
    </div>
  );
};

/** 代表牌或者头像；都没有就写代号的第一个字。人已经走了的，用当时留下的牌和代号 */
export const Face = ({ m, tarotId, name }: { m?: OrgMember; tarotId?: string; name?: string }) => {
  const { url } = useMemberFace(m, tarotId);
  return <span className="oc-face">{url ? <img src={url} alt="" draggable={false} loading="lazy" /> : <b>{Array.from(m ? displayCodename(m) : name ?? '')[0] ?? '?'}</b>}</span>;
};
/** 红频道的胶带：一块牌上半边白底黑字、半边黑底白字，斜着劈开 */
const Tape = ({ text }: { text: string }) => <span className="oc5-tape"><i /><b data-a="">{text}</b><b data-b="" aria-hidden>{text}</b></span>;

const raidSay = (r: NonNullable<BaseFacts['raid']>) => [copyFill('满月团战：「{0}」', r.boss), r.defeated ? copyText('已击退') : copyFill('还剩 {0}%', Math.round(r.left * 100)), r.dot && copyText('今晚你还没出手'), copyText('点了打开团战面板')].filter(Boolean).join('，');

interface BaseProps extends BaseFacts {
  view: OrgView; section: HideoutSection; onSection: (s: HideoutSection) => void; dots: Partial<Record<HideoutSection, boolean>>; blocked: Set<string>;
  onSeat: (m: OrgMember) => void; onRaid: () => void;
  /** 画下面的一条提醒（代表牌没选、撞了） */ hint?: { text: string; onTap: () => void };
}
export const Base = ({ view, section, onSection, dots, blocked, onSeat, onRaid, hint, level, raid }: BaseProps) => {
  useCopyVersion();
  const skin = useSkin(), lay = LAY[skin], still = !useBoldness(), covered = useAnyOverlayOpen();
  const box = useRef<HTMLElement>(null), [seen, setSeen] = useState(true);
  useEffect(() => {
    if (!box.current || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.05 });
    io.observe(box.current);
    return () => io.disconnect();
  }, []);
  const at = ([x, y]: XY, i = 0) => vars({ '--x': x, '--y': y, '--i': i });
  const [open, setOpen] = useState(false), plate = <Plate view={view} raid={raid} open={open} onOpen={() => setOpen((v) => !v)} onRaid={onRaid} onSection={onSection} />;
  return (
    <section ref={box} className={`oc oc-${skin}`} data-still={still || undefined} data-paused={still || covered || !seen || undefined} data-raid={raid ? '' : undefined}>
      <div className="oc-view">
        {skin !== 'p3' && <BasePic level={level} raid={raid} />}
        <div className="oc-stage" style={vars({ '--h': lay.h })}>
          {skin !== 'p5' && (raid
            ? <button type="button" className="oc-hq oc-boss" style={at(lay.hq)} aria-label={raidSay(raid)} onClick={onRaid}><i aria-hidden className="oc-loop" /><span><Mark name={raid.defeated ? 'check' : 'fullmoon'} size={24} /></span><em aria-hidden style={vars({ '--p': raid.left })} />{raid.dot && <u aria-hidden />}</button>
            : <span aria-hidden className="oc-hq" style={at(lay.hq)}><i className="oc-loop" /><span><OrgEmblem id={view.org.emblem} size={24} /></span></span>)}
          {view.members.map((m) => {
            const mine = m.id === view.me.id;
            return (
              <button key={m.id} type="button" className="oc-seat" style={at(lay.seats[(m.seat + 6) % 7], m.seat)} data-mine={mine || undefined} data-off={blocked.has(m.userId) || undefined} onClick={() => onSeat(m)} aria-label={`${no(m.seat)} 号 ${displayCodename(m)}${mine ? '（我）' : ''}${m.userId === view.org.leaderId ? '（队长）' : ''}：打开成员牌`}><Face m={m} /></button>
            );
          })}
          <div role="tablist" aria-label="据点分区" className="oc-tabs">
            {SECTIONS.map((id, i) => (
              <button key={id} type="button" role="tab" id={`org-tab-${id}`} aria-controls={`org-panel-${id}`} aria-selected={id === section} className="oc-tab" data-n={i} style={at(lay.tabs[i], i)} onClick={() => onSection(id)}>
                {skin === 'p5' ? <Tape text={sectionName(id)} /> : <span className={id === section ? 'oc-loop' : undefined}><span className="oc-pin"><Mark name={ICON[id]} size={20} /></span><b>{sectionName(id)}</b></span>}
                {dots[id] && <u aria-hidden />}
              </button>
            ))}
          </div>
          {skin === 'p5' && plate}
        </div>
      </div>
      {/* 红频道的铭牌印在画里，说明放到画下面去，别压在画上 */}
      {skin !== 'p5' ? plate : open && view.ledger && <LevelNote view={view} />}
      {raid && skin !== 'p5' && <Strip mark="fullmoon" dot={raid.dot} onTap={onRaid}><b>满月团战</b>「{raid.boss}」{!raid.defeated && <>还剩 {Math.round(raid.left * 100)}%，</>}{raid.line}</Strip>}
      {hint && <Strip mark="cards" dot onTap={hint.onTap}>{hint.text}</Strip>}
    </section>
  );
};

/** 画下面的一条提醒，点了去办（三作右上角那条「当前目标」） */
const Strip = ({ mark, dot, onTap, children }: { mark: MarkName; dot: boolean; onTap: () => void; children: ReactNode }) => (
  <button type="button" className="oc-strip" onClick={onTap}><i aria-hidden><Mark name={mark} size={18} /></i><span>{children}</span>{dot && <u aria-hidden />}</button>
);

/** 字太长就按宽度压小（u = 稿子上的像素） */
export const fit = (text: string, max: number, size: number, latin = 0.6): CSSProperties => {
  const em = Array.from(text).reduce((w, c) => w + (c.codePointAt(0)! > 0x2e7f ? 1 : latin), 0);
  return { fontSize: `calc(var(--u) * ${Math.min(size, max / Math.max(1, em)).toFixed(2)})` };
};

/** 组织名、口号、几个人、据点等级。等级那块点开说明经验怎么来；经验流水没拉到就不写等级 */
/** 点开等级之后的那块说明 */
const LevelNote = ({ view }: { view: BaseProps['view'] }) => {
  const lv = orgLevelOfView(view);
  return (
    <div id="org-level" className="oc-more">
      <p><b>{lv.next ? `${lv.xp} / ${lv.next}` : lv.xp}</b>{lv.next ? <>离 Lv.{lv.level + 1} 还差 {lv.next - lv.xp}</> : <>已经满级</>}<b>×{lv.mult.toFixed(1)}</b><>同调威力</></p>
      <ul>
        <li>周日会议上每个写了下周目标的人 +{ORG_XP_MEETING}</li>
        <li>每个达成的目标或作战，每个参与者 +{ORG_XP_OP_SMALL}（作战 +{ORG_XP_OP_BIG}），每周最多算 {ORG_XP_OPS_PER_WEEK} 个</li>
        <li>满月团战击退暗影，每个出过手的人 +{RAID_XP_PER_HITTER}</li>
        <li>等级越高，队友同调走的面具在战场上越强（Lv.6 ×1.5），画里的据点也会一点点长起来。</li>
      </ul>
    </div>
  );
};

const Plate = ({ view, raid, open, onOpen, onRaid, onSection }: Pick<BaseProps, 'view' | 'raid' | 'onRaid' | 'onSection'> & { open: boolean; onOpen: () => void }) => {
  const skin = useSkin(), { org, members, me } = view;
  const lv = view.ledger ? orgLevelOfView(view) : null, name = lv ? orgLevelName(org.custom, lv.level) : '', left = lv?.next ? lv.next - lv.xp : 0;
  const p = lv?.next ? Math.max(0, Math.min(1, (lv.xp - lv.floor) / (lv.next - lv.floor))) : 1;
  const facts = <p className="oc-facts"><span>{t('org.people', { n: members.length })}</span><span data-hot={org.leaderId === me.userId || undefined}>{org.leaderId === me.userId ? t('org.leader') : t('org.seat', { no: no(me.seat) })}</span>{meetingState(new Date(), org.tz).open && <button type="button" onClick={() => onSection('meeting')} data-done={!meetingPending(view) || undefined}>{t('org.day')}</button>}</p>;
  const lvKey = (children: ReactNode) => lv && (
    <button type="button" className="oc-lv" aria-expanded={open} aria-controls="org-level" onClick={onOpen} aria-label={`据点 Lv.${lv.level} ${name}，${lv.next ? `离 Lv.${lv.level + 1} 还差 ${left}` : '已经满级'}，同调威力 ×${lv.mult.toFixed(1)}`} style={vars({ '--p': p })}>{children}</button>
  );
  const more = lv && open && <LevelNote view={view} />;

  if (skin === 'p5') {
    const wd = zonedDay(new Date(), org.tz).weekday, on = meetingState(new Date(), org.tz).open, days = 7 - wd;
    const goal = me.goal && !on ? me.goal : '';
    const [small, big, tile, line, tap] = raid
      ? [t('org.raid'), raid.boss, `${Math.round(raid.left * 100)}%`, raid.line, onRaid]
      : on ? [t('org.day'), t('org.day.now'), '!', meetingPending(view) ? t('org.day.write') : t('org.day.done'), () => onSection('meeting')]
        : [t('org.until'), t('org.until.what'), String(days), goal || t('org.until.none'), () => onSection('meeting')];
    return (
      <>
        <div className="oc5-name"><h2 style={fit(org.name, 158, 25)}><span>{org.name}</span></h2>{org.motto && <p data-two={Array.from(org.motto).length > 16 || undefined} style={Array.from(org.motto).length > 16 ? undefined : fit(org.motto, 168, 13)}><span>{org.motto}</span></p>}</div>
        <button type="button" className="oc5-days" onClick={tap} data-raid={raid ? '' : undefined} aria-label={raid ? raidSay(raid) : undefined}>
          <i aria-hidden /><small>{small}</small><b style={fit(big, 76, 19)}>{big}</b><em style={fit(tile, 36, 34, tile.length > 1 ? 0.86 : 0.62)}>{tile}</em><span><b>{line}</b></span>{raid?.dot && <u aria-hidden />}
        </button>
        <div className="oc5-site">
          <svg aria-hidden viewBox="0 0 216 86" preserveAspectRatio="none"><path d="M20 10 214 0 216 86 0 78Z" /></svg>
          <span aria-hidden className="oc5-q"><OrgEmblem id={org.emblem} size={24} /></span>
          <Ransom text={t('org.word')} seed="hideout" even className="oc5-word" />
          {facts}
          {lvKey(<><i aria-hidden className="oc5-bar" /><small>Lv{lv?.level}</small><b data-max={!lv?.next || undefined}>{lv?.next ? Math.round(p * 100) : 'MAX'}{lv?.next && <em>%</em>}</b><span>{lv?.next ? copyFill('{0}，离 Lv.{1} 还差 {2}', name, lv.level + 1, left) : copyFill('{0}，已经满级', name)}</span></>)}
        </div>
      </>
    );
  }
  if (skin === 'p4') {
    return (
      <div className="oc4-plate">
        <h2 style={fit(org.name, 300, 34)}><span>{org.name}</span></h2>
        <div className="oc4-row">
          {lv ? lvKey(<><small>Lv</small><b>{lv.level}</b><span><em style={fit(name, 130, 19)}>{name}</em><i aria-hidden /><small>{lv.next ? `${lv.xp} / ${lv.next}` : 'MAX'}</small></span></>) : <i aria-hidden className="oc4-nolv" />}
          {facts}
        </div>
        {org.motto && <p className="oc4-motto">{org.motto}</p>}
        {more}
      </div>
    );
  }
  if (skin === 'p3') {
    return (
      <div className="oc3-plate" data-open={open || undefined}>
        <i aria-hidden /><em aria-hidden>{t('org.word')}</em>
        <h2 style={fit(org.name, 232, 28)}>{org.name}</h2>
        {org.motto && <p className="oc3-motto">{org.motto}</p>}
        {facts}
        {lvKey(<><span><small>Lv</small><b>{lv?.level}</b></span><MoonDot f={p} size={46} on="var(--oc-moon1)" off="var(--oc-moon0)" /><em>{name}</em><small>{lv?.next ? <>NEXT <b>{left}</b></> : 'MAX'}</small></>)}
        {more}
      </div>
    );
  }
  return (
    <div className="oc0-plate">
      <span aria-hidden className="oc0-mark"><OrgEmblem id={org.emblem} size={24} /></span>
      <h2>{org.name}</h2>{org.motto && <p className="oc0-motto">{org.motto}</p>}
      {facts}
      {lvKey(<><b>Lv.{lv?.level} {name}</b><i aria-hidden /><small>{lv?.next ? `${lv.xp} / ${lv.next}` : 'MAX'}</small></>)}
      {more}
    </div>
  );
};

/** 没登录、还没有组织、还在找：画照样在，人还没来 */
export const BaseEmpty = ({ title, text, children }: { title: ReactNode; text?: ReactNode; children?: ReactNode }) => {
  const skin = useSkin(), still = !useBoldness();
  return (
    <section className={`oc oc-${skin} oc-none`} data-still={still || undefined} data-paused={still || undefined}>
      <div className="oc-view">{skin !== 'p3' && <BasePic level={1} raid={null} />}<div className="oc-stage" style={vars({ '--h': LAY[skin].h })} /></div>
      <div className="oc-say" style={skin === 'p5' ? { clipPath: roughQuad(3.4, 5), background: P5R.paper } : undefined}><h2>{title}</h2>{text && <p>{text}</p>}{children && <div>{children}</div>}</div>
    </section>
  );
};
