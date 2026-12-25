/**
 * 没打开 App 的时候做的，一打开先算进来（第 38 批 ii 是通知栏里写的，jj 加上桌面上勾的，kk 加上走够步数的任务）。
 *
 * 都是原生那边先收着，算点、连续天数、成就都在网页这头，和在 App 里做走同一条路，日子和时刻按**做的那一刻**算：
 * 见 residentNotes（只有安卓有）、widgetTicks、healthRun 的 takeSteps（安卓和 iPhone）。都收完了只说一声。
 *
 * 【有先后】开机后拿「这几天记了什么」说事的几步，都先等它们收完（outsideSettled）：逆流扣点（昨晚写的、勾的算昨天的增长）、
 * 自动写上一期总结、「你离开了 N 天」。
 */
import { useAppStore } from '@/store';
import { showLkToast } from '@/components/ledger/ui/toast';
import { TRIAL_ATTRS, trialDayKey as dayKeyOf } from '@/utils/trial';
import { trialGuarding } from '@/utils/trialRun';
import { cut } from '@/utils/widgetAgenda';
import { residentSupported } from '@/utils/nativeResident';
import { widgetSupported } from '@/utils/nativeWidget';
import { initResident, openRecords, takeNotes } from '@/utils/residentNotes';
import { takeTicks } from '@/utils/widgetTicks';
import { settleStuckLongTerm } from '@/utils/longTermTodos';
import { bootHealth, takeSteps, type Walked } from '@/utils/healthRun';
import { commas, dayWord } from '@/utils/health';

/** App 一挂上就听着 */
export function initOutside(): void {
  initResident(() => void takeOutside());
  void bootHealth();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void takeOutside(); });
}

let ready = false;
let busy: Promise<void> | null = null;
let again = false;
/** 开机后的头一趟收完了没有 */
let settle: () => void = () => undefined;
let settled = new Promise<void>(r => { settle = r; });
/** 最多等这么久：开机尾巴万一卡住，扣点、总结这些也不能一直不来 */
const SETTLE_MAX_MS = 15_000;

/** 开机的尾巴走完了：从这一刻起可以往库里记（之前记的话，档案、每日加成都还没读齐） */
export function openOutside(): Promise<void> {
  ready = true;
  return takeOutside(true).then(settle);
}

/** 等 App 外面做的都算进来了再往下走。网页版没有这回事，立刻放行 */
export async function outsideSettled(): Promise<void> {
  if (!residentSupported() && !widgetSupported()) return;
  await Promise.race([settled, new Promise<void>(r => setTimeout(r, SETTLE_MAX_MS))]);
  await takeOutside();
}

/** 去看一眼有没有新的。正收着又来叫：收完这趟再看一遍。boot = 开机后的头一趟 */
export function takeOutside(boot = false): Promise<void> {
  if (!ready) return Promise.resolve();
  if (busy) { again = true; return busy; }
  busy = (async () => {
    do { again = false; await take(boot); boot = false; } while (again);
  })().catch(e => { console.warn('[velvet] App 外面做的没收完，下次再收', e); }).finally(() => { busy = null; });
  return busy;
}

/** 一样没收成不耽误另一样；没收成的还在原地，下次再来 */
async function tryTake<T>(what: string, run: () => Promise<T[]>): Promise<T[]> {
  try { return await run(); } catch (e) { console.warn(`[velvet] ${what}没收进来，下次再收`, e); return []; }
}

async function take(boot: boolean): Promise<void> {
  if (!useAppStore.getState().user) return; // 还没建档：先放着
  const notes = await tryTake('通知栏里写的', takeNotes);
  const ticks = await tryTake('桌面上勾的', takeTicks);
  const walked = await tryTake('走够步数的任务', takeSteps);
  // 以前做满了却没算完成的长期任务，补上（不挑平台）
  const stuck = boot ? await tryTake('早就做满的长期任务', settleStuckLongTerm) : [];

  // App 在后台时收的：通知上已经说过「记下了」；试炼着的时候不打扰
  if (document.visibilityState !== 'visible' || trialGuarding()) return;
  const todos = new Set(ticks.map(t => t.todo)).size;
  // @copy
  const lines = todos && notes.length ? [`桌面上勾的 ${todos} 件、通知栏里记的 ${notes.length} 句，都算进来了`]
    : todos ? [`桌面上勾的 ${todos} 件算进来了`]
      : notes.length ? [`通知栏里记的 ${notes.length} 句收进来了`] : [];
  // 只有一件走够步数的：第一行说勾了哪件，第二行说为什么、给了几点
  const solo = walked.length === 1 && !lines.length && !stuck.length ? walked[0] : null;
  // @copy
  if (walked.length) lines.push(solo ? `「${short(solo.title)}」勾上了` : `走够步数的 ${walked.length} 件${lines.length ? '也' : ''}勾上了`);
  const only = !lines.length;
  // @copy
  if (stuck.length) lines.push(!only ? `${stuck.length} 件早就做满的长期任务，也补上了` : stuck.length === 1 ? `「${short(stuck[0].title)}」早就做满了` : `${stuck.length} 件长期任务早就做满了`);
  if (!lines.length) return;
  const { activities, settings } = useAppStore.getState();
  // 做完一件记的那条（还有命运加成那条），时间就是勾的那一刻
  const ids = new Set([...notes, ...[...walked, ...stuck].map(s => s.activityId)]), ats = new Set(ticks.map(t => t.at));
  const rows = activities.filter(a => ids.has(a.id) || (a.method === 'todo' && ats.has(new Date(a.date).getTime())));
  const got = TRIAL_ATTRS
    .map(k => [settings.attributeNames[k], rows.reduce((n, a) => n + Math.max(0, a.pointsAwarded?.[k] ?? 0), 0)] as const)
    .filter(([, n]) => n > 0).map(([name, n]) => `${name} +${n}`);
  // 多半刚打开 App，留久一点。只加了次数、还没做完一件的，没有记录可看：去任务那一页
  const tail = [...(solo ? [walkedWhy(solo)] : []), ...got].join('，');
  // @copy
  showLkToast({
    text: [...lines, ...(tail ? [(only ? '点数补上了：' : '') + tail] : [])].join('\n'), icon: 'okc', ms: 7000,
    action: { label: '看看', run: rows.length ? openRecords : openTodos },
  });
}

/** 「走够 8,000 步」；补前几天的说清是哪天的 @copy */
function walkedWhy(w: Walked): string {
  const now = new Date();
  return `${w.day === dayKeyOf(now) ? '' : dayWord(w.day, now)}走够 ${commas(w.goal)} 步`;
}

/** 连后面那半句，320 宽的手机上也只占一行 */
const short = (s: string): string => (Array.from(s).length > 9 ? `${cut(s, 8)}…` : s);

function openTodos(): void {
  const app = useAppStore.getState();
  app.setActionsSubTab('todos');
  app.setCurrentPage('actions');
}

/** 测试：回到刚开机的样子 */
export function _resetOutsideForTest(): void {
  ready = false; busy = null; again = false;
  settled = new Promise<void>(r => { settle = r; });
}
