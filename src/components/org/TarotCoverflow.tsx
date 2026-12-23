/**
 * 选代表牌：抽牌那一屏的台子搬进弹层（和同伴牌墙同一套舞台、铭牌、刻度）。
 *   · 中央一张大牌正对，两侧斜排渐暗；横向拖一张张跟手切，点两侧的牌切过去，←/→ 键也行；
 *   · 铭牌上是牌名、编号、正位关键词和一句牌意；
 *   · 底下 22 格刻度，点 / 拖快速跳。别人已持有的牌灰掉，刻度跳过它（滑还是滑得到，会写着在谁手里）。
 * 牌的大小按屏幕高宽算，整块连同按钮尽量一屏放下；动画只走 transform / opacity，粗犷度关掉时不做 3D。
 */
import { useRef, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from 'react';
import { motion } from 'motion/react';
import { TarotCardSVG } from '@/components/astrology/TarotCardSVG';
import { BondPlate, BondStage, KeyHints, Sparkles, arcanaWord } from '@/components/cooperation/wall/BondStage';
import { Ticks } from '@/components/cooperation/wall/Ticks';
import { MAJOR_ARCANA } from '@/constants/tarot';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { playSound, triggerLightHaptic } from '@/utils/feedback';

const subscribe = (cb: () => void) => {
  window.addEventListener('resize', cb);
  return () => window.removeEventListener('resize', cb);
};
const getSize = () => `${window.innerWidth}x${window.innerHeight}`;

/** 中央牌宽：弹层高度扣掉标题、铭牌、刻度、按钮之后剩下的，宽度不超过屏宽的 44%，夹在 92–172 之间。矮屏上铭牌也收紧（bond-wall.css 的 700px 那段） */
function useCardWidth(): number {
  const [w, h] = useSyncExternalStore(subscribe, getSize, () => '390x844').split('x').map(Number);
  return Math.round(Math.max(92, Math.min(172, (h * 0.88 - (h <= 700 ? 372 : 466)) / 1.6, w * 0.44)));
}

/** 翻牌音的最小间隔（ms），同专辑墙：快速划过不糊成一片 */
const FLIP_SFX_GAP = 90;
/** 两侧的牌怎么站，和同伴牌墙一致 */
const SIDE = { p3: { ry: 38, rz: 0, y: 0 }, p4: { ry: 18, rz: 7, y: 11 }, p5: { ry: 22, rz: -4, y: -11 }, neutral: { ry: 38, rz: 0, y: 0 } };

/** taken：牌 → 谁拿着 */
export function TarotCoverflow({ index, onIndex, taken }: { index: number; onIndex: (i: number) => void; taken: ReadonlyMap<string, string> }) {
  const channel = useUiChannel(), bold = useBoldness(), side = SIDE[channel];
  const cw = useCardWidth(), ch = Math.round(cw * 1.6), count = MAJOR_ARCANA.length;
  const card = MAJOR_ARCANA[index], holder = taken.get(card.id);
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
    onIndex(i);
  };
  /** 刻度：落在别人的牌上就顺着同一个方向找下一张没人拿的 */
  const jump = (to: number) => {
    const way = to < index ? -1 : 1;
    let i = to;
    while (MAJOR_ARCANA[i] && taken.has(MAJOR_ARCANA[i].id)) i += way;
    if (MAJOR_ARCANA[i]) go(i);
  };

  // 横拖：跟手一张张切（每走 step 像素切一张），松手就停在当前那张。
  // 容器抓了指针，点击事件落不到牌上：没拖动的一下按压在松手时自己判断点的是哪张
  const drag = useRef<{ x: number; start: number; moved: boolean; idx: number | null } | null>(null);
  const step = cw * 0.42;
  const onDown = (e: ReactPointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const el = (e.target as HTMLElement).closest('[data-idx]');
    drag.current = { x: e.clientX, start: index, moved: false, idx: el ? Number(el.getAttribute('data-idx')) : null };
    try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* 合成事件 */ }
  };
  const onMove = (e: ReactPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    if (!d.moved && Math.abs(dx) > 6) d.moved = true;
    if (d.moved) go(d.start - Math.round(dx / step));
  };
  const onUp = (e: ReactPointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (e.type !== 'pointercancel' && d && !d.moved && d.idx !== null) go(d.idx);
  };

  const say = (i: number) => { const c = MAJOR_ARCANA[i], who = taken.get(c.id); return who ? copyFill('{0}（{1}持有）', copyText(c.name), who) : copyText(c.name); };

  return (
    <BondStage index={index} box full>
      <div
        className="bw-cards" style={{ height: ch, perspective: bold ? 1100 : undefined }}
        role="listbox" aria-label={copyText('代表牌')} aria-activedescendant={`tarot-opt-${card.id}`} tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') { e.preventDefault(); go(index - 1); }
          if (e.key === 'ArrowRight') { e.preventDefault(); go(index + 1); }
        }}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      >
        {MAJOR_ARCANA.map((c, i) => {
          const d = i - index, far = Math.abs(d), way = Math.sign(d);
          if (far > 2) return null;
          return (
            <motion.div
              key={c.id} id={`tarot-opt-${c.id}`} data-idx={i} data-center={d === 0 || undefined}
              role="option" aria-selected={d === 0} aria-label={say(i)} onClick={(e) => { if (e.detail === 0) go(i); }} // 读屏点到的走这里；手指点的在松手时处理了
              className="bw-card" style={{ top: 0, width: cw, height: ch, marginLeft: -cw / 2, zIndex: 10 - far }}
              initial={false}
              animate={{ x: way * (cw * 0.58 + (far - 1) * cw * 0.4), y: far * side.y * (channel === 'p5' ? way : 1), rotateY: bold ? -way * side.ry : 0, rotateZ: channel === 'p5' ? way && side.rz : d * side.rz, scale: far ? 0.8 : 1 }}
              transition={bold ? { type: 'spring', stiffness: 420, damping: 36, mass: 0.7 } : { duration: 0 }}
            >
              <div className="bw-front">
                <TarotCardSVG card={c} width={cw} staticCard showOrientationTag={false} />
                <span aria-hidden className="bw-dim" style={{ opacity: taken.has(c.id) ? 0.6 : far ? 0.18 + far * 0.16 : 0 }} />
                {taken.has(c.id) && <b aria-hidden className="bw-held">{copyText('已有人持有')}</b>}
                {d === 0 && !holder && <Sparkles />}
              </div>
            </motion.div>
          );
        })}
      </div>
      <BondPlate
        id={card.id} word={arcanaWord(card.nameEn)} title={copyText(card.name)} badge={<><small>No.</small><b>{card.number}</b></>}
        facts={card.upright.keywords.slice(0, 4).map((k) => copyText(k))}
        text={copyText(card.upright.meaning)} alert={holder && copyFill('这张在{0}手里，滑到别的牌看看。', holder)}
      />
      <Ticks count={count} index={index} label={copyText('代表牌')} text={say(index)} onJump={jump} off={(i) => taken.has(MAJOR_ARCANA[i].id)} />
      <KeyHints items={[copyText('左右滑动挑一张 · 同一组织里每张只能一个人')]} />
    </BondStage>
  );
}

/** 从某张牌开始（没有就从第一张没人持有的开始） */
export const coverflowStart = (tarotId: string | undefined, taken: { has: (id: string) => boolean }): number => {
  const cur = tarotId ? MAJOR_ARCANA.findIndex((c) => c.id === tarotId) : -1;
  return cur >= 0 ? cur : Math.max(0, MAJOR_ARCANA.findIndex((c) => !taken.has(c.id)));
};
