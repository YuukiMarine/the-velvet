import type { QuestRowProps } from '@/components/todo/QuestRow';
import { t } from '@/i18n/core';
import type { Todo } from '@/types';
import { commas, countsSteps } from '@/utils/health';

/** 数步数的任务，行尾写走了多少、要走多少，进度条也按步数走；这台设备读不到就只写要走到多少。勾上以后和别的任务一样 */
export const stepLook = (todo: Pick<Todo, 'stepGoal'>, p: { isComplete: boolean }, steps: number | null): Pick<QuestRowProps, 'tail' | 'fill'> => {
  if (!countsSteps(todo) || p.isComplete) return {};
  const goal = todo.stepGoal!;
  return steps === null ? { tail: { big: t('quest.steps', { n: commas(goal) }) } } : { tail: { big: commas(steps), small: `/${commas(goal)}` }, fill: Math.min(1, steps / goal) };
};
