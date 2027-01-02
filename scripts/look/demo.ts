/**
 * 示例数据：给 npm run theme:look 拍照用。页面空着的时候看不出一份包好不好看。
 * 在浏览器里跑（开发服务器现编译），写进本机的库，和真的用过三个星期一样；不进 App。
 */
import { db } from '@/db';
import { toLocalDateKey, useAppStore } from '@/store';
import { CATEGORY_KEYS } from '@/utils/ledgerFormat';
import { markNewsSeen } from '@/utils/news';
import type { Activity, AttributeId, CallingCard, Confidant, LedgerEntry, Todo, TodoCompletion, WeeklyGoal } from '@/types';

const DAY = 864e5;
const KEYS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];
const WORDS: Array<[string, AttributeId, number]> = [
  ['晨跑四公里', 'guts', 2], ['读完《人间失格》最后两章', 'knowledge', 3], ['帮同事改了一版方案', 'kindness', 2], ['和朋友去看了展', 'charm', 2], ['练琴四十分钟', 'dexterity', 2],
  ['整理了书架', 'dexterity', 1], ['背了三十个单词', 'knowledge', 1], ['给家里打了电话，聊了一个小时，妈妈说楼下的桂花开了', 'kindness', 2], ['第一次当众讲完一整个项目', 'guts', 4], ['学会了拉花，虽然像一片叶子', 'dexterity', 2],
];
/** 这些都是「用户自己写的字」：长了本来就该省略，量的时候不算放不下 */
export const OWN_WORDS = ['有里', '考研初试', '把前面三年都赢回来', '许老师', '阿岚', '妈妈', '小满', '楼下便利店的店员小哥', '牛肉面', '便利店咖啡', '地铁', '电影票', '洗衣液', '工资', '招商银行', '微信钱包'];

export const fillDemo = async (): Promise<string[]> => {
  if (!useAppStore.getState().user) await useAppStore.getState().createUser('有里');
  const userId = useAppStore.getState().user!.id, now = Date.now(), ago = (n: number): Date => new Date(now - n * DAY), key = (n: number): string => toLocalDateKey(ago(n));
  const none = Object.fromEntries(KEYS.map((k) => [k, 0])) as Activity['pointsAwarded'];

  await db.activities.bulkPut(Array.from({ length: 26 }, (_, i): Activity => {
    const [description, k, n] = WORDS[i % WORDS.length];
    return { id: `demo-a${i}`, userId, date: new Date(now - i * DAY * 0.8 - 36e5), description, method: 'local', important: i === 1 || i === 8, pointsAwarded: { ...none, [k]: n } };
  }));
  const levels: Array<[number, number]> = [[5, 128], [3, 64], [4, 92], [6, 171], [2, 31]];
  await db.attributes.bulkPut((await db.attributes.toArray()).map((a, i) => ({ ...a, level: levels[i % 5][0], points: levels[i % 5][1] })));

  const todo = (id: string, title: string, attribute: AttributeId, points: number, more: Partial<Todo> = {}): Todo =>
    ({ id, title, attribute, points, frequency: 'single', repeatDaily: true, isLongTerm: false, isActive: true, important: false, createdAt: ago(5), ...more }) as Todo;
  const todos = [
    todo('demo-big', '把毕业论文写完', 'knowledge', 5, { isBigDeal: true, deadline: key(-12), steps: [{ id: 's1', title: '定题目', done: true, source: 'manual' }, { id: 's2', title: '查二十篇文献并整理成表格', done: false, source: 'manual' }, { id: 's3', title: '写初稿', done: false, source: 'manual' }] }),
    todo('demo-1', '晨跑三公里', 'guts', 2, { important: true }), todo('demo-2', '读二十页书', 'knowledge', 2), todo('demo-3', '练琴半小时', 'dexterity', 1, { deadline: key(0) }),
    todo('demo-4', '给绿植浇水', 'kindness', 1, { frequency: 'count', targetCount: 3 }), todo('demo-5', '把上个月所有的账单整理成一张表格发给妈妈并确认没有遗漏', 'charm', 3, { deadline: key(-20) }),
    todo('demo-6', '整理相册', 'kindness', 3, { isActive: false, repeatDaily: false, archivedAt: ago(3), completedAt: ago(3) }),
  ];
  await db.todos.bulkPut(todos);
  await db.todoCompletions.bulkPut([{ id: 'demo-c1', todoId: 'demo-2', date: key(0), count: 1 }, { id: 'demo-c2', todoId: 'demo-4', date: key(0), count: 1 }] as TodoCompletion[]);
  await db.callingCards.put({ id: 'demo-g1', title: '考研初试', subtitle: '把前面三年都赢回来', mode: 'deadline', startDate: key(18), targetDate: key(-12), tone: 'lines', pinned: true, archived: false, createdAt: ago(18) } as CallingCard);
  const wd = new Date(now).getDay() || 7;
  await db.weeklyGoals.put({ id: 'demo-w', weekStart: key(wd - 1), weekEnd: key(wd - 7), reward: '周末去看海', completed: false, createdAt: ago(wd - 1), goals: [{ type: 'activity_count', attribute: 'guts', target: 6, current: 2 }, { type: 'todo_count', target: 10, current: 4 }, { type: 'total_points', target: 36, current: 21 }] } as unknown as WeeklyGoal);

  const mate = (id: string, name: string, arcanaId: string, intimacy: number, intimacyPoints: number, skillAttribute: AttributeId, description: string): Confidant =>
    ({ id, userId, source: 'offline', name, arcanaId, orientation: 'upright', description, aiInterpretation: '', aiAdvice: '', intimacy, intimacyPoints, skillAttribute, buffs: [], decayEnabled: false, starShiftCharges: 1, createdAt: ago(60), updatedAt: ago(1) }) as Confidant;
  await db.confidants.bulkPut([
    mate('demo-m1', '许老师', 'hierophant', 8, 90, 'knowledge', '高中班主任，毕业以后每年都会写一封信。'), mate('demo-m2', '阿岚', 'sun', 6, 52, 'guts', '晨跑搭子，嘴上不饶人，其实比谁都热心。'),
    mate('demo-m3', '妈妈', 'empress', 5, 31, 'kindness', '每周日晚上通一次电话。'), mate('demo-m4', '楼下便利店的店员小哥', 'chariot', 2, 11, 'charm', '每次加班回来都会多说一句辛苦了。'), mate('demo-m5', '小满', 'moon', 1, 4, 'dexterity', ''),
  ]);

  const spend: Array<[string, number, number]> = [['牛肉面', 24, 0], ['地铁', 6, 0], ['便利店咖啡', 12.5, 1], ['电影票', 39.9, 1], ['洗衣液', 46.8, 2], ['牛肉面', 26, 3], ['地铁', 6, 4], ['专业书两本', 88, 5], ['和朋友吃火锅', 132, 7], ['打车回家', 28.4, 9]];
  const row = (i: number, n: number, more: Partial<LedgerEntry>): LedgerEntry => ({ id: `demo-l${i}`, currency: 'CNY', source: 'manual', amount: 0, direction: 'expense', date: key(n), createdAt: new Date(now - n * DAY - i * 1000), channel: '微信钱包', ...more }) as LedgerEntry;
  await db.ledgerEntries.bulkPut([...spend.map(([note, amount, n], i) => row(i, n, { note, amount, type: CATEGORY_KEYS[i % CATEGORY_KEYS.length] as LedgerEntry['type'] })), row(50, 6, { direction: 'income', incomeType: 'labor', amount: 5200, note: '工资', channel: '招商银行' } as Partial<LedgerEntry>)]);
  const period = key(0).slice(0, 7);
  await db.budgets.put({ id: period, period, monthlyLimit: 4200 } as Parameters<typeof db.budgets.put>[0]);

  await useAppStore.getState().updateSettings({ starter: undefined, ledgerEnabled: true, splashWhen: 'never' });
  // 月初结算、更新提示都当作看过了，别挡着页面
  await useAppStore.getState().confirmLedgerPeriod();
  markNewsSeen();
  return [...WORDS.map(([w]) => w), ...todos.flatMap((t) => [t.title, ...(t.steps ?? []).map((s) => s.title)]), ...OWN_WORDS];
};
