/**
 * Lv6 · 终局演出（PRD_FINAL_BOSS §5）
 *
 * 八段：吃惊 → 挑衅 → 禁忌回满 → 碾压 → 玩家反应 → 援军上阵 →
 *       最终觉醒（长按）→ 十八张记录卡 → 总攻击（长按）→ 掉落。
 *
 * 三条硬约束（改的时候别丢）：
 *  ① 阶段推进用显式 phase 并落库，不是一串 setTimeout —— 杀进程重入回到当前段，
 *     不会从头再演一遍，也不会跳过奖励
 *  ② 不提供「跳过演出」：一生一次。D0 只退化动效，流程一步不少
 *  ③ 渲染归 BattleArena（不是 BattleModal）：战斗窗已经关了，这是战斗之后的事
 *
 * 画面 12-26 重画（剧情、台词、上面三条都没动）：台子在 finale/FinaleStage，记录牌在 finale/Records，
 * 说话用各频道的对白框，收尾是各频道自己的总攻击（cheer/Finish）。
 *
 * 台词来源：伪神的 18 条挑衅在显形时随本体一起生成（shadow.responseLines）；
 * 援军鼓励语取该同伴自己的 aiAdvice 首句，没有则按属性走模板——
 * 演出中途不发网络请求，宁可句子朴素也不能卡在最动情的那一段。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useAppStore } from '@/store';
import { RelicInstance, FinalePhase } from '@/types';
import { RELIC_POOL, relicEntryText } from '@/battle/loot';
import {
  pickFinaleRecords, pickFinaleAllies, splitRounds,
  FINALE_ROOM_SP, FINALE_ALLY_SP_CAP, type FinaleCard,
} from '@/utils/finaleRecords';
import { playSound } from '@/utils/feedback';
import { useBoldness } from '@/utils/boldness';
import { HoldButton } from '@/components/battle/HoldButton';
import { FinaleStage, useFinaleScale, type StageAlly } from '@/components/battle/finale/FinaleStage';
import { FLIGHT, Records } from '@/components/battle/finale/Records';
import { LootBack } from '@/components/battle/shows/LootFinale';
import { cardOf } from '@/components/battle/shows/lootCards';
import { useBoardScale } from '@/components/cheer/Cheer';
import { Finish } from '@/components/cheer/Finish';
import { fitPx } from '@/components/cheer/fit';
import { MyFace } from '@/components/hero/MyFace';
import { SuitCard } from '@/components/SuitCard';
import { Murmur, TalkBox } from '@/components/talk/Talk';
import { ModalPortal } from '@/components/ModalPortal';
import { SlotScope } from '@/themepack/SlotScope';
import { formAttr, useUiChannel } from '@/ui/useUiChannel';
import { zClass } from '@/utils/zIndex';
import { useDialogBase } from '@/ui/dialog/base';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import '@/components/cheer/cheer.css';
import '@/components/cheer/finish.css';
import '@/components/battle/shows/loot.css';

interface Props {
  isOpen: boolean;
  onDone: () => void;
}

/** 段①的吃惊 + 段②的挑衅：伪神在这里还没输，语气要撑住 */
const SHOCK_LINE = '……三层。你把三层都打穿了。';
const TAUNT_LINES = (flaw: string) => [
  copyText('不过——你以为这样就结束了？'),
  copyText('我是你写出来的。你写下多少，我就有多少。'),
  copyFill('而你最擅长的事，叫「{0}」。它是你亲手交给我的。', flaw),
];
/** 段⑤玩家反应：第一人称，从「认了」翻到「不对」 */
const RESOLVE_LINES = (flaw: string, name: string) => [
  copyText('……起不来了。手在抖。'),
  copyFill('它说得对。「{0}」——这四个字我自己也想过很多次。', flaw),
  copyText('……不对。'),
  copyText('不是我没走到过。是我一直忘了自己走到过。'),
  copyFill('我不是空的。{0}走过的每一天，都还在。', name),
];

/** 数字从旧的滚到新的 */
const Roll = ({ to, still }: { to: number; still: boolean }) => {
  const [n, setN] = useState(to), at = useRef(to);
  useEffect(() => {
    const from = at.current, t0 = performance.now();
    if (still || from === to) { at.current = to; setN(to); return; }
    let id = 0;
    const tick = (now: number) => { const p = Math.min(1, (now - t0) / 520), v = Math.round(from + (to - from) * (1 - (1 - p) ** 3)); at.current = v; setN(v); if (p < 1) id = requestAnimationFrame(tick); };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [to, still]);
  return <>{n}</>;
};
/** 砸下来的大字 */
const Shout = ({ children, tone, small }: { children: string; tone: 'bad' | 'good'; small?: ReactNode }) => (
  <p className="fn-word" data-tone={tone}><b style={{ fontSize: fitPx(children, 330, 74) }}>{children}</b>{small && <small>{small}</small>}</p>
);

export function FinalBossFinale(props: Props) {
  return <SlotScope slot="battle"><Finale {...props} /></SlotScope>;
}

function Finale({ isOpen, onDone }: Props) {
  const bold = useBoldness();
  const shadow = useAppStore(s => s.shadow);
  const battleState = useAppStore(s => s.battleState);
  const user = useAppStore(s => s.user);
  const activities = useAppStore(s => s.activities);
  const confidants = useAppStore(s => s.confidants);
  const saveFinaleProgress = useAppStore(s => s.saveFinaleProgress);
  const defeatFinalBoss = useAppStore(s => s.defeatFinalBoss);
  const persona = useAppStore(s => s.persona);
  const skin = useUiChannel(), k = useFinaleScale(isOpen), board = useBoardScale(isOpen);

  const flaw = battleState?.finalBossFlaw;
  const flawTitle = flaw?.title ?? copyText('未竟');
  const userName = user?.name ?? copyText('你');

  const [phase, setPhase] = useState<FinalePhase>(battleState?.finalePhase ?? 'shock');
  const [step, setStep] = useState(0);            // 段内行号 / 援军序号
  const [hits, setHits] = useState(battleState?.finaleHits ?? 0);
  const [allySp, setAllySp] = useState(battleState?.finaleAllySp ?? 0);
  const [relic, setRelic] = useState<RelicInstance | null>(null);
  const [flash, setFlash] = useState<'red' | 'white' | null>(null);
  const [bossLine, setBossLine] = useState<string | null>(null);
  const [settling, setSettling] = useState(false);
  const settledRef = useRef(false);
  /** 结算失败（第 17 批）：以前没接错误，写库一失败 settling 永远是 true、长按按钮也锁死，终局卡在这一屏 */
  const [finishError, setFinishError] = useState<string | null>(null);
  /** 换 key 让长按按钮复位（它内部「已完成」的标记不会自己清） */
  const [finishTry, setFinishTry] = useState(0);
  const hitsRef = useRef(hits);
  /** 打出去的是哪几张。null = 还没按存档补记 */
  const consumedRef = useRef<Set<string> | null>(null);
  // ── 只管画面的几样：牌飞到了才算打中，血条、裂纹、换下一轮都等它落地 ──
  const [landed, setLanded] = useState(hits);
  const [hit, setHit] = useState<{ id: number; value: number } | null>(null);
  const [hurt, setHurt] = useState(false);
  const [holding, setHolding] = useState(false);
  const [show, setShow] = useState(false);
  const foe = useRef<HTMLDivElement>(null);
  const timers = useRef<number[]>([]);
  const later = (fn: () => void, ms: number) => { timers.current.push(window.setTimeout(fn, ms)); };
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  // 落库的阶段是唯一事实源，本地 state 只是它的镜像。
  // go() 先改本地再落库，所以这个 effect 在自己触发的那一次上是 no-op；
  // 它真正管的是「重入」——杀进程后 store 里那一段把 UI 拉回去。
  useEffect(() => {
    if (!isOpen) return;
    const p = battleState?.finalePhase;
    if (p && p !== phase) { setPhase(p); setStep(0); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, battleState?.finalePhase]);

  const go = useCallback((next: FinalePhase, extra?: { hits?: number; allySp?: number; playerHp?: number; sp?: number }) => {
    setPhase(next);
    setStep(0);
    void saveFinaleProgress({ phase: next, ...extra });
  }, [saveFinaleProgress]);

  // ── 取数（纯函数，重入后算出同一副牌） ──
  const cards = useMemo(() => pickFinaleRecords(activities), [activities]);
  const rounds = useMemo(() => splitRounds(cards.length), [cards.length]);
  const allies = useMemo(() => pickFinaleAllies(confidants), [confidants]);
  const taunts = shadow?.responseLines ?? [];

  const roundOf = (h: number) => {
    let acc = 0;
    for (let r = 0; r < rounds.length; r++) { acc += rounds[r]; if (h < acc) return r; }
    return rounds.length - 1;
  };
  const roundStart = (r: number) => rounds.slice(0, r).reduce((s, v) => s + v, 0);
  const curRound = roundOf(landed);
  const roundCards = cards.slice(roundStart(curRound), roundStart(curRound) + rounds[curRound]);
  // 存档只记了打掉几张，重入时按顺序把前几张算作打过。
  // 剩下哪些要按「打过没有」来挑：以前总是从最前面去掉几张，先点后面的牌就会留下一张点不动的，凑不满数，终局卡死
  if (!consumedRef.current && cards.length > 0) consumedRef.current = new Set(cards.slice(0, hits).map(c => c.id));
  const gone = (id: string) => !!consumedRef.current?.has(id);

  // ── 段①→②→③→④ 的自动推进（每段有停留，D0 也不跳） ──
  useEffect(() => {
    if (!isOpen) return;
    if (phase === 'shock') {
      playSound('/battle-impact.mp3', 0.5);
      const t = setTimeout(() => go('taunt'), 2100);
      return () => clearTimeout(t);
    }
    if (phase === 'forbidden') {
      playSound('/battle-seal.mp3', 0.9);
      setFlash('red');
      const t1 = setTimeout(() => setFlash(null), 700);
      const t2 = setTimeout(() => go('crush'), 2600);
      return () => { clearTimeout(t1); clearTimeout(t2); };
    }
    if (phase === 'crush') {
      playSound('/battle-impact.mp3', 1);
      setFlash('white');
      const t1 = setTimeout(() => setFlash(null), 420);
      // HP 与 SP 强制到 1：这一下是碾压，不是击败
      const t2 = setTimeout(() => go('resolve', { playerHp: 1, sp: 1 }), 2600);
      return () => { clearTimeout(t1); clearTimeout(t2); };
    }
    if (phase === 'awaken') {
      playSound('/battle-mask-swap.mp3', 0.9);
      setFlash('white');
      const t1 = setTimeout(() => setFlash(null), 620);
      // 一条记录都没有的账号打不到这里，但真到了就别把人卡在空牌桌上
      const t2 = setTimeout(() => go(cards.length > 0 ? 'cards' : 'finish'), 1700);
      return () => { clearTimeout(t1); clearTimeout(t2); };
    }
    // 重入时牌已经打完（杀进程正好卡在最后一张之后）→ 直接收线
    if (phase === 'cards' && cards.length > 0 && hits >= cards.length) {
      const t = setTimeout(() => go('finish'), 600);
      return () => clearTimeout(t);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, isOpen]);

  // ── 段⑥ 援军：逐位上阵，最后一位说完给总额 ──
  const allyList = allies.length > 0 ? allies : null;
  const allyTotal = allyList ? allyList.reduce((s, a) => s + a.sp, 0) : FINALE_ROOM_SP;

  const nextAlly = () => {
    playSound('/dd.mp3', 0.4);
    const n = allyList?.length ?? 1;
    if (step < n - 1) { setStep(step + 1); return; }
    const total = Math.min(FINALE_ALLY_SP_CAP, allyTotal);
    setAllySp(total);
    playSound('/battle-seal.mp3', 0.8);
    go('awaken', { allySp: total, sp: 1 + total });
  };

  // ── 段⑧ 记录卡命中 ──
  // 计数走 ref 不走闭包里的 hits：退场动画那 0.4 秒里旧节点还挂在 DOM 上，
  // 连点会拿到同一份 hits 算出同一个 next，增量就丢了。consumed 再兜一层，
  // 保证同一张牌只算一次。
  const hitCard = (card: FinaleCard) => {
    if (!consumedRef.current || consumedRef.current.has(card.id)) return;
    consumedRef.current.add(card.id);
    const next = hitsRef.current + 1;
    hitsRef.current = next;
    setHits(next);
    setBossLine(taunts[Math.min(next - 1, Math.max(0, taunts.length - 1))] ?? null);
    void saveFinaleProgress({ hits: next });
    // 这一张打掉那条血的几分之几，就跳几点
    const r = roundOf(next - 1), max = [shadow?.maxHp, shadow?.maxHp2, shadow?.maxHp3][r] ?? shadow?.maxHp ?? 100;
    later(() => {
      playSound('/battle-impact.mp3', 0.55);
      setHit({ id: next, value: Math.max(1, Math.round(max / Math.max(1, rounds[r]))) });
      setHurt(true); later(() => setHurt(false), 380);
      // 一轮的最后一张：先让它挨完，再发下一轮
      if (roundOf(next) !== r && next < cards.length) { playSound('/battle-seal.mp3', 0.6); later(() => setLanded(next), bold ? 460 : 0); } else setLanded(next);
    }, bold ? FLIGHT : 0);
    if (next >= cards.length) later(() => go('finish', { hits: next }), 1150);
  };

  const doFinish = async () => {
    if (settling || settledRef.current) return;
    settledRef.current = true;
    setSettling(true);
    setFinishError(null);
    setFlash('white');
    setShow(true);
    playSound('/battle-fanfare.mp3');
    try {
      // defeatFinalBoss 可重入：已终结就直接返回，英雄的证明一生一枚——失败后再按一次是安全的。
      // 先落库再等总攻击演完：演到一半被杀进程，奖励也已经在手里
      const [got] = await Promise.all([defeatFinalBoss(), new Promise((ok) => window.setTimeout(ok, bold ? 1900 : 900))]);
      setRelic(got);
      setPhase('reward');
    } catch (e) {
      console.error('[battle] 终局结算失败', e);
      settledRef.current = false;
      setSettling(false);
      setFinishTry((n) => n + 1);
      setFinishError(`没结算成：${(e instanceof Error ? e.message : String(e)).slice(0, 60)}——再按住一次试试`);
    } finally {
      setFlash(null);
      setShow(false);
    }
  };

  // 不给跳过：返回键 / ESC 只吃掉（以前没接，会漏到底下把塔屏关掉）；奖励已经到手的最后一屏 = 收下
  const { ref } = useDialogBase(isOpen, onDone, phase !== 'reward');

  if (!isOpen) return null;

  // 三条血：刚开场是空的（三层都被你打穿了），「禁忌之力」一条条回满，记录牌再把它们打空
  const bars = rounds.map((n, r) => {
    if (phase === 'shock' || phase === 'taunt' || phase === 'reward') return 0;
    if (phase !== 'cards' && phase !== 'finish') return 1;
    return 1 - Math.max(0, Math.min(n, (phase === 'finish' ? cards.length : landed) - roundStart(r))) / Math.max(1, n);
  });
  const emptied = bars.filter((b) => b <= 0).length;
  const cracks = phase === 'shock' || phase === 'taunt' ? 1 : phase === 'finish' ? 4 : phase === 'cards' ? emptied + (landed > 0 ? 1 : 0) : 0;
  const bossName = shadow?.name ?? '伪神', still = !bold;
  const stageAllies: StageAlly[] = allyList ? allyList.map((a) => {
    const c = confidants.find((x) => x.id === a.id);
    return { id: a.id, attr: a.attr, arcanaId: c?.arcanaId, orientation: c?.orientation, face: c?.avatarAsCardFace ? c.cardFaceDataUrl || c.customAvatarDataUrl || c.linkedProfile?.avatarUrl || undefined : undefined };
  }) : [{ id: 'room' }];
  const front = phase === 'allies' ? step : phase === 'awaken' || phase === 'cards' || phase === 'finish' ? stageAllies.length : -1;
  // 存档里的 HP / SP 到这一段走完才写；画面上当场就变
  const hp = phase === 'crush' ? 1 : battleState?.playerHp ?? 0;
  const sp = phase === 'crush' ? 1 : phase === 'allies' ? 1 + (allyList ? allyList.slice(0, step + 1).reduce((n, a) => n + a.sp, 0) : FINALE_ROOM_SP) : battleState?.sp ?? 0;

  const proof = cardOf({ kind: 'relic', relic: relic ?? { id: 'heroproof', kind: 'heroproof', quality: 'full', value: 0, obtainedAt: '' } });
  const taunting = TAUNT_LINES(flawTitle), waking = RESOLVE_LINES(flawTitle, userName), ally = allyList?.[Math.min(step, (allyList?.length ?? 1) - 1)];
  /** 点一下往下走的三段：整屏都是按钮 */
  const tap = phase === 'taunt' ? () => { playSound('/dd.mp3', 0.4); if (step < taunting.length - 1) setStep(step + 1); else go('forbidden'); }
    : phase === 'resolve' ? () => { playSound('/dd.mp3', 0.4); if (step < waking.length - 1) setStep(step + 1); else go('allies'); }
      : phase === 'allies' ? nextAlly : null;
  const says = (children: ReactNode, last = false, key: string | number = 0) => <TalkBox key={key} side="them" name={bossName} last={last} fresh><span>{children}</span></TalkBox>;
  const nar = (children: ReactNode) => <p className="fn-nar">{children}</p>;

  // portal 到 body：战场页在 PageShell 的 stacking context 内，页内浮层对外只等效
  // z=1，底部导航（z-40）会盖在上面（见 components/ModalPortal.tsx）。
  return (
    <ModalPortal>
    <AnimatePresence>
      <motion.div
        ref={ref} role="dialog" aria-modal="true" aria-label={`终局 · ${bossName}`}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        className={`fn-root fn-${skin === 'neutral' ? 'p0' : skin} fixed inset-0 ${zClass.celebration} overflow-hidden outline-none`}
        data-form={formAttr(skin)} data-ph={phase} data-still={still || undefined} data-hold={holding || undefined}
        style={{ '--u': `${k}px`, '--bk': `${board}px` } as CSSProperties}
      >
        {phase !== 'reward' && <FinaleStage skin={skin} k={k} phase={phase} step={step} bars={bars} cracks={cracks} hurt={hurt} hit={hit} allies={stageAllies} front={front} holding={holding} foe={foe} />}
        {/* 全屏闪：禁忌之力泛红 / 碾压与觉醒的白 */}
        <AnimatePresence>
          {flash && (
            <motion.i
              key={flash} aria-hidden className="fn-flash" data-tone={flash}
              initial={{ opacity: 0.85 }} animate={{ opacity: 0 }} exit={{ opacity: 0 }} transition={{ duration: flash === 'red' ? 0.7 : 0.45 }}
            />
          )}
        </AnimatePresence>
        {tap && <button type="button" className="fn-tapall" onClick={tap} aria-label="点击继续" />}

        {phase !== 'reward' && (
          <header className="fn-top">
            <small>the false god</small>
            <h2 style={{ fontSize: fitPx(bossName, 300, 27) }}>{bossName}</h2>
            <div className="fn-bars">{bars.map((f, i) => <span key={i} style={{ '--i': i } as CSSProperties}><i style={{ transform: `scaleX(${f})` }} /></span>)}</div>
          </header>
        )}

        {phase === 'forbidden' && <Shout tone="bad">禁 忌 之 力</Shout>}
        {phase === 'crush' && <p className="fn-one"><span><small>HP</small><b>1</b></span><span><small>SP</small><b>1</b></span></p>}
        {phase === 'awaken' && <Shout tone="good">觉 醒</Shout>}
        {phase === 'allies' && <p className="fn-with"><small>they stand with you</small></p>}

        {phase !== 'reward' && (
          <div className="fn-foot">
            {phase !== 'cards' && phase !== 'finish' && (
              <p className="fn-my">
                <MyFace /><b>{userName}</b>
                <span data-k="hp"><small>HP</small><Roll to={hp} still={still} /></span>
                <span data-k="sp"><small>SP</small><Roll to={sp} still={still} />{phase === 'allies' && (ally?.sp ?? FINALE_ROOM_SP) > 0 && <em key={step}>+{ally ? ally.sp : FINALE_ROOM_SP}</em>}</span>
              </p>
            )}
            {phase === 'shock' && <>{nar('它的轮廓上裂开了一道缝。')}{says(SHOCK_LINE)}</>}
            {phase === 'taunt' && says(taunting[step], true, step)}
            {phase === 'forbidden' && <>{nar('三条血——全部回满了。')}{says('我不需要赢。我只需要你停下。')}</>}
            {phase === 'crush' && <TalkBox side="them" fresh><>一击。体力剩 1，SP 剩 1。<br />它没有杀你——它要你看着自己站不起来。</></TalkBox>}
            {phase === 'resolve' && <div key={step} className="fn-mind" data-lit={step >= 2 || undefined}><Murmur>{waking[step]}</Murmur></div>}
            {phase === 'allies' && (
              <TalkBox key={step} side="them" name={ally ? ally.name : '靛蓝色房间'} time={ally && copyFill('羁绊 Lv{0}', ally.intimacy)} last fresh>
                <span>{ally ? ally.line : '你一个人爬完了整座塔。房间记得每一晚——现在换它借你力气。'}</span>
              </TalkBox>
            )}
            {phase === 'awaken' && <TalkBox side="them" fresh>SP 回到了 {1 + allySp}。<br />你身后站了一排人。</TalkBox>}
            {tap && <p aria-hidden className="fn-next">{phase === 'allies' && allyList ? `${step + 1} / ${allyList.length}` : '点击继续'}</p>}
            {phase === 'cards' && (
              <>
                <p key={`r${curRound}`} className="fn-round">round {curRound + 1} / {rounds.length}</p>
                <div className="fn-back-talk">{bossLine && <p key={bossLine}>「{bossLine}」</p>}</div>
                <p className="fn-how">点一张记录——它挡不住自己写下的东西（{hits} / {cards.length}）</p>
                {roundCards.length > 0
                  ? <Records key={`c${curRound}`} cards={roundCards} gone={gone} still={still} target={foe} onHit={hitCard} />
                  : <p className="fn-how">这一轮打空了……</p>}
              </>
            )}
            {phase === 'finish' && (
              <>
                <TalkBox side="them" fresh>
                  <span className="fn-para">
                    {flaw && <span className="fn-dim">它写给你的结论是「{flaw.title}」——<br />「{flaw.verdict}」</span>}
                    三条血都空了。它跪在那里，还在张嘴。<br />该由你来结束这句话了。
                  </span>
                </TalkBox>
                <HoldButton key={finishTry} className="fn-hold" label="总 攻 击" holdMs={1400} disabled={settling} onHold={setHolding} onComplete={() => void doFinish()} />
                {finishError && <p role="alert" className="fn-err">{finishError}</p>}
              </>
            )}
          </div>
        )}

        {/* ── 掉落 ── */}
        {phase === 'reward' && (
          <div className={`fn-reward lt-root lt-${skin === 'neutral' ? 'p0' : skin} rt-root rt-${skin === 'neutral' ? 'p0' : skin}`} data-still={still || undefined}>
            <div className="ch-b lt-end" style={{ '--k': board } as CSSProperties}><LootBack skin={skin} cards={[proof]} say="HIDDEN RELIC" /></div>
            {(skin === 'p3' || skin === 'neutral') && <div aria-hidden className="fn-relic"><SuitCard {...proof.art} /></div>}
            <div className="fn-got">
              <h2>{RELIC_POOL.heroproof.name}</h2>
              <p><b>{relic ? relicEntryText(relic) : 'SP 消耗 −5 · 攻击 +20%'}</b></p>
              <p>它不是从伪神身上掉下来的。<br />是你走到这里的那些天，自己攒出来的。</p>
              <p className="fn-how">去「战备 → 遗物」里把它装上。</p>
              <button type="button" className="fn-hold" onClick={onDone}><span>收下</span></button>
            </div>
          </div>
        )}
        <Finish open={show} by={persona?.name ?? userName} damage={[shadow?.maxHp, shadow?.maxHp2, shadow?.maxHp3].reduce<number>((n, v) => n + (v ?? 0), 0) || null} />
      </motion.div>
    </AnimatePresence>
    </ModalPortal>
  );
}
