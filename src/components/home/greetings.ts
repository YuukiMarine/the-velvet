/**
 * 首页的问候语（三套首页和自定义共用）。n 是名字的位置。
 * 每次打开 App 抽一句，这一次开着的时候不变。
 */
import { copyTable, copyText, useCopyVersion } from '@/i18n/core';
import { daySlotOf, type DaySlot } from '@/utils/dayTime';

const HELLO: Record<DaySlot, string[]> = copyTable({
  dawn: ['n，新的一天开始了', 'n，晨光已到，起身了', 'n，早安，今天也要加油', 'n，清晨的空气真好'],
  morning: ['n，上午好呀', 'n，精神抖擞地来了', 'n，今天也是充满可能的一天', 'n，感觉今天会很顺利'],
  noon: ['n，午安', 'n，吃饭了吗', 'n，中午好，休息一下吧', 'n，下午前先补充点能量'],
  afternoon: ['n，下午好', 'n，继续保持状态', 'n，距离傍晚还有一段时光', 'n，喝点水，动一动'],
  dusk: ['n，傍晚好', 'n，今天辛苦了', 'n，夕阳西下，你还在努力', 'n，快到收工时间了'],
  evening: ['n，晚上好', 'n，夜幕降临了', 'n，今天过得怎么样', 'n，享受安静的夜晚吧'],
  night: ['n，还没睡呀', 'n，夜深了，注意休息', 'n，深夜的努力有人看见', 'n，该去睡觉了'],
});

const NOTE: Record<DaySlot, string[]> = copyTable({
  dawn: ['新的一天，从现在开始', '破晓时分，充满希望', '清晨最是宝贵的时光', '早起的鸟儿有虫吃'],
  morning: ['上午阳光正好，继续加油', '来杯茶，开始高效的上午', '今天的努力从这里出发', '专注一件事，今天就够了'],
  noon: ['记得好好吃饭休息', '午休一会儿，下午更清醒', '日正当中，能量满格', '犒劳一下自己吧'],
  afternoon: ['喝杯水，起来活动一下', '下午适合深度学习', '放首歌，找回状态', '离目标又近了一步'],
  dusk: ['今天的努力都算数', '收获感悟的黄金时刻', '傍晚散个步，清空思绪', '夕阳下的你格外有魅力'],
  evening: ['享受宁静的夜晚时光', '记录今天的收获吧', '夜晚适合沉淀与反思', '适当放松，明天更精彩'],
  night: ['注意休息，明天继续', '夜深了，给自己点掌声', '深夜努力的人终会发光', '好好睡一觉，明天见'],
});

const seed = Math.random();
const pick = (list: string[]) => list[Math.floor(seed * list.length)];

/** hello 带名字，note 是不带名字的那句 */
export const useGreeting = (name: string): { hello: string; note: string } => {
  useCopyVersion();
  const slot = daySlotOf(new Date().getHours());
  return { hello: copyText(pick(HELLO[slot])).replace('n', name), note: copyText(pick(NOTE[slot])) };
};
