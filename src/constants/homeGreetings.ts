/**
 * 首页的问候（几套首页共用一份；原来三个文件各抄一份）。
 *
 * 第 39 批重写过一版，作者审过以后全部换回了原来的句子——这里的每一句都是定稿，别再成批改写。
 * 红色皮肤的日期卡会在第一个「，」处把副题拆成两行。
 */
export type DaySlot = 'dawn' | 'morning' | 'noon' | 'afternoon' | 'dusk' | 'evening' | 'night';

export const daySlotOf = (hour: number): DaySlot => {
  if (hour >= 5 && hour < 9) return 'dawn';
  if (hour >= 9 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 14) return 'noon';
  if (hour >= 14 && hour < 17) return 'afternoon';
  if (hour >= 17 && hour < 19) return 'dusk';
  if (hour >= 19 && hour < 22) return 'evening';
  return 'night';
};

/** 接在「名字，」后面的半句 */
export const HOME_GREETINGS: Record<DaySlot, readonly string[]> = {
  dawn: ['新的一天开始了', '晨光已到，起身了', '早安，今天也要加油', '清晨的空气真好'],
  morning: ['上午好呀', '精神抖擞地来了', '今天也是充满可能的一天', '感觉今天会很顺利'],
  noon: ['午安', '吃饭了吗', '中午好，休息一下吧', '下午前先补充点能量'],
  afternoon: ['下午好', '继续保持状态', '距离傍晚还有一段时光', '喝点水，动一动'],
  dusk: ['傍晚好', '今天辛苦了', '夕阳西下，你还在努力', '快到收工时间了'],
  evening: ['晚上好', '夜幕降临了', '今天过得怎么样', '享受安静的夜晚吧'],
  night: ['还没睡呀', '夜深了，注意休息', '深夜的努力有人看见', '该去睡觉了'],
};

/** 副题 */
export const HOME_SUBTEXTS: Record<DaySlot, readonly string[]> = {
  dawn: ['新的一天，从现在开始', '破晓时分，充满希望', '清晨最是宝贵的时光', '早起的鸟儿有虫吃'],
  morning: ['上午阳光正好，继续加油', '来杯茶，开始高效的上午', '今天的努力从这里出发', '专注一件事，今天就够了'],
  noon: ['记得好好吃饭休息', '午休一会儿，下午更清醒', '日正当中，能量满格', '犒劳一下自己吧'],
  afternoon: ['喝杯水，起来活动一下', '下午适合深度学习', '放首歌，找回状态', '离目标又近了一步'],
  dusk: ['今天的努力都算数', '收获感悟的黄金时刻', '傍晚散个步，清空思绪', '夕阳下的你格外有魅力'],
  evening: ['享受宁静的夜晚时光', '记录今天的收获吧', '夜晚适合沉淀与反思', '适当放松，明天更精彩'],
  night: ['注意休息，明天继续', '夜深了，给自己点掌声', '深夜努力的人终会发光', '好好睡一觉，明天见'],
};

/** 黄色 / 自定义皮肤的副题前面挂的小图标：和 HOME_SUBTEXTS 一句对一个（蓝、红两套皮肤是纯文字，不用） */
export const HOME_SUBTEXT_ICONS: Record<DaySlot, readonly string[]> = {
  dawn: ['🌅', '🌄', '🌿', '☀️'],
  morning: ['☀️', '🍵', '💪', '🎯'],
  noon: ['🍽️', '😴', '🌞', '🥗'],
  afternoon: ['🌤️', '📖', '🎵', '🌿'],
  dusk: ['🌇', '🌆', '🍊', '✨'],
  evening: ['🌙', '📝', '🕯️', '🎮'],
  night: ['🌟', '🌙', '💫', '🛌'],
};
