/**
 * 常驻那条通知连着 App 的一头（第 38 批 ii，只有安卓有）：按了「开始试炼」「助手」直接到那儿；「记一句」写下的，收进记录。
 *
 * 写的那几句，原生那边只管收着：什么时候写的、写了什么（NoteBox）。算点、连续天数、成就都在这里，和在 App 里手动记一条走同一条路
 * （store.addActivity），日子和时刻按**写下的那一刻**算——昨晚 23:50 写的，今早打开才收，也记在昨天、按昨天那张塔罗加成。
 *
 * 【不会丢，也不会记两遍】收好一句才叫原生删一句；中途被杀，剩下的下次再收。
 * 那句自己的 id 就是记录的 id：写进去了、还没来得及删就被杀的，下次一看库里已经有了，只删不记。
 *
 * 【有先后】开机后拿「这几天记了什么」说事的几步，都先等它收完（residentNotesSettled）：逆流扣点（昨晚写的算昨天的增长）、
 * 自动写上一期总结、「你离开了 N 天」。
 */
import { db } from '@/db';
import { useAppStore } from '@/store';
import { useNavigatorStore } from '@/store/navigator';
import { showLkToast } from '@/components/ledger/ui/toast';
import { TRIAL_ATTRS } from '@/utils/trial';
import { trialGuarding } from '@/utils/trialRun';
import { pointsByKeywords } from '@/utils/keywordPoints';
import { dropResidentNotes, onResidentNote, onResidentOpen, residentNotes, residentSupported, type ResidentTarget } from '@/utils/nativeResident';

/** App 一挂上就听着（冷启动时按的那一下，听上了会补发） */
export function initResident(): void {
  void onResidentOpen(goTo);
  void onResidentNote(() => void takeResidentNotes());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void takeResidentNotes(); });
}

function goTo(to: ResidentTarget): void {
  const nav = useNavigatorStore.getState();
  if (to === 'navigator') { nav.open(); return; }
  if (nav.isOpen) nav.close(); // 助手窗口盖在所有页面上面
  if (to === 'trial') useAppStore.getState().setCurrentPage('trial');
  else openRecords(); // 安卓 6 以前不能在通知里打字，「记一句」是带他到记录页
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
export function openResidentNotes(): Promise<void> {
  ready = true;
  return takeResidentNotes().then(settle);
}

/** 等通知栏里写的都收进来了再往下走。没有常驻通知的平台立刻放行 */
export async function residentNotesSettled(): Promise<void> {
  if (!residentSupported()) return;
  await Promise.race([settled, new Promise<void>(r => setTimeout(r, SETTLE_MAX_MS))]);
  await takeResidentNotes();
}

/** 去看一眼有没有新写的。正收着又来叫：收完这趟再看一遍 */
export function takeResidentNotes(): Promise<void> {
  if (!ready) return Promise.resolve();
  if (busy) { again = true; return busy; }
  busy = (async () => {
    do { again = false; await take(); } while (again);
  })().catch(e => { console.warn('[resident] 通知栏里写的没收进来，下次再收', e); }).finally(() => { busy = null; });
  return busy;
}

async function take(): Promise<void> {
  const notes = await residentNotes();
  if (!notes.length) return;
  const saved: string[] = [];
  for (const n of notes) {
    const app = useAppStore.getState();
    if (!app.user) return; // 还没建档：先放着
    if (!(await db.activities.get(n.id))) {
      await app.addActivity(n.text.trim(), pointsByKeywords(n.text, app.settings.keywordRules), 'local', { id: n.id, date: new Date(n.at), onTheSpot: true });
      saved.push(n.id);
    }
    await dropResidentNotes([n.id]);
  }
  // App 在后台时收的：通知上已经说过「记下了」；试炼着的时候不打扰
  if (!saved.length || document.visibilityState !== 'visible' || trialGuarding()) return;
  showLkToast({ text: savedText(saved), icon: 'okc', ms: 7000, action: { label: '看看', run: openRecords } }); // 多半刚打开 App，留久一点
}

/** 「通知栏里记的 2 句收进来了」，得了点的再说一行「知识 +2，胆量 +1」 */
function savedText(ids: string[]): string {
  const { activities, settings } = useAppStore.getState();
  const rows = activities.filter(a => ids.includes(a.id));
  const got = TRIAL_ATTRS
    .map(k => [settings.attributeNames[k], rows.reduce((n, a) => n + Math.max(0, a.pointsAwarded?.[k] ?? 0), 0)] as const)
    .filter(([, n]) => n > 0).map(([name, n]) => `${name} +${n}`);
  return `通知栏里记的 ${ids.length} 句收进来了${got.length ? `\n${got.join('，')}` : ''}`;
}

function openRecords(): void {
  const app = useAppStore.getState();
  app.setActionsSubTab('activities');
  app.setCurrentPage('actions');
}

/** 测试：回到刚开机的样子 */
export function _resetResidentNotesForTest(): void {
  ready = false; busy = null; again = false;
  settled = new Promise<void>(r => { settle = r; });
}
