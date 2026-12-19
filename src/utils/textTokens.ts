/**
 * 分词（纯函数，不碰 store / 库）：记录索引（navigatorIndex）、记忆匹配（navigatorRecall）、走神位共用。
 * 第 38 批从 navigatorIndex 拆出来——那个文件引着整个 store，单测引不动；规则没有变。
 *
 * 有 Intl.Segmenter（iOS 14.5+ / Android WebView 87+）用词粒度，没有退回二元组。
 */

type Segmenter = { segment: (s: string) => Iterable<{ segment: string; isWordLike?: boolean }> };
let segmenter: Segmenter | null | undefined;
export function getSegmenter(): Segmenter | null {
  if (segmenter !== undefined) return segmenter;
  try {
    const I = (globalThis as unknown as { Intl?: { Segmenter?: new (loc: string, o: { granularity: string }) => Segmenter } }).Intl;
    segmenter = I?.Segmenter ? new I.Segmenter('zh', { granularity: 'word' }) : null;
  } catch { segmenter = null; }
  return segmenter;
}

export const STOP = new Set(['的', '了', '是', '我', '在', '有', '和', '就', '都', '也', '很', '还', '把', '被', '吗', '呢', '吧', '啊', '呀', '哈', '嗯', '这', '那', '个', '一', '不', '没', '去', '来', '要', '想', '说', '今天', '昨天', '明天', '现在', '刚才', '一下', '帮我', '记一下', '一个', '怎么', '怎么样', '什么', '还有', '来着', '多久', '最近', '那个', '那双', '这个']);
/** 单字也当停用（字级兜底时用）：太常见、不带信息 */
export const STOP_CHAR = new Set('的了是我在有和就都也很还把被吗呢吧啊呀哈嗯这那个一不没去来要想说你他她它们着过得地么什怎样今天昨明现记录做事情件下上中里面前后好多少点些'.split(''));
export const CJK = /[一-鿿]/;

/** 中文二元组（分词器切不出的生词靠它：「考研」在词典里没有也能对上） */
function bigrams(clean: string, out: string[]): void {
  for (const chunk of clean.split(' ')) {
    if (!chunk) continue;
    if (!CJK.test(chunk)) { if (chunk.length > 1 && !STOP.has(chunk)) out.push(chunk); continue; }
    const cjk = chunk.replace(/[^一-鿿]/g, '');
    for (let i = 0; i < cjk.length - 1; i++) { const g = cjk.slice(i, i + 2); if (!STOP.has(g)) out.push(g); }
  }
}

const cleanText = (text: string): string => text.toLowerCase().replace(/[\s\p{P}\p{S}]+/gu, ' ').trim();

export function tokenize(text: string): string[] {
  const clean = cleanText(text);
  if (!clean) return [];
  const out: string[] = [];
  const seg = getSegmenter();
  if (seg) {
    for (const part of seg.segment(clean)) {
      const w = part.segment.trim();
      if (!w || w === ' ') continue;
      if (part.isWordLike === false) continue;
      if (STOP.has(w)) continue;
      if (w.length === 1 && CJK.test(w)) continue;
      out.push(w);
    }
  }
  // 词 + 二元组一起索引：词典里有的按词对，没有的按二元组对；两边都有的词（「跑步」既是词也是二元组）分会高一点，无妨
  bigrams(clean, out);
  return [...new Set(out)];
}

/** 字级兜底的查询字：去掉停用字；「鞋」这种单字词也能查到「买鞋」 */
export function queryChars(text: string): string[] {
  const chars = new Set<string>();
  for (const ch of text) if (CJK.test(ch) && !STOP_CHAR.has(ch)) chars.add(ch);
  return [...chars];
}

// ── 记忆匹配用的「实词」分词（第 38 批）──
// tokenize 的二元组是见字就切：「喜欢的歌」会切出「欢的」「的歌」，「明天面试好紧张」会切出跨词的「天面」「试好」——
// 两句不相干的话靠这种碎片也能对上。记忆匹配要的是「这句话和那条记忆说的是不是同一件事」，所以：
//   · 分词器切出来的词照收（词典里的词，可信），去掉「词 + 助词」「数量 / 指代短语」（养了 / 一只 / 我的）；
//   · 二元组只在「连着的单字」里切——分词器不认识的生词（考研 / 陈奕迅 / 拆家）才会被切成一串单字，生词靠它；
//     认识的词之间、词的内部都不切；带虚字的不要；
//   · 再去掉一批「谁都会说」的泛词（喜欢 / 觉得 / 准备 / 时候…）：对上了也说明不了什么；
//   · 纯数字只收三位以上的（996 / 985 是词，「15 号」的 15 不是）。
// 没有分词器的老 WebView 上二元组是唯一的词源：整句切，只滤掉带句末助词 / 人称的碎片（「过敏 / 对象 / 地铁」里的字不能滤）。

/** 虚字：有分词器时，带它的二元组多半是碎片（的歌 / 了一 / 是我）——真词（过敏 / 对象 / 地铁）分词器已经按词收了 */
const FUNC_CHAR = new Set('的了是我在有和就都也很还把被吗呢吧啊呀哈嗯这那个一不没你他她它们着过得地么之与及或而但却又才再更最太挺蛮等让给对从向往到为以所其'.split(''));
/** 句末助词 / 人称：没有分词器时也滤——带它们的二元组一定是碎片 */
const PARTICLE_CHAR = new Set('的了吗呢吧啊呀哈嗯我你们'.split(''));
/** 两个字的词，以这些字开头的多半是数量 / 指代短语（一只 / 几个 / 这些 / 我的 / 你还） */
const LEAD_CHAR = new Set('一几两每这那哪某我你他她它'.split(''));
/** 两个字的词，以这些字结尾的是「词 + 助词」（养了 / 挤了 / 好吗） */
const TAIL_CHAR = new Set('了的吗呢吧啊呀嘛'.split(''));
/** 轻动词 / 能愿词：和它搭在一起的那个字多半才是正主（养猫 / 吃药 / 猫叫），它自己不带话题 */
const LIGHT_CHAR = new Set('想要去来说会能叫吃喝看买卖养喂找带送帮陪等用穿戴开坐打玩听读写学教问回做弄搞拿放换试讲'.split(''));

/** 泛词：太常见，命中不算数 */
const GENERIC = new Set([
  '喜欢', '觉得', '感觉', '知道', '时候', '事情', '东西', '有点', '真的', '其实', '就是', '还是', '但是', '因为', '所以', '然后',
  '可以', '没有', '不是', '自己', '我们', '你们', '他们', '她们', '这样', '那样', '已经', '一直', '应该', '可能', '需要', '想要',
  '开始', '以后', '以前', '之前', '之后', '后来', '一起', '大家', '问题', '时间', '用户', '今年', '明年', '去年', '每天', '有时',
  '经常', '总是', '比较', '非常', '特别', '一些', '很多', '不要', '不能', '不会', '不想', '希望', '打算', '这次', '上次', '下次',
  '一次', '如果', '虽然', '而且', '或者', '只是', '只有', '认为', '表示', '提到', '提起', '说过', '聊到', '聊过', '记得', '想起',
  '关于', '对于', '这种', '那种', '为什么', '多少', '一点', '有些', '一样', '不过', '可是', '当时', '那时', '这里', '那里', '哪里',
  '起来', '出来', '回来', '过来', '下来', '上来', '进行', '一定', '也许', '大概', '好像', '似乎', '的话', '不错', '不好', '很好',
  '挺好', '还好', '还行', '好的', '好吧', '怎样', '如何', '这么', '那么', '多么', '什么样', '有没有', '是不是', '能不能', '会不会',
  '告诉', '看看', '试试', '想想', '说说', '聊聊', '一会', '一会儿', '马上', '刚刚', '正在', '还在', '还没', '终于', '突然',
  '今晚', '今早', '早上', '晚上', '下午', '中午', '上午', '白天', '周末', '这周', '上周', '下周', '这个月', '上个月', '下个月',
  '事儿', '地方', '样子', '情况', '方面', '部分', '原因', '结果', '意思', '办法', '感受', '想法', '心情',
  // 没有话题的动词 / 副词：对上了也不知道说的是哪件事
  '准备', '计划', '决定', '考虑', '发现', '了解', '解决', '处理', '安排', '完成', '参加', '继续', '坚持', '努力', '尝试', '选择',
  '帮忙', '帮助', '谢谢', '感谢', '麻烦', '不用', '当然', '确实', '的确', '果然', '居然', '竟然', '反正', '毕竟', '总之', '另外',
  '比如', '例如', '包括', '以及', '并且', '甚至', '尤其', '主要', '基本', '完全', '几乎', '差不多', '左右', '大约', '至少', '最后',
  '最终', '首先', '目前', '平时', '通常', '偶尔', '有时候', '一般', '正常', '简单', '容易', '重要', '必须', '值得', '愿意', '同意',
  '相信', '明白', '理解', '清楚', '确定', '肯定', '注意', '小心', '记住', '忘记', '忘了', '看到', '听到', '遇到', '碰到', '得到',
  '拿到', '收到', '找到', '想到', '说到', '做到', '感到', '变得', '回答', '回复', '答应', '接受', '改变', '变化', '保持', '影响',
  '出现', '发生', '成为', '作为', '有关', '方式', '方法', '过程', '内容', '状态', '程度', '担心', '怎么办', '好好', '慢慢',
]);

const isGeneric = (w: string): boolean => GENERIC.has(w) || STOP.has(w);
const isSoloCjk = (w: string): boolean => w.length === 1 && CJK.test(w);
/** 英文 / 数字词收不收：两个字符起；纯数字三位起 */
const keepLatin = (w: string): boolean => w.length > 1 && !isGeneric(w) && !(/^\d+$/.test(w) && w.length < 3);

/**
 * 实词：分词器的词（去泛词、去单字、去「词 + 助词」）+ 连着的单字里切出来的二元组（生词）。
 * 返回去重后的列表；英文按整词（≥2 个字符）。
 */
export function contentTokens(text: string): string[] {
  const clean = cleanText(text);
  if (!clean) return [];
  const out = new Set<string>();
  const seg = getSegmenter();
  if (seg) {
    let run = '';
    const flush = () => {
      for (let i = 0; i < run.length - 1; i++) {
        const g = run.slice(i, i + 2);
        if (FUNC_CHAR.has(g[0]) || FUNC_CHAR.has(g[1]) || LIGHT_CHAR.has(g[0]) || LIGHT_CHAR.has(g[1]) || isGeneric(g)) continue;
        out.add(g);
      }
      run = '';
    };
    for (const part of seg.segment(clean)) {
      const w = part.segment.trim();
      if (!w || part.isWordLike === false) { flush(); continue; }
      if (isSoloCjk(w)) { run += w; continue; } // 单字先攒着：连成串的是分词器不认识的生词
      flush();
      if (!CJK.test(w)) { if (keepLatin(w)) out.add(w); continue; }
      if (w.length < 2 || isGeneric(w)) continue;
      if (w.length === 2 && (LEAD_CHAR.has(w[0]) || TAIL_CHAR.has(w[1]))) continue;
      out.add(w);
    }
    flush();
    return [...out];
  }
  for (const chunk of clean.split(' ')) {
    if (!chunk) continue;
    for (const w of chunk.match(/[a-z0-9]+/g) ?? []) if (keepLatin(w)) out.add(w);
    const cjk = chunk.replace(/[^一-鿿]/g, '');
    for (let i = 0; i < cjk.length - 1; i++) {
      const g = cjk.slice(i, i + 2);
      if (PARTICLE_CHAR.has(g[0]) || PARTICLE_CHAR.has(g[1]) || isGeneric(g)) continue;
      out.add(g);
    }
  }
  return [...out];
}

/**
 * 独立成词的单字（「猫」「药」「妈」）：只用来对归档器写的**单字线索词**，不和记忆正文对。
 * 只在有分词器时取——它切出来的独立单字才算数；没有分词器时任何一个字都可能是别的词的一半（「面试」里的「面」），不取。
 */
export function soloChars(text: string): string[] {
  const seg = getSegmenter();
  const clean = cleanText(text);
  if (!seg || !clean) return [];
  const out = new Set<string>();
  const take = (c: string) => { if (CJK.test(c) && !STOP_CHAR.has(c) && !FUNC_CHAR.has(c) && !LIGHT_CHAR.has(c)) out.add(c); };
  for (const part of seg.segment(clean)) {
    const w = part.segment.trim();
    if (part.isWordLike === false) continue;
    if (isSoloCjk(w)) { take(w); continue; }
    // 分词器把「我妈」「猫叫」「养猫」并成了一个词：另一个字是虚字 / 轻动词时，剩下那个字照样算
    if (w.length === 2 && CJK.test(w[0]) && CJK.test(w[1])) {
      const light0 = FUNC_CHAR.has(w[0]) || LIGHT_CHAR.has(w[0]) || LEAD_CHAR.has(w[0]);
      const light1 = FUNC_CHAR.has(w[1]) || LIGHT_CHAR.has(w[1]) || TAIL_CHAR.has(w[1]);
      if (light0 && !light1) take(w[1]);
      else if (light1 && !light0) take(w[0]);
    }
  }
  return [...out];
}
