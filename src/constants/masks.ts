/** 面具有哪些、叫什么，和「这项属性戴的是哪张」。画在 components/battle/codex/MaskArt.tsx */
import { copyTable } from '@/i18n/core';
import type { AttributeId, MaskId, Settings } from '@/types';

/** 前五张是五项属性自己的（三个频道各画了一版），后面十三张谁都能戴 */
export const MASKS: ReadonlyArray<{ id: MaskId; name: string }> = copyTable([
  { id: 'knowledge', name: '笔尖' }, { id: 'guts', name: '闪电' }, { id: 'dexterity', name: '棱角' }, { id: 'kindness', name: '羽翼' }, { id: 'charm', name: '星芒' },
  { id: 'raven', name: '渡鸦' }, { id: 'flame', name: '火焰' }, { id: 'wing', name: '单翼' }, { id: 'fox', name: '狐狸' }, { id: 'harlequin', name: '小丑' },
  { id: 'moon', name: '月蚀' }, { id: 'horizon', name: '海平线' }, { id: 'gauge', name: '表盘' }, { id: 'skull', name: '骷髅' },
  { id: 'petal', name: '花脸' }, { id: 'checker', name: '棋盘' }, { id: 'rabbit', name: '兔子' }, { id: 'melt', name: '融化' },
] as Array<{ id: MaskId; name: string }>);
const IDS = new Set<unknown>(MASKS.map((m) => m.id));
export const isMask = (v: unknown): v is MaskId => IDS.has(v);
/** 这项属性戴的是哪张：没挑过、或者存的是不认识的，就是它自己那张 */
export const maskOf = (picked: Settings['attributeMasks'], attr: AttributeId): MaskId => { const v = picked?.[attr]; return isMask(v) ? v : attr; };
