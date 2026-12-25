/**
 * notifications.ts — F2a 本地通知服务
 *
 * 本地通知由系统提前排程，到点触发时 WebView 多半未运行、IndexedDB 不可读，
 * 因此无法字面「触发时生成内容」。本模块采用业界标准的「提前排程快照 + 前台重排」：
 *   - 调用方（store.syncNotifications）在 App 打开 / 切前台 / 改设置 / 关键数据变动时，
 *     传入当前端上状态快照 NotifSnapshot；
 *   - 本模块据此算出未来 N 天 × 启用时段应推送的提醒，cancel 旧的、schedule 新的；
 *   - 文案在「排程时」由快照烤好，靠「每次前台必重排」保持新鲜（条件已满足→重排时自然不再出现）。
 *
 * 仅在原生平台（Android；iOS 待 F1 原生包）真正排程；Web 端为 no-op。
 */
import type { LocalNotificationSchema } from '@capacitor/local-notifications';
import { isNative } from './native';
import type { AttributeId, AttributeNames, NotifContentType, NotifSlot } from '@/types';

/** 我们「拥有」的通知 ID 段：base + dayOffset*10 + slotIndex。重排时只 cancel 本段。 */
const NOTIF_ID_BASE = 41000;
/** 即时测试通知用的固定 ID（不参与排程窗口） */
const NOTIF_ID_TEST = NOTIF_ID_BASE + 999;
/** 提前排程窗口（天） */
export const NOTIF_WINDOW_DAYS = 7;
/** 每天最多排程的时段数（ID 段步长为 10，留余量） */
const MAX_SLOTS = 8;

/** 正在试炼时到点的提醒：走完以后隔这么久再响，几条就一条条隔开 */
const AFTER_TRIAL_MS = 5 * 60_000;

export type NotifPermission = 'granted' | 'denied' | 'prompt';

/** 排程所需的端上状态快照——由 store 在调用前一次性取好，保持本模块与 store 解耦。 */
export interface NotifSnapshot {
  enabled: boolean;
  slots: NotifSlot[];
  attributeNames: AttributeNames;
  /** 今日塔罗是否已抽 */
  tarotDrawnToday: boolean;
  /**
   * 从今天起往后每天，清单上还有几件没做（第 38 批 jj）：和首页、桌面「清单」同一个数。
   * 以前往后几天的也写今天剩下的件数，还把 BIG DEAL、今天不该做的都数了进去。
   */
  todosLeft: readonly number[];
  /** 明日将逆流扣减的属性 id（store.getCountercurrentWarnings 结果） */
  countercurrentWarnings: AttributeId[];
  /**
   * 要提醒「可以查看了」的那份新总结（v2.7.0.6：写好 7 天内、未读、推送还没送达过）。
   * null = 没有要提醒的。每份报告只推一次——排过的时刻一过就算送达（见 utils/reportNotice）。
   */
  summaryNotice?: { id: string } | null;
  /** 今天是否已有任何记录（非系统类活动）；用于「提醒记录」 */
  loggedToday: boolean;
  /** 正在逆境试炼（第 38 批 y）：大概要忙到什么时候。这之前到点的提醒挪到走完以后，别打断自己开的那一场 */
  busyUntil?: number | null;
  /** 已经因为试炼挪过、还没响的那几条（computeAndSchedule 自己从记账里取） */
  moved?: readonly MovedNotif[];
  /** 委托板（第 6 轮）：解锁了才在周一提「本周委托刷新了」 */
  questBoardUnlocked?: boolean;
  /** 本周三张都领了就不用提 */
  questsAllClaimedThisWeek?: boolean;
  /** 组织（第 7 轮）：还有组织这一场会议没写下周目标（周日提醒用）；不在组织里就是 null */
  orgMeeting?: { orgName: string } | null;
  /**
   * 一起进步（v2.7.0.6）：要提醒的那份约定（被催过的优先）。null = 没有进行中的约定。
   * 触发时 App 多半没在跑，对方后来才催的要等下次打开 App 重排才能写进文案（档 2 的后台刷新另补一条）。
   */
  together?: {
    partnerName: string;
    title: string;
    /** 约好的是哪条任务：在桌面上勾完了，原生就不再催这一句 */
    todoId: string;
    /** 今天被对方催过（只影响今天的文案） */
    nudged: boolean;
    /** 今天已经完成（只剩以后的日子要提醒） */
    doneToday: boolean;
    /** 往后还要提醒几天：每日打卡按剩余天数（不设期限记满窗口），一次性目标按距截止日 */
    daysAhead: number;
  } | null;
  /**
   * 助手口吻文案（v2.7 notifVoice）：当日缓存的 AI 生成文案，按类覆盖内置文案库。
   * 只用于 day ≤ 1（今明两天）——一周后的排程还念今天的口吻会串味，远日留给模板；
   * null/缺类一律回内置库，链路零依赖。
   */
  aiCopy?: Partial<Record<NotifContentType, NotifText>> | null;
  /**
   * iPhone 桌面上摆着能勾的「清单」（第 38 批 jj）：到点的时候勾过了没有，现在说不准；系统又不让小组件去改排好的通知。
   * 那就不下断语，改成问一句（ASK）。安卓不用：它到点前自己会改口（NotifSay）
   */
  unsure?: boolean;
}

// ── 平台 / 权限 ────────────────────────────────────────────

/** 当前平台是否支持本地通知（仅原生；iOS 待 F1）。 */
export function notifPlatformSupported(): boolean {
  return isNative();
}

function mapPerm(display: string): NotifPermission {
  if (display === 'granted') return 'granted';
  if (display === 'denied') return 'denied';
  return 'prompt'; // 'prompt' | 'prompt-with-rationale'
}

/** 查询当前通知权限（不弹窗）。Web 端恒为 'denied'。 */
export async function getNotifPermission(): Promise<NotifPermission> {
  if (!isNative()) return 'denied';
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const res = await LocalNotifications.checkPermissions();
    return mapPerm(res.display);
  } catch {
    return 'denied';
  }
}

/** 向系统申请通知权限（会弹窗，Android 13+）。Web 端恒为 'denied'。 */
export async function requestNotifPermission(): Promise<NotifPermission> {
  if (!isNative()) return 'denied';
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const res = await LocalNotifications.requestPermissions();
    return mapPerm(res.display);
  } catch {
    return 'denied';
  }
}

// ── Velvet 文案库 ─────────────────────────────────────────
// 触发时无法读数据，故内容在排程时烤好。

export interface NotifText { title: string; body: string; }
interface CopyCtx {
  /** 清单上还有几件没做；留给原生的底稿里是 {n} */
  n: string;
  attrNames: string;
  /** 一起进步：好友名 / 任务 / 今天是否被催过 */
  pactPartner: string;
  pactTitle: string;
  pactNudged: boolean;
  /** 组织（第 7 轮）：还没写下周目标的那个组织 */
  orgName: string;
}
type CopyFn = (ctx: CopyCtx) => NotifText;

// @copy
const COPY: Record<NotifContentType, CopyFn[]> = {
  meeting: [
    (c) => ({ title: '周日会议', body: `今天是「${c.orgName}」的周日会议：给这周打个分，写一句下周目标。` }),
    (c) => ({ title: `「${c.orgName}」开会了`, body: '写一句下周想做到的事就行。' }),
  ],
  quests: [
    () => ({ title: '委托板', body: '新的一周，委托板换了三张新委托，有空来看看。' }),
    () => ({ title: '本周委托', body: '本周的三张委托贴出来了，做完记得来领。' }),
  ],
  tarot: [
    () => ({ title: '靛蓝色房间', body: '客人，今日的塔罗尚未翻开……命运在等你窥探。' }),
    () => ({ title: '今日塔罗', body: '牌阵已为你铺好。来翻开属于今天的那一张吧。' }),
    () => ({ title: '靛蓝色房间', body: '黎明的牌面尚未翻开。今天的指引要现在揭晓吗？' }),
  ],
  todos: [
    (c) => ({ title: '夜间结算', body: `还有 ${c.n} 件修行未竟。今夜，要不要再走一步？` }),
    (c) => ({ title: '今日待办', body: `还剩 ${c.n} 件。做不完的，改到明天也行。` }),
  ],
  countercurrent: [
    (c) => ({ title: '逆流预警', body: `你的「${c.attrNames}」已数日沉睡，明日将悄然退潮。要在今夜唤醒它吗？` }),
    (c) => ({ title: '暗流将至', body: `「${c.attrNames}」连日无增长——明天它会逆流而下。现在还来得及。` }),
  ],
  summary: [
    () => ({ title: '成长总结', body: '上一期的总结写好了，在记录页。' }),
    () => ({ title: '新的回响', body: '你的旅程被记成了一篇总结。点开看看这段时间的自己吧。' }),
  ],
  together: [
    (c) => (c.pactNudged
      ? { title: `${c.pactPartner}催你了`, body: `「${c.pactTitle}」今天还没完成，Ta 在等你。` }
      : { title: '一起进步', body: `和${c.pactPartner}约好的「${c.pactTitle}」，今天还没完成。` }),
    (c) => (c.pactNudged
      ? { title: `${c.pactPartner}催你了`, body: `约好的「${c.pactTitle}」，还差你这一份。` }
      : { title: '一起进步', body: `${c.pactPartner}在等你——「${c.pactTitle}」今天还差一步。` }),
  ],
  record: [
    () => ({ title: '夜间结算', body: '客人，今天还没有在房间里留下痕迹……此刻的你在做什么呢？' }),
    () => ({ title: '今日记录', body: '今天还未留下痕迹，睡前记一条？' }),
    () => ({ title: '靛蓝色房间', body: '房间为你留着灯。今天的故事，还没有人书写。' }),
  ],
};

/** 说不准今天做过没有的时候（NotifSnapshot.unsure）：问一句，不说「还没」 @copy */
const ASK: Partial<Record<NotifContentType, CopyFn[]>> = {
  todos: [
    () => ({ title: '夜间结算', body: '今天的清单，都勾上了吗？' }),
    () => ({ title: '今日待办', body: '入夜了。清单上还有没勾的吗？' }),
  ],
  record: [
    () => ({ title: '夜间结算', body: '客人，今天过得怎么样？回来记一笔，再合上这一天。' }),
    () => ({ title: '今日记录', body: '这一天就要合上了。走过的路，都记下来了吗？' }),
  ],
  together: [
    (c) => ({ title: c.pactNudged ? `${c.pactPartner}催你了` : '一起进步', body: `和${c.pactPartner}约好的「${c.pactTitle}」，今天做了吗？` }),
  ],
};

// ── 排程核心 ──────────────────────────────────────────────

/** 优先级：越靠前越「该提醒」。一个时段内挑出最高优先且可操作的一条。 */
const PRIORITY: NotifContentType[] = ['countercurrent', 'together', 'meeting', 'summary', 'quests', 'tarot', 'record', 'todos'];
/** 状态型内容（非每日重置）：整个排程窗口内只投一次，避免刷屏。 */
const ONCE_ONLY: NotifContentType[] = ['summary', 'countercurrent'];

/** 某内容类型在「第 day 天」是否可操作（基于今日快照的最佳投影）。 */
function isActionable(c: NotifContentType, snap: NotifSnapshot, day: number): boolean {
  switch (c) {
    case 'tarot':
      // 今天看是否已抽；未来天换日后必未抽
      return day === 0 ? !snap.tarotDrawnToday : true;
    case 'todos':
      return (snap.todosLeft[day] ?? 0) > 0;
    case 'countercurrent':
      // 预警基于「明日扣减」，只对今天的已知预警投递（更远是投机，且换日后会重排）
      return day === 0 && snap.countercurrentWarnings.length > 0;
    case 'summary':
      return !!snap.summaryNotice;
    case 'record':
      // 今天看是否已有记录；未来天换日后必无记录
      return day === 0 ? !snap.loggedToday : true;
    case 'together':
      // 今天看是否已完成；以后的日子看约定还剩几天
      if (!snap.together) return false;
      return day === 0 ? !snap.together.doneToday : day <= snap.together.daysAhead;
    case 'quests': {
      // 只在周一提（第 day 天是周几按今天推）；今天看本周是否已全领
      if (!snap.questBoardUnlocked) return false;
      const weekday = (new Date().getDay() + day) % 7;
      if (weekday !== 1) return false;
      return day === 0 ? !snap.questsAllClaimedThisWeek : true;
    }
    case 'meeting':
      // 组织（第 7 轮）：只在周日；排程时还有组织没写下周目标才提（写完会重排，当天那条随之撤掉）
      return (new Date().getDay() + day) % 7 === 0 && !!snap.orgMeeting;
  }
}

function pickContent(
  slot: NotifSlot,
  snap: NotifSnapshot,
  day: number,
  dayKey: string,
  placedOnce: Set<NotifContentType>,
): Pick<PlannedNotif, 'title' | 'body' | 'say'> | null {
  const available = PRIORITY.filter(c =>
    slot.contents.includes(c) &&
    isActionable(c, snap, day) &&
    !(ONCE_ONLY.includes(c) && placedOnce.has(c)),
  );
  if (available.length === 0) return null;

  const [chosen, ...rest] = available;
  if (ONCE_ONLY.includes(chosen)) placedOnce.add(chosen);
  const text = wordsOf(chosen, snap, day, dayKey);
  if (!WHEN[chosen] || snap.unsure) return text;
  // 能替它说的，到第一句「什么时候都对」的为止。「只投一次」的不算在内：原生换上了它，网页这头不知道已经说过
  const say: NotifSay[] = [];
  for (const c of [chosen, ...rest.filter(x => !ONCE_ONLY.includes(x))]) {
    say.push({
      ...wordsOf(c, snap, day, dayKey, true), ...(WHEN[c] ? { when: WHEN[c] } : {}),
      ...(c === 'todos' ? { n: snap.todosLeft[day] } : c === 'together' ? { todo: snap.together!.todoId } : {}),
    });
    if (!WHEN[c]) break;
  }
  return { ...text, say };
}

/** raw = 留给原生的底稿：件数写成 {n} @copy */
function wordsOf(chosen: NotifContentType, snap: NotifSnapshot, day: number, dayKey: string, raw = false): NotifText {
  const ctx: CopyCtx = {
    n: raw ? '{n}' : String(snap.todosLeft[day] ?? 0),
    attrNames: snap.countercurrentWarnings.map(id => snap.attributeNames[id] ?? id).join('、'),
    pactPartner: snap.together?.partnerName ?? '好友',
    pactTitle: snap.together?.title ?? '约好的事',
    // 催促只算当天
    pactNudged: day === 0 && !!snap.together?.nudged,
    orgName: snap.orgMeeting?.orgName ?? '据点',
  };

  const ask = snap.unsure ? ASK[chosen] : undefined;
  // 助手口吻覆盖（v2.7 notifVoice）：只覆盖今明两天，占位符在此注入
  const ai = day <= 1 && !ask ? snap.aiCopy?.[chosen] : undefined;
  if (ai) {
    const interp = (s: string) => s.split('{n}').join(ctx.n).split('{attr}').join(ctx.attrNames || '属性');
    return { title: interp(ai.title), body: interp(ai.body) };
  }

  const variants = ask ?? COPY[chosen];
  const idx = stableIndex(dayKey + chosen, variants.length);
  return variants[idx](ctx);
}

/** 本次排程里「只投一次」类内容排到的时刻（调用方据此记账，下次重排就知道它送没送达） */
export interface ScheduleOutcome {
  summaryAt?: number;
}

/**
 * 因为试炼挪了时间的一条：哪个时段、哪天的、改到几点响。
 * 每次重排都是把系统里的旧排程全撤掉重来：不记着的话，原来的钟点一过（中途切回来看了一眼、走完回到 App），
 * 它就会被当成「已经错过」丢掉——那是他自己定的提醒，得响到才算完。
 */
export interface MovedNotif { slotId: string; day: string; at: number }

const MOVED_KEY = 'velvet:notif:moved';
function readMoved(): MovedNotif[] {
  try {
    const v = JSON.parse(localStorage.getItem(MOVED_KEY) || '[]') as unknown;
    return Array.isArray(v) ? v.filter((m): m is MovedNotif => !!m && typeof m.slotId === 'string' && typeof m.day === 'string' && typeof m.at === 'number') : [];
  } catch { return []; }
}
function writeMoved(list: readonly MovedNotif[]): void {
  try {
    if (list.length) localStorage.setItem(MOVED_KEY, JSON.stringify(list));
    else localStorage.removeItem(MOVED_KEY);
  } catch { /* 隐私模式：最多少响一条 */ }
}

/**
 * 到点说哪一句（第 38 批 ii 只管「今天还没记录」，jj 重做）。排的时候说得对，响的时候可能就不对了：App 没打开，
 * 但在通知栏里记过一句、在桌面上勾完了几件。所以能说的几句按先后一起留给原生：从前往后挑第一句还说得对的，一句都没有就不响
 * （安卓 VelvetReminders.revise；iPhone 改不了口，见 NotifSnapshot.unsure）。
 */
export interface NotifSay extends NotifText {
  /** 什么时候说得对：record 今天还没记录；todos 清单上还有没做的（正文里的 {n} 换成那时候的件数）；pact 约好的那件还没做。没写 = 都对 */
  when?: 'record' | 'todos' | 'pact';
  /** pact：约好的是哪条任务 */
  todo?: string;
  /** todos：现在算着是几件 */
  n?: number;
}
const WHEN: Partial<Record<NotifContentType, NotifSay['when']>> = { record: 'record', todos: 'todos', together: 'pact' };

/** 排程计划里的一条 */
export interface PlannedNotif {
  id: number;
  at: Date;
  title: string;
  body: string;
  slotId: string;
  /** 这一条是不是那份新总结的提醒（点开直达那份总结） */
  isSummary: boolean;
  /** 原来是哪一天的（挪过时间的才写） */
  movedFrom?: string;
  /** 到那时候未必还说得对的才有：第一句就是上面这句的底稿，后面是能替它的（见 NotifSay） */
  say?: NotifSay[];
}

/** 这份计划里挪过时间的那几条，下次重排时要认得 */
export const movedOf = (plan: readonly PlannedNotif[]): MovedNotif[] =>
  plan.flatMap((p) => (p.movedFrom ? [{ slotId: p.slotId, day: p.movedFrom, at: p.at.getTime() }] : []));

/**
 * 纯计算：未来 NOTIF_WINDOW_DAYS 天、每个启用时段各排哪一条（不碰系统通知，无头测试也用它）。
 * 按时间升序排时段，使「一次性」内容落在最早一个合格时段。
 */
export function planNotifications(snap: NotifSnapshot, now: Date = new Date()): PlannedNotif[] {
  const enabledSlots = snap.slots
    .filter(s => s.enabled && s.contents.length > 0)
    .slice()
    .sort((a, b) => a.time.localeCompare(b.time))
    .slice(0, MAX_SLOTS);
  const placedOnce = new Set<NotifContentType>();
  const out: PlannedNotif[] = [];
  const soon = now.getTime() + 60_000;
  let moved = 0;
  for (let day = 0; day < NOTIF_WINDOW_DAYS; day++) {
    for (let si = 0; si < enabledSlots.length; si++) {
      const slot = enabledSlots[si];
      const at = slotDate(now, day, slot.time);
      const dayKey = dateKey(at);
      // 挪过、还没响的：原来的钟点过了也不算错过
      const owed = at.getTime() <= soon ? snap.moved?.find(m => m.slotId === slot.id && m.day === dayKey && m.at > now.getTime()) : undefined;
      // 跳过已过去 / 即将（<60s，避免排进刚好错过的点）
      if (at.getTime() <= soon && !owed) continue;
      const busy = !!snap.busyUntil && at.getTime() < snap.busyUntil;
      const turn = AFTER_TRIAL_MS * (moved + 1);
      // 走完了（或者提前收工）：过几分钟就响，不用等到原先估的那个钟点；重排几次也不会一次次往后拖
      const ringAt = busy ? new Date(snap.busyUntil! + turn)
        : owed ? new Date(Math.max(Math.min(owed.at, now.getTime() + turn), soon + 1000)) : at;
      // 让路让过了零点：文案说的都是「今天」，那天的就不提了
      if (dateKey(ringAt) !== dayKey) continue;

      const hadSummary = placedOnce.has('summary');
      const text = pickContent(slot, snap, day, dayKey, placedOnce);
      if (!text) continue;
      if (busy || owed) moved += 1;
      out.push({
        id: NOTIF_ID_BASE + day * 10 + si, at: ringAt, title: text.title, body: text.body, slotId: slot.id,
        isSummary: !hadSummary && placedOnce.has('summary'), ...(busy || owed ? { movedFrom: dayKey } : {}),
        ...(text.say ? { say: text.say } : {}),
      });
    }
  }
  return out;
}

/**
 * 重排：根据快照算出未来 NOTIF_WINDOW_DAYS 天的提醒并同步给系统。
 * 幂等——每次都先 cancel 我们 ID 段内的旧排程，再 schedule 新的。
 * 关闭 / 无权限 / 无启用时段 → 仅清空我们的排程。
 */
export async function computeAndSchedule(snap: NotifSnapshot): Promise<ScheduleOutcome> {
  const outcome: ScheduleOutcome = {};
  if (!isNative()) return outcome;
  let LocalNotifications: typeof import('@capacitor/local-notifications').LocalNotifications;
  try {
    ({ LocalNotifications } = await import('@capacitor/local-notifications'));
  } catch {
    return outcome;
  }

  await cancelOurNotifications();

  const perm = await getNotifPermission();
  if (!snap.enabled || perm !== 'granted') { writeMoved([]); return outcome; }

  const plan = planNotifications({ ...snap, moved: readMoved() }, new Date());
  writeMoved(movedOf(plan));
  const toSchedule: LocalNotificationSchema[] = plan.map(p => {
    if (p.isSummary) outcome.summaryAt = p.at.getTime();
    return {
      id: p.id,
      title: p.title,
      body: p.body,
      schedule: { at: p.at, allowWhileIdle: true },
      // content / summaryId：点开通知时据此直达那份总结（App 里的 localNotificationActionPerformed）
      // say：到时候要是说得不对了改说什么（安卓原生读，见 NotifSay）
      extra: {
        source: 'f2a', slotId: p.slotId, ...(p.isSummary && snap.summaryNotice ? { content: 'summary', summaryId: snap.summaryNotice.id } : {}),
        ...(p.say ? { say: p.say } : {}),
      },
    };
  });

  if (toSchedule.length > 0) {
    await LocalNotifications.schedule({ notifications: toSchedule });
  }
  return outcome;
}

/**
 * 取消我们排程窗口内的待发通知。
 *
 * ⚠️ **不包括测试通知**（NOTIF_ID_TEST）。
 * 它原本在取消范围里，于是出现这么一条链路：
 *   点「发送测试通知」→ 排在 2 秒后 → 用户下拉通知栏去看
 *   → App 失去前台 → visibilitychange 触发 syncNotifications
 *   → computeAndSchedule 开头就 cancelOurNotifications → 把还没到点的测试通知一起撤了
 * 表现就是"点了没反应"。测试通知本来就不属于排程窗口（见 NOTIF_ID_TEST 的注释），
 * 让它自己活到触发即可。
 */
export async function cancelOurNotifications(): Promise<void> {
  if (!isNative()) return;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const pending = await LocalNotifications.getPending();
    const ours = (pending.notifications || []).filter(n =>
      typeof n.id === 'number' &&
      n.id >= NOTIF_ID_BASE &&
      n.id < NOTIF_ID_TEST,
    );
    if (ours.length > 0) {
      await LocalNotifications.cancel({ notifications: ours.map(n => ({ id: n.id })) });
    }
  } catch {
    /* ignore */
  }
}

/** 即时（2 秒后）发一条测试通知，供设置页验证权限与展示链路。Web 端 no-op。 @copy */
export async function sendTestNotification(): Promise<boolean> {
  if (!isNative()) return false;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const perm = await getNotifPermission();
    if (perm !== 'granted') return false;
    // 立即发（不再延后 2 秒）：延迟只是给"切后台会不会被撤掉"多开一扇窗，
    // 而验证链路本身并不需要等。安卓上前台也会正常落进通知栏。
    await LocalNotifications.schedule({
      notifications: [{
        id: NOTIF_ID_TEST,
        title: '靛蓝色房间',
        body: '欢迎回来，客人。这是一条测试提醒——通知链路已就绪。',
        extra: { source: 'f2a-test' },
      }],
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * 延后发的测试提醒（第 38 批 h，设置里的「一分钟后发一条试试」）：排一条 seconds 秒后的精确闹钟。
 * 验的不是「通知能不能弹」（那是上面那条即时的），而是「App 不在前台、甚至被划掉之后还收不收得到」——
 * 所以要留出让人把 App 划掉的时间。沿用测试通知的固定 ID：不在排程窗口里，退后台触发的重排不会把它撤掉。
 * @copy
 */
export async function scheduleDelayedTestNotification(seconds = 60): Promise<boolean> {
  if (!isNative()) return false;
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const perm = await getNotifPermission();
    if (perm !== 'granted') return false;
    await LocalNotifications.schedule({
      notifications: [{
        id: NOTIF_ID_TEST,
        title: '靛蓝色房间',
        body: '这是一分钟前排的测试提醒：收到了，说明这段时间里它没有被系统拦掉。',
        schedule: { at: new Date(Date.now() + Math.max(5, seconds) * 1000), allowWhileIdle: true },
        extra: { source: 'delivery-check' },
      }],
    });
    return true;
  } catch {
    return false;
  }
}

// ── 小工具 ────────────────────────────────────────────────

/** 以 base 日期为锚，偏移 dayOffset 天、设为 'HH:MM' 的本地时间。 */
function slotDate(base: Date, dayOffset: number, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate() + dayOffset,
    Number.isFinite(h) ? h : 0,
    Number.isFinite(m) ? m : 0,
    0,
    0,
  );
}

function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

/** 由种子串得到稳定下标（同一天同一内容固定取同一条文案，跨天才变）。 */
function stableIndex(seed: string, mod: number): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(h) % mod;
}
