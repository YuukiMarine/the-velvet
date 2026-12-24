/**
 * 击破心魔的结算：挑一项属性领奖。画面用 cheer/Victory（和共战胜利同一套），这里只管底下那一块和发奖。
 * 领之前没有关闭键、返回键也不理：status 停在 victory 时每次进战场都会重新弹，跳过去等于奖没领。
 */
import { useEffect, useRef, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { monthLabelOf } from '@/battle/moonBoss';
import { MOON_BOSS_SP } from '@/battle/numbers';
import { orphanBossOf } from '@/battle/tower';
import { Victory } from '@/components/cheer/Victory';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { ATTR_REWARD_PER_DEFEAT, HP_BONUS_PER_DEFEAT } from '@/constants';
import { db } from '@/db';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { useAppStore } from '@/store';
import type { AttributeId } from '@/types';
import { Chips, Field, FormError } from '@/ui/dialog/parts';
import { Mark } from '@/ui/Mark';
import { ATTRIBUTE_IDS } from '@/utils/attributeLevelTitles';
import { generateVictoryNarrative } from '@/utils/battleAI';
import { playSound, triggerSuccessFeedback } from '@/utils/feedback';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}
/** 按心魔等级取奖励；表外的等级用最后一档 */
const byLevel = (table: readonly number[], level: number) => table[Math.min(Math.max(1, level), table.length) - 1] ?? 2;

export function VictoryModal({ isOpen, onClose }: Props) {
  const { persona, shadow, stratum, settings, battleState, defeatShadow, addActivity, repairOrphanVictory } = useAppStore(useShallow(s => ({ persona: s.persona, shadow: s.shadow, stratum: s.stratum, settings: s.settings, battleState: s.battleState, defeatShadow: s.defeatShadow, addActivity: s.addActivity, repairOrphanVictory: s.repairOrphanVictory })));
  const [narrative, setNarrative] = useState(''), [loading, setLoading] = useState(true);
  const [picked, setPicked] = useState<AttributeId>('knowledge');
  /** ready 可以领 → busy 写库中（记录 + 重载 + SP + 档案要几秒，以前没有任何反应，用户以为点不动） → done 领到了 */
  const [step, setStep] = useState<'ready' | 'busy' | 'done'>('ready');
  // 第 13 轮：领奖失败不再静默（原来 throw 进 onClick 就没了，用户看到的就是「按钮按不动」）
  const [error, setError] = useState('');
  /** 同步在途锁：step 是异步 state，挡不住同一 tick 的双击（连点会发双倍属性点和 SP） */
  const lock = useRef(false);
  /** 属性记录已落库：失败后重试只补后半段（档案 / 清本体），不再发第二份属性点 */
  const awarded = useRef(false);
  /** 打开那一刻的对手：领完奖本体就清掉了，「已获得」和退场那两秒还要接着写它的名字 */
  const [seen, setSeen] = useState<{ name: string; level: number; days: number; moon?: string } | null>(null);

  /**
   * 第 13 轮 孤儿胜利兜底：status=victory 但本体没了（旧状态写回滚 / 同步 / 存档损坏）。
   * 区层还在爬 = 奖没领过 → 用区层名与等级拼一个占位心魔，奖励照发、档案照记；
   * 以前领奖一看 !shadow 就 return，按钮永远没反应，战场页每次进来都被这屏挡住。
   */
  const foe = shadow ?? (battleState?.status === 'victory' ? orphanBossOf(stratum) : null), able = !!persona && !!foe;
  const mask = persona?.equippedMaskAttribute, ownName = mask && persona?.attributePersonas?.[mask]?.name, maskName = ownName || copyText('反抗者');

  useEffect(() => {
    if (!isOpen || !persona || !foe) return;
    triggerSuccessFeedback();
    setLoading(true); setNarrative(''); setStep('ready'); setError('');
    awarded.current = false; lock.current = false;
    setSeen({ name: foe.name, level: foe.level, days: Math.max(1, Math.floor((Date.now() - new Date(foe.createdAt).getTime()) / 86400000)), moon: shadow?.moonMonth });
    generateVictoryNarrative(settings, maskName, foe.name, foe.level)
      .then(setNarrative).catch(() => setNarrative('')).finally(() => setLoading(false));
  // 对手 / 人格晚一步才读到（打开那一刻还是空）时也要初始化，不然会一直转圈（第 17 批）
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, able]);

  const level = seen?.level ?? 1, gain = byLevel(ATTR_REWARD_PER_DEFEAT, level), hp = byLevel(HP_BONUS_PER_DEFEAT, level), names = settings.attributeNames;

  const claim = async () => {
    if (step === 'done' || lock.current || !persona || !foe) return;
    lock.current = true;
    setStep('busy'); setError('');
    // 这个等级第一次击破才算重要记录
    const first = !(battleState?.defeatedShadowLog ?? []).some(r => r.level === foe.level);
    try {
      if (!awarded.current) {
        // 记录里存原句，显示时再换说法（utils/recordText）
        await addActivity(mask ? `使用面具${ownName || '反抗者'}击败了${foe.name}，${names[picked]}属性获得奖励` : `击败了${foe.name}，${names[picked]}属性获得奖励`, { [picked]: gain } as Record<string, number>, 'battle', { important: first, category: 'shadow_defeat' });
        awarded.current = true;
      }
      await defeatShadow();
      await db.shadows.clear();
      useAppStore.setState({ shadow: null });
    } catch (err) {
      lock.current = false; // 没领成：放开锁让用户再点一次
      setStep('ready');
      console.error('[battle] 领取奖励失败', err);
      setError(copyFill('没领成：{0}——再点一次试试；还不行就重启 App 再进战场', (err instanceof Error ? err.message : String(err)).slice(0, 80)));
      return;
    }
    playSound('/battle-critical.mp3');
    setStep('done');
    window.setTimeout(onClose, 1500);
  };

  return (
    <Victory
      isOpen={isOpen} onClose={onClose} won locked
      heading={seen ? <>击破「{seen.name}」</> : <>Shadow·击破</>}
      sub={seen ? <>历经 {seen.days} 天{seen.moon && <span className="cw-moon"><Mark inline name="fullmoon" /> 月度心魔 · {monthLabelOf(seen.moon)}</span>}</> : null}
    >
      {!able && step === 'ready' ? (
        // 没有可领的（对手已经结算过 / 存档里找不到）：以前一直转圈、按钮没反应、也没有出口（第 17 批）
        <>
          <p className="cw-say">这场的奖励已经处理过了，或者找不到这场的对手。</p>
          <button type="button" className="w-full rounded-xl bg-primary py-3 font-bold text-white" onClick={() => { void repairOrphanVictory().finally(onClose); }} data-testid="victory-close">关闭</button>
        </>
      ) : (
        <>
          <p className="cw-say" aria-busy={loading}>{loading ? <span className="cw-dots" role="status" aria-label="正在写战报"><i /><i /><i /></span> : narrative || '阴影消散，化为了你的力量'}</p>
          <ul>
            <li><span>HP 上限</span><b>+{hp}</b></li>
            {seen?.moon && <li><span>月度心魔 SP</span><b>+{MOON_BOSS_SP}</b></li>}
            {step === 'done' && <li data-new><span>{names[picked]}</span><b>+{gain}</b></li>}
          </ul>
          {step !== 'done' && <Field label={`选择奖励属性（+${gain} 点）`} group><Chips cols={5} label="奖励属性" value={picked} onPick={(a) => setPicked(a as AttributeId)} items={ATTRIBUTE_IDS.map(a => ({ value: a, aria: names[a], label: <><P5AttrGlyph id={a} size={19} color="currentColor" /><span>{names[a]}</span></> }))} /></Field>}
          <FormError>{error}</FormError>
          <button type="button" className="w-full rounded-xl bg-primary py-3 font-bold text-white" onClick={() => void claim()} disabled={step !== 'ready'} aria-busy={step === 'busy'} data-testid="victory-claim">{step === 'busy' ? '领取中…' : step === 'done' ? '已领取' : '领取奖励'}</button>
        </>
      )}
    </Victory>
  );
}
