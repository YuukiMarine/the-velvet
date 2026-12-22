import type { AttributeId, Fortune } from '@/types';
import { TAROT_REFLECTIONS } from './tarotReflections';

export type TarotArcana = 'major' | 'minor';
export type TarotSuit = 'wands' | 'cups' | 'swords' | 'pentacles';
export type TarotOrientation = 'upright' | 'reversed';

/** 一个方位（正/逆）的牌义三件套：关键词、一句话牌意、对号入座描述 */
export interface TarotMeaning {
  keywords: string[];
  meaning: string;
  /** 写给客人看的一段话（tarotReflections.ts）：首句像签文，后面留白让他自己认领 */
  reflection: string;
}

/** 数据文件里手写的原始牌（不含 reflection，由 attachReflection 补齐） */
type RawTarotCard = Omit<TarotCardData, 'upright' | 'reversed'> & {
  upright: Omit<TarotMeaning, 'reflection'>;
  reversed: Omit<TarotMeaning, 'reflection'>;
};

function attachReflection(raw: RawTarotCard): TarotCardData {
  const r = TAROT_REFLECTIONS[raw.id];
  return {
    ...raw,
    upright:  { ...raw.upright,  reflection: r?.upright  ?? raw.upright.meaning },
    reversed: { ...raw.reversed, reflection: r?.reversed ?? raw.reversed.meaning },
  };
}

export interface TarotCardData {
  id: string;
  arcana: TarotArcana;
  /** 0–21 (major) 或 1–14 (minor: 1=Ace, 11=Page, 12=Knight, 13=Queen, 14=King) */
  number: number;
  suit?: TarotSuit;
  name: string;        // 中文
  nameEn: string;
  roman?: string;      // 大阿卡纳罗马数字
  upright: TarotMeaning;
  reversed: TarotMeaning;
  /** 离线兜底时的建议（仅大阿卡纳填充较完整，其他兜底用 meaning 拼接） */
  advice?: { upright: string; reversed: string };
  /** 与五维属性的亲和（用于 AI 未命中时兜底选属性） */
  relatedAttribute?: AttributeId;
  /** 卡面主色（hex） */
  accent: string;
}

// ── 花色 → 元素 / 属性亲和 ──────────────────────────────────
export const SUIT_META: Record<TarotSuit, {
  name: string;
  element: string;
  symbol: string;
  attr: AttributeId;
  color: string;
}> = {
  wands:     { name: '权杖', element: '火', symbol: '🜂', attr: 'guts',      color: '#EF4444' },
  cups:      { name: '圣杯', element: '水', symbol: '🜄', attr: 'kindness',  color: '#F59E0B' },
  swords:    { name: '宝剑', element: '风', symbol: '🜁', attr: 'knowledge', color: '#3B82F6' },
  pentacles: { name: '星币', element: '地', symbol: '🜃', attr: 'dexterity', color: '#10B981' },
};

// ── 大阿卡纳 22 张 ──────────────────────────────────────────

const RAW_MAJOR: RawTarotCard[] = [
  {
    id: 'fool', arcana: 'major', number: 0, roman: '0',
    name: '愚者', nameEn: 'The Fool',
    upright: {
      keywords: ['新的开始', '自由', '纯粹', '冒险', '可能性'],
      meaning: '刚要上路，行李不多，前面什么样还不知道。',
    },
    reversed: {
      keywords: ['鲁莽', '犹豫', '天真', '错失时机'],
      meaning: '没看路就往前冲，或者站在路口迟迟不走。',
    },
    advice: {
      upright: '今日适合踏出舒适区，做一件完全陌生的事。',
      reversed: '先站住，别急着跳。心里没底的一步，可能不是信任，是鲁莽。',
    },
    relatedAttribute: 'guts', accent: '#FBBF24',
  },
  {
    id: 'magician', arcana: 'major', number: 1, roman: 'I',
    name: '魔术师', nameEn: 'The Magician',
    upright: {
      keywords: ['行动', '创造', '技艺', '主动', '意志'],
      meaning: '工具都在桌上了，就差动手。',
    },
    reversed: {
      keywords: ['操控', '才华错置', '自欺'],
      meaning: '有本事，用错了地方；或者光说不练。',
    },
    advice: {
      upright: '今天是动手做的日子，不是再研究一天的日子。',
      reversed: '你擅长的不等于该做的。多问一句动机，再出手。',
    },
    relatedAttribute: 'dexterity', accent: '#A855F7',
  },
  {
    id: 'high_priestess', arcana: 'major', number: 2, roman: 'II',
    name: '女祭司', nameEn: 'The High Priestess',
    upright: {
      keywords: ['直觉', '静默', '内省', '潜意识'],
      meaning: '心里已经有数，只是还没说出来。',
    },
    reversed: {
      keywords: ['迷茫', '自我隔绝', '信号混乱'],
      meaning: '听了太多别人的意见，自己的想法反而听不清。',
    },
    advice: {
      upright: '少说几句，多写几行，让直觉浮上来。',
      reversed: '别信第一反应，今天的直觉可能只是情绪。',
    },
    relatedAttribute: 'knowledge', accent: '#6366F1',
  },
  {
    id: 'empress', arcana: 'major', number: 3, roman: 'III',
    name: '皇后', nameEn: 'The Empress',
    upright: {
      keywords: ['丰盛', '滋养', '创造', '温柔', '生命力'],
      meaning: '养着的东西开始长了，吃的用的都不缺。',
    },
    reversed: {
      keywords: ['过度付出', '停滞', '依赖'],
      meaning: '照顾别人太多，自己那份一直没顾上。',
    },
    advice: {
      upright: '好好吃饭、好好睡觉、给身边人一点好东西。',
      reversed: '照顾别人之前，先问自己今天吃饱了没。',
    },
    relatedAttribute: 'kindness', accent: '#EC4899',
  },
  {
    id: 'emperor', arcana: 'major', number: 4, roman: 'IV',
    name: '皇帝', nameEn: 'The Emperor',
    upright: {
      keywords: ['秩序', '权威', '框架', '掌控'],
      meaning: '该定规矩的时候，把乱的事一条条排好。',
    },
    reversed: {
      keywords: ['僵化', '控制欲', '固执'],
      meaning: '规矩定得太死，反倒把自己卡住了。',
    },
    advice: {
      upright: '今天适合立 SOP，写清楚自己的一天。',
      reversed: '松手一次看看，世界不会因此塌掉。',
    },
    relatedAttribute: 'guts', accent: '#DC2626',
  },
  {
    id: 'hierophant', arcana: 'major', number: 5, roman: 'V',
    name: '教皇', nameEn: 'The Hierophant',
    upright: {
      keywords: ['传承', '指引', '信念', '师长'],
      meaning: '照老办法来，问懂行的人。',
    },
    reversed: {
      keywords: ['打破常规', '个人信念', '反叛'],
      meaning: '不想照老规矩来了，要走自己的路，分寸得自己拿。',
    },
    advice: {
      upright: '去读一本公认的经典，别老看最新的。',
      reversed: '不必为了叛逆而叛逆，也不必为了顺从而顺从。',
    },
    relatedAttribute: 'knowledge', accent: '#9CA3AF',
  },
  {
    id: 'lovers', arcana: 'major', number: 6, roman: 'VI',
    name: '恋人', nameEn: 'The Lovers',
    upright: {
      keywords: ['抉择', '连接', '价值', '合一'],
      meaning: '遇上合得来的人，或者碰上一个要选的岔口。',
    },
    reversed: {
      keywords: ['犹豫', '价值冲突', '错位'],
      meaning: '想要的和该要的对不上，两头都舍不得。',
    },
    advice: {
      upright: '今天做的选择，和"你是谁"有关，慎重。',
      reversed: '先承认冲突，再去调和。压抑不会让它消失。',
    },
    relatedAttribute: 'charm', accent: '#F472B6',
  },
  {
    id: 'chariot', arcana: 'major', number: 7, roman: 'VII',
    name: '战车', nameEn: 'The Chariot',
    upright: {
      keywords: ['决心', '前进', '掌控', '胜利'],
      meaning: '两匹马朝一个方向跑，拉得动了。',
    },
    reversed: {
      keywords: ['失控', '分心', '内耗'],
      meaning: '很用力，可两匹马各跑各的，车没怎么动。',
    },
    advice: {
      upright: '选一件事，只做它，全力冲。',
      reversed: '列清单，把相互矛盾的事挑出一个砍掉。',
    },
    relatedAttribute: 'guts', accent: '#0EA5E9',
  },
  {
    id: 'strength', arcana: 'major', number: 8, roman: 'VIII',
    name: '力量', nameEn: 'Strength',
    upright: {
      keywords: ['温柔的力量', '耐心', '内在', '驯服'],
      meaning: '有耐心，慢慢磨，狮子也会把嘴闭上。',
    },
    reversed: {
      keywords: ['自我怀疑', '情绪失控', '软弱'],
      meaning: '底气不太够，一点小事就压不住火。',
    },
    advice: {
      upright: '面对让你想发火的事，先深呼吸三次。',
      reversed: '你不是不够强，你只是太累了。允许自己休息。',
    },
    relatedAttribute: 'guts', accent: '#F97316',
  },
  {
    id: 'hermit', arcana: 'major', number: 9, roman: 'IX',
    name: '隐士', nameEn: 'The Hermit',
    upright: {
      keywords: ['独处', '内省', '真知', '灯塔'],
      meaning: '一个人提着灯走，想清楚了再回来。',
    },
    reversed: {
      keywords: ['孤立', '回避', '过度自我封闭'],
      meaning: '一个人待得太久，有点走不出来了。',
    },
    advice: {
      upright: '今天少开会，多一个人走路。',
      reversed: '给信任的人发条消息，让世界进来一点。',
    },
    relatedAttribute: 'knowledge', accent: '#64748B',
  },
  {
    id: 'wheel_of_fortune', arcana: 'major', number: 10, roman: 'X',
    name: '命运之轮', nameEn: 'Wheel of Fortune',
    upright: {
      keywords: ['转机', '循环', '机缘', '变化'],
      meaning: '轮子转到这边了，运气有变化。',
    },
    reversed: {
      keywords: ['停滞', '厄运循环', '抗拒变化'],
      meaning: '同一个坑又踩了一次，运气卡住了。',
    },
    advice: {
      upright: '今天留意一个看似不相关的小事，它可能是转折。',
      reversed: '复盘一下最近的不顺，找出重复的那一环。',
    },
    relatedAttribute: 'knowledge', accent: '#8B5CF6',
  },
  {
    id: 'justice', arcana: 'major', number: 11, roman: 'XI',
    name: '正义', nameEn: 'Justice',
    upright: {
      keywords: ['公平', '责任', '因果', '清醒'],
      meaning: '做了什么就得到什么，账算得很清。',
    },
    reversed: {
      keywords: ['不公', '逃避责任', '偏见'],
      meaning: '账没算公平，或者有人不肯认。',
    },
    advice: {
      upright: '今日适合处理拖了很久的账、合同、文件。',
      reversed: '别急着找替罪羊，先问自己"我做过什么导致了这个"。',
    },
    relatedAttribute: 'kindness', accent: '#14B8A6',
  },
  {
    id: 'hanged_man', arcana: 'major', number: 12, roman: 'XII',
    name: '倒吊人', nameEn: 'The Hanged Man',
    upright: {
      keywords: ['视角转换', '暂停', '臣服', '牺牲'],
      meaning: '暂时动不了，倒着看，看见的东西不一样。',
    },
    reversed: {
      keywords: ['僵住', '无意义的等待', '自我牺牲'],
      meaning: '等了很久也没等来什么，白耗着。',
    },
    advice: {
      upright: '今天允许自己什么都不做，观察就好。',
      reversed: '你已经等够了，起身。',
    },
    relatedAttribute: 'knowledge', accent: '#0EA5E9',
  },
  {
    id: 'death', arcana: 'major', number: 13, roman: 'XIII',
    name: '死神', nameEn: 'Death',
    upright: {
      keywords: ['结束', '蜕变', '放下', '新生'],
      meaning: '一件事到头了，腾出地方给下一件。',
    },
    reversed: {
      keywords: ['抗拒改变', '停滞', '未愈合'],
      meaning: '早该结束的还拖着，新的进不来。',
    },
    advice: {
      upright: '清理一件旧物、一段关系、一条过时的习惯。',
      reversed: '承认某件事已经结束了，不必假装它还在。',
    },
    relatedAttribute: 'guts', accent: '#1F2937',
  },
  {
    id: 'temperance', arcana: 'major', number: 14, roman: 'XIV',
    name: '节制', nameEn: 'Temperance',
    upright: {
      keywords: ['平衡', '调和', '耐心', '融合'],
      meaning: '两杯水来回倒，不多不少，刚刚好。',
    },
    reversed: {
      keywords: ['失衡', '极端', '急躁'],
      meaning: '用力过头，杯子里的水洒了。',
    },
    advice: {
      upright: '今天做任何事都少一点，能量要留给后半程。',
      reversed: '停止"再努力一点就好了"的自我催眠，先休息。',
    },
    relatedAttribute: 'kindness', accent: '#06B6D4',
  },
  {
    id: 'devil', arcana: 'major', number: 15, roman: 'XV',
    name: '恶魔', nameEn: 'The Devil',
    upright: {
      keywords: ['束缚', '沉迷', '欲望', '阴影'],
      meaning: '知道不该，还是放不下，链子其实没锁。',
    },
    reversed: {
      keywords: ['觉醒', '挣脱', '释放'],
      meaning: '看清是什么拴着自己了，正在往外挣。',
    },
    advice: {
      upright: '今天小心冲动消费/暴食/拖延——那不是放松，是吞噬。',
      reversed: '做一件你之前不敢做、却知道该做的事。',
    },
    relatedAttribute: 'charm', accent: '#7F1D1D',
  },
  {
    id: 'tower', arcana: 'major', number: 16, roman: 'XVI',
    name: '塔', nameEn: 'The Tower',
    upright: {
      keywords: ['突变', '崩解', '顿悟', '解放'],
      meaning: '事情突然塌了，瞒着的也露出来了。',
    },
    reversed: {
      keywords: ['延迟的崩溃', '警告', '避免'],
      meaning: '早晚要塌的，现在还硬撑着。',
    },
    advice: {
      upright: '今天若有意外，别反抗，看看它露出来的是什么真相。',
      reversed: '主动拆一次墙，比被动被砸要好受得多。',
    },
    relatedAttribute: 'guts', accent: '#B91C1C',
  },
  {
    id: 'star', arcana: 'major', number: 17, roman: 'XVII',
    name: '星星', nameEn: 'The Star',
    upright: {
      keywords: ['希望', '疗愈', '指引', '灵感'],
      meaning: '最难的一段过去了，又有盼头了。',
    },
    reversed: {
      keywords: ['失望', '信念丢失', '焦虑'],
      meaning: '有点泄气，觉得没什么盼头。',
    },
    advice: {
      upright: '今天做一件不求结果的事，只为悦己。',
      reversed: '写下三件今年让你感到希望的小事。',
    },
    relatedAttribute: 'charm', accent: '#38BDF8',
  },
  {
    id: 'moon', arcana: 'major', number: 18, roman: 'XVIII',
    name: '月亮', nameEn: 'The Moon',
    upright: {
      keywords: ['幻象', '潜意识', '不安', '梦'],
      meaning: '看不太清，容易自己吓自己。',
    },
    reversed: {
      keywords: ['真相浮现', '迷雾散', '释然'],
      meaning: '雾散了，原来没那么吓人。',
    },
    advice: {
      upright: '今天做的决定可能带有情绪，先睡一觉再定。',
      reversed: '把一直回避的问题写出来，它不会消失只会变大。',
    },
    relatedAttribute: 'kindness', accent: '#818CF8',
  },
  {
    id: 'sun', arcana: 'major', number: 19, roman: 'XIX',
    name: '太阳', nameEn: 'The Sun',
    upright: {
      keywords: ['喜悦', '成功', '清晰', '生命力'],
      meaning: '天气好，事情也顺，高兴就是高兴。',
    },
    reversed: {
      keywords: ['短暂失意', '过度乐观', '自欺的快乐'],
      meaning: '有点提不起劲，或者高兴得早了点。',
    },
    advice: {
      upright: '去晒太阳，真的。',
      reversed: '开心归开心，别在情绪高峰上签字/承诺。',
    },
    relatedAttribute: 'charm', accent: '#F59E0B',
  },
  {
    id: 'judgement', arcana: 'major', number: 20, roman: 'XX',
    name: '审判', nameEn: 'Judgement',
    upright: {
      keywords: ['觉醒', '召唤', '更生', '和解'],
      meaning: '号角响了，搁着的事该有个交代。',
    },
    reversed: {
      keywords: ['自责', '犹豫', '错失召唤'],
      meaning: '老翻旧账，把自己绊住了。',
    },
    advice: {
      upright: '今天回应一件你"总有一天要做"的事。',
      reversed: '原谅过去的一个版本的自己，然后前进。',
    },
    relatedAttribute: 'kindness', accent: '#FCD34D',
  },
  {
    id: 'world', arcana: 'major', number: 21, roman: 'XXI',
    name: '世界', nameEn: 'The World',
    upright: {
      keywords: ['完成', '整合', '圆满', '成就'],
      meaning: '一圈走完了，该有的都有了。',
    },
    reversed: {
      keywords: ['未竟', '缺口', '停滞于终局'],
      meaning: '就差最后一点，没收尾。',
    },
    advice: {
      upright: '今天适合回顾并做一次总结，让完成的真正完成。',
      reversed: '别跳过结尾去开新的，把那最后一步走完。',
    },
    relatedAttribute: 'dexterity', accent: '#10B981',
  },
];

export const MAJOR_ARCANA: TarotCardData[] = RAW_MAJOR.map(attachReflection);


// ── 小阿卡纳 56 张（精简：关键词 + 一句话） ──────────────

const RANK_NAMES: Record<number, string> = {
  1: 'Ace', 2: 'Two', 3: 'Three', 4: 'Four', 5: 'Five',
  6: 'Six', 7: 'Seven', 8: 'Eight', 9: 'Nine', 10: 'Ten',
  11: 'Page', 12: 'Knight', 13: 'Queen', 14: 'King',
};

const RANK_NAMES_CN: Record<number, string> = {
  1: 'A', 2: '二', 3: '三', 4: '四', 5: '五',
  6: '六', 7: '七', 8: '八', 9: '九', 10: '十',
  11: '侍从', 12: '骑士', 13: '王后', 14: '国王',
};

interface MinorData {
  number: number;
  upKw: string[];
  upMean: string;
  rvKw: string[];
  rvMean: string;
}

// Wands — 权杖（火/胆量：激情、行动、冲突）
const WANDS: MinorData[] = [
  { number: 1,  upKw: ['灵感', '火花', '起点'],      upMean: '冒出一个新点子，手有点痒。', rvKw: ['拖延', '熄火'],       rvMean: '还没开始，劲头先没了。' },
  { number: 2,  upKw: ['规划', '远眺'],              upMean: '站在高处看地图，想下一步去哪。', rvKw: ['犹豫', '范围不清'],   rvMean: '哪儿都想去，结果哪儿也没去。' },
  { number: 3,  upKw: ['扩张', '等船'],              upMean: '船已经放出去了，在岸上等消息。', rvKw: ['延迟', '受阻'],       rvMean: '船晚点了，再等等。' },
  { number: 4,  upKw: ['庆贺', '归属'],              upMean: '一段路走完了，摆桌酒庆祝。', rvKw: ['松懈', '根基动摇'],   rvMean: '酒摆早了，地基还没干。' },
  { number: 5,  upKw: ['冲突', '较劲'],              upMean: '几个人抢着说话，吵归吵，不记仇。', rvKw: ['内耗', '避免冲突'],   rvMean: '有矛盾不说，越憋越大。' },
  { number: 6,  upKw: ['凯旋', '被认可'],            upMean: '赢了，有人鼓掌。', rvKw: ['虚名', '落差'],       rvMean: '掌声有了，自己倒没觉得多高兴。' },
  { number: 7,  upKw: ['防守', '坚守'],              upMean: '站在高处守着，一个对几个。', rvKw: ['退缩', '放弃阵地'],   rvMean: '还没打就先让了。' },
  { number: 8,  upKw: ['加速', '讯息涌来'],          upMean: '消息一条接一条，事情一下子快起来。', rvKw: ['延误', '受阻'],       rvMean: '该来的消息还没来，急也没用。' },
  { number: 9,  upKw: ['疲惫的坚持', '最后一关'],    upMean: '身上带着伤，还守着最后一道门。', rvKw: ['透支', '偏执防御'],   rvMean: '撑过头了，见谁都防着。' },
  { number: 10, upKw: ['重担', '接近终点'],          upMean: '扛得太多，好在快到了。', rvKw: ['压垮', '不愿放下'], rvMean: '有些东西本来不归你扛，你还扛着。' },
  { number: 11, upKw: ['好奇', '新消息'],            upMean: '听到点新鲜事，坐不住了。', rvKw: ['浮躁', '空口承诺'],   rvMean: '说得热闹，第二天就忘了。' },
  { number: 12, upKw: ['行动派', '冲刺'],            upMean: '说走就走，先冲出去再说。', rvKw: ['鲁莽', '半途而废'],   rvMean: '冲出去才发现走错了。' },
  { number: 13, upKw: ['热情的领袖', '自信'],        upMean: '人一到，场子就热了。', rvKw: ['独断', '虚荣'],       rvMean: '风头太盛，旁边的人说不上话。' },
  { number: 14, upKw: ['远见', '愿景'],              upMean: '看得远，也有人愿意跟。', rvKw: ['专横', '急躁'],     rvMean: '嫌别人慢，什么都要自己来。' },
];

// Cups — 圣杯（水/温柔：情感、关系、直觉）
const CUPS: MinorData[] = [
  { number: 1,  upKw: ['情感萌芽', '新关系'],         upMean: '心里一热，有了新的感情或想法。', rvKw: ['情感堵塞', '错失'],    rvMean: '有话堵在心里，没说出来。' },
  { number: 2,  upKw: ['连结', '相互'],               upMean: '两个人碰个杯，谁也不亏谁。', rvKw: ['失衡', '误解'],        rvMean: '一个给得多，一个没接住。' },
  { number: 3,  upKw: ['共庆', '朋友'],               upMean: '跟几个朋友凑一桌，喝一杯。', rvKw: ['社交疲惫', '闹翻'],    rvMean: '局太多了，或者闹了点别扭。' },
  { number: 4,  upKw: ['倦怠', '熟视无睹'],           upMean: '有人递来一杯，没抬头看。', rvKw: ['觉察', '接受新物'],    rvMean: '抬头看了一眼，那杯还不错。' },
  { number: 5,  upKw: ['失落', '悔'],                 upMean: '洒了三杯，后面还有两杯站着。', rvKw: ['走出悲伤', '复原'],    rvMean: '没那么难过了，慢慢在好。' },
  { number: 6,  upKw: ['怀旧', '童真'],               upMean: '想起小时候的事，或者碰见老熟人。', rvKw: ['过度回望', '停滞童年'], rvMean: '老想着从前，眼前的事没顾上。' },
  { number: 7,  upKw: ['选择过多', '幻象'],           upMean: '七个杯子看着都好，有几个是空的。', rvKw: ['看清', '筛选'],        rvMean: '挑来挑去，总算挑定了一个。' },
  { number: 8,  upKw: ['离开', '追寻'],               upMean: '东西都还在，但想去别处看看。', rvKw: ['不甘心', '回头'],      rvMean: '走是走了，还老回头。' },
  { number: 9,  upKw: ['心满', '愿成'],               upMean: '想要的到手了，坐着乐。', rvKw: ['空满', '只是表面'],    rvMean: '到手了，也就那样。' },
  { number: 10, upKw: ['家与圆满', '情感归属'],       upMean: '一家人在一块儿，日子过得不错。', rvKw: ['家庭失和', '表面和谐'], rvMean: '外人看着挺好，家里有别扭。' },
  { number: 11, upKw: ['梦想家', '感性信使'],         upMean: '有人说了句心里话，有点害羞。', rvKw: ['情绪化', '不成熟'],    rvMean: '一会儿高兴，一会儿闹别扭。' },
  { number: 12, upKw: ['浪漫', '追求'],               upMean: '认真去追一个人，或者一件事。', rvKw: ['空想', '不切实'],      rvMean: '想了很多遍，一次也没去。' },
  { number: 13, upKw: ['共情', '成熟关怀'],           upMean: '听得懂别人的难处，自己也站得稳。', rvKw: ['情绪操控', '耗尽'],    rvMean: '操心别人，操心到自己累倒。' },
  { number: 14, upKw: ['心智的掌控', '情感的王'],     upMean: '心里有浪，脸上稳得住。', rvKw: ['喜怒无常', '情绪操控'], rvMean: '情绪一上来就压不住，或者拿感情说事。' },
];

// Swords — 宝剑（风/知识：思考、冲突、真理）
const SWORDS: MinorData[] = [
  { number: 1,  upKw: ['清晰', '洞见'],               upMean: '脑子突然清楚了，一刀切到点子上。', rvKw: ['混乱', '犹豫'],        rvMean: '想法很多，没一个说得清。' },
  { number: 2,  upKw: ['僵局', '蒙眼选择'],           upMean: '蒙着眼睛，两边先都不选。', rvKw: ['犹豫不决', '信息过载'], rvMean: '两边都不敢放，越想越乱。' },
  { number: 3,  upKw: ['心碎', '痛的真相'],           upMean: '听到一句实话，挺伤人的。', rvKw: ['复原', '释怀'],        rvMean: '还疼，不过在好了。' },
  { number: 4,  upKw: ['休整', '暂停'],               upMean: '躺下歇着，什么都先不管。', rvKw: ['重返战场', '疲累回流'], rvMean: '没歇够就又回去了。' },
  { number: 5,  upKw: ['惨胜', '得不偿失'],           upMean: '吵赢了，人也走光了。', rvKw: ['放下争执', '愿意和解'], rvMean: '算了，不吵了。' },
  { number: 6,  upKw: ['过渡', '平静驶离'],           upMean: '坐船离开，水越来越平。', rvKw: ['难以离开', '滞留'],    rvMean: '想走，还没走成。' },
  { number: 7,  upKw: ['策略', '取巧'],               upMean: '走了个巧路子，手脚不太干净。', rvKw: ['被识破', '坦白'],      rvMean: '瞒着的事被人发现了，或者自己说了。' },
  { number: 8,  upKw: ['自我束缚', '作茧'],           upMean: '觉得被困住了，绳子其实绑得不紧。', rvKw: ['解开绳索', '自由'],    rvMean: '绳子松开了，可以走了。' },
  { number: 9,  upKw: ['焦虑', '夜半噩梦'],           upMean: '半夜睡不着，越想越糟。', rvKw: ['清晨', '看清噩梦'],    rvMean: '天亮了，没昨晚想的那么糟。' },
  { number: 10, upKw: ['终局', '最糟的谷底'],         upMean: '到底了，不会更糟了。', rvKw: ['复原开始', '抵岸'],    rvMean: '最难的过去了，天边有点亮。' },
  { number: 11, upKw: ['警觉', '好奇的思辨'],         upMean: '眼睛尖，什么都想问一句。', rvKw: ['刻薄', '八卦'],        rvMean: '话太冲，容易得罪人。' },
  { number: 12, upKw: ['果断', '冲锋'],               upMean: '想好了就冲，谁也拦不住。', rvKw: ['鲁莽', '后果反噬'],    rvMean: '冲太快，自己先磕着了。' },
  { number: 13, upKw: ['理性', '独立判断'],           upMean: '说话直，看得清，不讲情面。', rvKw: ['苛刻', '冷酷'],        rvMean: '话说得太硬，对自己也一样。' },
  { number: 14, upKw: ['公正', '智者'],               upMean: '凭道理办事，说一不二。', rvKw: ['独裁', '傲慢'],        rvMean: '总觉得只有自己是对的。' },
];

// Pentacles — 星币（地/灵巧：物质、实际、身体）
const PENTACLES: MinorData[] = [
  { number: 1,  upKw: ['机会落地', '实物开始'],       upMean: '有个实打实的机会，伸手就能拿。', rvKw: ['错失机会', '浪费'],  rvMean: '机会来过，没接住。' },
  { number: 2,  upKw: ['平衡两件事', '灵活'],         upMean: '两头一起忙，抛着两个球还没掉。', rvKw: ['手忙脚乱', '顾此失彼'], rvMean: '忙不过来，掉了一个球。' },
  { number: 3,  upKw: ['协作', '工艺'],               upMean: '几个人各管一块，活儿做得扎实。', rvKw: ['分工不清', '草率'],    rvMean: '没对好细节，得返工。' },
  { number: 4,  upKw: ['守成', '积累'],               upMean: '把钱攥紧，先守住再说。', rvKw: ['挥霍', '松手'],       rvMean: '攥久了一松手，花得有点多。' },
  { number: 5,  upKw: ['困境', '物质匮乏'],           upMean: '手头紧，外面还下着雪，旁边的窗亮着灯。', rvKw: ['走出寒夜', '求助成功'], rvMean: '最紧的时候过去了，有人肯帮忙。' },
  { number: 6,  upKw: ['给予', '公平交换'],           upMean: '有人给，有人收，谁也不欠谁。', rvKw: ['不对等', '施舍感'],    rvMean: '给是给了，但带着条件。' },
  { number: 7,  upKw: ['耐心', '中段复盘'],           upMean: '种下去了还没熟，歇一会儿看看。', rvKw: ['不耐烦', '重新投入'],  rvMean: '等得不耐烦，想拔了重种。' },
  { number: 8,  upKw: ['专注', '精进'],               upMean: '一件一件地做，手越来越熟。', rvKw: ['机械重复', '厌倦'],    rvMean: '天天做一样的，做腻了。' },
  { number: 9,  upKw: ['独立富足', '自得'],           upMean: '靠自己攒下的，一个人也过得舒服。', rvKw: ['依附', '虚华'],        rvMean: '看着什么都有，其实得看别人脸色。' },
  { number: 10, upKw: ['传承', '长久之财'],           upMean: '家底厚，能留给后面的人。', rvKw: ['守不住', '家族压力'],  rvMean: '家里为钱的事闹，守得吃力。' },
  { number: 11, upKw: ['学徒', '新技能'],             upMean: '刚开始学一门手艺，看得很仔细。', rvKw: ['三分钟热度', '分心'],  rvMean: '学了好几样，没一样学下去。' },
  { number: 12, upKw: ['踏实', '不紧不慢'],           upMean: '慢，但每天都在走。', rvKw: ['迟滞', '过度谨慎'],    rvMean: '太慢了，别人都绕过去了。' },
  { number: 13, upKw: ['务实温暖', '生活家'],         upMean: '会过日子，家里收拾得舒服。', rvKw: ['过度操劳', '物欲'],    rvMean: '从早忙到晚，没给自己留一点。' },
  { number: 14, upKw: ['富足的守护者', '稳'],         upMean: '家业稳当，身边的人也跟着沾光。', rvKw: ['吝啬', '功利'],        rvMean: '钱看得太重，一分都不肯松。' },
];

function buildMinors(suit: TarotSuit, data: MinorData[]): TarotCardData[] {
  const meta = SUIT_META[suit];
  return data.map(d => attachReflection({
    id: `${suit}_${d.number}`,
    arcana: 'minor' as TarotArcana,
    number: d.number,
    suit,
    name: `${meta.name}${RANK_NAMES_CN[d.number]}`,
    nameEn: `${RANK_NAMES[d.number]} of ${suit.charAt(0).toUpperCase()}${suit.slice(1)}`,
    upright:  { keywords: d.upKw, meaning: d.upMean },
    reversed: { keywords: d.rvKw, meaning: d.rvMean },
    relatedAttribute: meta.attr,
    accent: meta.color,
  }));
}

export const MINOR_ARCANA: TarotCardData[] = [
  ...buildMinors('wands',     WANDS),
  ...buildMinors('cups',      CUPS),
  ...buildMinors('swords',    SWORDS),
  ...buildMinors('pentacles', PENTACLES),
];

export const ALL_TAROT: TarotCardData[] = [...MAJOR_ARCANA, ...MINOR_ARCANA];

export const TAROT_BY_ID: Record<string, TarotCardData> = Object.fromEntries(
  ALL_TAROT.map(c => [c.id, c])
);

// ── 牌阵（中长期占卜按周期切换） ────────────────────────────
export type LongReadingPeriod = 'recent' | 'midterm' | 'longterm';

export const SPREAD_POSITIONS: Record<LongReadingPeriod, [string, string, string]> = {
  recent:   ['昨日', '今日', '明日'],
  midterm:  ['现状', '阻碍', '方向'],
  longterm: ['根基', '进程', '结果'],
};

/**
 * 长远档的「底色」位（v2.7.0.6）：客人长按"注入命运的波纹"抽出的一张大阿卡纳，
 * 排在牌阵第一位，与三张一起翻开。它不预测结果，只给这段时期的氛围与基调。
 * 老记录 picked 仍是三张，按 count 判断即可兼容。
 */
export const BASE_POSITION = '底色';
export const periodHasBase = (period: LongReadingPeriod): boolean => period === 'longterm';
export function spreadPositionsFor(period: LongReadingPeriod, count: number): string[] {
  const base = SPREAD_POSITIONS[period] as readonly string[];
  return count === base.length + 1 ? [BASE_POSITION, ...base] : [...base];
}

export const PERIOD_LABELS: Record<LongReadingPeriod, { label: string; hint: string; days: string }> = {
  recent:   { label: '最近',       hint: '这几天的走向',     days: '未来 2–3 天' },
  midterm:  { label: '一段时间',   hint: '几周内的脉络',     days: '2–4 周' },
  longterm: { label: '长远打算',   hint: '月或更久的长期',   days: '数月以上' },
};

// ── 工具函数 ────────────────────────────────────────────────

/** 随机抽 n 张不同的牌，可选限定集合 */
export function drawRandomCards(n: number, pool: TarotCardData[] = ALL_TAROT): TarotCardData[] {
  const copy = [...pool];
  const out: TarotCardData[] = [];
  while (out.length < n && copy.length > 0) {
    const idx = Math.floor(Math.random() * copy.length);
    out.push(copy.splice(idx, 1)[0]);
  }
  return out;
}

/** 随机正/逆位，逆位 35% 概率（略低，保证正位更常见） */
export function randomOrientation(): TarotOrientation {
  return Math.random() < 0.35 ? 'reversed' : 'upright';
}

// ── 吉凶：规则兜底 + 展示元数据 ─────────────────────────────

/**
 * 极性 → 正 / 逆位吉凶（只在离线兜底与老记录补算时使用；AI 路径的吉凶由模型自己给）：
 *   very_positive  大吉 / 中吉
 *   positive       中吉 / 小吉
 *   neutral        小吉 / 小吉   本身不分好坏的牌：僵局、休整、幻象……
 *   heavy          小吉 / 凶     正位是考验、逆位是卡死：倒吊人、死神、权杖十……
 *   grim           凶   / 小吉   韦特体系里的重牌，正位最重、逆位反而缓和：塔、恶魔、月亮、宝剑三九十、星币五……
 */
type Polarity = 'very_positive' | 'positive' | 'neutral' | 'heavy' | 'grim';

/** 22 张大阿卡纳的基础极性 */
const MAJOR_POLARITY: Record<string, Polarity> = {
  fool:             'positive',
  magician:         'positive',
  high_priestess:   'positive',
  empress:          'very_positive',
  emperor:          'positive',
  hierophant:       'positive',
  lovers:           'very_positive',
  chariot:          'positive',
  strength:         'very_positive',
  hermit:           'positive',
  wheel_of_fortune: 'positive',
  justice:          'positive',
  hanged_man:       'heavy',
  death:            'heavy',
  temperance:       'very_positive',
  devil:            'grim',
  tower:            'grim',
  star:             'very_positive',
  moon:             'grim',
  sun:              'very_positive',
  judgement:        'positive',
  world:            'very_positive',
};

/** 小阿卡纳逐张定极性；没列的按 positive（此前一律按阳性处理，宝剑三九十、星币五这类挑战牌被算成了吉） */
const MINOR_POLARITY: Record<string, Polarity> = {
  wands_4: 'very_positive', wands_6: 'very_positive',
  wands_5: 'neutral', wands_7: 'neutral',
  wands_9: 'heavy', wands_10: 'heavy',
  cups_1: 'very_positive', cups_2: 'very_positive', cups_3: 'very_positive', cups_9: 'very_positive', cups_10: 'very_positive',
  cups_4: 'neutral', cups_7: 'neutral', cups_8: 'neutral',
  cups_5: 'grim',
  swords_2: 'neutral', swords_4: 'neutral', swords_7: 'neutral',
  swords_3: 'grim', swords_5: 'grim', swords_8: 'grim', swords_9: 'grim', swords_10: 'grim',
  pentacles_9: 'very_positive', pentacles_10: 'very_positive',
  pentacles_4: 'neutral', pentacles_7: 'neutral',
  pentacles_5: 'grim',
};

/** 以卡面 + 正/逆位规则计算吉凶 */
export function inferFortune(cardId: string, orientation: TarotOrientation): Fortune {
  const card = TAROT_BY_ID[cardId];
  const polarity: Polarity = card?.arcana === 'minor'
    ? (MINOR_POLARITY[cardId] ?? 'positive')
    : (MAJOR_POLARITY[cardId] ?? 'positive');
  const up = orientation === 'upright';
  switch (polarity) {
    case 'very_positive': return up ? 'great' : 'good';
    case 'neutral':       return 'small';
    case 'heavy':         return up ? 'small' : 'bad';
    case 'grim':          return up ? 'bad' : 'small';
    case 'positive':
    default:              return up ? 'good' : 'small';
  }
}

export const FORTUNE_ORDER: Fortune[] = ['great', 'good', 'small', 'bad'];

export interface FortuneMeta {
  label: string;
  icon: string;
  accent: string;     // 前景/描边色
  ring: string;       // box-shadow 色（含透明度）
  /** Tailwind 渐变背景类（浅/深色态） */
  bgClass: string;
  borderClass: string;
  textClass: string;
}

export const FORTUNE_META: Record<Fortune, FortuneMeta> = {
  great: {
    label: '大吉', icon: '✨', accent: '#D4AF37', ring: 'rgba(212,175,55,0.45)',
    bgClass: 'bg-gradient-to-br from-amber-100 to-yellow-100 dark:from-amber-900/40 dark:to-yellow-900/30',
    borderClass: 'border-amber-300 dark:border-amber-600/60',
    textClass: 'text-amber-800 dark:text-amber-200',
  },
  good: {
    label: '中吉', icon: '🌿', accent: '#10B981', ring: 'rgba(16,185,129,0.35)',
    bgClass: 'bg-gradient-to-br from-emerald-50 to-teal-50 dark:from-emerald-900/25 dark:to-teal-900/15',
    borderClass: 'border-emerald-200 dark:border-emerald-700/60',
    textClass: 'text-emerald-800 dark:text-emerald-200',
  },
  small: {
    label: '小吉', icon: '🕊', accent: '#3B82F6', ring: 'rgba(59,130,246,0.30)',
    bgClass: 'bg-gradient-to-br from-sky-50 to-indigo-50 dark:from-sky-900/25 dark:to-indigo-900/15',
    borderClass: 'border-sky-200 dark:border-sky-700/60',
    textClass: 'text-sky-800 dark:text-sky-200',
  },
  bad: {
    label: '凶', icon: '⚠', accent: '#B91C1C', ring: 'rgba(185,28,28,0.35)',
    bgClass: 'bg-gradient-to-br from-rose-50 to-red-50 dark:from-rose-950/40 dark:to-red-950/30',
    borderClass: 'border-rose-200 dark:border-rose-700/60',
    textClass: 'text-rose-800 dark:text-rose-200',
  },
};

/** 正位 [1.7, 2.0]，逆位 [1.5, 1.7]（逆位倍率略低） */
export function randomBonusMultiplier(orientation: TarotOrientation): number {
  const roll = Math.random();
  if (orientation === 'upright') {
    return roll < 0.5 ? 1.7 : 2.0;
  }
  return roll < 0.5 ? 1.5 : 1.7;
}
