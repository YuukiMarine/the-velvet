/**
 * ConfidantAlbumWall —— 羁绊专辑墙（PRD_V2.5_FINAL §5.3 定稿交互）。
 *
 * 同伴 = 竖版塔罗牌（正面直接复用 TarotCardSVG，逆位同伴天然倒置），3D cover flow：
 *   - 中央卡正对放大，两侧透视斜排渐暗；横拖一张张跟手切，点两侧的牌也切过去；
 *   - 中央卡「单击翻转」；背面横拖过阈值(±90px)翻回来，不足回弹；
 *   - 中央卡「下滑」开档案（背面另有「档案」按钮）；上滑只有橡皮筋，没有动作；
 *   - 牌下面是铭牌（BondPlate）和跳卡的刻度（Ticks）；
 *   - 末尾的空白牌 = 新增同伴。
 *
 * 画面在 wall/：舞台和铭牌（BondStage）、牌背和客人牌（CardFaces）、样式（bond-wall.css），三个频道各照一作的抽牌画面。
 * 工程护栏：只渲染中央 ±3 张；动画全走 transform；关掉动效时降级为横向 snap 列表。
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { motion } from 'motion/react';
import type { Confidant } from '@/types';
import { OnlineStarBadge } from './OnlineStarBadge';
import { ConfidantNameFx } from './ConfidantNameFx';
import { MAX_INTIMACY } from '@/utils/confidantLevels';
import { SwapFaces, swapTagProps, useStatusSwap } from '@/components/profile/PresenceLine';
import { TAROT_BY_ID } from '@/constants/tarot';
import { TarotCardSVG } from '@/components/astrology/TarotCardSVG';
import { copyText, t } from '@/i18n/core';
import { useBoldness } from '@/utils/boldness';
import { playSound, triggerLightHaptic } from '@/utils/feedback';
import { useUiChannel } from '@/ui/useUiChannel';
import type { UIChannel } from '@/ui/channel';
import { useAppStore } from '@/store';
import { useShortViewportScale } from '@/utils/useViewportScale';
import { BondPlate, BondStage, KeyHints, Sparkles, arcanaWord, type PlateProps } from './wall/BondStage';
import { BlankCard, GuestBack, GuestFront, MateBack, guestName, isWaiting, standing, type FriendWallItem, type PrayState } from './wall/CardFaces';
import { Ticks } from './wall/Ticks';
import { usePageShown } from '@/ui/pageLive';
// 基准尺寸（19.5:9 长屏）；实际尺寸 = 基准 × useShortViewportScale，矮屏整墙按比例缩，铭牌才装得进一屏
const CARD_W = 182;
const SPACING = 88;          // 相邻卡横向间距
const FLIP_THRESHOLD = 90;   // 中央卡拖拽翻转阈值（px）
const OPEN_ARM = 12;         // 下滑打开档案的视觉阈值（px）
const DOWN_CAP = 20;        // 下滑卡片位移上限（px）
const UP_CAP = 15;          // 上滑橡皮筋位移上限（px）
const STEP_X = 92;           // 横滑实时切卡步长（px/张，跟手一张张翻）
/** 翻牌音的最小间隔（ms）。横拖是「实时一张张切」，快速划过十几张会把音效叠成一片糊；
 *  留 90ms 既能听出一张一响的颗粒感，又不会把总线压出嗡声。 */
const FLIP_SFX_GAP = 90;

/** 两侧的牌怎么摆：蓝正对着斜排，黄像一手牌那样扇开，红顺着斜带往上走 */
const SIDE: Record<UIChannel, { ry: number; rz: number; y: number; scale: number }> = {
  p3: { ry: 38, rz: 0, y: 0, scale: 0.78 },
  p4: { ry: 18, rz: 7, y: 13, scale: 0.8 },
  p5: { ry: 22, rz: -4, y: -13, scale: 0.8 },
  neutral: { ry: 38, rz: 0, y: 0, scale: 0.78 },
};

type WallItem = Confidant | FriendWallItem | 'add';

const isFriend = (it: WallItem): it is FriendWallItem =>
  it !== 'add' && (it as FriendWallItem).kind === 'friend';

export interface ConfidantAlbumWallProps {
  confidants: Confidant[];
  onOpenDetail: (id: string) => void;
  onCreate: () => void;
  /** 达到同伴上限时隐藏空白牌 */
  canCreate: boolean;
  /** 一个同伴都没有：只摆一张空白牌，铭牌上请他来第一位 */
  firstTime?: boolean;
  /** 逐卡取祈愿状态；返回 undefined = 这张卡不是「在线同伴」，不显示祈愿 */
  prayerFor?: (c: Confidant) => PrayState | undefined;
  /** 未缔结的在线好友牌（排在同伴之后、空白牌之前） */
  friends?: FriendWallItem[];
  /** 打开好友档案抽屉（含缔结 COOP 流程） */
  onOpenFriend?: (f: FriendWallItem) => void;
  /** 裁切好友卡面（宿主开 ImageCropDialog） */
  onCropFriend?: (f: FriendWallItem) => void;
}

const idOf = (item: WallItem) => (item === 'add' ? '__add__' : item.id);

/** 「卡面用头像」开着时，整张牌面换成头像图（离线=本地上传，在线=对方云端头像） */
const faceOf = (c: Confidant): string | undefined =>
  c.avatarAsCardFace
    ? (c.cardFaceDataUrl || c.customAvatarDataUrl || c.linkedProfile?.avatarUrl || undefined)
    : undefined;

export const ConfidantAlbumWall = ({ confidants, onOpenDetail, onCreate, canCreate, firstTime = false, prayerFor, friends, onOpenFriend, onCropFriend }: ConfidantAlbumWallProps) => {
  const channel = useUiChannel(), side = SIDE[channel];
  const bold = useBoldness();
  const attributeNames = useAppStore(s => s.settings.attributeNames);
  // 矮屏：卡牌 / 间距 / 切卡步长同乘一个缩放（基准 CARD_W 等只是原稿尺寸）
  const vScale = useShortViewportScale(760, 0.72);
  const cw = Math.round(CARD_W * vScale);
  const ch = Math.round(cw * 1.6);
  const spacing = Math.round(SPACING * vScale);
  const stepX = Math.round(STEP_X * vScale);
  // 中央卡用【id 锚定】而非数字下标：详情互动/排序变化导致 confidants 重排时，
  // 中央卡跟着原卡平滑走位，而不是「index 指到了别人」（实测踩坑：查看详情
  // 会更新排序权重，关闭弹窗后数字锚让中央卡换人）。
  const [centerId, setCenterId] = useState<string | null>(null);
  const [flipped, setFlipped] = useState(false);
  usePageShown(() => () => setFlipped(false)); // 离开就翻回正面
  const [dragRot, setDragRot] = useState(0);   // 中央卡拖拽的实时附加角
  // 正在翻、或者翻着的时候牌才是立体的（bond-wall.css 的 data-turn）；翻回正面那半秒也算
  const turned = flipped || dragRot !== 0, [settling, setSettling] = useState(false);
  useEffect(() => { if (turned) { setSettling(true); return; } const timer = setTimeout(() => setSettling(false), 700); return () => clearTimeout(timer); }, [turned]);
  const [slideX, setSlideX] = useState(0);     // 滑动切换的实时位移
  const [dragY, setDragY] = useState(0);       // 中央卡上滑预览位移（负值）
  const [dragDown, setDragDown] = useState(0); // 中央卡下滑「往下翻一点点」橡皮筋位移（正值）
  const overDetailRef = useRef(false);         // 上滑是否已越过详情阈值（跨越时触觉一次）

  /**
   * 牌序（用户口径）：已缔结 → 未缔结+在线 → 离线 → 归档 → 空白牌。
   *
   * 好友牌不能简单地拼在最后：那样翻牌时会变成「在线同伴 → 离线同伴 → 在线好友」，
   * 中间隔着一堆离线的人，而这三档在语义上是**一条连续的亲疏轴**（已结契 → 在线但
   * 还没结 → 根本不在线上）。所以在这里按档重排，好友插在两档同伴中间。
   * 各档内部保持调用方给的次序（filter 稳定），页面那边的 createdAt 倒序不受影响。
   */
  const wallFriends = friends ?? [];
  const bonded = confidants.filter(c => !c.archivedAt && c.source === 'online');
  const offline = confidants.filter(c => !c.archivedAt && c.source !== 'online');
  const archived = confidants.filter(c => !!c.archivedAt);
  const items: WallItem[] = [
    ...bonded,
    ...wallFriends,
    ...offline,
    ...archived,
    ...(canCreate ? ['add' as const] : []),
  ];
  const count = items.length;

  // index 由 centerId 派生：锚卡被移除/筛掉时回落 0
  const anchored = centerId ? items.findIndex((it) => idOf(it) === centerId) : 0;
  const index = anchored === -1 ? 0 : anchored;
  // 铭牌上的 LV / RANK 与名片状态共用一枚标签（第 6 项）：有状态先显示状态，3 秒或点一下切换
  const captionItem = items[index];
  const captionSwap = useStatusSwap(
    !captionItem || captionItem === 'add'
      ? undefined
      : isFriend(captionItem)
        ? captionItem.profile.status
        : captionItem.source === 'online' ? captionItem.linkedProfile?.status : undefined,
  );

  /** 上一次翻牌音的时刻（见 FLIP_SFX_GAP） */
  const lastFlipSfx = useRef(0);

  const go = (next: number) => {
    const clamped = Math.max(0, Math.min(count - 1, next));
    if (clamped !== index) {
      triggerLightHaptic();
      // 左右翻牌音。go() 是**唯一**的换牌入口——横拖实时步进、两侧卡起拖、
      // 松手惯性、scrubber 跳卡、键盘 ←/→ 全走这里，一处挂上即全覆盖。
      // 音色不分主题（塔罗是跨频道的同一套牌），故不进 THEME_SOUNDS 表。
      const now = performance.now();
      if (now - lastFlipSfx.current >= FLIP_SFX_GAP) {
        lastFlipSfx.current = now;
        playSound('/tarots.mp3', 0.6);
      }
      setFlipped(false);
      setCenterId(idOf(items[clamped]));
    }
  };

  // ── 手势（容器统一 pointer 处理；flip=中央卡按下，slide=其余区域）──────────
  const gesture = useRef<{
    mode: 'flip' | 'slide' | null;
    startX: number;
    startY: number;
    startT: number;
    targetIdx: number | null;
    /** 主轴锁：首次超过阈值时定死，避免斜拖时横纵行为来回抖 */
    axis: 'x' | 'y' | null;
    /** 正面横拖实时步进的基准 index（切卡跟手用） */
    startIndex: number;
  }>({ mode: null, startX: 0, startY: 0, startT: 0, targetIdx: null, axis: null, startIndex: 0 });

  const onPointerDown = (e: React.PointerEvent) => {
    if (!bold) return;
    const el = (e.target as HTMLElement).closest('[data-wall-idx]');
    const idx = el ? Number(el.getAttribute('data-wall-idx')) : null;
    gesture.current = {
      mode: idx === index ? 'flip' : 'slide',
      startX: e.clientX,
      startY: e.clientY,
      startT: performance.now(),
      targetIdx: idx,
      axis: null,
      startIndex: index,
    };
    // capture 失败不致命（合成事件 / 已释放的 pointerId 会抛 NotFoundError）
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g.mode) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (g.mode === 'flip') {
      const item = items[index];
      // 主轴锁：第一次超过 6px 时定死，之后横纵不再互抢
      if (!g.axis && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
        g.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      }
      if (g.axis === 'y') {
        if (dy > 0 && item !== 'add') {
          // 下滑：打开档案预览（跟手下沉，位移封顶 DOWN_CAP 防截断），过阈越界一次触觉
          const v = Math.min(DOWN_CAP, dy * 0.5);
          setDragDown(v);
          setDragY(0);
          const over = v >= OPEN_ARM;
          if (over && !overDetailRef.current) triggerLightHaptic();
          overDetailRef.current = over;
        } else if (dy < 0) {
          // 上滑：橡皮筋翻角（无动作，位移封顶 UP_CAP）
          setDragY(Math.max(-UP_CAP, dy * 0.5));
          setDragDown(0);
        }
      } else if (g.axis === 'x') {
        if (flipped) {
          // 背面横拖 → 翻转预览（阻尼 0.42），翻回正面
          setDragRot(Math.max(-170, Math.min(170, dx * 0.42)));
          setSlideX(0);
        } else {
          // 正面横拖 → 实时一张张切卡（跟手，和 scrubber 手感一致）；张内余量做偏移
          const n = Math.round(-dx / stepX);
          go(g.startIndex + n);
          setSlideX(dx + n * stepX);
          setDragRot(0);
        }
      }
    } else {
      // 两侧卡起拖 → 同样实时一张张切（不等松手）
      const n = Math.round(-dx / stepX);
      go(g.startIndex + n);
      setSlideX(dx + n * stepX);
    }
  };

  const endGesture = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g.mode) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    const dt = Math.max(1, performance.now() - g.startT);
    const isTap = Math.abs(dx) < 8 && Math.abs(dy) < 8;

    if (g.mode === 'flip') {
      const item = items[index];
      if (isTap) {
        // 单击翻转（空白牌单击 = 新增）
        if (item === 'add') onCreate();
        else {
          setFlipped((f) => !f);
          triggerLightHaptic();
        }
      } else if (g.axis === 'y' && dy > 0) {
        // 下滑过阈值 → 打开档案（上滑橡皮筋无动作）；好友牌开的是客人档案抽屉
        if (Math.min(DOWN_CAP, dy * 0.5) >= OPEN_ARM && item !== 'add') {
          if (isFriend(item)) onOpenFriend?.(item);
          else onOpenDetail(item.id);
        }
      } else if (g.axis === 'x') {
        if (flipped) {
          // 背面横拖过阈值 → 翻回正面
          if (Math.abs(dx) > FLIP_THRESHOLD) {
            setFlipped(false);
            triggerLightHaptic();
          }
        } else {
          // 正面横拖已实时切卡，松手只做甩动补偿（快甩多切一张）
          const velocity = dx / dt;
          if (Math.abs(velocity) > 0.5) go(index + (velocity < 0 ? 1 : -1));
        }
      }
      // 上滑（axis==='y' && dy<0）无动作，橡皮筋回弹
      setDragRot(0);
      setDragY(0);
      setDragDown(0);
      setSlideX(0);
      overDetailRef.current = false;
    } else {
      if (isTap && g.targetIdx !== null) {
        // 点两侧卡 = 跳到它
        go(g.targetIdx);
      } else {
        // 拖动中已实时切卡，松手只做甩动补偿（快甩多切一张）
        const velocity = dx / dt; // px/ms
        if (Math.abs(velocity) > 0.5) go(index + (velocity < 0 ? 1 : -1));
      }
      setSlideX(0);
    }
    gesture.current.mode = null;
  };

  /** 铭牌上写什么 */
  const plate = (item: WallItem): Omit<PlateProps, 'index'> => {
    if (item === 'add') return { id: 'add', word: t('mate.new.word'), title: t(firstTime ? 'mate.none.go' : 'mate.new'), facts: firstTime ? [t('mate.none')] : undefined, text: t('mate.new.how') };
    if (isFriend(item)) {
      const { profile: p, prayer } = item, waiting = isWaiting(prayer), name = guestName(p);
      return {
        id: item.id, word: t('mate.guest.word'), title: name, star: <OnlineStarBadge glow={waiting} ink="currentColor" size={14} />,
        badge: (typeof p.totalLv === 'number' || captionSwap.preset) && <span className={captionSwap.preset ? 'cursor-pointer' : undefined} {...swapTagProps(captionSwap, `LV ${p.totalLv ?? ''}`)}><SwapFaces swap={captionSwap} statusClassName="bw-status" lv={<><small>LV</small><b>{p.totalLv ?? '—'}</b></>} /></span>,
        facts: [t('mate.guest')], text: p.goal ? undefined : t('mate.guest.why'),
        // 唯一有时效的一件事：对方今天为我祈过、我还没回；回了自然消失
        alert: waiting ? t('mate.unanswered') : undefined,
      };
    }
    const card = TAROT_BY_ID[item.arcanaId], waiting = isWaiting(prayerFor?.(item));
    return {
      id: item.id, word: arcanaWord(card?.nameEn ?? ''), title: item.name,
      star: item.source === 'online' && !!item.linkedCloudUserId ? <OnlineStarBadge glow={waiting} ink="currentColor" size={14} /> : undefined,
      name: <ConfidantNameFx waiting={waiting} maxBond={item.intimacy >= MAX_INTIMACY}>{item.name}</ConfidantNameFx>,
      badge: <span className={captionSwap.preset ? 'cursor-pointer' : undefined} {...swapTagProps(captionSwap, `RANK ${item.intimacy}`)}><SwapFaces swap={captionSwap} statusClassName="bw-status" lv={<><small>Rank</small><b>{item.intimacy}</b></>} /></span>,
      facts: [card?.roman, card && copyText(card.name), standing(item.orientation), item.skillAttribute && attributeNames[item.skillAttribute]],
      text: item.description || undefined, alert: waiting ? t('mate.unanswered') : undefined,
    };
  };

  const current = items[index] ?? 'add';
  const front = (item: WallItem) => (item === 'add' ? <BlankCard width={cw} /> : isFriend(item) ? <GuestFront f={item} />
    : <TarotCardSVG card={TAROT_BY_ID[item.arcanaId]} orientation={item.orientation} width={cw} staticCard showOrientationTag={false} faceOverride={faceOf(item)} />);
  const open = (item: WallItem) => { if (item === 'add') onCreate(); else if (isFriend(item)) onOpenFriend?.(item); else onOpenDetail(item.id); };
  const say = (item: WallItem) => (item === 'add' ? t('mate.new') : isFriend(item) ? t('mate.wall.guest', { name: guestName(item.profile) })
    : t('mate.wall.option', { name: item.name, card: copyText(TAROT_BY_ID[item.arcanaId]?.name ?? ''), n: item.intimacy }));

  // 关掉动效：横着排开，点一下直接开档案
  if (!bold) {
    return (
      <BondStage index={0} className="bw-list">
        {/* 名单变了就从头排：滚动吸附会一直跟着原来停着的那张（往往是末尾的空白牌） */}
        <div key={items.length} className="bw-snap" style={{ '--cw': cw * 0.8 } as CSSProperties}>
          {items.map((item) => (
            <button key={idOf(item)} type="button" onClick={() => open(item)} aria-label={say(item)} style={{ width: cw }}>
              <span className="block" style={{ width: cw, height: ch }}>{front(item)}</span>
              {item !== 'add' && <b>{isFriend(item) ? guestName(item.profile) : item.name}</b>}
            </button>
          ))}
        </div>
      </BondStage>
    );
  }

  return (
    <BondStage index={index}>
      <div
        className="bw-cards"
        style={{ minHeight: ch + 30, perspective: 1100, '--cw': cw } as CSSProperties}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endGesture}
        onPointerCancel={endGesture}
        tabIndex={0}
        role="listbox"
        aria-label={t('mate.wall')}
        aria-activedescendant={current !== 'add' ? `wall-card-${current.id}` : undefined}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') go(index - 1);
          if (e.key === 'ArrowRight') go(index + 1);
          if (e.key === 'Enter') { e.preventDefault(); open(current); }
        }}
      >
        {items.map((item, i) => {
          const offset = i - index;
          if (Math.abs(offset) > 3) return null; // 虚拟化 ±3
          const isCenter = offset === 0, far = Math.sign(offset);
          return (
            <motion.div
              key={idOf(item)}
              id={item !== 'add' ? `wall-card-${item.id}` : undefined}
              data-wall-idx={i}
              data-center={isCenter || undefined}
              role="option"
              aria-selected={isCenter}
              aria-label={say(item)}
              className="bw-card"
              data-turn={turned || settling || undefined}
              style={{ top: '50%', width: cw, height: ch, marginLeft: -cw / 2, marginTop: -ch / 2, zIndex: 100 - Math.abs(offset) }}
              initial={false}
              animate={{
                // 拖动跟手（磁吸在松手时）；上滑橡皮筋上飘、下滑下沉，两者互斥（axis 锁保证）
                x: offset * spacing + slideX * 0.55,
                y: isCenter ? dragY + dragDown : Math.abs(offset) * side.y * (channel === 'p5' ? far : 1),
                // 上滑时卡顶前倾一点；下滑不翻角，靠轻微放大表示「要打开了」
                rotateX: isCenter ? dragY * 0.4 : 0,
                rotateY: isCenter ? (flipped ? 180 : 0) + dragRot : -far * side.ry,
                rotateZ: isCenter ? 0 : channel === 'p5' ? side.rz : offset * side.rz,
                scale: isCenter ? 1 + Math.min(0.05, dragDown / 300) : side.scale,
              }}
              transition={{ type: 'spring', stiffness: 260, damping: 28 }}
            >
              <div className="bw-front">
                {front(item)}
                {/* 两侧渐暗：只动透明度 */}
                {isCenter ? <Sparkles /> : <span aria-hidden className="bw-dim" style={{ opacity: 0.18 + Math.abs(offset) * 0.16 }} />}
              </div>
              {item !== 'add' && (
                <div className="bw-back">
                  {isFriend(item)
                    ? <GuestBack f={item} onOpen={() => onOpenFriend?.(item)} onCrop={onCropFriend ? () => onCropFriend(item) : undefined} onProfile={onOpenFriend ? () => onOpenFriend(item) : undefined} />
                    : <MateBack c={item} onOpen={() => onOpenDetail(item.id)} prayer={prayerFor?.(item)} />}
                </div>
              )}
            </motion.div>
          );
        })}
        {/* 往下拉：过了阈值换成亮色「松手打开」 */}
        {dragDown > 6 && current !== 'add' && (
          <p aria-hidden className="bw-pull" data-armed={dragDown >= OPEN_ARM || undefined}>
            <span><svg viewBox="0 0 10 10"><path d="M3.500 0h3v5H10L5 10 0 5h3.500Z" /></svg>{t(dragDown >= OPEN_ARM ? 'mate.pull.on' : 'mate.pull')}</span>
          </p>
        )}
      </div>
      <BondPlate {...plate(current)} />
      {count > 1 && <Ticks count={count} index={index} add={canCreate} label={t('mate.jump')} text={say(current)} onJump={go} />}
      {items.length > 1 && <KeyHints items={[t('mate.key.move'), t('mate.key.flip'), t('mate.key.open')]} />}
    </BondStage>
  );
};
