/**
 * BigDealPanel — BIG DEAL 二级面板（TASKS_MERGE_PRD §4.1）。
 *
 * 首页聚合卡 / 任务页大事卡的统一落点：子步逐条打勾（发点数）、撤勾、增删子步、
 * AI 续拆、全成后手动「收官」（批4 接结算屏演出，这里先落数据 + 轻反馈）。
 * 外壳走 SheetModal 频道皮；进度弧复用 GoalArc（批5 随终端瘦身迁址）。
 */
import { useMemo, useState, type CSSProperties } from 'react';
import { motion } from 'motion/react';
import { useAppStore, toLocalDateKey } from '@/store';
import { BigDealStepCutIn, type BigDealStepCutInPayload } from './BigDealStepCutIn';
import { SheetModal } from '@/components/SheetModal';
import { GoalArc } from '@/components/bigdeal/GoalArc';
import { HourglassIcon } from '@/components/icons';
import { TrialLiveTag } from '@/components/trial/TrialStrip';
import { triggerSuccessFeedback } from '@/utils/feedback';
import { useUiChannel } from '@/ui/useUiChannel';
import type { UIChannel } from '@/ui/channel';
import type { TodoStep } from '@/types';
import { fmtMinutes, todoTarget } from '@/utils/trial';
import { trialsOnDeal } from '@/utils/trialReport';
import { openTrialWith, useTrialFocusing } from '@/utils/trialRun';

interface Props {
  /** null = 关闭 */
  todoId: string | null;
  onClose: () => void;
}

/** 截止日语气：剩 N 天 / 今天截止 / 已过 N 天（软时限，不惩罚只提示） */
const deadlineLabel = (deadline?: string): { text: string; urgent: boolean } | null => {
  if (!deadline) return null;
  const today = new Date(toLocalDateKey() + 'T00:00:00');
  const target = new Date(deadline + 'T00:00:00');
  const days = Math.round((target.getTime() - today.getTime()) / 86400000);
  if (days > 0) return { text: `截止还剩 ${days} 天`, urgent: days <= 2 };
  if (days === 0) return { text: '今天截止', urgent: true };
  return { text: `已过截止 ${-days} 天 · 完成都算数`, urgent: false };
};

/** 「试炼」那枚小钮的外形跟着皮肤走：蓝粉斜切、红微斜、黄和自定义圆角 */
const pillShape = (channel: UIChannel): CSSProperties => (channel === 'p3'
  ? { clipPath: 'polygon(6px 0, 100% 0, calc(100% - 6px) 100%, 0 100%)' }
  : channel === 'p5' ? { clipPath: 'polygon(3px 0, 100% 2px, calc(100% - 3px) 100%, 0 calc(100% - 2px))' } : { borderRadius: 999 });

export const BigDealPanel = ({ todoId, onClose }: Props) => {
  // 逐字段订阅（A2）：面板在首页常驻挂载（关着也在树上），
  // 无选择器订阅会让它跟着每次 store 写入白重渲染
  const todos = useAppStore(s => s.todos);
  const settings = useAppStore(s => s.settings);
  const completeTodoStep = useAppStore(s => s.completeTodoStep);
  const undoTodoStep = useAppStore(s => s.undoTodoStep);
  const addTodoStep = useAppStore(s => s.addTodoStep);
  const removeTodoStep = useAppStore(s => s.removeTodoStep);
  const collapseBigDeal = useAppStore(s => s.collapseBigDeal);
  const decomposeBigDealAI = useAppStore(s => s.decomposeBigDealAI);
  const rebuildBigDeal = useAppStore(s => s.rebuildBigDeal);
  const [stepCut, setStepCut] = useState<BigDealStepCutInPayload | null>(null);
  const [rebuildAsk, setRebuildAsk] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const todo = todoId ? todos.find(t => t.id === todoId) : undefined;
  const [newStep, setNewStep] = useState('');
  const [busyStepId, setBusyStepId] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [collapsing, setCollapsing] = useState(false);

  // 拿某一步去试炼（第 38 批 y）。面板关着的时候不跟着每条新记录重算
  const channel = useUiChannel();
  // 黄主题的面板底就是正黄（夜间深紫）：主色是橙，压上去几乎看不见——标签反成黑底黄字，字和圈按墨色走。
  // 夜间不用另写：index.css 里有一条把 [#131313] 的字和描边统一翻浅
  const p4 = channel === 'p4';
  const tagCls = p4 ? 'bg-[#131313] text-[color:var(--p4-yellow,#ffd900)]' : 'bg-primary/10 text-primary';
  const inkCls = p4 ? 'text-[#131313]' : 'text-primary';
  const faintCls = p4 ? 'text-[#131313]/60' : 'text-gray-400 dark:text-gray-500';
  const trialOn = settings.trialEnabled !== false;
  const focusing = useTrialFocusing();
  const activities = useAppStore(s => (todoId && trialOn ? s.activities : null));
  const trials = useMemo(() => (todoId && activities ? trialsOnDeal(activities, todoId) : null), [todoId, activities]);
  const tryStep = (s: TodoStep) => {
    if (!todo) return;
    onClose();
    openTrialWith(todoTarget(todo, s));
  };

  const steps = todo?.steps ?? [];
  const nextId = steps.find(s => !s.done)?.id;
  const done = steps.filter(s => s.done).length;
  const allDone = steps.length > 0 && done >= steps.length;
  const cleared = !!todo?.clearedActivityId;
  const dl = deadlineLabel(todo?.deadline);
  const attrName = (id?: string) => (id ? settings.attributeNames?.[id as keyof typeof settings.attributeNames] ?? id : '');

  const tick = async (stepId: string) => {
    if (!todo || busyStepId) return;
    setBusyStepId(stepId);
    try {
      const stepTitle = steps.find(x => x.id === stepId)?.title ?? '';
      const r = await completeTodoStep(todo.id, stepId);
      // 末步收官的演出由全局 BigDealClearCutIn 承担（store.bigDealClear 载荷）；
      // 中间步骤此前只有一声音效、毫无视觉——补一张短卡告诉用户「整件事推到哪了」（§2.2）
      if (r && !r.collapsed) {
        const after = useAppStore.getState().todos.find(t => t.id === todo.id);
        const all = after?.steps ?? [];
        setStepCut({
          dealTitle: todo.title,
          stepTitle,
          done: all.filter(x => x.done).length,
          total: all.length,
        });
      }
    } finally {
      setBusyStepId(null);
    }
  };

  const untick = async (stepId: string) => {
    if (!todo || busyStepId || cleared) return;
    setBusyStepId(stepId);
    try {
      await undoTodoStep(todo.id, stepId);
    } finally {
      setBusyStepId(null);
    }
  };

  const addStep = async () => {
    const title = newStep.trim();
    if (!todo || !title) return;
    await addTodoStep(todo.id, title);
    setNewStep('');
  };

  const runAI = async () => {
    if (!todo || aiBusy) return;
    setAiBusy(true);
    setNotice(null);
    try {
      const list = await decomposeBigDealAI(todo.id);
      if (list.length === 0) {
        setNotice('AI 这次没拆出新步。手写一条也行');
      } else {
        for (const t of list) await addTodoStep(todo.id, t, { source: 'ai' });
        setNotice(`AI 续拆了 ${list.length} 条——不合适的直接删`);
      }
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'AI 没接通，手写一条也行');
    } finally {
      setAiBusy(false);
    }
  };

  const collapse = async () => {
    if (!todo || collapsing) return;
    setCollapsing(true);
    try {
      // 演出交给全局 BigDealClearCutIn（store 载荷触发）
      await collapseBigDeal(todo.id);
    } finally {
      setCollapsing(false);
    }
  };

  return (
    <SheetModal isOpen={!!todo} onClose={onClose} position="bottom" title={todo?.title ?? ''}>
      {todo && (
        <div className="space-y-4">
          {/* 头部：进度弧 + 状态行 */}
          <div className="flex items-center gap-3">
            <GoalArc done={done} total={Math.max(1, steps.length)} size={46} numClass={inkCls} {...(p4 ? { trackClass: 'opacity-20 text-[#131313]' } : {})} />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-black text-gray-800 dark:text-white">
                {done} / {steps.length} 步
                <span className={`ml-2 inline-block px-2.5 py-0.5 text-[10px] font-bold ${tagCls}`} style={pillShape(channel)}>BIG DEAL</span>
                {cleared && <span className="ml-1.5 inline-block bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400" style={pillShape(channel)}>已收官</span>}
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-gray-400 dark:text-gray-500">
                <span>{attrName(todo.attribute)} · 每步 +{todo.points}</span>
                {trials && trials.sessions > 0 && <span data-testid="deal-trials">试炼过 {trials.sessions} 场，共 {fmtMinutes(trials.minutes)}</span>}
                {dl && (
                  <span className={dl.urgent ? 'font-bold text-red-500' : ''}>{dl.text}</span>
                )}
              </div>
              {todo.currentState && (
                <p className="mt-1 truncate text-[11px] text-gray-400 dark:text-gray-500">现状：{todo.currentState}</p>
              )}
            </div>
          </div>

          {/* 子步清单 */}
          <div className="space-y-1.5">
            {steps.map(s => (
              <div key={s.id} className="flex items-center gap-2.5">
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.85 }}
                  disabled={!!busyStepId || cleared || (!s.done && !todo.isActive)}
                  onClick={() => (s.done ? void untick(s.id) : void tick(s.id))}
                  aria-label={s.done ? '撤销这一步' : '完成这一步'}
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                    s.done
                      ? 'border-primary bg-primary text-white'
                      : `${p4 ? 'border-[#131313]/40' : 'border-gray-300 dark:border-gray-600'} text-transparent`
                  }`}
                >
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20 6L9 17l-5-5" />
                  </svg>
                </motion.button>
                {/* 只划步骤名：后面的标签和场数不跟着划 */}
                <span className={`min-w-0 flex-1 text-sm ${s.done ? 'text-gray-400 dark:text-gray-600' : 'text-gray-700 dark:text-gray-200'}`}>
                  <span className={s.done ? 'line-through' : undefined}>{s.title}</span>
                  {s.attribute && s.attribute !== todo.attribute && (
                    <span className={`ml-1.5 rounded px-1 py-0.5 text-[10px] ${tagCls}`}>{attrName(s.attribute)}</span>
                  )}
                  {s.source === 'ai' && <span className={`ml-1 text-[10px] ${p4 ? faintCls : 'text-gray-300 dark:text-gray-600'}`}>AI</span>}
                  {/* 用空格隔开、不用左边距：折到下一行时顶格 */}
                  {!!trials?.steps.get(s.id) && <>{'  '}<span className={`inline-block text-[10px] ${faintCls}`}>试炼过 {trials.steps.get(s.id)} 场</span></>}
                </span>
                <TrialLiveTag todoId={todo.id} stepId={s.id} />
                {/* 下一步写出字来，后面的只放图标：一排步骤里先看见该做的那一件 */}
                {trialOn && !focusing && !s.done && !cleared && todo.isActive && (
                  <button
                    type="button"
                    aria-label={`对着「${s.title}」开一场试炼`}
                    data-testid="step-trial"
                    onClick={() => tryStep(s)}
                    className={s.id === nextId
                      ? 'flex h-7 shrink-0 items-center gap-1 bg-primary px-3 text-xs font-bold text-white'
                      : `flex h-7 w-7 shrink-0 items-center justify-center ${faintCls}`}
                    style={s.id === nextId ? pillShape(channel) : undefined}
                  >
                    <HourglassIcon />{s.id === nextId && '试炼'}
                  </button>
                )}
                {!s.done && !cleared && (
                  <button
                    type="button"
                    aria-label="删除子步"
                    onClick={() => void removeTodoStep(todo.id, s.id)}
                    className={`shrink-0 rounded p-1 hover:text-red-400 ${p4 ? faintCls : 'text-gray-300 dark:text-gray-600'}`}
                  >
                    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                      <path d="M18 6L6 18M6 6l12 12" />
                    </svg>
                  </button>
                )}
              </div>
            ))}
            {steps.length === 0 && (
              <p className="py-2 text-center text-sm text-gray-400 dark:text-gray-500">还没有子步——先拆第一步</p>
            )}
          </div>

          {/* 追加子步 + AI 续拆（收官后只读） */}
          {!cleared && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <input
                  value={newStep}
                  onChange={(e) => setNewStep(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void addStep(); }}
                  placeholder="追加一个够得着的小步…"
                  className="min-w-0 flex-1 rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 text-sm outline-none focus:border-primary dark:border-gray-700 dark:bg-gray-800 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => void addStep()}
                  disabled={!newStep.trim()}
                  className="shrink-0 rounded-xl bg-primary px-3.5 py-2 text-sm font-bold text-white disabled:opacity-40"
                >
                  添加
                </button>
              </div>
              <button
                type="button"
                onClick={() => void runAI()}
                disabled={aiBusy}
                className={`rounded-full border px-3 py-1 text-xs font-bold disabled:opacity-45 ${p4 ? 'border-[#131313]/40' : 'border-primary/40'} ${inkCls}`}
              >
                {aiBusy ? '正在续拆…' : '✦ AI 续拆下一组'}
              </button>
            </div>
          )}

          {notice && <p className={`text-xs font-medium ${inkCls}`}>{notice}</p>}

          {/* 全成未收官（迁移存量 / 收官被中断）→ 手动收官 */}
          {allDone && !cleared && (
            <button
              type="button"
              onClick={() => void collapse()}
              disabled={collapsing}
              className="w-full rounded-xl bg-primary py-3 text-sm font-black text-white disabled:opacity-50"
            >
              {collapsing ? '结算中…' : `收官 · 领取奖励（SP +${Math.min(20, steps.length * 3)}）`}
            </button>
          )}

          {/* 收官之后唯一还能做的事：重建（PRD_V2.6 §2.4）。
              旧的"回退/撤销"路径已砍——它会把条目留在「全成但所有控件都 disabled」的僵死态。
              重建 = 新立一条同名同步骤的全新大事，旧的原样归档留作历史。带二次确认。 */}
          {cleared && (
            rebuildAsk ? (
              <div className="space-y-2 rounded-xl border border-amber-300/60 bg-amber-50 p-3 dark:border-amber-700/50 dark:bg-amber-900/15">
                <p className="text-[12px] leading-relaxed text-amber-900 dark:text-amber-200">
                  会新立一条同名同步骤的大事，子步全部重置为未完成；
                  <b>当前这条原样归档</b>，已领的奖励和历史记录都不受影响。
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      if (!todo || rebuilding) return;
                      setRebuilding(true);
                      try {
                        await rebuildBigDeal(todo.id);
                        triggerSuccessFeedback();
                        setRebuildAsk(false);
                        onClose();
                      } finally {
                        setRebuilding(false);
                      }
                    }}
                    disabled={rebuilding}
                    className="flex-1 rounded-lg bg-amber-500 py-2 text-[12px] font-black text-white disabled:opacity-50"
                  >
                    {rebuilding ? '重建中…' : '确认重建'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRebuildAsk(false)}
                    className="flex-1 rounded-lg border border-amber-300 py-2 text-[12px] font-black text-amber-700 dark:border-amber-700 dark:text-amber-300"
                  >
                    算了
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setRebuildAsk(true)}
                className="w-full rounded-xl border border-dashed border-gray-300 py-2.5 text-[12px] font-black text-gray-500 dark:border-gray-600 dark:text-gray-400"
              >
                ↻ 重建这件大事
              </button>
            )
          )}
        </div>
      )}
      <BigDealStepCutIn payload={stepCut} onClose={() => setStepCut(null)} />
    </SheetModal>
  );
};
