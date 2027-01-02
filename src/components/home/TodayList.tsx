/**
 * 首页的「今日任务」：四套首页共用一份（以前各抄一遍，黄的那份还因此有过「打完卡不弹今日完成」的毛病）。
 * 点一下就打卡，做完弹「今日完成」；大事换成聚合卡，点开二级面板。标题栏各页自己写。
 */
import { useMemo, useState } from 'react';
import { BigDealHomeCard } from '@/components/bigdeal/BigDealHomeCard';
import { BigDealPanel } from '@/components/bigdeal/BigDealPanel';
import { TodoCompleteModal } from '@/components/cheer/shows';
import { OrgOpTodoTag, PactTodoTag } from '@/components/cooperation/PactTag';
import { DeadlineTag } from '@/components/todo/DeadlineTag';
import { QuestEmpty, QuestList, QuestRow } from '@/components/todo/QuestRow';
import { stepLook } from '@/components/todo/stepLook';
import { SwipeTodo } from '@/components/todo/SwipeTodo';
import { TrialLiveTag } from '@/components/trial/TrialStrip';
import { t } from '@/i18n/core';
import { toLocalDateKey, useAppStore } from '@/store';
import type { Todo } from '@/types';
import { useClassic } from '@/ui/useUiChannel';
import { useNow } from '@/utils/dayTime';
import { holdStepTick, useStepsToday } from '@/utils/healthRun';
import { tickableOf, todayTodosOf } from '@/utils/todayTodos';

/** 今天该做的，和做到哪了。按任务、打卡记录、日期算一次，不在每次渲染里重扫 */
export const useToday = () => {
  const todos = useAppStore((s) => s.todos), ticks = useAppStore((s) => s.todoCompletions), progress = useAppStore((s) => s.getTodayTodoProgress);
  const key = toLocalDateKey(useNow());
  return useMemo(() => {
    const at = new Map(todos.map((x) => [x.id, progress(x.id)]));
    const list = todayTodosOf(todos, (id) => at.get(id)?.count ?? 0, new Date(`${key}T12:00:00`));
    const plain = tickableOf(list), open = plain.filter((x) => !at.get(x.id)!.isComplete);
    return {
      list, at, key, total: plain.length, done: plain.length - open.length,
      /** 轮到哪条：今天抽签抽中的优先，不然就是第一条没做的 */
      nextId: (open.find((x) => x.fateDrawnDate === key) ?? open[0])?.id,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todos, ticks, key]);
};

type Done = { title: string; points: number; hint: { achievements: number; skills: number } };

/** 打卡：做满了弹「今日完成」。首页点整条，「行动」页点行首那个框。cheer 放在列表外面 */
export const useTick = () => {
  const completeTodo = useAppStore((s) => s.completeTodo), block = useAppStore((s) => s.setModalBlocker);
  const [done, setDone] = useState<Done | null>(null), [open, setOpen] = useState(false);
  const tick = async (todo: Todo) => {
    // 数步数的走够了自己勾上：没走够就点，先说一声还差多少，再点一次才算
    if (holdStepTick(todo)) return;
    const result = await completeTodo(todo.id);
    // 要读打完卡之后的进度，不能用这次渲染时算好的那份
    if (!useAppStore.getState().getTodayTodoProgress(todo.id).isComplete) return;
    setDone({ title: todo.title, points: todo.points + (todo.extraBoosts?.reduce((n, b) => n + b.points, 0) ?? 0), hint: result?.unlockHints ?? { achievements: 0, skills: 0 } });
    setOpen(true);
    block(true);
  };
  return { tick, cheer: <TodoCompleteModal isOpen={open} onClose={() => { setOpen(false); block(false); }} title={done?.title ?? ''} totalPoints={done?.points ?? 1} unlockHint={done?.hint} /> };
};

export const TodayList = ({ today, onAdd }: { today: ReturnType<typeof useToday>; onAdd: () => void }) => {
  // 朴素界面的蓝色首页照上一版画，条目也留着那时候的样子
  const steps = useStepsToday(), { tick, cheer } = useTick(), before = useClassic();
  const names = useAppStore((s) => s.settings.attributeNames);
  const [deal, setDeal] = useState<string | null>(null);

  return (
    <>
      <QuestList own={!before} ratio={today.total ? today.done / today.total : undefined} slots={3}>
        {today.list.length === 0
          ? <QuestEmpty text={t('quest.none.today')} action={t('quest.none.go')} onTap={onAdd} />
          : today.list.map((todo, i) => {
            if (todo.isBigDeal) return <BigDealHomeCard key={todo.id} todo={todo} onOpen={() => setDeal(todo.id)} />;
            const p = today.at.get(todo.id)!;
            return (
              <SwipeTodo key={todo.id} todo={todo} done={p.isComplete} onDone={() => { void tick(todo); }}><QuestRow
                i={i} attr={todo.attribute} name={names[todo.attribute]} points={todo.points} title={todo.title}
                state={p.isComplete ? 'done' : todo.id === today.nextId ? 'next' : 'open'} count={p.count} target={p.target} {...stepLook(todo, p, steps)}
                star={todo.important} drawn={todo.fateDrawnDate === today.key}
                tags={<><TrialLiveTag todoId={todo.id} /><PactTodoTag todo={todo} /><OrgOpTodoTag todo={todo} /><DeadlineTag todo={todo} done={p.isComplete} /></>}
                notes={todo.extraBoosts?.map((b) => `${names[b.attribute]} +${b.points}`)}
                onTap={() => { void tick(todo); }}
              /></SwipeTodo>
            );
          })}
      </QuestList>
      <BigDealPanel todoId={deal} onClose={() => setDeal(null)} />
      {cheer}
    </>
  );
};
