/** 面具有哪些，和「这项属性戴的是哪张」。画在 components/battle/codex/MaskArt.tsx。面具没有名字，只看图（12-26 作者定） */
import type { AttributeId, MaskId, Settings } from '@/types';

/** 挑的时候就按这个次序摆。前五张是五项属性自己的（三个频道各画了一版），后面十三张谁都能戴 */
export const MASKS: readonly MaskId[] = [
  'knowledge', 'guts', 'dexterity', 'kindness', 'charm',
  'raven', 'flame', 'wing', 'fox', 'harlequin', 'moon', 'horizon', 'gauge', 'skull', 'petal', 'checker', 'rabbit', 'melt',
];
const IDS = new Set<unknown>(MASKS);
export const isMask = (v: unknown): v is MaskId => IDS.has(v);
/** 这项属性戴的是哪张：没挑过、或者存的是不认识的，就是它自己那张 */
export const maskOf = (picked: Settings['attributeMasks'], attr: AttributeId): MaskId => { const v = picked?.[attr]; return isMask(v) ? v : attr; };
