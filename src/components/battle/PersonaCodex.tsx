/**
 * 战场的「Persona」页。照三作「人格」那一屏排，一条视线从上到下：
 *   ① 五张面具怎么挑、现在看的是哪一张（codex/MaskHead.tsx，四个频道各一种画法）
 *   ② 戴上它有什么好处：增益、羁绊、今晚燃起、召唤台词，最后是「佩戴面具」
 *   ③ 技能：等级、名字、特化 / 誓约 / 迷思、威力和 SP，底下一行熟练度；练满的可以觉醒
 * 左右划也能换面具。
 */
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  healAmount, masteryStars, MASTERY_FULL_BY_LEVEL, MASTERY_STAR_ADD,
  maskBondTier, MASK_BOND_THRESHOLDS, MASK_BOND_ADD_PER_TIER,
} from '@/battle/numbers';
import { MYTH_POOL, mythEntryText, QUALITY_LABEL } from '@/battle/loot';
import { blazingAttrsToday } from '@/battle/preparation';
import { Digits } from '@/components/awards/SkillHead';
import { SkillGlyph } from '@/components/battle/warKit';
import { SheetModal } from '@/components/SheetModal';
import { SKILL_EFFECT_MAP } from '@/constants';
import { copyTable, copyText, t, useCopyVersion } from '@/i18n/core';
import { useAppStore } from '@/store';
import type { AttributeId, PersonaSkill } from '@/types';
import { AltButton, Chips, Field, FormError, SheetActions } from '@/ui/dialog/parts';
import { IconMark, Mark } from '@/ui/Mark';
import { boardProps, useUiChannel } from '@/ui/useUiChannel';
import { ATTRIBUTE_IDS } from '@/utils/attributeLevelTitles';
import { useBoldness } from '@/utils/boldness';
import { playSound } from '@/utils/feedback';
import { useFlick } from '@/utils/useFlick';
import { maskOf } from '@/constants/masks';
import { Cut5, MaskHead, Pips } from './codex/MaskHead';
import { MaskPicker } from './codex/MaskPicker';
import '@/components/awards/awards.css';
import '@/components/awards/skills.css';
import './codex/codex.css';

const MASK_BUFFS: Record<AttributeId, string> = copyTable({
  knowledge: '弱点攻击额外+2伤害，日常该属性+1',
  guts: '出战时暴击率+15%，日常该属性+1',
  dexterity: '每使用5次技能获得追加行动，日常该属性+1',
  kindness: '体力耗尽后保留1点体力（每场一次），日常该属性+1',
  charm: '每次战斗仅一次，使用技能不消耗SP，日常该属性+1',
});
const SKILL_TYPE_TAG: Record<PersonaSkill['type'], string> = copyTable({ damage: '伤害', crit: '暴击', buff: '增伤', debuff: '易伤', charge: '蓄力', heal: '回复', attack_boost: '攻击增益' });
const SKILL_EFFECT_HINT: Partial<Record<PersonaSkill['type'], string>> = copyTable({ buff: '下次+50%', debuff: '易伤+30%', charge: '下次×2', attack_boost: '+6伤·3回合' });
const TIER = ['—', 'Ⅰ', 'Ⅱ', 'Ⅲ'];
const DEALS = new Set<PersonaSkill['type']>(['damage', 'crit', 'attack_boost']);

/** 熟练度：几颗星、这一轮练到哪了；三星满了、又不是誓约技，就露出「觉醒」。
 *  觉醒过的，每颗星值 ×(轮+1)，这里报的是真实数字 */
const Mastery = ({ skill, onAwaken, children }: { skill: PersonaSkill; onAwaken: () => void; children: ReactNode }) => {
  const uses = skill.mastery ?? 0, full = MASTERY_FULL_BY_LEVEL[Math.min(4, Math.max(0, skill.level - 1))], stars = masteryStars(uses, skill.level);
  const perStar = Math.round(MASTERY_STAR_ADD * 100 * ((skill.awakenRound ?? 0) + 1)), ripe = stars >= 3 && !skill.oath;
  return (
    <div className="cz-ms" data-ripe={stars >= 3 || undefined}>
      <span role="img" className="cz-stars" aria-label={`熟练度 ${stars}/3 星`}>{[0, 1, 2].map((k) => <i key={k} data-on={k < stars || undefined}><Mark name="star" size={13} /></i>)}</span>
      <i aria-hidden className="cz-bar" style={{ '--p': Math.min(1, uses / full) } as CSSProperties} />
      <small>{Math.min(uses, full)}/{full}</small>
      {ripe ? <button type="button" className="vf-sm bg-primary font-bold text-white" onClick={onAwaken}>觉醒</button> : <em>每星+{perStar}%</em>}
      {children}
    </div>
  );
};

/** 黄：台词前面的左引号。中文字库里的“是全角字，墨迹在右半边，直接写会压住第一个字，所以画出来 */
const Quote = () => <svg aria-hidden className="cz-quote" viewBox="0 0 24 18">{[0, 12.6].map((x) => <path key={x} transform={`translate(${x} 0)`} d="M9.900 0C4.200 2.300.5 6.700.5 11.800.5 15.500 2.700 18 5.800 18 8.500 18 10.400 16.200 10.400 13.700 10.400 11.200 8.600 9.500 6.200 9.500 5.500 9.500 4.900 9.600 4.400 9.900 4.800 6.500 7 3.600 10.700 1.500Z" />)}</svg>;

export function PersonaCodex({ attrIdx, onSelectAttr }: { attrIdx: number; onSelectAttr: (i: number) => void }) {
  const { persona, settings, attributes, equipMask, battleState, todos, todoCompletions } = useAppStore(useShallow(s => ({ persona: s.persona, settings: s.settings, attributes: s.attributes, equipMask: s.equipMask, battleState: s.battleState, todos: s.todos, todoCompletions: s.todoCompletions })));
  const channel = useUiChannel(), bold = useBoldness();
  useCopyVersion();
  /** 刚戴上的那张，亮 2.2 秒 */
  const [justOn, setJustOn] = useState<AttributeId | null>(null), timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);
  // 觉醒：练满的是哪一级的技能、烧哪颗迷思、改什么名
  const [awaken, setAwaken] = useState<{ open: boolean; level: number; stone: string; name: string; error: string }>({ open: false, level: 0, stone: '', name: '', error: '' });
  const [looking, setLooking] = useState(false);
  const pickAt = (i: number) => { if (i === attrIdx || i < 0 || i >= ATTRIBUTE_IDS.length) return; playSound('/ui-menu.mp3', 0.4); onSelectAttr(i); };
  const flick = useFlick((way) => pickAt(attrIdx + way));
  if (!persona) return null;

  const attr = ATTRIBUTE_IDS[attrIdx], attrName = settings.attributeNames[attr], sub = persona.attributePersonas?.[attr], skills = persona.skills[attr] ?? [];
  const battlesOf = (a: AttributeId) => battleState?.maskBattles?.[a] ?? 0, levelOf = (a: AttributeId) => attributes.find(x => x.id === a)?.level ?? 1;
  const worn = persona.equippedMaskAttribute === attr, line = persona.summonLines?.[attr], nameOf = (a: AttributeId) => persona.attributePersonas?.[a]?.name ?? copyText('反抗者');
  const battles = battlesOf(attr), tier = maskBondTier(battles), next = tier < 3 ? MASK_BOND_THRESHOLDS[tier] : null, blazing = blazingAttrsToday(todos, todoCompletions);
  // 能烧的迷思：背包里没镶在别处的（烧录会吞掉它）
  const freeMyths = (battleState?.arsenal?.myths ?? []).filter(m => !Object.values(persona.skills).flat().some(s => s.socket?.stoneId === m.id && !s.socket.permanent));
  const target = skills.find(s => s.level === awaken.level) ?? null;
  const patch = (next: Partial<typeof awaken>) => setAwaken(a => ({ ...a, ...next }));

  const doAwaken = async () => {
    if (!awaken.stone) return;
    const error = await useAppStore.getState().awakenSkill(attr, awaken.level, awaken.stone, awaken.name);
    if (error) { patch({ error }); return; }
    playSound('/battle-seal.mp3', 0.6);
    patch({ open: false });
  };
  const toggleMask = () => {
    void equipMask(worn ? null : attr);
    window.clearTimeout(timer.current);
    if (worn) { setJustOn(null); return; }
    playSound('/battle-mask-swap.mp3');
    setJustOn(attr);
    timer.current = window.setTimeout(() => setJustOn(null), 2200);
  };

  const row = (skill: PersonaSkill, i: number) => {
    const locked = skill.unlocked === false, special = SKILL_EFFECT_MAP[attr]?.[skill.type], rounds = skill.awakenRound ?? 0;
    // 打伤害的右边写威力；只有效果的，短的写在右边，长的（各属性自己的特化）另起一行。攻击增益两样都有
    const deals = DEALS.has(skill.type), base = copyText(SKILL_EFFECT_HINT[skill.type] ?? ''), extra = special ? copyText(special.hint) : skill.type === 'attack_boost' ? base : '';
    const right = deals ? <b>{skill.power}</b> : special ? null : <em>{skill.type === 'heal' ? `+${healAmount(skill.power, attr)}HP` : base}</em>;
    const sp = <span className="cz-sp"><i>SP</i><b>{skill.spCost}</b></span>;
    return (
      <li key={i} className="cz-row" data-locked={locked || undefined} style={{ '--i': i } as CSSProperties}>
        <div className="cz-lv"><i aria-hidden className="cz-ic" data-t={skill.type}>{locked ? <Mark name="lock" size={15} /> : <SkillGlyph type={skill.type} size={17} />}</i><span><i>{t('skill.lv')}</i><Digits n={skill.level} /></span></div>
        <div className="cz-tx">
          <p className="cz-nm">
            <b>{skill.name}</b>
            {!locked && skill.type !== 'damage' && <em data-t={skill.type}>{special?.icon && <IconMark inline icon={special.icon} />}{copyText(special?.label ?? SKILL_TYPE_TAG[skill.type])}</em>}
            {skill.oath && <em data-t="oath">誓约</em>}
            {skill.socket && <em data-t="myth"><Mark inline name="gem" />{skill.socket.permanent ? '烧录' : '迷思'}</em>}
            {rounds > 0 && <em data-t="round">觉醒{rounds > 1 ? `×${rounds}` : ''}</em>}
            {right && <span className="cz-pw">{right}</span>}
          </p>
          <p className="cz-ds">{locked ? <><span>解锁 · {attrName} Lv.{skill.level} ＋ 前技 <i className="cz-need"><Mark inline name="star" /><Mark inline name="star" /><Mark inline name="star" /></i></span>{sp}</> : skill.description}</p>
          {!locked && extra && <p className="cz-fx" data-t={skill.type}>{extra}</p>}
          {!locked && skill.socket?.permanent && <p className="cz-burn"><Mark inline name="gem" /> {copyText(MYTH_POOL[skill.socket.kind].name)}：{mythEntryText({ id: skill.socket.stoneId, kind: skill.socket.kind, value: skill.socket.value, quality: 'full', obtainedAt: '' })}（烧录）</p>}
          {!locked && <Mastery skill={skill} onAwaken={() => setAwaken({ open: true, level: skill.level, stone: '', name: '', error: '' })}>{sp}</Mastery>}
        </div>
      </li>
    );
  };

  return (
    <div {...boardProps(channel, channel === 'neutral' ? 'sk cz vf-page sk-p0 cz-p0' : `sk cz vf-page sk-${channel} cz-${channel}`)} data-still={bold ? undefined : ''} {...flick}>
      <MaskHead
        key={channel} whole={persona.name} value={attr} flash={justOn === attr} onPick={(a) => pickAt(ATTRIBUTE_IDS.indexOf(a))} onMask={() => setLooking(true)}
        tabs={ATTRIBUTE_IDS.map(a => ({ id: a, mask: maskOf(settings.attributeMasks, a), attr: settings.attributeNames[a], name: nameOf(a), level: levelOf(a), tier: maskBondTier(battlesOf(a)), worn: persona.equippedMaskAttribute === a, hot: blazing.includes(a) }))}
      />
      <div key={attr} className="cz-body">
        <section className="cz-info">
          {line && <blockquote className="cz-line">{channel === 'p4' && <Quote />}<cite>{sub?.name ?? persona.name}</cite><p>{line}</p></blockquote>}
          {sub?.description && <p className="cz-who">{sub.description}</p>}
          <p className="cz-buff"><i aria-hidden><Mark name="mask" size={17} /></i><span>{copyText(MASK_BUFFS[attr])}</span></p>
          {blazing.includes(attr) && <p className="cz-buff" data-hot><i aria-hidden><Mark name="flame" size={17} /></i><span>今晚燃起——白天{attrName}待办达标，首个技能免 SP</span></p>}
          <div className="cz-bond">
            <p><b>羁绊 {TIER[tier]}</b><Pips n={tier} />{tier > 0 && <span>伤害 +{Math.round(tier * MASK_BOND_ADD_PER_TIER * 100)}%</span>}<small>出战 <b>{battles}</b>{next != null && <>/{next}</>} 场</small></p>
            <i aria-hidden className="cz-bar" style={{ '--p': next == null ? 1 : battles / next } as CSSProperties} />
          </div>
          <div className="cz-keys">
            {worn ? <AltButton onClick={toggleMask}>卸下面具</AltButton> : <button type="button" className="rounded-xl bg-primary py-3 font-bold text-white" onClick={toggleMask}>佩戴面具</button>}
            <AltButton onClick={() => setLooking(true)}>换个样子</AltButton>
          </div>
        </section>
        <section className="cz-skills">
          <h3 className="cz-cap">{channel === 'p5' ? <Cut5 text={t('skill.word')[0] + t('skill.word').slice(1).toLowerCase()} size={31} w={116} /> : <i aria-hidden>{t('skill.word')}</i>}<b>技能 · 熟练度</b><small>使用即涨 · 满星伤害/效果 +15%</small></h3>
          {skills.length === 0 ? <p className="cz-empty">暂无技能</p> : <ul>{skills.map(row)}</ul>}
        </section>
      </div>

      {/* 觉醒：满星技 + 一颗迷思 → 词条永久烧进去、星级清零、改个名（留空 = 原名·觉醒） */}
      <MaskPicker attr={attr} open={looking} onClose={() => setLooking(false)} />
      <SheetModal
        isOpen={awaken.open && !!target} onClose={() => patch({ open: false })} title="技能觉醒" ghost="AWAKEN"
        footer={<SheetActions ok="觉醒" onOk={() => void doAwaken()} disabled={!awaken.stone} cancel="再想想" onCancel={() => patch({ open: false })} />}
      >
        {target && (
          <div className="space-y-4">
            <div>
              <p className="text-[20px] font-black leading-tight">{target.name}</p>
              <p className="mt-1.5 text-[13px] leading-relaxed opacity-85 [text-wrap:pretty]">
                满星的技艺将烧录一颗迷思为「永久词条」，星级清零进入下一轮——每星价值翻倍（+{Math.round(MASTERY_STAR_ADD * 100 * ((target.awakenRound ?? 0) + 2))}%/星）。迷思石将被消耗。
              </p>
            </div>
            <Field label="选择要烧录的迷思" group>
              {freeMyths.length === 0 ? (
                <p className="py-4 text-center text-[13px] opacity-80">背包里没有可用的迷思石——去塔里搜刮吧</p>
              ) : (
                // 迷思多的时候自己滚，下面的名号不被推远；左右让出一点，红频道选中那格是歪的，别被滚动框裁掉
                <div className="-mx-3 max-h-[36vh] overflow-y-auto px-3 py-1">
                  <Chips
                    big cols={1} label="选择要烧录的迷思" value={awaken.stone} onPick={(id) => patch({ stone: id, error: '' })}
                    items={freeMyths.map(m => ({ value: m.id, label: <><b>{copyText(MYTH_POOL[m.kind].name)} · {QUALITY_LABEL[m.quality]}</b><small>{mythEntryText(m)}</small></> }))}
                  />
                </div>
              )}
            </Field>
            <Field label="新的名号（可选）">
              <input value={awaken.name} onChange={e => patch({ name: e.target.value })} maxLength={14} placeholder={`${target.name}·觉醒`} className="w-full px-3 py-2" />
            </Field>
            <FormError>{awaken.error}</FormError>
          </div>
        )}
      </SheetModal>
    </div>
  );
}
