/**
 * 桌面「清单」上勾的，算进来（第 38 批 jj）。
 *
 * 原生那边只管记下「哪条任务、什么时候勾的」（安卓 TickBox、iPhone VelvetTicks），进度当场就在小组件上叠出来了。
 * 给点、连续天数、成就、收走、和好友同步都在这里，和在 App 里勾走同一条路（store.completeTodo），按**勾的那一刻**算。
 *
 * 【不会丢，也不会算两遍】算好一下才叫原生销一下；中途被杀，剩下的下次再来。算进去了、还没来得及销就被杀的：
 * 那一下的编号写在完成记录上（TodoCompletion.tick，只记得住最近一下），再来就认得出——所以一下一下来，销不掉就停。
 * 任务删了的、已经在别处做完了的，也销掉。
 */
import { db } from '@/db';
import { useAppStore } from '@/store';
import { catchUpFirst } from '@/services/sync';
import { settleWidgetTicks, widgetTicks } from '@/utils/nativeWidget';
import { pushWidgetSnapshotNow } from '@/utils/widgetSnapshot';

/** 别的设备上要是已经做过同一件，先接过来；最多等这么久 */
const CATCH_UP_MS = 2500;

/** 返回算进来的是哪几下 */
export async function takeTicks(): Promise<Array<{ todo: string; at: number }>> {
  const ticks = await widgetTicks();
  if (!ticks.length) return [];
  await catchUpFirst(CATCH_UP_MS);
  const got: Array<{ todo: string; at: number }> = [];
  /** 这一趟没算成的任务：它后面那几下也先放着，次序乱了就认不出哪下算过 */
  const later = new Set<string>();
  for (const t of ticks) {
    if (later.has(t.todo)) continue;
    const at = Math.min(t.at, Date.now()); // 手机的钟往回拨过：别记到将来去
    try {
      const app = useAppStore.getState();
      if (app.todos.some(x => x.id === t.todo)) await app.completeTodo(t.todo, { at: new Date(at), tick: t.id });
      else if (await db.todos.get(t.todo)) { later.add(t.todo); continue; } // 库里有、内存里没有：没读全，下次再算
      if (useAppStore.getState().todoCompletions.some(c => c.tick === t.id)) got.push({ todo: t.todo, at });
    } catch (e) {
      console.warn('[widget] 桌面上勾的这一下没算成，下次再算', e);
      later.add(t.todo);
      continue;
    }
    try { await settleWidgetTicks([t.id]); } catch (e) {
      console.warn('[widget] 算好了没销掉，下次再销', e);
      break;
    }
  }
  // 原生那边等着一份把它们数进去了的快照，好把销过的真正删掉
  void pushWidgetSnapshotNow({ always: true });
  return got;
}
