/**
 * 提醒能不能准时到：网页这一侧（第 38 批 h，ii 重做）。**只有安卓有**——
 * 原生一端见 android/…/BackgroundKeepAlivePlugin.java（入口）、VelvetWatch（后台存活）、VelvetKeepAliveService（常驻通知栏）。
 *
 * 【背景】这个 App 没有 FCM / 厂商推送，提醒全靠手机本地的闹钟；系统清后台时可能连闹钟一起撤。能做的有三层：
 *   ① 系统放行：通知 / 后台不受限 / 准点闹钟 / 各家的自启动——最后一项 App 查不到，只能教人怎么开；
 *   ② 后台存活：**不挂通知**。被系统收走以后隔一阵自己醒一次，把提醒重新排好；
 *   ③ 常驻通知栏：挂一条不响的，系统最不容易动它；挂着也有用——记一句、开始试炼、叫助手。
 * 「强行停止」式的清理（一键加速、没给自启动时从最近任务划掉）②③都拦不住，只有①管用：所以三样放在同一张卡里，先说①还差哪一步。
 *
 * ②③两个开关存在原生一侧，不进应用设置：它们是「这台手机」的事，不跟着云同步跑到别的设备上。
 * 老的安装包没有这几个方法 → 调用会失败 → 一律当「不支持」，设置页不显示这张卡。
 */
import { Capacitor } from '@capacitor/core';
import { keepAliveHandle } from '@/utils/nativeKeepAlive';

export interface WatchState {
  on: boolean;
  /** 上一趟离开一小时以上：离开了多久、中间自己醒了几次、补发了几条。gapMs = 0：开着以来还没有过这么一趟 */
  gapMs: number;
  gapWakes: number;
  gapLate: number;
}

export interface ResidentState {
  /** 常驻通知栏开着吗 */
  enabled: boolean;
  /** 服务此刻在跑吗（开着但没在跑 = 被系统停过） */
  running: boolean;
  /** 用户在系统里把「常驻通知栏」这一类通知关了：看不见，服务照跑 */
  hidden: boolean;
  /** 用户把那一条划掉了（安卓 13 起才划得掉）：看不见，服务照跑 */
  swiped: boolean;
  /** 后台存活；null = 安装包里还没有这一样 */
  watch: WatchState | null;
  /** 电池优化已放行（后台不受限制） */
  batteryUnrestricted: boolean;
  /** 系统里这个 App 的通知总开关 */
  notificationsOn: boolean;
  /** 准点闹钟（安卓 12 可以被用户收回；13 起安装即给） */
  exactAlarmsOn: boolean;
  /** 厂商名（小写） */
  brand: string;
  sdk: number;
}

/** resident = 只管「常驻通知栏」那一类通知；autostart = 各家的自启动管理 */
export type SystemSettingsPage = 'battery' | 'notifications' | 'alarms' | 'resident' | 'autostart' | 'app';
/** 在常驻那条通知上按了哪个 */
export type ResidentTarget = 'trial' | 'navigator' | 'record';
/** 在通知栏里写下、还没收进记录的一句 */
export interface ResidentNote { id: string; text: string; at: number }

type Loose = Partial<Omit<ResidentState, 'watch'>> & { watch?: Partial<WatchState> | null };
export interface ResidentPlugin {
  residentState(): Promise<Loose>;
  setResident(o: { enabled: boolean }): Promise<Loose>;
  setWatch(o: { enabled: boolean }): Promise<Loose>;
  openSettings(o: { page: SystemSettingsPage }): Promise<{ ok?: boolean; page?: string }>;
  refreshResident(): Promise<void>;
  notes(): Promise<{ notes?: unknown }>;
  dropNotes(o: { ids: string[] }): Promise<void>;
  addListener(event: 'residentNote' | 'residentOpen', cb: (e: { to?: string }) => void): Promise<{ remove: () => void }> | { remove: () => void };
}

let fake: Partial<ResidentPlugin> | null = null;
const plugin = (): ResidentPlugin => (fake ?? keepAliveHandle()) as ResidentPlugin;

/** 测试：换成假插件并当作安卓 */
export function _installResidentForTest(p: Partial<ResidentPlugin> | null): void { fake = p; }

export const residentSupported = (): boolean => !!fake || Capacitor.getPlatform() === 'android';

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const normalize = (r: Loose | null | undefined): ResidentState | null => {
  // 老安装包 / 假实现回了个空对象：当不支持，别拿一堆缺省值去画「全都正常」
  if (!r || typeof r.enabled !== 'boolean') return null;
  const w = r.watch;
  return {
    enabled: r.enabled,
    running: !!r.running,
    hidden: r.hidden === true,
    swiped: r.swiped === true,
    watch: w && typeof w.on === 'boolean' ? { on: w.on, gapMs: num(w.gapMs), gapWakes: num(w.gapWakes), gapLate: num(w.gapLate) } : null,
    batteryUnrestricted: r.batteryUnrestricted !== false,
    notificationsOn: r.notificationsOn !== false,
    exactAlarmsOn: r.exactAlarmsOn !== false,
    brand: typeof r.brand === 'string' ? r.brand.toLowerCase() : '',
    sdk: num(r.sdk),
  };
};

/** 现状；不支持 / 老安装包返回 null */
export async function getResidentState(): Promise<ResidentState | null> {
  if (!residentSupported()) return null;
  try { return normalize(await plugin().residentState()); } catch { return null; }
}
/** 开 / 关常驻通知栏；返回之后的现状（失败返回 null） */
export async function setResident(enabled: boolean): Promise<ResidentState | null> {
  if (!residentSupported()) return null;
  try { return normalize(await plugin().setResident({ enabled })); } catch { return null; }
}
/** 开 / 关后台存活；返回之后的现状（失败返回 null） */
export async function setWatch(enabled: boolean): Promise<ResidentState | null> {
  if (!residentSupported()) return null;
  try { return normalize(await plugin().setWatch({ enabled })); } catch { return null; }
}

/** 跳到系统设置的某一页。返回真正打开的那一页：想去的打不开，原生会退回应用详情（'app'）；一页都没打开是 null */
export async function openSystemSettings(page: SystemSettingsPage): Promise<string | null> {
  if (!residentSupported()) return null;
  try {
    const r = await plugin().openSettings({ page });
    return r?.ok === false ? null : r?.page ?? page;
  } catch { return null; }
}

/** 提醒重排过了：常驻那条上写着「下一条提醒几点」，叫它跟着换 */
export async function refreshResident(): Promise<void> {
  if (!residentSupported()) return;
  try { await plugin().refreshResident(); } catch { /* 老安装包没有：它自己每 15 分钟也会换一次 */ }
}

// ── 「记一句」写下的 / 通知上按了什么 ─────────────────────────────

/** 还没收走的那几句，按写下的先后 */
export async function residentNotes(): Promise<ResidentNote[]> {
  if (!residentSupported()) return [];
  try {
    const { notes } = await plugin().notes();
    return (Array.isArray(notes) ? notes as ResidentNote[] : [])
      .filter(n => !!n && typeof n.id === 'string' && !!n.id && typeof n.text === 'string' && !!n.text.trim() && num(n.at) > 0)
      .sort((a, b) => a.at - b.at);
  } catch { return []; }
}
/** 收好了才叫它删：中途被杀，那几句还在 */
export async function dropResidentNotes(ids: string[]): Promise<void> {
  if (ids.length && residentSupported()) await plugin().dropNotes({ ids });
}

async function listen(event: 'residentNote' | 'residentOpen', cb: (e: { to?: string }) => void): Promise<void> {
  if (!residentSupported()) return;
  try { await plugin().addListener(event, cb); } catch { /* 听不到：下次回前台再取 */ }
}
/** 刚在通知栏里写了一句（App 还在后台跑着的时候） */
export const onResidentNote = (cb: () => void): Promise<void> => listen('residentNote', cb);
/** 按了通知上的「开始试炼」「助手」进来的（App 没在跑的时候按的，等网页听上了补发一次） */
export const onResidentOpen = (cb: (to: ResidentTarget) => void): Promise<void> => listen('residentOpen', e => {
  if (e?.to === 'trial' || e?.to === 'navigator' || e?.to === 'record') cb(e.to);
});

// ── 还差哪一步（纯函数，单测直接喂状态） ─────────────────────────

/** 一步怎么画：拨一个开关 / 几选一 / 给卡片上锁 */
export type StepDraw = 'switch' | 'radio' | 'lock';
export interface VendorGuide {
  /** 认不出牌子是空串 */
  vendor: string;
  /** 打勾那行上怎么叫它 */
  name: string;
  /** 步骤那一页的标题 */
  title: string;
  /** 这家不叫自启动，叫「让它别休眠」 */
  naps?: boolean;
  steps: Array<{ text: string; draw: StepDraw }>;
}

// @copy
const GUIDES: Array<[RegExp, VendorGuide]> = [
  [/xiaomi|redmi|poco/, {
    vendor: '小米 / 红米', name: '自启动', title: '打开自启动',
    steps: [{ text: '把「自启动」打开', draw: 'switch' }, { text: '「省电策略」选「无限制」', draw: 'radio' }, { text: '最近任务里长按卡片，点锁', draw: 'lock' }],
  }],
  [/huawei|honor/, {
    vendor: '华为 / 荣耀', name: '自启动', title: '打开自启动',
    steps: [{ text: '「应用启动管理」里找到它，关掉「自动管理」', draw: 'switch' }, { text: '弹出来的三项都打开', draw: 'switch' }, { text: '最近任务里把卡片往下拉，上锁', draw: 'lock' }],
  }],
  [/oppo|realme|oneplus/, {
    vendor: 'OPPO / realme / 一加', name: '自启动', title: '打开自启动',
    steps: [{ text: '把「允许自启动」打开', draw: 'switch' }, { text: '「耗电管理」里打开「允许后台运行」', draw: 'switch' }, { text: '最近任务里点卡片的 ⋮，选「锁定」', draw: 'lock' }],
  }],
  [/vivo|iqoo/, {
    vendor: 'vivo / iQOO', name: '自启动', title: '打开自启动',
    steps: [{ text: '把「自启动」打开', draw: 'switch' }, { text: '「后台耗电管理」选「允许后台高耗电」', draw: 'radio' }, { text: '最近任务里把卡片往下拉，上锁', draw: 'lock' }],
  }],
  [/samsung/, {
    vendor: '三星', name: '不休眠', title: '别让它休眠', naps: true,
    steps: [{ text: '应用详情的「电池」里选「不受限制」', draw: 'radio' }, { text: '「后台使用限制」里，把它移出休眠名单', draw: 'switch' }],
  }],
];
// @copy
const ANY_BRAND: VendorGuide = {
  vendor: '', name: '自启动', title: '让它留在后台',
  steps: [{ text: '「电池」或「耗电管理」里选不限制后台', draw: 'radio' }, { text: '有「自启动」「后台运行」的话，都打开', draw: 'switch' }, { text: '最近任务里把卡片锁住', draw: 'lock' }],
};
/** 各家怎么开。系统版本不同，叫法会有出入 */
export const vendorGuide = (brand: string): VendorGuide => GUIDES.find(([re]) => re.test((brand || '').toLowerCase()))?.[1] ?? ANY_BRAND;

export type GateId = 'notifications' | 'battery' | 'alarms' | 'autostart';
export interface Gate { id: GateId; name: string; ok: boolean }

const HOUR = 3_600_000;
/** 出去这么久一次都没醒过来，才算「系统拦住了」：手机刚放下睡着那一阵，系统本来就会把定时的事往后攒 */
const STUCK_MS = 3 * HOUR;
/**
 * 上一趟后台存活一次都没醒过来 → 系统拦着呢。
 * done = 用户说「自启动我设好了」那会儿看到的是哪一趟（见 readAutostartDone）：设好之后还没有新的一趟，旧账不算。
 */
export const watchStuck = (st: ResidentState, done: number | null): boolean =>
  !!st.watch?.on && st.watch.gapMs >= STUCK_MS && st.watch.gapWakes === 0 && st.watch.gapMs !== done;

/** 要系统放行的几样，缺了哪样最要命就排在最前 @copy */
export function gatesOf(st: ResidentState, done: number | null): Gate[] {
  const g = vendorGuide(st.brand), stuck = watchStuck(st, done);
  return [
    { id: 'notifications', name: '通知', ok: st.notificationsOn },
    { id: 'battery', name: '后台', ok: st.batteryUnrestricted },
    { id: 'alarms', name: '准点闹钟', ok: st.exactAlarmsOn },
    // 查不到，只能听用户说；认不出牌子的多半没有「自启动」这回事，不拿它当一步——除非真看见被拦了
    ...(g.vendor || stuck ? [{ id: 'autostart' as const, name: g.name, ok: done !== null && !stuck }] : []),
  ];
}

export interface Verdict {
  /** ok 都好了；ask 有一样查不到、要用户自己看；bad 确实拦着 */
  tone: 'ok' | 'ask' | 'bad';
  title: string;
  sub: string;
  /** 还差的第一步（只给一个按钮，做完一步再说下一步） */
  next: GateId | null;
  /** 按钮上写什么 */
  go: string;
}

/** 「7 小时」「3 天」：往下取整，说少不说多 @copy */
export const awayText = (ms: number): string => (ms >= 48 * HOUR ? `${Math.floor(ms / (24 * HOUR))} 天` : `${Math.max(1, Math.floor(ms / HOUR))} 小时`);

// @copy
const STEPS_LEFT = ['', '还差一步', '还差两步', '还差三步', '还差四步'];
// @copy
export function verdictOf(st: ResidentState, done: number | null): Verdict {
  const missing = gatesOf(st, done).filter(g => !g.ok), g = vendorGuide(st.brand);
  if (!missing.length) return { tone: 'ok', title: '提醒能准时到', sub: '该放行的都放行了', next: null, go: '' };
  const next = missing[0].id, title = `${STEPS_LEFT[missing.length]}，提醒才准时`;
  switch (next) {
    case 'notifications': return { tone: 'bad', title: '提醒现在发不出来', sub: '系统里把这个 App 的通知关了', next, go: '去打开通知' };
    case 'battery': return { tone: 'bad', title, sub: '锁屏久了，系统会拦住提醒', next, go: '去放行后台' };
    case 'alarms': return { tone: 'bad', title, sub: '没有准点闹钟，提醒会晚十几分钟', next, go: '去打开准点闹钟' };
    default:
      return watchStuck(st, done)
        ? { tone: 'bad', title, sub: `上次离开 ${awayText(st.watch!.gapMs)}，它一次都没醒过来`, next, go: '看看怎么放行' }
        : { tone: 'ask', title, sub: g.naps ? `${g.vendor}上，要让它别休眠` : `${g.vendor}上，自启动要自己打开`, next, go: '看看怎么开' };
  }
}

/** 「后台存活」下面那句：关着说它是什么，开着说它干得怎么样 @copy */
export function watchLine(st: ResidentState, done: number | null): { text: string; tone: 'plain' | 'good' | 'bad' } {
  const w = st.watch;
  if (!w?.on) return { text: '被系统清掉后会自己醒来，不挂通知', tone: 'plain' };
  if (watchStuck(st, done)) return { text: `上次离开 ${awayText(w.gapMs)}，一次都没醒过来`, tone: 'bad' };
  if (w.gapMs && w.gapWakes) return { text: `上次离开 ${awayText(w.gapMs)}，中间自己醒了 ${w.gapWakes} 次${w.gapLate ? `，补上了 ${w.gapLate} 条提醒` : ''}`, tone: 'good' };
  return { text: '开着了。离开一阵再回来，这里会写它醒过几次', tone: 'plain' };
}

/** 「常驻通知栏」下面那句，和句尾能按的那个：hide 去系统里关掉这一类 / show 去系统里放出来 / back 重新挂上 @copy */
export function residentLine(st: ResidentState): { text: string; act?: { label: string; do: 'hide' | 'show' | 'back' } } {
  if (!st.enabled) return { text: '留一条不响的：看进度、记一句、开始试炼，也最不容易被清掉' };
  if (st.hidden) return { text: '藏起来了，后台照样在', act: { label: '放出来', do: 'show' } };
  if (st.swiped) return { text: '被你划掉了，后台照样在', act: { label: '挂回来', do: 'back' } };
  if (st.sdk >= 33) return { text: '嫌烦就划掉，后台照样在', act: { label: '一直藏着', do: 'hide' } };
  if (st.sdk >= 26) return { text: '嫌烦就藏起来，后台照样在', act: { label: '去藏起来', do: 'hide' } };
  return { text: '在通知栏里了' };
}

// ── 「自启动我设好了」：只有用户自己知道，记在这台手机上 ─────────────

const DONE_KEY = 'velvet_autostart_done';
/** 没说过 = null；说过 = 那会儿看到的上一趟（gapMs，没有过就是 0） */
export function readAutostartDone(): number | null {
  try {
    const raw = localStorage.getItem(DONE_KEY);
    return raw === null ? null : num(Number(raw));
  } catch { return null; }
}
export function writeAutostartDone(done: number | null): void {
  try {
    if (done === null) localStorage.removeItem(DONE_KEY);
    else localStorage.setItem(DONE_KEY, String(done));
  } catch { /* 记不住：下次再问一遍 */ }
}
