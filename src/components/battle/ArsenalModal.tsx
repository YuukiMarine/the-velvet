/**
 * 批3 · 装备库（遗物 / 迷思 / 誓约 / 共鸣链）+ 阴影档案馆，从战场页进入。
 *  - 遗物：区层期栏位（Lv1期1 / Lv2-4期2 / Lv5期3），装备/卸下/分解转SP
 *  - 迷思：镶入普通技能（每技能1枚、誓约技不可镶、淬毒仅伤害/暴击）
 *  - 誓约：占技能槽、每 Persona 限1、完全可逆；LLM 按人设命名并缓存
 *  - 共鸣链：两两缔结，同时生效 1 条，仅战斗内生效
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { usePresence } from 'motion/react';
import { Mark } from '@/ui/Mark';
import { useAppStore } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { AttributeId, MythStone, OathStone, PersonaSkill, RelicInstance } from '@/types';
import { RELIC_SLOTS_BY_STRATUM, RELIC_SALVAGE_SP, masteryStars, MASTERY_FULL_BY_LEVEL } from '@/battle/numbers';
import {
  RELIC_POOL, MYTH_POOL, OATH_POOL, CHAIN_POOL, CHAIN_KEYS, AFFIX_POOL,
  QUALITY_LABEL, relicEntryText, mythEntryText,
} from '@/battle/loot';
import { generateOathSkill } from '@/utils/battleAI';
import { monthLabelOf } from '@/battle/moonBoss';
import { playSound } from '@/utils/feedback';
import { SheetModal } from '@/components/SheetModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AltButton, Chips } from '@/ui/dialog/parts';
import { LkToastHost, showLkToast } from '@/components/ledger/ui/toast';
import { IconOrb, IconMask, IconCrescent, IconBolt } from '@/components/battle/warKit';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';

const ATTR_IDS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];

/**
 * 战场页的写法是 `<AnimatePresence>{open && <弹窗/>}</AnimatePresence>`：弹窗一卸载，抽屉自己的退场就没了。
 * 借外层的在场信号来开关抽屉，等它收完再真的卸载。
 */
export const useOpenWhilePresent = (): boolean => {
  const [here, gone] = usePresence();
  useEffect(() => {
    if (here) return;
    const t = setTimeout(() => gone?.(), 260);
    return () => clearTimeout(t);
  }, [here, gone]);
  return here;
};

/** 品质三档：实色小牌配深字，三个频道的面板上都看得清 */
const QUALITY_BG = { waning: '#b6c3d8', half: '#7dd3fc', full: '#fcd34d' } as const;

type SectionKey = 'relic' | 'myth' | 'oath' | 'chain';

const Tag = ({ bg, ink = '#14203a', children }: { bg: string; ink?: string; children: ReactNode }) => (
  <span className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[12px] font-black leading-tight" style={{ background: bg, color: ink }}>{children}</span>
);
const Quality = ({ quality }: { quality: RelicInstance['quality'] }) => <Tag bg={QUALITY_BG[quality]}><IconCrescent size={11} />{QUALITY_LABEL[quality]}</Tag>;

/** 一件东西一行：左边名字和词条，右边操作 */
const Item = ({ name, tag, text, note, dim, children }: { name: ReactNode; tag?: ReactNode; text: string; note?: ReactNode; dim?: boolean; children?: ReactNode }) => (
  <div className={`vf-group flex items-center gap-2.5 !px-3.5 !py-3 ${dim ? 'opacity-60' : ''}`}>
    <div className="min-w-0 flex-1">
      <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[15px] font-black leading-tight">{name}{tag}</p>
      <p className="mt-1 text-[12px] leading-snug opacity-80">{text}</p>
      {note && <p className="mt-1 text-[12px] font-bold leading-snug">{note}</p>}
    </div>
    {children && <div className="flex shrink-0 gap-1.5">{children}</div>}
  </div>
);
const Main = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => <button type="button" onClick={onClick} className="vf-sm rounded-xl bg-primary text-white">{children}</button>;
const Rule = ({ children }: { children: ReactNode }) => <p className="text-[12px] font-bold leading-relaxed opacity-80">{children}</p>;
const Empty = ({ children }: { children: ReactNode }) => <p className="py-10 text-center text-[14px] opacity-80">{children}</p>;

// ── 主体 ─────────────────────────────────────────────────────
export function ArsenalModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const {
    persona, battleState, stratum, settings,
    toggleEquipRelic, salvageRelic, socketMyth, unsocketMyth,
    equipOathStone, unequipOathStone, renameOathSkill, setActiveChain,
  } = useAppStore(useShallow(s => ({ persona: s.persona, battleState: s.battleState, stratum: s.stratum, settings: s.settings, toggleEquipRelic: s.toggleEquipRelic, salvageRelic: s.salvageRelic, socketMyth: s.socketMyth, unsocketMyth: s.unsocketMyth, equipOathStone: s.equipOathStone, unequipOathStone: s.unequipOathStone, renameOathSkill: s.renameOathSkill, setActiveChain: s.setActiveChain })));
  const isOpen = useOpenWhilePresent() && open;
  const [section, setSection] = useState<SectionKey>('relic');
  const [salvaging, setSalvaging] = useState<RelicInstance | null>(null);
  const [pickerMyth, setPickerMyth] = useState<MythStone | null>(null);
  const [pickerOath, setPickerOath] = useState<OathStone | null>(null);
  const [pickerAttr, setPickerAttr] = useState<AttributeId | null>(null);
  const [namingStoneId, setNamingStoneId] = useState<string | null>(null);

  const arsenal = battleState?.arsenal;
  const attrNames = settings.attributeNames as Record<AttributeId, string>;
  const slots = RELIC_SLOTS_BY_STRATUM[Math.min(4, Math.max(0, (stratum?.level ?? 1) - 1))];
  const equippedRelics = arsenal?.relics.filter(r => r.equipped) ?? [];

  /** 迷思石 → 所镶技能（displayName） */
  const mythLocation = useMemo(() => {
    const map = new Map<string, string>();
    if (!persona) return map;
    for (const attr of ATTR_IDS) {
      for (const s of persona.skills[attr] ?? []) {
        if (s.socket) map.set(s.socket.stoneId, `${attrNames[attr]}·${s.name}`);
      }
    }
    return map;
  }, [persona, attrNames]);

  const showToast = (text: string, icon: 'check' | 'info' = 'check') => { showLkToast({ text, icon, ms: 2000 }); };
  const closePicker = () => { setPickerMyth(null); setPickerOath(null); setPickerAttr(null); };

  const handleSalvage = async (r: RelicInstance) => {
    setSalvaging(null);
    const sp = await salvageRelic(r.id);
    playSound('/battle-seal.mp3', 0.4);
    showToast(`「${RELIC_POOL[r.kind].name}」化作月尘 · +${sp} SP`);
  };

  const handleSocket = async (skill: PersonaSkill) => {
    if (!pickerMyth || !pickerAttr) return;
    const err = await socketMyth(pickerAttr, skill.level, pickerMyth.id);
    if (err) { showToast(err, 'info'); return; }
    playSound('/battle-seal.mp3', 0.5);
    showToast(`「${MYTH_POOL[pickerMyth.kind].name}」已镶入 ${skill.name}`);
    closePicker();
  };

  const handleOathEquip = async (skill: PersonaSkill) => {
    if (!pickerOath || !pickerAttr || !persona) return;
    const stone = pickerOath;
    const attr = pickerAttr;
    const err = await equipOathStone(attr, skill.level, stone.id);
    if (err) { showToast(err, 'info'); return; }
    playSound('/battle-mask-swap.mp3', 0.6);
    closePicker();
    const def = OATH_POOL[stone.kind];
    showToast(`誓约缔结——「${skill.name}」已被置换（可随时解除复原）`);
    // LLM 命名（缓存命中则 store 已直接使用，不再调 AI）
    if (!stone.namedCache?.[attr]) {
      setNamingStoneId(stone.id);
      const p = persona.attributePersonas?.[attr];
      const named = await generateOathSkill(
        settings, p?.name ?? persona.name, p?.description ?? '', attrNames[attr], def.stoneName, def.effectText,
      ).catch(() => null);
      if (named) await renameOathSkill(attr, named.name, named.description);
      setNamingStoneId(null);
    }
  };

  // 誓约技当前所在（attr → 誓约技能）
  const oathSkillOf = (attr: AttributeId) => persona?.skills[attr]?.find(s => s.oath);
  const picking = pickerMyth ? MYTH_POOL[pickerMyth.kind].name : pickerOath ? OATH_POOL[pickerOath.kind].stoneName : null;

  return (
    <>
      <SheetModal isOpen={isOpen} onClose={onClose} title="装备库" ghost="ARSENAL">
        {/* 四个分类长短差很多：定个最低高度，切换时抽屉不跳 */}
        <div className="min-h-[58vh] space-y-2.5">
          <Chips
            label="装备分类" cols={4} value={section} onPick={setSection}
            items={([['relic', copyText('遗物'), arsenal?.relics], ['myth', copyText('迷思'), arsenal?.myths], ['oath', copyText('誓约'), arsenal?.oaths], ['chain', copyText('共鸣链'), arsenal?.chains]] as const)
              .map(([value, name, list]) => ({ value, label: `${name} ${list?.length ?? 0}` }))}
          />

          {/* ── 遗物 ── */}
          {section === 'relic' && (
            <>
              <Rule>栏位 {equippedRelics.length}/{slots}（随区层等级：Lv1期1 · Lv2-4期2 · Lv5期3）</Rule>
              {(arsenal?.relics.length ?? 0) === 0 && <Empty>还没有遗物——月匣、强敌与心魔会掉落它们</Empty>}
              {arsenal?.relics.map(r => (
                <Item key={r.id} name={RELIC_POOL[r.kind].name} tag={<Quality quality={r.quality} />} text={relicEntryText(r)}>
                  {(() => {
                    const toggle = async () => {
                      const ok = await toggleEquipRelic(r.id);
                      if (!ok && !r.equipped) showToast(`栏位已满（${slots} 格）——先卸下一件`, 'info');
                      else playSound('/ui-menu.mp3', 0.4);
                    };
                    return r.equipped ? <AltButton className="vf-sm" onClick={() => void toggle()}>卸下</AltButton> : <Main onClick={() => void toggle()}>装备</Main>;
                  })()}
                  <AltButton className="vf-sm" onClick={() => setSalvaging(r)}>分解</AltButton>
                </Item>
              ))}
            </>
          )}

          {/* ── 迷思 ── */}
          {section === 'myth' && (
            <>
              <Rule>镶入普通技能追加附带效果 · 每技能 1 枚 · 可自由拆装 · 誓约技不可镶</Rule>
              {(arsenal?.myths.length ?? 0) === 0 && <Empty>还没有迷思石——与遗物同渠道掉落</Empty>}
              {arsenal?.myths.map(m => {
                const loc = mythLocation.get(m.id);
                return (
                  <Item
                    key={m.id} name={<><IconOrb size={13} className="shrink-0" />{MYTH_POOL[m.kind].name}</>} tag={<Quality quality={m.quality} />}
                    text={mythEntryText(m)} note={loc && `已镶 · ${loc}`}
                  >
                    {loc ? (
                      <AltButton className="vf-sm" onClick={() => {
                        if (!persona) return;
                        for (const attr of ATTR_IDS) {
                          const sk = persona.skills[attr]?.find(s => s.socket?.stoneId === m.id);
                          if (sk) { void unsocketMyth(attr, sk.level); showToast(`「${MYTH_POOL[m.kind].name}」已返还背包`); break; }
                        }
                      }}>拆下</AltButton>
                    ) : (
                      <Main onClick={() => { setPickerMyth(m); setPickerAttr(null); }}>镶嵌</Main>
                    )}
                  </Item>
                );
              })}
            </>
          )}

          {/* ── 誓约 ── */}
          {section === 'oath' && (
            <>
              <Rule>占一个技能槽 · 每 Persona 限 1 · 随时解除、原技能完整复原</Rule>
              {(arsenal?.oaths.length ?? 0) === 0 && <Empty>还没有誓约石，可击破心魔获取。</Empty>}
              {arsenal?.oaths.map(o => {
                const def = OATH_POOL[o.kind];
                const equippedAttr = o.equippedAttr;
                return (
                  <Item
                    key={o.id} name={<><IconMask size={14} className="shrink-0" />{def.stoneName}</>} text={`${def.effectText} · SP ${def.skill.spCost}`}
                    note={equippedAttr && <>已缔结 · {attrNames[equippedAttr]}「{oathSkillOf(equippedAttr)?.name ?? '…'}」{namingStoneId === o.id && <span className="ml-1 animate-pulse">命名中…</span>}</>}
                  >
                    {equippedAttr ? (
                      <AltButton className="vf-sm" onClick={() => { void unequipOathStone(equippedAttr); showToast('誓约解除——原技能已复原，石返还背包'); }}>解除</AltButton>
                    ) : (
                      <Main onClick={() => { setPickerOath(o); setPickerAttr(null); }}>缔结</Main>
                    )}
                  </Item>
                );
              })}
            </>
          )}

          {/* ── 共鸣链 ── */}
          {section === 'chain' && (
            <>
              <Rule>击破心魔概率掉落 · 两两联系 · 同时生效 1 条 · 仅战斗内生效</Rule>
              {CHAIN_KEYS.map(key => {
                const def = CHAIN_POOL[key];
                const owned = arsenal?.chains.some(c => c.key === key) ?? false;
                const active = arsenal?.activeChainKey === key;
                const flip = () => { void setActiveChain(active ? null : key); playSound('/ui-menu.mp3', 0.4); };
                return (
                  <Item
                    key={key} dim={!owned} name={<><IconBolt size={13} className="shrink-0" />{owned ? def.name : '？？？'}</>}
                    tag={<span className="text-[12px] font-bold opacity-80">{attrNames[def.pair[0]]} × {attrNames[def.pair[1]]}</span>}
                    text={owned ? def.effectText : '尚未缔结的共鸣'}
                  >
                    {owned && (active ? <AltButton className="vf-sm" onClick={flip}>收起</AltButton> : <Main onClick={flip}>生效</Main>)}
                  </Item>
                );
              })}
            </>
          )}
        </div>
      </SheetModal>

      <ConfirmDialog
        isOpen={!!salvaging} tone="danger" title="分解遗物" confirmText="分解"
        description={salvaging ? `「${RELIC_POOL[salvaging.kind].name}」会化作月尘，换回 ${RELIC_SALVAGE_SP[salvaging.quality]} SP。` : undefined}
        onConfirm={() => { if (salvaging) void handleSalvage(salvaging); }} onCancel={() => setSalvaging(null)}
      />

      {/* ── 镶嵌 / 缔结：先选 Persona，再选技能 ── */}
      <SheetModal isOpen={isOpen && !!picking && !!persona} onClose={closePicker} title={picking ? copyFill(pickerOath ? '缔结「{0}」' : '镶嵌「{0}」', picking) : ''}>
        <Rule>{pickerAttr ? <>选择技能 · {attrNames[pickerAttr]}</> : <>选择 Persona</>}</Rule>
        <div className="mt-2.5 space-y-2">
          {!pickerAttr ? (
            ATTR_IDS.map(attr => {
              const oathTaken = !!pickerOath && !!oathSkillOf(attr);
              return (
                <AltButton key={attr} disabled={oathTaken} onClick={() => setPickerAttr(attr)} className="w-full !justify-between text-left">
                  <span className="min-w-0 truncate">{attrNames[attr]} · {persona?.attributePersonas?.[attr]?.name ?? '反抗者'}</span>
                  {oathTaken && <span className="shrink-0 text-[12px]">已有誓约</span>}
                </AltButton>
              );
            })
          ) : (
            (persona?.skills[pickerAttr] ?? []).map(sk => {
              const blockedMyth = pickerMyth && (
                sk.oath ? '誓约技' : sk.socket ? '已有迷思'
                : (MYTH_POOL[pickerMyth.kind].damageOnly && sk.type !== 'damage' && sk.type !== 'crit') ? '仅伤害/暴击' : null);
              const blockedOath = pickerOath && (sk.oath ? '已是誓约' : sk.socket ? '镶有迷思' : null);
              const blocked = pickerMyth ? blockedMyth : blockedOath;
              const locked = sk.unlocked === false;
              return (
                <AltButton key={sk.level} disabled={!!blocked || locked} onClick={() => void (pickerMyth ? handleSocket(sk) : handleOathEquip(sk))} className="w-full !justify-between text-left">
                  <span className="min-w-0 truncate">Lv{sk.level} · {sk.name}</span>
                  <span className="shrink-0 text-[12px]">{locked ? '未解锁' : blocked ? blocked : pickerOath ? '置换此槽' : '镶入'}</span>
                </AltButton>
              );
            })
          )}
        </div>
        {pickerOath && pickerAttr && <p className="mt-3 text-[12px] opacity-80">原技能将被快照保存，解除誓约时完整复原</p>}
      </SheetModal>
      <LkToastHost />
    </>
  );
}

// ── 阴影档案馆（批3 §5.2：替换战场页折叠列表） ────────────────
export function ShadowArchiveModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const log = useAppStore(s => s.battleState?.defeatedShadowLog);
  const isOpen = useOpenWhilePresent() && open;
  const records = [...(log ?? [])].reverse();
  return (
    <SheetModal isOpen={isOpen} onClose={onClose} title="阴影档案馆" ghost="ARCHIVE">
      <Rule>{records.length} 座 · 被你击败的心魔在此永久收录——它们曾是你的一部分</Rule>
      {records.length === 0 && <Empty>档案馆空无一物——第一座雕像等待着你的凯旋</Empty>}
      <div className="mt-2.5 space-y-2.5">
        {records.map((rec, i) => {
          // Lv6 = 伪神：档案里单独一档「终局」，镀金——它不与常规心魔混在一起
          const isFinal = rec.level >= 6 || rec.stratumLevel === 6;
          // 第 6 轮：满月心魔单独一枚月光标
          const isMoon = !!rec.moonMonth;
          return (
            <div key={i} className="vf-group" style={isFinal ? { boxShadow: 'inset 0 0 0 3px #e8b64c' } : undefined}>
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 text-[16px] font-black leading-tight">{rec.shadowName}</p>
                {isFinal ? <Tag bg="#e8b64c">终局</Tag> : isMoon ? <Tag bg="#fde68a">满月</Tag> : <Tag bg="#c8102e" ink="#fff">Lv.{rec.level}</Tag>}
              </div>
              {isMoon && <p className="mt-1 text-[12px] font-bold"><Mark inline name="fullmoon" /> 月度心魔 · {monthLabelOf(rec.moonMonth!)}</p>}
              {rec.description && <p className="mt-1 line-clamp-2 text-[13px] leading-snug opacity-85">{rec.description}</p>}
              {(rec.affixes?.length ?? 0) > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {rec.affixes!.map(a => <span key={a} className="rounded border border-current px-1.5 text-[12px] font-bold">{AFFIX_POOL[a].name}</span>)}
                </div>
              )}
              {rec.quote && <p className="mt-2 text-[13px] italic">「{rec.quote}」</p>}
              {/* 放不下就在分隔处换行，别把「历时 10 天」这种拆成两截 */}
              <div className="mt-2 flex flex-wrap justify-between gap-x-3 text-[12px] tabular-nums opacity-80">
                <span>识破 {rec.breachDate} → 击败 {rec.defeatDate} · <span className="whitespace-nowrap">历时 {rec.daysElapsed} 天</span></span>
                <span className="whitespace-nowrap">
                  {rec.stratumLevel ? `${rec.stratumLevel === 6 ? '顶阙' : `第${rec.stratumLevel}区层`} · ` : ''}
                  {rec.playerTotalLevel ? `讨伐时的你 Lv${rec.playerTotalLevel}` : ''}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </SheetModal>
  );
}

/** 技能行内的熟练度星显（批3 §4.1，Arena/BattleModal 复用）。灰写死色值：黄频道会把弹层里的 text-gray-* 翻成墨色，战斗底是黑的 */
export function MasteryStars({ skill, showCount }: { skill: PersonaSkill; showCount?: boolean }) {
  const stars = masteryStars(skill.mastery ?? 0, skill.level);
  const full = MASTERY_FULL_BY_LEVEL[Math.min(4, Math.max(0, skill.level - 1))];
  return (
    <span className="inline-flex items-center gap-0.5 flex-shrink-0" title={`熟练度 ${skill.mastery ?? 0}/${full}（每星伤害/效果+5%）`}>
      {[0, 1, 2].map(k => (
        <Mark key={k} name="star" size={9} className={k < stars ? 'text-amber-300' : 'text-[#4b5563]'} />
      ))}
      {showCount && <span className="ml-0.5 text-[9px] font-bold text-[#6b7280] tabular-nums">{Math.min(skill.mastery ?? 0, full)}/{full}</span>}
    </span>
  );
}
