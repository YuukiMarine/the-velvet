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
import { TrialLiveTag } from '@/components/trial/TrialStrip';
import { t } from '@/i18n/core';
import { toLocalDateKey, useAppStore } from '@/store';
import type { Todo } from '@/types';
import { useUiChannel } from '@/ui/useUiChannel';
import { useNow } from '@/utils/dayTime';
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

/** 一条都没有的时候，各频道的说法 */
const NONE = { p3: 'quest.none.p3', p4: 'quest.none.p4', p5: 'quest.none.today', neutral: 'quest.none.today' } as const;

export const TodayList = ({ today, onAdd }: { today: ReturnType<typeof useToday>; onAdd: () => void }) => {
  const channel = useUiChannel();
  const names = useAppStore((s) => s.settings.attributeNames), completeTodo = useAppStore((s) => s.completeTodo), block = useAppStore((s) => s.setModalBlocker);
  const [deal, setDeal] = useState<string | null>(null), [cheer, setCheer] = useState<Done | null>(null), [open, setOpen] = useState(false);

  const tick = async (todo: Todo) => {
    const result = await completeTodo(todo.id);
    // 要读打完卡之后的进度，不能用这次渲染时算好的那份
    if (!useAppStore.getState().getTodayTodoProgress(todo.id).isComplete) return;
    setCheer({ title: todo.title, points: todo.points + (todo.extraBoosts?.reduce((n, b) => n + b.points, 0) ?? 0), hint: result?.unlockHints ?? { achievements: 0, skills: 0 } });
    setOpen(true);
    block(true);
  };

  return (
    <>
      <QuestList ghost={t('quest.today')} ratio={today.total ? today.done / today.total : undefined} slots={3}>
        {today.list.length === 0
          ? <QuestEmpty text={t(NONE[channel])} action={t('quest.none.go')} onTap={onAdd} />
          : today.list.map((todo, i) => {
            if (todo.isBigDeal) return <BigDealHomeCard key={todo.id} todo={todo} onOpen={() => setDeal(todo.id)} />;
            const p = today.at.get(todo.id)!;
            return (
              <QuestRow
                key={todo.id} i={i} attr={todo.attribute} name={names[todo.attribute]} points={todo.points} title={todo.title}
                state={p.isComplete ? 'done' : todo.id === today.nextId ? 'next' : 'open'} count={p.count} target={p.target}
                star={todo.important} drawn={todo.fateDrawnDate === today.key}
                tags={<><TrialLiveTag todoId={todo.id} /><PactTodoTag todo={todo} /><OrgOpTodoTag todo={todo} /><DeadlineTag todo={todo} done={p.isComplete} /></>}
                notes={todo.extraBoosts?.map((b) => `${names[b.attribute]} +${b.points}`)}
                onTap={() => { void tick(todo); }}
              />
            );
          })}
      </QuestList>
      <BigDealPanel todoId={deal} onClose={() => setDeal(null)} />
      <TodoCompleteModal isOpen={open} onClose={() => { setOpen(false); block(false); }} title={cheer?.title ?? ''} totalPoints={cheer?.points ?? 1} unlockHint={cheer?.hint} />
    </>
  );
};
