/** 首页的「流程」：到了时间才出现，一步一条，长得就是任务；做没做 App 自己看（flow/steps） */
import { QuestList, QuestRow } from '@/components/todo/QuestRow';
import { t } from '@/i18n/core';
import type { CopyKey } from '@/i18n/zh-CN';
import { useFlow } from '@/flow';
import { actOpen, runAct } from '@/flow/acts';
import { STEP_ACT, routineNow, useSteps } from '@/flow/steps';
import { useAppStore } from '@/store';
import type { AttributeId } from '@/types';
import type { Step } from '@/themepack/contract';
import { useClassic } from '@/ui/useUiChannel';
import { triggerNavFeedback } from '@/utils/feedback';
import { useNow } from '@/utils/dayTime';
import { HomeSection } from './HomeSection';

/** 每一步配哪项属性的徽记：只是个样子，不加点 */
const LOOK: Record<Step, AttributeId> = { tarot: 'charm', today: 'guts', record: 'knowledge', ledger: 'dexterity', trial: 'guts', assistant: 'kindness', plan: 'dexterity' };

export const RoutineBlock = ({ className }: { className?: string }) => {
  const { routines } = useFlow(), now = useNow(), classic = useClassic(), settings = useAppStore((s) => s.settings);
  const plan = routineNow(routines, now), done = useSteps(plan);
  if (!plan) return null;
  const steps = plan.steps.map((s, i) => ({ ...s, ok: done[i] })).filter((s) => actOpen(STEP_ACT[s.do], settings));
  if (!steps.length) return null;
  const n = steps.filter((s) => s.ok).length, next = steps.findIndex((s) => !s.ok);
  return (
    <HomeSection className={className} title={plan.name} attrs={{ 'data-home': 'routine', 'data-routine': `${n}/${steps.length}` }} meta={<b className="hf-n tabular-nums">{n}/{steps.length}</b>}>
      <QuestList own={!classic} ratio={n / steps.length} slots={steps.length}>
        {steps.map((s, i) => (
          <QuestRow key={`${s.do}-${i}`} i={i} attr={LOOK[s.do]} title={s.say ?? t(`flow.step.${s.do}` as CopyKey)} state={s.ok ? 'done' : i === next ? 'next' : 'open'} count={s.ok ? 1 : 0} target={1}
            testId={`step-${s.do}`} onTap={() => { triggerNavFeedback(); runAct(STEP_ACT[s.do]); }} />
        ))}
      </QuestList>
      {n === steps.length && plan.done && <p className="hf-done">{plan.done}</p>}
    </HomeSection>
  );
};
