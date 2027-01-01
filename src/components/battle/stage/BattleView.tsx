/**
 * 战斗画面。只管摆和画：数从引擎快照来，按下去的事交给 BattleModal。
 *
 *   ┌ 敌人名牌 ────── 支援（同伴、面具的一句话）┐
 *   │            影子站在台上，头顶是它这回合要干嘛
 *   │   弱点标 ▬▬▬▬ 血条 · 失衡
 *   │ 蝶 / 电视 / 短刀      自己的血和 SP
 *   │                 PERSONA
 *   │             ITEM  ◉  GUARD      ← 张开的玻璃蝶 / 黄旋钮 / 甩开的黑牌
 *   └ 洞察 · 撤退      ATTACK        ┘
 *
 * PERSONA 和 ITEM 是换一张面板，镜头往上抬、那件东西挪到血条左边（见 BattleHero）；技能面板用完不收（原作的「光标记忆」），下一回合接着点。
 */
import { useId, useState, type CSSProperties, type ReactNode } from 'react';
import { AnimatePresence, motion, type MotionStyle } from 'motion/react';
import type { AttributeId, MaskId, PersonaSkill, StatusEffect } from '@/types';
import type { BattleEngine, FoeHp } from '@/battle/engine';
import type { IntentKind } from '@/battle/intents';
import { AFFIX_POOL } from '@/battle/loot';
import { STATUS_LABELS } from '@/constants';
import { copyText, useT } from '@/i18n/core';
import { fitPx } from '@/components/cheer/fit';
import { Tiles } from '@/components/cheer/p5';
import { WeakCutIn } from '@/components/cheer/Shout';
import { Butterfly } from '@/components/hero/Butterfly';
import { HeroFace } from '@/components/hero/Hero';
import { MyFace } from '@/components/hero/MyFace';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { usePackImage } from '@/themepack/runtime';
import { useWordEm } from '@/themepack/wordWidth';
import { Plate } from '@/ui/dialog/Plate';
import { useUiChannel } from '@/ui/useUiChannel';
import { IconBolt, IconCase, IconDown, IconEvilEye, IconGuard, IconInsight, IconMask, IconSword, IconUp, SkillGlyph } from '../warKit';
import { DeathExplosion } from '../cutins';
import { BattleHero, Strike } from './BattleHero';
import { ChanceP4 } from './ChanceP4';
import { AllOutBurst } from './AllOut';
import { Foe } from './Foe';
import { Hall, Tube } from './Hall';
import { Narrate } from './Narrate';
import { PanelP4 } from './PanelP4';
import { useStack } from './useStack';
import './battle.css';

export type BattlePhase = 'battle_start' | 'intro' | 'waiting' | 'animating' | 'defeat';
export type BattlePanel = 'command' | 'persona' | 'item';
export interface BattleSkill {
  key: string;
  type: PersonaSkill['type'];
  name: string;
  desc: ReactNode;
  /** 打伤害的给数，其余给一句效果 */
  power?: number;
  effect?: string;
  /** 数是被蓄力 / 增伤顶高的 */
  hot?: boolean;
  cost: number;
  /** 本来要花 SP，被面具免了 */
  free?: boolean;
  weak?: boolean;
  tags: ReactNode[];
  stars?: ReactNode;
  ready: boolean;
  use: () => void;
}
export interface BattleHelp { key: string; kind: 'hp' | 'sp'; who: string; note: ReactNode; gain: string; use: () => void }
export interface BattleHit { id: number; value: number; hot: boolean; heal?: boolean; /** 总攻击的那一下：数字放到最大 */ grand?: boolean }
export interface BattleViewProps {
  snap: BattleEngine['snapshot'];
  /** 血条上画的对手血量：说到哪一句掉到哪一下，不直接看引擎（它一次就把整回合算完了） */
  foe: FoeHp;
  phase: BattlePhase;
  panel: BattlePanel;
  onPanel: (next: BattlePanel) => void;
  foeName: string;
  foeLevel: number;
  attrNames: Record<AttributeId, string>;
  /** 要显示的血：挨打的那一下先压着，等说到那一句才掉 */
  hp: number;
  mask: { name: string; sub: ReactNode; note?: ReactNode; owner?: string; weak?: boolean; blaze?: boolean };
  /** 面具一格一格的小点 */
  slots: Array<{ id: string; on: boolean; lent?: boolean; /** 画哪张面具 */ mask?: MaskId }>;
  skills: BattleSkill[];
  noSkill: ReactNode;
  help: BattleHelp[];
  basicPower: number;
  busy: boolean;
  /** 开场、收尾的时候不许撤 */
  locked: boolean;
  lines: string[];
  lineIndex: number;
  onAdvance: () => void;
  foeHits: BattleHit[];
  myHits: BattleHit[];
  hurt: boolean;
  /** 总攻击打中了几次：变一次，影子身上炸开一次大的 */
  grand?: number;
  /** 刚打中弱点：影子头上亮一块 WEAK（第一次另有整屏的切入，见 cheer/Shout） */
  weakHit: boolean;
  /** 第一次打中弱点：头顶那块空地喊一个大字 */
  loud: boolean;
  /** 大字已经出来、旁白还没到：面板先收，对话框的位置空着 */
  cut: boolean;
  struck: boolean;
  flash: boolean;
  dying: boolean;
  /** 倒下那一下的炸光，放完就收 */
  burst: boolean;
  /** 刚变成第几形态 */
  form: false | 2 | 3;
  note: string | null;
  onAttack: () => void;
  onGuard: () => void;
  onMask: (dir: 1 | -1) => void;
  onAllOut: () => void;
  onInsight: () => void;
  onRetreat: () => void;
  onLeave: () => void;
}

const IntentGlyph = ({ kind, size = 14 }: { kind: IntentKind; size?: number }) => {
  switch (kind) {
    case 'attack': return <IconSword size={size} />;
    case 'heavy': case 'heavyRelease': return <IconBolt size={size} />;
    case 'buff': return <IconUp size={size} />;
    case 'debuff': return <IconDown size={size} />;
    case 'guard': return <IconGuard size={size} />;
    default: return <IconEvilEye size={size} />;
  }
};
/** 三位数，前面补的 0 印得很淡 */
const Digits = ({ n }: { n: number }) => { const s = String(Math.max(0, Math.round(n))); return <b className="bt-dg">{s.length < 3 && <s aria-hidden>{'0'.repeat(3 - s.length)}</s>}{s}</b>; };
/** 血条：亮的那截马上缩，后面那截慢半拍跟上 */
const Bar = ({ v, max, className = '' }: { v: number; max: number; className?: string }) => {
  const w = { transform: `scaleX(${Math.max(0, Math.min(1, v / Math.max(1, max)))})` };
  return <span className={`bt-bar ${className}`}><i className="bt-lag" style={w} /><i style={w} /></span>;
};
/** 黄频道头像后面的黄圆：轮到自己时，右上角绕着圆印一圈 COMMAND */
const TurnArc = ({ text }: { text: string }) => {
  const id = `arc${useId().replace(/[^a-z0-9]/gi, '')}`;
  return (
    <svg className="bt-arc" viewBox="-50 -50 100 100">
      <circle cx="-3" cy="2" r="36" className="bt-arc2" /><circle r="34" />
      {text && <><path id={id} d="M-40 0A40 40 0 0 1 40 0" /><text textAnchor="middle" textLength={Math.min(92, text.length * 13)} lengthAdjust="spacingAndGlyphs"><textPath href={`#${id}`} startOffset="42%">{text}</textPath></text></>}
    </svg>
  );
};
/** 挨打时划过屏幕的三道爪痕：两头尖、中间鼓 */
const CLAWS = ['M372 20C300 250 190 540 44 806 150 600 262 300 332 40Z', 'M392 236C336 420 250 610 158 772 250 560 316 400 356 262Z', 'M236 8C176 210 90 420-6 596 60 420 140 200 204 22Z'];
const STATUS_BAD: ReadonlySet<StatusEffect['kind']> = new Set(['poison', 'mark', 'fear', 'beguile', 'crit_debuff']);
const Status = ({ list }: { list: StatusEffect[] }) => <>{list.map((e, i) => <li key={`${e.kind}${i}`} data-tone={STATUS_BAD.has(e.kind) ? 'bad' : 'good'}>{copyText(STATUS_LABELS[e.kind].label)}{e.stacks > 1 && `×${e.stacks}`}<small>{e.remainingTurns}</small></li>)}</>;

/** 面板开着的时候换过没有：刚打开那一下，行要等底板切到位；开着换面具就不等 */
const useSwapped = (open: boolean, key: string) => {
  const [was, set] = useState({ open, key, swapped: false });
  if (was.open !== open || was.key !== key) set({ open, key, swapped: open && was.open });
  return was.swapped;
};

/** 指令盘上每个大字有多少地方（几个字宽），够原来那四个词站开；主题包换了更长的词就缩着写，不伸出屏幕 */
const ROOM = { p3: { persona: 4.6, item: 3.9, guard: 3.6, attack: 4.1 }, p4: { persona: 6, item: 6, guard: 3.6, attack: 4.1 }, p5: null, neutral: { persona: 5, item: 5, guard: 5, attack: 5 } };

/** 指令盘的底：张开翅膀的玻璃蝶（换了包里的人就只剩圆盘）/ 带刻度的黄旋钮 / 甩出去的红碎片 */
const WheelArt = ({ skin }: { skin: 'p3' | 'p4' | 'p5' | 'neutral' }) => {
  const own = usePackImage('hero.stand');
  if (skin === 'p3') return <svg aria-hidden className="bt-dial" viewBox="0 0 320 200">{own ? <circle cx="176" cy="98" r="68" /> : <g transform="translate(172 100) rotate(14) scale(1 .8)"><Butterfly x="-180" y="-172" width="360" height="315" halo={3} /></g>}</svg>;
  if (skin === 'p4') return (
    <svg aria-hidden className="bt-dial" viewBox="0 0 320 236">
      <circle cx="160" cy="120" r="94" className="bt-d0" /><circle cx="160" cy="120" r="66" className="bt-d1" />
      <g className="bt-d2">{Array.from({ length: 24 }, (_, i) => <path key={i} d="M160 62v11" transform={`rotate(${i * 15} 160 120)`} />)}</g>
      <circle cx="160" cy="120" r="43" className="bt-d3" /><g className="bt-knob"><path d="M126 138 184 86c5-4 12-1 13 5l1 12-58 52c-5 4-12 2-13-4Z" className="bt-d4" /><path d="M129 140 188 88" className="bt-d5" /></g>
    </svg>
  );
  if (skin === 'p5') return <svg aria-hidden className="bt-dial" viewBox="0 0 340 250">{['M70 128 344-6 330 62Z', 'M70 128 318 82 306 124Z', 'M70 128 344 176 300 214Z', 'M70 128 262 252 196 256Z', 'M70 128 120-14 140-10Z'].map((d, i) => <path key={d} d={d} style={{ '--i': i } as CSSProperties} />)}</svg>;
  return null;
};

export const BattleView = (p: BattleViewProps) => {
  const { snap, foe, panel, foeName, attrNames, mask } = p, phase = p.cut ? 'animating' : p.phase;
  const t = useT(), skin = useUiChannel(), root = useStack();
  const art = skin === 'neutral' ? null : skin, own = usePackImage('hero.stand'), ready = phase === 'waiting', off = p.busy || !ready;
  const talking = phase === 'intro' || phase === 'animating', wordEm = useWordEm('400 100px "Velvet Blue Display"');
  const word = { command: t('battle.command'), persona: t('battle.persona'), attack: t('battle.attack'), guard: t('battle.guard'), item: t('battle.item') };
  const bars = [[foe.hp, snap.shadowMaxHp], [foe.hp2 ?? snap.shadowMaxHp2, snap.shadowMaxHp2], [foe.hp3 ?? snap.shadowMaxHp3, snap.shadowMaxHp3]].filter((b): b is [number, number] => b[1] !== undefined);
  const now = Math.min(foe.phase, bars.length) - 1, [hp, maxHp] = bars[now] ?? [foe.hp, snap.shadowMaxHp];
  const allOut = snap.staggerWindow && !p.dying; // 人都倒了，就别再喊「总攻击窗口」
  const weakName = snap.weaknessHidden ? '？？？' : attrNames[foe.weak]; // 弱点和血一样跟着台词走：没说到换形态那一句，写的仍是原来那一个
  const view = ready ? panel : 'command', swapped = useSwapped(view !== 'command', view === 'persona' ? mask.name : view), formWord = t(p.form === 3 ? 'battle.form3' : 'battle.form2');
  const cmds = [
    { id: 'persona' as const, word: word.persona, note: <>使用技能</>, glyph: <IconMask size={15} />, ok: true, run: () => p.onPanel('persona') },
    { id: 'item' as const, word: word.item, note: p.help.length ? <>同伴支援 {p.help.length}</> : <>没有支援</>, glyph: <IconCase size={15} />, ok: p.help.length > 0, run: () => p.onPanel('item') },
    { id: 'guard' as const, word: word.guard, note: snap.defendSpGain > 0 ? <>减半 · +{snap.defendSpGain} SP</> : <>减半 · 不回 SP</>, glyph: <IconGuard size={15} />, ok: true, run: p.onGuard },
    { id: 'attack' as const, word: word.attack, note: <>普攻 {p.basicPower} 伤害</>, glyph: <IconSword size={15} />, ok: true, run: p.onAttack },
  ];
  return (
    <div ref={root} className="bt-root" data-grand={p.foeHits.some(h => h.grand) || undefined} data-view={view} data-phase={phase} data-shape={p.foeLevel <= 2 ? 'ooze' : p.foeLevel <= 4 ? 'king' : 'lord'} data-struck={p.struck || undefined} data-hard={p.loud || undefined} data-packhero={own ? '' : undefined} data-all={(ready && snap.staggerWindow) || undefined}>
      <div className="bt-scene">
        <Hall skin={skin} />
        {phase !== 'defeat' && (
          <div className="bt-foe" data-dying={p.dying || undefined} data-loud={p.loud || p.weakHit || undefined}>
            <Foe level={p.foeLevel} hurt={p.hurt} weak={snap.weaknessHidden ? undefined : foe.weak} glitch={p.dying || snap.tier === 'mob' ? 0 : snap.tier === 'boss' ? 2 : 1} />
            {art && <Strike skin={art} hurt={p.hurt} />}
            <AllOutBurst n={p.grand ?? 0} />
            {p.burst && <DeathExplosion />}
            {snap.intent && phase !== 'battle_start' && !p.dying && (
              <p key={`${snap.turn}${snap.intent.kind}`} className="bt-intent" data-warn={snap.windup || undefined}><IntentGlyph kind={snap.intent.kind} /><span>{copyText(snap.intent.label)}</span></p>
            )}
            {p.weakHit && <p className="bt-weak">{t('cheer.weak')}</p>}
            <AnimatePresence>{p.loud && <WeakCutIn />}</AnimatePresence>
            <AnimatePresence>{p.foeHits.filter(h => !h.heal).map(h => <Hit key={h.id} hit={h} art={art} />)}</AnimatePresence>
          </div>
        )}
      </div>
      {art === 'p4' && <Tube />}

      <header className="bt-top">
        <div className="bt-plate"><small>Lv<b>{p.foeLevel}</b></small><strong style={{ fontSize: fitPx(foeName, 178, 19) }}>{skin === 'p5' ? <Plate text={foeName} /> : foeName}</strong>{foe.phase >= 2 && <em>{foe.phase === 3 ? 'III' : 'II'}</em>}</div>
        <ul className="bt-tags">
          {snap.berserk && <li data-tone="hot">狂化</li>}
          {snap.affixes.map(a => <li key={a} title={AFFIX_POOL[a].desc}>{copyText(AFFIX_POOL[a].name)}</li>)}
          {snap.staggerImmune > 0 && <li>失衡免疫<small>{snap.staggerImmune}</small></li>}
          <Status list={snap.shadowStatuses} />
        </ul>
      </header>
      <AnimatePresence>
        {p.note && (
          <motion.div key={p.note} role="status" className="bt-nav" initial={{ x: '104%' }} animate={{ x: 0 }} exit={{ x: '104%' }} transition={{ duration: 0.2, ease: [0.2, 0.8, 0.3, 1] }}>
            <i aria-hidden>{t('battle.support')}</i><p>{p.note}</p>{art && <span aria-hidden><HeroFace skin={art} className="bt-nav-face" /></span>}
          </motion.div>
        )}
      </AnimatePresence>
      {snap.comboCount >= 2 && phase !== 'defeat' && <p key={snap.comboCount} className="bt-combo"><b>{snap.comboCount}</b><small>COMBO</small></p>}

      {art && phase !== 'defeat' && <BattleHero skin={art} hurt={p.hurt} />}

      {phase === 'defeat' ? (
        <div className="bt-end">
          <p className="bt-endw">{t('battle.over')}</p><h2>影时间结束</h2>
          <p>体力不支，被迫撤退。<br />对它造成的伤害将被保留——明晚再来。</p>
          <button type="button" className="w-full rounded-xl bg-primary py-3 font-bold text-white" onClick={p.onLeave}>返回</button>
        </div>
      ) : (
        <div className="bt-pad">
          {/* 敌人：弱点标 + 血 + 失衡 */}
          <div className="bt-target">
            <span className="bt-dia" data-known={!snap.weaknessHidden || undefined}><i /><i />{snap.weaknessHidden ? <b>?</b> : <P5AttrGlyph id={foe.weak} size={21} color="currentColor" />}</span>
            <div className="bt-gauge">
              <p><span>弱点 {weakName}</span><b>{hp}<small>/{maxHp}</small></b></p>
              <Bar v={hp} max={maxHp} />
              {bars.length > 1 && <span className="bt-pips" aria-hidden>{bars.map((b, i) => <i key={i} data-on={b[0] > 0 || undefined} data-now={i === now || undefined} />)}</span>}
              {snap.tier !== 'mob' && <div className="bt-stg" data-full={allOut || undefined}><span>{allOut ? '总攻击窗口！' : '失衡'}</span><Bar v={p.dying ? 0 : allOut ? 100 : snap.staggerGauge} max={100} /></div>}
            </div>
          </div>

          {/* 自己 */}
          <div className="bt-me" data-flash={p.flash || undefined}>
            <span className="bt-face" aria-hidden>{art === 'p4' && <TurnArc text={ready ? word.command : ''} />}<MyFace /></span>
            <div className="bt-stat"><p data-k="hp"><small>HP</small><Digits n={p.hp} /><Bar v={p.hp} max={snap.playerMaxHp} /></p><p data-k="sp"><small>SP</small><Digits n={snap.sp} /><span className="bt-bar"><i /></span></p></div>
            <AnimatePresence>{p.myHits.map(h => <Hit key={h.id} hit={h} art={art} mine />)}</AnimatePresence>
          </div>
          <ul className="bt-tags bt-buffs">
            {snap.guardCounterReady && <li data-tone="good">反击预备</li>}
            {snap.chargeActive && <li data-tone="good">蓄力×2</li>}
            {snap.attackBuff && <li data-tone="good">攻击+50%</li>}
            {snap.vulnerableArmed && <li data-tone="good">易伤+30%</li>}
            {snap.attackBoostTurns > 0 && <li data-tone="good">增伤+6<small>{snap.attackBoostTurns}</small></li>}
            {mask.weak && <li data-tone="hot">弱点 ×1.5</li>}
            <Status list={snap.playerStatuses} />
          </ul>

          {ready && snap.staggerWindow && art === 'p4' && <ChanceP4 kill={snap.executeReady} note={snap.executeReady ? <>处决 · {snap.allOutSpCost} SP</> : <>总攻击 · {snap.allOutSpCost} SP</>} off={off || !snap.canAllOut} onTap={p.onAllOut} />}
          {ready && snap.staggerWindow && art !== 'p4' && (
            <button type="button" className="bt-all" data-kill={snap.executeReady || undefined} disabled={off || !snap.canAllOut} onClick={p.onAllOut}>
              <b>{art === 'p5' ? <Tiles text={t(snap.executeReady ? 'battle.kill' : 'battle.allout')} cls="ch5-row" size={24} /> : t(snap.executeReady ? 'battle.kill' : 'battle.allout')}</b>
              <small>{snap.executeReady ? <>残焰将熄——{snap.allOutSpCost} SP 送它谢幕</> : <>总攻击 · {snap.allOutSpCost} SP</>}</small>
            </button>
          )}

          {talking && <div className="bt-say">{!p.cut && <Narrate lines={p.lines} index={p.lineIndex} onAdvance={p.onAdvance} />}</div>}

          {ready && panel === 'command' && (
            <div className="bt-wheel" role="group" aria-label={word.command}>
              <WheelArt skin={skin} />
              {cmds.map((c, i) => (
                <button key={c.id} type="button" className="bt-cmd" data-c={c.id} disabled={off || !c.ok} onClick={c.run} style={{ '--i': i } as CSSProperties}>
                  <b style={{ '--w': fitPx(c.word, 150, 25, 0.98), '--fit': Math.min(1, (ROOM[skin]?.[c.id] ?? 99) / wordEm(c.word, -0.02)).toFixed(2) } as CSSProperties}>{art === 'p5' ? <Tiles text={c.word} cls="ch5-row" size={25} /> : c.word}</b><small>{c.note}</small><i aria-hidden>{c.glyph}</i>
                </button>
              ))}
            </div>
          )}
          {ready && panel !== 'command' && art === 'p4' && (
            <PanelP4 kind={panel} word={panel === 'persona' ? word.persona : word.item} mask={mask} slots={p.slots} skills={p.skills} help={p.help} noSkill={p.noSkill} off={off} onBack={() => p.onPanel('command')} onMask={p.onMask} />
          )}
          {ready && panel !== 'command' && art !== 'p4' && (
            <div className="bt-panel" data-kind={panel}>
              <p aria-hidden className="bt-ghost">{panel === 'persona' ? word.persona : word.item}</p>
              <div className="bt-ph">
                <button type="button" className="bt-back" aria-label="回到指令" onClick={() => p.onPanel('command')}><svg aria-hidden viewBox="0 0 24 24"><path d="M9 14 4 9l5-5M4.500 9H14a5.500 5.500 0 0 1 0 11h-4" /></svg></button>
                {panel === 'persona' ? (
                  <motion.div className="bt-mask" style={{ touchAction: 'pan-y' }} onPanEnd={(_, i) => { if (Math.abs(i.offset.x) > 36 && Math.abs(i.offset.x) > Math.abs(i.offset.y)) p.onMask(i.offset.x < 0 ? 1 : -1); }}>
                    <button type="button" aria-label="上一张面具" disabled={off} onClick={() => p.onMask(-1)}>‹</button>
                    <div data-weak={mask.weak || undefined}>
                      <p>{mask.owner && <small>{mask.owner}</small>}<b>{mask.name}</b>{mask.weak && <em>弱点</em>}{mask.blaze && <em data-blaze title="白昼的勤勉：本面具首个技能免 SP">燃起</em>}</p>
                      <small>{mask.sub}</small>{mask.note && <small>{mask.note}</small>}
                      <span aria-hidden className="bt-dots">{p.slots.map(s => <i key={s.id} data-on={s.on || undefined} data-lent={s.lent || undefined} />)}</span>
                    </div>
                    <button type="button" aria-label="下一张面具" disabled={off} onClick={() => p.onMask(1)}>›</button>
                  </motion.div>
                ) : <p className="bt-pt">同伴支援</p>}
              </div>
              <ul className="bt-rows" key={panel === 'persona' ? mask.name : 'item'} data-swap={swapped || undefined}>
                {panel === 'persona' && (p.skills.length ? p.skills.map((s, i) => (
                  <li key={s.key} style={{ '--i': i } as CSSProperties}>
                    <button type="button" className="bt-row" data-weak={s.weak || undefined} disabled={off || !s.ready} onClick={s.use}>
                      <i aria-hidden><SkillGlyph type={s.type} size={18} /></i>
                      <span><b>{s.name}</b>{(s.tags.length > 0 || s.stars) && <span className="bt-rt">{s.tags.map((x, n) => <em key={n}>{x}</em>)}{s.stars}</span>}<small>{s.desc}</small></span>
                      <span className="bt-rn">{s.power !== undefined ? <b data-hot={s.hot || undefined}>{s.power}{s.weak && <small>×1.5</small>}</b> : <em>{s.effect}</em>}<small data-free={s.free || undefined}>SP {s.cost}</small></span>
                    </button>
                  </li>
                )) : <li className="bt-none">{p.noSkill}</li>)}
                {panel === 'item' && p.help.map((h, i) => (
                  <li key={h.key} style={{ '--i': i } as CSSProperties}>
                    <button type="button" className="bt-row" disabled={off} onClick={h.use}><i aria-hidden><SkillGlyph type={h.kind === 'hp' ? 'heal' : 'charge'} size={18} /></i><span><b>{h.who}</b><small>{h.note}</small></span><span className="bt-rn"><em>{h.gain}</em></span></button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {view === 'command' && (
            <div className="bt-keys">
              {ready && <button type="button" disabled={off || !snap.insightAvailable} onClick={p.onInsight}><i aria-hidden><IconInsight size={15} /></i>洞察<small>{snap.insightCost} SP</small></button>}
              <button type="button" disabled={p.locked} onClick={p.onRetreat}><i aria-hidden><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2.600"><path d="M13 5 6 12l7 7M7 12h13" /></svg></i>撤退</button>
            </div>
          )}
        </div>
      )}

      {p.struck && <svg aria-hidden className="bt-claw" viewBox="0 0 390 844" preserveAspectRatio="none">{CLAWS.map((d) => <g key={d}><path d={d} /><path d={d} className="bt-core" /></g>)}</svg>}
      <AnimatePresence>
        {p.form && <motion.div className="bt-form" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}><b style={{ fontSize: fitPx(formWord, 344, 54, 0.74) }}>{formWord}</b><p>{p.form === 3 ? '第三形态' : '第二形态'}</p></motion.div>}
      </AnimatePresence>
    </div>
  );
};

/** 蹦出来的数字：落点按编号错开，不叠在一起。一位一位地来（动作在 battle.css 里按频道分）：P3R 一格一位弹出来，P4R 从大字中间往下掉，P5R 从小长到大。
 *  描边画在每一位自己的底层，后一位的边不会啃掉前一位 */
const Hit = ({ hit, art, mine }: { hit: BattleHit; art: 'p3' | 'p4' | 'p5' | null; mine?: boolean }) => (
  <motion.b
    aria-hidden className="bt-hit" data-hot={hit.hot || undefined} data-grand={hit.grand || undefined} data-heal={hit.heal || undefined} data-mine={mine || undefined} data-n={hit.value}
    style={{ '--hx': `${(mine ? 20 : 34) + ((hit.id * 37) % 28)}%`, '--hn': String(hit.value).length, rotate: art === 'p5' ? ((hit.id * 29) % 23) - 11 : art === 'p4' ? -4 : 0 } as MotionStyle}
    initial={{ y: 0 }} animate={{ opacity: [1, 1, 0], y: [0, 0, -4, -8, -30] }} exit={{ opacity: 0 }} transition={{ duration: 1.25, times: [0, 0.16, 0.36, 0.74, 1], opacity: { duration: 1.25, times: [0, 0.74, 1] } }}
  >{Array.from(`${hit.heal ? '+' : ''}${hit.value}`).map((c, i) => <i key={i} data-d={c} style={{ '--i': i } as CSSProperties}>{c}</i>)}</motion.b>
);
