/**
 * 常驻模式 + 送达体检的网页侧（第 38 批 h）。**只有安卓有**——
 * 原生一端见 android/…/VelvetKeepAliveService.java 与 BackgroundKeepAlivePlugin.java。
 *
 * 【背景】这个 App 没有 FCM / 厂商推送，提醒全靠手机本地：预排的精确闹钟、系统周期任务、以及网页当场发的那几条。
 * 进程被清出后台之后，后两类会丢；有些系统清后台时连闹钟一起撤。能做的有两层：
 *   ① 常驻模式：通知栏挂一条不响的常驻通知（前台服务），进程不在「可随手回收」那一批里；
 *   ② 系统放行：通知权限 / 电池不限制 / 精确闹钟 / 自启动 / 最近任务加锁——最后两项 App 查不到，只能给指引。
 * 「强行停止」式的清理（一键加速、没给自启动时从最近任务划掉）①拦不住，只有②管用，所以两样放在同一张卡里。
 *
 * 开关的值存在原生一侧，不进应用设置：它是「这台手机」的事，不跟着云同步跑到别的设备上。
 * 老的安装包没有这几个方法 → 调用会失败 → 一律当「不支持」，设置页不显示这张卡。
 */
import { Capacitor } from '@capacitor/core';
import { keepAliveHandle } from '@/utils/nativeKeepAlive';

export interface ResidentState {
  /** 开关开着吗 */
  enabled: boolean;
  /** 服务此刻在跑吗（开着但没在跑 = 被系统停过，下次进 App 会自己补起） */
  running: boolean;
  /** 电池优化已放行（不限制后台） */
  batteryUnrestricted: boolean;
  /** 系统层面的通知总开关 */
  notificationsOn: boolean;
  /** 精确闹钟（Android 12 可以被用户收回；13+ 安装即给） */
  exactAlarmsOn: boolean;
  /** 厂商名（小写），用来给对口的放行指引 */
  brand: string;
  sdk: number;
}

export type SystemSettingsPage = 'battery' | 'notifications' | 'alarms' | 'app';

interface ResidentPlugin {
  setResident(o: { enabled: boolean }): Promise<Partial<ResidentState>>;
  residentState(): Promise<Partial<ResidentState>>;
  openSettings(o: { page: SystemSettingsPage }): Promise<{ ok?: boolean }>;
}

let fake: ResidentPlugin | null = null;
const plugin = (): ResidentPlugin => fake ?? (keepAliveHandle() as ResidentPlugin);

/** 测试：换成假插件并当作安卓 */
export function _installResidentForTest(p: ResidentPlugin | null): void { fake = p; }

export const residentSupported = (): boolean => !!fake || Capacitor.getPlatform() === 'android';

const normalize = (r: Partial<ResidentState> | null | undefined): ResidentState | null => {
  // 老安装包 / 假实现回了个空对象：当不支持，别拿一堆缺省值去画「全都正常」
  if (!r || typeof r.enabled !== 'boolean') return null;
  return {
    enabled: r.enabled,
    running: !!r.running,
    batteryUnrestricted: r.batteryUnrestricted !== false,
    notificationsOn: r.notificationsOn !== false,
    exactAlarmsOn: r.exactAlarmsOn !== false,
    brand: typeof r.brand === 'string' ? r.brand.toLowerCase() : '',
    sdk: typeof r.sdk === 'number' ? r.sdk : 0,
  };
};

/** 现状；不支持 / 老安装包返回 null */
export async function getResidentState(): Promise<ResidentState | null> {
  if (!residentSupported()) return null;
  try { return normalize(await plugin().residentState()); } catch { return null; }
}

/** 开 / 关常驻；返回开关之后的现状（失败返回 null） */
export async function setResident(enabled: boolean): Promise<ResidentState | null> {
  if (!residentSupported()) return null;
  try { return normalize(await plugin().setResident({ enabled })); } catch { return null; }
}

/** 跳到系统设置的某一页（那一页打不开时原生会退回本应用的详情页） */
export async function openSystemSettings(page: SystemSettingsPage): Promise<boolean> {
  if (!residentSupported()) return false;
  try { return (await plugin().openSettings({ page })).ok !== false; } catch { return false; }
}

// ── 体检清单（纯函数：设置页的两套长相共用，单测直接喂状态） ─────────────────

export interface DeliveryItem {
  id: 'notifications' | 'battery' | 'alarms' | 'autostart';
  label: string;
  /** true = 没问题；false = 有问题；null = App 查不到，要用户自己看 */
  ok: boolean | null;
  status: string;
  action?: { label: string; page: SystemSettingsPage };
  /** 自启动 / 后台锁定：按厂商给的几步指引 */
  steps?: string[];
  vendor?: string;
}

/** 厂商的放行指引。系统版本不同叫法会有出入，所以话都说成「大致在哪」 @copy */
export function vendorGuide(brand: string): { vendor: string; steps: string[] } {
  const b = (brand || '').toLowerCase();
  if (/xiaomi|redmi|poco/.test(b)) {
    return { vendor: '小米 / 红米', steps: ['应用设置里把「自启动」打开', '「省电策略」选「无限制」', '最近任务里长按这个 App 的卡片，点一下锁'] };
  }
  if (/huawei|honor/.test(b)) {
    return { vendor: '华为 / 荣耀', steps: ['设置 → 应用启动管理：关掉这个 App 的「自动管理」，手动打开「允许自启动」和「允许后台活动」', '最近任务里把这个 App 的卡片往下拉一下，上锁'] };
  }
  if (/oppo|realme|oneplus/.test(b)) {
    return { vendor: 'OPPO / realme / 一加', steps: ['应用详情 → 耗电管理：打开「允许后台运行」和「允许自启动」', '最近任务里点卡片右上角的 ⋮，选「锁定」'] };
  }
  if (/vivo|iqoo/.test(b)) {
    return { vendor: 'vivo / iQOO', steps: ['设置 → 电池 → 后台耗电管理：对这个 App 选「允许后台高耗电」', '应用管理 → 权限 → 自启动：打开', '最近任务里把这个 App 的卡片往下拉一下，上锁'] };
  }
  if (/samsung/.test(b)) {
    return { vendor: '三星', steps: ['应用详情 → 电池：选「不受限制」', '设置 → 电池 → 后台使用限制：别让它进「休眠应用」名单'] };
  }
  return { vendor: '', steps: ['应用详情里找「电池」或「耗电管理」：选不限制后台', '系统有「自启动」「后台运行」开关的话，对这个 App 打开', '最近任务里把这个 App 的卡片锁住，免得一键清理把它带走'] };
}

// @copy
export function deliveryItems(st: ResidentState): DeliveryItem[] {
  const items: DeliveryItem[] = [
    {
      id: 'notifications', label: '通知权限', ok: st.notificationsOn,
      status: st.notificationsOn ? '已允许' : '系统里把这个 App 的通知关了，任何提醒都发不出来',
      action: st.notificationsOn ? undefined : { label: '去开启', page: 'notifications' },
    },
    {
      id: 'battery', label: '电池优化', ok: st.batteryUnrestricted,
      status: st.batteryUnrestricted ? '不受限制' : '系统会限制它在后台活动：锁屏久了，提醒可能迟到或者丢',
      action: st.batteryUnrestricted ? undefined : { label: '去放行', page: 'battery' },
    },
  ];
  // 精确闹钟只有被收回时才值得占一行（Android 12 可以收回；别的版本恒为已给）
  if (!st.exactAlarmsOn) {
    items.push({
      id: 'alarms', label: '精确闹钟', ok: false,
      status: '没给：提醒会被系统攒着一起发，可能晚几分钟到十几分钟',
      action: { label: '去开启', page: 'alarms' },
    });
  }
  const g = vendorGuide(st.brand);
  items.push({
    id: 'autostart', label: '自启动 / 后台锁定', ok: null,
    status: '这两项系统不让 App 自己查，要你看一眼',
    action: { label: '应用设置', page: 'app' },
    steps: g.steps, vendor: g.vendor,
  });
  return items;
}

/** 体检里「查得到的」几项是不是都过了（自启动那项查不到，不算） */
export const deliveryAllClear = (st: ResidentState): boolean =>
  deliveryItems(st).every(i => i.ok !== false);
