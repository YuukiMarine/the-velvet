/**
 * 小组件每小时自己取一次天气（第 48 批 b，开关在 设置 → 桌面小组件）：App 这一侧只管把单子交过去。
 * 推快照之前顺手对一遍（widgetSnapshot），所以改了 KEY、换了城市、关了开关，原生那边马上就是新的。
 */
import { useAppStore } from '@/store';
import { pushSkyPlan, widgetSupported } from './nativeWidget';
import { weatherConfigOf, widgetSkyPlan } from './weather';

/** 上一次送过去的；undefined = 这次打开还没送过 */
let sent: string | null | undefined;

export async function syncWidgetSky({ again = false } = {}): Promise<void> {
  if (!widgetSupported()) return;
  const s = useAppStore.getState().settings, plan = s.weatherWidget ? widgetSkyPlan(weatherConfigOf(s)) : null, json = plan && JSON.stringify(plan);
  if (json === sent && !again) return;
  try { await pushSkyPlan(json, again); sent = json; } catch { /* 旧的安装包没有这一样：天气还是打开 App 才取 */ }
}

/** 测试用 */
export const _resetWidgetSkyForTest = (): void => { sent = undefined; };
