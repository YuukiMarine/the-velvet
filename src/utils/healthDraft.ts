/**
 * 「改一改再记」（第 38 批 kk）：首页那张卡上点了字，带着它去记录页，打开「记录一件事」，句子和点数先替他填好。
 * 只在内存里递这一下，记录页接住就清掉。
 */
import { create } from 'zustand';
import { openRecords } from '@/utils/residentNotes';
import type { HealthHint } from '@/utils/health';

export const useHealthDraft = create<{ hint: HealthHint | null }>(() => ({ hint: null }));

export function editHint(hint: HealthHint): void {
  useHealthDraft.setState({ hint });
  openRecords();
}
