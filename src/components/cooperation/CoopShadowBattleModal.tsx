/**
 * 联机暗影狩猎 · 战斗面板
 *
 * 两人共享 Boss HP + 共鸣印记 + COMBO 计数器，异步回合制。
 * 单日常规攻击限 1 次；总攻击（COMBO ≥ 5 解锁）每人每 Boss 限 1 次，不占当日回合。
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useAppStore } from '@/store';
import { useCloudSocialStore } from '@/store/cloudSocial';
import {
  attackCoopShadow,
  allOutAttack,
  allOutDamage as allOutDamageOf,
  ALL_OUT_COMBO_CAP,
  identifyShadow,
  listAttacksFor,
  hpFromAttackLog,
  ALL_OUT_COMBO,
} from '@/services/coopShadows';
import { sumDamagePlus } from '@/utils/confidantLevels';
import { getUserId } from '@/services/pocketbase';
import { archetypeById } from '@/constants/coopShadowPool';
import { isDailyAttackWindow } from '@/utils/moonPhase';
import type { AttributeId, CoopAttack, CoopShadow, PersonaSkill } from '@/types';
import { triggerLightHaptic, playSound } from '@/utils/feedback';
import { Finish } from '@/components/cheer/Finish';
import { ShadowBossSVG } from '@/components/cooperation/ShadowBossSVG';
import { SheetModal } from '@/components/SheetModal';
import { Chips, Field, FormError, SheetActions } from '@/ui/dialog/parts';
import { Murmur } from '@/components/talk/Talk';
import { copyTable, copyText } from '@/i18n/core';
import './rank-plate.css';
import './hunt.css';

interface Props {
  isOpen: boolean;
  shadow: CoopShadow | null;
  partnerName: string;
  onClose: () => void;
  onVictory?: () => void;
}

const ATTR_IDS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];

const ATTR_LABELS: Record<AttributeId, string> = copyTable({ knowledge: '知识', guts: '胆量', dexterity: '灵巧', kindness: '温柔', charm: '魅力' });

const SKILL_TYPE: Record<PersonaSkill['type'], string> = copyTable({ damage: '伤害', crit: '暴击', charge: '蓄力', buff: '强化', debuff: '弱化', heal: '治疗', attack_boost: '攻击强化' });

const COMBO_THRESHOLD = ALL_OUT_COMBO;

/** 现身那一段看过没有：按这只影子的 id 记在本机 */
const seenKey = (id: string) => `velvet_coop_shadow_entered_${id}`;
const hasSeen = (id: string) => { try { return localStorage.getItem(seenKey(id)) === '1'; } catch { return false; } };
const markSeen = (id: string) => { try { localStorage.setItem(seenKey(id), '1'); } catch { /* 存不了就下次再放一遍 */ } };

export function CoopShadowBattleModal({ isOpen, shadow: shadowProp, partnerName, onClose, onVictory }: Props) {
  const persona = useAppStore(s => s.persona);
  const battleState = useAppStore(s => s.battleState);
  const attributes = useAppStore(s => s.attributes);
  const settings = useAppStore(s => s.settings);
  const confidants = useAppStore(s => s.confidants);
  const upsertCoopShadow = useCloudSocialStore(s => s.upsertCoopShadow);
  // 从 store 实时订阅 —— 上层传进来的 shadow 是创建时的快照，
  // 攻击/总攻击后的最新状态（hp / combo / all_out_by_*）要从 store 取
  const shadow = useCloudSocialStore(
    s => (shadowProp ? s.coopShadows.find(x => x.id === shadowProp.id) ?? shadowProp : null),
  );

  // 当前选中的技能属性 tab（用本地 persona 绑定属性为默认）
  const defaultAttr = persona?.equippedMaskAttribute ?? 'knowledge';
  const [selectedAttr, setSelectedAttr] = useState<AttributeId>(defaultAttr);
  useEffect(() => setSelectedAttr(defaultAttr), [defaultAttr]);

  const [attackLog, setAttackLog] = useState<CoopAttack[]>([]);
  const [logLoading, setLogLoading] = useState(false);
  const [working, setWorking] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [flashDmg, setFlashDmg] = useState<{ n: number; isAllOut?: boolean; isCrit?: boolean } | null>(null);
  const [allOutFiring, setAllOutFiring] = useState(false);
  const [allOutDamage, setAllOutDamage] = useState<number | null>(null);
  // 总攻击（第 6 轮）：两个人的等级和 × COMBO；对方的等级和取 COOP 名片快照，拿不到按我方算
  const coopBonds = useCloudSocialStore(s => s.coopBonds);
  const myTotalLevels = attributes.reduce((s, a) => s + (a.level ?? 1), 0);
  const partnerTotalLevels = (shadowProp && coopBonds.find(b => b.id === shadowProp.bondId)?.otherProfile?.totalLv) || myTotalLevels;
  // COMBO 弹字：未满 5 时，每次变化显示一行"COMBO × N"，2s 后淡出
  const [comboFlash, setComboFlash] = useState<{ n: number; key: number } | null>(null);
  const lastComboRef = useRef<number | null>(null);

  // 三段：两个人都识破之前 → 它现身（每只只放一次，1.8 秒）→ 开打
  const bothIdentified = !!(shadow?.identifiedByA && shadow?.identifiedByB);
  const [entering, setEntering] = useState(false);
  const phase = !bothIdentified ? 'identifying' : entering ? 'entering' : 'battle';
  const showUp = isOpen && bothIdentified && shadow?.status === 'active' ? shadow.id : null;
  // 用 layout effect：先画一帧战斗画面再切过去会闪
  useLayoutEffect(() => {
    if (!showUp || hasSeen(showUp)) return;
    markSeen(showUp);
    setEntering(true);
    playSound('/battle-seal.mp3', 0.7);
    const id = window.setTimeout(() => setEntering(false), 1800);
    return () => { window.clearTimeout(id); setEntering(false); };
  }, [showUp]);

  // 拉 attack log
  useEffect(() => {
    if (!isOpen || !shadow) return;
    setLogLoading(true);
    listAttacksFor(shadow.id)
      .then(list => {
        setAttackLog(list);
        // 血量按日志算（对方那一下可能被本机缓存的写回抹掉了）
        const hp = hpFromAttackLog(shadow.hpMax, list);
        if (shadow.status === 'active' && hp !== shadow.hpCurrent) upsertCoopShadow({ ...shadow, hpCurrent: hp });
      })
      .catch(err => {
        console.warn('[CoopShadowBattleModal] listAttacksFor failed', err);
        setAttackLog([]);
      })
      .finally(() => setLogLoading(false));
  }, [isOpen, shadow?.id]);

  const archetype = shadow ? archetypeById(shadow.shadowId) : undefined;
  const displayName = copyText(shadow?.nameOverride || archetype?.names?.[0] || '羁绊之影');
  const description = copyText(archetype?.description ?? '');

  const hpPct = shadow ? Math.max(0, Math.round((shadow.hpCurrent / shadow.hpMax) * 100)) : 0;
  const pbUserId = getUserId() ?? undefined;

  const resonanceActive = !!(
    shadow?.resonanceUntil
    && shadow.resonanceUntil.getTime() > Date.now()
    && shadow.resonanceBy
    && shadow.resonanceBy !== pbUserId
  );
  const resonanceMine = !!(
    shadow?.resonanceUntil
    && shadow.resonanceUntil.getTime() > Date.now()
    && shadow.resonanceBy === pbUserId
  );

  // 判断今天是否已经攻击过（总攻击 day='allout' 不计入）
  const today = localDayKey();
  const iAlreadyAttackedToday = attackLog.some(
    a => a.attackerId === pbUserId && a.day === today,
  );

  // COMBO & 总攻击可用性
  const comboCount = shadow?.comboCount ?? 0;
  const comboReady = comboCount >= COMBO_THRESHOLD;
  const iAmA = shadow?.userAId === pbUserId;
  const myAllOutUsed = shadow ? (iAmA ? shadow.allOutByA : shadow.allOutByB) : false;
  const allOutAvailable = !!shadow && shadow.status === 'active' && comboReady && !myAllOutUsed;

  // COMBO 变化 → 未到 5 时弹一个 2s 的瞬时提示；到 5 用持久的 READY 状态
  useEffect(() => {
    if (!shadow) return;
    const prev = lastComboRef.current;
    lastComboRef.current = comboCount;
    if (prev === null) return; // 首次打开面板不触发
    if (comboCount <= prev) return; // 只对增量触发
    if (comboCount < COMBO_THRESHOLD) {
      setComboFlash({ n: comboCount, key: Date.now() });
    }
  }, [comboCount, shadow]);
  // 自动淡出
  useEffect(() => {
    if (!comboFlash) return;
    const t = window.setTimeout(() => setComboFlash(null), 2000);
    return () => window.clearTimeout(t);
  }, [comboFlash]);

  // 属性 → 当前佩戴的"子 Persona"名字（attributePersonas 里那套每属性一个的展示名）
  const resolveSubPersonaName = (attr: AttributeId): string => {
    const sub = persona?.attributePersonas?.[attr]?.name?.trim();
    return sub || persona?.name || copyText('未命名');
  };
  const equippedName = resolveSubPersonaName(selectedAttr);

  // 当前可用技能（按选中属性筛 + level 限制 + 过滤 heal）
  // 联机模式玩家没有血条 —— heal 类技能在这里直接隐藏不让选
  const currentAttrLevel = attributes.find(a => a.id === selectedAttr)?.level ?? 1;
  const availableSkills: PersonaSkill[] = useMemo(() => {
    if (!persona) return [];
    const pool = persona.skills?.[selectedAttr] ?? [];
    return pool.filter(s => s.level <= currentAttrLevel && s.type !== 'heal');
  }, [persona, selectedAttr, currentAttrLevel]);

  // 与单人战一致的 damagePlus 加成（来自同伴 buff）
  const damagePlusMap = useMemo(() => sumDamagePlus(confidants), [confidants]);

  const windowOpen = isDailyAttackWindow(new Date());

  // 我是否已识破 / 是否能点识破 —— phase === 'identifying' 时用
  const myIdentified = shadow ? (iAmA ? shadow.identifiedByA : shadow.identifiedByB) : false;
  const partnerIdentified = shadow ? (iAmA ? shadow.identifiedByB : shadow.identifiedByA) : false;

  const handleIdentify = async () => {
    if (!shadow || working || myIdentified) return;
    setWorking(true);
    setErr(null);
    triggerLightHaptic();
    playSound('/battle-awaken.mp3', 0.7);
    try {
      const updated = await identifyShadow(shadow);
      upsertCoopShadow(updated);
    } catch (e) {
      setErr(e instanceof Error ? e.message : '识破失败');
    } finally {
      setWorking(false);
    }
  };

  const handleAttrChange = (next: AttributeId) => {
    if (next === selectedAttr) return;
    setSelectedAttr(next);
    playSound('/ui-menu.mp3', 0.55);
  };

  const handleAttack = async (skill: PersonaSkill) => {
    if (!shadow || !persona || working) return;
    if (iAlreadyAttackedToday) {
      setErr('今天你已经对这只羁绊之影出过手了，明天再来');
      return;
    }
    if (!windowOpen) {
      setErr('月相攻击窗口已关闭（每日 18:00 – 次日 07:00 可战斗）');
      return;
    }
    if (!battleState) {
      setErr('请先在逆影战场初始化你的战斗状态');
      return;
    }
    if (battleState.sp < skill.spCost) {
      setErr(`SP 不足（需 ${skill.spCost}）`);
      return;
    }

    setWorking(true);
    setErr(null);
    triggerLightHaptic();
    // 伤害类走 /pi.mp3（打击感）；buff/debuff 类走 /penalty.mp3（状态施加感）
    playSound(isHit(skill) ? '/pi.mp3' : '/penalty.mp3', 0.7);

    try {
      // damageRaw = skill.power + 同伴 damagePlus 加成（与单人战计算一致）
      const damageRaw = skill.power + (damagePlusMap[selectedAttr] ?? 0);

      const result = await attackCoopShadow({
        shadow,
        personaId: persona.id,
        personaName: equippedName,  // 使用当前属性对应的子 Persona 名
        skillKind: skill.type,
        skillName: skill.name,
        skillAttribute: selectedAttr,
        damageRaw,
        history: useCloudSocialStore.getState().coopShadows,
      });

      // 联机模式玩家没有血条 —— 只扣 SP。上面隔了一次网络请求，按这一刻的战况扣，别拿出手前的快照写回去
      await useAppStore.getState().patchBattleState(bs => ({ sp: Math.max(0, bs.sp - skill.spCost) }));

      upsertCoopShadow(result.updatedShadow);
      setAttackLog(prev => [result.attack, ...prev]);
      // buff/debuff 类不显示伤害浮字
      if (!result.isBuffCast) {
        setFlashDmg({ n: result.attack.damageFinal, isCrit: result.critTriggered });
        setTimeout(() => setFlashDmg(null), 1200);
      }

      if (result.defeatedNow && onVictory) {
        setTimeout(() => onVictory(), 800);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : '攻击失败');
    } finally {
      setWorking(false);
    }
  };

  const handleAllOut = async () => {
    if (!shadow || !persona || working || !allOutAvailable) return;
    setWorking(true);
    setErr(null);
    // 先弹出特效
    setAllOutFiring(true);
    triggerLightHaptic();
    playSound('/battle-start.mp3', 0.85);
    // 特效末尾再补一记 "pi" —— 视觉特效收尾的落点音
    const piTimer = window.setTimeout(() => playSound('/pi.mp3', 0.75), 1100);

    try {
      const result = await allOutAttack({
        shadow,
        personaId: persona.id,
        personaName: equippedName,
        myTotalLevels,
        partnerTotalLevels,
        history: useCloudSocialStore.getState().coopShadows,
      });
      upsertCoopShadow(result.updatedShadow);
      setAttackLog(prev => [result.attack, ...prev]);
      // 特效里亮出伤害数字（第 6 轮：双人名 + 双斩 + 伤害，1.8 秒）
      setAllOutDamage(result.attack.damageFinal);
      setFlashDmg({ n: result.attack.damageFinal, isAllOut: true });
      setTimeout(() => setFlashDmg(null), 1600);

      if (result.defeatedNow && onVictory) {
        // 让特效播完再进结算
        setTimeout(() => {
          setAllOutFiring(false);
          setAllOutDamage(null);
          onVictory();
        }, 1900);
      } else {
        setTimeout(() => { setAllOutFiring(false); setAllOutDamage(null); }, 1800);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : '总攻击失败');
      setAllOutFiring(false);
      window.clearTimeout(piTimer);
    } finally {
      setWorking(false);
    }
  };

  const foeName = phase === 'identifying' ? '？？？' : displayName;
  const canHit = !iAlreadyAttackedToday && windowOpen && shadow?.status === 'active' && !!persona;
  const why = iAlreadyAttackedToday ? <>你今日已出手 · 明天 18:00 后再来</>
    : !windowOpen ? <>月相攻击窗口已闭合（每日 18:00 – 次日 07:00）</>
    : shadow?.status !== 'active' ? (shadow?.status === 'defeated' ? <>这只羁绊之影已经被封印了。</> : <>这只羁绊之影已经退走了。</>)
    : <>你还没有创建 Persona —— 先去「逆影战场」召唤一位面具</>;
  const buffs = shadow?.sharedBuffs;

  return (
    <>
      <SheetModal
        isOpen={isOpen && !!shadow} onClose={onClose} title="羁绊之影" ghost="SHADOW" maxHeightClass="max-h-[92dvh]"
        footer={phase === 'identifying'
          ? <SheetActions ok={myIdentified ? `你已识破 · 等待 @${partnerName} 一起揭开真相` : '识破 SHADOW'} onOk={() => void handleIdentify()} busy={working} disabled={!!myIdentified} />
          : phase === 'battle' && allOutAvailable && (
            <>
              <p className="mb-2 text-center text-[13px] font-bold">(Lv{myTotalLevels} + Lv{partnerTotalLevels}) × COMBO {Math.min(comboCount, ALL_OUT_COMBO_CAP)} ≈ {allOutDamageOf(myTotalLevels, partnerTotalLevels, comboCount)} · 不占当日回合</p>
              <SheetActions ok="总攻击" onOk={() => void handleAllOut()} busy={working} />
            </>
          )}
      >
        {shadow && (
          <div className="space-y-4">
            <div className="hu" data-veil={phase === 'identifying' || undefined} data-in={phase === 'entering' || undefined} data-hit={flashDmg ? '' : undefined} style={{ '--hp': `${hpPct}%` } as CSSProperties}>
              <i aria-hidden className="hu-bg" />
              <i aria-hidden className="hu-gh">SHADOW</i>
              <div className="hu-pic"><ShadowBossSVG shadowId={shadow.shadowId} size={phase === 'entering' ? 230 : 172} intensity={phase === 'battle' ? 1 - hpPct / 100 : 1} /></div>
              <p className="hu-nm">{foeName}</p>
              {phase === 'battle' && (
                <>
                  <p className="hu-wk"><small>弱点</small>{settings.attributeNames[shadow.weaknessAttribute] || copyText(ATTR_LABELS[shadow.weaknessAttribute])}</p>
                  <p className="hu-no"><small>HP</small><b>{shadow.hpCurrent.toLocaleString()}</b><span>/ {shadow.hpMax.toLocaleString()}</span></p>
                  <span className="hu-hp" role="progressbar" aria-label="剩余体力" aria-valuemin={0} aria-valuemax={100} aria-valuenow={hpPct}><i /></span>
                  {(comboReady || comboFlash) && <p key={comboReady ? 'ready' : comboFlash?.key} className="hu-co"><b>{comboCount}</b><small>COMBO</small></p>}
                  {flashDmg && <p key={flashDmg.n} role="status" className="hu-dm">{flashDmg.isAllOut ? <small>ALL-OUT</small> : flashDmg.isCrit && <small>CRITICAL</small>}{flashDmg.n}</p>}
                </>
              )}
            </div>

            {phase === 'entering' && <Murmur>{copyText(archetype?.line ?? '“你们终于看清我了。”')}</Murmur>}

            {phase === 'identifying' && (
              <>
                <p className="text-[14px] leading-relaxed">{description || copyText('一只躲在阴影里的羁绊之影。')}</p>
                <Field label="识破进度 · BREAK THROUGH" group>
                  <div className="vf-group">
                    <ul className="hu-log">
                      <li><span><b>你</b></span><em>{myIdentified ? '已识破' : '未识破'}</em></li>
                      <li><span><b>@{partnerName}</b></span><em>{partnerIdentified ? '已识破' : '未识破'}</em></li>
                    </ul>
                  </div>
                </Field>
                <p className="text-[13px] font-semibold opacity-80">两人都识破后，这只影的真身才会现形。</p>
                <FormError>{err}</FormError>
              </>
            )}

            {phase === 'battle' && (
              <>
                {description && <p className="text-[13px] leading-relaxed opacity-90">{description}</p>}
                {(resonanceActive || resonanceMine || buffs?.attack_up || buffs?.vulnerability) && (
                  <div className="vf-group">
                    <ul className="hu-log">
                      {resonanceActive && <li><span><b>@{partnerName} 留下了共鸣印记</b><br />接力出手 · 下一击伤害 ×1.5</span><small><Remain until={shadow.resonanceUntil!} /></small></li>}
                      {resonanceMine && <li><span><b>印记由你留下</b><br />等待 @{partnerName} 接力出手</span></li>}
                      {buffs?.attack_up && <li><span><b>攻击强化</b><br />双方伤害 ×1.2</span><small>剩 {buffs.attack_up.remainingTurns} 回合</small></li>}
                      {buffs?.vulnerability && <li><span><b>易伤</b><br />Boss 受到的伤害 ×1.15</span><small>剩 {buffs.vulnerability.remainingTurns} 回合</small></li>}
                    </ul>
                  </div>
                )}
                <FormError>{err}</FormError>
                {canHit ? (
                  <>
                    <Field label={<>出手的面具<span className="ml-2 opacity-80">{equippedName}</span></>} group hint={<>弱点：{settings.attributeNames[shadow.weaknessAttribute] || copyText(ATTR_LABELS[shadow.weaknessAttribute])} ×1.3 伤害 · 弱点命中 COMBO +1</>}>
                      <Chips label="出手的面具" value={selectedAttr} onPick={handleAttrChange} items={ATTR_IDS.map((id) => ({ value: id, label: settings.attributeNames[id] || copyText(ATTR_LABELS[id]) }))} />
                    </Field>
                    {availableSkills.length === 0 ? <p className="py-3 text-center text-[13px] font-semibold opacity-80">此属性尚无可用技能（需要提升等级）</p> : (
                      <ol className="rk-abs hu-sk">
                        {availableSkills.map((skill) => {
                          const affordable = (battleState?.sp ?? 0) >= skill.spCost;
                          const hits = isHit(skill);
                          return (
                            <li key={skill.name} data-state="got" data-off={!affordable || undefined}>
                              <span className="rk-lv"><small>SP</small><b>{skill.spCost}</b></span>
                              <span className="rk-tx">
                                <b>{skill.name}</b>
                                {skill.description && <small>{skill.description}</small>}
                                <span className="hu-tags">
                                  <i>{copyText(SKILL_TYPE[skill.type])}</i>
                                  {hits && selectedAttr === shadow.weaknessAttribute && <i data-hot>弱点</i>}
                                  {hits && resonanceActive && <i data-hot>共鸣</i>}
                                  {!affordable && <i>SP 不足</i>}
                                </span>
                              </span>
                              <span className="hu-pw">{hits ? <><b>{skill.power + (damagePlusMap[selectedAttr] ?? 0)}</b><small>威力</small></> : <><b>3</b><small>回合</small></>}</span>
                              <button type="button" data-plain onClick={() => void handleAttack(skill)} disabled={!affordable || working} aria-label={`使出「${skill.name}」，消耗 ${skill.spCost} SP`} />
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </>
                ) : <p className="vf-group text-center text-[14px] font-bold">{why}</p>}

                <Field label="战斗日志" group>
                  <div className="vf-group">
                    {attackLog.length === 0 ? <p className="text-center text-[13px]">{logLoading ? '正在读取…' : '尚无交手记录 —— 谁先出手？'}</p> : (
                      <ol className="hu-log">
                        {attackLog.slice(0, 8).map((a) => {
                          const allOut = a.day === 'allout';
                          const note = a.skillKind === 'buff' ? copyText('施加攻击强化') : a.skillKind === 'debuff' ? copyText('施加易伤') : '';
                          return (
                            <li key={a.id}>
                              <span><b>{a.attackerId === pbUserId ? '你' : <>@{partnerName}</>}</b> · {allOut ? '总攻击' : a.skillName}{a.weaknessBonus && ' · 弱点'}{a.resonanceBonus && ' · 共鸣 ×1.5'}</span>
                              <em>{note || `−${a.damageFinal}`}</em>
                              {!allOut && <small>{a.day.slice(5).replace('-', '/')}</small>}
                            </li>
                          );
                        })}
                      </ol>
                    )}
                  </div>
                </Field>
              </>
            )}
          </div>
        )}
      </SheetModal>

      {/* 总攻击：全屏的终结画面 */}
      <Finish open={allOutFiring} by={equippedName} partner={partnerName} damage={allOutDamage} />
    </>
  );
}

/** 会掉血的那几类；和服务层 isDamagingKind 一致。剩下的是强化 / 弱化，管三回合 */
const isHit = (s: PersonaSkill) => s.type === 'damage' || s.type === 'crit' || s.type === 'charge' || s.type === 'attack_boost';

// ── helpers ────────────────────────────────────────────────

function localDayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** 共鸣还剩多久 */
const Remain = ({ until }: { until: Date }) => {
  const mins = Math.max(0, Math.floor((until.getTime() - Date.now()) / 60_000));
  return mins >= 60 ? <>还剩 {Math.floor(mins / 60)} 小时 {mins % 60} 分</> : <>还剩 {mins} 分钟</>;
};
