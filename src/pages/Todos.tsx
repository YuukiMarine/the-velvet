import { motion, AnimatePresence } from 'motion/react';
import { useMemo, useRef, useState, useEffect } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { useAppStore, toLocalDateKey } from '@/store';
import { useShallow } from 'zustand/react/shallow';
import { OrgOpTodoTag, PactTodoTag, TagShell } from '@/components/cooperation/PactTag';
import { PactPanelModal } from '@/components/cooperation/PactPanel';
import { useToday } from '@/components/home/TodayList';
import { DeadlineTag } from '@/components/todo/DeadlineTag';
import { PaneHead } from '@/components/todo/PaneHead';
import { QuestAct, QuestCap, QuestEmpty, QuestEntries, QuestEntry, QuestList, QuestRow, QuestStar, type QuestRowProps } from '@/components/todo/QuestRow';
import { WishBoard, useWishPane, wishSkinFor } from '@/components/wish/WishBoard';
import { BufferedTextInput } from '@/components/ui/BufferedTextInput';
import { minimalStep } from '@/utils/minimalStep';
import { BigDealPanel } from '@/components/bigdeal/BigDealPanel';
import { BigDealHomeCard } from '@/components/bigdeal/BigDealHomeCard';
import { FateDrawSheet } from '@/components/fate/FateDrawSheet';
import { QuestBoardSheet, useQuestBoard } from '@/components/quests/QuestBoardSheet';
import { useFabDodge } from '@/ui/useFabDodge';
import { AttributeId, Todo, TodoFrequency } from '@/types';
import { useCloudSocialStore } from '@/store/cloudSocial';
import { isPactLive } from '@/utils/pactLogic';
import { opProgress } from '@/utils/orgOps';
import { goBondView } from '@/components/org/BondTitle';
import { triggerSuccessFeedback, triggerNavFeedback } from '@/utils/feedback';
import { TAP } from '@/utils/motion';
import { GoalDeck } from '@/components/weeklyGoal/GoalDeck';
// ── 行动域统一基元（UI_AUDIT_V2.5.md §3.2 + §4.6 交互协议）──
import { Toggle } from '@/components/Toggle';
import { Stepper } from '@/components/Stepper';
import { ActionSheet, type ActionSheetAction } from '@/components/ActionSheet';
import { useCalendarCapabilities, addTodoToCalendar, addTodoAlarm, maybeAutoCalendar } from '@/utils/nativeCalendar';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SheetModal } from '@/components/SheetModal';
import { AgainIcon, ArchiveIcon, BoardIcon, CalendarIcon, DrawIcon, EditIcon, HourglassIcon, MoveDownIcon, MoveUpIcon, RestoreIcon, TrashIcon } from '@/components/icons';
import { TrialLiveTag } from '@/components/trial/TrialStrip';
import { openTrialWith, useTrialFocusing } from '@/utils/trialRun';
import { todoTarget } from '@/utils/trial';
import { trialCounts } from '@/utils/trialReport';
import { canMoveInTier, compareTodos, reorderInTier } from '@/utils/todoOrder';
import { useUiChannel } from '@/ui/useUiChannel';
import { P4Sparkle } from '@/ui/p4Kit';
import { SlantButton } from '@/components/p3r/kit';
import { roughQuad, P5StarFab } from '@/components/p5r/kit';
import { copyTable, copyText, t } from '@/i18n/core';
import { AltButton, CheckRow, Chips, Field, SheetActions } from '@/ui/dialog/parts';
import { extractScheduleFromImage, type ScheduleIntakeItem } from '@/utils/visionIntake';
import { readAsDataUrl, downscaleDataUrl } from '@/utils/imageCrop';
import { getVisionAIConfig } from '@/utils/aiClient';

const weekdayLabels = copyTable(['周日', '周一', '周二', '周三', '周四', '周五', '周六']);
const dayText = (d: Date) => d.toLocaleDateString('zh-CN', { ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }), month: 'long', day: 'numeric' });

/** 跟着「一起进步」约定或组织作战走的待办：标题、日期、归档 / 删除都由约定 / 作战决定（第 8 轮顺带修） */
const isLinkedTodo = (t: Pick<import('@/types').Todo, 'pact' | 'orgOp'>): boolean => !!t.pact || !!t.orgOp;

const ATTR_IDS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];

/** 红频道愿望那面垫的旧纸（愿望板是照着纸面画的） */
const PaperSheet = ({ seed }: { seed: number }) => (
  <>
    <span aria-hidden className="pointer-events-none absolute inset-0" style={{ transform: 'translate(4px,5px)', background: '#000000', clipPath: roughQuad(seed, 8), zIndex: -1 }} />
    <span aria-hidden className="pointer-events-none absolute inset-0" style={{ background: '#050505', clipPath: roughQuad(seed + 1, 7), zIndex: -1 }} />
    <span aria-hidden className="pointer-events-none absolute inset-[3px]" style={{ background: 'var(--p5-paper, #f0e9df)', clipPath: roughQuad(seed + 2, 5), zIndex: -1 }} />
  </>
);

// 行动页子视图（任务）：页头/页级转场由宿主 Actions.tsx 承担，本组件只渲染内容
export const TodosView = () => {
  const { todos, settings, attributes, addTodo, updateTodo, deleteTodo, getTodayTodoProgress, getTodoDateLabel, weeklyGoals, saveWeeklyGoal, deleteWeeklyGoal, completeWeeklyGoal, getWeeklyGoalProgress, undoTodayTodoCompletion, addWish, wishes, setWishStatus} = useAppStore(useShallow(s => ({ todos: s.todos, settings: s.settings, attributes: s.attributes, addTodo: s.addTodo, updateTodo: s.updateTodo, deleteTodo: s.deleteTodo, getTodayTodoProgress: s.getTodayTodoProgress, getTodoDateLabel: s.getTodoDateLabel, weeklyGoals: s.weeklyGoals, saveWeeklyGoal: s.saveWeeklyGoal, deleteWeeklyGoal: s.deleteWeeklyGoal, completeWeeklyGoal: s.completeWeeklyGoal, getWeeklyGoalProgress: s.getWeeklyGoalProgress, undoTodayTodoCompletion: s.undoTodayTodoCompletion, addWish: s.addWish, wishes: s.wishes, setWishStatus: s.setWishStatus })));
  const channel = useUiChannel();
  const isP4 = channel === 'p4';
  // P5R：红主题 FAB 换八角红块（p5-menu 稿「+」形制）
  const p5 = channel === 'p5';
  // P3R（蓝主题）形态：设计稿 p3-actions-reference-v3——节直接铺水面底、大斜体节题、浅青空态板
  const p3 = channel === 'p3';
  const [showAdd, setShowAdd] = useState(false);

  // ── 📷 课表/日程照片批量导入（FS3.4-②，走视觉档）────────────────────────────
  // 拍/选一张课表 → 视觉模型解析成 {事项, 星期, 时间} 清单 → 勾选确认 → 批量建任务。
  // 星期条目建为周重复任务（weekdays），无星期信息的建为每日重复。
  const scheduleVision = !!getVisionAIConfig(settings);
  const scheduleFileRef = useRef<HTMLInputElement | null>(null);
  const [scheduleBusy, setScheduleBusy] = useState(false);
  const [scheduleErr, setScheduleErr] = useState<string | null>(null);
  const [scheduleItems, setScheduleItems] = useState<Array<ScheduleIntakeItem & { on: boolean }> | null>(null);
  const [scheduleAttr, setScheduleAttr] = useState<AttributeId>('knowledge');

  const handleScheduleShot = async (f: File) => {
    if (scheduleBusy) return;
    setScheduleBusy(true);
    setScheduleErr(null);
    try {
      const raw = await readAsDataUrl(f);
      const dataUrl = await downscaleDataUrl(raw);
      const items = await extractScheduleFromImage(dataUrl, settings);
      if (!items.length) {
        setScheduleErr('这张图里没读出可导入的条目——换一张更清晰/更正的试试');
      } else {
        setScheduleItems(items.map(it => ({ ...it, on: true })));
        setShowAdd(false);
      }
    } catch (e) {
      setScheduleErr(e instanceof Error ? e.message : '解析失败，稍后再试');
    } finally {
      setScheduleBusy(false);
    }
  };

  const importingRef = useRef(false);
  const importSchedule = async () => {
    // 连点两下会建两遍同样的任务：导入期间忽略后续点击
    if (importingRef.current) return;
    importingRef.current = true;
    try {
      await importScheduleInner();
    } finally {
      importingRef.current = false;
    }
  };
  const importScheduleInner = async () => {
    const sel = (scheduleItems ?? []).filter(i => i.on);
    for (const it of sel) {
      await addTodo({
        title: (it.time ? `${it.time} ${it.title}` : it.title).slice(0, 30),
        attribute: scheduleAttr,
        points: 1,
        frequency: 'single' as TodoFrequency,
        repeatDaily: it.weekdays.length === 0,
        weekdays: it.weekdays,
        isActive: true,
      });
    }
    setScheduleItems(null);
    if (sel.length) triggerSuccessFeedback();
  };
  /**
   * 「今日任务 ⇄ 愿望」（PRD_V2.6 §1.1，位置修正：在**行动-任务**里而不是首页）。
   * 切到愿望后：抽签入口与任务列表让位给 WishBoard，右下 FAB 同步变成「添加愿望」。
   */
  const { isWishPane, togglePane, paneLabel, activeWishCount } = useWishPane();
  const wishSkin = wishSkinFor(p5 ? 'p5' : isP4 ? 'p4' : p3 ? 'p3' : 'neutral');
  const [wishAddOpen, setWishAddOpen] = useState(false);
  const [wishDraft, setWishDraft] = useState('');
  const [editingTodoId, setEditingTodoId] = useState<string | null>(null);
  /** 表单模式（三段式表单第二段）：single/count 映射 frequency；big = BIG DEAL（frequency 恒 single） */
  const emptyForm = {
    title: '',
    mode: 'single' as 'single' | 'count' | 'big',
    attribute: 'knowledge' as AttributeId,
    points: 2,
    extraBoosts: [] as Array<{ attribute: AttributeId; points: number }>,
    targetCount: 1,
    repeatDaily: false,
    isLongTerm: false,
    weekdays: [] as number[],
    isActive: true,
    important: false,
    startDate: '' as string,
    // BIG DEAL 专属
    currentState: '' as string,
    deadline: '' as string,
    /** 截止时刻 'HH:MM'（第 28 批）：只在有截止日时存 */
    deadlineTime: '' as string,
    steps: [] as Array<{ id?: string; title: string; attribute?: AttributeId; done?: boolean; doneAt?: string; source: 'manual' | 'ai' }>,
  };
  const [form, setForm] = useState(emptyForm);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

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

  const resetForm = () => {
    setForm(emptyForm);
    setAiError(null);
    setShowMore(false);
  };

  /** 「+」：任务那面加任务，愿望那面加愿望（用户口径：切换后添加按钮也要跟着变） */
  const openAdd = () => {
    triggerNavFeedback();
    if (isWishPane) { setWishDraft(''); setWishAddOpen(true); return; }
    setEditingTodoId(null);
    resetForm();
    setShowAdd(true);
  };

  /** 统一关闭表单弹窗：SheetModal 的 backdrop/ESC/Android back 与"取消"按钮共用同一条路径 */
  const closeForm = () => {
    setShowAdd(false);
    setEditingTodoId(null);
    resetForm();
  };

  /** 更多设置折叠区（重要/每日/截止日/周几/启用/启用日期）；编辑带非默认值的任务时自动展开 */
  const [showMore, setShowMore] = useState(false);
  /** BIG DEAL 二级面板（聚合卡点击落点） */
  const [dealPanelId, setDealPanelId] = useState<string | null>(null);
  /** 抽签仪式面板 */
  const [fateOpen, setFateOpen] = useState(false);
  // 委托板（第 6 轮）：解锁后与抽签并排；周一后第一次进任务页顺手刷新
  const [questOpen, setQuestOpen] = useState(false);
  const questBoard = useQuestBoard();
  // FAB 让位（第 22 批）：归档区卡片右侧的钮被「+」盖住时，「+」往上滑
  const fabDodge = useFabDodge();
  const refreshQuests = useAppStore((s) => s.refreshQuests);
  useEffect(() => { if (questBoard.unlocked) void refreshQuests(); }, [questBoard.unlocked, refreshQuests]);
  /**
   * 正在编辑的是约定（一起进步）或组织作战的待办：标题、每日重置、截止日、周几、启用日期、是否启用都由约定 / 作战决定，表单里锁住
   * （改了会让约定打不了卡；改了标题「撤销完成」就找不到那条记录——第 8 轮顺带修）。属性、分值、重要照常能改。
   */
  const editingPactTodo = editingTodoId ? todos.find(t => t.id === editingTodoId && isLinkedTodo(t)) : undefined;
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
      setPactModal({ partnerId: t.pact.partnerId, partnerName: t.pact.partnerName || '好友' });
      // 冷启动还没拉过约定：顺手拉一次，面板拿到最新状态（结束了的会显示「已经结束」）
      if (!useCloudSocialStore.getState().pactsLoaded) void import('@/services/social').then(m => m.loadSocial({ force: true })).catch(() => { /* 面板照样能开 */ });
    } else {
      useAppStore.getState().setCurrentPage('cooperation');
    }
  };

  const handleSave = async () => {
    if (!form.title.trim()) return;
    const isBig = form.mode === 'big';
    const pactLocked = !!editingPactTodo;
    const validExtraBoosts = form.extraBoosts
      .filter(b => b.points >= 1)
      .map(b => ({ attribute: b.attribute, points: Math.max(1, Math.min(5, b.points)) }));
    const payload = {
      title: pactLocked ? editingPactTodo!.title : form.title.trim(),
      attribute: form.attribute,
      points: Math.max(1, Math.min(5, form.points)),
      extraBoosts: validExtraBoosts.length > 0 ? validExtraBoosts : undefined,
      frequency: (form.mode === 'count' ? 'count' : 'single') as TodoFrequency,
      targetCount: form.mode === 'count' ? Math.max(1, form.targetCount) : undefined,
      repeatDaily: isBig ? false : pactLocked ? !!editingPactTodo?.repeatDaily : form.repeatDaily,
      isLongTerm: form.mode === 'count' ? form.isLongTerm : false,
      weekdays: isBig ? [] : pactLocked ? (editingPactTodo?.weekdays ?? []) : form.weekdays.sort(),
      isActive: pactLocked ? editingPactTodo!.isActive : form.isActive,
      important: form.important,
      startDate: pactLocked ? editingPactTodo?.startDate : form.startDate || undefined,
      // BIG DEAL：已有子步保留 id/done/doneAt（编辑不清进度），新行补 uuid
      isBigDeal: isBig || undefined,
      currentState: isBig ? form.currentState.trim() || undefined : undefined,
      // 截止日：BIG DEAL 的软时限，或单次 / 计数任务的 DDL（与每日重置互斥，勾了每日重置就不存）；约定待办原样保留
      deadline: pactLocked
        ? editingPactTodo?.deadline
        : (isBig || !form.repeatDaily) && form.deadline ? form.deadline : undefined,
      deadlineTime: pactLocked
        ? editingPactTodo?.deadlineTime
        : (isBig || !form.repeatDaily) && form.deadline && form.deadlineTime ? form.deadlineTime : undefined,
      steps: isBig
        ? form.steps
            .map(s => ({ ...s, title: s.title.trim() }))
            .filter(s => s.title)
            .map(s => ({ id: s.id ?? uuidv4(), title: s.title, attribute: s.attribute, done: s.done, doneAt: s.doneAt, source: s.source }))
        : undefined,
    };

    const prevTodo = editingTodoId ? todos.find(t => t.id === editingTodoId) : null;
    if (editingTodoId) {
      await updateTodo(editingTodoId, payload);
      setEditingTodoId(null);
    } else {
      await addTodo(payload);
    }
    setShowAdd(false);
    resetForm();
    // 第 29 批：设置开着就顺手拉起系统日历（截止日 / 时刻是新的或变了才拉）
    void maybeAutoCalendar(payload, prevTodo ? { title: prevTodo.title, deadline: prevTodo.deadline, deadlineTime: prevTodo.deadlineTime } : null);
  };

  const handleEdit = (todoId: string) => {
    const todo = todos.find(t => t.id === todoId);
    if (!todo) return;
    setEditingTodoId(todoId);
    setForm({
      title: todo.title,
      mode: todo.isBigDeal ? 'big' : todo.frequency === 'count' ? 'count' : 'single',
      attribute: todo.attribute,
      points: todo.points,
      extraBoosts: todo.extraBoosts ? [...todo.extraBoosts] : [],
      targetCount: todo.targetCount || 1,
      repeatDaily: !!todo.repeatDaily,
      isLongTerm: !!todo.isLongTerm,
      weekdays: todo.weekdays || [],
      isActive: todo.isActive,
      important: !!todo.important,
      startDate: todo.startDate || '',
      currentState: todo.currentState || '',
      deadline: todo.deadline || '',
      deadlineTime: todo.deadlineTime || '',
      steps: (todo.steps ?? []).map(s => ({ ...s })),
    });
    setAiError(null);
    setShowMore(!!(todo.important || todo.repeatDaily || (todo.weekdays?.length ?? 0) > 0 || !todo.isActive || todo.startDate || (todo.deadline && !todo.isBigDeal)));
    setShowAdd(true);
  };

  /** BIG DEAL「帮我拆」：复用 decomposeWishAI（伪 Wish 树），失败落一条离线模板步 */
  const runFormAI = async () => {
    const title = form.title.trim();
    if (!title || aiBusy) return;
    setAiBusy(true);
    setAiError(null);
    try {
      const parent = {
        id: 'draft',
        title,
        kind: (form.deadline ? 'pressure' : 'long_term') as 'pressure' | 'long_term',
        currentState: form.currentState.trim() || undefined,
        status: 'active' as const,
        source: 'manual' as const,
        createdAt: new Date(),
      };
      const children = form.steps
        .filter(s => s.title.trim())
        .map((s, i) => ({
          id: s.id ?? `draft-${i}`,
          parentId: 'draft',
          title: s.title.trim(),
          status: (s.done ? 'done' : 'active') as 'done' | 'active',
          source: s.source,
          createdAt: new Date(),
        }));
      const list = await useAppStore.getState().decomposeWishAI(parent, children);
      if (list.length === 0) {
        setAiError('这次没拆出能用的小步。换个说法，或手写一条吧');
      } else {
        setForm(prev => ({ ...prev, steps: [...prev.steps, ...list.map(t => ({ title: t, source: 'ai' as const }))] }));
      }
    } catch {
      // 无 Key / 网络失败 → 离线模板兜底一条
      const fallback = minimalStep(useAppStore.getState().user?.theme, title);
      setForm(prev => ({ ...prev, steps: [...prev.steps, { title: fallback, source: 'manual' as const }] }));
      setAiError('AI 未接通，先放了一条离线拆步——可改可删');
    } finally {
      setAiBusy(false);
    }
  };

  const toggleWeekday = (day: number) => {
    setForm(prev => {
      const exists = prev.weekdays.includes(day);
      const updated = exists ? prev.weekdays.filter(d => d !== day) : [...prev.weekdays, day];
      return { ...prev, weekdays: updated };
    });
  };

  // ── 列表：今天的、日期没到的、收起来的、做完的，都是同一种任务条，点一下（或长按）弹出能做的事 ──
  const { nextId } = useToday();
  const names = settings.attributeNames;
  /** 第二行：别的属性加成、每日 / 长期 / 几次、星期、试炼过几场 */
  const notesOf = (td: Todo, resting = false) => [
    ...(td.extraBoosts ?? []).map((b) => `${names[b.attribute] ?? b.attribute} +${b.points}`),
    td.frequency === 'count' && td.isLongTerm ? t('quest.long') : td.repeatDaily ? t('quest.daily') : '',
    resting && td.frequency === 'count' ? t('quest.times', { n: td.targetCount || 1 }) : '',
    (td.weekdays ?? []).map((d) => copyText(weekdayLabels[d])).join(' '),
    !resting && trialTimes?.get(td.id) ? <span data-testid="todo-trials">{t('quest.tried', { n: trialTimes.get(td.id)! })}</span> : '',
  ].filter(Boolean);
  const again = (td: Todo) => addTodo({
    title: td.title, attribute: td.attribute, points: td.points, extraBoosts: td.extraBoosts, frequency: td.frequency, repeatDaily: td.repeatDaily,
    isLongTerm: td.isLongTerm, targetCount: td.targetCount, weekdays: td.weekdays, important: td.important, isActive: true,
  });
  const revive = (td: Todo) => updateTodo(td.id, { isActive: true, archivedAt: undefined });

  /** 菜单里有什么。约定 / 作战的待办跟着约定 / 作战走，不能手动归档，结束了才给删 */
  const menuOf = (td: Todo): ActionSheetAction[] => {
    const linked = isLinkedTodo(td), gone = !(linked && linkLive(td));
    const drop: ActionSheetAction[] = gone ? [{ label: copyText('删除'), icon: <TrashIcon />, tone: 'danger', onClick: () => setPendingDeleteId(td.id) }] : [];
    if (!td.isActive && td.completedAt) {
      // 当天的「恢复」就是撤销：连点数、历史记录、打卡一起退回；作战已经达成的那条不能再撤
      return [
        ...(progressOf(td.id).isComplete
          ? opAchieved(td) ? [] : [{ label: copyText('撤销今天的完成（点数和记录一起退回）'), icon: <RestoreIcon />, onClick: () => void undoTodayTodoCompletion(td.id) }]
          : [{ label: copyText('照这样再建一条'), icon: <AgainIcon />, onClick: () => void again(td) }]),
        ...drop,
      ];
    }
    if (!td.isActive) {
      return [
        ...(linked ? [] : [
          { label: copyText('恢复（重新开始算）'), icon: <RestoreIcon />, onClick: () => void revive(td) },
          { label: copyText('编辑'), icon: <EditIcon />, onClick: () => handleEdit(td.id) },
        ]),
        ...drop,
      ];
    }
    return [
      { label: copyText(linked ? '编辑（属性 / 分值）' : '编辑'), icon: <EditIcon />, onClick: () => handleEdit(td.id) },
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
  const shell = channel === 'neutral' ? 'overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900' : 'relative';
  const inner = channel === 'neutral' ? 'px-3 pb-3' : '';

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

      <div className={`grid grid-cols-1 wide-lg:grid-cols-2 ${channel === 'neutral' ? 'gap-4' : 'gap-8'}`}>
        <section className={shell} aria-label={isWishPane ? '愿望' : '今日任务'}>
          <PaneHead title={isWishPane ? copyText('愿望') : copyText('今日任务')} count={isWishPane ? t('quest.count', { n: activeWishCount }) : t('quest.items', { n: activeTodos.length })} onSwap={togglePane} swapLabel={paneLabel} />
          <div className={inner}>
            {/* 两面切换：旧的先退场再进新的，不然两份列表会在同一帧里叠着算高度 */}
            <AnimatePresence mode="wait" initial={false}>
              {isWishPane ? (
                <motion.div key="wish" className={p5 ? 'relative px-3 pb-3 pt-4' : ''} initial={{ opacity: 0, x: 18 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -18 }} transition={{ duration: 0.2, ease: [0.2, 0, 0.1, 1] }}>
                  {p5 && <PaperSheet seed={371} />}
                  <WishBoard skin={wishSkin} />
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
                  <QuestList ghost={t('quest.plan')} slots={3}>
                    {activeTodos.length === 0 && <QuestEmpty text={t('quest.none')} action={t('quest.none.add')} onTap={openAdd} />}
                    {activeTodos.map((td, i) => {
                      // 大事是聚合卡：进度从子步算，点开二级面板，⋯ 走同一份菜单
                      if (td.isBigDeal) return <BigDealHomeCard key={td.id} todo={td} onOpen={() => setDealPanelId(td.id)} onMenu={() => setMenuTodoId(td.id)} trials={trialTimes?.get(td.id)} />;
                      const p = progressOf(td.id);
                      return rowOf(td, i, {
                        state: p.isComplete ? 'done' : td.id === nextId ? 'next' : 'open', count: p.count, target: p.target, drawn: td.fateDrawnDate === todayDateKey, notes: notesOf(td),
                        tags: <><TrialLiveTag todoId={td.id} /><PactTodoTag todo={td} /><OrgOpTodoTag todo={td} /><DeadlineTag todo={td} done={p.isComplete} /></>,
                      });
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
            <QuestList ghost={t('quest.kept')}>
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
                const today = progressOf(td.id).isComplete;
                return rowOf(td, i, {
                  state: 'done', notes: notesOf(td, true), lead: today ? t('quest.done.today') : td.completedAt ? t('quest.done.at', { date: dayText(new Date(td.completedAt)) }) : undefined,
                  // 「这条当年是一件大事」和「这是普通待办」要一眼分得出（PRD_V2.6 §2.3）
                  tags: <>{td.isBigDeal && <TagShell tone="plain" seed={9}>BIG DEAL</TagShell>}{td.wishId && <TagShell tone="plain" seed={11}>{t('quest.wish')}</TagShell>}</>,
                  side: today
                    ? opAchieved(td) ? undefined : <QuestAct label="撤销今日完成（同时回退点数和记录）" onClick={() => void undoTodayTodoCompletion(td.id)}><RestoreIcon /></QuestAct>
                    : <QuestAct label="照这样再建一条" onClick={() => void again(td)}><AgainIcon /></QuestAct>,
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

      {/* 添加任务 FAB：替代原页头「+ 添加任务」按钮。
          与记录子页 FAB 同制式（fixed bottom-24 right-5 z-40 w-14 h-14 圆形 bg-primary），
          子页切换时两枚 FAB 静止视觉完全一致、不跳变 */}
      {p3 ? (
        /* P3R：右下蓝色斜切「接入」（设计稿 CTA 形态） */
        <div ref={fabDodge.ref} style={fabDodge.style} className="fixed bottom-[calc(6rem+var(--trial-strip-h,0px))] right-5 z-40 wide:bottom-[calc(2rem+var(--trial-float-h,0px))] wide:right-8">
          <SlantButton
            tone="primary"
            ariaLabel={isWishPane ? '添加愿望' : '添加任务'}
            className="text-[20px]"
            style={{ paddingTop: 14, paddingBottom: 14, paddingLeft: 34, paddingRight: 34, boxShadow: '0 14px 28px rgba(var(--p3r-blue-rgb,27,87,255),0.32)' }}
            onClick={openAdd}
          >
            {isWishPane ? '许愿' : '接入'}
          </SlantButton>
        </div>
      ) : (
        /* 让位壳（第 22 批）：fixed 定位放外壳上，motion.button 自己管 transform 不受影响 */
        <div ref={fabDodge.ref} style={fabDodge.style} className="fixed bottom-[calc(6rem+var(--trial-strip-h,0px))] right-5 wide:bottom-[calc(2rem+var(--trial-float-h,0px))] wide:right-8 z-40">
        <motion.button
          whileTap={TAP}
          onClick={openAdd}
          aria-label={isWishPane ? '添加愿望' : '添加任务'}
          className={`relative flex items-center justify-center cursor-pointer ${
            isP4
              ? 'h-16 w-16 text-white' // p4-redraw：蓝色四角星 FAB（星形本体当按钮面）
              : p5
                ? 'h-16 w-16 text-white' // p5-redraw：纸边黑影红五角星
                : 'w-14 h-14 rounded-full bg-primary text-white shadow-lg shadow-primary/30'
          }`}
        >
          {isP4 && (
            <P4Sparkle
              size={64}
              color="var(--ui-accent)"
              className="absolute inset-0"
              style={{ filter: 'drop-shadow(0 3px 0 rgba(19,19,19,0.3))' }}
            />
          )}
          {p5 && <P5StarFab seed={11} />}
          {/* 白色加号（与记录子页 FAB 的 PlusIcon 同款笔画） */}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={isP4 || p5 ? 2.6 : 2} className={`relative ${isP4 ? 'w-5 h-5' : 'w-6 h-6'}`} aria-hidden="true">
            <path d="M12 4.5v15m7.5-7.5h-15" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </motion.button>
        </div>
      )}

      {/* 添加/编辑任务：SheetModal 底部抽屉——自带 backdrop 点关/ESC/Android back
          （修审计"遮罩不可点关、无返回键处理"问题），exit 动画由其内部 AnimatePresence 承担 */}
      {/* 添加愿望（FAB 在愿望面下的目的地）。刻意只要一个标题——
          愿望是"远处的灯"，此刻多填字段只会让人写不出来；细节等它真的动起来再补。 */}
      <SheetModal
        isOpen={wishAddOpen}
        onClose={() => setWishAddOpen(false)}
        title="记下一个愿望"
        footer={
          <SheetActions
            ok="记下"
            disabled={!wishDraft.trim()}
            onOk={async () => {
              const t = wishDraft.trim();
              if (!t) return;
              await addWish({ title: t, source: 'manual' });
              setWishDraft('');
              setWishAddOpen(false);
              triggerSuccessFeedback();
            }}
          />
        }
      >
        <div className="space-y-2">
          <p className="text-xs leading-relaxed text-gray-500 dark:text-gray-400">
            它不会出现在今日任务里。记录时把事挂上去，你就能看见自己在靠近它。
          </p>
          <BufferedTextInput
            value={wishDraft}
            onCommit={setWishDraft}
            debounceMs={150}
            placeholder="想实现的事…"
            aria-label="愿望标题"
            className="w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-primary dark:border-gray-600 dark:bg-gray-700 dark:text-white"
          />
        </div>
      </SheetModal>

      {/* ── 课表导入确认（FS3.4-②）：读出的条目逐条勾选，统一归入一个属性 ── */}
      <SheetModal
        isOpen={!!scheduleItems}
        onClose={() => setScheduleItems(null)}
        position="bottom"
        title="课表导入 · 确认"
        footer={
          <SheetActions
            ok={`导入 ${(scheduleItems ?? []).filter(i => i.on).length} 项`}
            disabled={!(scheduleItems ?? []).some(i => i.on)}
            onOk={() => void importSchedule()}
            onCancel={() => setScheduleItems(null)}
          />
        }
      >
        <div className="space-y-4">
          <p className="text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
            带星期的条目会建成<b>按周重复</b>的任务，没有星期信息的建成<b>每日</b>任务；点数默认 +1，导入后可逐条编辑。
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-gray-500 dark:text-gray-400">统一归入：</span>
            {(['knowledge', 'guts', 'dexterity', 'kindness', 'charm'] as AttributeId[]).map(id => (
              <button
                key={id}
                type="button"
                onClick={() => setScheduleAttr(id)}
                className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                  scheduleAttr === id ? 'bg-primary text-white' : 'bg-gray-100 text-gray-500 dark:bg-gray-800 dark:text-gray-400'
                }`}
              >
                {settings.attributeNames[id]}
              </button>
            ))}
          </div>
          <div className="max-h-[46vh] space-y-2 overflow-y-auto">
            {(scheduleItems ?? []).map((it, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setScheduleItems(rows => rows ? rows.map((r, j) => (j === i ? { ...r, on: !r.on } : r)) : rows)}
                className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left ${
                  it.on ? 'border-primary/60 bg-primary/5 dark:bg-primary/10' : 'border-gray-200 opacity-55 dark:border-gray-700'
                }`}
              >
                <span aria-hidden className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-black ${it.on ? 'bg-primary text-white' : 'bg-gray-200 text-transparent dark:bg-gray-700'}`}>✓</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-gray-800 dark:text-gray-100">{it.title}</span>
                  <span className="mt-0.5 block text-[11px] text-gray-400 dark:text-gray-500">
                    {it.weekdays.length ? it.weekdays.map(d => weekdayLabels[d]).join(' ') : '每日'}
                    {it.time ? ` · ${it.time}` : ''}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </SheetModal>

      <SheetModal
        isOpen={showAdd}
        onClose={closeForm}
        position="bottom"
        title={editingTodoId ? '编辑任务' : '添加任务'}
        footer={
          <SheetActions ok={editingTodoId ? '保存' : '添加'} onOk={handleSave} onCancel={closeForm} />
        }
      >
              <div className="space-y-5">
                {/* ── 📷 课表批量导入入口（仅新建 + 配了视觉档时出现）────── */}
                {!editingTodoId && scheduleVision && (
                  <div>
                    <input
                      ref={scheduleFileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={e => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) void handleScheduleShot(f);
                      }}
                    />
                    <button
                      type="button"
                      disabled={scheduleBusy}
                      onClick={() => scheduleFileRef.current?.click()}
                      className="w-full rounded-xl border border-dashed border-gray-300 px-3 py-2.5 text-left text-xs font-bold text-gray-500 disabled:opacity-60 dark:border-gray-600 dark:text-gray-400"
                    >
                      {scheduleBusy ? '📷 正在读取课表…' : '📷 拍一张课表 / 日程表，一次导入一批（走视觉档）'}
                    </button>
                    {scheduleErr && <p className="mt-1 text-[11px] text-amber-600 dark:text-amber-400">{scheduleErr}</p>}
                  </div>
                )}
                {/* ── ① 标题 ─────────────────────────────────────────── */}
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => { if (!editingPactTodo) setForm(prev => ({ ...prev, title: e.target.value })); }}
                  readOnly={!!editingPactTodo}
                  aria-readonly={!!editingPactTodo}
                  placeholder={form.mode === 'big' ? '想搞定的一件大事…' : '今日要完成什么？'}
                  className={`w-full px-3.5 py-3 text-[16px] font-semibold border border-gray-200 dark:border-gray-600 rounded-xl bg-gray-50 dark:bg-gray-800 dark:text-white focus:outline-none focus:ring-2 focus:ring-primary/30 ${editingPactTodo ? 'opacity-60' : ''}`}
                />
                {editingPactTodo && (
                  <p className="-mt-3 rounded-xl bg-pink-500/10 px-3 py-2.5 text-xs leading-relaxed text-pink-700 dark:text-pink-300">
                    {editingPactTodo.orgOp
                      ? `这条待办是「${editingPactTodo.orgOp.orgName}」${editingPactTodo.orgOp.kind === 'big' ? '一场作战' : '一个目标'}里你的那一份：标题、截止日由它决定，这里只能改属性、分值和「重要」。不想参加了，到组织的作战区里点「这次不参加」。`
                      : `这条待办跟着和 ${editingPactTodo.pact?.partnerName ?? 'Ta'} 的「一起进步」约定走：标题、每日重置、截止日和执行日期都由约定决定，这里只能改属性、分值和「重要」。要停下，到羁绊页结束这个约定。`}
                  </p>
                )}

                {/* ── ② 模式三卡（三段式第二段；编辑中锁定防止子步/计数语义悬空） ── */}
                <div>
                  <Chips
                    big
                    cols={3}
                    label="任务类型"
                    value={form.mode}
                    onPick={(mode) => setForm(prev => ({ ...prev, mode }))}
                    items={([['single', '✓', '单次', '做完即归档'], ['count', '∞', '计数', '重复 N 次'], ['big', '◆', 'BIG DEAL', '大事拆小步']] as const).map(([value, glyph, name, hint]) => ({
                      value, disabled: !!editingTodoId && form.mode !== value, label: <><i aria-hidden>{glyph}</i><b>{name}</b><small>{hint}</small></>,
                    }))}
                  />
                  {editingTodoId && (
                    <p className="mt-1 text-[11px] text-gray-400 dark:text-gray-500">编辑中不可切换模式</p>
                  )}
                </div>

                {/* 模式附属 · 计数 */}
                {form.mode === 'count' && (
                  <div className="space-y-2.5">
                    <Field label="目标次数" group row>
                      <Stepper
                        value={form.targetCount}
                        min={1}
                        max={99}
                        aria-label="目标次数"
                        onChange={(v) => setForm(prev => ({ ...prev, targetCount: v }))}
                      />
                    </Field>
                    <CheckRow
                      checked={form.isLongTerm}
                      onChange={(v) => setForm(prev => ({ ...prev, isLongTerm: v, repeatDaily: v ? false : prev.repeatDaily }))}
                      title="长期任务"
                      hint="进度长期保留，不随时间刷新，直到完成为止"
                    />
                  </div>
                )}

                {/* 模式附属 · BIG DEAL：现状 + 截止日 + 子步编辑器 + 帮我拆 */}
                {form.mode === 'big' && (
                  <div className="vf-group space-y-2.5">
                    <input
                      type="text"
                      value={form.currentState}
                      onChange={(e) => setForm(prev => ({ ...prev, currentState: e.target.value }))}
                      placeholder="现在到哪一步了？一句话（可选，AI 拆解会参考）"
                      className="w-full px-3 py-2 text-sm border border-gray-200 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 dark:text-white focus:outline-none focus:border-primary"
                    />
                    <div className="flex items-center gap-2">
                      <span className="shrink-0 text-xs font-medium text-gray-500 dark:text-gray-400">截止日（可选）</span>
                      <input
                        type="date"
                        value={form.deadline}
                        min={todayDateKey}
                        // 同一个 deadline 字段：切回单次 / 计数时也要守住「与每日重置互斥」
                        onChange={(e) => setForm(prev => ({ ...prev, deadline: e.target.value, deadlineTime: e.target.value ? prev.deadlineTime : '', repeatDaily: e.target.value ? false : prev.repeatDaily }))}
                        className="flex-1 px-2.5 py-1.5 text-sm border border-gray-200 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 dark:text-white"
                      />
                      {form.deadline && (
                        <input
                          type="time"
                          aria-label="截止时刻"
                          value={form.deadlineTime}
                          onChange={(e) => setForm(prev => ({ ...prev, deadlineTime: e.target.value }))}
                          className="w-[7.5rem] px-2.5 py-1.5 text-sm border border-gray-200 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-800 dark:text-white"
                        />
                      )}
                      {form.deadline && (
                        <button type="button" onClick={() => setForm(prev => ({ ...prev, deadline: '', deadlineTime: '' }))} className="text-xs text-gray-400 underline">清除</button>
                      )}
                    </div>

                    <div className="space-y-1.5 pt-0.5">
                      {form.steps.map((s, i) => (
                        <div key={s.id ?? `new-${i}`} className="flex items-center gap-2">
                          <span
                            aria-hidden
                            className={`flex h-4.5 w-4.5 h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-black ${
                              s.done ? 'border-primary bg-primary text-white' : 'border-gray-300 dark:border-gray-600 text-transparent'
                            }`}
                          >
                            ✓
                          </span>
                          <input
                            value={s.title}
                            disabled={s.done}
                            onChange={(e) => setForm(prev => {
                              const next = [...prev.steps];
                              next[i] = { ...next[i], title: e.target.value };
                              return { ...prev, steps: next };
                            })}
                            placeholder="一个够得着的小步…"
                            className={`min-w-0 flex-1 px-2.5 py-1.5 text-sm border rounded-lg outline-none ${
                              s.done
                                ? 'border-transparent bg-transparent text-gray-400 line-through dark:text-gray-500'
                                : 'border-gray-200 dark:border-gray-600 bg-white dark:bg-gray-800 dark:text-white focus:border-primary'
                            }`}
                          />
                          {s.source === 'ai' && <span className="shrink-0 text-[10px] font-bold text-primary/60">AI</span>}
                          {!s.done && (
                            <button
                              type="button"
                              aria-label="删除子步"
                              onClick={() => setForm(prev => ({ ...prev, steps: prev.steps.filter((_, j) => j !== i) }))}
                              className="shrink-0 rounded p-1 text-gray-300 hover:text-red-400 dark:text-gray-600"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      ))}
                      <div className="flex flex-wrap gap-2 pt-1">
                        <AltButton className="vf-sm" onClick={() => setForm(prev => ({ ...prev, steps: [...prev.steps, { title: '', source: 'manual' }] }))}>+ 手写一步</AltButton>
                        <AltButton className="vf-sm" onClick={() => void runFormAI()} disabled={aiBusy || !form.title.trim()}>{aiBusy ? '正在拆…' : '✦ AI 帮我拆'}</AltButton>
                      </div>
                      {aiError && <p className="text-xs text-amber-600 dark:text-amber-400">{aiError}</p>}
                      <p className="text-[11px] leading-relaxed text-gray-400 dark:text-gray-500">
                        每完成一子步得主属性 +{form.points}；全部完成触发收官奖励（SP + 触及属性各 +1）
                      </p>
                    </div>
                  </div>
                )}

                {/* ── ③ 奖励：主属性 chips + 点数 + 副奖励 ── */}
                <div className="space-y-2">
                  <Field label="奖励 · 主属性" group row>
                    <Stepper
                      value={form.points}
                      min={1}
                      max={5}
                      aria-label="主属性点数"
                      onChange={(v) => setForm(prev => ({ ...prev, points: v }))}
                    />
                  </Field>
                  <Chips
                    cols={5}
                    label="主属性"
                    value={form.attribute}
                    onPick={(id) => setForm(prev => ({ ...prev, attribute: id }))}
                    items={ATTR_IDS.map(id => ({ value: id as AttributeId, label: settings.attributeNames[id] ?? id, disabled: form.extraBoosts.some(b => b.attribute === id) }))}
                  />

                  {/* 副奖励（最多 2 条） */}
                  {(() => {
                    const usedAttrs = new Set<string>([form.attribute, ...form.extraBoosts.map(b => b.attribute)]);
                    const firstUnused = (ATTR_IDS.find(id => !usedAttrs.has(id)) ?? 'knowledge') as AttributeId;
                    const canAddMore = form.extraBoosts.length < 2 && usedAttrs.size < ATTR_IDS.length;
                    return (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-medium text-gray-500 dark:text-gray-400">副奖励（可选，最多 2 条）</span>
                          {canAddMore && (
                            <motion.button
                              whileTap={{ scale: 0.88 }}
                              type="button"
                              onClick={() => setForm(prev => ({
                                ...prev,
                                extraBoosts: [...prev.extraBoosts, { attribute: firstUnused, points: 1 }],
                              }))}
                              className="w-6 h-6 rounded-full bg-primary text-white flex items-center justify-center text-base font-bold leading-none"
                              title="添加副奖励"
                            >
                              +
                            </motion.button>
                          )}
                        </div>
                        {form.extraBoosts.map((boost, idx) => {
                          const otherUsed = new Set<string>([
                            form.attribute,
                            ...form.extraBoosts.filter((_, i) => i !== idx).map(b => b.attribute),
                          ]);
                          return (
                            <div key={idx} className="flex items-center gap-2 p-2.5 rounded-xl bg-primary/5 dark:bg-primary/10 border border-primary/20 dark:border-primary/30">
                              <select
                                value={boost.attribute}
                                onChange={(e) => setForm(prev => {
                                  const next = [...prev.extraBoosts];
                                  next[idx] = { ...next[idx], attribute: e.target.value as AttributeId };
                                  return { ...prev, extraBoosts: next };
                                })}
                                className="flex-1 px-2 py-1.5 text-sm border border-gray-200 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 dark:text-white focus:outline-none focus:border-primary"
                              >
                                {Object.entries(settings.attributeNames).map(([key, name]) =>
                                  (!otherUsed.has(key) || boost.attribute === key) && (
                                    <option key={key} value={key}>{name}</option>
                                  )
                                )}
                              </select>
                              <Stepper
                                value={boost.points}
                                min={1}
                                max={5}
                                aria-label="副奖励点数"
                                onChange={(v) => setForm(prev => {
                                  const next = [...prev.extraBoosts];
                                  next[idx] = { ...next[idx], points: v };
                                  return { ...prev, extraBoosts: next };
                                })}
                              />
                              <motion.button
                                whileTap={{ scale: 0.9 }}
                                type="button"
                                onClick={() => setForm(prev => ({
                                  ...prev,
                                  extraBoosts: prev.extraBoosts.filter((_, i) => i !== idx),
                                }))}
                                className="w-7 h-7 flex-shrink-0 rounded-full bg-red-100 dark:bg-red-900/30 text-red-500 flex items-center justify-center text-base font-bold"
                              >
                                −
                              </motion.button>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>

                {/* ── ④ 更多设置（折叠：重要 / 每日 / 截止日 / 周几 / 启用 / 启用日期） ── */}
                <div>
                  <button
                    type="button"
                    onClick={() => setShowMore(prev => !prev)}
                    className="w-full flex items-center justify-between text-left text-sm font-medium text-gray-700 dark:text-gray-300 py-1"
                  >
                    <span>更多设置</span>
                    <motion.span animate={{ rotate: showMore ? 180 : 0 }} className="text-gray-400 text-xs">▼</motion.span>
                  </button>
                  <AnimatePresence initial={false}>
                    {showMore && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="space-y-4 pt-2">
                          <CheckRow checked={form.important} onChange={(v) => setForm(prev => ({ ...prev, important: v }))} title="标记为重要" hint="首页置顶显示，历史里也会留下记号" />
                          {form.mode !== 'big' && !editingPactTodo && (
                            // 每日重置与截止日互斥：勾上就清掉截止日
                            <CheckRow
                              checked={form.repeatDaily}
                              onChange={(v) => setForm(prev => ({ ...prev, repeatDaily: v, isLongTerm: v ? false : prev.isLongTerm, deadline: v ? '' : prev.deadline }))}
                              title="每日重置"
                              hint="每天刷新任务，包括进度"
                            />
                          )}

                          {/* 截止日（DDL）：单次 / 计数任务；BIG DEAL 在模式区自带一个。与每日重置互斥：选了日期就取消每日重置。约定待办不给改 */}
                          {form.mode !== 'big' && !editingPactTodo && (
                            <Field label="截止日（可选）" group hint="首页和今日任务会显示「剩 N 天」，填了时刻就显示几点；和「每日重置」只能二选一。不会弹通知，助手记着就行">
                              <div className="flex items-center gap-2">
                                <input
                                  id="todo-deadline"
                                  type="date"
                                  value={form.deadline}
                                  min={form.startDate && form.startDate > todayDateKey ? form.startDate : todayDateKey}
                                  onChange={(e) => setForm(prev => ({ ...prev, deadline: e.target.value, deadlineTime: e.target.value ? prev.deadlineTime : '', repeatDaily: e.target.value ? false : prev.repeatDaily }))}
                                  className="flex-1 px-3 py-2 border border-gray-200 dark:border-gray-600 rounded-xl bg-gray-50 dark:bg-gray-800 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                                />
                                {form.deadline && (
                                  // 截止时刻（第 28 批）：截止日的细化。只记着几点，不发通知——首页 / 任务卡标 ⏰，助手问候时顺口提
                                  <input
                                    type="time"
                                    aria-label="截止时刻"
                                    value={form.deadlineTime}
                                    onChange={(e) => setForm(prev => ({ ...prev, deadlineTime: e.target.value }))}
                                    className="w-[7.5rem] px-3 py-2 border border-gray-200 dark:border-gray-600 rounded-xl bg-gray-50 dark:bg-gray-800 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                                  />
                                )}
                                {form.deadline && (
                                  <button type="button" onClick={() => setForm(prev => ({ ...prev, deadline: '', deadlineTime: '' }))} className="text-xs text-gray-400 dark:text-gray-500 underline whitespace-nowrap">
                                    清除
                                  </button>
                                )}
                              </div>
                            </Field>
                          )}

                          {form.mode !== 'big' && !editingPactTodo && (
                            <Field label="每周几执行（可选）" group>
                              <Chips cols={7} label="每周几执行" value={form.weekdays} onPick={toggleWeekday} items={weekdayLabels.map((w, value) => ({ value, label: w.slice(-1) }))} />
                              {form.weekdays.length > 0 && (
                                <button type="button" onClick={() => setForm(prev => ({ ...prev, weekdays: [] }))} className="mt-2 text-xs text-gray-400 dark:text-gray-500 underline">
                                  清除选择
                                </button>
                              )}
                            </Field>
                          )}

                          {!editingPactTodo && (
                          <Field label="启用" group row>
                            <Toggle checked={form.isActive} onChange={(v) => setForm(prev => ({ ...prev, isActive: v }))} aria-label="是否启用" />
                          </Field>
                          )}

                          {!editingPactTodo && (
                          <Field label="从哪天开始（可选）" group hint="在这天之前，它不会出现在今日任务里">
                            <div className="flex items-center gap-2">
                              <input
                                type="date"
                                value={form.startDate}
                                min={todayDateKey}
                                onChange={(e) => setForm(prev => ({ ...prev, startDate: e.target.value }))}
                                className="flex-1 px-3 py-2 border border-gray-200 dark:border-gray-600 rounded-xl bg-gray-50 dark:bg-gray-800 dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                              />
                              {form.startDate && (
                                <button type="button" onClick={() => setForm(prev => ({ ...prev, startDate: '' }))} className="text-xs text-gray-400 dark:text-gray-500 underline whitespace-nowrap">
                                  清除
                                </button>
                              )}
                            </div>
                          </Field>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </div>
      </SheetModal>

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
