/**
 * 系统小组件的数据快照通道（PRD_V2.6 §8；v2.7.0.6 第 5 轮升到 v2）。
 *
 * 【为什么必须有这一层】
 * 小组件跑在**独立进程**里，它读不到 IndexedDB，也起不了 WebView。
 * 所以真实工作量不是"画三个组件"，而是先建一条通道：
 * App 在前台时把组件需要的一小撮数据序列化好，交给原生侧存起来（Android SharedPreferences /
 * iOS App Group），组件只读那份快照。快照写进去的同时顺手广播一次刷新，否则组件要等到下一个
 * updatePeriodMillis（最短 30 分钟）才知道数据变了。
 *
 * 【v2：明日预演】
 * 组件过了零点就是旧的（日期、塔罗、任务、剩 N 天全是昨天的）。快照里现在带一份 `next`——
 * 按明天算好的同一套读数（日期 / 月相 / 明天该做的任务 / 剩 N 天减一 / 塔罗与运势为空 /
 * 连续天数按明天零点算），原生侧按当前日期在今天和明天之间挑；两份都过期就显示最后一份的内容，
 * 只把日期换成真实日期、塔罗复位成「今日未抽」、连续天数标成「待续」。
 *
 * 【往后几天的清单】（第 38 批 jj）
 * 清单能在桌面上勾了，几天没开 App 它也得是那天该做的事，不能拿前天的顶着。再往后 5 天只带清单和宣告卡（ahead）；
 * 一周都没开过，桌面上就只请人打开一次。
 *
 * 【为什么快照里带 channel / skin / tarotSet / accent】
 * 小组件不在 WebView 里，拿不到 CSS 变量。跟着皮肤走只能靠把这几样一起写进快照，由原生侧照着画：
 * channel 分不出蓝和粉（都是 p3），所以第 38 批 hh 加了 skin（五套皮肤的名字）；
 * tarotSet 是 App 里正在用的那套牌面（自定义主题可以自己挑）；accent 只有自定义主题真正用得上。
 *
 * 【隐私】
 * 快照只放**已经显示在首页上的聚合数字**：任务计数、月相、塔罗牌名、
 * 每日记录条数、宣告卡标题与进度。不放记录正文、不放记账、不放愿望、不放对话。
 * V2.7 起「清单」组件是唯一例外：它带任务标题与 BIG DEAL 标题——
 * 「显示具体任务信息」是用户点名要的能力，组件描述里写明会显示标题，
 * 加不加这一块由用户自己决定；其余组件维持只出聚合数字的口径。
 * 第 5 轮新增的三样也守同一条线：名片状态只有预设 emoji 与两三个字；一起进步只带
 * 伙伴昵称与那条约定的标题（本来就在清单里）；截止日只是日期。
 * 第 38 批 g 的「月历」同样只有数字：当月每天记了几条、哪天有几件事截止，不带标题。
 * 第 47 批 e 的「此刻」带天气：图标、说法、度数和取到的时刻，不带城市。
 * 第 48 批 b：开了「每小时取一次天气」的，KEY 和经纬度另走一条（utils/widgetSky），不混进快照。
 */
import { moonPhaseOf } from '@/utils/moonPhase';
import { useAppStore, toLocalDateKey } from '@/store';
import { getActivePack } from '@/themepack/runtime';
import { skinChannel, themeToChannel } from '@/ui/channel';
import { TAROT_BY_ID, FORTUNE_META } from '@/constants/tarot';
import { tarotSetOf, type TarotArtSet } from '@/constants/tarotArt';
import { STATUS_TTL_MS, statusPreset } from '@/constants/profileStatus';
import { pushSnapshot, widgetSupported } from '@/utils/nativeWidget';
import { calcCurrentStreak, streakDates } from '@/utils/streak';
import { pactTodayView, pickTogetherReminder } from '@/utils/pactLogic';
import { buildWidgetMonth, type WidgetMonth } from '@/utils/widgetMonth';
import { lastSky } from '@/utils/lastSky';
import { syncWidgetSky } from '@/utils/widgetSky';
import { isKeyRecord, pointsOf } from '@/components/records/kinds';
import { AGENDA_TITLE_MAX, buildAgendaDay, cut, daysBetween, rowsByTodo, type WidgetAgenda } from '@/utils/widgetAgenda';
import { todoDoneText } from '@/utils/todoCount';
import type { CoopPact, ThemeType, TodoCompletion } from '@/types';

/** 热力图取多少天（4×2 组件一行放得下 ~28 格） */
const HEAT_DAYS = 28;

/** 一天的读数：今天与「明日预演」共用同一形状 */
export interface WidgetDayView {
  dateKey: string;
  /** 日期显示用（原生侧不做 i18n，直接用这几个串） */
  day: string;
  monthEn: string;
  weekdayEn: string;
  /**
   * id 是给原生侧找图用的：小组件按 `assets/public/tarot/<tarotSet>/<id>.webp` 直接读牌面原图
   * （用户口径「抽完的塔罗牌就对应图片文件」），大牌小牌都有；读不到就画
   * 牌背。明日预演里恒为 null（明天还没抽）。
   */
  tarot: { id: string; name: string; roman: string; reversed: boolean } | null;
  /** 做完几件 / 一共几件：和首页今日任务同一个数 */
  todos: { done: number; total: number };
  moon: { name: string; illum: number; phase: number };
  /** 最近 HEAT_DAYS 天每天的记录条数（旧 → 新） */
  heat: number[];
  /**
   * 宣告卡：daysLeft = 距目标日几天（0=今天，负=已过）；null = 卡没设目标日。
   * mode（v2）= 卡的类型：deadline 是纯倒计时（组件直接读「剩 N 天」），todos 按任务完成度，both 两者都有
   */
  card: { title: string; percent: number; daysLeft: number | null; mode: 'deadline' | 'todos' | 'both' } | null;
  /** 当前连续天数（与首页 / 菜单同一口径：补记条目不算） */
  streak: number;
  /** 今日运势（首页「今日仪式」已经显示的那一档）；明日预演里恒为 null */
  fortune: { label: string; accent: string } | null;
  /** 「清单」组件的内容（见 utils/widgetAgenda） */
  agenda: WidgetAgenda;
  /**
   * 「月历」组件（第 38 批 g）：这一天所在自然月的按日数字（见 utils/widgetMonth）。
   * 放在一天的读数里而不是整份共用——月底那天的「明日预演」要带的是**下个月**。
   * 老的原生包不认识这个字段会直接忽略；新的原生包读到没有这个字段的旧快照，只画日历不标数字。
   */
  month: WidgetMonth;
}

export interface WidgetSnapshot extends WidgetDayView {
  /** 结构版本：原生侧按它兼容旧快照（v2 = 带 next / 截止日 / 状态 / 一起进步） */
  v: 2;
  /** 写入时刻（ms）——组件可据此显示"数据有点旧了" */
  at: number;
  /** 明日预演（见文件头） */
  next: WidgetDayView;
  /** 再往后几天的清单（见文件头），从后天起按日子排 */
  ahead: Array<Pick<WidgetDayView, 'dateKey' | 'todos' | 'agenda' | 'card'>>;
  /** 桌面上勾的、已经数进这份快照里的那几下：原生那边还没来得及销账的话，别再叠一遍（第 38 批 jj） */
  ticked: string[];
  /**
   * 五项属性的等级 + 该档满级。**只放数字、不放属性名**——
   * 属性名是用户自己起的，可能带私人色彩，而组件是摊在桌面上给旁人看的。
   * 组件把它画成五根迷你条，读的是"能力剖面"，不泄露任何文字。
   */
  levels: number[];
  maxLevel: number;
  /** 名片状态（预设 emoji + 两三个字）；until = 到期时刻 ms，过了原生侧自己收掉 */
  status: { emoji: string; label: string; until: number } | null;
  /**
   * 一起进步：今天最该提醒的那份约定（被催过的优先）。
   * state：nudged=对方催你了；partnerDone=对方已完成、你还没；mineDone=你完成了在等对方；
   * both=今天都完成了；none=都还没动
   */
  pact: { partner: string; title: string; state: 'nudged' | 'partnerDone' | 'mineDone' | 'both' | 'none' } | null;
  /** 「逆境试炼」开着没有：安卓常驻通知上那个「开始试炼」按它放不放（第 38 批 ii） */
  trial: boolean;
  /** 天气（「此刻」「日期牌」用）：首页那块点成「天气」，或者开了小组件自己取，并且取到过才有。at = 几点取的，放久了组件自己换回月亮 */
  sky: { icon: string; text: string; temp: number; at: number } | null;
  /** 影时间：周几（0 = 周日）、几点到几点；战斗关着就没有。组件按手机的钟自己判断这会儿是不是 */
  shadow: { days: number[]; from: number; to: number } | null;
  /** 夜间模式：组件读不到 CSS，只能跟着快照走（红频道永远 false：它本来就不进夜间） */
  dark: boolean;
  channel: 'p3' | 'p4' | 'p5' | 'neutral';
  /** 皮肤（第 38 批 hh）：组件的配色和造型按它挑；旧快照没有这一项时原生侧按 channel 猜 */
  skin: ThemeType;
  /** 牌面用哪一套（与星象页同一个口径，见 constants/tarotArt.tarotSetOf） */
  tarotSet: TarotArtSet;
  /** 强调色 hex（自定义主题整块组件的主色；其余皮肤原生侧自己有整套配色） */
  accent: string;
}

/** 月相读数统一到 utils/moonPhase（第 6 轮） */
const moonOf = moonPhaseOf;

/** 皮肤 → 强调色。与各皮肤 CSS 变量同值，硬编在这里是因为原生侧读不到 CSS。 */
const ACCENT: Record<ThemeType, string> = {
  red: '#c00008',
  yellow: '#f9a11b',
  blue: '#1b57ff',
  pink: '#e11d74',
  custom: '#6366f1',
};

const DAY_MS = 86400000;

/** 清单往后带几天（连今天） */
const AGENDA_DAYS = 7;

/** 一次快照里各天共用的几样：完成记录按任务分好、今天各条是几点做完的 */
interface Shared { today: string; pacts: CoopPact[]; rowsOf: (id: string) => TodoCompletion[]; doneAt: Map<string, number> }

function sharedOf(pacts: CoopPact[], today: string): Shared {
  const { todoCompletions, activities } = useAppStore.getState();
  const doneAt = new Map<string, number>();
  for (const a of activities) {
    const at = new Date(a.date).getTime();
    if (a.method === 'todo' && toLocalDateKey(new Date(at)) === today) doneAt.set(a.description, Math.max(at, doneAt.get(a.description) ?? 0));
  }
  return { today, pacts, rowsOf: rowsByTodo(todoCompletions), doneAt };
}

/** 清单和宣告卡：往后每一天都要的两样 */
function buildListDay(date: Date, sh: Shared): Pick<WidgetDayView, 'dateKey' | 'todos' | 'agenda' | 'card'> {
  const s = useAppStore.getState();
  const dateKey = toLocalDateKey(date);
  // 宣告卡：钉在首页那张优先，否则取第一张未归档的。
  // terminal 是退役的终端任务卡存表残留（TASKS_MERGE_PRD 批5），全 App 都按 !terminal 过滤
  const cards = s.callingCards.filter(c => !c.archived && !c.terminal);
  const hero = cards.find(c => c.pinned) ?? cards[0] ?? null;
  const prog = hero ? s.getCallingCardProgress(hero.id) : null;
  return {
    dateKey,
    ...buildAgendaDay({ todos: s.todos, rowsOf: sh.rowsOf, pacts: sh.pacts, day: dateKey, today: sh.today, doneAt: t => sh.doneAt.get(todoDoneText(t.title)) ?? 0 }),
    card: hero && prog
      ? {
        title: cut(hero.title, 40), percent: Math.round((prog.overallProgress ?? 0) * 100),
        daysLeft: hero.targetDate ? daysBetween(dateKey, hero.targetDate) : null, mode: hero.mode ?? 'both',
      }
      : null,
  };
}

/**
 * 算某一天的读数。今天用 store 的今日口径（进度 / 塔罗 / 运势）；
 * 明日预演：进度从零起（长期累计任务沿用今天的累计）、塔罗与运势为空、剩 N 天减一。
 */
function buildDayView(date: Date, sh: Shared): WidgetDayView {
  const s = useAppStore.getState();
  const list = buildListDay(date, sh);

  // 塔罗：只认当天这一张（组件上写着"今日塔罗"）；预演里恒空
  const dd = list.dateKey === sh.today && s.dailyDivination?.date === list.dateKey ? s.dailyDivination : null;
  const card = dd ? TAROT_BY_ID[dd.cardId] : undefined;

  // 热力图：先按日期 key 计数再展开成定长数组，避免 O(天数 × 活动数)；以 date 为最后一格
  const counts = new Map<string, number>(), points = new Map<string, number>(), stars = new Set<string>();
  for (const a of s.activities) {
    const k = toLocalDateKey(new Date(a.date));
    counts.set(k, (counts.get(k) ?? 0) + 1);
    points.set(k, (points.get(k) ?? 0) + pointsOf(a));
    if (isKeyRecord(a)) stars.add(k);
  }
  const heat: number[] = [];
  for (let i = HEAT_DAYS - 1; i >= 0; i--) {
    heat.push(counts.get(toLocalDateKey(new Date(date.getTime() - i * DAY_MS))) ?? 0);
  }

  return {
    ...list,
    day: String(date.getDate()).padStart(2, '0'),
    monthEn: date.toLocaleDateString('en-US', { month: 'short' }).toUpperCase(),
    weekdayEn: date.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase(),
    tarot: card ? { id: card.id, name: card.name, roman: card.roman ?? String(card.number), reversed: dd?.orientation === 'reversed' } : null,
    moon: moonOf(date),
    heat,
    // 明天零点的连续天数：今天有记录 → 链还在；今天没记 → 到明天就断了
    streak: calcCurrentStreak(streakDates(s.activities), date),
    fortune: dd?.fortune
      ? { label: FORTUNE_META[dd.fortune].label, accent: FORTUNE_META[dd.fortune].accent }
      : null,
    month: buildWidgetMonth(date, counts, s.todos, { points, stars }),
  };
}

/** 一起进步：今天最该提醒的那份约定 + 它的状态 */
function buildPact(pacts: CoopPact[], todayKey: string): WidgetSnapshot['pact'] {
  const s = useAppStore.getState();
  const pick = pickTogetherReminder(s.todos, pacts, todayKey, id => s.getTodayTodoProgress(id).isComplete);
  if (!pick) return null;
  const todo = s.todos.find(t => t.pact && t.title === pick.title && t.pact.partnerName === pick.partnerName);
  const p = todo?.pact ? pacts.find(x => x.id === todo.pact!.id) : undefined;
  let state: NonNullable<WidgetSnapshot['pact']>['state'] = pick.doneToday ? 'mineDone' : 'none';
  if (p && todo?.pact) {
    const me = p.fromId === todo.pact.partnerId ? p.toId : p.fromId;
    const v = pactTodayView(p, me, todayKey);
    state = v.nudgedMe && !v.mineDone ? 'nudged'
      : !v.mineDone ? (v.theirsDone ? 'partnerDone' : 'none')
        : (v.theirsDone ? 'both' : 'mineDone');
  } else if (pick.nudged && !pick.doneToday) {
    state = 'nudged';
  }
  return { partner: cut(pick.partnerName, 12), title: cut(pick.title, AGENDA_TITLE_MAX), state };
}

/** 从当前 store 状态组装快照。纯函数，不碰 IO；pacts 由调用方传入（避免与 cloudSocial 互相引用）。 */
export function buildWidgetSnapshot(pacts: CoopPact[] = []): WidgetSnapshot {
  const s = useAppStore.getState();
  const now = new Date();
  const later = (n: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, 0, 0, 0);
  const sh = sharedOf(pacts, toLocalDateKey(now));
  const today = buildDayView(now, sh);
  const weekAgo = toLocalDateKey(later(-AGENDA_DAYS - 1));

  const skin: ThemeType = s.user?.theme ?? 'blue';
  const channel = skinChannel(skin);

  // 名片状态：预设 emoji + 标签，24 小时后过期（原生侧到点自己收）
  let status: WidgetSnapshot['status'] = null;
  const ps = s.settings.profileStatus;
  const preset = statusPreset(ps?.id);
  if (ps && preset) {
    const until = new Date(ps.at).getTime() + STATUS_TTL_MS;
    if (Number.isFinite(until) && until > Date.now()) status = { emoji: preset.emoji, label: preset.label, until };
  }

  return {
    ...today,
    v: 2,
    at: Date.now(),
    next: buildDayView(later(1), sh),
    ahead: Array.from({ length: AGENDA_DAYS - 2 }, (_, i) => buildListDay(later(i + 2), sh)),
    ticked: s.todoCompletions.flatMap(c => (c.tick && c.date >= weekAgo ? [c.tick] : [])),
    levels: s.attributes.slice(0, 5).map(a => a.level),
    maxLevel: Math.max(1, s.settings.levelThresholds?.length ?? 5),
    status,
    pact: buildPact(pacts, today.dateKey),
    trial: s.settings.trialEnabled !== false,
    sky: s.settings.homeSkyMode === 'weather' || s.settings.weatherWidget ? lastSky() : null,
    shadow: s.settings.battleEnabled !== false ? { days: s.settings.battleShadowTimeDays ?? [5, 6, 0], from: s.settings.battleShadowTimeStart ?? 20, to: s.settings.battleShadowTimeEnd ?? 7 } : null,
    // 红频道本来就不进夜间（ui/channel.syncDarkClass 同一条规则）：组件也不该自己变黑
    dark: !!s.settings.darkMode && channel !== 'p5',
    channel,
    skin,
    // 朴素界面只换版式，牌还是这个主题色自己的那套
    tarotSet: tarotSetOf(themeToChannel(skin), s.settings.customTarotSet),
    accent: getActivePack()?.colors?.light.accent ?? (skin === 'custom' ? (s.settings.customThemeColor || ACCENT.custom) : ACCENT[skin]),
  };
}

/** 上一次真正推下去的内容——一样就不写，省得每次 loadData 都惊动组件进程 */
let lastPushed = '';
let pushTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * 把快照推给原生侧。Web 环境直接 no-op。
 * 连发合并：一次操作往往连着几次写库（loadData 一次、通知重排一次），300ms 内只推最后一次。
 *
 * 失败一律吞掉：小组件是锦上添花，任何原生异常都不该冒泡到正常使用路径上。
 */
export function pushWidgetSnapshot(): Promise<void> {
  if (!widgetSupported()) return Promise.resolve();
  return new Promise(resolve => {
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      pushTimer = null;
      void pushWidgetSnapshotNow().finally(resolve);
    }, 300);
  });
}

/** 立刻推（切到后台时用：等不了 300ms）。always = 没变化也推：桌面上勾的刚算进来，原生要等到一份新的才删掉它们 */
export async function pushWidgetSnapshotNow({ always = false } = {}): Promise<void> {
  if (!widgetSupported()) return;
  try {
    if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; }
    await syncWidgetSky();
    let pacts: CoopPact[] = [];
    try {
      const { useCloudSocialStore } = await import('@/store/cloudSocial');
      pacts = useCloudSocialStore.getState().pacts;
    } catch { /* 社交层没起来就当没有约定 */ }
    const snap = buildWidgetSnapshot(pacts);
    // at 每次都不同，比对时要摘掉，否则永远"有变化"
    const fingerprint = JSON.stringify({ ...snap, at: 0 });
    if (fingerprint === lastPushed && !always) return;
    lastPushed = fingerprint;
    await pushSnapshot(JSON.stringify(snap));
  } catch {
    lastPushed = ''; // 没推成的不算推过，下回照推
    /* 没装插件 / 旧版原生包 / 权限异常 —— 静默 */
  }
}
