/** 设置页专用的几个小件：主题色块、开屏动画、属性名、等级称号 */
import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, CompositionEvent, CSSProperties } from 'react';
import { Mark } from '@/ui/Mark';
import type { MarkName } from '@/ui/Mark';
import { useUiChannel } from '@/ui/useUiChannel';
import { P5AttrGlyph } from '@/components/p5r/kit';
import { P4Flower } from '@/ui/p4Kit';
import type { AttributeId } from '@/types';
import { copyText, copyTable } from '@/i18n/core';
import { Input, Pick } from './kit';

/** 五维属性的主色 + 默认中文名；图形是 P5AttrGlyph */
export const ATTRIBUTE_META: Array<{ id: AttributeId; color: string; defaultLabel: string }> = [
  { id: 'knowledge', color: '#3B82F6', defaultLabel: '知识' },
  { id: 'guts',      color: '#EF4444', defaultLabel: '胆量' },
  { id: 'dexterity', color: '#F59E0B', defaultLabel: '灵巧' },
  { id: 'kindness',  color: '#10B981', defaultLabel: '温柔' },
  { id: 'charm',     color: '#EC4899', defaultLabel: '魅力' },
];

/** 主题色：黄频道是一朵花，其余是一块色 */
export const ThemeSwatch = ({ label, color, on, onPick }: { label: string; color: string; on: boolean; onPick: () => void }) => {
  const flower = useUiChannel() === 'p4';
  return <Pick on={on} onPick={onPick} label={label} hue={color} pic={flower ? undefined : 'hue'} art={flower ? <P4Flower size={36} color={color} /> : undefined} />;
};

export interface SplashOpt { value: 'velvet' | 'p5' | 'p3' | 'p4'; label: string; sub: string; sound: string; icon: MarkName }
export const SPLASH_OPTIONS: SplashOpt[] = [
  { value: 'velvet', label: '靛蓝色房间', sub: 'The Velvet', sound: '/themea-switch.mp3', icon: 'butterfly' },
  { value: 'p5', label: '红黑剪报风', sub: 'Phantom Thief', sound: '/themec-switch.mp3', icon: 'mask' },
  { value: 'p3', label: '深夜月光录', sub: 'Memento Mori', sound: '/themea-switch.mp3', icon: 'moon' },
  { value: 'p4', label: '黄色警戒线', sub: 'Midnight Channel', sound: '/themeb-switch.mp3', icon: 'tv' },
];
export const SplashPick = ({ opt, on, onPick }: { opt: SplashOpt; on: boolean; onPick: () => void }) => <Pick on={on} onPick={onPick} label={copyText(opt.label)} sub={opt.sub} pic={opt.value} art={<Mark name={opt.icon} size={30} />} />;

/** 成长总结里「熟悉的人」：只画图形，名字写在选中后的说明里（用户口径） */
export const SUMMARY_FACES = copyTable([
  { id: 'elizabeth', icon: 'butterfly', name: '蓝蝶', tagline: '好奇探索，郑重记录' },
  { id: 'theodore', icon: 'leaf', name: '青侍', tagline: '恭谨诚挚，深情服侍' },
  { id: 'margaret', icon: 'book', name: '典藏', tagline: '典雅沉思，潜能鉴证' },
  { id: 'caroline-justine', icon: 'swords', name: '双子审官', tagline: '急峻与冷静，双声问讯' },
] as const);

/**
 * 中文输入法组词时 input 也会触发 change，直接写进设置会把拼音永久「吃进」去。
 * 所以组词中只改草稿，上屏 / 失焦才提交；外面的值变了、又没在组词时，才把草稿同步过来。
 */
const useImeDraft = (value: string, onCommit: (v: string) => void, live: boolean) => {
  const [draft, setDraft] = useState(value), composing = useRef(false);
  useEffect(() => { if (!composing.current) setDraft(value); }, [value]);
  return {
    value: draft,
    onChange: (e: ChangeEvent<HTMLInputElement>) => { setDraft(e.target.value); if (live && !composing.current) onCommit(e.target.value); },
    onCompositionStart: () => { composing.current = true; },
    onCompositionEnd: (e: CompositionEvent<HTMLInputElement>) => { composing.current = false; setDraft(e.currentTarget.value); onCommit(e.currentTarget.value); },
    onBlur: () => { if (draft !== value) onCommit(draft); },
  };
};

/** 属性名卡（用户口径「华丽、醒目、有动效，信息不减」）：属性色的徽章和左缘、右下斜置的英文水印；改哪张哪张换成光标的样子，按 index 逐张滑入 */
export const AttributeNameField = ({ id, color, defaultLabel, value, onCommit, index }: { id: AttributeId; color: string; defaultLabel: string; value: string; onCommit: (v: string) => void; index: number }) => (
  <label className="cg-attr" style={{ '--hue': color, '--i': index } as CSSProperties}>
    <i aria-hidden className="cg-bg" />
    <i aria-hidden className="cg-attr-w">0{index + 1}</i>
    <span aria-hidden className="cg-attr-i"><P5AttrGlyph id={id} size={24} color="currentColor" /></span>
    <span className="cg-attr-t"><em>{id}</em><small>默认「{defaultLabel}」</small></span>
    <Input type="text" {...useImeDraft(value, onCommit, true)} placeholder={defaultLabel} aria-label={`${defaultLabel}的名称`} />
  </label>
);

export const LevelTitleField = ({ level, value, onCommit }: { level: number; value: string; onCommit: (v: string) => void }) => (
  <label className="cg-lv"><b>LV{level}</b><Input type="text" {...useImeDraft(value, onCommit, false)} placeholder="四字称号" /></label>
);
