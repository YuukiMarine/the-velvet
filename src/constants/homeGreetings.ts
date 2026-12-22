/**
 * 首页的问候（第 39 批重写，几套首页共用一份；原来三个文件各抄一份）。
 *
 * 写法：熟人随口一句，说这个钟点看得见的事。不打气、不抒情，也别写「今天还没记录」这类可能不属实的话。
 * 副题控制在十六个字以内；红色皮肤的日期卡会在第一个「，」处拆成两行。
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
  dawn: ['早', '起得挺早', '早饭吃了没', '醒透了没'],
  morning: ['上午好', '来啦', '今天先做哪件', '坐稳了，开工'],
  noon: ['中午好', '午饭吃什么', '该吃饭了', '歇会儿'],
  afternoon: ['下午好', '困不困', '还剩几件没做', '喝口水'],
  dusk: ['傍晚好', '忙完没有', '晚饭吃什么', '差不多收工了'],
  evening: ['晚上好', '回来啦', '今天过得怎么样', '歇下来了没'],
  night: ['还没睡', '该睡了', '几点了还醒着', '夜里好'],
};

/** 副题 */
export const HOME_SUBTEXTS: Record<DaySlot, readonly string[]> = {
  dawn: ['先把今天要做的写下来', '出门前看一眼天气', '早饭别省', '闹钟响到第几遍才起的'],
  morning: ['先做最烦的那件', '茶凉之前做完一件', '手机扣过来放，试一个小时', '上午的脑子最好使'],
  noon: ['午饭吃什么，比上午的活还难', '眯二十分钟，记得定闹钟', '上午做了什么，趁记得写一条', '吃完走两步再坐下'],
  afternoon: ['三点前后最犯困，起来接杯水', '剩下的事，挑件小的先做', '坐久了，站起来转转', '晚饭前还能做完一件'],
  dusk: ['今天做了什么，先记一笔', '晚饭吃点热的', '没做完的，明天接着来', '走路别看手机'],
  evening: ['今天做了什么，写两句', '明天要带的，现在就放包里', '玩一会儿也行，不扣点数', '碗洗了没'],
  night: ['手机放远点，明天见', '没做完的，明天再说', '再刷十分钟就睡，说过几遍了', '现在睡，还能睡够'],
};

/** 黄色 / 自定义皮肤的副题前面挂一个小图标 */
export const SLOT_ICONS: Record<DaySlot, string> = {
  dawn: '🌅', morning: '☀️', noon: '🍚', afternoon: '🍵', dusk: '🌇', evening: '🌙', night: '🛌',
};
