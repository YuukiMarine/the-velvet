/** 成长总结里五位熟悉的人：图形和一句话。名字不写在这里：在设置里能改，跟着预设走（voiceNameOf） */
import { copyTable } from '@/i18n/core';
import type { MarkName } from '@/ui/marks';

/** 馆长排头，后面四位是「熟悉的人」 */
export const SUMMARY_FACES: ReadonlyArray<{ id: string; icon: MarkName; line: string }> = copyTable([
  { id: 'igor', icon: 'key', line: '德高望重，娓娓道来' },
  { id: 'elizabeth', icon: 'butterfly', line: '好奇探索，郑重记录' },
  { id: 'theodore', icon: 'leaf', line: '恭谨诚挚，深情服侍' },
  { id: 'margaret', icon: 'book', line: '典雅沉思，潜能鉴证' },
  { id: 'caroline-justine', icon: 'swords', line: '急峻与冷静，轮番问讯' },
]);
export const FAMILIAR_FACES = SUMMARY_FACES.slice(1);
