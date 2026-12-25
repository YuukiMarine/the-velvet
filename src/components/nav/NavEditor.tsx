/**
 * 换底部栏（第 38 批 j 做的是「先点一格、再点一个词」，第 38 批 ee 重做成拖上去就换）。
 *
 * 上面照真底栏的样子画一条，下面是没放上去的入口。两种换法：
 *   拖：按住下面的拖到要换的那格，松手就换；栏上的两格也能互相拖着对调，拖到下面某个上也行。
 *   点：点一下拿起来，再点要换的那格。键盘、读屏走的也是这条路。
 * 首页和助手不动。改完立刻生效，真底栏跟着变。放置的规则在 utils/bottomNav 的 assignNavSlot。
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { CatSilhouetteIcon, NavEntryIcon, NavHomeIcon } from '@/components/Navigation';
import { LkHint, cx } from '@/components/ledger/ui/parts';
import { useAppStore } from '@/store';
import { NAV_DEFAULT, NAV_ENTRIES, assignNavSlot, isDefaultBottomNav, navEntry, navEntryAvailable, resolveBottomNav, type NavEntryId } from '@/utils/bottomNav';
import { useBoldness } from '@/utils/boldness';
import { triggerLightHaptic, triggerNavFeedback } from '@/utils/feedback';
import { springSnappy } from '@/utils/motion';
import { type LiftPoint, useLift } from './useLift';
import './nav-editor.css';

/** 拿在手里的：下面的一个，或者栏上的第几格 */
interface Held { id: NavEntryId; slot: number | null }
/** 松手会发生什么：把 id 放进第 slot 格；over = 亮起来的是哪一块 */
interface Drop { slot: number; id: NavEntryId; over: string }

const parse = (key: string, slots: NavEntryId[]): Held => { const [kind, v] = key.split(':'); return kind === 'slot' ? { id: slots[Number(v)], slot: Number(v) } : { id: v as NavEntryId, slot: null }; };
const inside = (r: DOMRect, p: LiftPoint, dx: number, top: number, bottom: number) => p.x > r.left - dx && p.x < r.right + dx && p.y > r.top - top && p.y < r.bottom + bottom;

const Face = ({ id }: { id: NavEntryId }) => <><NavEntryIcon id={id} /><i>{navEntry(id).label}</i></>;

/** hold：手指按住多久才拿起来。设置页里要让人滚得动页面；弹窗里一动就拿 */
export function NavEditor({ hold = 180, note }: { hold?: number; /** 垫在最底下的一句 */ note?: ReactNode }) {
  // 选择器返回字符串：设置里别的字段怎么变都不重算
  const key = useAppStore(s => resolveBottomNav(s.settings).join(','));
  const off = useAppStore(s => NAV_ENTRIES.filter(e => !navEntryAvailable(e.id, s.settings)).map(e => e.id).join(','));
  const updateSettings = useAppStore(s => s.updateSettings), anim = useBoldness();
  const slots = useMemo(() => key.split(',') as NavEntryId[], [key]);
  const tray = useMemo(() => NAV_ENTRIES.filter(e => !slots.includes(e.id) && !off.split(',').includes(e.id)), [slots, off]);

  const root = useRef<HTMLDivElement>(null), fly = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState<Held | null>(null);
  const [drag, setDrag] = useState<{ src: Held; drop: Drop | null } | null>(null);
  /** 刚换上去 / 换下来的，弹一下 */
  const [fresh, setFresh] = useState<string[]>([]);
  const live = useRef<{ src: Held; el: HTMLElement; w: number; h: number; lift: number; at: LiftPoint; drop: Drop | null; done: boolean } | null>(null);
  useEffect(() => { if (!fresh.length) return; const t = window.setTimeout(() => setFresh([]), 520); return () => window.clearTimeout(t); }, [fresh]);

  const put = (slot: number, id: NavEntryId) => {
    const next = assignNavSlot(slots, slot, id);
    setHeld(null);
    if (next.join(',') === key) return;
    setFresh([id, slots[slot]]);
    triggerNavFeedback();
    void updateSettings({ bottomNavItems: next });
  };
  /** 点一下：手里没东西就拿起来；再点自己放下；一个在栏上就换，两个都在下面就改拿这一个 */
  const tap = (it: Held) => {
    if (!held) { triggerLightHaptic(); setHeld(it); return; }
    if (held.id === it.id) { setHeld(null); return; }
    if (it.slot !== null) put(it.slot, held.id);
    else if (held.slot !== null) put(held.slot, it.id);
    else { triggerLightHaptic(); setHeld(it); }
  };

  const place = () => { const d = live.current, el = fly.current; if (d && el) el.style.transform = `translate3d(${d.at.x - d.w / 2}px, ${d.at.y - d.h / 2 - d.lift}px, 0)`; };
  // 那一块刚挂上来就摆到手底下，不先在左上角闪一下
  const flying = !!drag;
  useLayoutEffect(() => { if (flying) place(); }, [flying]);
  /** 手里这块的中心落在哪儿（手指挡着的时候整块往上抬了一截，按看得见的算） */
  const dropAt = (p: LiftPoint): Drop | null => {
    const d = live.current, box = root.current;
    if (!d || !box) return null;
    const at = { x: p.x, y: p.y - d.lift }, bar = box.querySelector('.nx-bar')!.getBoundingClientRect();
    if (inside(bar, at, 14, 34, 26)) {
      const cells = Array.from(box.querySelectorAll<HTMLElement>('.nx-cell[data-lift]')).map((el, i) => { const r = el.getBoundingClientRect(); return { i, far: Math.abs(at.x - (r.left + r.width / 2)), w: r.width }; });
      const near = cells.sort((a, b) => a.far - b.far)[0];
      return near.i !== d.src.slot && near.far < near.w * 0.95 ? { slot: near.i, id: d.src.id, over: `slot:${near.i}` } : null;
    }
    if (d.src.slot === null) return null;
    for (const el of Array.from(box.querySelectorAll<HTMLElement>('.nx-tray [data-lift]'))) if (inside(el.getBoundingClientRect(), at, 3, 3, 3)) return { slot: d.src.slot, id: parse(el.dataset.lift!, slots).id, over: el.dataset.lift! };
    return null;
  };

  useLift(root, hold, {
    onLift: (k, el, at, touch) => {
      if (live.current) return;
      const src = parse(k, slots), r = el.getBoundingClientRect();
      triggerLightHaptic();
      setHeld(null);
      live.current = { src, el, w: r.width, h: r.height, lift: touch ? 20 : 0, at, drop: null, done: false };
      setDrag({ src, drop: null });
    },
    onMove: (at) => {
      const d = live.current;
      if (!d || d.done) return;
      d.at = at;
      place();
      const drop = dropAt(at);
      if (drop?.over === d.drop?.over) return;
      if (drop) triggerLightHaptic();
      d.drop = drop;
      setDrag({ src: d.src, drop });
    },
    onDrop: (_at, moved, cancelled) => {
      const d = live.current;
      if (!d || d.done) return;
      d.done = true;
      const drop = cancelled ? null : d.drop, box = root.current, over = drop && box?.querySelector<HTMLElement>(`[data-lift="${drop.over}"]`);
      const end = () => { live.current = null; setDrag(null); if (drop) put(drop.slot, drop.id); else if (!moved && !cancelled) setHeld(d.src); };
      const el = fly.current;
      if (!anim || !el) { end(); return; }
      // 落进去，或者回到原来的地方
      const r = (over ?? d.el).getBoundingClientRect();
      el.classList.add('land');
      el.style.transform = `translate3d(${r.left + (r.width - d.w) / 2}px, ${r.top + (r.height - d.h) / 2}px, 0)`;
      window.setTimeout(end, 150);
    },
  });

  const name = (id: NavEntryId) => <b>{navEntry(id).label}</b>;
  const src = drag?.src, drop = drag?.drop;
  const tip = drop ? (src!.slot === null ? <>松手，{name(drop.id)}换到这一格，{name(slots[drop.slot])}回到下面</>
    : drop.over.startsWith('slot') ? <>松手，{name(src!.id)}和{name(slots[drop.slot])}对调</> : <>松手，{name(drop.id)}换上来，{name(src!.id)}回到下面</>)
    : src ? (src.slot === null ? <>拖到上面要换的那一格</> : <>拖到另一格对调，或者拖到下面换一个</>)
      : held ? (held.slot === null ? <>{name(held.id)}拿起来了，点上面要换的那一格</> : <>给{name(held.id)}这一格挑一个，点下面的；或者点另一格对调</>)
        : <>{hold ? '按住下面的往上拖' : '把下面的往上拖'}；或者先点它，再点上面一格</>;

  const cell = (i: number) => {
    const id = slots[i], on = held?.slot === i || drop?.over === `slot:${i}`;
    return (
      <button key={`slot-${i}`} type="button" data-lift={`slot:${i}`} aria-pressed={held?.slot === i}
        aria-label={`第 ${i + 1} 个可换的格子，现在是${navEntry(id).label}`} onClick={() => tap({ id, slot: i })}
        className={cx('nx-cell', on && (drop ? 'target' : 'held'), held?.slot === null && 'ask', src?.slot === i && 'hole')}>
        <span className="pl lk-s"><span key={id} className={cx('in', fresh.includes(id) && 'pop')}><Face id={id} /></span></span>
      </button>
    );
  };

  return (
    <div ref={root} className={cx('lk nx-root', drag && 'dragging', hold === 0 && 'now')} data-setting-row="bottomNav"
      onKeyDown={(e) => { if (e.key === 'Escape' && held) { e.stopPropagation(); setHeld(null); } }}>
      <div className="nx-phone lk-s" role="group" aria-label="底部栏">
        <span className="nx-page" aria-hidden><u /><u /><u /></span>
        <div className="nx-bar">
          <span className="nx-cell fixed" role="img" aria-label="首页，不能换"><span className="pl lk-s"><span className="in"><NavHomeIcon /><i>首页</i></span></span></span>
          {cell(0)}
          <span className="nx-cell fixed cat" role="img" aria-label="助手，不能换"><span className="pl lk-s"><span className="in"><CatSilhouetteIcon className="h-7 w-7" /></span></span></span>
          {cell(1)}
          {cell(2)}
        </div>
      </div>
      <p className="nx-tip" aria-live="polite">{tip}</p>
      <div className="nx-tray" role="group" aria-label="没放上去的">
        {tray.map(e => (
          <motion.button key={e.id} type="button" layout={anim ? 'position' : false} transition={springSnappy} data-lift={`tray:${e.id}`} aria-pressed={held?.id === e.id}
            aria-label={`${e.label}：${e.hint}`} title={e.hint} onClick={() => tap({ id: e.id, slot: null })}
            className={cx('nx-tile lk-s', held?.id === e.id && 'held', drop?.over === `tray:${e.id}` && 'target', src?.id === e.id && 'hole', fresh.includes(e.id) && 'pop')}>
            <Face id={e.id} />
          </motion.button>
        ))}
      </div>
      {!slots.includes('menu') && <LkHint>「菜单」不在栏上了：在首页再点一次「首页」就能打开；长按中间的助手，轮盘里也有。</LkHint>}
      {(note || !isDefaultBottomNav(slots)) && (
        <div className="nx-end">
          <span className="lk-fine">{note}</span>
          {!isDefaultBottomNav(slots) && <button type="button" className="lk-link" onClick={() => { setHeld(null); setFresh([...NAV_DEFAULT]); void updateSettings({ bottomNavItems: [...NAV_DEFAULT] }); }}>换回原来的三个</button>}
        </div>
      )}
      {src && createPortal(
        <div ref={fly} className="lk nx-root nx-fly" style={{ width: live.current?.w, height: live.current?.h }} aria-hidden><span className="nx-tile lk-s"><Face id={src.id} /></span></div>,
        document.body,
      )}
    </div>
  );
}
