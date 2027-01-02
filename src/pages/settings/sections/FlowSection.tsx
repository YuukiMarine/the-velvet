/**
 * 排版和手势（第 51 批 d）：首页放哪几块、菜单先后、转盘、中间的键、快慢、左右划、流程、小卡片。
 *
 * 写进 settings.flow，和主题包的 flow 一个写法；自己排过的哪一项，就不再听包的那一项。
 * 每一项右上角写着现在听谁的，随时能换回去。
 */
import { useState } from 'react';
import type { ReactNode } from 'react';
import { CardSheet } from '@/components/flow/CardSheet';
import { RoutineSheet } from '@/components/flow/RoutineSheet';
import { SortList, type SortItem } from '@/components/flow/SortList';
import { PLAIN_HOME, setMyFlow, useFlow } from '@/flow';
import { actName, actOpen, pageName, pageOpen } from '@/flow/acts';
import { arrangeMenu, wheelIds, type WheelId } from '@/flow/arrange';
import { blockName, blockNote, menuName, soundFromName, soundName, swipeName } from '@/flow/names';
import { PRESETS, PresetArt, presetOf } from '@/flow/presets';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { useAppStore } from '@/store';
import { ACTS, FLOW_PAGES, HOME_BLOCKS, MENU_ITEMS, MENU_KEEP, SOUND_FROM, SOUND_SLOTS, SWIPES } from '@/themepack/contract';
import type { Act, Celebrate, FlowPage, Haptics, HomeBlock, MenuItem, PackCard, PackFlow, Routine, SoundFrom, Swipe } from '@/themepack/contract';
import { useWornPack } from '@/themepack/runtime';
import { resolveBottomNav } from '@/utils/bottomNav';
import { playSoundKind, triggerLightHaptic } from '@/utils/feedback';
import { Btn, Card, LinkValue, Pick, PickGrid, Row, Say, Segmented, Select } from '../kit';
import { useSettingsNav } from '../nav';

/** 现在听谁的；自己排过的给一个换回去的键 */
const useWho = () => {
  const { from } = useFlow(), pack = useWornPack();
  const who = (key: keyof PackFlow): string | undefined => (from[key] === 'mine' ? copyText('自己排的') : from[key] === 'pack' && pack ? copyFill('照「{0}」的', pack.name) : undefined);
  const back = (key: keyof PackFlow): ReactNode => from[key] === 'mine' && (
    <Btn small tone="soft" testId={`flow-back-${key}`} onClick={() => void setMyFlow({ [key]: undefined })}>{pack?.flow?.[key] !== undefined ? copyFill('换回「{0}」的', pack.name) : '换回原来的'}</Btn>
  );
  return { who, back };
};

export const HomeCard = ({ index }: { index?: number }) => {
  const flow = useFlow(), { who, back } = useWho(), list = flow.home ?? PLAIN_HOME;
  const face = (id: string): Pick<SortItem, 'label' | 'note'> | null => {
    if (id.startsWith('card.')) { const c = flow.cards.find((x) => x.id === id.slice(5)); return c ? { label: c.title ?? copyText('小卡片'), note: copyText('自己拼的') } : null; }
    return id in HOME_BLOCKS ? { label: blockName(id as HomeBlock), note: blockNote(id as HomeBlock) } : null;
  };
  const all = [...list, ...[...Object.keys(HOME_BLOCKS), ...flow.cards.map((c) => `card.${c.id}`)].filter((x) => !list.includes(x))];
  const items = all.flatMap((id): SortItem[] => { const f = face(id); return f ? [{ id, ...f, on: list.includes(id) }] : []; });
  return (
    <Card title="首页放哪几块" meta={who('home')} index={index}>
      <Row id="flowPreset"><PickGrid cols={4} label="现成的排法">{PRESETS.map((p) => <Pick key={p.id} on={presetOf(flow.home) === p.id} onPick={() => { triggerLightHaptic(); void p.use(flow); }} label={copyText(p.name)} art={<PresetArt id={p.id} />} testId={`flow-preset-${p.id}`} />)}</PickGrid></Row>
      <Row id="flowHome"><SortList label="首页放哪几块" items={items} onChange={(ids) => void setMyFlow({ home: ids.length ? ids : ['greet'] })} /></Row>
      {back('home') && <Row>{back('home')}</Row>}
    </Card>
  );
};

export const MenuCard = ({ index }: { index?: number }) => {
  const flow = useFlow(), { who, back } = useWho(), settings = useAppStore((s) => s.settings);
  const open = (Object.keys(MENU_ITEMS) as MenuItem[]).filter((k) => !(k === 'battle' || k === 'ledger' || k === 'trial') || pageOpen(k, settings));
  const shown = arrangeMenu(open.map((key) => ({ key })), flow).map((x) => x.key), items = [...shown, ...open.filter((k) => !shown.includes(k))].map((id): SortItem => ({ id, label: menuName(id), on: shown.includes(id), fixed: MENU_KEEP.includes(id) }));
  const save = (ids: string[], off: string[]) => void setMyFlow({ menu: ids as MenuItem[], hide: off.filter((x) => !MENU_KEEP.includes(x as MenuItem)) as MenuItem[] });
  return (
    <Card title="菜单的先后" meta={who('menu') ?? who('hide')} info="关掉的只是不在菜单、转盘和「今日仪式」里出现，功能和数据都在，随时能打开。" index={index}>
      <Row id="flowMenu"><SortList label="菜单的先后" items={items} onChange={save} /></Row>
      {(back('menu') || back('hide')) && <Row><Btn small tone="soft" onClick={() => void setMyFlow({ menu: undefined, hide: undefined })}>换回去</Btn></Row>}
    </Card>
  );
};

const WHEEL: WheelId[] = ['astrology', 'activities', 'todos', 'cooperation', 'ledger', 'achievements', 'settings', 'menu', 'statistics', 'trial', 'battle', 'actions', 'dashboard', 'assistant'];
const actList = (settings: Parameters<typeof actOpen>[1]): { make: Act[]; go: Act[] } => ({
  make: (Object.keys(ACTS) as Act[]).filter((a) => actOpen(a, settings)),
  go: (Object.keys(FLOW_PAGES) as FlowPage[]).filter((p) => pageOpen(p, settings)).map((p) => `go.${p}` as Act),
});
/** 挑「按一下做什么」 */
export const ActSelect = ({ value, onChange, label, skip = [] }: { value: Act; onChange: (a: Act) => void; label: string; skip?: readonly Act[] }) => {
  const settings = useAppStore((s) => s.settings), { make, go } = actList(settings);
  return (
    <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value as Act)}>
      <optgroup label="做一件事">{make.filter((a) => !skip.includes(a)).map((a) => <option key={a} value={a}>{actName(a)}</option>)}</optgroup>
      <optgroup label="去一页">{go.map((a) => <option key={a} value={a}>{actName(a)}</option>)}</optgroup>
    </Select>
  );
};

export const WayCard = ({ index }: { index?: number }) => {
  const flow = useFlow(), { who, back } = useWho(), settings = useAppStore((s) => s.settings), nav = useSettingsNav(), [wheel, setWheel] = useState(false);
  const now = wheelIds({ wheel: flow.wheel, hide: flow.hide, open: (p) => pageOpen(p, settings), menuOnBar: resolveBottomNav(settings).includes('menu'), assistantAway: flow.center !== 'assistant' });
  const name = (id: WheelId) => (id === 'assistant' ? copyText('助手') : pageName(id));
  const items = [...now, ...WHEEL.filter((x) => !now.includes(x) && (x === 'assistant' || pageOpen(x, settings)))].map((id): SortItem => ({ id, label: name(id), on: now.includes(id), full: now.length >= 7 }));
  return (
    <Card title="去哪儿" index={index}>
      <Row id="flowStart" label="打开先到哪页" desc={who('start')}
        control={<Select aria-label="打开先到哪页" value={flow.start} onChange={(e) => void setMyFlow({ start: e.target.value as FlowPage })}>{(Object.keys(FLOW_PAGES) as FlowPage[]).filter((p) => pageOpen(p, settings)).map((p) => <option key={p} value={p}>{pageName(p)}</option>)}</Select>} />
      <Row id="flowCenter" label="中间的键点一下" info="换成别的以后，助手在转盘上：按住中间的键就看得到。" desc={who('center')} control={<ActSelect label="中间的键点一下" value={flow.center} onChange={(a) => void setMyFlow({ center: a })} />} />
      <Row id="flowWheel" label="转盘上的七格" desc={who('wheel')} control={<LinkValue>{wheel ? '收起' : '换几格'}</LinkValue>} onClick={() => setWheel(!wheel)} open={wheel}>
        <Say>按住底部中间的键，转盘就出来。一共七格，想换上新的，先关掉一格。</Say>
        <SortList label="转盘上的七格" items={items} onChange={(ids) => void setMyFlow({ wheel: ids as WheelId[] })} />
        {back('wheel')}
      </Row>
      <Row id="flowNav" label="底部栏" desc={who('nav')} onClick={() => nav.open('display', { row: 'bottomNav' })} control={<LinkValue>去换</LinkValue>} />
    </Card>
  );
};

/** 快慢给四档；包里写的别的数，落在最近的那档上 */
const PACE = [{ v: 1.3, label: '慢一点' }, { v: 1, label: '原来' }, { v: 0.6, label: '快一点' }, { v: 0, label: '点了就到' }] as const;
const nearest = (p: number) => PACE.reduce((a, b) => (Math.abs(b.v - p) < Math.abs(a.v - p) ? b : a));
export const FeelCard = ({ index }: { index?: number }) => {
  const flow = useFlow(), { who } = useWho(), [loud, setLoud] = useState(false);
  const swipe = (side: 'left' | 'right') => (e: { target: { value: string } }) => void setMyFlow({ swipe: { ...flow.swipe, [side]: e.target.value as Swipe } });
  const sides = (side: 'left' | 'right', label: string) => <Select aria-label={label} value={flow.swipe[side]} onChange={swipe(side)}>{(Object.keys(SWIPES) as Swipe[]).map((s) => <option key={s} value={s}>{swipeName(s)}</option>)}</Select>;
  return (
    <Card title="手感和手势" index={index}>
      <Row id="flowPace" label="换页和弹窗" desc={who('pace')}><Segmented ariaLabel="换页和弹窗多快" size="sm" value={String(nearest(flow.pace).v)} onChange={(v) => void setMyFlow({ pace: Number(v) })} options={PACE.map((p) => ({ value: String(p.v), label: copyText(p.label) }))} /></Row>
      <Row id="flowCelebrate" label="做完以后的庆祝" desc={who('celebrate')}><Segmented<Celebrate> ariaLabel="做完以后的庆祝" size="sm" value={flow.celebrate} onChange={(v) => void setMyFlow({ celebrate: v })} options={[{ value: 'full', label: '整屏' }, { value: 'small', label: '只出一小条' }]} /></Row>
      <Row id="flowHaptics" label="震动" desc={who('haptics')}><Segmented<Haptics> ariaLabel="震动" size="sm" value={flow.haptics} onChange={(v) => { void setMyFlow({ haptics: v }).then(() => triggerLightHaptic()); }} options={[{ value: 'normal', label: '轻一点' }, { value: 'strong', label: '重一点' }, { value: 'off', label: '不震' }]} /></Row>
      <Row id="flowSounds" label="每件事响什么声" desc={who('sounds')} control={<LinkValue>{loud ? '收起' : '四种'}</LinkValue>} onClick={() => setLoud(!loud)} open={loud}>
        {SOUND_SLOTS.map((k) => (
          <label key={k} className="flow-line"><span>{soundName(k)}</span>
            <Select aria-label={soundName(k)} value={flow.sounds[k] ?? ''} onChange={(e) => { const v = e.target.value as SoundFrom | ''; const next = { ...flow.sounds }; if (v) next[k] = v; else delete next[k]; void setMyFlow({ sounds: Object.keys(next).length ? next : undefined }).then(() => playSoundKind(k)); }}>
              <option value="">跟着主题</option>{(Object.keys(SOUND_FROM) as SoundFrom[]).map((f) => <option key={f} value={f}>{soundFromName(f)}</option>)}
            </Select>
          </label>
        ))}
      </Row>
      <Row id="flowSwipeLeft" label="任务往左划" desc={who('swipe')} control={sides('left', '任务往左划')} />
      <Row id="flowSwipeRight" label="任务往右划" control={sides('right', '任务往右划')} />
    </Card>
  );
};

/** 新加的那一块，首页上没有就摆进去：流程跟在问候后面，卡片放在人格星象前面 */
const withBlock = (home: readonly string[], id: string): string[] => {
  if (home.includes(id)) return [...home];
  const at = id === 'routine' ? home.indexOf('greet') + 1 : home.indexOf('growth') < 0 ? home.length : home.indexOf('growth');
  return [...home.slice(0, at), id, ...home.slice(at)];
};
export const RoutineCard = ({ index }: { index?: number }) => {
  const flow = useFlow(), { who } = useWho(), [edit, setEdit] = useState<Routine | 'new' | null>(null);
  const save = (r: Routine) => { const has = flow.routines.some((x) => x.id === r.id); void setMyFlow({ routines: has ? flow.routines.map((x) => (x.id === r.id ? r : x)) : [...flow.routines, r], ...(has ? {} : { home: withBlock(flow.home ?? PLAIN_HOME, 'routine') }) }); setEdit(null); };
  const drop = (id: string) => { const rest = flow.routines.filter((x) => x.id !== id); void setMyFlow({ routines: rest.length ? rest : undefined }); setEdit(null); };
  return (
    <Card title="流程" meta={who('routines')} info="比如早上先抽牌再看任务，睡前写一句话。到了时间首页才出来那几步，做没做 App 自己看。" index={index}>
      {flow.routines.map((r) => <Row key={r.id} label={r.name} desc={`${r.from} – ${r.to}`} control={<LinkValue>{copyFill('{0} 步', r.steps.length)}</LinkValue>} onClick={() => setEdit(r)} />)}
      <Row id="flowRoutines">{!flow.routines.length && <Say>还没有。加一份，到了时间首页就出来那几步。</Say>}<div className="cg-acts"><Btn small tone="soft" disabled={flow.routines.length >= 4} testId="routine-add" onClick={() => setEdit('new')}>加一份流程</Btn></div></Row>
      <RoutineSheet routine={edit} taken={flow.routines.map((r) => r.id)} onClose={() => setEdit(null)} onSave={save} onDrop={drop} />
    </Card>
  );
};
export const CardsCard = ({ index }: { index?: number }) => {
  const flow = useFlow(), { who } = useWho(), mine = useAppStore((s) => s.settings.flow?.cards), own = mine ?? [], [edit, setEdit] = useState<PackCard | 'new' | null>(null);
  const save = (c: PackCard) => { const has = own.some((x) => x.id === c.id), known = flow.cards.some((x) => x.id === c.id); void setMyFlow({ cards: has ? own.map((x) => (x.id === c.id ? c : x)) : [...own, c], ...(known ? {} : { home: withBlock(flow.home ?? PLAIN_HOME, `card.${c.id}`) }) }); setEdit(null); };
  const drop = (id: string) => { const rest = own.filter((x) => x.id !== id), home = flow.home?.filter((x) => x !== `card.${id}`); void setMyFlow({ cards: rest.length ? rest : undefined, ...(home ? { home: home.length ? home : undefined } : {}) }); setEdit(null); };
  return (
    <Card title="小卡片" meta={who('cards')} info="用文字、数字、进度条、按钮拼一张，放在首页。数字是现成的那些，自己会跟着变。" index={index}>
      {flow.cards.map((c) => <Row key={c.id} label={c.title ?? copyText('小卡片')} desc={own.some((x) => x.id === c.id) ? undefined : who('cards')} control={<LinkValue>{copyFill('{0} 行', c.rows.length)}</LinkValue>} onClick={() => setEdit(c)} />)}
      <Row id="flowCards">{!flow.cards.length && <Say>还没有。拼一张放到首页上，比如今天还剩几件、预算还剩多少。</Say>}<Btn small tone="soft" disabled={own.length >= 8} testId="card-add" onClick={() => setEdit('new')}>拼一张</Btn></Row>
      <CardSheet card={edit} taken={flow.cards.map((c) => c.id)} own={edit !== null && edit !== 'new' && own.some((x) => x.id === edit.id)} onClose={() => setEdit(null)} onSave={save} onDrop={drop} />
    </Card>
  );
};

export const FlowSection = () => <><HomeCard index={0} /><RoutineCard index={1} /><CardsCard index={2} /><FeelCard index={3} /><WayCard index={4} /><MenuCard index={5} /></>;
