import { useState, useEffect, useRef, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { toLocalDateKey, useAppStore } from '@/store';
import { openSettingsAt } from '@/pages/settings/nav';
import { useShallow } from 'zustand/react/shallow';
import { useRevealJobs } from '@/utils/revealJobs';
import { useWatchAIJob, useAIJobFocus, consumeAIJobFocus } from '@/utils/aiJobs';
import { isInShadowTime, SHADOW_LEVEL_CONFIG } from '@/constants';
import { AttributeId, MobSpec, StratumNode } from '@/types';
import { orphanBossOf } from '@/battle/tower';
import { setBgmScene } from '@/utils/bgm';
import { type LootDrop } from '@/battle/loot';
import { LootReveal, type LootRevealSource } from '@/components/battle/LootReveal';
import { painted, ResultCurtain } from '@/components/battle/shows/Curtain';
import { prepDrawCount, prepTrialDays, rollPrepDraw, type PrepBuff } from '@/battle/preparation';
import { trialDayTotals } from '@/utils/trial';
import { generateSummonLines, generateRecapComment } from '@/utils/battleAI';
import { playSound } from '@/utils/feedback';
import { getAIConfig } from '@/utils/aiClient';
import { copyFill } from '@/i18n/source';
import { copyText } from '@/i18n/core';
import { ArenaHead, ArenaStage, type ArenaTab } from '@/components/battle/arena/ArenaHead';
import { ArenaSettings, ShadowHours } from '@/components/battle/arena/ArenaSettings';
import { Lobby, LobbyMenu, type LobbyMain, type LobbyMe, type LobbyNote, type LobbyRow } from '@/components/battle/arena/Lobby';
import { PersonaCreateModal } from '@/components/battle/PersonaCreateModal';
import { StratumRevealModal } from '@/components/battle/StratumRevealModal';
import { FinalBossRevealModal } from '@/components/battle/FinalBossRevealModal';
import { FinalBossFinale } from '@/components/battle/FinalBossFinale';
import { BattleModal } from '@/components/battle/BattleModal';
import { VictoryModal } from '@/components/battle/VictoryModal';
import { useUnlockHold } from '@/ui/unlockHold';
import { PersonaShuffleModal } from '@/components/battle/PersonaShuffleModal';
import { TowerScreen } from '@/components/battle/TowerScreen';
import { InfiltrationOverlay } from '@/components/battle/InfiltrationOverlay';
import { TowerRecapModal } from '@/components/battle/TowerModals';
import { ArsenalModal, ShadowArchiveModal, useOpenWhilePresent } from '@/components/battle/ArsenalModal';
import { PersonaCodex } from '@/components/battle/PersonaCodex';
import { SheetModal } from '@/components/SheetModal';
import { Chips } from '@/ui/dialog/parts';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { LkToastHost, showLkToast } from '@/components/ledger/ui/toast';
import { useUiChannel } from '@/ui/useUiChannel';
import { P5RPage } from '@/components/p5r/kit';

/** 召唤台词生成失败后的重试间隔（按 Persona id 记，进程内） */
const SUMMON_LINE_RETRY_MS = 6 * 3600_000;
const summonLineAttemptAt = new Map<string, number>();

const stay = () => { /* 必须挑一张：不响应返回键和点遮罩 */ };
/** 备战抽取：几张里挑 1 张。挑了才走得开，所以没有关闭键 */
const PrepDraw = ({ options, why, onPick }: { options: PrepBuff[]; why: string; onPick: (opt: PrepBuff) => void }) => {
  const open = useOpenWhilePresent();
  return (
    <SheetModal isOpen={open} onClose={stay} position="center" title="备战抽取" ghost="PREPARE" busy closable={false}>
      <div className="space-y-4 pb-2 text-gray-900 dark:text-gray-100">
        <p className="text-sm leading-relaxed">{why}——<span className="inline-block">{options.length} 张里挑 1 张</span></p>
        <Chips
          big cols={1} label="挑一张" value={[]}
          onPick={(id) => { const opt = options.find(o => o.id === id); if (opt) onPick(opt); }}
          items={options.map(o => ({ value: o.id, label: <b>{o.label}</b> }))}
        />
      </div>
    </SheetModal>
  );
};

export const BattleArena = () => {
  const {
    user, attributes, persona, shadow, battleState, settings, stratum,
    resetBattle, setCurrentPage,
    saveBattleState, enterTowerToday, completeTowerNode, deepenStratumIfNewWeek,
  } = useAppStore(useShallow(s => ({ user: s.user, attributes: s.attributes, persona: s.persona, shadow: s.shadow, battleState: s.battleState, settings: s.settings, stratum: s.stratum, resetBattle: s.resetBattle, setCurrentPage: s.setCurrentPage, saveBattleState: s.saveBattleState, enterTowerToday: s.enterTowerToday, completeTowerNode: s.completeTowerNode, deepenStratumIfNewWeek: s.deepenStratumIfNewWeek })));

  const [activeTab, setActiveTab] = useState<ArenaTab>('battle');
  const uiChannel = useUiChannel();
  const [showPersonaCreate, setShowPersonaCreate] = useState(false);
  const [showReveal, setShowReveal] = useState(false);
  const [showFinalReveal, setShowFinalReveal] = useState(false);
  // v2.7.0.6：显形仪式跑在后台任务里（utils/revealJobs）。用户「转到后台」后任务照跑，
  // 跑完回到战场页就把仪式弹层拉起来放显形演出（演出只在这里放，绝不提前）。
  const stratumJob = useRevealJobs(s => s.stratum);
  const finalJob = useRevealJobs(s => s.final);
  useEffect(() => {
    if (stratumJob?.status === 'done') setShowReveal(true);
  }, [stratumJob?.status]);
  useEffect(() => {
    if (finalJob?.status === 'done') setShowFinalReveal(true);
  }, [finalJob?.status]);
  // 第 27 批：战场页挂着 = 在看月度心魔的横幅；顶部横幅 / 通知点开 → 把对应的仪式卡拉起来
  useWatchAIJob('moon');
  const jobFocus = useAIJobFocus(s => s.request);
  useEffect(() => {
    const f = consumeAIJobFocus(['stratum', 'final', 'moon']);
    if (f?.key === 'stratum') setShowReveal(true);
    else if (f?.key === 'final') setShowFinalReveal(true);
  }, [jobFocus]);
  const revealLabel = (idle: ReactNode): ReactNode => (!stratumJob ? idle : stratumJob.status === 'running' ? <>区层正在显形…</> : stratumJob.status === 'done' ? <>区层已显形，查看</> : <>显形中断，点击处理</>);
  const [revisitPick, setRevisitPick] = useState(false);
  const bag = battleState?.arsenal, arsenalCount = (bag?.relics.length ?? 0) + (bag?.myths.length ?? 0) + (bag?.oaths.length ?? 0), archiveCount = battleState?.defeatedShadowLog?.length ?? 0;
  const [showBattle, setShowBattle] = useState(false);
  const [showVictory, setShowVictory] = useState(false);
  const [personaCardIdx, setPersonaCardIdx] = useState(0);
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [showArsenal, setShowArsenal] = useState(false);
  const [showArchive, setShowArchive] = useState(false);
  const [showPersonaShuffle, setShowPersonaShuffle] = useState(false);
  // ── 高塔（批2） ──
  const [activeEncounter, setActiveEncounter] = useState<{ mob: MobSpec; level: number; nodeId: string } | null>(null);
  // R17 #5：强敌/金色/心魔战利品 → 抽卡仪式（心魔在仪式关闭后再拉 VictoryModal）
  /** 正在结账（存档、抽战利品）：上一屏收了、下一屏还没好。这段时间拉着幕布，别把塔和大厅露出来 */
  const [settling, setSettling] = useState(false);
  const [lootReveal, setLootReveal] = useState<{ source: LootRevealSource; drops: LootDrop[]; sp: number; thenVictory?: boolean } | null>(null);
  const [recap, setRecap] = useState<'descend' | 'defeat' | 'clear' | null>(null);
  const [recapComment, setRecapComment] = useState<string | null>(null);
  const [deepenNotice, setDeepenNotice] = useState(false);
  const [towerOpen, setTowerOpen] = useState(false);
  /** 塔屏把战场页整个盖住了：底下的画收起来、停住，不然看不见的那一屏还在一帧帧画 */
  const [sunk, setSunk] = useState(false);
  useEffect(() => {
    if (!towerOpen) { setSunk(false); return; }
    const timer = setTimeout(() => setSunk(true), 500);
    return () => clearTimeout(timer);
  }, [towerOpen]);
  const [infiltrating, setInfiltrating] = useState(false);
  const [prepChoice, setPrepChoice] = useState<PrepBuff[] | null>(null);
  /** 为什么今晚能挑：写在抽取窗上（今日待办 / 试炼通过几场） */
  const [prepWhy, setPrepWhy] = useState('');
  // 导入音乐（第 13 轮 B 组）：战斗 / 爬塔切到各自的曲目，离开战场页回主页曲目
  // 关底心魔战（没有 activeEncounter 的那场）单独一档「Boss 战」；小影 / 强敌 / 遭遇战是「战斗」
  useEffect(() => {
    setBgmScene(showBattle ? (activeEncounter ? 'battle' : 'boss') : towerOpen ? 'tower' : 'home');
  }, [showBattle, towerOpen, activeEncounter]);
  useEffect(() => () => setBgmScene('home'), []);

  const inShadowTime = isInShadowTime(
    settings.battleShadowTimeDays ?? [5, 6, 0],
    settings.battleShadowTimeStart ?? 20,
    settings.battleShadowTimeEnd ?? 7
  );

  useEffect(() => {
    // 心魔血已打空却没判胜利的坏档：先补上，再做别的——下面的「异变加深」会把它回满血，那一仗就白打了
    void useAppStore.getState().healDeadShadow();
    // 第 6 轮 满月心魔：满月当天（App 跨夜开着也算）进战场页就在后台开始显形
    void useAppStore.getState().ensureMoonShadow();
    // 批3：熟练度/解锁字段惰性迁移（存量技能不回锁，unlocked 缺省按当前属性等级置位）
    void useAppStore.getState().refreshSkillUnlocks();
    // 战场成就自愈：历史竞态丢过壮举记录（见 store.recordBattleFeat 注释），进战场页时对一次账
    void useAppStore.getState().repairBattleFeats();
    // 批3 §4.3：召唤台词懒生成——一次批量 5 条并缓存；无 Key 静默留空（cut-in 走模板）
    // 第 4 轮：失败后记一笔，六小时内不再每次进战场都重来一遍（每次都是一次调用、一次等待）
    void (async () => {
      const { persona: p, settings: st, savePersona } = useAppStore.getState();
      if (!p || p.summonLines || !p.attributePersonas) return;
      const lastTry = summonLineAttemptAt.get(p.id) ?? 0;
      if (Date.now() - lastTry < SUMMON_LINE_RETRY_MS) return;
      summonLineAttemptAt.set(p.id, Date.now());
      const lines = await generateSummonLines(
        st,
        st.attributeNames as Record<AttributeId, string>,
        p.attributePersonas as Record<AttributeId, { name: string; description: string }>,
      ).catch(() => null);
      if (lines) {
        const cur = useAppStore.getState().persona;
        if (cur && !cur.summonLines) await savePersona({ ...cur, summonLines: lines });
      }
    })();
    // 月相日（周一）：未通关区层异变加深——主影回满 + 加深计数
    void deepenStratumIfNewWeek().then(deepened => {
      if (deepened) {
        setDeepenNotice(true);
        playSound('/battle-impact.mp3', 0.5);
      }
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 胜利结算恢复：status 'victory' 持久化后（刷新 / PWA 被杀）重新走一遍胜利流程，
  // 避免奖励悬空、Shadow 尸体被每日回血复活后还得重打一遍。
  // 走的是和正常打赢同一条路（handleVictory）：以前这里直接弹领奖屏，心魔节点的 SP、战利品和「第一层月光 / 一夜通天」就都没了
  useEffect(() => {
    // Lv6 终局：三条血归零后 status 也是 'victory'，但结算归 FinalBossFinale 管，不弹胜利屏
    if (battleState?.finalBossStage === 'finale') return;
    if (!battleState) return;
    const sh = useAppStore.getState().shadow;
    // 旧版本留下的坏档：伪神已破（status=victory）但演出阶段没写上 → 补上阶段，交给终局演出，不弹胜利屏
    if (battleState.status === 'victory' && sh?.isFinalBoss && battleState.finalBossStage === 'revealed') {
      void useAppStore.getState().beginFinalBossFinale();
      return;
    }
    // 更早的坏档：伪神被当普通心魔领过奖（本体已清、档案里有 Lv6 记录）、阶段停在 revealed → 同样补演终局
    if (battleState.status === 'idle' && !sh && battleState.finalBossStage === 'revealed'
      && (battleState.defeatedShadowLog ?? []).some(r => (r.level ?? 0) >= 6)) {
      void useAppStore.getState().beginFinalBossFinale();
      return;
    }
    // 第 13 轮 孤儿胜利：status=victory 但本体没了（旧状态写回滚 / 同步 / 存档损坏）。
    // 区层已通关或没有区层 = 奖早领过了 → 状态静默修回 idle，不再弹一个按了没反应的奖励屏；
    // 区层还在爬 = 奖没领过 → 照常弹，VictoryModal 用区层信息拼占位心魔兜底领奖
    if (battleState.status === 'victory' && !sh && !showBattle && !orphanBossOf(useAppStore.getState().stratum)) {
      void useAppStore.getState().repairOrphanVictory();
      return;
    }
    if (battleState.status === 'victory' && !showBattle && !showVictory) void handleVictory();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [battleState?.status, battleState?.finalBossStage]);

  const todayKey = toLocalDateKey();
  const enteredToday = battleState?.lastChallengeDate === todayKey;
  const sessionActive = !!enteredToday && battleState?.status !== 'session_end' && battleState?.status !== 'victory';
  const stratumCleared = stratum?.status === 'cleared';
  // 主塔区层仍钳在 5：Lv6 顶阙不走「显形第 N 区层」这条路，它有自己的仪式
  const nextStratumLevel = stratum ? Math.min(5, stratum.level + 1) : 1;
  // ── Lv6 伪神闸门（PRD_FINAL_BOSS §2.2）──
  const finalStage = battleState?.finalBossStage;
  const finalDefeated = finalStage === 'defeated';
  const inFinale = finalStage === 'finale';
  /**
   * Lv5 通关 且 伪神还没显形 → 该它出场了。
   * 存量存档里已经在深渊回廊的人也算：用户口径是「打败它以后才会开启后续的无尽关卡」，
   * 先跑进回廊的属于抢跑，塔顶会把他叫回去一次。环数不会丢——enterAbyss 从
   * abyssHighestRing 续号。
   */
  const hasAiKey = !!getAIConfig(settings);
  // 没有 AI Key 的人显不出伪神：已经在深渊回廊里的存量玩家不能被这道闸叫回塔顶（那会让他们永远进不了下一环）
  const abyssWithoutKey = !!stratum?.abyssRing && !hasAiKey;
  const finalBossDue = !!stratumCleared && (stratum?.level ?? 0) >= 5 && !finalStage && !stratum?.revisit && !abyssWithoutKey;
  // ── R19「回头看看」──
  const inRevisit = !!stratum?.revisit;
  const maxCleared = useAppStore(s => s.highestClearedStratum)();
  /** 塔里没有正在进行的攀登（当前层已通关 / 还没显形）时才给「回头看看」 */
  const canRevisit = maxCleared >= 1 && !inRevisit && (stratumCleared || !stratum);
  // 深渊回廊：伪神倒下之后才开（无 Key 又已在回廊里的照常往下）
  const towerTopReached = !!stratumCleared && (stratum?.level ?? 0) >= 5 && (finalDefeated || abyssWithoutKey) && !stratum?.revisit;

  /** 顶上那条提示：和装备库、记账用同一条，在最上层，塔屏盖不住。条子自带图标，句首的 emoji 就不重复画了 */
  const showSpToast = (text: string) => { showLkToast({ text, icon: 'spark', ms: 1900 }); };

  /**
   * 胜利流程由 handleVictory 接管（第 17 批）：BATTLE FINISH 同一拍先调 onVictory 再调 onClose，
   * 以前 onClose 一看 status=victory 就先把领奖屏弹出来——领奖屏和战利品层叠在一起（战利品层淡出时吃掉点击），
   * 「回头看看」的残响战也被发了属性点、心魔结算两次。handleVictory 自己决定：先抽战利品再领奖 / 直接领奖 / 不发奖。
   */
  const victoryFlowRef = useRef(false);
  const handleBattleClosed = () => {
    setShowBattle(false);
    setActiveEncounter(null);
    const st = useAppStore.getState();
    if (st.battleState?.finalBossStage === 'finale') return; // 交给终局演出
    if (st.battleState?.status === 'victory' && st.shadow?.isFinalBoss) { void st.beginFinalBossFinale(); return; } // 伪神不弹胜利屏
    if (st.battleState?.status === 'victory') void handleVictory(); // 已经在走就会自己让开
  };

  const handleVictory = async () => {
    if (victoryFlowRef.current) return;
    victoryFlowRef.current = true;
    setSettling(true);
    try {
      await runVictoryFlow();
    } finally {
      victoryFlowRef.current = false;
      setSettling(false); // 下一屏这时已经开了（同一拍）；中途出错也一定放下来
    }
  };
  const runVictoryFlow = async () => {
    setShowBattle(false);
    // 从 store 现读：开机恢复时这一份闭包里的可能还是空的
    const { battleState: bs, stratum: st } = useAppStore.getState();
    if (bs?.finalBossStage === 'finale') return; // 伪神不走常规心魔结算
    // 主影节点结算：SP 即发 + 标记通关节点 + 批3 心魔战利品（必得遗物 / 35% 共鸣链 / 25% 誓约石）。
    // 节点已经结过（抽战利品那一屏时被杀了进程）→ 直接去领奖，不重复发
    const bossNode = st?.nodes.find(n => n.type === 'boss');
    const settle = !!bossNode && !bossNode.cleared;
    const sp = settle ? await completeTowerNode(bossNode.id) : 0;
    const drops = settle ? await useAppStore.getState().rollTowerLoot('boss', 1) : [];
    // 回头看看：残响不给属性点、不进档案（VictoryModal 就是发属性点的那一屏，跳过）
    if (st?.revisit) {
      await useAppStore.getState().defeatShadow();
      if (settle) setLootReveal({ source: 'boss', drops, sp });
      return;
    }
    if (settle) {
      // 批4 §6.8：通关类壮举——首区层通关 / 一夜通层（本 session 从区层入口爬到心魔）
      const st4 = useAppStore.getState();
      void st4.recordBattleFeat('first_clear');
      if (st4.battleState?.towerSession?.startFloor === 0) void st4.recordBattleFeat('night_climb');
      // R17 #5：抽卡仪式 → DONE AND DUSTED 终幕 → 再进 VictoryModal 领奖
      setLootReveal({ source: 'boss', drops, sp, thenVictory: true });
      return;
    }
    setShowVictory(true);
  };

  // ── 塔屏委托：开战请求（Shadow/强敌/心魔/事件遭遇战） ──
  const handleRequestBattle = (node: StratumNode, eventMob?: MobSpec) => {
    if (!stratum) return;
    if (node.type === 'boss' && !eventMob) {
      setShowBattle(true);
      return;
    }
    const mob = eventMob ?? node.mob;
    if (!mob) return;
    setActiveEncounter({ mob, level: stratum.level, nodeId: node.id });
    setShowBattle(true);
  };

  const handleEncounterEnd = async (outcome: 'victory' | 'defeat' | 'retreat') => {
    const enc = activeEncounter;
    setShowBattle(false);
    setActiveEncounter(null);
    if (!enc) return;
    if (outcome === 'victory') {
      let drops: LootDrop[] = [], sp = 0;
      // 可能要接战利品的那两种才拉幕布；小影打完直接回塔
      if (enc.mob.golden || enc.mob.tier === 'elite') setSettling(true);
      try {
        sp = await completeTowerNode(enc.nodeId, { wasMob: true });
        // 批3：强敌 60% 掉战利品；批5：金色回响必掉满月
        const node = stratum?.nodes.find(n => n.id === enc.nodeId);
        const floorRatio = stratum ? (node?.floor ?? 1) / Math.max(1, stratum.floors) : 0.5;
        if (enc.mob.golden) {
          drops = await useAppStore.getState().rollTowerLoot('golden', floorRatio);
        } else if (enc.mob.tier === 'elite') {
          drops = await useAppStore.getState().rollTowerLoot('elite', floorRatio);
        }
      } finally {
        setSettling(false);
      }
      if (drops.length > 0) {
        // R17 #5：有掉落 → 抽卡仪式；空手（强敌 40%）与小怪保持轻量 toast
        setLootReveal({ source: enc.mob.golden ? 'golden' : 'elite', drops, sp });
      } else if (sp > 0) {
        showSpToast(`${enc.mob.golden ? '金色回响散去' : '节点攻略'} · +${sp} SP`);
      }
    } else if (outcome === 'defeat') {
      setRecap('defeat');
    }
    // retreat：节点未清，可重试
  };

  const handleDescend = async () => {
    const bs = useAppStore.getState().battleState;
    // 批3：下塔撤离 = 「记仇」词缀与记忆台词的事实源
    if (bs) await saveBattleState({ ...bs, status: 'session_end', everRetreatedDown: true });
    setRecap('descend');
  };

  // ── 潜入战场（验收反馈 #4）：首次进入播潜入演出并开 session；session 中直接回塔 ──
  const canInfiltrate = sessionActive || (!enteredToday && inShadowTime);
  const todayLocked = !!enteredToday && !sessionActive && !stratumCleared;

  const handleInfiltrate = () => {
    if (!canInfiltrate) return;
    playSound('/ui-menu.mp3', 0.6);
    if (sessionActive) {
      setTowerOpen(true); // session 进行中：直接回塔，不重播演出
    } else {
      setInfiltrating(true);
    }
  };

  /** 进塔的存档：潜入的画面一盖严就开始写，放完多半已经好了。last = 写之前的「上次进塔是哪天」（它会被写成今天） */
  const entryRef = useRef<{ last?: string; ready: Promise<unknown> } | null>(null);
  const prepareEntry = () => (entryRef.current ??= { last: useAppStore.getState().battleState?.lastChallengeDate, ready: enterTowerToday() });
  /** 潜入的画面撤干净了，叫一声 */
  const leftRef = useRef<() => void>();
  const handleInfiltrationDone = async () => {
    const entry = prepareEntry(), lastEntry = entry.last;
    entryRef.current = null;
    // 塔先在底下搭好，潜入的画面再撤。以前是先撤后搭，中间会把大厅露出来闪一下（12-31 作者）
    try {
      await entry.ready;
      setTowerOpen(true);
      await painted();
    } finally {
      // 收场还要放三分之一秒：塔露出来了再说话，别把提示压在收场上面。最多等一秒
      await new Promise<void>((r) => { leftRef.current = r; setTimeout(r, 1000); setInfiltrating(false); });
    }
    // 批4 §6.2 备战抽取（每次登塔一次）：底子抽 1 张直接生效；今日完成待办 ≥3 多一张，试炼每通过一场多一张（最多两张）——多于 1 张就挑 1
    const st = useAppStore.getState();
    const ts = st.battleState?.towerSession;
    if (ts && ts.dateKey === toLocalDateKey() && !ts.prepDrawnId) {
      const todayDone = st.todoCompletions
        .filter(tc => tc.date === toLocalDateKey())
        .reduce((s, tc) => s + (tc.count ?? 1), 0);
      const days = prepTrialDays(new Date(), settings.battleShadowTimeStart ?? 20, settings.battleShadowTimeEnd ?? 7, lastEntry);
      const trials = settings.trialEnabled === false ? 0 : days.reduce((n, d) => n + trialDayTotals(st.activities, d).passed, 0);
      const options = rollPrepDraw(prepDrawCount(todayDone, trials));
      if (options.length >= 2) {
        setPrepWhy([...(todayDone >= 3 ? [copyText('今天的待办做得勤')] : []), ...(trials > 0 ? [copyFill('试炼通过 {0} 场', trials)] : [])].join('，'));
        setPrepChoice(options);
      } else if (options.length === 1) {
        await st.applyPrepBuff(options[0]);
        showSpToast(`备战抽取 · ${options[0].label}`);
      }
    }
  };

  // session 结束（败退/下塔/心魔讨伐）→ 自动收起塔屏，回顾在战场页弹出
  useEffect(() => {
    if (towerOpen && !sessionActive) setTowerOpen(false);
  }, [towerOpen, sessionActive]);

  // Lv6 终局演出的开关要「闩住」：defeatFinalBoss 会把 finalBossStage 推到 'defeated'，
  // 若直接拿 inFinale 当 isOpen，掉落屏会在结算落库的同一帧被卸掉——玩家根本看不见奖励。
  const [finaleOpen, setFinaleOpen] = useState(false);
  /** 战斗、翻战利品、领奖、终局还占着屏幕：塔屏定格，成就这些解锁画面也等它们收完 */
  const covered = showBattle || showVictory || !!lootReveal || finaleOpen;
  const curtain = settling || showVictory || !!lootReveal;
  useUnlockHold(covered);
  // 演出阶段现在在致命一击落地时就写上了：战斗窗还开着（死亡叙事没播完）时先不开，关窗后再接管
  useEffect(() => { if (inFinale && !showBattle) setFinaleOpen(true); }, [inFinale, showBattle]);

  // 批4 §6.6 黑猫败因信：败退当晚后台写信（AI/模板兜底）→ 下次打开黑猫时投递
  useEffect(() => {
    if (recap === 'defeat') void useAppStore.getState().deliverDefeatLetter();
  }, [recap]);

  // 批3 §7.3 影之评语：回顾弹出时后台取一句 AI 点评（可在设置关闭；无 Key 静默跳过）
  useEffect(() => {
    if (!recap) { setRecapComment(null); return; }
    const { settings: st, battleState: bs, stratum: stm } = useAppStore.getState();
    if (st.battleCommentEnabled === false || !stm) return;
    const ts = bs?.towerSession;
    let alive = true;
    void generateRecapComment(st, {
      reason: recap,
      floors: ts?.floorsClimbed ?? 0,
      mobs: ts?.mobsDefeated ?? 0,
      damage: ts?.damageDealt ?? 0,
      maxHit: ts?.maxSingleHit ?? 0,
      weakHits: ts?.weaknessHits ?? 0,
      stratumName: stm.name,
    }).then(c => { if (alive && c) setRecapComment(c); }).catch(() => undefined);
    return () => { alive = false; };
  }, [recap]);

  // ── 入口屏：这一刻该说什么、能做什么（画法全在 arena/Lobby） ──
  const baseHp = settings.battlePlayerMaxHp ?? 40, maskId = persona?.equippedMaskAttribute;
  const me: LobbyMe = {
    name: user?.name ?? copyText('旅行者'), level: attributes.reduce((s, a) => s + a.level, 0),
    mask: maskId ? { id: maskId, name: settings.attributeNames[maskId] } : undefined,
    hp: battleState?.playerHp ?? baseHp, hpMax: battleState?.playerMaxHp ?? baseHp, sp: battleState?.sp ?? 0,
  };
  const notes: LobbyNote[] = [], rows: LobbyRow[] = [];
  let main: LobbyMain | null = null, hint: ReactNode;
  const say = (id: string, mark: LobbyNote['mark'], title: ReactNode, body?: ReactNode, more?: Partial<LobbyNote>) => { notes.push({ id, mark, title, body, ...more }); };
  const menu = (id: string, label: ReactNode, note: ReactNode, onTap: () => void) => { rows.push({ id, label, note, onTap: () => { playSound('/ui-menu.mp3', 0.4); onTap(); } }); };
  const summon = { label: <>召唤 Persona</>, onTap: () => setShowPersonaCreate(true) };

  if (!persona) {
    say('none', 'mask', <>你尚未召唤 Persona</>, <>回答五个问题，觉醒你内心的五灵 Persona</>);
    main = summon;
  } else if (!stratum) {
    say('dark', 'tower', <>影时间高塔隐于夜色</>, <>第 1 区层尚未显形。</>);
    main = { label: revealLabel(<>区层显形仪式</>), onTap: () => setShowReveal(true) };
  } else {
    if (deepenNotice) say('deepen', 'fullmoon', <>月相日 · 异变加深</>, <>心魔已回满，气息比上周更加危险。</>, { tone: 'hot', onClose: () => setDeepenNotice(false) });
    // 第 6 轮 满月心魔：满月当天 / 本环守卫是它时的横幅
    const ms = finalDefeated ? battleState?.moonShadow : undefined;
    if (ms) {
      const moon = (title: ReactNode, body: ReactNode) => say('moon', 'fullmoon', title, body, { tone: 'moon', attrs: { 'data-moon-banner': ms.status } });
      const name = ms.name ?? copyText('月度心魔');
      if (ms.status === 'installed' && shadow?.moonSlot && shadow.moonSlot === ms.slot && !stratumCleared) moon(<>本环守卫 · {shadow.name}</>, <>满月凝成的月度心魔。击败它额外 +30 SP，岁时册会收下这一轮满月。</>);
      else if (ms.date === todayKey) {
        if (ms.status === 'generating') {
          if (ms.eligible) moon(<>月度心魔显形中……</>, <>这一环的顶层稍后开放——它正在把这个月凝成形。</>);
          else moon(<>今晚满月</>, <>回廊底部有什么在凝聚……今晚新开的那一环，守卫会换成这个月的月度心魔。</>);
        } else if (ms.status === 'ready') moon(<>今晚满月 · {name}</>, <>它在回廊底部等你——今晚新开的那一环，守卫会换成它。</>);
        else if (ms.status === 'skipped') moon(<>今晚满月</>, <>这一环是今天之前就进来的——这个月的月度心魔不会出现，下个满月再见。</>);
        else if (ms.status === 'defeated') moon(<>{name} · 已封印</>, <>这一轮满月已经收进岁时册。</>);
      }
    }

    const goTop = async () => {
      playSound('/ui-menu.mp3', 0.6);
      await useAppStore.getState().endRevisit();
      setTowerOpen(false);
      showSpToast(copyText('已回到塔顶'));
    };
    if (inRevisit) say('revisit', 'again', <>你在回望第 {stratum.level} 区层</>, <>这里的收获照常进背包，但进度、HP 上限与档案都不动。</>);

    // 重游的那层打穿了：只剩回塔顶。这时候绝不能给「显形下一区层」，那会拿一座低层的新塔盖掉寄存着的主线
    if (inRevisit && stratumCleared) main = { label: <>回到塔顶</>, onTap: () => void goTop() };
    else if (finalBossDue && hasAiKey) {
      // Lv6 · 伪神显形入口（击败之前深渊入口不出现）
      say('final', 'gleam', <>塔顶之上还有一层</>, <>五个区层都空了，可上面的黑暗没有散。有个东西一直在那儿——它在等你把塔走完，好把结论念给你听。</>);
      main = { label: !finalJob || finalJob.status === 'done' ? <>登上顶阙</> : finalJob.status === 'running' ? <>它正在读你的记录…</> : <>显形中断，点击处理</>, onTap: () => { playSound('/battle-impact.mp3', 0.7); setShowFinalReveal(true); } };
    } else if (finalBossDue) {
      // 无 AI Key：不开放（用户拍板不做本地兜底——它必须读得懂你）
      say('final', 'lock', <>终局将至</>, <>高塔之上还有一层，但它需要读得懂你。去「设置 → AI 服务」配一个 Key，它才会显形。</>);
      main = { label: <>前往设置</>, onTap: () => openSettingsAt('ai') };
    } else if (towerTopReached) {
      if (stratum.abyssRing) say('abyss', 'pit', <>回廊·第{stratum.abyssRing}环已破</>, <>回廊仍在向下盘旋——守卫的词缀会一环比一环更多。最深纪录：第 {Math.max(battleState?.abyssHighestRing ?? 0, stratum.abyssRing)} 环</>);
      else say('abyss', 'orb', <>伪神已被终结</>, <>它替你写的那句结论，已经被你划掉了。塔顶之上没有天空——只有向下盘旋的「深渊回廊」。</>);
      main = {
        label: stratum.abyssRing ? <>深入下一环</> : <>踏入深渊回廊</>,
        onTap: async () => {
          playSound('/battle-seal.mp3', 0.6);
          await useAppStore.getState().enterAbyss();
          showSpToast(copyFill('{0} · 显形', useAppStore.getState().stratum?.name ?? copyText('深渊回廊')));
          if (sessionActive) setTowerOpen(true); // 同晚连环：直接回战场继续
        },
      };
      if (!sessionActive) hint = enteredToday ? <>今晚的攀登已结束——新环将在下次潜入时等你</> : <>环显形后，影时间潜入即可进入</>;
    } else if (stratumCleared) {
      say('clear', 'trophy', <>区层已攻略</>, <>上方的黑暗开始蠕动。</>);
      main = { label: revealLabel(<>显形第 {nextStratumLevel} 区层</>), onTap: () => setShowReveal(true) };
    } else if (todayLocked) say('locked', 'moon', <>今晚的攀登已结束</>, <>进度已被月光标记——明晚再潜入。</>);
    else {
      main = { label: sessionActive ? <>回到战场</> : canInfiltrate ? <>潜入战场</> : <>等待影时间</>, disabled: !canInfiltrate, onTap: handleInfiltrate };
      if (!canInfiltrate) hint = <ShadowHours days={settings.battleShadowTimeDays} from={settings.battleShadowTimeStart} />;
    }

    if (inRevisit && !stratumCleared) menu('top', <>回到塔顶</>, undefined, () => void goTop());
    // R19「回头看看」：重开一层走过的区层（只刷战利品与 SP，不推进度）
    if (canRevisit) menu('revisit', <>回头看看</>, <>1–{maxCleared} 区层</>, () => setRevisitPick(true));
    menu('arsenal', <>装备库</>, arsenalCount || undefined, () => setShowArsenal(true));
    menu('archive', <>阴影档案馆</>, archiveCount || undefined, () => setShowArchive(true));
  }

  return (
    <>
    <P5RPage active={uiChannel === 'p5'}>
      <motion.div key="battle-page" data-pagefade data-sunk={sunk || undefined} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="relative isolate space-y-5 pb-8">
        <ArenaStage />
        <ArenaHead open={inShadowTime} tab={activeTab} onTab={setActiveTab} onBack={() => setCurrentPage('menu')} />
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={activeTab} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 10 }} transition={{ duration: 0.15 }}>
            {activeTab === 'battle' ? <Lobby me={me} stratum={persona ? stratum : null} shadow={shadow} attrNames={settings.attributeNames as Record<AttributeId, string>} notes={notes} main={main} hint={hint} rows={rows} />
              : activeTab === 'settings' ? <ArenaSettings open={inShadowTime} canShuffle={!!persona} onShuffle={() => setShowPersonaShuffle(true)} onReset={() => setShowResetConfirm(true)} />
              : persona ? <PersonaCodex attrIdx={personaCardIdx} onSelectAttr={setPersonaCardIdx} />
              : <LobbyMenu notes={[{ id: 'none', mark: 'mask', title: <>还没有 Persona</>, body: <>回答五个问题，觉醒你内心的五灵 Persona</> }]} main={summon} rows={[]} />}
          </motion.div>
        </AnimatePresence>
      </motion.div>
    </P5RPage>

    {/* R19「回头看看」：选一层重游 */}
    <SheetModal
      isOpen={revisitPick} onClose={() => setRevisitPick(false)} title="回头看看" ghost="REVISIT"
      footer={<div className="flex"><button type="button" onClick={() => setRevisitPick(false)} className="flex-1 rounded-xl bg-gray-100 dark:bg-gray-800">先不去</button></div>}
    >
      <div className="space-y-4 text-gray-900 dark:text-gray-100">
        <p className="text-sm leading-relaxed">走过的区层还在原处。重游只为再刷一遍战利品与 SP——不推进度、不加 HP 上限，心魔也不会再入档案。</p>
        <Chips
          big cols={1} label="选一层重游" value={[]}
          onPick={async (lv) => {
            setRevisitPick(false);
            playSound('/battle-seal.mp3', 0.5);
            await useAppStore.getState().startRevisit(lv);
            showSpToast(`回望 · 第 ${lv} 区层已展开`);
          }}
          items={Array.from({ length: maxCleared }, (_, i) => {
            const { maxHp, maxHp2 } = SHADOW_LEVEL_CONFIG[i];
            return { value: i + 1, label: <><b>第 {i + 1} 区层</b><small>小影 Lv{i + 1} · 心魔 {maxHp}{maxHp2 ? `+${maxHp2}` : ''} HP</small></> };
          })}
        />
      </div>
    </SheetModal>

    <ConfirmDialog
      isOpen={showResetConfirm} title="确认要重置所有战场数据吗？" tone="danger" confirmText="重置" cancelText="取消"
      description="清除所有 Persona、Shadow、击败史与 HP 上限加成；未使用的 SP 会保留。此操作不可撤销。"
      onConfirm={() => { setShowResetConfirm(false); void resetBattle(); }} onCancel={() => setShowResetConfirm(false)}
    />

    {/* Sub-modals */}
    <PersonaCreateModal isOpen={showPersonaCreate} onClose={() => setShowPersonaCreate(false)} />
    <StratumRevealModal isOpen={showReveal} onClose={() => setShowReveal(false)} level={nextStratumLevel} />
    <FinalBossRevealModal isOpen={showFinalReveal} onClose={() => setShowFinalReveal(false)} />
    {/* Lv6 终局演出：三条血归零后接管；杀进程重入靠 finalBossStage='finale' 恢复 */}
    <FinalBossFinale
      isOpen={finaleOpen}
      onDone={() => {
        setFinaleOpen(false);
        setShowBattle(false);
        setTowerOpen(false);
        setRecap('clear');
      }}
    />
    <BattleModal
      isOpen={showBattle}
      onClose={handleBattleClosed}
      onVictory={() => void handleVictory()}
      encounter={activeEncounter ? { mob: activeEncounter.mob, level: activeEncounter.level } : null}
      onEncounterEnd={(o) => void handleEncounterEnd(o)}
    />
    <VictoryModal
      isOpen={showVictory}
      onClose={() => {
        setShowVictory(false);
        if (useAppStore.getState().stratum?.status === 'cleared') setRecap('clear');
      }}
    />
    {/* 幕布：从打完的大字一直拉到最后一屏结算收掉，中间哪一屏先收、哪一屏后开都不会露底 */}
    <AnimatePresence>{curtain && <ResultCurtain key="curtain" />}</AnimatePresence>
    {/* R17 #5：战利品抽卡仪式（强敌/金色即场；心魔在终幕后接 VictoryModal） */}
    <AnimatePresence>
      {lootReveal && (
        <LootReveal
          open
          source={lootReveal.source}
          drops={lootReveal.drops}
          sp={lootReveal.sp}
          onClose={() => {
            const next = lootReveal.thenVictory;
            setLootReveal(null);
            if (next) setShowVictory(true);
          }}
        />
      )}
    </AnimatePresence>
    <PersonaShuffleModal isOpen={showPersonaShuffle} onClose={() => setShowPersonaShuffle(false)} />
    {/* 塔内独立界面（验收反馈 #4）+ 潜入演出 */}
    <AnimatePresence>
      {towerOpen && (
        <TowerScreen
          open={towerOpen}
          onClose={() => setTowerOpen(false)}
          onDescend={() => void handleDescend()}
          onRequestBattle={handleRequestBattle}
          onToast={showSpToast}
          interactive={sessionActive}
          covered={covered}
          ready={infiltrating}
        />
      )}
    </AnimatePresence>
    <AnimatePresence onExitComplete={() => leftRef.current?.()}>
      {infiltrating && <InfiltrationOverlay onCover={() => { prepareEntry().ready.catch(() => { /* 放完再等它的时候一起报 */ }); }} onDone={() => void handleInfiltrationDone()} />}
    </AnimatePresence>
    {/* 批4 §6.2：备战抽取（今日待办、试炼的犒赏）。和塔屏同一拍挂上、写在它后面：后挂的弹层在上，返回键先归它 */}
    <AnimatePresence>
      {prepChoice && (
        <PrepDraw
          options={prepChoice} why={prepWhy}
          onPick={(opt) => {
            void useAppStore.getState().applyPrepBuff(opt);
            setPrepChoice(null);
            playSound('/battle-seal.mp3', 0.5);
            showSpToast(`备战抽取 · ${opt.label}`);
          }}
        />
      )}
    </AnimatePresence>
    {/* 批3：装备库 + 阴影档案馆 */}
    <AnimatePresence>
      {showArsenal && <ArsenalModal open={showArsenal} onClose={() => setShowArsenal(false)} />}
    </AnimatePresence>
    <AnimatePresence>
      {showArchive && <ShadowArchiveModal open={showArchive} onClose={() => setShowArchive(false)} />}
    </AnimatePresence>
    <LkToastHost />
    <AnimatePresence>
      {recap && stratum && (
        <TowerRecapModal
          reason={recap}
          stats={battleState?.towerSession}
          stratum={stratum}
          comment={recapComment}
          onClose={() => setRecap(null)}
        />
      )}
    </AnimatePresence>
    </>
  );
};
