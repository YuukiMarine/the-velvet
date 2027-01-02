import { motion, AnimatePresence } from 'motion/react';
import { useMemo, useState, useEffect } from 'react';
import { useAppStore, toLocalDateKey } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { OrgOpTodoTag, PactTodoTag, TagShell } from '@/components/cooperation/PactTag';
import { PactPanelModal } from '@/components/cooperation/PactPanel';
import { AddFab } from '@/components/AddFab';
import { useTick, useToday } from '@/components/home/TodayList';
import { DeadlineTag } from '@/components/todo/DeadlineTag';
import { SwipeTodo } from '@/components/todo/SwipeTodo';
import { TaskSheet } from '@/components/todo/TaskSheet';
import { PaneHead } from '@/components/todo/PaneHead';
import { QuestAct, QuestCap, QuestEmpty, QuestEntries, QuestEntry, QuestList, QuestRow, QuestStar, type QuestRowProps } from '@/components/todo/QuestRow';
import { stepLook } from '@/components/todo/stepLook';
import { WishAddSheet } from '@/components/wish/WishAddSheet';
import { WishBoard, useWishPane } from '@/components/wish/WishBoard';
import { BigDealPanel } from '@/components/bigdeal/BigDealPanel';
import { BigDealHomeCard } from '@/components/bigdeal/BigDealHomeCard';
import { FateDrawSheet } from '@/components/fate/FateDrawSheet';
import { QuestBoardSheet } from '@/components/quests/QuestBoardSheet';
import { useQuestBoard } from '@/components/quests/useQuestBoard';
import type { Todo } from '@/types';
import { useCloudSocialStore } from '@/store/cloudSocial';
import { isPactLive } from '@/utils/pactLogic';
import { opProgress } from '@/utils/orgOps';
import { goBondView } from '@/components/org/BondTitle';
import { triggerNavFeedback } from '@/utils/feedback';
import { GoalDeck } from '@/components/weeklyGoal/GoalDeck';
// ── 行动域统一基元（UI_AUDIT_V2.5.md §3.2 + §4.6 交互协议）──
import { ActionSheet, type ActionSheetAction } from '@/components/ActionSheet';
import { useCalendarCapabilities, addTodoToCalendar, addTodoAlarm } from '@/utils/nativeCalendar';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { AgainIcon, ArchiveIcon, BoardIcon, CalendarIcon, DrawIcon, EditIcon, HourglassIcon, MoveDownIcon, MoveUpIcon, RestoreIcon, TrashIcon } from '@/components/icons';
import { TrialLiveTag } from '@/components/trial/TrialStrip';
import { openTrialWith, useTrialFocusing } from '@/utils/trialRun';
import { todoTarget } from '@/utils/trial';
import { trialCounts } from '@/utils/trialReport';
import { commas } from '@/utils/health';
import { useStepsToday } from '@/utils/healthRun';
import { canMoveInTier, compareTodos, reorderInTier } from '@/utils/todoOrder';
import { useShellChannel } from '@/ui/useUiChannel';
import { copyTable, copyText, t, dateLang } from '@/i18n/core';
import { usePageLive } from '@/ui/pageLive';
const weekdayLabels = copyTable(['周日', '周一', '周二', '周三', '周四', '周五', '周六']);
const dayText = (d: Date) => d.toLocaleDateString(dateLang(), { ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }), month: 'long', day: 'numeric' });

/** 跟着「一起进步」约定或组织作战走的待办：标题、日期、归档 / 删除都由约定 / 作战决定（第 8 轮顺带修） */
const isLinkedTodo = (t: Pick<Todo, 'pact' | 'orgOp'>): boolean => !!t.pact || !!t.orgOp;

// 行动页子视图（任务）：页头/页级转场由宿主 Actions.tsx 承担，本组件只渲染内容
export const TodosView = () => {
  const { todos, settings, attributes, addTodo, updateTodo, deleteTodo, getTodayTodoProgress, getTodoDateLabel, weeklyGoals, saveWeeklyGoal, deleteWeeklyGoal, completeWeeklyGoal, getWeeklyGoalProgress, undoTodayTodoCompletion, wishes, setWishStatus } = useAppStore(useShallow(s => ({ todos: s.todos, settings: s.settings, attributes: s.attributes, addTodo: s.addTodo, updateTodo: s.updateTodo, deleteTodo: s.deleteTodo, getTodayTodoProgress: s.getTodayTodoProgress, getTodoDateLabel: s.getTodoDateLabel, weeklyGoals: s.weeklyGoals, saveWeeklyGoal: s.saveWeeklyGoal, deleteWeeklyGoal: s.deleteWeeklyGoal, completeWeeklyGoal: s.completeWeeklyGoal, getWeeklyGoalProgress: s.getWeeklyGoalProgress, undoTodayTodoCompletion: s.undoTodayTodoCompletion, addWish: s.addWish, wishes: s.wishes, setWishStatus: s.setWishStatus })));
  /** 添加 / 编辑任务的表单；关上以后 editId 先留着，等退场放完 */
  const [formOpen, setFormOpen] = useState(false), [editId, setEditId] = useState<string | null>(null);
  /**
   * 「今日任务 ⇄ 愿望」（PRD_V2.6 §1.1，位置修正：在**行动-任务**里而不是首页）。
   * 切到愿望后：抽签入口与任务列表让位给 WishBoard，右下 FAB 同步变成「添加愿望」。
   */
  const { isWishPane, togglePane, paneLabel, activeWishCount } = useWishPane();
  const [wishAddOpen, setWishAddOpen] = useState(false);

  const todayWeekday = new Date().getDay();
  const todayDateKey = toLocalDateKey();
  // 今日进度按 id 建一次 Map（第 4 轮）：以前每一行都调 getTodayTodoProgress（内部各 find 一遍）
  const todoCompletionsForProgress = useAppStore(s => s.todoCompletions);
  const progressById = useMemo(
    () => new Map(todos.map(t => [t.id, getTodayTodoProgress(t.id)])),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [todos, todoCompletionsForProgress, todayDateKey],
  );
  const progressOf = (id: string) => progressById.get(id) ?? getTodayTodoProgress(id);
  const activeTodos = useMemo(() => {
    const active = todos.filter(t => {
      if (!t.isActive) return false;
      // 未来启用日期的任务不出现在今日任务
      if (t.startDate && t.startDate > todayDateKey) return false;
      const matchesWeekday = !t.weekdays || t.weekdays.length === 0 || t.weekdays.includes(todayWeekday);
      return matchesWeekday;
    });
    // BIG DEAL 恒在最上（PRD_V2.6 §2.1），其次重要任务。
    // 这一页是 BigDealHomeCard **唯一真正执行过**的渲染点（三个 Dashboard 那边
    // 曾被 filter 整个滤掉），但这里偏偏没有置顶——于是十来条日常里，大事就沉在
    // 中间，卡片式样跟普通行差不多，用户「反正就是没看到」的第二重原因。
    // 同一层里按用户挪过的先后（第 31 批 · 长按「上移 / 下移」）；比较函数和三个首页共用
    return [...active].sort(compareTodos);
  }, [todos, todayWeekday, todayDateKey]);

  /** 未到日期的任务：startDate 在未来，或 isActive 但今天不是指定的星期几 */
  const pendingDateTodos = useMemo(() =>
    todos.filter(t =>
      t.isActive && (
        (t.startDate && t.startDate > todayDateKey) ||
        (t.weekdays && t.weekdays.length > 0 && !t.weekdays.includes(todayWeekday))
      )
    ),
  [todos, todayWeekday, todayDateKey]);

  /** 已完成的归档任务（按完成时间倒序） */
  const completedArchivedTodos = useMemo(() =>
    todos.filter(t => !t.isActive && t.completedAt)
      .sort((a, b) => new Date(b.completedAt!).getTime() - new Date(a.completedAt!).getTime()),
  [todos]);
  /** 手动归档（未启用）的任务 */
  const inactiveArchivedTodos = useMemo(() => todos.filter(t => !t.isActive && !t.completedAt), [todos]);
  const [expandCompleted, setExpandCompleted] = useState(false);
  /** 离场的愿望（已实现 / 已收起），进归档区展示 */
  const archivedWishes = useMemo(
    () => wishes.filter(w => !w.parentId && w.status !== 'active')
      .sort((a, b) => new Date(b.fulfilledAt ?? b.archivedAt ?? b.createdAt).getTime()
                    - new Date(a.fulfilledAt ?? a.archivedAt ?? a.createdAt).getTime()),
    [wishes],
  );

  // ── §4.6 交互协议状态 ──
  //   menuTodoId      长按菜单的目标任务：单个 ActionSheet 按 id 寻址，所有卡共用
  //   pendingDeleteId 待删除任务：单个 ConfirmDialog 二段确认，
  //                   替代旧"3 秒内再点一次"机制（confirmDeleteId/Timer 已整体移除）
  const [menuTodoId, setMenuTodoId] = useState<string | null>(null);
  // 加到日历 / 闹钟（第 29 批）：原生才有；长按菜单按能力显示
  const calendarCaps = useCalendarCapabilities();
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  // 归档也要二次确认（第 22 批 · 用户反馈）：长按菜单里「归档」挨着「编辑」，误点就把任务收走了
  const [pendingArchiveId, setPendingArchiveId] = useState<string | null>(null);
  // 约定待办的「打开这个约定」：直接弹约定面板（第 32 批）。以前只是跳到羁绊页，要自己去找那位的卡——
  // 同伴删了 / 好友解除了就找不到卡，约定既结束不了、待办也归档不了（用户反馈的死循环）
  const [pactModal, setPactModal] = useState<{ partnerId: string; partnerName: string } | null>(null);
  const pactModalIsConfidant = useAppStore(s => !!pactModal && s.confidants.some(c => c.source === 'online' && !c.archivedAt && c.linkedCloudUserId === pactModal.partnerId));
  const pactModalIsFriend = useCloudSocialStore(s => !!pactModal && s.friendships.some(f => f.status === 'linked' && f.otherProfile?.id === pactModal.partnerId));
  const menuTodo = menuTodoId ? todos.find(t => t.id === menuTodoId) : undefined;
  // 同级上下移（第 31 批）：只在今天的清单里、同一层（BIG DEAL / 重要 / 普通）里挪；到头的那个方向不给
  const setTodoOrder = useAppStore(s => s.setTodoOrder);
  const moveItems = (id: string) => {
    const out: Array<{ label: string; icon: JSX.Element; onClick: () => void }> = [];
    if (!activeTodos.some(t => t.id === id)) return out;
    if (canMoveInTier(activeTodos, id, -1)) out.push({ label: copyText('上移'), icon: <MoveUpIcon />, onClick: () => { const u = reorderInTier(activeTodos, id, -1); if (u) void setTodoOrder(u); } });
    if (canMoveInTier(activeTodos, id, 1)) out.push({ label: copyText('下移'), icon: <MoveDownIcon />, onClick: () => { const u = reorderInTier(activeTodos, id, 1); if (u) void setTodoOrder(u); } });
    return out;
  };
  // 对着这条任务开一场逆境试炼（第 38 批 m）：只给今天清单里的；试炼总开关关了就没有
  // 大事件对着的是它的下一步（第 38 批 y）；每件试炼过几场写在卡上
  const trialOn = settings.trialEnabled !== false;
  const activities = useAppStore(s => (trialOn ? s.activities : null));
  const trialTimes = useMemo(() => (activities ? trialCounts(activities) : null), [activities]);
  const focusing = useTrialFocusing();
  const trialItems = (t: Todo) => {
    if (!trialOn || focusing || !activeTodos.some(x => x.id === t.id)) return [];
    const step = t.isBigDeal ? t.steps?.find(s => !s.done) : undefined;
    return [{ label: copyText(step ? '对着下一步开一场试炼' : '对着它开一场试炼'), icon: <HourglassIcon />, onClick: () => openTrialWith(todoTarget(t, step)) }];
  };
  const pendingDeleteTodo = pendingDeleteId ? todos.find(t => t.id === pendingDeleteId) : undefined;
  const pendingArchiveTodo = pendingArchiveId ? todos.find(t => t.id === pendingArchiveId) : undefined;

  /** 「+」：任务那面加任务，愿望那面加愿望（用户口径：切换后添加按钮也要跟着变） */
  const openAdd = () => {
    triggerNavFeedback();
    if (isWishPane) { setWishAddOpen(true); return; }
    setEditId(null);
    setFormOpen(true);
  };
  const openEdit = (id: string) => { setEditId(id); setFormOpen(true); };

  /** BIG DEAL 二级面板（聚合卡点击落点） */
  const [dealPanelId, setDealPanelId] = useState<string | null>(null);
  /** 抽签仪式面板 */
  const [fateOpen, setFateOpen] = useState(false);
  // 委托板（第 6 轮）：解锁后与抽签并排；周一后第一次进任务页顺手刷新
  const [questOpen, setQuestOpen] = useState(false);
  const questBoard = useQuestBoard();
  const refreshQuests = useAppStore((s) => s.refreshQuests);
  const shown = usePageLive();
  useEffect(() => { if (shown && questBoard.unlocked) void refreshQuests(); }, [shown, questBoard.unlocked, refreshQuests]);
  // 约定 / 作战还在进行中吗（删掉已完成的那条会被对账重新建出来，只有结束了的才给删）；没拉到时当作还在进行
  const pacts = useCloudSocialStore(s => s.pacts);
  const pactsLoaded = useCloudSocialStore(s => s.pactsLoaded);
  const orgViews = useCloudSocialStore(s => s.orgs);
  const orgsLoaded = useCloudSocialStore(s => s.orgsLoaded);
  const linkLive = (t: Todo): boolean => {
    if (t.pact) {
      if (!pactsLoaded) return true;
      const pact = pacts.find(x => x.id === t.pact!.id);
      return !!pact && isPactLive(pact);
    }
    if (t.orgOp) {
      const v = orgViews.find(x => x.org.id === t.orgOp!.orgId);
      const op = v?.ops?.find(x => x.id === t.orgOp!.opId);
      // 组织还没拉到 / 作战还没拉到：当作还在进行；组织拉到了、这个组织已经不在了：当作结束
      if (!v) return !orgsLoaded;
      if (!v.ops) return true;
      return !!op && opProgress(v, op).status === 'active';
    }
    return false;
  };
  /** 作战已经达成：那一条的完成不能再撤（服务器上的打卡已经定下来了） */
  const opAchieved = (t: Todo): boolean => {
    if (!t.orgOp) return false;
    const v = orgViews.find(x => x.org.id === t.orgOp!.orgId);
    const op = v?.ops?.find(x => x.id === t.orgOp!.opId);
    return !!v && !!op && opProgress(v, op).status === 'achieved';
  };
  const openLinked = (t: Todo) => {
    if (t.orgOp) {
      useCloudSocialStore.getState().setHideoutOrgId(t.orgOp.orgId);
      goBondView('orgs');
      useCloudSocialStore.getState().setHideoutSection('ops');
    } else if (t.pact) {
      setPactModal({ partnerId: t.pact.partnerId, partnerName: t.pact.partnerName || copyText('好友') });
      // 冷启动还没拉过约定：顺手拉一次，面板拿到最新状态（结束了的会显示「已经结束」）
      if (!useCloudSocialStore.getState().pactsLoaded) void import('@/services/social').then(m => m.loadSocial({ force: true })).catch(() => { /* 面板照样能开 */ });
    } else {
      useAppStore.getState().setCurrentPage('cooperation');
    }
  };

  // ── 列表：今天的、日期没到的、收起来的、做完的，都是同一种任务条，点一下（或长按）弹出能做的事 ──
  const { nextId } = useToday(), steps = useStepsToday(), { tick, cheer } = useTick();
  const names = settings.attributeNames;
  /** 第二行：别的属性加成、每日 / 长期 / 几次、星期、试炼过几场 */
  const notesOf = (td: Todo, resting = false) => [
    ...(td.extraBoosts ?? []).map((b) => `${names[b.attribute] ?? b.attribute} +${b.points}`),
    td.frequency === 'count' && td.isLongTerm ? t('quest.long') : td.repeatDaily ? t('quest.daily') : '',
    resting && td.frequency === 'count' ? t('quest.times', { n: td.targetCount || 1 }) : resting && td.stepGoal ? t('quest.steps', { n: commas(td.stepGoal) }) : '',
    (td.weekdays ?? []).map((d) => copyText(weekdayLabels[d])).join(' '),
    !resting && trialTimes?.get(td.id) ? <span data-testid="todo-trials">{t('quest.tried', { n: trialTimes.get(td.id)! })}</span> : '',
  ].filter(Boolean);
  const again = (td: Todo) => addTodo({
    title: td.title, attribute: td.attribute, points: td.points, extraBoosts: td.extraBoosts, frequency: td.frequency, repeatDaily: td.repeatDaily,
    isLongTerm: td.isLongTerm, targetCount: td.targetCount, stepGoal: td.stepGoal, weekdays: td.weekdays, important: td.important, isActive: true,
  });
  const revive = (td: Todo) => updateTodo(td.id, { isActive: true, archivedAt: undefined });

  /** 是不是今天做完的。长期任务的进度是累计的、做满了一直是满的：要看完成那天 */
  const doneToday = (td: Todo) => progressOf(td.id).isComplete && (!td.isLongTerm || (!!td.completedAt && toLocalDateKey(new Date(td.completedAt)) === todayDateKey));

  /** 菜单里有什么。约定 / 作战的待办跟着约定 / 作战走，不能手动归档，结束了才给删 */
  const menuOf = (td: Todo): ActionSheetAction[] => {
    const linked = isLinkedTodo(td), gone = !(linked && linkLive(td));
    const drop: ActionSheetAction[] = gone ? [{ label: copyText('删除'), icon: <TrashIcon />, tone: 'danger', onClick: () => setPendingDeleteId(td.id) }] : [];
    if (!td.isActive && td.completedAt) {
      // 当天的「恢复」就是撤销：连点数、历史记录、打卡一起退回；作战已经达成的那条不能再撤
      return [
        ...(doneToday(td)
          ? opAchieved(td) ? [] : [{ label: copyText('撤销今日完成（同时回退点数和记录）'), icon: <RestoreIcon />, onClick: () => void undoTodayTodoCompletion(td.id) }]
          : [{ label: copyText('按此配置新建任务'), icon: <AgainIcon />, onClick: () => void again(td) }]),
        ...drop,
      ];
    }
    if (!td.isActive) {
      return [
        ...(linked ? [] : [
          { label: copyText('恢复（重置为未完成）'), icon: <RestoreIcon />, onClick: () => void revive(td) },
          { label: copyText('编辑'), icon: <EditIcon />, onClick: () => openEdit(td.id) },
        ]),
        ...drop,
      ];
    }
    return [
      { label: copyText(linked ? '编辑（属性 / 分值）' : '编辑'), icon: <EditIcon />, onClick: () => openEdit(td.id) },
      ...trialItems(td),
      ...moveItems(td.id),
      ...(linked
        // 给一个去约定 / 作战那边的入口
        ? [{ label: copyText(td.orgOp ? (td.orgOp.kind === 'big' ? '打开这场作战' : '打开这个目标') : '打开这个约定'), icon: <ArchiveIcon />, onClick: () => openLinked(td) }]
        : [
          // 加到日历 / 闹钟（第 29 批）：拉起系统日历的新建页 / 系统时钟；只有带截止日的任务才有，闹钟还要有时刻且只有安卓
          ...(calendarCaps.calendar && td.deadline ? [{ label: copyText('加到日历'), icon: <CalendarIcon />, onClick: () => { void addTodoToCalendar(td); } }] : []),
          ...(calendarCaps.alarm && td.deadline && td.deadlineTime ? [{ label: copyText('加到闹钟'), icon: <CalendarIcon />, onClick: () => { void addTodoAlarm(td); } }] : []),
          { label: copyText('归档'), icon: <ArchiveIcon />, onClick: () => setPendingArchiveId(td.id) },
          ...drop,
        ]),
    ];
  };
  const rowOf = (td: Todo, i: number, extra: Partial<QuestRowProps>) => {
    const open = menuOf(td).length ? () => setMenuTodoId(td.id) : undefined;
    return <QuestRow key={td.id} i={i} attr={td.attribute} name={names[td.attribute]} points={td.points} title={td.title} star={td.important} onTap={open} onHold={open} {...extra} />;
  };
  const kept = completedArchivedTodos.length + inactiveArchivedTodos.length + pendingDateTodos.length;
  const shownDone = expandCompleted ? completedArchivedTodos : completedArchivedTodos.slice(0, 5);
  // 标题跟着外壳走：素的收在白卡片里，蓝的大标题直接写在页面上
  const boxed = useShellChannel() === 'neutral';
  const shell = boxed ? 'overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900' : 'relative';
  const inner = boxed ? 'px-3 pb-3' : '';

  return (
    // 子视图化：页级 motion 容器（opacity 进出场）移交宿主 Actions 的 tabpanel 包装层，
    // 自身退化为纯 div——若保留 exit 会拖长宿主 AnimatePresence mode="wait" 的 180ms 切换预算
    <div className="space-y-6 pb-28">
      {/* ── 目标区：本周目标 / 倒计时 ───────────────────── */}
      <GoalDeck
        settings={settings}
        attributes={attributes}
        weeklyGoals={weeklyGoals}
        saveWeeklyGoal={saveWeeklyGoal}
        deleteWeeklyGoal={deleteWeeklyGoal}
        completeWeeklyGoal={completeWeeklyGoal}
        getWeeklyGoalProgress={getWeeklyGoalProgress}
      />

      <div className={`grid grid-cols-1 wide-lg:grid-cols-2 ${boxed ? 'gap-4' : 'gap-8'}`}>
        <section className={shell} aria-label={isWishPane ? '愿望' : '今日任务'}>
          <PaneHead title={isWishPane ? copyText('愿望') : copyText('今日任务')} count={isWishPane ? t('quest.count', { n: activeWishCount }) : t('quest.items', { n: activeTodos.length })} onSwap={togglePane} swapLabel={paneLabel} />
          <div className={inner}>
            {/* 两面切换：旧的先退场再进新的，不然两份列表会在同一帧里叠着算高度 */}
            <AnimatePresence mode="wait" initial={false}>
              {isWishPane ? (
                <motion.div key="wish" initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -18 }} transition={{ duration: 0.2, ease: [0.2, 0, 0.1, 1] }}>
                  <WishBoard onAdd={openAdd} />
                </motion.div>
              ) : (
                <motion.div key="todo" initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -18 }} transition={{ duration: 0.2, ease: [0.2, 0, 0.1, 1] }}>
                  {/* 抽签（TASKS_MERGE_PRD §4.2：不知道先做哪个就抽一件）和委托板（第 6 轮；角标 = 可领取张数，周一刷出新的还没看过时挂红点）。
                      愿望那面不放：抽签抽的是「今天做什么」 */}
                  <QuestEntries>
                    <QuestEntry wide icon={<DrawIcon />} label={t('quest.draw')} onTap={() => setFateOpen(true)} />
                    <QuestEntry icon={<BoardIcon />} label={t('quest.board')} count={questBoard.claimable} dot={questBoard.unseen} onTap={() => setQuestOpen(true)}
                      aria={questBoard.claimable ? t('quest.board.ready', { n: questBoard.claimable }) : questBoard.unseen ? t('quest.board.new') : t('quest.board.plain')} />
                  </QuestEntries>
                  <QuestList own slots={3}>
                    {activeTodos.length === 0 && <QuestEmpty text={t('quest.none')} action={t('quest.none.add')} onTap={openAdd} />}
                    {activeTodos.map((td, i) => {
                      // 大事是聚合卡：进度从子步算，点开二级面板，⋯ 走同一份菜单
                      if (td.isBigDeal) return <BigDealHomeCard key={td.id} todo={td} onOpen={() => setDealPanelId(td.id)} onMenu={() => setMenuTodoId(td.id)} trials={trialTimes?.get(td.id)} />;
                      const p = progressOf(td.id);
                      return <SwipeTodo key={td.id} todo={td} done={p.isComplete} onDone={() => void tick(td)} onMore={() => setMenuTodoId(td.id)}>{rowOf(td, i, {
                        state: p.isComplete ? 'done' : td.id === nextId ? 'next' : 'open', count: p.count, target: p.target, ...stepLook(td, p, steps), drawn: td.fateDrawnDate === todayDateKey, notes: notesOf(td), onCheck: () => void tick(td),
                        tags: <><TrialLiveTag todoId={td.id} /><PactTodoTag todo={td} /><OrgOpTodoTag todo={td} /><DeadlineTag todo={td} done={p.isComplete} /></>,
                      })}</SwipeTodo>;
                    })}
                  </QuestList>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </section>

        <section className={shell} aria-label="已归档">
          <PaneHead title={copyText('已归档')} count={t('quest.items', { n: kept })} />
          <div className={inner}>
            <QuestList own>
              {kept + archivedWishes.length === 0 && <QuestEmpty text={t('quest.kept.none')} />}
              {pendingDateTodos.length > 0 && <QuestCap key="wait">{t('quest.wait')}</QuestCap>}
              {pendingDateTodos.map((td, i) => rowOf(td, i, { state: 'off', notes: notesOf(td, true), lead: td.startDate ? t('quest.from', { date: dayText(new Date(`${td.startDate}T00:00:00`)) }) : undefined }))}
              {inactiveArchivedTodos.length > 0 && <QuestCap key="off">{t('quest.off')}</QuestCap>}
              {inactiveArchivedTodos.map((td, i) => rowOf(td, i, {
                state: 'off', notes: notesOf(td, true), lead: (td.archivedAt && getTodoDateLabel(new Date(td.archivedAt))) || undefined,
                side: isLinkedTodo(td) ? undefined : <QuestAct label="恢复" onClick={() => void revive(td)}><RestoreIcon /></QuestAct>,
              }))}
              {completedArchivedTodos.length > 0 && <QuestCap key="done">{t('quest.done')}</QuestCap>}
              {shownDone.map((td, i) => {
                const today = doneToday(td);
                return rowOf(td, i, {
                  state: 'done', notes: notesOf(td, true), lead: today ? t('quest.done.today') : td.completedAt ? t('quest.done.at', { date: dayText(new Date(td.completedAt)) }) : undefined,
                  // 「这条当年是一件大事」和「这是普通待办」要一眼分得出（PRD_V2.6 §2.3）
                  tags: <>{td.isBigDeal && <TagShell tone="plain" seed={9}>BIG DEAL</TagShell>}{td.wishId && <TagShell tone="plain" seed={11}>{t('quest.wish')}</TagShell>}</>,
                  side: today
                    ? opAchieved(td) ? undefined : <QuestAct label="撤销今日完成（同时回退点数和记录）" onClick={() => void undoTodayTodoCompletion(td.id)}><RestoreIcon /></QuestAct>
                    : <QuestAct label="按此配置新建任务" onClick={() => void again(td)}><AgainIcon /></QuestAct>,
                });
              })}
              {completedArchivedTodos.length > 5 && <QuestCap key="more" open={expandCompleted} onTap={() => setExpandCompleted((v) => !v)}>{expandCompleted ? t('quest.less') : t('quest.more', { n: completedArchivedTodos.length })}</QuestCap>}
              {/* 离场的愿望（PRD_V2.6 §1.4）。已实现看 fulfilledAt，不看 status：archivedAt 只说明「离场」，分不出达成还是放弃。
                  收起的能恢复；实现了的不给回头路 */}
              {archivedWishes.length > 0 && <QuestCap key="wish">{t('quest.wish')}</QuestCap>}
              {archivedWishes.map((w, i) => (
                <QuestRow key={w.id} i={i} name={t('quest.wish')} glyph={<QuestStar />} title={w.title} state="off"
                  lead={w.fulfilledAt ? `${t('quest.wish.won')} · ${dayText(new Date(w.fulfilledAt))}` : t('quest.wish.kept')}
                  side={w.fulfilledAt ? undefined : <QuestAct label="恢复" onClick={() => void setWishStatus(w.id, 'active')}><RestoreIcon /></QuestAct>} />
              ))}
            </QuestList>
          </div>
        </section>
      </div>

      <AddFab label={isWishPane ? '添加愿望' : '添加任务'} word={t(isWishPane ? 'quest.add.wish' : 'quest.add')} onTap={openAdd} />

      {cheer}
      <TaskSheet open={formOpen} todoId={editId} onClose={() => setFormOpen(false)} />
      <WishAddSheet open={wishAddOpen} onClose={() => setWishAddOpen(false)} />

      {/* BIG DEAL 二级面板（聚合卡统一落点） */}
      <BigDealPanel todoId={dealPanelId} onClose={() => setDealPanelId(null)} />

      {/* 抽签仪式 */}
      <FateDrawSheet open={fateOpen} onClose={() => setFateOpen(false)} />
      <QuestBoardSheet open={questOpen} onClose={() => setQuestOpen(false)} />
      {pactModal && (
        <PactPanelModal
          open
          onClose={() => setPactModal(null)}
          partnerId={pactModal.partnerId}
          partnerName={pactModal.partnerName}
          isConfidant={pactModalIsConfidant}
          canPropose={pactModalIsFriend}
        />
      )}

      {/* ── §4.6 长按上下文菜单：全页单实例，按 menuTodoId 寻址目标任务。
          关闭后 SheetModal 的 AnimatePresence 会用上一帧的子树播 exit，
          所以 menuTodo 为空时传空 actions 也不会让退场内容闪空 ── */}
      <ActionSheet
        isOpen={!!menuTodo}
        onClose={() => setMenuTodoId(null)}
        title={menuTodo?.title}
        actions={menuTodo ? menuOf(menuTodo) : []}
      />

      {/* ── 删除协议：所有删除入口（长按菜单 + 归档区快捷钮）汇于此单实例确认 ── */}
      <ConfirmDialog
        isOpen={!!pendingDeleteTodo}
        tone="danger"
        title="删除任务"
        description={pendingDeleteTodo ? `任务「${pendingDeleteTodo.title}」将被永久删除，无法撤销。` : undefined}
        confirmText="删除"
        onConfirm={() => {
          if (pendingDeleteTodo) deleteTodo(pendingDeleteTodo.id);
          setPendingDeleteId(null);
        }}
        onCancel={() => setPendingDeleteId(null)}
      />

      {/* ── 归档确认（第 22 批）：归档 = 不启用，不算完成、不发点数；归档区里随时能恢复 ── */}
      <ConfirmDialog
        isOpen={!!pendingArchiveTodo}
        tone="warning"
        title="归档这条任务？"
        description={pendingArchiveTodo ? `「${pendingArchiveTodo.title}」会从今日任务里收起：不算完成、不发点数。在归档区里随时可以恢复。` : undefined}
        confirmText="归档"
        onConfirm={() => {
          if (pendingArchiveTodo) void updateTodo(pendingArchiveTodo.id, { isActive: false });
          setPendingArchiveId(null);
        }}
        onCancel={() => setPendingArchiveId(null)}
      />
    </div>
  );
};
