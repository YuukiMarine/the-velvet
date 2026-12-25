/**
 * COOP 详情表单 —— 提议 / 接受 modal 共用。
 *
 * 包含：
 *   - 塔罗 + 正/逆位
 *   - 初始羁绊等级（1-10）
 *   - 能力加成属性（五维中的一个；默认与塔罗花色对齐，用户可改）
 *   - 留言（≤200 字）
 */

import { motion } from 'motion/react';
import { useMemo, useState, useEffect, useRef } from 'react';
import { MAJOR_ARCANA, TAROT_BY_ID, cardNameOf, meaningOf } from '@/constants/tarot';
import { TarotCardSVG } from '@/components/astrology/TarotCardSVG';
import { getArcanaAttribute, INTIMACY_LABELS, MAX_INTIMACY } from '@/utils/confidantLevels';
import { useAppStore } from '@/store';
import { Range } from '@/ui/components/Range';
import { CheckRow, Chips, Field } from '@/ui/dialog/parts';
import type { AttributeId, AttributeNames, TarotOrientation } from '@/types';

export interface ArcanaPickerValue {
  arcanaId: string;
  orientation: TarotOrientation;
  intimacyLevel: number;
  skillAttribute: AttributeId;
  /** 写给对方看的一句话（云端 message_a / message_b） */
  message: string;
  /** 星象匹配第一页写的「你眼中的 Ta」：只给 AI 参考 + 作为本机同伴卡的「关系描述」；不上云（紧急修复 #5） */
  description?: string;
}

interface Props {
  takenArcanaIds: string[];
  initial?: Partial<ArcanaPickerValue>;
  /**
   * 推荐的塔罗 id —— 接收方场景下，这是提议方挑的那张。
   * 当 initial.arcanaId 为空且本机未占用时，自动选中作为默认。
   */
  recommendedArcanaId?: string;
  /** 用户自定义的五维属性名（用于属性按钮标签） */
  attributeNames: AttributeNames;
  hint?: string;
  messagePlaceholder?: string;
  onChange: (value: ArcanaPickerValue, valid: boolean) => void;
}

const ATTR_ORDER: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];

export function ArcanaPickerForm({ takenArcanaIds, initial, recommendedArcanaId, attributeNames, hint, messagePlaceholder, onChange }: Props) {
  // 推荐塔罗：仅当本机未占用 + initial 没有指定时，才作为默认
  const taken = useMemo(() => new Set(takenArcanaIds), [takenArcanaIds]);
  const initialArcana = initial?.arcanaId
    || (recommendedArcanaId && !taken.has(recommendedArcanaId) ? recommendedArcanaId : null);

  const [arcanaId, setArcanaId] = useState<string | null>(initialArcana);
  const [orientation, setOrientation] = useState<TarotOrientation>(initial?.orientation ?? 'upright');
  const [intimacyLevel, setIntimacyLevel] = useState<number>(initial?.intimacyLevel ?? 1);
  const [skillAttribute, setSkillAttribute] = useState<AttributeId>(
    initial?.skillAttribute ?? 'knowledge',
  );
  const [message, setMessage] = useState(initial?.message ?? '');
  // 用户是否手动改过属性 —— 手动改过之后就不再自动跟随塔罗花色
  const attrTouched = useRef(!!initial?.skillAttribute);

  // 选塔罗时，如果用户还没手动选过属性，就跟随塔罗花色
  useEffect(() => {
    if (!arcanaId) return;
    if (attrTouched.current) return;
    setSkillAttribute(getArcanaAttribute(arcanaId));
  }, [arcanaId]);

  useEffect(() => {
    onChange(
      { arcanaId: arcanaId ?? '', orientation, intimacyLevel, skillAttribute, message },
      !!arcanaId && !taken.has(arcanaId) && intimacyLevel >= 1 && intimacyLevel <= MAX_INTIMACY,
    );
  }, [arcanaId, orientation, intimacyLevel, skillAttribute, message, onChange, taken]);

  const selectedCard = arcanaId ? TAROT_BY_ID[arcanaId] : null;

  return (
    <div className="space-y-5">
      {/* 已选的那张 + 正逆位 */}
      <div className="vf-group">
        {selectedCard ? (
          <div className="flex items-center gap-3.5">
            <TarotCardSVG card={selectedCard} orientation={orientation} width={64} staticCard showOrientationTag={false} />
            <div className="min-w-0 flex-1">
              <p className="text-[16px] font-black leading-snug text-gray-900 dark:text-white">《{cardNameOf(selectedCard)}》</p>
              <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-gray-600 dark:text-gray-300">
                {meaningOf(selectedCard, orientation).meaning}
              </p>
              <Chips className="mt-2.5" label="正位还是逆位" value={orientation} onPick={setOrientation} items={[{ value: 'upright', label: '正位' }, { value: 'reversed', label: '逆位' }]} />
            </div>
          </div>
        ) : (
          <p className="py-4 text-center text-[14px] text-gray-600 dark:text-gray-300">{hint ?? '从下方挑一张塔罗代表 Ta'}</p>
        )}
      </div>

      {/* 22 张大阿卡那：别人占着的那几张点不动 */}
      <div className="-mx-1 grid max-h-64 grid-cols-4 gap-1.5 overflow-y-auto overscroll-contain p-1 sm:grid-cols-5">
        {MAJOR_ARCANA.map(card => {
          const isTaken = taken.has(card.id);
          const isActive = arcanaId === card.id;
          return (
            <motion.button
              key={card.id}
              type="button"
              whileTap={!isTaken ? { scale: 0.96 } : {}}
              onClick={() => { if (!isTaken) setArcanaId(card.id); }}
              disabled={isTaken}
              aria-pressed={isActive}
              data-plain
              className="relative flex flex-col items-center gap-1 rounded-lg p-1.5 disabled:cursor-not-allowed disabled:opacity-35"
              style={isActive ? { background: `${card.accent}33`, boxShadow: `inset 0 0 0 2.5px ${card.accent}` } : undefined}
            >
              <TarotCardSVG card={card} orientation={isActive ? orientation : 'upright'} width={48} staticCard showOrientationTag={false} />
              <span className={`w-full truncate text-center text-[12px] leading-tight text-gray-700 dark:text-gray-200 ${isActive ? 'font-black' : ''}`}>{cardNameOf(card)}</span>
              {isTaken && <span className="absolute right-1 top-1 bg-black/70 px-1.5 text-[11px] font-bold leading-[18px] text-white">已占</span>}
            </motion.button>
          );
        })}
      </div>

      <Field group label="羁绊等级（期望值）" hint="双方的期望值不同时，最终按取中（下取整）生效。">
        <div className="flex items-center gap-4">
          <Range className="flex-1" min={1} max={MAX_INTIMACY} value={intimacyLevel} onChange={e => setIntimacyLevel(Number(e.target.value))} aria-label="羁绊等级" aria-valuetext={`Lv.${intimacyLevel} ${INTIMACY_LABELS[intimacyLevel]}`} />
          <b className="w-28 shrink-0 text-right text-[15px] font-black tabular-nums text-gray-900 dark:text-white">Lv.{intimacyLevel} {INTIMACY_LABELS[intimacyLevel]}</b>
        </div>
      </Field>

      <Field group label="能力加成属性" hint="Lv2 日常加点、Lv7 战斗固伤、Lv10 SP 道具都会指向这个属性。">
        <Chips label="能力加成属性" value={skillAttribute} onPick={id => { attrTouched.current = true; setSkillAttribute(id); }} items={ATTR_ORDER.map(id => ({ value: id, label: attributeNames[id] || id }))} />
      </Field>

      <Field label="留一句话（可选，≤ 200 字）" hint={`${message.length} / 200`}>
        <textarea value={message} onChange={(e) => setMessage(e.target.value.slice(0, 200))} rows={2} placeholder={messagePlaceholder ?? '想对 Ta 说的话……'} className="w-full resize-none px-3 py-2" />
      </Field>

      {/* AI 解读开关（默认开） */}
      <NoAIToggle />
    </div>
  );
}

/**
 * "不使用 AI 内容" 开关 —— 写到全局 settings.coopUseAIInterpretation。
 * 默认开（settings 里 undefined → 视为 true）。
 * 关掉后，COOP 物化时不会调 AI 生成"解读 / 未来"，而是回退到 "Ta 写给你..." / 牌意模板。
 */
function NoAIToggle() {
  const useAI = useAppStore(s => s.settings.coopUseAIInterpretation !== false);
  const updateSettings = useAppStore(s => s.updateSettings);
  return (
    <CheckRow checked={!useAI} onChange={(off) => { void updateSettings({ coopUseAIInterpretation: !off }); }} title="不使用 AI 内容"
      hint="默认：契约建立后 AI 会根据塔罗 + 对方留言生成「解读 / 未来」。勾上则跳过 AI，用对方留言或牌意模板兜底。" />
  );
}
