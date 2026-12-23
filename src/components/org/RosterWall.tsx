/**
 * 名册 · 专辑墙样式（验收：点「名册」标题在名单 / 专辑墙之间切换，记在设置里，下次打开还是这个样式）。
 * 舞台、铭牌、刻度和同伴页的牌墙是同一套（cooperation/wall/BondStage），手感也一样：
 *   · 中央一张正对放大，两侧透视斜排渐暗；横向拖一张张跟手切，点两侧的牌切过去，←/→ 键也行；
 *   · 点中央那张翻面，背面是成员牌背面（先看「五维」那一页）；右上角「⇄」在代表牌 / 头像之间换（本机偏好）；
 *   · 牌面上不写字，座位、代号、LV、名片状态、本周出勤、连续天数、称号都在底下的铭牌里，还有「同调」和「更多」；
 *   · 有空座位时最后一张是空白牌，点一下发邀请码。
 * 只渲染中央 ±2 张；动画只走 transform / opacity；粗犷度关掉时不做 3D、不转背景件。
 */
import { useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { motion } from 'motion/react';
import { TarotCardSVG } from '@/components/astrology/TarotCardSVG';
import { BondPlate, BondStage, KeyHints, Sparkles, arcanaWord } from '@/components/cooperation/wall/BondStage';
import { BlankCard, cutsOf } from '@/components/cooperation/wall/CardFaces';
import { Ticks } from '@/components/cooperation/wall/Ticks';
import { copyText, t } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { toggleMemberFace } from '@/services/orgSync';
import type { OrgMember, OrgMinutesSnapshot, OrgView } from '@/types';
import { AltButton } from '@/ui/dialog/parts';
import { IconMark, Mark } from '@/ui/Mark';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { playSound, triggerLightHaptic } from '@/utils/feedback';
import { shownPersonas, tarotCardOf } from '@/utils/orgLogic';
import { Honors, MemberCardBack, Week } from './MemberCard';
import { memberFacts, memberHonors, seatNo, useMemberFace } from './member';

const subscribe = (cb: () => void) => {
  window.addEventListener('resize', cb);
  return () => window.removeEventListener('resize', cb);
};
/** 中央牌宽：屏宽的 46%，夹在 140–196 之间（名册在页面里，不能像弹层那样吃满一屏） */
const useCardWidth = () => Math.round(Math.max(140, Math.min(196, Math.min(useSyncExternalStore(subscribe, () => window.innerWidth, () => 390), 672) * 0.46)));

/** 翻牌音的最小间隔（ms），同专辑墙：快速划过不糊成一片 */
const FLIP_SFX_GAP = 90;
/** 两侧的牌怎么站，和同伴牌墙一致 */
const SIDE = { p3: { ry: 38, rz: 0, y: 0 }, p4: { ry: 18, rz: 7, y: 13 }, p5: { ry: 22, rz: -4, y: -13 }, neutral: { ry: 38, rz: 0, y: 0 } };

type Item = OrgMember | 'invite';
const idOf = (it: Item) => (it === 'invite' ? 'invite' : it.id);

/** 牌面：代表牌或者头像；都没有就是名字的第一个字 */
const WallFace = ({ member, name, width, center, blocked }: { member: OrgMember; name: string; width: number; center: boolean; blocked: boolean }) => {
  const face = useMemberFace(member), card = tarotCardOf(face.tarotId), channel = useUiChannel();
  return (
    <>
      {card
        ? <TarotCardSVG card={card} width={width} staticCard showOrientationTag={false} faceOverride={face.avatar ? face.url ?? undefined : undefined} />
        : <div className="cf cf-guest" style={channel === 'p5' ? cutsOf(member.seat) : undefined}>{face.url ? <img src={face.url} alt="" draggable={false} /> : <span aria-hidden className="cf-initial">{(Array.from(name)[0] ?? '?').toUpperCase()}</span>}<span className="cf-strip"><b>还没选代表牌</b></span></div>}
      {blocked && <><span aria-hidden className="bw-dim" style={{ opacity: 0.6 }} /><b aria-hidden className="bw-held">已屏蔽</b></>}
      {center && face.canToggle && (
        <button type="button" className="bw-turn" onClick={(e) => { e.stopPropagation(); toggleMemberFace(member.userId); }} aria-label={face.avatar ? '牌面换回代表牌' : '牌面换成头像'}><i><Mark name="again" size={16} /></i></button>
      )}
    </>
  );
};

export const RosterWall = ({ view, minutes, blocked, onMore, onSync, onInvite }: {
  view: OrgView; minutes?: OrgMinutesSnapshot | null; blocked: Set<string>;
  /** 「更多」：查看大牌 / 同调 / 屏蔽 / 转让…（和名单样式同一个菜单） */ onMore: (m: OrgMember) => void;
  /** 打开同调弹层 */ onSync: (m: OrgMember) => void;
  /** 空白牌：发邀请码 */ onInvite: () => void;
}) => {
  const channel = useUiChannel(), side = SIDE[channel], bold = useBoldness(), cw = useCardWidth(), ch = Math.round(cw * 1.6);
  const empty = Math.max(0, 7 - view.members.length), items: Item[] = [...view.members, ...(empty > 0 ? ['invite' as const] : [])], count = items.length;
  // 中央卡按 id 锚定（有人加入 / 退出时不会「指到别人」）；锚的人不在了就回到第一张
  const [centerId, setCenterId] = useState<string | null>(null), [flipped, setFlipped] = useState(false);
  const index = Math.max(0, centerId ? items.findIndex((it) => idOf(it) === centerId) : 0), current = items[index];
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
    setFlipped((f) => !f);
    triggerLightHaptic();
  };

  // 手势：横拖跟手一张张切（每走 step 像素切一张）；没拖动的一下按压在松手时判断点的是哪张。
  // 拖动开始之后才抓指针——按在牌面上的小按钮（⇄）还能收到自己的点击
  const drag = useRef<{ x: number; y: number; start: number; moved: boolean; idx: number | null; onBtn: boolean } | null>(null);
  const step = cw * 0.42;
  const onDown = (e: ReactPointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement, el = target.closest('[data-idx]');
    drag.current = { x: e.clientX, y: e.clientY, start: index, moved: false, idx: el ? Number(el.getAttribute('data-idx')) : null, onBtn: !!target.closest('button') };
  };
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
      d.moved = true;
      try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* 合成事件 */ }
    }
    if (d.moved) go(d.start - Math.round(dx / step));
  };
  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || d.moved || d.onBtn || d.idx === null) return;
    if (d.idx === index) tapCenter();
    else go(d.idx);
  };

  const name = (it: OrgMember) => memberFacts(view, it).codename;
  const say = (it: Item, center: boolean) => (it === 'invite' ? copyFill('还有 {0} 个空座位，点一下发邀请码', empty)
    : [copyFill('{0} 号 {1}', seatNo(it.seat), name(it)), center && (flipped ? copyText('现在是背面') : copyText('点一下翻面'))].filter(Boolean).join('，'));

  return (
    <BondStage index={index} ring className="bw-roster">
      <div
        role="listbox" aria-label="名册" aria-activedescendant={`roster-wall-${idOf(current)}`} tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1); }
          if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1); }
          if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); tapCenter(); }
        }}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={() => { drag.current = null; }}
        className="bw-cards" style={{ minHeight: ch + 30, perspective: bold ? 1100 : undefined, '--cw': cw } as CSSProperties}
      >
        {items.map((it, i) => {
          const d = i - index, far = Math.abs(d), way = Math.sign(d), center = d === 0, id = idOf(it);
          if (far > 2) return null;
          return (
            <motion.div
              key={id} id={`roster-wall-${id}`} data-idx={i} data-center={center || undefined}
              role="option" aria-selected={center} aria-label={say(it, center)}
              // 读屏点到的时候走这里；手指点的在松手时处理过了
              onClick={(e) => { if (e.detail === 0 && e.target === e.currentTarget) { if (center) tapCenter(); else go(i); } }}
              className="bw-card" style={{ top: 12, width: cw, height: ch, marginLeft: -cw / 2, zIndex: 10 - far }}
              initial={false}
              animate={{ x: way * (cw * 0.5 + (far - 1) * cw * 0.46), y: far * side.y * (channel === 'p5' ? way : 1), rotateY: bold ? (center ? (flipped ? 180 : 0) : -way * side.ry) : 0, rotateZ: channel === 'p5' ? way && side.rz : d * side.rz, scale: far ? 0.8 : 1 }}
              transition={bold ? { type: 'spring', stiffness: 260, damping: 28 } : { duration: 0 }}
            >
              <div className="bw-front" style={!bold && center && flipped ? { visibility: 'hidden' } : undefined}>
                {it === 'invite' ? <BlankCard width={cw} label={<>{empty} 个空座位</>} /> : <WallFace member={it} name={name(it)} width={cw} center={center} blocked={blocked.has(it.userId)} />}
                {center ? <Sparkles /> : <span aria-hidden className="bw-dim" style={{ opacity: 0.18 + far * 0.16 }} />}
              </div>
              {center && it !== 'invite' && <div className="bw-back" style={bold ? undefined : { transform: 'none', visibility: flipped ? undefined : 'hidden' }}><MemberCardBack view={view} member={it} width={cw} /></div>}
            </motion.div>
          );
        })}
      </div>

      {current === 'invite'
        ? (
          <>
            <BondPlate id="invite" word={t('mate.new.word')} title={copyFill('还有 {0} 个空座位', empty)} facts={[copyText('把邀请码发给朋友')]} />
            <div className="bw-more"><div className="bw-acts"><button type="button" className="bg-primary" onClick={onInvite}>发邀请码</button></div></div>
          </>
        )
        : <MemberPlate view={view} member={current} minutes={minutes} blocked={blocked.has(current.userId)} onMore={() => onMore(current)} onSync={() => onSync(current)} />}
      {count > 1 && <Ticks count={count} index={index} add={empty > 0} label={copyText('快速跳到某个人')} text={say(current, false)} onJump={go} />}
      {count > 1 && <KeyHints items={[t('mate.key.move'), t('mate.key.flip')]} />}
    </BondStage>
  );
};

const MemberPlate = ({ view, member, minutes, blocked, onMore, onSync }: { view: OrgView; member: OrgMember; minutes?: OrgMinutesSnapshot | null; blocked: boolean; onMore: () => void; onSync: () => void }) => {
  const f = memberFacts(view, member), honors = memberHonors(minutes, member.userId);
  return (
    <>
      <BondPlate
        id={member.id} word={f.card ? arcanaWord(f.card.nameEn) : 'Member'} title={f.codename}
        star={f.leader && <Mark name="crown" size={15} />}
        badge={typeof f.lv === 'number' && <><small>LV</small><b>{f.lv}</b></>}
        facts={[copyFill('{0} 号', seatNo(member.seat)), f.card ? [f.card.roman, copyText(f.card.name)].filter(Boolean).join(' ') : copyText('还没选代表牌'), f.mine && copyText('我'), blocked && copyText('已屏蔽')]}
        text={f.status && <><IconMark inline icon={f.status.emoji} /> {f.status.label}</>}
      />
      <div className="bw-more">
        <div className="bw-week"><Week days={f.week} today={f.today} /><p><b>{f.streak}</b>连续天数</p></div>
        <Honors {...honors} />
        <div className="bw-acts">
          {!f.mine && shownPersonas(member.card).length > 0 && <button type="button" className="bg-primary" onClick={onSync}>同调</button>}
          <AltButton onClick={onMore} aria-label={copyFill('{0} 的更多操作', f.codename)}>更多</AltButton>
        </div>
      </div>
    </>
  );
};
