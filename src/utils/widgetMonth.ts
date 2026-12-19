/**
 * 「月历」小组件的按日数字（第 38 批 g）。
 *
 * 纯函数、不碰 store / IO——快照通道（widgetSnapshot.ts）一 import 就会连带打开数据库，
 * 这一段单独放出来，单测可以直接喂数据。
 *
 * 【口径】
 *   · rec：当天的记录条数，按记录的**本地**日期计（和热力条、App 里的月历同一口径）；
 *   · due：当天截止的任务数——进行中、未归档、设了截止日（和 App 里月历的截止标记同一口径）。
 * 【隐私】只有数字：哪天记了几条、哪天有几件事截止。不带任何标题，和「今日」「征途」同一条线。
 */
export interface WidgetMonth {
  /** 这些数字属于哪个月（YYYY-MM）。原生侧靠它判断「过期快照还能不能拿来标这个月」 */
  ym: string;
  /** 下标 0 = 1 号 */
  rec: number[];
  /** 下标 0 = 1 号 */
  due: number[];
}

const pad2 = (n: number): string => String(n).padStart(2, '0');

/**
 * @param date   读数那一天（只用它的本地年 / 月）
 * @param counts 本地日期 key（YYYY-MM-DD）→ 当天记录条数
 * @param todos  全部任务（只读 deadline / isActive / archivedAt 三个字段）
 */
export function buildWidgetMonth(
  date: Date,
  counts: ReadonlyMap<string, number>,
  todos: ReadonlyArray<{ deadline?: string; isActive: boolean; archivedAt?: unknown }>,
): WidgetMonth {
  const y = date.getFullYear();
  const m = date.getMonth();
  const days = new Date(y, m + 1, 0).getDate();
  const ym = `${y}-${pad2(m + 1)}`;

  const rec: number[] = [];
  for (let d = 1; d <= days; d++) rec.push(Math.max(0, counts.get(`${ym}-${pad2(d)}`) ?? 0));

  const due: number[] = new Array<number>(days).fill(0);
  for (const t of todos) {
    const dl = t.deadline;
    if (!dl || !t.isActive || t.archivedAt) continue;
    // 截止日是 YYYY-MM-DD；格式不对（旧数据 / 脏数据）就当没有，不让一条坏数据带歪整个月
    if (dl.length < 10 || dl.slice(0, 7) !== ym || dl[7] !== '-') continue;
    const d = Number(dl.slice(8, 10));
    if (Number.isInteger(d) && d >= 1 && d <= days) due[d - 1] += 1;
  }
  return { ym, rec, due };
}
