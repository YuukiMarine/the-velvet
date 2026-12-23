/**
 * 同步给人看的说法（第 38 批 gg）——纯函数。
 *
 * 「同步记录」里要写清楚一条是什么、两边各是什么样：「背单词　每天 40 次 / 每天 30 次」。
 * 说得出口的改动才记进去：没有名字的字段（自动维护的标记、缓存）直接用新的，不拿来烦人。
 */
import { commas } from '@/utils/health';
import { isDate, toTime } from './syncMerge';

type Row = Record<string, unknown>;

/** 要用到的名字（属性名是用户自己起的） */
export interface SyncWordCtx { attr: (id: string) => string }

/** 一类东西叫什么（说给人听的，不是表名） */
export const TABLE_LABELS: Record<string, string> = {
  users: '档案', attributes: '点数', activities: '记录', achievements: '成就', skills: '技能',
  dailyEvents: '每日事件', dailyDivinations: '每日塔罗', longReadings: '中长期占卜', fateGlimpses: '窥探命运',
  settings: '设置', todos: '任务', todoCompletions: '打卡', summaries: '成长总结', weeklyGoals: '本周目标',
  personas: '面具', shadows: '心魔', battleStates: '战场', strata: '高塔', confidants: '同伴', confidantEvents: '同伴互动',
  counselArchives: '谏言', callingCards: '倒计时', wishes: '愿望',
  navigatorPresets: '助手人格', navigatorMemos: '助手记忆', navigatorSessions: '助手相处记录', stamps: '岁时印章', quests: '委托',
};
export const tableLabel = (key: string): string => TABLE_LABELS[key] ?? key;

/**
 * 「上去 3 条、下来 2 条」数的是哪些：用户自己写下 / 做过的东西。
 * 点数、设置、成就进度这些是跟着变的，不算「条」——记一笔会同时动五六张表，全数进去就看不懂了。
 */
const COUNTED: ReadonlySet<string> = new Set(['activities', 'dailyDivinations', 'longReadings', 'fateGlimpses', 'todos', 'summaries', 'weeklyGoals',
  'confidants', 'counselArchives', 'callingCards', 'wishes', 'navigatorPresets', 'navigatorMemos', 'stamps']);
export const countsTable = (table: string): boolean => COUNTED.has(table);
export const countsAsOne = (table: string, row: Row): boolean =>
  COUNTED.has(table) && !(table === 'activities' && row.category === 'level_up');

const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const cut = (v: unknown, n = 18): string => { const s = text(v).replace(/\s+/g, ' '); return s.length > n ? `${s.slice(0, n)}…` : s; };
const pad = (n: number): string => String(n).padStart(2, '0');
const day = (v: unknown): string => {
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)) return `${Number(v.slice(5, 7))} 月 ${Number(v.slice(8, 10))} 日`;
  const t = toTime(v);
  if (!t) return '';
  const d = new Date(t);
  return `${d.getMonth() + 1} 月 ${d.getDate()} 日`;
};
const clock = (v: unknown): string => { const t = toTime(v); if (!t) return ''; const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/** 这一行叫什么：任务名 / 记录写了什么 / 同伴的名字…… */
export function rowTitle(table: string, row: Row): string {
  const pick = (...keys: string[]): string => {
    for (const k of keys) { const t = text(row[k]); if (t) return t; }
    return '';
  };
  switch (table) {
    case 'dailyDivinations': return `${day(row.date)}的塔罗`;
    case 'weeklyGoals': return `${day(row.weekStart)}那周的目标`;
    case 'summaries': return pick('label') || '成长总结';
    case 'users': case 'settings': case 'battleStates': return tableLabel(table);
    case 'navigatorMemos': return cut(row.text, 24) || tableLabel(table);
    default: return cut(pick('title', 'name', 'label', 'description', 'question', 'summary', 'narrative'), 24) || tableLabel(table);
  }
}

const WEEK = '日一二三四五六';
/** 任务多久做一次 */
function freqText(r: Row): string {
  const n = Number(r.targetCount) || 1;
  const days = Array.isArray(r.weekdays) ? [...(r.weekdays as number[])].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)) : [];
  const when = days.length && days.length < 7 ? `每周${days.map(d => WEEK[d]).join('、')}` : r.repeatDaily || days.length === 7 ? '每天' : '';
  const walk = Number(r.stepGoal) || 0;
  if (walk) return `${when || '一次'}走到 ${commas(walk)} 步`; // 数步数的（第 38 批 kk）
  if (r.frequency !== 'count') return when || '做一次';
  if (r.isLongTerm) return `一共 ${n} 次`;
  return when ? `${when} ${n} 次` : `做 ${n} 次`;
}
const doneText = (r: Row): string => (r.fulfilledAt || r.status === 'done' ? '已实现' : r.completedAt ? '已完成' : r.archivedAt || r.archived || r.status === 'archived' ? '已归档' : '进行中');
const THEMES: Record<string, string> = { blue: '蓝色', yellow: '黄色', red: '红色', pink: '粉色', custom: '自定义' };
const onOff = (v: unknown): string => (v === true ? '开着' : '关着');

function pointsText(r: Row, w: SyncWordCtx): string {
  const out: string[] = [];
  if (r.pointsAwarded && typeof r.pointsAwarded === 'object') {
    for (const [id, n] of Object.entries(r.pointsAwarded as Record<string, number>)) if (n) out.push(`${w.attr(id)} ${n > 0 ? '+' : ''}${n}`);
  } else if (r.attribute) {
    out.push(`${w.attr(String(r.attribute))} +${Number(r.points) || 0}`);
    for (const b of (Array.isArray(r.extraBoosts) ? r.extraBoosts : []) as Array<{ attribute: string; points: number }>) out.push(`${w.attr(b.attribute)} +${b.points}`);
  }
  const min = Math.round(Number((r.trial as { sec?: number } | undefined)?.sec ?? 0) / 60);
  if (min) out.push(`${min} 分钟`);
  return out.join('、') || '不加点';
}
function goalText(goals: unknown, w: SyncWordCtx): string {
  if (!Array.isArray(goals)) return '';
  return (goals as Array<{ type?: string; attribute?: string; target?: number }>).map(g => {
    const n = Number(g.target) || 0, a = g.attribute ? w.attr(g.attribute) : '';
    switch (g.type) {
      case 'activity_count': return `${a ? `${a}类` : ''}记录 ${n} 条`;
      case 'todo_count': return `任务 ${n} 次`;
      case 'attr_points': return `${a} +${n}`;
      case 'total_points': return `总点数 +${n}`;
      case 'focus_minutes': return `专注 ${n} 分钟`;
      default: return '';
    }
  }).filter(Boolean).join('、');
}

type Say = (r: Row, w: SyncWordCtx, k: string) => string;
const say = (n = 18): Say => (r, _w, k) => cut(r[k], n) || '空着';
/**
 * 每一处改动怎么说。键 = 字段名，或 syncRows 里一起走的那一组的名字；数组里的一项写成「steps.title」，对象里的一项写成「attributeNames.*」。
 * 不在这里的 = 说不出口的，合并时直接用新的，不进记录。
 */
const WORDS: Record<string, Record<string, Say>> = {
  users: { name: say(), theme: r => THEMES[String(r.theme)] ?? '' },
  activities: { description: say(24), date: r => `${day(r.date)} ${clock(r.date)}`, worth: pointsText, important: r => (r.important ? '重要' : '普通') },
  achievements: { title: say(), description: say() },
  skills: { name: say(), description: say() },
  todos: {
    title: say(), currentState: say(), freq: freqText, worth: pointsText, state: doneText, 'steps.title': say(),
    due: r => (r.deadline ? `${day(r.deadline)}${r.deadlineTime ? ` ${String(r.deadlineTime)}` : ''}截止` : '没有截止日'),
    startDate: r => (r.startDate ? `${day(r.startDate)}开始` : '马上开始'),
    important: r => (r.important ? '重要' : '普通'),
  },
  callingCards: {
    title: say(), subtitle: say(), state: doneText,
    days: r => {
      const n = Array.isArray(r.linkedTodoIds) ? r.linkedTodoIds.length : 0;
      return [r.targetDate ? day(r.targetDate) : '', n ? `${n} 条任务` : ''].filter(Boolean).join('、') || '没定日子';
    },
  },
  wishes: {
    title: say(), note: say(), currentState: say(), state: doneText, 'steps.title': say(),
    progress: r => (typeof r.progressPct === 'number' ? `进度 ${Math.round(r.progressPct)}%` : '还没评估'),
  },
  summaries: { letter: r => cut(r.content, 22) },
  weeklyGoals: { goals: (r, w) => goalText(r.goals, w), reward: say() },
  confidants: { name: say(), words: r => cut(r.description, 22) || '空着' },
  navigatorPresets: { name: say(), personaPrompt: say(22) },
  navigatorMemos: { text: say(26) },
  settings: {
    'attributeNames.*': (r, _w, k) => cut(r[k]) || '空着',
    curve: r => (r.levelDifficulty === 'hard' ? '困难' : r.levelDifficulty === 'easy' ? '简单' : Array.isArray(r.levelThresholds) ? `${r.levelThresholds.length} 级` : ''),
    customThemeColor: r => text(r.customThemeColor),
    darkMode: r => onOff(r.darkMode), notificationsEnabled: r => onOff(r.notificationsEnabled), countercurrent: r => onOff(r.countercurrentEnabled),
    'notificationSlots.time': r => text(r.time), currency: r => text(r.currency),
    navigatorTemperament: r => ({ auto: '自适应', reserved: '内敛', natural: '自然', open: '外放' } as Record<string, string>)[String(r.navigatorTemperament)] ?? '',
  },
  /** 爬塔那一套（区层 / 心魔 / 面具 / 当前血量）是一个整体，换也是整套换 */
  battle: { world: r => text(r.where) },
};
/** 设置 / 档案里的一处改动没有「这一条的名字」，用这处改动叫什么来当标题 */
const TITLES: Record<string, string> = {
  'users.name': '名字', 'users.theme': '皮肤',
  'settings.curve': '升级难度', 'settings.customThemeColor': '自定义颜色', 'settings.darkMode': '夜间模式', 'settings.notificationsEnabled': '提醒',
  'settings.countercurrent': '逆流', 'settings.notificationSlots.time': '提醒时间', 'settings.currency': '货币', 'settings.navigatorTemperament': '助手性格',
};

const wordOf = (table: string, u: string): { say: Say; field: string } | null => {
  const map = WORDS[table];
  if (!map) return null;
  const field = u.slice(u.lastIndexOf('.') + 1);
  const hit = map[u] ?? (u.includes('.') ? map[`${u.slice(0, u.lastIndexOf('.'))}.*`] : undefined);
  return hit ? { say: hit, field } : null;
};

/** 一处改动给人看的样子；说不出口的返回空串 */
export function partText(table: string, u: string, value: Row, w: SyncWordCtx): string {
  const hit = wordOf(table, u);
  return hit ? hit.say(value, w, hit.field) : '';
}
/** 设置 / 档案里这处改动叫什么（属性名带上是哪一项） */
export function partTitle(table: string, u: string, w: SyncWordCtx): string {
  if (u.startsWith('attributeNames.')) return `属性名 · ${w.attr(u.slice('attributeNames.'.length))}`;
  return TITLES[`${table}.${u}`] ?? tableLabel(table);
}
/** 值不值得留着让人换回来：说得出口，而且两边说出来不一样 */
export function worthKeeping(table: string, u: string, now: Row, was: Row, w: SyncWordCtx = { attr: id => id }): boolean {
  const a = partText(table, u, now, w), b = partText(table, u, was, w);
  return a !== '' && b !== '' && a !== b;
}

/** 「刚刚 / 12 分钟前 / 3 小时前 / 昨天 / 5 天前 / 12 月 5 日」 */
export function agoText(t: number | Date | null | undefined, now = Date.now()): string {
  if (t == null) return '还没有';
  const ms = isDate(t) ? t.getTime() : t;
  const d = now - ms;
  if (d < 60_000) return '刚刚';
  if (d < 3600_000) return `${Math.floor(d / 60_000)} 分钟前`;
  if (d < 86400_000 && new Date(ms).getDate() === new Date(now).getDate()) return `${Math.floor(d / 3600_000)} 小时前`;
  const a = new Date(now), b = new Date(ms);
  const days = Math.round((new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime() - new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime()) / 86400_000);
  if (days <= 1) return '昨天';
  if (days < 30) return `${days} 天前`;
  return b.getFullYear() === a.getFullYear() ? `${b.getMonth() + 1} 月 ${b.getDate()} 日` : `${b.getFullYear()} 年 ${b.getMonth() + 1} 月 ${b.getDate()} 日`;
}
