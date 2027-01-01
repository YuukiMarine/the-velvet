/** 上手四件事挑哪四件：看这台设备有没有底部中间那个键、放不放得了小组件，缺的拿后两件补。单独一份，仓库建档时要用 */
import type { StarterId } from '@/types';
import { isPhoneLayout } from '@/ui/layoutMode';
import { widgetSupported } from './nativeWidget';

export const pickStarter = (has = { wheel: isPhoneLayout(), widget: widgetSupported() }): StarterId[] =>
  (['todo', 'record', has.wheel && 'wheel', has.widget && 'widget', 'tarot', 'theme'] as const).filter((x): x is StarterId => !!x).slice(0, 4);
