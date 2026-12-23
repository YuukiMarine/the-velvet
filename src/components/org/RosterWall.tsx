/**
 * 名册 · 专辑墙样式（验收：点「名册」标题在格子 / 专辑墙之间切换，记在设置里，下次打开还是这个样式）。
 * 舞台、铭牌、刻度和同伴页的牌墙是同一套（cooperation/wall/BondStage），手感也一样：
 *   · 中央一张正对放大，两侧透视斜排渐暗；横向拖一张张跟手切，点两侧的牌切过去，←/→ 键也行；
 *   · 点中央那张翻面——背面就是成员牌背面（展示的面具、本周目标、加入日期）；右上角「⇄」在代表牌 / 头像之间换（本机偏好）；
 *   · 下面是铭牌：牌名、代号 + LV、名片状态、本周出勤 + 连续天数、称号，「同调」和「⋯」；翻到背面先看「五维」那一页；
 *   · 有空座位时最后一张是空白牌，点一下发邀请码。
 * 只渲染中央 ±2 张；动画只走 transform / opacity；粗犷度关掉时不做 3D、不转背景件。
 */
import { useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { motion } from 'motion/react';
import { Mark, IconMark } from '@/ui/Mark';
import { useBoldness } from '@/utils/boldness';
import { playSound, triggerLightHaptic } from '@/utils/feedback';
import { P3R, slantClip } from '@/components/p3r/kit';
import { P5R, P5_TITLE_FONT, roughQuad } from '@/components/p5r/kit';
import { TagShell } from '@/components/cooperation/PactTag';
import { BondPlate, BondStage, KeyHints, Sparkles, arcanaWord } from '@/components/cooperation/wall/BondStage';
import { BlankCard } from '@/components/cooperation/wall/CardFaces';
import { Ticks } from '@/components/cooperation/wall/Ticks';
import { copyText, t } from '@/i18n/core';
import { toggleMemberFace } from '@/services/orgSync';
import { shownPersonas } from '@/utils/orgLogic';
import { MemberCardBack, memberFacts, memberHonors, useMemberFace } from './MemberCard';
import { OrgButton, WeekDots, useOrgTone, type OrgTone } from './orgUi';
import type { OrgMember, OrgMinutesSnapshot, OrgView } from '@/types';

const subscribe = (cb: () => void) => {
  window.addEventListener('resize', cb);
  return () => window.removeEventListener('resize', cb);
};
const getWidth = () => window.innerWidth;

/** 中央牌宽：屏宽的 46%，夹在 140–196 之间（名册在页面里，不能像弹层那样吃满一屏） */
function useCardWidth(): number {
  const w = useSyncExternalStore(subscribe, getWidth, () => 390);
  return Math.round(Math.max(140, Math.min(196, Math.min(w, 672) * 0.46)));
}

/** 翻牌音的最小间隔（ms），同专辑墙：快速划过不糊成一片 */
const FLIP_SFX_GAP = 90;
const seatNo = (n: number) => String(n).padStart(2, '0');

type Item = OrgMember | 'invite';
const idOf = (it: Item) => (it === 'invite' ? 'invite' : it.id);

export function RosterWall({ view, minutes, blocked, onMore, onSync, onInvite }: {
  view: OrgView;
  minutes?: OrgMinutesSnapshot | null;
  blocked: Set<string>;
  /** 「⋯」：查看大牌 / 同调 / 屏蔽 / 转让…（和格子样式同一个菜单） */
  onMore: (m: OrgMember) => void;
  /** 「同调」：打开借面具弹层 */
  onSync: (m: OrgMember) => void;
  /** 空白牌：发邀请码 */
  onInvite: () => void;
}) {
  const tone = useOrgTone();
  const bold = useBoldness();
  const cw = useCardWidth();
  const ch = Math.round(cw * 1.6);
  const empty = Math.max(0, 7 - view.members.length);
  const items: Item[] = [...view.members, ...(empty > 0 ? ['invite' as const] : [])];
  const count = items.length;
  // 中央卡按 id 锚定（有人加入 / 退出时不会「指到别人」）；锚的人不在了就回到第一张
  const [centerId, setCenterId] = useState<string | null>(null);
  const anchored = centerId ? items.findIndex(it => idOf(it) === centerId) : 0;
  const index = anchored === -1 ? 0 : anchored;
  const current = items[index];
  const [flipped, setFlipped] = useState(false);
  const lastSfx = useRef(0);

  const go = (next: number) => {
    const i = Math.max(0, Math.min(count - 1, next));
    if (i === index) return;
    triggerLightHaptic();
    const now = performance.now();
    if (now - lastSfx.current >= FLIP_SFX_GAP) {
      lastSfx.current = now;
      playSound('/tarots.mp3', 0.6);
    }
    setFlipped(false);
    setCenterId(idOf(items[i]));
  };

  const tapCenter = () => {
    if (current === 'invite') { onInvite(); return; }
    setFlipped(f => !f);
    triggerLightHaptic();
  };

  // 手势：横拖跟手一张张切（每走 step 像素切一张）；没拖动的一下按压在松手时判断点的是哪张。
  // 拖动开始之后才抓指针——按在牌面上的小按钮（⇄）还能收到自己的点击
  const drag = useRef<{ x: number; y: number; start: number; moved: boolean; idx: number | null; onBtn: boolean } | null>(null);
  const handledAt = useRef(0);
  const step = cw * 0.42;
  const onDown = (e: ReactPointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement;
    const el = target.closest('[data-idx]');
    drag.current = { x: e.clientX, y: e.clientY, start: index, moved: false, idx: el ? Number(el.getAttribute('data-idx')) : null, onBtn: !!target.closest('button') };
  };
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
      d.moved = true;
      try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* 合成事件 */ }
    }
    if (d.moved) go(d.start - Math.round(dx / step));
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved || d.onBtn) return;
    handledAt.current = performance.now();
    if (d.idx === null) return;
    if (d.idx === index) tapCenter();
    else go(d.idx);
  };

  const radius = tone.channel === 'p4' ? 14 : tone.channel === 'neutral' ? 12 : 0;
  const nameOf = (it: Item) => (it === 'invite' ? copyText('空座位') : `${seatNo(it.seat)} ${memberFacts(view, it).codename}`);

  return (
    <BondStage index={index} ring className="bw-roster">
      <div
        role="listbox"
        aria-label="名册"
        aria-activedescendant={`roster-wall-${idOf(current)}`}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1); }
          if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1); }
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tapCenter(); }
        }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => { drag.current = null; }}
        className="bw-cards"
        style={{ minHeight: ch + 24, perspective: bold ? 1000 : undefined, '--cw': cw } as CSSProperties}
      >
        {items.map((it, i) => {
          const d = i - index;
          const ad = Math.abs(d);
          if (ad > 2) return null;
          const sign = Math.sign(d);
          const isCenter = d === 0;
          const x = ad === 0 ? 0 : sign * (cw * 0.66 + (ad - 1) * cw * 0.38);
          const rotY = isCenter ? (flipped && bold ? 180 : 0) : (bold ? -sign * 34 : 0);
          const id = idOf(it);
          return (
            <motion.div
              key={id}
              id={`roster-wall-${id}`}
              role="option"
              aria-selected={isCenter}
              aria-label={it === 'invite' ? `还有 ${empty} 个空座位，点一下发邀请码` : `${seatNo(it.seat)} 号 ${memberFacts(view, it).codename}${isCenter ? (flipped ? '（背面）' : '（点一下翻面）') : ''}`}
              data-idx={i}
              data-center={isCenter || undefined}
              // 读屏 / 键盘点到的时候走这里；手指点的已经在松手时处理过了
              onClick={() => { if (performance.now() - handledAt.current > 400) { if (isCenter) tapCenter(); else go(i); } }}
              className="bw-card"
              style={{ top: 8, width: cw, height: ch, marginLeft: -cw / 2, zIndex: 10 - ad }}
              initial={false}
              animate={{ x, rotateY: rotY, scale: 1 - ad * 0.15, opacity: ad === 2 ? 0.5 : 1 }}
              transition={{ type: 'spring', stiffness: 300, damping: 30, mass: 0.8 }}
            >
              <div className="bw-front" style={{ borderRadius: radius, clipPath: it === 'invite' ? undefined : shapeClip(tone, it.seat), visibility: !bold && isCenter && flipped ? 'hidden' : undefined }}>
                {it === 'invite'
                  ? <BlankCard width={cw} label={<>{empty} 个空座位</>} />
                  : <WallFace view={view} member={it} tone={tone} radius={radius} center={isCenter} blocked={blocked.has(it.userId)} />}
                {/* 两侧压暗 */}
                {!isCenter && <span aria-hidden className="bw-dim" style={{ opacity: 0.18 + ad * 0.14, borderRadius: radius }} />}
              </div>
              {isCenter && it !== 'invite' && (
                <div className="bw-back" style={{ transform: bold ? undefined : 'none', visibility: !bold && !flipped ? 'hidden' : undefined }}>
                  <div className="absolute inset-0 overflow-hidden" style={{ borderRadius: radius, clipPath: shapeClip(tone, it.seat) }}>
                    <MemberCardBack view={view} member={it} width={cw} height={ch} />
                    <span aria-hidden className="pointer-events-none absolute inset-0" style={{ boxShadow: backFrame(tone) }} />
                  </div>
                </div>
              )}
              {isCenter && <Sparkles />}
            </motion.div>
          );
        })}
      </div>

      {current === 'invite'
        ? <InvitePlate empty={empty} onInvite={onInvite} />
        : <MemberPlate view={view} member={current} minutes={minutes} blocked={blocked.has(current.userId)} onMore={() => onMore(current)} onSync={() => onSync(current)} />}
      {count > 1 && <Ticks count={count} index={index} add={empty > 0} label={copyText('快速跳到某个人')} text={nameOf(current)} onJump={go} />}
      {count > 1 && <KeyHints items={[t('mate.key.move'), t('mate.key.flip')]} />}
    </BondStage>
  );
}

/** 背面的边框（和正面同一套颜色，不分是不是我） */
const backFrame = (tone: OrgTone): string =>
  tone.channel === 'p3' ? `inset 0 0 0 4px ${P3R.blue}`
    : tone.channel === 'p4' ? 'inset 0 0 0 5px #131313'
      : tone.channel === 'p5' ? `inset 0 0 0 4px ${P5R.ink}, inset 0 0 0 7px ${P5R.red}`
        : 'inset 0 0 0 1px rgba(255,255,255,0.18)';

/** 牌的外形：蓝斜切 / 红不规则四边 / 黄、中性圆角（圆角走 borderRadius，这里返回 undefined） */
const shapeClip = (tone: OrgTone, seat: number): string | undefined =>
  tone.channel === 'p3' ? slantClip(12) : tone.channel === 'p5' ? roughQuad(seat + 0.37, 3) : undefined;

// ── 牌面 ─────────────────────────────────────────────────────────────────────

function WallFace({ view, member, tone, radius, center, blocked }: { view: OrgView; member: OrgMember; tone: OrgTone; radius: number; center: boolean; blocked: boolean }) {
  const face = useMemberFace(member);
  const f = memberFacts(view, member);
  const frame: CSSProperties = tone.channel === 'p3'
    ? { boxShadow: `inset 0 0 0 4px ${f.mine ? P3R.magenta : P3R.blue}` }
    : tone.channel === 'p4'
      ? { boxShadow: `inset 0 0 0 5px #131313, inset 0 0 0 8px ${f.mine ? 'var(--p4-orange, #f9a11b)' : 'var(--p4-cream, #fff6d0)'}` }
      : tone.channel === 'p5'
        ? { boxShadow: `inset 0 0 0 4px ${P5R.ink}, inset 0 0 0 7px ${f.mine ? P5R.red : P5R.paper}` }
        : { boxShadow: `inset 0 0 0 ${f.mine ? 3 : 1}px ${f.mine ? 'var(--ui-accent, #6366f1)' : 'rgba(255,255,255,0.25)'}` };
  const chipSkin: CSSProperties = tone.channel === 'p3'
    ? { background: P3R.blue, color: P3R.on, clipPath: slantClip(4) }
    : tone.channel === 'p4'
      ? { background: 'var(--p4-orange, #f9a11b)', color: '#131313', borderRadius: 999, boxShadow: '0 0 0 1.5px #131313' }
      : tone.channel === 'p5'
        ? { background: P5R.red, color: P5R.white, clipPath: roughQuad(member.seat + 1.1, 1.6), fontFamily: P5_TITLE_FONT }
        : { background: 'rgba(0,0,0,0.55)', color: '#ffffff', borderRadius: 6 };
  return (
    <div
      className="absolute inset-0 overflow-hidden text-white"
      style={{
        borderRadius: radius,
        clipPath: shapeClip(tone, member.seat),
        background: f.card?.accent ?? '#1f2937',
        boxShadow: center && tone.channel === 'neutral' ? '0 18px 38px -18px rgba(0,0,0,0.6)' : undefined,
        opacity: blocked ? 0.6 : 1,
      }}
    >
      {face.url
        ? <img src={face.url} alt="" draggable={false} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
        : <div className="absolute inset-0 flex items-center justify-center text-center text-[12px] font-black leading-tight opacity-70">还没选<br />代表牌</div>}
      <div aria-hidden className="absolute inset-x-0 bottom-0 h-[34%] bg-gradient-to-t from-black/75 to-transparent" />
      <div aria-hidden className="pointer-events-none absolute inset-0" style={frame} />
      <div className="absolute left-2.5 top-2.5 flex items-center gap-1">
        <span className="px-1.5 py-[2px] text-[10px] font-black leading-none tracking-[0.12em]" style={chipSkin}>{seatNo(member.seat)}</span>
        {f.leader && <span role="img" aria-label="队长"><Mark name="crown" size={15} /></span>}
      </div>
      {f.streak > 0 && (
        <div className="absolute inset-x-0 bottom-2 text-center text-[11px] font-black tabular-nums text-white/90">连续 {f.streak} 天</div>
      )}
      {center && face.canToggle && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); toggleMemberFace(member.userId); }}
          aria-label={face.avatar ? '牌面换回代表牌' : '牌面换成头像'}
          className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-[12px] font-black leading-none text-white"
        >
          ⇄
        </button>
      )}
      {blocked && <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 text-center text-[12px] font-black">已屏蔽</div>}
    </div>
  );
}

// ── 铭牌 ─────────────────────────────────────────────────────────────────────

function MemberPlate({ view, member, minutes, blocked, onMore, onSync }: {
  view: OrgView; member: OrgMember; minutes?: OrgMinutesSnapshot | null; blocked: boolean;
  onMore: () => void; onSync: () => void;
}) {
  const f = memberFacts(view, member);
  const honors = memberHonors(minutes, member.userId);
  const canSync = !f.mine && shownPersonas(member.card).length > 0;
  return (
    <>
      <BondPlate
        id={member.id} word={f.card ? arcanaWord(f.card.nameEn) : 'Member'} title={f.codename}
        badge={typeof f.lv === 'number' && <><small>LV</small><b>{f.lv}</b></>}
        facts={[f.card ? [f.card.roman, copyText(f.card.name)].filter(Boolean).join(' · ') : copyText('还没选代表牌'), f.mine && copyText('我'), blocked && copyText('已屏蔽')]}
        text={f.status && <><IconMark inline icon={f.status.emoji} /> {f.status.label}</>}
      />
      <div className="bw-more">
        <div className="bw-week">
          <WeekDots days={f.week} today={f.today} on="var(--bw-dot)" off="var(--bw-dot-off)" size={11} labels />
          <p><b>{f.streak}</b>连续天数</p>
        </div>
        {(honors.titles.length > 0 || honors.absent) && (
          <div className="bw-titles">
            {honors.titles.slice(0, 4).map((x, i) => <TagShell key={x} tone="hot" seed={i}>{x}</TagShell>)}
            {honors.titles.length > 4 && <TagShell tone="plain">{`+${honors.titles.length - 4}`}</TagShell>}
            {honors.absent && <TagShell tone="plain">本周缺席</TagShell>}
          </div>
        )}
        <div className="bw-acts">
          {canSync && <OrgButton small onClick={onSync}>同调</OrgButton>}
          <OrgButton small tone="ghost" onClick={onMore} ariaLabel={`${f.codename} 的更多操作`}>⋯ 更多</OrgButton>
        </div>
      </div>
    </>
  );
}

function InvitePlate({ empty, onInvite }: { empty: number; onInvite: () => void }) {
  return (
    <>
      <BondPlate id="invite" word="Join Us" title={`还有 ${empty} 个空座位`} facts={[copyText('把邀请码发给朋友')]} />
      <div className="bw-more"><div className="bw-acts"><OrgButton small onClick={onInvite}>发邀请码</OrgButton></div></div>
    </>
  );
}
