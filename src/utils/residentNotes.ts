/**
 * 常驻那条通知连着 App 的一头（第 38 批 ii，只有安卓有）：按了「开始试炼」「助手」直接到那儿；「记一句」写下的，收进记录。
 *
 * 写的那几句，原生那边只管收着：什么时候写的、写了什么（NoteBox）。算点、连续天数、成就都在这里，和在 App 里手动记一条走同一条路
 * （store.addActivity），日子和时刻按**写下的那一刻**算——昨晚 23:50 写的，今早打开才收，也记在昨天、按昨天那张塔罗加成。
 *
 * 【不会丢，也不会记两遍】收好一句才叫原生删一句；中途被杀，剩下的下次再收。
 * 那句自己的 id 就是记录的 id：写进去了、还没来得及删就被杀的，下次一看库里已经有了，只删不记。
 * 什么时候收、谁要等它收完，和桌面上勾的一道管：见 utils/outside。
 */
import { db } from '@/db';
import { useAppStore } from '@/store';
import { useNavigatorStore } from '@/store/navigator';
import { pointsByKeywords } from '@/utils/keywordPoints';
import { dropResidentNotes, onResidentNote, onResidentOpen, residentNotes, type ResidentTarget } from '@/utils/nativeResident';

/** App 一挂上就听着（冷启动时按的那一下，听上了会补发）。wrote = 刚写了一句，来收 */
export function initResident(wrote: () => void): void {
  void onResidentOpen(goTo);
  void onResidentNote(wrote);
}

function goTo(to: ResidentTarget): void {
  const nav = useNavigatorStore.getState();
  if (to === 'navigator') { nav.open(); return; }
  if (nav.isOpen) nav.close(); // 助手窗口盖在所有页面上面
  if (to === 'trial') useAppStore.getState().setCurrentPage('trial');
  else openRecords(); // 安卓 6 以前不能在通知里打字，「记一句」是带他到记录页
}

/** 写下的那几句收进来；返回记成了哪几条记录 */
export async function takeNotes(): Promise<string[]> {
  const saved: string[] = [];
  for (const n of await residentNotes()) {
    const app = useAppStore.getState();
    if (!(await db.activities.get(n.id))) {
      await app.addActivity(n.text.trim(), pointsByKeywords(n.text, app.settings.keywordRules), 'local', { id: n.id, date: new Date(n.at), onTheSpot: true });
      saved.push(n.id);
    }
    await dropResidentNotes([n.id]);
  }
  return saved;
}

export function openRecords(): void {
  const app = useAppStore.getState();
  app.setActionsSubTab('activities');
  app.setCurrentPage('actions');
}
