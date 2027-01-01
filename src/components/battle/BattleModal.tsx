/**
 * 逆影战场 · 战斗界面（引擎 v2 驱动版，批1 重写）
 *
 * 职责边界：本组件只做「演出与输入」——
 *  - 所有战斗逻辑在 src/battle/engine.ts（纯引擎，可模拟战复测）
 *  - 引擎 act() 返回 { lines, fx, persist }：叙事逐行播放，fx 按 atLine 对齐触发演出，
 *    persist 补丁写回 store（store 是跨 session 的事实源，引擎是战斗内的事实源）
 *
 * 引擎 v2 玩法：出战位面具（B案·自由切换）/ 意图明牌+洞察 / 1More / 失衡→总攻击QTE /
 * 五维克制环 / 双向打断 / 格挡反击 / 回合压力 / 二形态差分
 * 第 8 轮：借来的面具（组织队友展示的面具，每周带进 3 场；一场里第一次用时记一场）排在面具切换栏的最后一格，
 *         ‹ › 或左右划切过去，技能区换成借来的技能；出战位（防御克制、自己面具的被动）不变
 */
import { useState, useEffect, useCallback, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'motion/react';
import type { MarkName } from '@/ui/marks';
import { useAppStore, toLocalDateKey } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { zClass } from '@/utils/zIndex';
import { inSlot } from '@/themepack/SlotScope';
import { useDialogBase } from '@/ui/dialog/base';
import { formAttr, useUiChannel } from '@/ui/useUiChannel';
import { copyTable, copyText } from '@/i18n/core';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AttributeId, PersonaSkill, MobSpec } from '@/types';
import { triggerLightHaptic, playSound } from '@/utils/feedback';
import { SKILL_EFFECT_MAP } from '@/constants';
import { useBoldness } from '@/utils/boldness';
import { BattleEngine, PlayerActionInput, FxEvent, TurnResult, type BorrowedSetup, type FoeHp } from '@/battle/engine';
import { battleFeatsOf, withFeats } from '@/battle/feats';
import { BORROW_BATTLES_PER_WEEK, borrowNow, borrowedSkillCost } from '@/utils/orgBorrow';
import { borrowMultNow, markBorrowBattle } from '@/services/borrowMask';
import { QTE_FALLBACK_MULT, healAmount, BASIC_ATTACK_POWER, maskBondTier, FATE_GLIMPSE_ADD } from '@/battle/numbers';
import { aggregateRelicMods, AFFIX_POOL } from '@/battle/loot';
import { pickMemoryLine, SUMMON_FALLBACK } from '@/battle/memoryLines';
import { ammoFromActivities, blazingAttrsToday } from '@/battle/preparation';
import { MasteryStars } from '@/components/battle/ArsenalModal';
import { BattleStartOverlay } from '@/components/battle/BattleStartOverlay';
import { TugQTE } from '@/components/battle/TugQTE';
import { Finish } from '@/components/cheer/Finish';
import { BattleOver, EyeCut, MaskFlash, OneMoreFlash } from '@/components/cheer/Shout';
import { AllOutRush, RUSH_MS } from '@/components/battle/stage/AllOut';
import { maskOf } from '@/constants/masks';
import { BattleView, type BattleHelp, type BattlePanel, type BattlePhase, type BattleSkill, type BattleViewProps } from '@/components/battle/stage/BattleView';
import { useBattleSupport } from '@/components/battle/stage/useBattleSupport';
import { copyFill } from '@/i18n/source';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onVictory: () => void;
  /** 塔内小影/精英遭遇战（批2）：临时敌人，不落 shadows 表；结束走 onEncounterEnd */
  encounter?: { mob: MobSpec; level: number } | null;
  onEncounterEnd?: (outcome: 'victory' | 'defeat' | 'retreat') => void;
}

const ATTR_IDS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];

/** 技能名旁边的类型小签 */
const SKILL_TAG: Record<PersonaSkill['type'], string> = copyTable({ damage: '伤害', crit: '暴击', buff: '增伤', debuff: '易伤', charge: '蓄力', heal: '回复', attack_boost: '攻击增益' });

/** 整屏的换面具特写（12-31 作者：弹窗太影响操作）：只在每天第一次、或者刚进一个新区层时放一次，其余时候是一道光 */
const MASK_INTRO_KEY = 'battle.maskIntro.v1';
const maskIntroDue = (stratumId: string | undefined): boolean => {
  const now = `${toLocalDateKey()}|${stratumId ?? ''}`;
  try {
    if (localStorage.getItem(MASK_INTRO_KEY) === now) return false;
    localStorage.setItem(MASK_INTRO_KEY, now);
    return true;
  } catch { return false; }
};
/** 「总攻击」定格停多久 */
const FINISH_MS = 1700;

const MASK_PASSIVE_HINT: Record<AttributeId, string> = copyTable({
  knowledge: '弱点攻击 +2',
  guts: '暴击率 +15%',
  dexterity: '每 5 次技能追加行动',
  kindness: '致命伤保留 1 HP（每场一次）',
  charm: '首个技能免 SP',
});

function BattleModalInner({ isOpen, onClose, onVictory, encounter, onEncounterEnd }: Props) {
  const {
    user, persona, shadow, battleState, attributes, settings,
    endBattleSession, saveBattleState, equipMask,
    stratum, towerRecordBattleStats,
  } = useAppStore(useShallow(s => ({ user: s.user, persona: s.persona, shadow: s.shadow, battleState: s.battleState, attributes: s.attributes, settings: s.settings, endBattleSession: s.endBattleSession, saveBattleState: s.saveBattleState, equipMask: s.equipMask, stratum: s.stratum, towerRecordBattleStats: s.towerRecordBattleStats })));
  const bold = useBoldness();
  const isEncounter = !!encounter;

  // ── 引擎实例与渲染版本 ──────────────────────────────────
  const engineRef = useRef<BattleEngine | null>(null);
  const [, setVersion] = useState(0);
  const bump = () => setVersion(v => v + 1);

  // ── 叙事与阶段 ──────────────────────────────────────────
  const [phase, setPhase] = useState<BattlePhase>('intro');
  const [narLines, setNarLines] = useState<string[]>([]);
  const [narIndex, setNarIndex] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);
  const fxBatchRef = useRef<FxEvent[]>([]);
  const firedFxRef = useRef<Set<number>>(new Set());
  const pendingOutcomeRef = useRef<'ongoing' | 'victory' | 'defeat'>('ongoing');
  /** 正在结算 / 播叙事的同步锁：isAnimating 要等重渲染才生效，手快连点两下时第二下看到的还是旧值，会把引擎多推一回合 */
  const busyRef = useRef(false);
  const actionsTakenRef = useRef(0);
  /** 第 8 轮：这一场已经把「借来的面具」记进本周场数了 */
  const borrowCountedRef = useRef(false);
  /** 弱点演出已在点击瞬间预触发（验收反馈：WEAK 应即点即现，不等叙事行） */
  const weakPreFiredRef = useRef(false);

  // ── 演出状态 ────────────────────────────────────────────
  const [showRetreatConfirm, setShowRetreatConfirm] = useState(false);
  const [isHurt, setIsHurt] = useState(false);
  const [showWeak, setShowWeak] = useState(false);
  const [weakCutIn, setWeakCutIn] = useState(false);
  /** 弱点大字刚出、这一下还没存完档：面板先撤，台面当场到位。原作这里是硬切，字钉在画面上不动 */
  const [striking, setStriking] = useState(false);
  const firstWeakHitRef = useRef(false);
  const [damageNums, setDamageNums] = useState<Array<{ id: number; value: number; isWeak: boolean; isHeal?: boolean; grand?: boolean }>>([]);
  const [playerDamageNums, setPlayerDamageNums] = useState<Array<{ id: number; value: number; isCrit: boolean }>>([]);
  const damageIdRef = useRef(0);
  const [displayPlayerHp, setDisplayPlayerHp] = useState<number | null>(null);
  /**
   * 血条上显示的对手血量：叙事播到哪一下就掉到哪一下。引擎是一次算完整回合的，直接拿结果去画，
   * 一开口血条就见底，后面还在念「它发动了攻击」——看着就是「血到 0 了却打不死」。null = 直接看引擎。
   */
  const [displayFoe, setDisplayFoe] = useState<FoeHp | null>(null);
  const [hpBarFlash, setHpBarFlash] = useState(false);
  const [shadowAttackAnim, setShadowAttackAnim] = useState(false);
  // 变身闪屏：变成第几形态（2 / 3）；false = 不闪
  const [phase2Animation, setPhase2Animation] = useState<false | 2 | 3>(false);
  const [showBattleFinishAnim, setShowBattleFinishAnim] = useState(false);
  const [showDeathExplosion, setShowDeathExplosion] = useState(false);
  /** 倒下了：炸光只放一下，人倒下以后就不再站起来（最后那句话是它不在场上时说的） */
  const [fallen, setFallen] = useState(false);
  const [oneMoreFlash, setOneMoreFlash] = useState(false);
  const [allOutCutIn, setAllOutCutIn] = useState(false);
  /** 总攻击的连斩正在放；放完接定格，定格上写这一下一共打了多少 */
  const [rush, setRush] = useState(false);
  const [allOutDmg, setAllOutDmg] = useState<number | null>(null);
  /** 旁白念到总攻击的伤害那一句时，影子身上炸开一次大的 */
  const grandRef = useRef(false);
  const [grand, setGrand] = useState(0);
  const [maskCutIn, setMaskCutIn] = useState<{ attr: AttributeId; full: boolean } | null>(null);
  const [qteOpen, setQteOpen] = useState(false);
  /** 指令盘 / 技能 / 同伴支援。技能面板用完不收（光标记忆），下一回合接着点 */
  const [panel, setPanel] = useState<BattlePanel>('command');
  const { support, callSupport } = useBattleSupport();
  const skin = useUiChannel();
  const [confidantSupportToast, setConfidantSupportToast] = useState<string | null>(null);
  /** 第 9 轮：面具切换栏的一句提示（同调来的第六张本周用完了，左右切换跳过它时说一声） */
  const [maskHint, setMaskHint] = useState<string | null>(null);
  const maskHintTimer = useRef<number | undefined>(undefined);
  const flashMaskHint = (text: string) => {
    setMaskHint(text);
    window.clearTimeout(maskHintTimer.current);
    maskHintTimer.current = window.setTimeout(() => setMaskHint(null), 1800);
  };
  useEffect(() => () => window.clearTimeout(maskHintTimer.current), []);

  const attrNamesMap = settings.attributeNames as Record<AttributeId, string>;
  const snap = engineRef.current?.snapshot ?? null;

  /** 这一屏真的画出来了（开场那一帧引擎还没建好） */
  const shown = isOpen && !!persona && !!battleState && !!snap && (isEncounter || !!shadow);
  /** 开场 / 收尾 / 拔河这几段不许撤退 */
  const noRetreat = phase === 'battle_start' || showBattleFinishAnim || qteOpen;
  // 返回键 / ESC：翻着技能或支援时先回指令盘；再按才是撤退（确认窗开着时归它自己管，再按一次就是「继续战斗」）
  const leaveRef = useRef<() => void>(() => {});
  const { ref } = useDialogBase(shown, () => { if (phase === 'waiting' && panel !== 'command') setPanel('command'); else leaveRef.current(); });

  // 登塔统计回写（回顾用）：任何一场战斗收尾时调用一次
  const recordTowerStats = useCallback(() => {
    const engine = engineRef.current;
    if (!engine || !stratum) return;
    void towerRecordBattleStats({
      damage: engine.totalDamageDealt,
      maxHit: engine.maxSingleHit,
      weaknessHits: engine.weaknessHits,
    });
  }, [stratum, towerRecordBattleStats]);

  // 批4 §6.8 战场成就：离场时按引擎事实记壮举、解锁成就（去重，重复调用无害）。
  // 壮举本身在每回合落库时就写进战况了（persistResult），中途被杀也丢不了；解锁和弹窗留到这里，免得打到一半盖一层庆祝
  const recordFeats = useCallback((won: boolean) => {
    const s = engineRef.current?.snapshot;
    if (!s) return;
    battleFeatsOf(s, won).forEach(f => void useAppStore.getState().recordBattleFeat(f));
  }, []);

  // ── 开场：建引擎 + 叙事 ─────────────────────────────────
  useEffect(() => {
    if (!isOpen) {
      engineRef.current = null;
      setPhase('intro'); setNarLines([]); setNarIndex(0);
      setIsAnimating(false); setShowRetreatConfirm(false);
      setIsHurt(false); setShowWeak(false); setWeakCutIn(false); setStriking(false);
      firstWeakHitRef.current = false;
      setDamageNums([]); setPlayerDamageNums([]);
      setDisplayPlayerHp(null); setHpBarFlash(false);
      setShadowAttackAnim(false); setPhase2Animation(false);
      setShowBattleFinishAnim(false); setShowDeathExplosion(false); setFallen(false);
      setOneMoreFlash(false); setAllOutCutIn(false); setRush(false); setAllOutDmg(null); grandRef.current = false; setMaskCutIn(null);
      setQteOpen(false); setPanel('command');
      fxBatchRef.current = []; firedFxRef.current = new Set();
      pendingOutcomeRef.current = 'ongoing';
      busyRef.current = false;
      setDisplayFoe(null);
      actionsTakenRef.current = 0;
      return;
    }
    if (!persona || !battleState) return;
    if (!isEncounter && !shadow) return;
    // 塔模式下 HP 跨节点持续，每日回满只发生在 enterTowerToday（旧单影模型的进场自动开 session 已删）
    const bs = useAppStore.getState().battleState!;
    const sh = useAppStore.getState().shadow!;

    // 同伴 damage_plus 汇总
    const damagePlus = Object.fromEntries(ATTR_IDS.map(a => [a, 0])) as Record<AttributeId, number>;
    for (const c of useAppStore.getState().confidants) {
      if (c.archivedAt) continue;
      for (const b of c.buffs) {
        if (b.kind === 'damage_plus' && b.attribute) damagePlus[b.attribute] += b.value;
      }
    }

    const attrLevels = Object.fromEntries(
      attributes.map(a => [a.id, a.unlocked === false ? 0 : (a.level ?? 1)])
    ) as Record<AttributeId, number>;
    // R18：普攻固定 8 点（可暴击）；原「五维等级和」退役
    const basicAttackPower = BASIC_ATTACK_POWER;
    const personaNames = Object.fromEntries(
      ATTR_IDS.map(a => [a, persona.attributePersonas?.[a]?.name ?? copyText('反抗者')])
    ) as Record<AttributeId, string>;
    // 出战位：优先佩戴面具，否则等级最高的属性
    const initialMask = persona.equippedMaskAttribute
      ?? ATTR_IDS.reduce((best, a) => (attrLevels[a] > attrLevels[best] ? a : best), 'knowledge' as AttributeId);

    // 登塔 session 增益 / 被夺先手（事件来源，boss 与小影战通用）
    const towerTs = stratum && bs.towerSession && bs.towerSession.dateKey === toLocalDateKey() ? bs.towerSession : undefined;
    const sessionAddPct = towerTs?.buffs.reduce((sum, b) => sum + (b.addPct ?? 0), 0) ?? 0;
    const firstStrikeStolen = !!towerTs?.pendingFirstStrike;

    // ── 批4 日常闭环：弹药 / 记账联动 / 同伴庇护 ──
    const stG = useAppStore.getState();
    const ammoAddPct = ammoFromActivities(stG.activities, toLocalDateKey());
    // 和记账页同一套周期与口径；这一期还一笔没记的不算「守在预算里」（第 38 批 r）
    const stance = stG.getBudgetStance();
    const ledgerWard = stance === 'within' && !!towerTs && !towerTs.wardUsed;
    const spendCurse = stance === 'over';
    const guardCandidates = stG.confidants.filter(c => !c.archivedAt && c.intimacy >= 7);
    const companionGuard = guardCandidates.length > 0 && !!towerTs && !towerTs.companionGuardUsed
      ? guardCandidates[Math.floor(Math.random() * guardCandidates.length)].name
      : null;

    const engineShadow = isEncounter
      ? {
          id: `encounter-${Date.now()}`,
          name: encounter!.mob.name,
          level: encounter!.level,
          weakAttribute: encounter!.mob.weakAttribute,
          attribute: encounter!.mob.attribute,
          hp: encounter!.mob.maxHp, maxHp: encounter!.mob.maxHp,
          hp2: undefined, maxHp2: undefined,
          phase: 1 as const,
          attackScalePct: settings.battleAttackScale ?? 100,
          responseLines: [] as string[],
          tier: encounter!.mob.tier,
          affixes: encounter!.mob.affixes,
        }
      : {
          id: sh.id,
          name: sh.name,
          level: sh.level,
          weakAttribute: sh.weakAttribute,
          attribute: sh.attribute,
          hp: sh.currentHp, maxHp: sh.maxHp,
          hp2: sh.currentHp2, maxHp2: sh.maxHp2,
          hp3: sh.currentHp3, maxHp3: sh.maxHp3,
          // 形态只从 HP 反推，不看 status：伪神有三条血，status 只有 shadow_phase2 一个取值；
          // 而且换了对手（满月心魔换防）/ 异变加深回满血之后，status 可能还停在上一只的 shadow_phase2
          phase: (sh.maxHp3 !== undefined && sh.currentHp <= 0 && (sh.currentHp2 ?? 0) <= 0 ? 3
            : sh.maxHp2 !== undefined && sh.currentHp <= 0 ? 2
            : 1) as 1 | 2 | 3,
          phase2WeakAttribute: sh.phase2WeakAttribute,
          phase2ResistAttribute: sh.phase2ResistAttribute,
          attackScalePct: settings.battleAttackScale ?? 100,
          responseLines: sh.responseLines,
          tier: 'boss' as const,
          affixes: sh.affixes,
        };

    // 第 8 轮 借来的面具：本周借着的那张 + 本周还有没有场数；系数按组织现在的据点等级（组织不在本机了就用借的时候记下的）
    const lent = borrowNow(bs);
    const borrowed: BorrowedSetup | null = lent.mask && lent.mask.persona.skills.length
      ? {
          name: lent.mask.persona.name,
          owner: lent.mask.ownerCodename,
          mult: borrowMultNow(lent.mask.orgId, lent.mask.mult),
          skills: lent.mask.persona.skills.map(sk => ({ name: sk.name, type: sk.type, power: sk.power, level: sk.level, spCost: borrowedSkillCost(sk.level) })),
          usable: lent.left > 0,
        }
      : null;
    borrowCountedRef.current = false;

    const engine = new BattleEngine({
      userName: user?.name ?? copyText('你'),
      attrNames: attrNamesMap,
      personaNames,
      attrLevels,
      skills: persona.skills,
      damagePlus,
      basicAttackPower,
      initialMask,
      playerHp: bs.playerHp,
      playerMaxHp: bs.playerMaxHp,
      sp: bs.sp,
      shadow: engineShadow,
      effectMap: SKILL_EFFECT_MAP,
      sessionAddPct,
      firstStrikeStolen,
      // 批3：遗物修正聚合 / 共鸣链 / 记仇词缀事实
      relicMods: aggregateRelicMods(bs.arsenal?.relics ?? []),
      chain: bs.arsenal?.activeChainKey ?? null,
      playerEverRetreated: !!bs.everRetreatedDown,
      // 批4：弹药 / 结余护壁 / 物欲缠身 / 同伴庇护
      ammoAddPct,
      ledgerWard,
      spendCurse,
      companionGuard,
      // v2.7 窥探命运：buff 生效期内伤害加算 +10%
      fateGlimpseAdd: stG.getActiveFateBuff() ? FATE_GLIMPSE_ADD : 0,
      // 第 6 轮 深渊周常：环里的每一战都吃本环规则（疾风先手只对守卫，引擎里按档位判）
      abyssRule: stratum?.abyssRing ? stratum.abyssRuleId : undefined,
      borrowed,
      // R18：面具羁绊档位（出战场次）/ 燃起（白天该属性待办≥3 → 首技免 SP）
      maskBondTiers: Object.fromEntries(
        (Object.entries(bs.maskBattles ?? {}) as Array<[AttributeId, number]>).map(([a, n]) => [a, maskBondTier(n)])
      ) as Partial<Record<AttributeId, number>>,
      // 燃起统计：todoCompletion 之外补记今日 BIG DEAL 子步完成（不写 completion 表，属性从记录点数反查）
      blazingMasks: blazingAttrsToday(
        useAppStore.getState().todos,
        useAppStore.getState().todoCompletions,
        undefined,
        useAppStore.getState().activities
          .filter(a => a.category === 'bigdeal_step' && toLocalDateKey(new Date(a.date)) === toLocalDateKey())
          .map(a => (Object.entries(a.pointsAwarded).find(([, v]) => v > 0)?.[0] ?? 'guts') as AttributeId),
      ),
    });
    engineRef.current = engine;
    // 属性向派生后写回（存量主影无此字段；小影不落表）
    if (!isEncounter && !sh.attribute) {
      void useAppStore.getState().saveShadow({ ...sh, attribute: engine.snapshot.shadowAttribute });
    }

    const s = engine.snapshot;
    const userName = user?.name ?? copyText('你');
    const maskPersona = personaNames[s.activeMask];
    // 批3：月蚀词缀 → 弱点以 ？？？ 示人；词缀在开场点名
    const weakLabel = s.weaknessHidden ? '？？？' : attrNamesMap[s.weakAttribute];
    const affixLine = s.affixes.length > 0
      ? copyFill('它缠绕着异样的气息——{0}', s.affixes.map(a => `【${copyText(AFFIX_POOL[a].name)}】`).join(''))
      : null;
    let intro: string[];
    if (isEncounter) {
      intro = [
        copyFill('{0} 挡住了去路！', encounter!.mob.name),
        copyFill('属性向【{0}】——弱点是【{1}】！', attrNamesMap[encounter!.mob.attribute], weakLabel),
      ];
      if (affixLine) intro.push(affixLine);
      if (encounter!.mob.tier === 'elite') intro.splice(1, 0, copyText('危险的气息……是强敌！'));
    } else {
      intro = [
        copyFill('{0}！是时候了！', userName),
        copyFill('{0} 戴上了【{1}】的面具——Persona {2}，出战！', userName, attrNamesMap[s.activeMask], maskPersona),
        copyFill('{0} 出现了！', sh.name),
        sh.description,
        copyFill('Shadow 的弱点——{0}{1}！', weakLabel, copyText(s.weaknessHidden ? '（被月蚀掩藏，洞察可揭示）' : '属性')),
      ];
      if (affixLine) intro.push(affixLine);
      if (s.phase >= 2) {
        intro.push(copyFill('{0} 已进入第{1}形态……小心！', sh.name, copyText(s.phase === 3 ? '三' : '二')));
      }
      // 批3 §5.3 记忆台词：心魔记得你的撤离/缺席/战绩（60% 概率一句）
      const memLine = pickMemoryLine({
        everRetreated: !!bs.everRetreatedDown,
        daysSinceLastClimb: bs.towerSession?.daysAway ?? 0,
        archiveCount: bs.defeatedShadowLog?.length ?? 0,
        deepenCount: stratum?.deepenCount ?? 0,
      }, sh.name);
      if (memLine) intro.push(memLine);
      const respLine = sh.responseLines[Math.floor(Math.random() * Math.min(3, sh.responseLines.length))] ?? '……';
      intro.push(`${sh.name}：「${respLine}」`);
    }
    const opening = engine.openingTurn();
    fxBatchRef.current = [];
    firedFxRef.current = new Set();
    // 批3 验收修复：先手（被夺先手事件 / 迅捷词缀）在开场就击败玩家时，
    // 结果必须持久化（锁定 session_end）并在叙事走完后路由到败北界面——否则战斗卡死无法退出
    if (opening.outcome === 'defeat') {
      pendingOutcomeRef.current = 'defeat';
      persistResult(opening);
    }
    setNarLines([...intro, ...opening.lines]);
    setNarIndex(0);
    setPhase('battle_start');
    playSound('/battle-start.mp3');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // battle_start → intro
  useEffect(() => {
    if (phase !== 'battle_start') return;
    const t = setTimeout(() => setPhase('intro'), 2500);
    return () => clearTimeout(t);
  }, [phase]);

  // BATTLE FINISH 收尾（主影战）
  // 第 17 批（用户反馈「结算偶尔点不动」）：以前这个计时器的依赖里有 onVictory / onClose 等每次渲染都换新的回调，
  // 战场页一重渲染就从头计时——后台显形任务每 120ms 推一次进度时，2.6 秒永远走不完，全屏的 BATTLE FINISH 一直盖着。
  // 现在计时器只认动画开关，回调走 ref 取最新的；动画出来一会儿后点一下也能直接收尾（兜底）。
  const finishCbRef = useRef({ onVictory, onClose, recordTowerStats, recordFeats });
  finishCbRef.current = { onVictory, onClose, recordTowerStats, recordFeats };
  const finishDoneRef = useRef(false);
  const runBattleFinish = useCallback(() => {
    if (finishDoneRef.current) return;
    finishDoneRef.current = true;
    const f = finishCbRef.current;
    setShowBattleFinishAnim(false);
    setShowDeathExplosion(false); setFallen(false);
    f.recordTowerStats();
    f.recordFeats(true);
    f.onVictory();
    f.onClose();
  }, []);
  useEffect(() => {
    if (!showBattleFinishAnim) return;
    finishDoneRef.current = false;
    const t = setTimeout(runBattleFinish, 2600);
    return () => clearTimeout(t);
  }, [showBattleFinishAnim, runBattleFinish]);

  useEffect(() => {
    if (!showDeathExplosion) return;
    const t = setTimeout(() => setShowDeathExplosion(false), 1200);
    return () => clearTimeout(t);
  }, [showDeathExplosion]);

  // ── store 持久化适配器 ─────────────────────────────────
  // 内存在这一拍就写好（库随后落），调用方不用等；这一场已经挣到的壮举跟着这一笔一起进战况
  const persistResult = useCallback((res: TurnResult) => {
    const st = useAppStore.getState();
    const bs = st.battleState;
    if (!bs) return;
    const p = res.persist;
    const s = engineRef.current?.snapshot;
    const common = {
      playerHp: p.playerHp,
      sp: p.sp,
      everRetreatedDown: bs.everRetreatedDown || res.outcome === 'defeat', // 批3「记仇」事实源
      battleFeats: s ? withFeats(bs.battleFeats, battleFeatsOf(s, res.outcome === 'victory')) : bs.battleFeats,
    };
    if (isEncounter) {
      // 小影战：临时敌人不落表；败退锁定当晚，胜利/进行中不动 session 状态
      void saveBattleState({ ...bs, ...common, status: res.outcome === 'defeat' ? 'session_end' : bs.status });
      return;
    }
    const sh = st.shadow;
    if (!sh) return;
    const status = res.outcome === 'victory' ? 'victory' as const
      : res.outcome === 'defeat' ? 'session_end' as const
      : p.phase >= 2 ? 'shadow_phase2' as const
      : 'in_battle' as const;
    // Lv6 伪神：致命一击落地的这一笔就把演出阶段写上。以前要等死亡叙事播完才由 beginFinalBossFinale 写，
    // 中间关窗 / 返回 / 进程被杀，存档就停在「status=victory 且 stage=revealed」——BattleArena 按普通心魔弹胜利屏，
    // 领完奖 stage 永远是 revealed，终局、英雄的证明、深渊都进不去
    const finaleNow = res.outcome === 'victory' && !!sh.isFinalBoss && bs.finalBossStage === 'revealed';
    void st.saveBattleTurn({
      ...sh,
      currentHp: p.shadowHp,
      currentHp2: p.shadowHp2,
      currentHp3: p.shadowHp3,
      weakAttribute: p.phase >= 2 ? sh.weakAttribute : p.weakAttribute,
      phase2WeakAttribute: p.phase2WeakAttribute,
      phase2ResistAttribute: p.phase2ResistAttribute,
    }, {
      ...bs, ...common, status,
      ...(finaleNow ? { finalBossStage: 'finale' as const, finalePhase: 'shock' as const, finaleHits: 0, finaleAllySp: 0, finaleSpBefore: p.sp } : {}),
    });
  }, [saveBattleState, isEncounter]);

  // ── 胜负收尾 ────────────────────────────────────────────
  /**
   * 打赢了的收尾。叙事播完会走到这里；叙事还没播完就按了撤退 / 返回键，也直接走这里——
   * 胜负在出手那一刻就定了，以前那样会当成撤退处理：小影 / 强敌白打一场，毒杀、无伤的成就也跟着没了。
   */
  const finishVictory = useCallback(() => {
    pendingOutcomeRef.current = 'ongoing';
    setShowRetreatConfirm(false);
    // R18 面具羁绊：本场召唤过的面具出战场次 +1（小影/强敌/心魔胜利通吃）
    void useAppStore.getState().recordMaskBattles(Array.from(engineRef.current?.snapshot.masksSummoned ?? []));
    if (isEncounter) {
      // 小影战胜利：不播大 FINISH（每节点一场，2.6s 太重）——短促收线回地图
      recordTowerStats();
      recordFeats(true);
      playSound('/battle-fanfare.mp3', 0.5);
      onEncounterEnd?.('victory');
      onClose();
      return;
    }
    // Lv6 伪神：三条血归零不进常规结算——交给终局演出（BattleArena 层的全屏 overlay）。
    // 阶段落库后才关窗，杀进程重入也会回到演出而不是弹胜利屏。
    if (useAppStore.getState().shadow?.isFinalBoss) {
      recordTowerStats();
      recordFeats(true);
      playSound('/battle-impact.mp3', 0.85);
      void useAppStore.getState().beginFinalBossFinale().then(() => onClose());
      return;
    }
    setShowBattleFinishAnim(true);
    playSound('/battle-fanfare.mp3');
  }, [isEncounter, recordTowerStats, recordFeats, onEncounterEnd, onClose]);

  const showDefeat = useCallback(() => {
    pendingOutcomeRef.current = 'ongoing';
    setShowRetreatConfirm(false);
    setPhase('defeat');
  }, []);

  /** 没打赢的离场（败北 / 撤离）：登塔统计和已经挣到的壮举照样记 */
  const settleLeave = () => { recordTowerStats(); recordFeats(false); };
  const leaveAfterDefeat = () => {
    settleLeave();
    if (isEncounter) onEncounterEnd?.('defeat');
    // 塔模式：败退锁定当晚（status 已是 session_end），不重置为 idle
    onClose();
  };

  /** ✕ 撤退 / 安卓返回键 */
  const requestLeave = () => {
    if (noRetreat) return;
    if (phase === 'defeat') { leaveAfterDefeat(); return; }
    // 这一回合已经分出胜负、只是叙事还没念完：直接去收尾，不问「撤离？」
    if (pendingOutcomeRef.current === 'victory') { finishVictory(); return; }
    if (pendingOutcomeRef.current === 'defeat') { showDefeat(); return; }
    setShowRetreatConfirm(v => !v);
  };
  leaveRef.current = requestLeave;

  // ── 行动派发 ────────────────────────────────────────────
  const runAction = useCallback((input: PlayerActionInput) => {
    const engine = engineRef.current;
    if (!engine || busyRef.current || isAnimating || (phase !== 'waiting' && phase !== 'intro')) return;
    // WEAK 即点即现：弱点判定是确定性的（出战属性 === 当前弱点），点击瞬间先出演出
    weakPreFiredRef.current = false;
    if (input.kind === 'skill') {
      const t = input.skill.type;
      const isDmg = t === 'damage' || t === 'crit' || t === 'attack_boost';
      const s = engine.snapshot;
      // 月蚀词缀：弱点未揭示时不做预判演出（否则演出本身就是剧透）
      if (isDmg && !s.weaknessHidden && s.activeMask === s.weakAttribute && s.sp >= engine.skillCost(input.skill)) {
        weakPreFiredRef.current = true;
        setShowWeak(true);
        setTimeout(() => setShowWeak(false), 800);
        if (!firstWeakHitRef.current) {
          firstWeakHitRef.current = true;
          setWeakCutIn(true); setStriking(true);
          playSound('/battle-mask-swap.mp3', 0.7);
          setTimeout(() => setWeakCutIn(false), 1300);
        }
      }
    }
    const prevHp = useAppStore.getState().battleState?.playerHp;
    const prevFoe = engine.foeHp();
    const maskAtAct = engine.snapshot.activeMask;
    const res = engine.act(input);
    bump();
    if (res.lines.length === 0) {
      // 引擎不受理 = 这一场已经分出胜负。界面不该停在这里等人点，直接去收尾
      if (res.outcome === 'victory') finishVictory();
      else if (res.outcome === 'defeat') showDefeat();
      return;
    }
    busyRef.current = true;
    if (input.kind === 'allOut') {
      const hit = res.fx.find(f => f.type === 'shadowHit');
      grandRef.current = !!hit;
      setAllOutDmg(hit?.value ?? null);
    }
    if (res.consumedTurn) actionsTakenRef.current++;
    persistResult(res);
    // 第 8 轮：这一场第一次用借来的面具 → 本周场数 +1（persist 之后再记，读的是最新的战场状态）
    // 第 9 轮：戴着第六张出手（普攻 / 防御也算）同样记；只是戴上、路过不记
    if (res.consumedTurn && engine.snapshot.borrowUsed && !borrowCountedRef.current) {
      borrowCountedRef.current = true;
      void markBorrowBattle();
    }
    // 批3：熟练度记录（每次成功施展 +1；解锁刷新随内部触发）
    if (input.kind === 'skill' && res.consumedTurn) {
      void useAppStore.getState().recordSkillUses([{ attr: maskAtAct, level: input.skill.level }]);
    }
    // 批4：结余护壁 / 同伴庇护 每 session 一次——引擎消耗后回写 towerSession
    const s4 = engine.snapshot;
    if (s4.wardConsumed || s4.companionGuardConsumed) {
      const ts4 = useAppStore.getState().battleState?.towerSession;
      if (ts4 && ((s4.wardConsumed && !ts4.wardUsed) || (s4.companionGuardConsumed && !ts4.companionGuardUsed))) {
        // 庇护成功（消耗发生且没败北）→ cut-in toast
        if (s4.companionGuardConsumed && !ts4.companionGuardUsed && res.outcome !== 'defeat') {
          setConfidantSupportToast('同伴庇护——在鬼门关被拽了回来！');
          playSound('/battle-seal.mp3', 0.6);
          setTimeout(() => setConfidantSupportToast(null), 2000);
        }
        void useAppStore.getState().patchBattleState(() => ({
          towerSession: {
            ...ts4,
            wardUsed: ts4.wardUsed || s4.wardConsumed,
            companionGuardUsed: ts4.companionGuardUsed || s4.companionGuardConsumed,
          },
        }));
      }
    }
    setStriking(false);
    if (res.lines.length === 0) return;
    // 有玩家掉血演出 → 冻结显示 HP 到叙事命中行
    if (res.fx.some(f => f.type === 'playerHit') && prevHp !== undefined) {
      setDisplayPlayerHp(prevHp);
    }
    if (res.fx.some(f => f.type === 'shadowHit')) setDisplayFoe(prevFoe);
    fxBatchRef.current = res.fx;
    firedFxRef.current = new Set();
    pendingOutcomeRef.current = res.outcome;
    setIsAnimating(true);
    setNarLines(res.lines);
    setNarIndex(0);
    setPhase('animating');
  }, [isAnimating, phase, persistResult, finishVictory, showDefeat]);

  // ── 叙事推进 ────────────────────────────────────────────
  const advanceNarration = useCallback(() => {
    if (narIndex < narLines.length - 1) {
      setNarIndex(i => i + 1);
      return;
    }
    if (phase === 'intro') {
      // 开场先手已定胜负（批3 验收修复）：不进 waiting，直接败北收线
      if (pendingOutcomeRef.current === 'defeat') { showDefeat(); return; }
      setPhase('waiting');
      return;
    }
    if (phase === 'animating') {
      if (pendingOutcomeRef.current === 'victory') { finishVictory(); return; }
      if (pendingOutcomeRef.current === 'defeat') { showDefeat(); return; }
      busyRef.current = false;
      setPhase('waiting');
      setIsAnimating(false);
      setDisplayPlayerHp(null);
      setDisplayFoe(null);
    }
  }, [narIndex, narLines.length, phase, finishVictory, showDefeat]);

  // ── fx 触发（叙事行对齐） ───────────────────────────────
  useEffect(() => {
    if (phase !== 'animating') return;
    const fxs = fxBatchRef.current;
    for (let i = 0; i < fxs.length; i++) {
      const f = fxs[i];
      if (f.atLine !== narIndex || firedFxRef.current.has(i)) continue;
      firedFxRef.current.add(i);
      fireFx(f);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [narIndex, phase]);

  const fireFx = (f: FxEvent) => {
    switch (f.type) {
      case 'shadowHit': {
        if (f.foe) setDisplayFoe(f.foe);
        const big = grandRef.current; // 总攻击的那一下
        grandRef.current = false;
        setIsHurt(true);
        playSound(big ? '/battle-critical.mp3' : '/pi.mp3', big ? 0.75 : 0.6);
        setTimeout(() => setIsHurt(false), 400);
        if (big) { setGrand(n => n + 1); triggerLightHaptic(); }
        const id = ++damageIdRef.current;
        setDamageNums(prev => [...prev, { id, value: f.value ?? 0, isWeak: !!(f.isWeak || f.isCrit), grand: big }]);
        setTimeout(() => setDamageNums(prev => prev.filter(d => d.id !== id)), big ? 1900 : 1500);
        break;
      }
      case 'weak': {
        // 点击瞬间已预触发过则跳过（叙事行时刻只留 1More 等后续演出）
        if (weakPreFiredRef.current) break;
        setShowWeak(true);
        setTimeout(() => setShowWeak(false), 800);
        if (!firstWeakHitRef.current) {
          firstWeakHitRef.current = true;
          setWeakCutIn(true);
          playSound('/battle-mask-swap.mp3', 0.7);
          setTimeout(() => setWeakCutIn(false), 1300);
        }
        break;
      }
      case 'playerHit': {
        setShadowAttackAnim(true);
        playSound('/themea-nav.mp3');
        setTimeout(() => {
          setShadowAttackAnim(false);
          playSound('/shadowattack.mp3', 0.7);
          const id = ++damageIdRef.current;
          setPlayerDamageNums(prev => [...prev, { id, value: f.value ?? 0, isCrit: !!f.isCrit }]);
          setTimeout(() => setPlayerDamageNums(prev => prev.filter(d => d.id !== id)), 2200);
          if (f.hpAfter !== undefined) setDisplayPlayerHp(f.hpAfter);
          setHpBarFlash(true);
          setTimeout(() => setHpBarFlash(false), 600);
        }, 350);
        break;
      }
      case 'heal': {
        const id = ++damageIdRef.current;
        setDamageNums(prev => [...prev, { id, value: f.value ?? 0, isWeak: false, isHeal: true }]);
        setTimeout(() => setDamageNums(prev => prev.filter(d => d.id !== id)), 1500);
        if (f.hpAfter !== undefined) setDisplayPlayerHp(f.hpAfter);
        break;
      }
      case 'stagger': {
        playSound('/battle-impact.mp3', 0.8);
        triggerLightHaptic();
        break;
      }
      case 'oneMore': {
        // 右上角小飘带：短促、不占中心（与 WEAK cut-in 区分）、不阻塞操作
        setOneMoreFlash(true); setWeakCutIn(false); // 一句接一句，不叠着喊
        // 用户点名要 battle-seal（上一版我按"分析完毕"猜成了主题 success 音，猜错了）——
        // 原来的 mask-swap 与换面具撞车，1More 听起来像又切了一次面具
        playSound('/battle-seal.mp3', 0.6);
        setTimeout(() => setOneMoreFlash(false), 680);
        break;
      }
      case 'phase2': {
        setPhase2Animation(f.value === 3 ? 3 : 2);
        playSound('/battle-impact.mp3');
        setTimeout(() => setPhase2Animation(false), 1500);
        break;
      }
      case 'shadowDeath': {
        setShowDeathExplosion(true); setFallen(true);
        break;
      }
      case 'berserk': {
        playSound('/battle-impact.mp3', 0.6);
        break;
      }
      case 'chargeCancel': {
        playSound('/dd.mp3', 0.6);
        break;
      }
      default: break;
    }
  };

  // ── 出战位切换（自由行动） ──────────────────────────────
  const handleSwitchMask = async (attr: AttributeId) => {
    const engine = engineRef.current;
    if (!engine || busyRef.current || isAnimating || phase !== 'waiting' || qteOpen) return;
    // 戴着同调来的那张时，换回原来那张也是一次换面具
    if (attr === engine.snapshot.activeMask && !engine.snapshot.wearingBorrowed) return;
    const res = engine.act({ kind: 'switchMask', attribute: attr });
    bump();
    const fx = res.fx.find(f => f.type === 'maskSwitch');
    const full = !!fx?.isCrit && maskIntroDue(stratum?.id); // 整屏的特写；平时只是一道光
    playSound('/battle-mask-swap.mp3', full ? 0.8 : 0.4);
    triggerLightHaptic();
    const shot = { attr, full };
    setMaskCutIn(shot);
    setTimeout(() => setMaskCutIn(now => (now === shot ? null : now)), full ? 900 : 470); // 连着换的时候，前一下的计时器别把后一下收掉
    equipMask(attr); // 出战面具即佩戴面具（B案）
  };

  // ── 第六张：戴上同调来的面具（自由行动；万能属性，挨打不吃克制、自己面具的被动不生效） ──
  const handleWearBorrowed = () => {
    const engine = engineRef.current;
    if (!engine || busyRef.current || isAnimating || phase !== 'waiting' || qteOpen || engine.snapshot.wearingBorrowed) return;
    const res = engine.act({ kind: 'wearBorrowed' });
    bump();
    if (!engine.snapshot.wearingBorrowed) { if (res.lines[0]) flashMaskHint(res.lines[0]); return; }
    playSound('/battle-mask-swap.mp3', 0.5);
    triggerLightHaptic();
  };

  // ── 总攻击（QTE 门） ────────────────────────────────────
  const showFinish = () => {
    setRush(false);
    setAllOutCutIn(true);
    playSound('/battle-critical.mp3', 0.8);
    setTimeout(() => setAllOutCutIn(false), FINISH_MS);
  };
  const handleAllOut = () => {
    if (!snap?.canAllOut || busyRef.current || isAnimating || phase !== 'waiting') return;
    if (!bold) {
      // D0：跳过 QTE 和连斩，直接结算
      void runAction({ kind: 'allOut', qteMult: QTE_FALLBACK_MULT });
      showFinish();
      return;
    }
    playSound('/battle-fanfare.mp3', 0.7);
    setQteOpen(true);
  };

  // ── 撤退确认：四种局面，代价各不相同 ──────────────────
  const retreat: { icon: MarkName; title: string; ok: string; danger: boolean; text: string; run: () => void } = isEncounter
    ? {
        icon: 'wind', title: '撤离节点？', ok: '撤离', danger: false,
        text: '退回塔层地图。这只影会恢复元气，今晚仍可重新挑战该节点。',
        run: () => { settleLeave(); onEncounterEnd?.('retreat'); },
      }
    : stratum
      ? { icon: 'eclipse', title: '暂时撤离心魔？', ok: '撤离', danger: true, text: '对它造成的伤害会保留。今晚体力尚存时仍可再次挑战。', run: settleLeave }
      : actionsTakenRef.current === 0
        ? {
            icon: 'again', title: '重整旗鼓？', ok: '重整旗鼓', danger: false,
            text: '你还未出手，可以先撤退准备一下。本次挑战机会将保留。',
            run: () => {
              const bs = useAppStore.getState().battleState;
              if (bs) saveBattleState({ ...bs, status: 'idle', lastChallengeDate: undefined });
            },
          }
        : { icon: 'eclipse', title: '确认撤退？', ok: '撤退', danger: true, text: '今天的影时间挑战将会结束，明天才能再次进入战斗。', run: () => { recordFeats(false); endBattleSession(); } };
  // 确认窗跟战斗画面并排放、一直挂着：撤退的那一下战斗画面立刻没了，它的退场照样播完
  const shell = (stage: ReactNode) => (
    <>
      {stage}
      <ConfirmDialog
        isOpen={shown && showRetreatConfirm && !noRetreat}
        title={retreat.title} description={retreat.text} icon={retreat.icon} tone={retreat.danger ? 'danger' : 'default'}
        confirmText={retreat.ok} cancelText="继续战斗"
        onConfirm={() => { setShowRetreatConfirm(false); retreat.run(); onClose(); }}
        onCancel={() => setShowRetreatConfirm(false)}
      />
    </>
  );

  if (!isOpen || !persona || !battleState || !snap) return shell(null);
  if (!isEncounter && !shadow) return shell(null);
  const foeName = isEncounter ? encounter!.mob.name : shadow!.name;
  const foeLevel = isEncounter ? encounter!.level : shadow!.level;

  const attrLevels = Object.fromEntries(
    attributes.map(a => [a.id, a.unlocked === false ? 0 : (a.level ?? 1)])
  ) as Record<AttributeId, number>;
  const availableSkills: PersonaSkill[] =
    // 批3 双条件解锁：unlocked 已迁移置位则以其为准；缺省沿旧规则（属性等级）
    persona.skills[snap.activeMask]?.filter(s => s.unlocked ?? (s.level <= (attrLevels[snap.activeMask] || 1))) || [];
  const isWeakAttr = snap.activeMask === snap.weakAttribute && !snap.weaknessHidden;
  // 借来的面具：开场时引擎拿到的那份（这一场里不变）；本周剩几场按战场状态现读
  const lentNow = borrowNow(battleState);
  const borrowView = lentNow.mask && lentNow.mask.persona.skills.length
    ? {
        name: lentNow.mask.persona.name,
        art: lentNow.mask.persona.mask ?? lentNow.mask.persona.attribute,
        owner: lentNow.mask.ownerCodename,
        mult: borrowMultNow(lentNow.mask.orgId, lentNow.mask.mult),
        left: lentNow.left,
        skills: lentNow.mask.persona.skills.map(sk => ({ name: sk.name, type: sk.type, power: sk.power, spCost: borrowedSkillCost(sk.level) })),
      }
    : null;
  /** 正戴着同调来的第六张（引擎里的状态：挨打、普攻都按万能属性算） */
  const showBorrowed = !!snap.wearingBorrowed && !!borrowView;
  /** 自己的弱点角标 / 红边：戴着同调来的那张时不亮（万能属性不吃弱点） */
  const weakShown = isWeakAttr && !showBorrowed;
  /** ‹ › / 左右划：五张自己的面具 + 最后一格同调来的面具（有的话；本周用完了就跳过这一格，提示一句） */
  const cycleMask = (dir: 1 | -1) => {
    if (isAnimating || phase !== 'waiting' || qteOpen) return;
    playSound('/ui-menu.mp3', 0.5);
    const slots: Array<AttributeId | 'borrowed'> = borrowView ? [...ATTR_IDS, 'borrowed'] : [...ATTR_IDS];
    const cur = showBorrowed ? slots.length - 1 : slots.indexOf(snap.activeMask);
    let next = slots[(cur + dir + slots.length) % slots.length];
    if (next === 'borrowed' && !snap.borrowAvailable) {
      flashMaskHint(`借来的面具本周已经带进 ${BORROW_BATTLES_PER_WEEK} 场战斗了，下周一重置。`);
      next = slots[(cur + dir * 2 + slots.length * 2) % slots.length];
    }
    if (next === 'borrowed') { handleWearBorrowed(); return; }
    void handleSwitchMask(next);
  };
  const visibleHp = displayPlayerHp ?? snap.playerHp;
  const activePersonaName = persona.attributePersonas?.[snap.activeMask]?.name ?? copyText('反抗者');
  const boosted = snap.chargeActive || snap.attackBuff;
  /** 不直接打伤害的技能，右边写一句效果 */
  const effectOf = (type: PersonaSkill['type'], heal: number, hint?: string): string => {
    switch (type) {
      case 'buff': return copyText('下次伤害+50%');
      case 'debuff': return hint ? copyText(hint) : copyText('易伤：下次+30%');
      case 'charge': return copyText('下次伤害×2');
      case 'heal': return `${copyText('回复')} ${heal} HP`;
      default: return '';
    }
  };
  const isHit = (type: PersonaSkill['type']) => type === 'damage' || type === 'crit' || type === 'attack_boost';
  const cast = (input: PlayerActionInput) => { playSound('/themea-nav.mp3'); void runAction(input); };
  const skillRows: BattleSkill[] = showBorrowed && borrowView
    ? borrowView.skills.map((sk, i) => {
        const shown = Math.max(1, Math.round(sk.power * borrowView.mult));
        return {
          key: `${sk.name}-${i}`, type: sk.type, name: sk.name, desc: <>万能属性 · 威力 ×{borrowView.mult.toFixed(1)}</>,
          power: isHit(sk.type) ? shown : undefined, effect: effectOf(sk.type, Math.max(1, Math.round(shown * 0.3))), hot: boosted, cost: sk.spCost,
          tags: sk.type === 'damage' ? [] : [copyText(SKILL_TAG[sk.type])], ready: snap.borrowAvailable && snap.sp >= sk.spCost,
          use: () => cast({ kind: 'borrowed', index: i }),
        };
      })
    : availableSkills.map(sk => {
        const cost = engineRef.current!.skillCost(sk), hit = isHit(sk.type), mapped = SKILL_EFFECT_MAP[snap.activeMask]?.[sk.type];
        return {
          key: sk.name, type: sk.type, name: sk.name, desc: sk.description,
          power: hit ? sk.power : undefined, effect: effectOf(sk.type, healAmount(sk.power, snap.activeMask), mapped?.hint), hot: boosted, cost, free: cost === 0 && sk.spCost > 0, weak: weakShown && hit,
          tags: [...(sk.type === 'damage' ? [] : [copyText(mapped ? mapped.label : SKILL_TAG[sk.type])]), ...(sk.oath ? [copyText('誓约')] : []), ...(sk.socket ? ['◆'] : [])],
          stars: <MasteryStars skill={sk} />, ready: snap.sp >= cost,
          use: () => cast({ kind: 'skill', skill: sk }),
        };
      });
  const say = (text: string, ms: number) => { setConfidantSupportToast(text); setTimeout(() => setConfidantSupportToast(null), ms); };
  const helpRows: BattleHelp[] = support.map(h => ({
    key: `${h.confidantId}-${h.kind}`, kind: h.kind, who: h.name, note: <>《{h.arcana}》 · {h.title}</>, gain: h.kind === 'hp' ? `+${h.amount} HP` : `+${h.amount} SP`,
    use: () => {
      if (isAnimating) return;
      void callSupport(h).then(ok => {
        if (!ok) return;
        setPanel('command');
        const label = copyFill('{0} 的{1}', h.name, copyText(h.kind === 'hp' ? '慰藉' : '余韵'));
        void runAction(h.kind === 'hp' ? { kind: 'itemHeal', amount: h.amount, label } : { kind: 'itemSp', amount: h.amount, label });
        say(`${label} · +${h.kind === 'hp' ? 'HP' : `${h.amount} SP`}`, 1600);
        playSound('/themea-nav.mp3', 0.5);
        triggerLightHaptic();
      });
    },
  }));
  const mask: BattleViewProps['mask'] = showBorrowed && borrowView
    ? {
        name: borrowView.name, owner: borrowView.owner, sub: <>威力 ×{borrowView.mult.toFixed(1)} · 万能属性</>,
        note: <>本周剩余 {borrowView.left} 场{snap.borrowUsed ? ' · 本场已计入' : borrowView.left > 0 ? ' · 出手才算一场' : ' · 下周一重置'}</>,
      }
    : { name: attrNamesMap[snap.activeMask], sub: <>{activePersonaName} · {copyText(MASK_PASSIVE_HINT[snap.activeMask])}</>, weak: weakShown, blaze: snap.blazingReady?.includes(snap.activeMask) };
  const slots = [...ATTR_IDS, ...(borrowView ? ['borrowed' as const] : [])].map(id => ({ id, on: id === 'borrowed' ? showBorrowed : !showBorrowed && id === snap.activeMask, lent: id === 'borrowed', mask: id === 'borrowed' ? borrowView?.art : maskOf(settings.attributeMasks, id) }));

  // R18：portal 到 body——原在页面内容层（z-10 语境）里，z-50 压不过底部导航（z-40），导航条会悬在技能面板上
  return shell(createPortal(
    <motion.div
      ref={ref} role="dialog" aria-modal="true" aria-label={`战斗 · ${foeName}`} data-form={formAttr(skin)} data-still={!bold || undefined}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={`fixed inset-0 ${zClass.modal} overflow-hidden outline-none`}
    >
      <BattleView
        snap={snap} foe={displayFoe ?? engineRef.current!.foeHp()} phase={phase} panel={panel} onPanel={(next) => { playSound('/ui-menu.mp3', 0.5); setPanel(next); }}
        foeName={foeName} foeLevel={foeLevel} attrNames={attrNamesMap} hp={visibleHp} mask={mask} slots={slots}
        skills={skillRows} noSkill={<>提升{attrNamesMap[snap.activeMask]}等级以解锁技能</>} help={helpRows} basicPower={BASIC_ATTACK_POWER}
        busy={isAnimating || qteOpen} locked={noRetreat} lines={narLines} lineIndex={narIndex} onAdvance={advanceNarration}
        foeHits={damageNums.filter(d => !d.isHeal).map(d => ({ id: d.id, value: d.value, hot: d.isWeak, grand: d.grand }))} grand={grand}
        myHits={[...playerDamageNums.map(d => ({ id: d.id, value: d.value, hot: d.isCrit })), ...damageNums.filter(d => d.isHeal).map(d => ({ id: d.id, value: d.value, hot: false, heal: true }))]}
        hurt={isHurt} weakHit={showWeak && !weakCutIn} loud={weakCutIn} cut={striking && weakCutIn} struck={shadowAttackAnim} flash={hpBarFlash} dying={fallen} burst={showDeathExplosion} form={phase2Animation} note={maskHint ?? confidantSupportToast}
        onAttack={() => { playSound('/themea-nav.mp3', 0.5); void runAction({ kind: 'basic' }); }}
        onGuard={() => { playSound('/ui-menu.mp3', 0.6); void runAction({ kind: 'defend' }); }}
        onMask={cycleMask} onAllOut={handleAllOut} onInsight={() => void runAction({ kind: 'insight' })} onRetreat={requestLeave} onLeave={leaveAfterDefeat}
      />
      <AnimatePresence>
        {qteOpen && (
          <TugQTE
            shadowLevel={foeLevel} shadowName={foeName}
            onDone={(mult) => {
              setQteOpen(false);
              setRush(true);
              setTimeout(showFinish, RUSH_MS);
              void runAction({ kind: 'allOut', qteMult: mult });
            }}
          />
        )}
      </AnimatePresence>
      {rush && <AllOutRush level={foeLevel} />}
      <Finish open={allOutCutIn} by={activePersonaName} damage={allOutDmg} line={persona.summonLines?.[snap.activeMask]} />
      {/* 连斩和定格放着的时候接住点击：急着点会把底下的旁白先翻过去；定格点一下就收 */}
      {(rush || allOutCutIn) && <div aria-hidden className="absolute inset-0 z-[70]" onClick={() => { if (!rush) setAllOutCutIn(false); }} />}
      <AnimatePresence>{oneMoreFlash && <OneMoreFlash />}</AnimatePresence>
      <AnimatePresence>
        {maskCutIn && (maskCutIn.full
          ? <EyeCut key="eye" name={persona.attributePersonas?.[maskCutIn.attr]?.name ?? copyText('反抗者')} note={`${attrNamesMap[maskCutIn.attr]}之面具 · 出战`} line={persona.summonLines?.[maskCutIn.attr] ?? SUMMON_FALLBACK[maskCutIn.attr]} />
          : <MaskFlash key={`flash-${maskCutIn.attr}`} mask={maskOf(settings.attributeMasks, maskCutIn.attr)} />)}
      </AnimatePresence>
      <AnimatePresence>{phase === 'battle_start' && <BattleStartOverlay />}</AnimatePresence>
      <AnimatePresence>{showBattleFinishAnim && <BattleOver onSkip={runBattleFinish} />}</AnimatePresence>
    </motion.div>,
    document.body,
  ));
}

export const BattleModal = inSlot('battle', BattleModalInner);
