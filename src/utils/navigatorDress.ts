/**
 * navigatorDress — 助手这一侧的「换装」（第 51 批 b）：认出他想给 App 换个样子，出一张确认卡；确认后单独开一个任务去做（src/tailor）。
 *
 * 助手的上下文是它和用户的聊天记录，很珍贵：规范、主题包、检查结果一个字都不进来。它只看得到一行进度（dressContextLine），
 * 和他那张卡现在到哪一步了（dressDigest）。任务正做着的时候，他在聊天里说的、和这身有关的话，分诊照样出 dress，
 * store 认出任务还活着就直接转过去，不再开卡。
 *
 * 和试炼一个做法：这几轮话里像在说界面，协议里才接进这一种卡；其余的轮次，分诊提示词和以前一个字都不差。
 */
import type { TailorJob } from '@/tailor/state';

export interface DressDraft {
  kind: 'dress';
  /** 他想要的样子，照原话 */
  text: string;
  /** 从头做一份，不从现在这身改 */
  fresh?: boolean;
  /** 从指定的一份改（主题包详情里点「接着改」来的） */
  packId?: string;
  packName?: string;
  /** 任务正做着：这句直接转过去，不出卡 */
  relay?: boolean;
}

/** 线索词：宁可宽一点，开不开还是看规则里那条「只认要动这个 App 的界面」 */
export const DRESS_CUE_RE = /主题|皮肤|换装|换(一)?身|界面|外观|配色|颜色|底色|底图|图标|字体|标题|圆角|风格|好看|太(亮|暗|素|花)|theme|skin/i;
/** 任务正等他回话、或者刚刚还有动静：不带线索词的短句（「黑体吧」「再亮一点」）也可能是在说它 */
export const dressCue = (said: string, job: Pick<TailorJob, 'status' | 'touchedAt'> | null, now: number): boolean =>
  DRESS_CUE_RE.test(said) || (!!job && (job.status === 'asking' || now - job.touchedAt < 10 * 60_000));

export const dressDraftFromAction = (a: Record<string, unknown>, alive: boolean): DressDraft | undefined => {
  const text = (typeof a.text === 'string' ? a.text : '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (text.length < 2) return undefined;
  const fresh = a.fresh === true;
  // 说了从头来就是新的一份，不往正做着的那个里转
  return { kind: 'dress', text, ...(fresh ? { fresh } : {}), ...(alive && !fresh ? { relay: true } : {}) };
};

/** 确认卡上的几行 @copy */
export const dressPreviewLines = (d: DressDraft): string[] => [
  `「${d.text}」`,
  d.packName ? `从「${d.packName}」接着改` : d.fresh ? '从头做一份' : '从现在这身改起',
  '用你接的模型单独去做，一两分钟；做好了先试穿，不满意接着说',
];
/** 回执 @copy */
export const dressReceipt = (): string => '开始做了，进度就在这张卡上。';

// ── 给模型看的 ──

const STATE: Record<TailorJob['status'], string> = { writing: '正在做', asking: '在等他回答', ready: '做好了', error: '卡住了', stopped: '停着' };
const WORN: Record<TailorJob['worn'], string> = { no: '他还没试穿', trying: '他正在试穿', kept: '他试穿后留下了，现在就穿着', back: '他试穿后换回去了' };
const stateOf = (job: TailorJob): string =>
  `${STATE[job.status]}${job.status === 'asking' && job.ask ? `：「${job.ask.q}」` : ''}${job.draft ? `，第 ${job.draft} 稿${job.status === 'ready' ? `，${WORN[job.worn]}` : ''}` : ''}`;
/** 卡片实录里的那一行：这张卡的任务到哪一步了 */
export const dressDigest = (d: DressDraft, cardId: string, job: TailorJob | null): string =>
  `「${d.text.slice(0, 40)}」${job?.id === cardId ? `（${stateOf(job)}）` : ''}`;
/** 背景资料里的那一行。只有进度：里面怎么做的它不知道，也不用它管。做好半小时以后就不再提，别一直占着它的上下文 */
export const dressContextLine = (job: TailorJob | null, now: number): string => (job && (job.status === 'writing' || job.status === 'asking' || (job.status !== 'stopped' && now - job.touchedAt < 30 * 60_000))
  ? `【换装任务】有一个单独的任务在给这个 App 换样子：${stateOf(job)}。里面怎么做你看不到，也不用你操心；他要是说哪儿想改，话会自己转过去，你顺着聊就行，别替它保证效果。`
  : '');
/** 分诊数据块里的那一行 */
export const dressTriageLine = (job: TailorJob | null): string => (job && job.status !== 'stopped' ? `【换装任务】${stateOf(job)}` : '');
/** 表演阶段看的那一行（本轮的卡） */
export const dressDraftLine = (d: DressDraft): string => (d.relay
  ? `- 他对正在做的那身说的「${d.text}」已经转给换装任务了（没有新开卡，不用他确认；做好会在原来那张卡上说）`
  : `- 换装「${d.text}」（确认后单独开一个任务去做，一两分钟，做好先试穿）`);

// ── 分诊协议里的那几段 ──

export const DRESS_ACTION_PROTOCOL =
  '{"kind":"dress","text":"他想要的样子，照原话写全","fresh":false}（用户要你给**这个 App 的界面**换个样子：换一身主题、改配色、改标题 / 图标 / 底图、改界面上的叫法。fresh：他明说要从头做一份才填 true）';
export const DRESS_RULE_PROTOCOL =
  '- 「给我换身秋天的主题 / 这身太暗了 / 图标换成圆的 / 标题再大点」出 dress：只认**要动这个 App 界面**的要求，text 写全他这次的要求。说的是衣服、房间、别的软件，不出；问「能换主题吗 / 在哪换」是提问，不出；只是夸一句好看，不出。' +
  '写着【换装任务】的时候，他接着说哪儿要改、或者在答它问的那句，照样出 dress，text 只写这次新说的（答它的就写成完整的一句，别只写「黑体」两个字）。';
const NONE = '"queries":[],"stance":"ask","energy":"normal","dated":false,"gravity":"normal"}';
export const DRESS_EXAMPLES = [
  `输入末句：帮我换一身秋天的，标题再大点 → {"actions":[{"kind":"dress","text":"换一身秋天的，标题再大点"}],${NONE}`,
  `有【换装任务】做好了，第 1 稿，他还没试穿，末句：夜里再亮一点 → {"actions":[{"kind":"dress","text":"夜里再亮一点"}],${NONE}`,
  `有【换装任务】在等他回答：「标题要衬线还是黑体？」，末句：黑体吧 → {"actions":[{"kind":"dress","text":"标题用黑体"}],${NONE}`,
  `输入末句：你们这个主题能自己改吗 → {"actions":[],${NONE}`,
  `输入末句：今天买了件外套，颜色超好看 → {"actions":[],"queries":[],"stance":"chat","energy":"high","dated":false,"gravity":"normal"}`,
].join('\n');

/** 工具版分诊多出来的那个工具 */
export const DRESS_TOOL = {
  name: 'change_look', kind: 'dress',
  description: '用户要你给**这个 App 的界面**换个样子：换一身主题、改配色、改标题 / 图标 / 底图、改界面上的叫法。只是问能不能换、夸一句好看、说的是衣服或别的软件，都不调。有【换装任务】在做时，他接着说哪儿要改、或在答它问的那句，也调这个。',
  parameters: {
    type: 'object',
    properties: {
      text: { type: 'string', description: '他想要的样子，照原话写全；答【换装任务】问的那句时写成完整的一句' },
      fresh: { type: 'boolean', description: '他明说要从头做一份才填 true' },
    },
    required: ['text'],
  },
};
export const TOOLS_SYSTEM_DRESS = '\n- 用户要动这个 App 的界面（「换一身秋天的」「图标换成圆的」「这身太暗了」）时调 change_look——它也是一张卡。';

/** 没接 AI 时，快捷键那张表单里的提醒 @copy */
export const dressNeedsAI = (): string => '要先在「设置 → AI 服务」接一个 AI。';
