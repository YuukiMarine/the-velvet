/**
 * 影时间高塔 · 节点弹窗组：事件 / 镜之自问 / 回响 / 登塔回顾
 * 效果应用在 TowerScreen / BattleArena（store 原语），弹窗只负责选择与结果。
 * 事件、问答、回响都是必须作答的：返回键、点遮罩不响应（原来就这样），也没有关闭键。
 */
import { useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { Mark } from '@/ui/Mark';
import { TowerEvent, TowerEventOption, TowerEventEffect } from '@/battle/events';
import { TowerSessionStats, TowerStratum } from '@/types';
import { ECHO_HEAL_PCT } from '@/battle/numbers';
import type { MirrorQuestion } from '@/battle/quiz';
import { playSound, triggerLightHaptic, triggerSuccessFeedback } from '@/utils/feedback';
import { zClass } from '@/utils/zIndex';
import { SheetModal } from '@/components/SheetModal';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AltButton, SheetActions } from '@/ui/dialog/parts';
import { IconDrop, IconOrb, IconCase, IconMask } from '@/components/battle/warKit';
import { useOpenWhilePresent } from '@/components/battle/ArsenalModal';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';

const stay = () => { /* 必须作答：不响应返回键和点遮罩 */ };

// ── R19 #3 影之商店：商人事件的图形化店面（其余事件走确认窗）──────────
/** 货品视觉：按效果推断图标与一句话（events.ts 的 label 里只有名字+价） */
const wareVisual = (opt: TowerEventOption): { Icon: typeof IconDrop; desc: string } => {
  const kinds = opt.effects.map(e => e.kind);
  if (kinds.includes('hpHealPct')) return { Icon: IconDrop, desc: '回复 15% 体力' };
  if (kinds.includes('randomMyth')) return { Icon: IconOrb, desc: '随机一枚迷思石' };
  return { Icon: IconCase, desc: '残月品质遗物' };
};

/** 遮篷：斜纹布 + 垂穗，条纹取频道的主色。自定义主题的卡片是白的，浅色那条压深一点，不然融进底里 */
const Awning = () => (
  <div aria-hidden className="mb-3 text-primary [--light:#fffdf4] [[data-form=plain]_&]:[--light:#d3deee]">
    <div className="h-5" style={{ background: 'repeating-linear-gradient(100deg, currentColor 0 16px, var(--light) 16px 32px)' }} />
    <div className="flex">
      {Array.from({ length: 12 }, (_, i) => (
        <span key={i} className="h-2.5 flex-1" style={{ clipPath: 'polygon(0 0, 100% 0, 50% 100%)', background: i % 2 ? 'var(--light)' : 'currentColor' }} />
      ))}
    </div>
  </div>
);

// ── 事件弹窗 ────────────────────────────────────────────────
interface EventProps {
  /** null = 现在没有事件（组件常挂着，退场才播得出来） */
  event: TowerEvent | null;
  /** 素材注入：{echo} 占位替换等 */
  materialize: (text: string) => string;
  onResolve: (effects: TowerEventEffect[]) => void;
  onFinish: () => void;
  /** （批3）当前 SP：标价选项不足时不能选 */
  playerSp?: number;
}

export function TowerEventModal({ event, materialize, onResolve, onFinish, playerSp }: EventProps) {
  // 连事件一起记：月相祭坛洗掉最后一条烙印后，父级会当场把它换成别的事件，结果窗的标题不能跟着变
  const [done, setDone] = useState<{ event: TowerEvent; text: string } | null>(null);
  const isShort = (o: TowerEventOption) => o.costSp !== undefined && playerSp !== undefined && playerSp < o.costSp;

  const choose = (opt: TowerEventOption) => {
    if (!event || done || isShort(opt)) return;
    triggerLightHaptic();
    playSound('/ui-menu.mp3', 0.5);
    let text = opt.resultText;
    let effects = opt.effects;
    if (opt.chance !== undefined && Math.random() >= opt.chance) {
      text = opt.elseResultText ?? opt.resultText;
      effects = opt.elseEffects ?? opt.effects;
    }
    onResolve(effects);
    setDone({ event, text: materialize(text) });
  };
  const finish = () => { setDone(null); onFinish(); };

  const shop = event?.id === 'shadow-merchant';
  const wares = event?.options.filter(o => o.costSp !== undefined) ?? [];
  const pass = event?.options.find(o => o.costSp === undefined);
  // 确认窗的次序是「主操作在最后」；事件数据里主选项写在最前，倒过来排
  const open = event?.options.filter(o => !isShort(o)).reverse() ?? [];
  // 开场文案也要过素材注入：回忆之光的 {date} / {title} 原来只在选项结果文案里替换，
  // 开场那句原样露出占位符（用户上报「{date}你记下了「{title}」」）
  const ask = event && [materialize(event.text), ...event.options.filter(isShort).map(o => copyFill('「{0}」SP 不足，现在只有 {1}。', copyText(o.label), playerSp))].join('\n');

  return (
    <>
      <ConfirmDialog
        isOpen={!!event && !shop && !done}
        title={event?.title} icon={event?.icon} description={ask ?? undefined}
        actions={open.map((o, i) => ({ label: o.label, tone: i === open.length - 1 ? 'primary' : 'default', onClick: () => choose(o) }))}
        onConfirm={stay} onCancel={stay}
      />
      <SheetModal
        isOpen={!!event && shop && !done} onClose={stay} position="center" title="影之商店" ghost="SHOP" busy closable={false}
        footer={pass && <SheetActions ok={pass.label} onOk={() => choose(pass)} />}
      >
        <Awning />
        <div className="mb-3 flex items-start gap-3">
          <IconMask size={26} className="mt-0.5 shrink-0" />
          <p className="text-[13px] leading-relaxed">{event?.text}</p>
        </div>
        <div className="space-y-2">
          {wares.map(opt => {
            const { Icon, desc } = wareVisual(opt);
            const short = isShort(opt);
            return (
              <AltButton key={opt.label} onClick={() => choose(opt)} disabled={short} className="w-full !justify-start text-left">
                <Icon size={20} className="mr-1.5 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px]">{opt.label.split('（')[0]}</span>
                  <span className="block text-[12px] font-semibold opacity-80">{short ? 'SP 不足' : desc}</span>
                </span>
                <span className="shrink-0 tabular-nums">{opt.costSp} SP</span>
              </AltButton>
            );
          })}
        </div>
      </SheetModal>
      <ConfirmDialog
        isOpen={!!done} title={done?.event.title} icon={done?.event.icon} description={done?.text}
        actions={[{ label: '继续攀登', tone: 'primary', onClick: finish }]}
        onConfirm={stay} onCancel={stay}
      />
    </>
  );
}

// ── 镜之自问弹窗（批3：真实两题问答，全对发奖、答错无惩罚） ──
export interface TowerQuiz { questions: MirrorQuestion[]; reward: number }

export function TowerQuizModal({ quiz, onDone }: { quiz: TowerQuiz | null; onDone: (allCorrect: boolean) => void }) {
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const q = quiz?.questions[idx];
  const last = !!quiz && idx >= quiz.questions.length - 1;

  const pick = (i: number) => {
    if (!q || picked !== null) return;
    triggerLightHaptic();
    playSound(i === q.correctIdx ? '/battle-seal.mp3' : '/ui-menu.mp3', 0.5);
    setPicked(i);
    if (i === q.correctIdx) setCorrectCount(c => c + 1);
  };

  const advance = () => {
    if (!quiz || picked === null) return;
    setPicked(null);
    if (!last) { setIdx(i => i + 1); return; }
    // 组件常挂着：答完就归零，下一次镜子从第一问开始
    setIdx(0);
    setCorrectCount(0);
    onDone(correctCount === quiz.questions.length); // pick 时已计入本题
  };

  return (
    <SheetModal
      isOpen={!!q} onClose={stay} position="center" title="镜之自问" ghost="MIRROR" busy closable={false}
      footer={<SheetActions ok={last ? '面对答案' : '下一问'} onOk={advance} disabled={picked === null} />}
    >
      <p className="text-[12px] font-bold opacity-80">第 {idx + 1}/{quiz?.questions.length} 问 · 全对 +{quiz?.reward} SP · 答错无惩罚</p>
      <p className="mt-2 text-[15px] font-bold leading-relaxed">{q?.q}</p>
      <div className="mt-3 space-y-2">
        {q?.options.map((opt, i) => {
          const mark = picked === null ? null : i === q.correctIdx ? 'tick' : i === picked ? 'cross' : null;
          return (
            <AltButton
              key={i} onClick={() => pick(i)} aria-disabled={picked !== null || undefined}
              className="w-full !justify-between text-left"
              style={mark ? { background: mark === 'tick' ? '#0b7a4b' : '#c8102e', color: '#fff' } : undefined}
            >
              {opt}{mark && <Mark name={mark} size={16} />}
            </AltButton>
          );
        })}
      </div>
    </SheetModal>
  );
}

// ── 回响弹窗（回复 20% / 小增益 二选一） ────────────────────
export function TowerEchoModal({ isOpen, onChoose }: { isOpen: boolean; onChoose: (choice: 'heal' | 'buff') => void }) {
  // 以前放的是打中敌人的那一声（12-31 作者：听着像挨了一下）：回体力用主题的「成功」，加伤害用封印那声
  const choose = (c: 'heal' | 'buff') => { if (c === 'heal') triggerSuccessFeedback(); else { triggerLightHaptic(); playSound('/battle-seal.mp3', 0.45); } onChoose(c); };
  return (
    <ConfirmDialog
      isOpen={isOpen} title="月光回响" icon="moon"
      description={`一小片月光落在塔层间。它愿意回应你一次——\n沐浴月光：回复 ${Math.round(ECHO_HEAL_PCT * 100)}% 体力\n汲取月辉：本次登塔伤害 +6%`}
      actions={[{ label: '沐浴月光', tone: 'primary', onClick: () => choose('heal') }, { label: '汲取月辉', tone: 'primary', onClick: () => choose('buff') }]}
      onConfirm={stay} onCancel={stay}
    />
  );
}

// ── 登塔回顾（§7.2） ────────────────────────────────────────
interface RecapProps {
  reason: 'descend' | 'defeat' | 'clear';
  stats: TowerSessionStats | undefined;
  stratum: TowerStratum;
  /** 批3 §7.3 影之评语（AI 约100字点评；null=未到/已关） */
  comment?: string | null;
  onClose: () => void;
}

/** motion 补间 SVG r：环放大描边恒粗（LootReveal 同技法，结算终幕用） */
const RecapRing = ({ r1, stroke, width, delay, duration }: { r1: number; stroke: string; width: number; delay: number; duration: number }) => (
  <motion.circle
    cx="50%" cy="50%" fill="none" stroke={stroke} strokeWidth={width}
    initial={{ r: 16, opacity: 0 }}
    animate={{ r: r1, opacity: [0, 0.85, 0.35, 0] }}
    transition={{ duration, delay, ease: [0.16, 0.7, 0.35, 1], opacity: { duration, delay, times: [0, 0.1, 0.42, 0.78] } }}
  />
);

/** 三档：攻略 / 败退 / 下塔。攻略档照旧有一圈金环爆开（纯装饰，不接点击） */
export function TowerRecapModal({ reason, stats, stratum, comment, onClose }: RecapProps) {
  const open = useOpenWhilePresent();
  const title = reason === 'clear' ? '区层攻略！' : reason === 'defeat' ? '败退……' : '下塔结算';
  const flavor = reason === 'clear'
    ? `【${stratum.name}】的心魔已被讨伐——上方的黑暗开始蠕动。`
    : reason === 'defeat'
      ? '体力耗尽。塔记住了你倒下的位置——进度已保留。'
      : '今晚到此为止。塔层的进度已被月光标记。';

  const hero: Array<[string, string]> = [
    [copyText('攀升层数'), `${stats?.floorsClimbed ?? 0}`],
    [copyText('讨伐 Shadow'), `${stats?.mobsDefeated ?? 0}`],
    [copyText('SP 收获'), `+${stats?.spEarned ?? 0}`],
  ];
  const minor: Array<[string, string]> = [
    [copyText('探索节点'), `${stats?.nodesCleared ?? 0}`],
    [copyText('总伤害'), `${stats?.damageDealt ?? 0}`],
    [copyText('最大单击'), `${stats?.maxSingleHit ?? 0}`],
    [copyText('弱点命中'), `${stats?.weaknessHits ?? 0}`],
  ];

  return (
    <>
      <SheetModal
        isOpen={open} onClose={onClose} position="center" title={title} ghost="RESULT"
        footer={<SheetActions ok={reason === 'clear' ? '静候上方显形' : '返回'} onOk={onClose} />}
      >
        <p className="text-[13px] leading-relaxed">{flavor}</p>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {hero.map(([k, v]) => (
            <div key={k} className="vf-group !px-1 !py-3 text-center">
              <p className="text-[28px] font-black italic leading-none tabular-nums">{v}</p>
              <p className="mt-1.5 text-[12px] font-bold leading-tight opacity-80">{k}</p>
            </div>
          ))}
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 px-1">
          {minor.map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between">
              <dt className="text-[13px] opacity-80">{k}</dt>
              <dd className="text-[16px] font-black tabular-nums">{v}</dd>
            </div>
          ))}
        </dl>
        {comment && (
          <div className="vf-group mt-3">
            <p className="text-[13px] font-black">影之评语</p>
            <p className="mt-1 text-[13px] leading-relaxed">{comment}</p>
          </div>
        )}
      </SheetModal>
      {open && reason === 'clear' && createPortal(
        <svg aria-hidden className={`pointer-events-none fixed inset-0 ${zClass.confirm} h-full w-full`}>
          <RecapRing r1={330} stroke="rgba(251,191,36,0.9)" width={14} delay={0.05} duration={1.0} />
          <RecapRing r1={430} stroke="rgba(255,255,255,0.6)" width={8} delay={0.16} duration={1.15} />
          <RecapRing r1={540} stroke="rgba(251,191,36,0.45)" width={18} delay={0.28} duration={1.3} />
        </svg>,
        document.body,
      )}
    </>
  );
}
