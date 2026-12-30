/**
 * navigatorWho — 「谁是谁」（V2.8.6 第 46 批）：写给模型看的每一行事实，都说清楚是谁的。
 *
 * 用户报的两个方向，都出在资料没写主语：
 *   · 把用户的事当成自己的——常驻记忆清单（第 38 批起整张贴在人格设定后面）里很多条没有主语（「养了一只叫年糕的猫」），
 *     用户自己改过的还是第一人称（「我对花生过敏」）；模型顺着「你是……」往下读，就当成了自己的设定。
 *     折出去的前情提要里又管助手叫「AI」，没说那就是它自己。
 *   · 把自己的人设套到用户身上——开口前「先想一遍」那一步（navigatorRead）只有人格设定和最近几轮话，不知道用户是谁：
 *     高中生人设把「写不完了」想成「作业写不完」，想出来的结论又写着「照这个判断来」。
 *
 * 只管写法，不碰库：用户存着的记忆 / 画像 / 聊天一个字都不改，写给模型的时候才补上主语、分好段。
 * 纯函数；凡是要把用户的事写给模型看的地方都走这里，别各写各的。
 */
import type { NavigatorMemo } from '@/types';

// ── 一条事实 ──

/** 引号里的话不算第一人称（「口头禅是『我太难了』」说的还是他） */
const QUOTED = /「[^」]*」|『[^』]*』|“[^”]*”|"[^"]*"/g;
/** 带「我」「你」的：是他自己写的原话，不是归档器写的中性句子 */
const VOICED = /我|咱|俺|本人|你|您|\b(?:i|i'm|my|me|you|your)\b/i;
/** 开头像一句嘱咐（「别在深夜催」「叫小满」）：补主语会补成「用户别……」 */
const TOLD = /^(?:别|不要|不许|不准|请(?!假|客)|记得|记住|叫(?!了)|称呼)/;
/** 开头已经说了是谁 */
const NAMED = /^(?:他|她|ta(?![a-z]))/i;
/** 他的人、他的东西：补成「用户的……」才通 */
const BELONGS = new RegExp(`^(?:${[
  '妈', '爸', '母亲', '父亲', '父母', '哥', '姐', '弟', '妹', '爷爷', '奶奶', '外公', '外婆', '姥', '男友', '女友', '男朋友', '女朋友', '对象',
  '老公', '老婆', '丈夫', '妻子', '孩子', '儿子', '女儿', '室友', '同学', '同桌', '同事', '老板', '主管', '领导', '老师', '导师', '朋友', '闺蜜',
  '猫', '狗', '宠物', '生日', '名字', '昵称', '专业', '学校', '公司', '老家', '家乡', '工作', '职业', '身高', '体重', '血型', '星座', '口头禅',
  '爱好', '目标', '梦想', '手机', '电脑',
].join('|')})`);

const bareOf = (t: string): string => t.replace(QUOTED, '');

/** 这段文字是他自己写的口气吗（带「我」「你」）：照引，别改 */
export const isVoiced = (text: string): boolean => VOICED.test(bareOf(text));

/**
 * 一条关于用户的事实 → 写明是谁的。
 *   · 已经写了「用户」的照原样；
 *   · 他自己写的（带「我」「你」、一句嘱咐、点了助手的名字）照引成他的原话——补主语反而会补错；
 *   · 省了主语的补上「用户」。
 * self = 当前助手的名字：用户写的「小雨是高二学生」说的是助手，不能补成「用户小雨……」。
 */
export function aboutUser(raw: string, self = ''): string {
  const t = raw.trim();
  const bare = bareOf(t);
  if (!t || /用户|对方/.test(bare)) return t;
  const name = self.trim();
  if (VOICED.test(bare) || TOLD.test(t) || (name.length > 1 && t.includes(name))) return `他自己写的：「${t}」`;
  if (NAMED.test(t)) return t;
  if (BELONGS.test(t)) return `用户的${t}`;
  return /^[A-Za-z]/.test(t) ? `用户 ${t}` : `用户${t}`;
}

/** 句子是在问人：问号收尾，或「……了吗 / 怎么样了」这种 */
export function isAsking(text: string): boolean {
  const t = text.replace(/[\s。.!！~～…]+$/, '');
  return /[?？]$/.test(t) || (/(?:吗|呢|了没有?|怎么样了?|咋样了?|如何了?)$/.test(t) && !/不(?:怎么样|咋样)了?$/.test(t));
}

/**
 * 只挂着一句话头的记忆：那天归档器没留下事实、只留了一句下次要问的话，正文就是那句问话（见 persistMemories 末尾）。
 * 它不是关于谁的事实，不进常驻清单；用户说到同一件事时照样带出来，写明是「你想问他的」。
 */
export const isAskOnly = (m: Pick<NavigatorMemo, 'source' | 'text' | 'followUp' | 'cues' | 'colorHint'>): boolean =>
  m.source === 'chat' && !m.cues?.length && !m.colorHint && (m.text === m.followUp || isAsking(m.text));

/** 一条记忆写给模型看的正文 */
export const memoFact = (m: Pick<NavigatorMemo, 'source' | 'text' | 'followUp' | 'cues' | 'colorHint'>, self = ''): string =>
  isAskOnly(m) ? `你想问他的：${m.text}` : aboutUser(m.text, self);

// ── 他是谁 ──

/** 用户的一张小名片：「他是谁」那一行从这里来（库的读取在 navigatorMemory.loadWho） */
export interface WhoCard {
  /** 画像「身份与处境」；没写为空 */
  identity: string;
  /** 画像「近况」；没写 / 过时为空 */
  recent: string;
  /** 身份还没写时，拿看得出他是做什么的一两条记忆顶上（已经写明是他的） */
  facts: string[];
  /** 人格设定里写明的两人关系那一句（「你和用户是同班同桌」）；没写为空 */
  bond?: string;
}
export const NOBODY: WhoCard = { identity: '', recent: '', facts: [] };

const HIM = '(?:用户|对方|我|他|她)';
const TIE = `(?:${[
  '同班', '同桌', '同学', '同校', '同级', '同届', '同寝', '室友', '舍友', '同门', '同事', '同公司', '同部门', '同组', '同行', '搭档', '队友', '战友', '邻居', '发小', '青梅竹马',
  '学长', '学姐', '学弟', '学妹', '师兄', '师姐', '师弟', '师妹', '学生', '老师', '家教', '教练', '上司', '下属', '老板', '恋人', '情侣', '男友', '女友', '男朋友', '女朋友',
  '老公', '老婆', '丈夫', '妻子', '家人', '哥哥', '姐姐', '弟弟', '妹妹', '兄妹', '姐弟', '兄弟', '姐妹', '妈妈', '爸爸', '女儿', '儿子', '同一[个所家]', '一个(?:班|学校|公司|宿舍|部门)',
].join('|')})`;
const BOND = new RegExp([
  `[和跟与]${HIM}.{0,10}${TIE}`, `(?:是${HIM}的?|${HIM}的).{0,8}${TIE}`, `(?:你们|我们|咱们|你俩|两人).{0,12}${TIE}`, `${HIM}也?是你的?.{0,8}${TIE}`,
].join('|'));
/**
 * 人格设定里写明了两人是什么关系的那一句（没有为空）。用户自己定的世界观：写着「你和用户是同班同桌」，
 * 那功课、作息本来就一样，不算「把自己的人设套到他身上」——这种时候照设定来，别硬分开。
 */
export function bondOf(persona: string): string {
  const hit = persona.split(/[，。；！？,;!?\n]|——/).map((x) => x.trim()).find((x) => BOND.test(x));
  return hit ? hit.slice(0, 40) : '';
}

const TRADES = new RegExp([
  '学生', '小学', '初中', '高中', '[初高][一二三]', '大[一二三四]', '大学', '学院', '专业', '研究生', '读研', '考研', '读博', '博士', '硕士', '上学', '毕业', '班主任', '同桌',
  '上班', '工作', '公司', '单位', '职业', '实习', '加班', '同事', '主管', '老板', '领导', '客户', '老师', '医生', '护士', '律师', '会计', '程序员', '工程师', '设计师', '编辑',
  '自由职业', '创业', '开店', '退休', '全职', '待业', '失业', '\\d+ ?岁', '\\d0后',
].join('|'));
/**
 * 这条记忆看得出他是做什么的（上学 / 上班 / 多大）：画像没写时才拿来顶「他是谁」。
 * 别的记忆不拿——「对花生过敏」贴在每一轮的末尾，只会让它老往那上面扯。
 */
export const tellsWho = (text: string): boolean => TRADES.test(text);

/** 这种关系里，两个人的功课 / 工作、作息本来就一样（学长、恋人、家人不算） */
const SAME_BOAT = /同[班桌学校级届寝门事组]|同公司|同部门|室友|舍友|同一[个所家]|一个(?:班|学校|公司|宿舍|部门)/;
const sameBoat = (w: WhoCard): boolean => !!w.bond && SAME_BOAT.test(w.bond);

/** 画像的一块：他自己写的（带「我」）照引，免得「我是大三学生」被读成助手在说自己 */
const profileText = (t: string): string => (isVoiced(t) ? `他自己写的「${t.trim()}」` : t.trim());

/** 光说「不知道，别猜」不够硬：高中生人设照样会问「在写哪科」。把话说到底 */
const DONT_ASSUME = '别猜，更别默认他和你一样（你上学不代表他也上学，你上班不代表他也上班）';
const UNKNOWN = `还不知道他多大、是学生还是在上班：${DONT_ASSUME}`;

/** 「他是谁」的内容：有身份写身份；没有就拿看得出来的记忆顶上；都没有就明说不知道，别猜 */
export function whoText(w: WhoCard, withRecent = true): string {
  const recent = withRecent && w.recent.trim() ? `近况：${profileText(w.recent)}` : '';
  const bond = w.bond ? `人格设定里写明了「${w.bond}」，这层关系照设定来${sameBoat(w) ? '：该一样的（功课 / 工作、作息）就是一样的' : ''}` : '';
  if (w.identity.trim()) return [profileText(w.identity), recent, bond].filter(Boolean).join('；');
  const known = [recent, ...w.facts, bond].filter(Boolean);
  return known.length ? `${known.join('；')}。别的没写到就是不知道：${sameBoat(w) ? '别猜' : DONT_ASSUME}` : UNKNOWN;
}

/** 天级块里打头的那一行 */
export const whoHead = (w: WhoCard): string => `【他是谁】${whoText(w, false)}`;

/** 回合末尾、紧挨着「你是谁」的那一行：两个人是谁，最后再说一遍 */
export const whoTail = (w: WhoCard): string => `【他是谁】${whoText(w, false)}${!w.identity.trim() ? '' : sameBoat(w) ? '（说的是他）' : '（是他，不是你；没写到的别默认他和你一样）'}`;

// ── 说明和分段 ──

/** 一句话的说明：不带整套规范的调用（问候、日记、签名……）用这一句 */
export const WHO_BRIEF =
  '你和他是两个人：资料里的「用户」「他」「ta」「对方」是正在和你聊天的这个人，「你」「AI」和你的名字才是你。'
  + '他的经历、身体状况、猫狗、朋友不是你的；你的年纪、身份、学校 / 工作也别套到他身上，没写的就是不知道，别猜。';

/** 正式回答的规范里最前面那一段 */
export const WHO_RULES = `## 你和他是两个人（先分清这个）
- 资料里的「用户」「他」「ta」「对方」，都是正在和你聊天的这个人；「你」「AI」和你的名字，才是你。数据区里的记录、待办、账、愿望、塔罗，也都是他的。
- 你的年纪、身份、学校 / 工作、考试、作息只是**你的**，别套到他身上。他是做什么的，照【他是谁】、人格设定里明写的你们的关系和他亲口说的来；都没有就是不知道，别拿你自己的处境去猜。
- 「他的事」那一段里的经历、喜好、身体状况、作息、猫狗、朋友，都是**他的**，不是你的。他问「你……」，问的是你：照你的设定和「你自己的事」答，没有的就说没有，别拿他的事来答。
- 他没说清是什么事（「写不完了」「又被说了」「终于放假了」），别替他补成作业、上班、考试（设定里写明你们同班、同公司的除外）：照他的原话接；要问就问「写什么呢」「谁说你了」，别带着猜问「哪科」「哪个项目」，也别说「别刷题了」这种只有你才有的事。
- 上面的对话里你要是说错过（把他的事说成自己的、把他当成和你一样的人），以这里为准，别顺着错下去。`;

const HIS_HEAD = '## 他的事（写的都是正在和你聊天的这个人，不是你）';
const OWN_HEAD = '## 你自己的事（只有这一段、人格设定和【你今天的一天】说的是你；别的经历、喜好、身体状况、猫狗、朋友都是他的）';

/**
 * 天级块分成两段：他的事（他是谁、常驻记忆清单、简报、塔罗）和你自己的事（对他的印象、日记）。
 * 以前几块接着往下贴，人格设定后面紧跟着就是用户的记忆，中间没有一句「下面换人了」。
 */
export function splitDayLevel(his: string[], own: string[]): string {
  const mine = own.filter(Boolean);
  return [HIS_HEAD, ...his.filter(Boolean), ...(mine.length ? [OWN_HEAD, ...mine] : [])].join('\n');
}

/** 用户画像那一行（回合和问候共用） */
export const profileLine = (profile: string): string =>
  (profile ? `【用户画像（长期；说的是他，里面的「我」也是他）】${profile}` : '');
