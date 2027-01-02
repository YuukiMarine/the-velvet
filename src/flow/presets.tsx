/** 现成的四种首页排法（设置 → 排版和手势）。点一下就换，流程、小卡片缺什么顺手带上 */
import type { PackFlow } from '@/themepack/contract';
import { PLAIN_HOME, setMyFlow, type Flow } from './index';
import { copyText } from '@/i18n/core';

type PresetId = 'plain' | 'one' | 'day' | 'glance';
const SHAPE: Record<PresetId, readonly string[]> = {
  plain: PLAIN_HOME, one: ['next', 'line'], day: ['greet', 'routine', 'today', 'line'], glance: ['card.glance', 'today', 'growth'],
};
// @copy
const WORDS = { plain: '原来的', one: '一件件来', day: '早晚两段', glance: '一眼看全', morning: '早上', night: '睡前', goodMorning: '今天开始了', goodNight: '早点睡', today: '今天', left: '还剩', unit: '件', streak: '连着记', days: '天', week: '这七天', rows: '条', bar: '今天的任务' } as const;
const w = (k: keyof typeof WORDS) => copyText(WORDS[k]);

const extra = (id: PresetId, now: Flow): Partial<PackFlow> => {
  if (id === 'day' && !now.routines.length) return { routines: [
    { id: 'morning', name: w('morning'), from: '05:00', to: '12:00', steps: [{ do: 'tarot' }, { do: 'today' }], done: w('goodMorning') },
    { id: 'night', name: w('night'), from: '20:00', to: '02:00', steps: [{ do: 'record' }, { do: 'plan' }], done: w('goodNight') },
  ] };
  if (id === 'glance' && !now.cards.some((c) => c.id === 'glance')) return { cards: [...now.cards, { id: 'glance', title: w('today'), rows: [{ num: 'today.left', label: w('left'), unit: w('unit') }, { num: 'streak', label: w('streak'), unit: w('days') }, { num: 'records.week', label: w('week'), unit: w('rows') }, { bar: 'today.done', of: 'today.total', label: w('bar') }] }] };
  return {};
};
export const PRESETS: Array<{ id: PresetId; name: string; use: (now: Flow) => Promise<void> }> = (Object.keys(SHAPE) as PresetId[]).map((id) => ({ id, name: WORDS[id], use: (now) => setMyFlow({ home: [...SHAPE[id]], ...extra(id, now) }) }));
/** 现在这份首页正好是哪一种；没排过就是原来的 */
export const presetOf = (home: readonly string[] | null): PresetId | null => (!home ? 'plain' : (Object.keys(SHAPE) as PresetId[]).find((id) => SHAPE[id].join() === home.join()) ?? null);

/** 缩略图：一块屏里大致怎么摆。[高, 浓淡] */
const ART: Record<PresetId, Array<[number, number]>> = { plain: [[8, 0.9], [14, 0.5], [12, 0.35], [16, 0.25]], one: [[26, 0.95], [9, 0.5]], day: [[7, 0.5], [14, 0.95], [14, 0.4], [8, 0.3]], glance: [[17, 0.95], [14, 0.45], [16, 0.25]] };
export const PresetArt = ({ id }: { id: PresetId }) => {
  let y = 5;
  return (
    <svg viewBox="0 0 44 66" width={44} height={66} aria-hidden>
      <rect x={1.5} y={1.5} width={41} height={63} rx={6} fill="none" stroke="currentColor" strokeWidth={2.5} />
      {ART[id].map(([h, o], i) => { const top = (y += 2); y += h; return <rect key={i} x={7} y={top} width={30} height={h} rx={1.5} fill="currentColor" opacity={o} />; })}
    </svg>
  );
};
