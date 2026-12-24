/**
 * 这么多时间够做什么（第 38 批 bb）：年终总结「试炼过的时间」那页的一句话。
 *
 * 一张表管从几分钟到几千小时：每一行是「一份要多久」，拿总时间去除，挑最合适的那一行来说。
 * 说的是「够……」，所以份数只往下取；剩下的零头越少越好，份数越小越好（「来回五趟」比「二十三趟」有感觉）。
 * 同样的时间永远是同一句，重温时不会变。时长都是查过的常见值，取的是偏长的一头，说「够」不会说大。
 */

interface Like {
  id: string;
  /** 一份多少分钟 */
  unit: number;
  /** 最多说到几份（默认 1：只在刚好够一份时用） */
  max?: number;
  /** 不得已才用的（换算味重的）：分数往后排 */
  plain?: number;
  say: (n: string, count: number) => string;
}

const CN = ['', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十'];
/** 十以内写汉字（两趟、五遍），再往上写数字，前后空一格 */
const num = (n: number): string => (n <= 10 ? CN[n] : ` ${n} `);

// @copy
const TABLE: readonly Like[] = [
  // 几分钟到一两个小时
  { id: 'noodle', unit: 3, max: 3, say: (n) => `够泡好${n}碗面。` },
  { id: 'song', unit: 4, max: 15, say: (n) => `够从头到尾听完${n}首歌。` },
  { id: 'sunlight', unit: 8.4, max: 2, say: (n, c) => (c === 1 ? '够阳光从太阳照到地球。' : `够阳光从太阳照到地球，跑${n}趟。`) },
  { id: 'episode', unit: 24, max: 10, say: (n) => `够看${n}集动画。` },
  { id: 'match', unit: 90, max: 4, say: (n) => `够踢满${n}场足球赛。` },
  { id: 'iss', unit: 93, max: 15, say: (n) => `够空间站绕着地球飞${n}圈。` },
  { id: 'film', unit: 120, max: 8, say: (n) => `够看${n}部电影。` },
  // 几小时到一两天
  { id: 'titanic', unit: 195, max: 5, say: (n, c) => (c === 1 ? '够把《泰坦尼克号》从头看到尾。' : `够把《泰坦尼克号》从头看到尾，看${n}遍。`) },
  { id: 'gala', unit: 280, max: 6, say: (n, c) => (c === 1 ? '够把春晚从开场看到《难忘今宵》。' : `够把春晚从开场看到《难忘今宵》，看${n}届。`) },
  { id: 'season', unit: 288, max: 6, say: (n) => `够追完${n}季十二集的动画。` },
  { id: 'jh', unit: 270, say: () => '够坐高铁从北京到上海。' },
  { id: 'jh2', unit: 540, max: 9, say: (n, c) => (c === 1 ? '够坐高铁从北京到上海，再坐回来。' : `够坐高铁从北京到上海，来回${n}趟。`) },
  { id: 'jg', unit: 480, say: () => '够坐高铁从广州一路坐到北京。' },
  { id: 'rings', unit: 720, max: 5, say: (n) => `够把《指环王》三部曲的加长版看${n}遍。` },
  { id: 'nyc', unit: 900, say: () => '够从上海飞到纽约。' },
  { id: 'nyc2', unit: 1800, max: 4, say: (n, c) => (c === 1 ? '够从上海飞到纽约，再飞回来。' : `够从上海飞到纽约，来回${n}趟。`) },
  // 几天到几十天
  { id: 'lhasa', unit: 2820, say: () => '够坐火车从上海一路到拉萨。' },
  { id: 'lhasa2', unit: 5640, max: 6, say: (n, c) => (c === 1 ? '够坐火车从上海到拉萨，再坐回来。' : `够坐火车从上海到拉萨，来回${n}趟。`) },
  { id: 'dream', unit: 3600, max: 8, say: (n) => `够把《红楼梦》从头到尾读${n}遍。` },
  { id: 'licence', unit: 3720, say: () => '够在驾校把学时从头修到满。' },
  { id: 'moon', unit: 4560, say: () => '够阿波罗 11 号从地球飞到月球。' },
  { id: 'moon2', unit: 11720, max: 9, say: (n, c) => (c === 1 ? '够阿波罗 11 号去一趟月球，再回来。' : `够阿波罗 11 号去月球，来回${n}趟。`) },
  { id: 'siberia', unit: 10080, say: () => '够坐火车横穿西伯利亚，从莫斯科一直到海边。' },
  { id: 'walk', unit: 15600, max: 9, say: (n, c) => (c === 1 ? '够从北京一步一步走到上海。' : `够从北京一步一步走到上海，走${n}趟。`) },
  { id: 'eighty', unit: 115200, say: () => '够照着《八十天环游地球》走完一整圈。' },
  // 兜底：换成天数说
  { id: 'nights', unit: 1440, max: 400, plain: 0.05, say: (n) => `不睡不歇，也要整整${n}天${n}夜。` },
  { id: 'workday', unit: 480, max: 1200, plain: 0.14, say: (n) => `按一天八个小时算，满满当当${n}天。` },
];

export interface TimeLikeHit { id: string; count: number; text: string }

/** 这么多分钟够做什么；不到三分钟没什么好比的，返回 null */
export function timeLike(minutes: number): TimeLikeHit | null {
  if (!Number.isFinite(minutes) || minutes < 3) return null;
  let best: { row: Like; count: number; score: number } | null = null;
  for (const row of TABLE) {
    // 差百分之一就满一份的，算满
    const count = Math.floor(minutes / row.unit + 0.01);
    if (count < 1 || count > (row.max ?? 1)) continue;
    const left = Math.max(0, minutes - count * row.unit) / minutes;
    const score = left + Math.min(0.2, (count - 1) * 0.012) + (row.plain ?? 0);
    if (!best || score < best.score) best = { row, count, score };
  }
  if (!best) return null;
  return { id: best.row.id, count: best.count, text: best.row.say(num(best.count), best.count) };
}
