/**
 * 满月团战（PRD §17 / §18）：据点正中的首领、画面下面的横条打开它。
 *   · 上半是战斗画面，和共战同一套（hunt.css 的 .hu）：满月、首领、名牌、血条，挨打时一抖、数字砸下来；
 *   · 下面依次是三个晚上、出手的面具、这张面具能用的招。先选一招，再按底下那颗键放出去：按那一招的 SP 扣，普攻不花；
 *   · 总攻击也是其中一行，放出去整屏定格（Finish）；再往下是出过手的人（不排名次）和怎么打。
 * 击退了，庆祝要等这张弹层关掉才放（OrgCelebrationCutIn 自己会等），所以那时底下换成「收下战果」。
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { SheetModal } from '@/components/SheetModal';
import { Foe } from '@/components/battle/stage/Foe';
import { Finish } from '@/components/cheer/Finish';
import { MoonDot } from '@/components/trial/art';
import { copyTable, copyText, t } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { allOutFromUi, strikeFromUi, type RaidHitResult } from '@/services/orgRaidSync';
import { getUserId } from '@/services/pocketbase';
import { useAppStore } from '@/store';
import { Chips, Field, Fold, FormError, SheetActions } from '@/ui/dialog/parts';
import { TalkBox } from '@/components/talk/Talk';
import { Mark } from '@/ui/Mark';
import { useBoldness } from '@/utils/boldness';
import { sumDamagePlus } from '@/utils/confidantLevels';
import { playSound, triggerLightHaptic, triggerSuccessFeedback } from '@/utils/feedback';
import { displayCodename } from '@/utils/orgLogic';
import {
  RAID_ATTRS, RAID_BASIC_POWER, RAID_BOSS_LINES, RAID_FULL_MOON_MULT, RAID_WEAK_MULT, RAID_XP_PER_HITTER, allOutDamage, allOutThreshold, avgLvOf, myRaidOptions, raidSeed, raidSpOf, strikeDamage,
} from '@/utils/orgRaid';
import { useFlick } from '@/utils/useFlick';
import type { AttributeId, OrgView, PersonaSkill } from '@/types';
import { Team } from './Team';
import { useSkin } from './base/Base';
import { errText, md } from './feed';
import { useMinuteTick, useRaidNow } from './useRaid';
import '@/components/cooperation/rank-plate.css';
import '@/components/cooperation/hunt.css';
import './raid.css';
import './sheets.css';

const SKILL_TYPE: Record<PersonaSkill['type'], string> = copyTable({ damage: '伤害', crit: '暴击', buff: '增益', debuff: '削弱', charge: '蓄力', heal: '回复', attack_boost: '增伤' });
const NIGHTS = copyTable(['前一晚', '满月夜', '后一晚']);
/** 三个晚上的月亮：差一点圆、正圆、缺了一点 */
const LIT = [0.86, 1, 0.86];
const ALLOUT = 'allout';

interface Move { key: string; name: string; type?: PersonaSkill['type']; power: number; plus: number; sp: number }
interface Hit { key: string; word?: string; damage: number }

export function RaidSheet({ view, open, onClose, onFlash }: { view: OrgView; open: boolean; onClose: () => void; onFlash: (s: string) => void }) {
  const skin = useSkin(), bold = useBoldness(), { now, raid, state } = useRaidNow(view, useMinuteTick());
  const persona = useAppStore((s) => s.persona), attributes = useAppStore((s) => s.attributes), confidants = useAppStore((s) => s.confidants), battle = useAppStore((s) => s.battleState);
  const names = useAppStore((s) => s.settings.attributeNames) as Record<AttributeId, string>;
  const me = getUserId() ?? view.me.userId, weak = raid?.boss.weak ?? 'knowledge';
  // 先停在能打弱点的那张面具上
  const [mask, setMask] = useState<AttributeId>(weak), [pick, setPick] = useState<string | null>(null), [rules, setRules] = useState(false);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [hit, setHit] = useState<Hit | null>(null), [finale, setFinale] = useState<number | null>(null), [won, setWon] = useState(false);
  const stage = useRef<HTMLDivElement>(null), timers = useRef<number[]>([]), later = (ms: number, run: () => void) => { timers.current.push(window.setTimeout(run, ms)); };
  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), []);
  useEffect(() => {
    if (open) { setMask(weak); return; }
    setError(''); setHit(null); setPick(null); setWon(false);
  }, [open, weak]);

  const lv = attributes.find((a) => a.id === mask)?.level ?? 1, plus = useMemo(() => sumDamagePlus(confidants), [confidants])[mask] ?? 0;
  // 学会了的招，强的在前（回复类打不了首领）；最后总有一下普攻
  const moves = useMemo<Move[]>(() => [
    ...(persona?.skills?.[mask] ?? []).filter((s) => s.type !== 'heal' && (s.unlocked ?? s.level <= lv)).sort((a, b) => b.power - a.power || b.level - a.level)
      .map((s) => ({ key: `${s.level}-${s.name}`, name: s.name, type: s.type, power: s.power, plus, sp: s.spCost ?? 0 })),
    { key: 'basic', name: copyText('普攻'), power: RAID_BASIC_POWER, plus: 0, sp: 0 },
  ], [persona, mask, lv, plus]);
  const swap = (id: AttributeId) => { if (id !== mask) { setMask(id); setPick(null); playSound('/ui-menu.mp3', 0.55); } };
  const flick = useFlick((way) => swap(RAID_ATTRS[(RAID_ATTRS.indexOf(mask) + way + RAID_ATTRS.length) % RAID_ATTRS.length]));

  // 打出去的那一下，招式表先别收：画面正挨着打，整张弹层不能跟着跳
  const [held, setHeld] = useState<{ opt: ReturnType<typeof myRaidOptions>; sp: number } | null>(null), real = state && myRaidOptions(state, me, now, view.members.length), opt = held?.opt ?? real, sp = held?.sp ?? battle?.sp ?? 0;
  const fighting = now.phase === 'open' && !!raid && !!state && (!state.defeated || !!held);
  const sum = (m: Move) => raid ? strikeDamage({ power: m.power, plus: m.plus, attr: mask, weak, night: now.night ?? now.nights[1], nights: now.nights }) : { damage: m.power, isWeak: false, fullMoon: false };
  const together = state ? allOutDamage(avgLvOf(view.members), state.strikes) : 0, reward = raidSpOf(raid?.boss.lv ?? 1), mine = state?.stats.get(me);
  const chosen = moves.find((m) => m.key === pick), all = pick === ALLOUT && !!opt?.canAllOut, got = chosen && sum(chosen), dear = !!chosen && chosen.sp > sp;
  const tonight = state && now.night ? state.valid.find((h) => h.userId === me && h.kind === 'strike' && h.night === now.night) : undefined;
  const who = (id: string) => { const m = view.members.find((x) => x.userId === id); return { m, name: m ? displayCodename(m) : copyText('已离开的成员') }; };

  const wait = (ms: number) => new Promise<void>((go) => later(ms, go));
  const land = async (r: RaidHitResult) => {
    stage.current?.scrollIntoView({ block: 'nearest' });
    setHit({ key: r.hit.id, damage: r.damage, word: copyText(r.hit.kind === 'allout' ? '总攻击！' : r.isWeak ? '打中弱点！' : '出手！') });
    if (r.defeated) triggerSuccessFeedback();
    if (r.dup) onFlash(copyText('今晚另一台设备已经出过手了'));
    await wait(1200);
    setHit(null); setPick(null); setWon(r.defeated);
  };
  const fire = async () => {
    if (busy || !real || (!all && (!chosen || dear))) return;
    setBusy(true); setError(''); setHeld({ opt: real, sp }); triggerLightHaptic();
    try {
      if (chosen) {
        const r = await strikeFromUi(view.org.id, { attr: mask, power: chosen.power, plus: chosen.plus, skill: chosen.name, spCost: chosen.sp });
        playSound('/pi.mp3', 0.7); await land(r);
      } else {
        const r = await allOutFromUi(view.org.id);
        playSound('/battle-start.mp3', 0.85); setFinale(r.damage);
        await wait(1800);
        setFinale(null); await land(r);
      }
    } catch (e) { setError(errText(e, copyText('没打出去，稍后再试'))); }
    setHeld(null); setBusy(false);
  };

  const status = now.phase === 'before' ? copyFill('下次满月 · {0}', md(now.nights[1])) : now.phase === 'after' ? copyText('这次团战已经结束') : state?.defeated ? copyFill('{0} 满月', md(now.nights[1]))
    : now.nightIndex < 0 ? copyText('白天 · 18:00 开打') : opt?.struckTonight ? copyText('今晚已出手') : copyText('今晚还没出手');
  const footer = won && !busy ? <SheetActions ok="收下战果" onOk={onClose} /> : fighting && (opt?.canStrike || opt?.canAllOut) && (
    <>
      <p className="rd-sum">
        <span>{chosen && got ? <>{chosen.power + chosen.plus}{got.isWeak && ` × 弱点 ${RAID_WEAK_MULT}`}{got.fullMoon && ` × 满月 ${RAID_FULL_MOON_MULT}`} = <b>{got.damage}</b></> : all ? <>平均等级 × 连携 = <b>{together}</b></> : '挑一招释放'}</span>
        <small data-low={dear || undefined}>SP {sp}{chosen && chosen.sp > 0 && !dear && ` → ${sp - chosen.sp}`}</small>
      </p>
      <SheetActions ok={busy ? '出手中…' : all ? '发动总攻击' : chosen?.sp ? `释放 · ${chosen.sp} SP` : '释放'} onOk={() => void fire()} busy={busy} disabled={!all && (!chosen || dear)} />
    </>
  );

  return (
    <>
      <SheetModal isOpen={open} onClose={() => { if (!busy) onClose(); }} title="满月团战" busy={busy} ghost={t('org.word.raid')} maxHeightClass="max-h-[92dvh]" footer={footer}>
        <div className={`rd og-dlg og-${skin} space-y-4`} data-raid-sheet>
          {raid && state ? (
            <div ref={stage} className="hu" data-raid-stage data-hit={hit ? '' : undefined} data-gone={(state.defeated && !hit) || undefined} style={{ '--hp': `${Math.max(state.defeated ? 0 : 2, (state.left / raid.hpMax) * 100)}%` } as CSSProperties}>
              <i aria-hidden className="hu-bg" /><i aria-hidden className="rd-moon" />
              {/* 每次满月的首领长得不一样：三种样子按这一场的种子挑，不跟等级走 */}
              <div className="hu-pic"><Foe level={[1, 3, 5][raidSeed(raid.orgId, raid.slot) % 3]} weak={weak} size={196} hurt={!!hit} still={!bold} glitch={2} /></div>
              <p className="hu-nm">{copyText(raid.boss.name)}</p>
              <p className="hu-wk"><small>弱点</small>{names[weak] ?? weak}<span data-boss-lv>Lv.{raid.boss.lv ?? 1}</span></p>
              <p className="hu-no"><small>HP</small><b>{state.left}</b><span>/ {raid.hpMax}</span></p>
              <span className="hu-hp" role="progressbar" aria-label="首领还剩的血" aria-valuemin={0} aria-valuemax={raid.hpMax} aria-valuenow={state.left}><i /></span>
              {hit && <p key={hit.key} role="status" className="hu-dm">{hit.word && <small>{hit.word}</small>}{hit.damage}</p>}
              {state.defeated && !hit && <p className="rd-end"><b>暗影击退</b></p>}
            </div>
          ) : <p className="vf-group text-[14px] font-semibold leading-relaxed">{now.phase === 'open' && view.raidsFailed ? '团战暂时拉不到（可能是网络，或者服务器还没准备好）。稍后刷新再看看。' : now.phase === 'open' ? '月亮正在升起……刷新一下就能看到首领。' : '还没到满月。'}</p>}

          {fighting && now.nightIndex >= 0 && raid && <TalkBox side="them" name={copyText(raid.boss.name)} last>{copyText(RAID_BOSS_LINES[now.nightIndex]).replace('{weak}', names[weak] ?? weak)}</TalkBox>}

          <div>
            <ol className="rd-nights" aria-label="三个晚上" data-raid-nights>
              {now.nights.map((n, i) => {
                const here = now.phase === 'open' && now.nightIndex === i, done = !!mine?.nights.includes(n);
                return <li key={n} data-now={here || undefined} aria-current={here ? 'date' : undefined}><MoonDot f={LIT[i]} size={24} className={i === 2 ? 'rd-wane' : undefined} off="rgba(127,127,127,.36)" /><span><b>{copyText(NIGHTS[i])}</b><small>{md(n)}</small></span>{done && <em><Mark name="tick" size={14} /><span className="sr-only">我出过手</span></em>}</li>;
              })}
            </ol>
            <p className={raid ? 'sr-only' : 'rd-say'} data-raid-status>{status}</p>
          </div>

          {fighting && opt && (opt.canStrike || opt.canAllOut) && (
            <>
              {opt.canStrike && (
                <Field group label={<>出手的面具<span className="ml-2 opacity-80">{persona?.attributePersonas?.[mask]?.name?.trim() || persona?.name || '反抗者'}</span></>} hint={battle ? undefined : '逆影战场还没开始，没有 SP：这次先用普攻。'}>
                  <Chips label="出手的面具" value={mask} onPick={swap} items={RAID_ATTRS.map((id) => ({ value: id, label: <>{names[id] ?? id}{id === weak && <Mark inline name="target" size={15} className="rd-aim" />}</>, aria: id === weak ? `${names[id] ?? id}，弱点` : undefined }))} />
                </Field>
              )}
              <ol className="rk-abs hu-sk" style={{ touchAction: 'pan-y' }} data-mask-card={mask} {...(opt.canStrike ? flick : {})}>
                {/* 放得出来的排在前头：SP 见底时，不花 SP 的普攻不能压在一排灰字下面 */}
                {opt.canStrike && [...moves.filter((m) => m.sp <= sp), ...moves.filter((m) => m.sp > sp)].map((m) => {
                  const d = sum(m), short = m.sp > sp, on = pick === m.key;
                  return (
                    <li key={m.key} data-state={on ? 'next' : 'got'} data-off={short || undefined}>
                      <span className="rk-lv"><small>SP</small><b>{m.sp}</b></span>
                      <span className="rk-tx"><b>{m.name}</b><span className="hu-tags"><i>{m.type ? copyText(SKILL_TYPE[m.type]) : '不花 SP'}</i>{d.isWeak && <i data-hot>弱点</i>}{short && <i>SP 不足</i>}</span></span>
                      <span className="hu-pw"><b>{d.damage}</b><small>伤害</small></span>
                      <button type="button" data-plain aria-pressed={on} aria-label={`${m.name}：伤害 ${d.damage}，${m.sp} SP`} disabled={busy || short} onClick={() => { setPick(on ? null : m.key); triggerLightHaptic(); }} />
                    </li>
                  );
                })}
                <li data-state={all ? 'next' : 'got'} data-off={!opt.canAllOut || undefined}>
                  <span className="rk-lv"><small>SP</small><b>0</b></span>
                  <span className="rk-tx"><b>总攻击</b><small>{opt.allOutUsed ? '这次满月你已经用过了' : !mine ? '先出一次手才能发动' : opt.allOutNeed > 0 ? `全队再出手 ${opt.allOutNeed} 次解锁` : '已解锁：每人每次满月一次，不花 SP'}</small></span>
                  <span className="hu-pw"><b>{together}</b><small>伤害</small></span>
                  <button type="button" data-plain aria-pressed={all} aria-label={`总攻击：伤害 ${together}`} disabled={busy || !opt.canAllOut} onClick={() => { setPick(all ? null : ALLOUT); triggerLightHaptic(); }} />
                </li>
              </ol>
            </>
          )}
          {fighting && opt && !opt.canStrike && !held && <p className="vf-group text-[14px] font-bold leading-relaxed">{opt.struckTonight ? <>今日的锋芒已经出过了{tonight && `：${tonight.skill} · ${tonight.damage}`}。{now.nightIndex < 2 ? '明晚 18:00 再来。' : '这是最后一晚。'}</> : '白天不能出手，18:00 开打。'}</p>}
          {raid && state?.defeated && !held && <p className="vf-group text-[14px] font-bold leading-relaxed">{mine ? `暗影击退！出过手的人各 +${reward} SP，岁时册多一枚印记，据点每人 +${RAID_XP_PER_HITTER} 经验。` : '暗影击退！这次你没赶上，下次满月再一起。'}{state.finisher && ` 最后一击：${state.finisher === me ? copyText('你') : who(state.finisher).name}。`}</p>}
          {now.phase === 'after' && raid && state && !state.defeated && <p className="vf-group text-[14px] font-bold leading-relaxed">这次还差 {Math.round((state.left / raid.hpMax) * 100)}%。下次满月再来。</p>}
          <FormError>{error}</FormError>

          {raid && state && (
            <Field group label={`出过手的人 · ${state.hitters.length}`}>
              {state.hitters.length ? <Team short label="出过手的人" rows={state.hitters.map((id) => {
                const st = state.stats.get(id);
                return { id, ...who(id), text: <><span aria-hidden className="rd-dots">{now.nights.map((n) => <i key={n} data-on={st?.nights.includes(n) || undefined} />)}{st?.allout && <Mark inline name="star" size={12} />}</span><span className="sr-only">出手 {st?.nights.length ?? 0} 晚{st?.allout && '，用过总攻击'}</span></> };
              })} /> : <p className="text-[14px] font-semibold opacity-80">还没有人出手。</p>}
            </Field>
          )}

          <Fold title="怎么打" open={rules} onToggle={() => setRules(!rules)}>
            <ul className="og-rules">
              <li>满月那天的前一晚、当晚、后一晚，每晚 18:00 到第二天 07:00 能出手（按据点的时区）。</li>
              <li>每人每晚出手一次：五张面具左右切，挑一招释放，按那一招的 SP 扣（普攻不花）。伤害 = 威力 + 同伴增伤；打首领的弱点 ×{RAID_WEAK_MULT}，满月当晚 ×{RAID_FULL_MOON_MULT}。</li>
              <li>全队出手满 {allOutThreshold(view.members.length)} 次后能发动总攻击：每人每次满月一次、不花 SP，伤害随全队等级和出手次数涨（现在是 {together}）。</li>
              <li>首领的等级就是开团时的据点等级，血量按名册和它定（每高一级 +5%），三晚里据点升级也不变；之后进来的人也能出手。只显示谁出过手，不排名次。</li>
              <li>暗影击退：出过手的人各 +{reward} SP（首领 Lv.1 是 25，每高一级 +5）、岁时册一枚印记，据点每人 +{RAID_XP_PER_HITTER} 经验；这周出过手的人拿「月下同行」。</li>
            </ul>
          </Fold>
        </div>
      </SheetModal>
      <Finish open={finale !== null} by={displayCodename(view.me)} partner={view.org.name} damage={finale} />
    </>
  );
}
