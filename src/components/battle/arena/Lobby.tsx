/**
 * 「进入战场」：人在塔门口的一屏。上面是场景，左下角地名和楼层、小地图，右上角这一层要打谁，右下角自己的血；
 * 底下一张选单，第一条就是今晚要做的那件事。摆法照三作的迷宫画面：
 *   p3  藏蓝地名条压着斜体大楼层号、圆形小地图；选单是 SELECT MAP 那张藏蓝表，选中的一整条白
 *   p4  柠檬黄胶囊地名、黑底小地图、✦ 目标条，整块套在显像管里；选单是黑胶囊压红边
 *   p5  歪着的黑底白框地名条，黑地图描白边；选单是一条比一条往右错的黑纸片
 * 这里只管画，什么时候能进塔、点了去哪，全由 BattleArena 决定。
 */
import type { CSSProperties, ReactNode } from 'react';
import { CatBust } from '@/components/cheer/CatBust';
import { fitPx } from '@/components/cheer/fit';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { bossHpPct, weakHidden } from '@/components/battle/RouteMap';
import { CatFighter } from '@/components/battle/stage/CatFighter';
import { IconMask } from '@/components/battle/warKit';
import { absoluteFloor } from '@/battle/tower';
import { useT } from '@/i18n/core';
import type { AttributeId, Shadow, TowerStratum } from '@/types';
import type { UIChannel } from '@/ui/channel';
import type { MarkName } from '@/ui/marks';
import { Mark } from '@/ui/Mark';
import { boardProps, useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { Scene } from './Scene';
import './lobby.css';

export interface LobbyMe { name: string; level: number; mask?: { id: AttributeId; name: string }; hp: number; hpMax: number; sp: number }
/** 场景底下的一条话：还没召唤、今晚打完了、满月了…… onClose = 点一下收掉 */
export interface LobbyNote { id: string; title: ReactNode; body?: ReactNode; mark: MarkName; tone?: 'moon' | 'hot'; onClose?: () => void; attrs?: Record<`data-${string}`, string> }
export interface LobbyRow { id: string; label: ReactNode; /** 右边那格：数量或一小句 */ note?: ReactNode; onTap: () => void }
export interface LobbyMain { label: ReactNode; sub?: ReactNode; onTap: () => void; disabled?: boolean }

const skinOf = (channel: UIChannel) => `ly ly${channel === 'neutral' ? '0' : channel[1]}`;
const Digits = ({ n }: { n: number }) => { const s = String(Math.max(0, Math.round(n))); return <b className="ly-dg">{s.length < 3 && <s aria-hidden>{'0'.repeat(3 - s.length)}</s>}{s}</b>; };
const Bar = ({ v, max }: { v: number; max: number }) => <span className="ly-bar"><i style={{ transform: `scaleX(${Math.max(0, Math.min(1, v / Math.max(1, max)))})` }} /></span>;

/** 真实的路线：我这层往下一层、往上两层。走过的亮着，还没去的只留影子 */
const MiniMap = ({ s }: { s: TowerStratum }) => {
  const cur = s.nodes.find((n) => n.id === s.currentNodeId), cf = cur?.floor ?? 0, lo = Math.max(0, Math.min(cf - 1, s.floors - 3));
  const x = (lane: number) => 24 + lane * 26, y = (f: number) => 87 - (f - lo) * 24;
  const rooms = s.nodes.filter((n) => n.floor >= lo && n.floor <= lo + 3), seen = new Map(rooms.map((n) => [n.id, n]));
  const way = (ax: number, af: number, bx: number, bf: number) => `M${x(ax)} ${y(af)}V${(y(af) + y(bf)) / 2}H${x(bx)}V${y(bf)}`;
  const box = (lane: number, f: number) => `M${x(lane) - 6} ${y(f) - 5}h12v10h-12Z`;
  const cells = { on: '', off: '' }, ways = { on: '', off: '' };
  for (const n of rooms) {
    cells[n.cleared || n.id === cur?.id ? 'on' : 'off'] += box(n.lane, n.floor);
    for (const to of n.edges) { const nx = seen.get(to); if (nx) ways[n.cleared && nx.cleared ? 'on' : 'off'] += way(n.lane, n.floor, nx.lane, nx.floor); }
    if (n.floor === 1 && lo === 0) ways[n.cleared ? 'on' : 'off'] += way(1, 0, n.lane, 1);
  }
  if (lo === 0) cells.on += box(1, 0);
  const at = cur ? [x(cur.lane), y(cur.floor)] : [x(1), y(0)], boss = rooms.find((n) => n.type === 'boss');
  return (
    <svg aria-hidden className="ly-map" viewBox="0 0 100 100">
      <path className="ly-m0" d={cells.off + cells.on + ways.off + ways.on} />
      <path className="ly-m1" d={cells.off + ways.off} /><path className="ly-m2" d={cells.on + ways.on} />
      <path d={cells.off} fill="var(--ly-m1)" /><path d={cells.on} fill="var(--ly-m2)" />
      {boss && <path className="ly-mb" d={`M${x(boss.lane)} ${y(boss.floor) - 8}l8 8-8 8-8-8Z`} />}
      <path className="ly-mh" d={`M${at[0]} ${at[1] - 7}l6 12-6-3.500-6 3.500Z`} />
    </svg>
  );
};

interface MenuProps { notes: LobbyNote[]; main: LobbyMain | null; /** 主按钮底下的一行小字 */ hint?: ReactNode; rows: LobbyRow[] }
const Menu = ({ notes, main, hint, rows, where }: MenuProps & { where?: boolean }) => {
  const t = useT();
  return (
    <div className="ly-menu">
      {where && <h2><svg aria-hidden viewBox="0 0 42 56"><path fillRule="evenodd" d="M21 56C11 41 0 33 0 20.500a21 20.500 0 0 1 42 0C42 33 31 41 21 56Zm0-26a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z" /></svg><b>{t('battle.where')}</b><small>今晚去哪里？</small></h2>}
      {notes.map((n) => {
        const body = <><Mark name={n.mark} size={24} /><span><b>{n.title}</b>{n.body && <small>{n.body}</small>}</span>{n.onClose && <Mark name="cross" size={12} />}</>;
        return n.onClose ? <button key={n.id} type="button" className="ly-note" data-tone={n.tone} {...n.attrs} onClick={n.onClose}>{body}</button> : <div key={n.id} className="ly-note" data-tone={n.tone} {...n.attrs}>{body}</div>;
      })}
      {main && <button type="button" className="ly-go w-full rounded-xl bg-primary py-3 font-bold text-white" disabled={main.disabled} onClick={main.onTap}><span>{main.label}</span>{main.sub && <small>{main.sub}</small>}</button>}
      {hint && <p className="ly-hint">{hint}</p>}
      {rows.length > 0 && <ul>{rows.map((r, i) => <li key={r.id} style={{ '--i': i } as CSSProperties}><button type="button" className="ly-row" onClick={r.onTap}><b>{r.label}</b>{r.note !== undefined && <small>{r.note}</small>}</button></li>)}</ul>}
      {where && <span aria-hidden className="ly-foot">{t('battle.town')}</span>}
    </div>
  );
};
/** 只要底下那张选单、不要场景（还没有 Persona 的 Persona 页） */
export const LobbyMenu = (props: MenuProps) => {
  const channel = useUiChannel(), bold = useBoldness();
  return <div {...boardProps(channel, 'vf-page')}><div className={skinOf(channel)} data-still={!bold || undefined}><Menu {...props} /></div></div>;
};

export const Lobby = ({ me, stratum, shadow, attrNames, notes, main, hint, rows }: {
  me: LobbyMe; stratum: TowerStratum | null; shadow: Shadow | null; attrNames: Record<AttributeId, string>;
} & MenuProps) => {
  const t = useT(), channel = useUiChannel(), bold = useBoldness(), look = channel === 'neutral' ? null : channel;
  const floor = stratum?.nodes.find((n) => n.id === stratum.currentNodeId)?.floor ?? 0, hp = shadow ? shadow.currentHp + (shadow.currentHp2 ?? 0) : 0, hpMax = shadow ? shadow.maxHp + (shadow.maxHp2 ?? 0) : 0;
  const dark = !!stratum && !!shadow && weakHidden(stratum, shadow.affixes);
  return (
    <div {...boardProps(channel, 'vf-page')}>
      <div className={skinOf(channel)} data-still={!bold || undefined}>
        <div className="ly-scene">
          <Scene skin={channel} climbed={stratum ? floor / Math.max(1, stratum.floors) : 0} />
          {channel === 'p3' && stratum && <span aria-hidden className="ly-word">{t('battle.tower')}</span>}
          {look && <CatFighter look={look} className="ly-cat" />}
          {stratum && shadow && (
            <div className="ly-goal">
              <p><i aria-hidden /><b>{shadow.name}</b></p>
              <div><span>弱点 {dark ? '???' : <><P5AttrGlyph id={shadow.weakAttribute} size={14} color="currentColor" />{attrNames[shadow.weakAttribute]}</>}</span><span className="ly-hp" role="img" aria-label={`它还剩 ${bossHpPct(shadow) ?? 0}% 血`}><Bar v={hp} max={hpMax} /><small>{hp}/{hpMax}</small></span></div>
            </div>
          )}
          {stratum && <MiniMap s={stratum} />}
          {stratum && (
            <p className="ly-plate" data-long={fitPx(stratum.name, 90, 18) < 18 || undefined} style={{ '--n': fitPx(stratum.name, 126, 18) / 18 } as CSSProperties}>
              <span><small>第 {stratum.level} 区层{stratum.deepenCount > 0 && <em>异变×{stratum.deepenCount}</em>}</small><b>{stratum.name}</b></span>
              <strong><b>{absoluteFloor(stratum, floor)}</b>F<small> / {absoluteFloor(stratum, stratum.floors)}F</small></strong>
            </p>
          )}
          <div className="ly-me">
            <p className="ly-who"><b>{me.name}</b><small>Lv <b>{me.level}</b></small></p>
            <span className="ly-face">{look ? <CatBust look={look} viewBox="66 -14 260 236" preserveAspectRatio="xMidYMid slice" /> : <IconMask size={22} />}</span>
            <div className="ly-st"><p><small>HP</small><Digits n={me.hp} /><Bar v={me.hp} max={me.hpMax} /></p><p data-k="sp"><small>SP</small><Digits n={me.sp} /><Bar v={me.sp > 0 ? 1 : 0} max={1} /></p></div>
            {me.mask && <p className="ly-mask"><P5AttrGlyph id={me.mask.id} size={13} color="currentColor" />{me.mask.name}</p>}
          </div>
        </div>

        <Menu notes={notes} main={main} hint={hint} rows={rows} where={channel === 'p3'} />
      </div>
    </div>
  );
};
