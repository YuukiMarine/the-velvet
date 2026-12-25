/**
 * LootReveal —— 战利品揭示仪式（R17 #2/#5：告别「toast 一闪当没掉」）。照三作的 Shuffle Time 画。
 *
 * 两种开场：
 *   · chest（月匣）＝开匣：匣子震 → 爆光 → 牌从匣心弹出来；
 *   · elite/golden/boss（强敌/金色/心魔）＝抽牌：牌背从屏下飞进来。
 * 共通主体：一张张点翻（手停 5 秒，剩下的自己连翻）。翻开的那张亮着，底下的铭牌写它是什么、有什么用；翻过的可以点回来看。
 * 终幕：战斗来源在全翻后进入 MG——水波纹环爆 + 巨字，东西连效果一起列出来（shows/LootFinale.tsx）；
 * 月匣走轻收尾（收下按钮），胜利语气的大字只留给战斗。
 *
 * 层级：zClass.celebration——压过塔屏与战斗；
 * 心魔流程是 reveal 关闭后才拉 VictoryModal，两者不同帧共存。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import type { LootDrop } from '@/battle/loot';
import { BondPlate, BondStage, KeyHints, Sparkles } from '@/components/cooperation/wall/BondStage';
import { CardReverse, SuitCard } from '@/components/SuitCard';
import { copyTable, copyText, useT } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { inSlot } from '@/themepack/SlotScope';
import { useDialogBase } from '@/ui/dialog/base';
import { formAttr, useUiChannel } from '@/ui/useUiChannel';
import { useBoldness } from '@/utils/boldness';
import { playSound } from '@/utils/feedback';
import { zClass } from '@/utils/zIndex';
import { showIn } from '@/components/cheer/showIn';
import { LootFinale } from './shows/LootFinale';
import { cardOf } from './shows/lootCards';
import './shows/loot.css';

export type LootRevealSource = 'chest' | 'elite' | 'golden' | 'boss';

interface Props {
  open: boolean;
  source: LootRevealSource;
  drops: LootDrop[];
  sp?: number;
  onClose: () => void;
}

const SOURCE_LABEL: Record<LootRevealSource, string> = copyTable({
  chest: '月匣开启',
  elite: '强敌讨伐',
  golden: '金色回响',
  boss: '心魔讨伐',
});
/** 最后一张翻开后留多久看牌；性急的点空白处就走 */
const READ_MS = 2400;
/** 终幕刚铺开的一下不接点击：翻牌那一下点得急，会把它直接点没 */
const HOLD_MS = 500;

/** 月匣：两道箍、一把月牙锁，缝里漏光 */
const MoonCase = () => (
  <svg className="lt-box" viewBox="0 0 220 190" aria-hidden>
    <g className="lt-lid"><path className="t" d="M48 28 60 14h100l12 14Z" /><path className="a" d="M20 84 48 28h124l28 56Z" /><path className="s" d="M52 84 68 28h22L78 84ZM142 84 130 28h22l16 56Z" /></g>
    <path className="g" d="M16 84h188v11H16Z" />
    <path className="b" d="M16 95h188v70l-13 14H29l-13-14Z" /><path className="s" d="M52 95h26v84H52ZM142 95h26v84h-26Z" />
    <path className="e" d="M48 28 60 14h100l12 14 28 56 4 11v70l-13 14H29l-13-14V95l4-11ZM16 84h188M16 95h188M48 28h124" />
    <circle className="k" cx="110" cy="104" r="25" /><path className="m" d="M116 90a15 15 0 1 0 9 22 12.500 12.500 0 0 1-9-22Z" />
  </svg>
);

function LootRevealInner({ open, source, drops, sp = 0, onClose }: Props) {
  const t = useT(), channel = useUiChannel(), bold = useBoldness();
  const cards = useMemo(() => drops.map(cardOf), [drops]);
  const isChest = source === 'chest', label = copyText(SOURCE_LABEL[source]);
  const [phase, setPhase] = useState<'case' | 'draw' | 'finale'>(isChest ? 'case' : 'draw');
  const [up, setUp] = useState<boolean[]>([]);
  /** 铭牌上是第几张；还没翻过是 -1 */
  const [at, setAt] = useState(-1);
  /** 手停了 5 秒：剩下的自己翻 */
  const [auto, setAuto] = useState(false);
  const finaleAt = useRef(0);
  const allUp = up.length === cards.length && up.every(Boolean), left = cards.length - up.filter(Boolean).length;

  // 开场复位（open 沿）
  useEffect(() => {
    if (!open) return;
    setPhase(isChest ? 'case' : 'draw');
    setUp(cards.map(() => false));
    setAt(-1);
    setAuto(false);
    playSound(isChest ? '/battle-seal.mp3' : '/ui-menu.mp3', 0.55);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // 月匣：震 1.05s 后爆开进入抽牌
  useEffect(() => {
    if (!open || phase !== 'case') return;
    const timer = setTimeout(() => { setPhase('draw'); playSound('/battle-impact.mp3', 0.45); }, bold ? 1050 : 400);
    return () => clearTimeout(timer);
  }, [open, phase, bold]);

  const turn = (i: number) => {
    setUp((prev) => prev.map((x, k) => x || k === i));
    setAt(i);
  };

  // 抽牌阶段手停 5s 还没翻完 → 自动连翻（懒人保险，也是演出兜底）
  useEffect(() => {
    if (!open || phase !== 'draw' || allUp || cards.length === 0) return;
    const timer = setTimeout(() => { setAuto(true); turn(Math.max(0, up.indexOf(false))); }, auto ? 300 : 5000);
    return () => clearTimeout(timer);
  }, [open, phase, allUp, up, at, auto, cards.length]);

  const enterFinale = useCallback(() => {
    finaleAt.current = Date.now();
    setPhase('finale');
    playSound('/battle-fanfare.mp3', 0.55);
  }, []);

  // 全翻 → 战斗来源入终幕；月匣停在确认。翻完最后一张要给人读牌的时间，来回点着看就一直等
  useEffect(() => {
    if (!open || phase !== 'draw' || !allUp || cards.length === 0 || isChest) return;
    const timer = setTimeout(enterFinale, READ_MS);
    return () => clearTimeout(timer);
  }, [open, phase, allUp, at, cards.length, isChest, enterFinale]);

  /**
   * 收尾中（第 17 批）：这层淡出的那一下还盖在已经弹出的领奖屏上面，点击会被它吃掉；
   * 切后台时淡出停住，就成了一层看不见、点不透的罩子（用户反馈「结算点不动」的一种）。收尾一开始就让它不接点击。
   */
  const [closing, setClosing] = useState(false);
  useEffect(() => { if (open) setClosing(false); }, [open]);
  const handleDone = () => {
    if (!isChest && phase !== 'finale' && !allUp) return; // 战斗来源必须走完仪式
    setClosing(true);
    onClose();
  };
  // 返回键 / ESC = 收下（没走完仪式时 handleDone 自己会挡住）。收尾一开始就撒手：
  // 淡出那一下再按一次，不能又收一遍；焦点也好让给紧接着弹出来的领奖屏
  const { ref } = useDialogBase(open && !closing, () => { if (phase !== 'case') handleDone(); });

  const tapCard = (i: number) => {
    if (phase !== 'draw') return;
    if (!up[i]) playSound('/ui-menu.mp3', 0.5);
    turn(i);
  };
  const tapBack = () => {
    if (phase === 'finale') { if (Date.now() - finaleAt.current > HOLD_MS) handleDone(); }
    else if (phase === 'draw' && allUp && !isChest && cards.length > 0) enterFinale();
  };

  if (!open) return null;

  const now = cards[at], draw = <><small>{t('loot.draw')}</small><b>{left}</b></>;
  const shuffle = t('loot.shuffle'), ghost = isChest ? t('loot.case') : shuffle;

  // portal 到 body：仪式层不吃页面内容层的层叠上下文（否则底导会浮在终幕上）
  return createPortal(
    <motion.div
      ref={ref} role="dialog" aria-modal="true" aria-label={label}
      data-form={formAttr(channel)} data-phase={phase} data-still={!bold || undefined} data-testid="loot-reveal"
      initial={{ opacity: 0 }} animate={showIn(channel, 0.16)} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}
      className={`lt-root lt-${channel === 'neutral' ? 'p0' : channel} fixed inset-0 ${zClass.celebration} outline-none`}
      style={{ pointerEvents: closing ? 'none' : undefined }}
      onClick={tapBack}
    >
      <p role="status" className="sr-only">{phase === 'finale' ? cards.map((c) => `${c.name}：${c.text}`).join('；') : now ? `${now.name}，${now.facts.join('，')}，${now.text}` : ''}</p>
      {phase === 'finale' ? <LootFinale cards={cards} source={label} sp={sp} /> : (
        <BondStage index={Math.max(0, at)} full className="lt-stage">
          <span aria-hidden className="lt-ghost">{ghost.split(' ').map((w, i) => <b key={i}>{w}</b>)}</span>
          <header className="lt-head"><b>{label}</b>{sp > 0 && <em>+{sp} SP</em>}</header>
          <div className="lt-cards" data-n={Math.min(cards.length, 4)} data-from={isChest ? 'case' : 'below'}>
            <AnimatePresence>
              {phase === 'case' && <motion.span key="case" className="lt-case" exit={bold ? { scale: 1.55, opacity: 0, transition: { duration: 0.22 } } : { opacity: 0 }}><MoonCase /></motion.span>}
            </AnimatePresence>
            {phase === 'draw' && isChest && <span aria-hidden className="lt-flash" />}
            {phase === 'draw' && cards.map((c, i) => (
              <button
                key={i} type="button" data-plain className="lt-card" data-kind={c.kind} data-up={up[i] || undefined} data-on={at === i || undefined}
                style={{ '--i': i } as CSSProperties} aria-label={up[i] ? c.name : `翻开第 ${i + 1} 张牌`} aria-pressed={at === i}
                onClick={(e) => { e.stopPropagation(); tapCard(i); }}
              >
                <span className="lt-fly"><span className="lt-turn"><span className="lt-back"><CardReverse /></span><span className="lt-face"><SuitCard {...c.art} /></span></span>{at === i && bold && <Sparkles />}</span>
                {up[i] && <span className="lt-name">{c.name}</span>}
              </button>
            ))}
          </div>
          {phase === 'case' ? <BondPlate id="case" word={t('loot.case')} title={label} />
            : now ? <BondPlate id={`c${at}`} word={t(now.word)} title={now.name} badge={draw} facts={now.facts} text={now.text} />
              : <BondPlate id="start" word={shuffle.split(' ')[0]} title={label} badge={draw} text={copyFill('战利品 ×{0}', cards.length)} />}
          <div className="lt-foot">
            {isChest && allUp && phase === 'draw' ? <button type="button" className="lt-ok bg-primary font-bold text-white" onClick={handleDone}>收下</button>
              : phase === 'draw' && <KeyHints items={allUp ? [<>点牌再看一眼</>, <>点按收束</>] : [<>点卡翻开</>]} />}
          </div>
        </BondStage>
      )}
    </motion.div>,
    document.body,
  );
}

export const LootReveal = inSlot('battle', LootRevealInner);
