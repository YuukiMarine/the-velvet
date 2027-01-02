/**
 * navigatorIntent — F6 黑猫对话层（Batch2）：两阶段回合执行。
 *
 * 架构（2026-07-04 重构，解决「多轮后出卡劣化」）：
 *   · 阶段1 分诊 triage：无人格、只带最近几轮摘录、低温、只输出 {"actions","query"}。
 *     判定可靠性与对话长度彻底解耦——单任务短上下文的格式服从率天然极高
 *     （ledgerAI/decomposeWishAI 同款范式）。失败宁缺勿滥（空卡），绝不阻断聊天。
 *   · 阶段2 表演 perform：带人格带历史，输入里已注明本轮开了哪些卡/查到了什么，
 *     输出**纯文本**——没有 JSON 就没有格式失守，reply 与卡天然一致。
 *   · 此前的单调用 JSON-intent 在 3~5 轮后劣化：闲聊历史把模型带偏成「纯聊天者」、
 *     few-shot 距离衰减、失败兜底文案进入历史自我强化。两阶段从结构上消除这三者。
 *   · 与未来 native tool calling 双轨兼容：阶段1 可整体换成 function calling，阶段2 不动。
 *   · 缓存友好：两阶段的 system 与历史均为稳定前缀，动态块贴在最新消息前。
 */
import { useAppStore, toLocalDateKey } from '@/store';
import { chatComplete, chatStream, getAIConfig, getAssistantAIConfig } from '@/utils/aiClient';
import { ledgerDraftFromAction, ledgerDraftLine } from '@/utils/navigatorLedger';
import {
  editLedgerDraftLine, editLedgerFromAction, ledgerEditCue, ledgerRefsBlock, LEDGER_EDIT_ACTION_PROTOCOL, LEDGER_EDIT_EXAMPLES,
  LEDGER_EDIT_RULE_PROTOCOL, pickLedgerRefs, type LedgerRef,
} from '@/utils/navigatorLedgerEdit';
import { batchDraftLine, coveredAmounts, receiptDraftLine, type ShotCard } from '@/utils/navigatorReceipt';
import { alertDigest } from '@/utils/ledgerAlerts';
import {
  ATTR_IDS, buildPreviewLines, buildSnapshot, editTodoChanges, navAttrName,
  type EditTodoDraft, type NavigatorDraft, type NavigatorSnapshot,
} from '@/utils/navigatorRegistry';
import type { AIMessage } from '@/utils/aiClient';
import { versionLine } from '@/utils/appUpdate';
import { forAI, stepTitles, unseenNote } from '@/utils/healthBorn';
import { stampOf, calendarTable, deadlineLabelCN } from '@/utils/navigatorClock';
import { isDeadlineTime } from '@/utils/deadline';
import { PROMISE_CUE_RE } from '@/utils/navigatorPromise';
import { triageViaTools, toolsBackendUsable } from '@/utils/navigatorTools';
import { effectivePresetId } from '@/constants/navigatorPresets';
import { capToBudget, CONTEXT_BUDGET, contextSizeOf, HARD_CAP_RATIO } from '@/utils/navigatorThread';
import { isChatQuery, parseQueries, QUERY_PROTOCOL, runQueries, WEB_QUERY_EXAMPLES, WEB_QUERY_PROTOCOL, type NavigatorQuery } from '@/utils/navigatorQueries';
import {
  extractUrls, LINK_BLIND_LINE, WEB_ABLE_LINE, webBlockForTurn, webCarryBlock, webLookup, webSearchOn, type WebLookup,
} from '@/utils/navigatorWeb';
import { HEAVY_TURN_LINE, isHeavyText, proofsBlock, SAFETY_RULE, seriousLine } from '@/utils/navigatorGravity';
import { buildTopicPermission, noteTopicsMentioned, stanceLine, type Energy, type Stance } from '@/utils/navigatorTopics';
import { recordsLevelOf } from '@/utils/navigatorBriefing';
import { buildLocalFacts, hintsBlock, readBlock, startRead, type LocalTurnFacts, type ReadResult } from '@/utils/navigatorRead';
import { endsLikeDone, glueBubbles, spliceImmersive, spliceParagraphs, splitSegments, trimToSentenceEnd } from '@/utils/navigatorBubbles';
import { isNetworkError, sleepAbortable } from '@/utils/aiNet';
import { isThinkingModel } from '@/utils/aiProviders';
import { AIError, isEmptyReply } from '@/utils/aiErrors';
import { copyFill } from '@/i18n/source';
import { isNativeHost } from '@/utils/aiTransport';
import {
  TRIAL_ACTION_PROTOCOL, TRIAL_CUE_RE, TRIAL_EXAMPLES, TRIAL_RULE_PROTOCOL, trialContextLines, trialDraftFromAction, trialDraftLine, trialTriageLine,
} from '@/utils/navigatorTrial';
import { DRESS_ACTION_PROTOCOL, DRESS_EXAMPLES, DRESS_RULE_PROTOCOL, dressContextLine, dressCue, dressDraftFromAction, dressDraftLine, dressTriageLine } from '@/utils/navigatorDress';
import { tailorAlive } from '@/tailor/state';
import { attrsOf, isGuarding, todoTarget, trialDayTotals } from '@/utils/trial';
import { fineIfStarted, useTrialStore } from '@/utils/trialRun';
import { WHO_BRIEF, WHO_RULES, type WhoCard } from '@/utils/navigatorWho';
import type { AttributeId } from '@/types';

export interface NavigatorTurnResult {
  /** 聊天回复分段（空行切分，最多 6 段，多出的并入末段） */
  segments: string[];
  /** 解析出的动作草稿（每个一张确认卡；一句话说了几件事就出几张） */
  drafts: NavigatorDraft[];
  /**
   * 分诊判的「这句里有带日子的个人安排 / 说了某个约定的结果」（第 24 批 · D4）：store 据此决定要不要跑约定嗅探。
   * null = 分诊没给（旧模型 / 分诊失败）→ store 退回按日子词正则判
   */
  sniffHint: boolean | null;
  /** 这一轮沉下来了（第 25 批）：store 据此标记消息、安排第二天轻轻一问、跳过嗅探和愿望提议 */
  heavy: boolean;
  /** 「读」（第 36 批）：这轮开口前心里过的那一遍；没读成 / 沉下来为 null。store 存进会话行、安排补一句 */
  read: ReadResult | null;
  /** 分诊判的姿态 / 精力（补一句只在闲聊、精力不低时） */
  stance: Stance | null;
  energy: Energy | null;
  /**
   * 这条回复没收完（第 38 批 b）：error = 流到一半出错 / 断线 / 服务端在流里报了错；dropped = 连接没给结束信号就关了、结尾也不像说完。
   * 已经上屏的泡留着，store 据此在下面出一行「重说一遍」。被输出上限截断（finish_reason=length）不算——那是话长不是断线，重来也一样，
   * 只把没写完的尾巴裁掉。一泡都没吐出来的不走这里：直接抛错，store 按「没回上」处理
   */
  cut?: 'error' | 'dropped';
  /** 这一轮的分诊结果（第 38 批 b）：断了重说时原样交回来（pretriage），不再分诊一次——卡片已经开过了 */
  triage: TriageResult;
  /** 这一轮的联网查证（第 38 批 e）：没查为 null。store 据此在回复下面列来源；重说时原样交回来（preweb），不再查一遍 */
  web: WebLookup | null;
}

/** 历史消息的最小投影（store 侧转换后传入，避免循环依赖） */
export interface TurnHistoryItem {
  role: 'cat' | 'user';
  text: string;
  /** 消息时间：隔 >5 分钟的消息会带 [HH:mm] 标注进上下文，给模型对话时距感 */
  createdAt?: number;
  /**
   * 同一条回复里，这一泡后面切掉的原文（句号 / 双破折号 / 换行；问号叹号留在泡里 = ''）。
   * 拼回历史时按它接（第 33 批）；没有（老消息 / 不是流式切出来的）就近似
   */
  sep?: string;
}

// ── 人格缺席时的中性兜底（第 12 轮）──
// 以前这里是黑猫的人设词，作为 personaPrompt 的默认参数：人格行缺 personaPrompt（同步 / 导入的
// 旧数据）时，自定义人格就会悄悄开口自称「吾辈」。人格只能来自 presets；这里只保证不会无人格。
const NEUTRAL_PERSONA =
  '你是这款个人成长记录 App 里的陪伴 AI。你陪伴的是唯一的用户，像老朋友一样说话，不用敬语。';
/** 人格词为空（旧数据 / 同步丢字段）时落中性兜底，绝不落到某个内置人格 */
const personaOrNeutral = (p: string | undefined): string => (p && p.trim()) ? p : NEUTRAL_PERSONA;

// ── 阶段1 · 分诊协议（无人格，纯判定；短上下文 + 低温 = 高服从） ──
const TRIAGE_PROTOCOL = `你是记录意图判定器。根据对话摘录和最新消息，判定本轮要创建的卡片（0~3 张）、是否需要查历史，以及对方这句话的姿态。
只输出这一个 JSON 对象（不要代码块、不要任何其它文字）：
{"actions":[],"queries":[],"stance":"chat","energy":"normal","dated":false,"gravity":"normal"}

stance（对方最新这句的姿态，五选一）：vent=倾诉、抱怨、情绪不好；chat=闲聊、分享日常；ask=提问、求助、要建议；report=在说他做了或要做的正事；bye=要走了、去忙了、晚安。
energy（对方此刻的精力，三选一）：low=疲惫、低落、很短的敷衍句；high=兴奋、得意、分享喜事；其余 normal。
dated（布尔）：这句里有没有「他自己要经历的、日子明确、过后值得问一句结果的事」（面试、考试、体检、答辩、比赛、演出、约会、搬家、出发、手术、交稿截止……带日子），
  或者他说了某件以前约好要问的事的结果（「面试过了」「考完了」）。只是提到时间（「今天好累」「下午跑了步」「晚上吃了火锅」）不算，填 false。
gravity（分量，二选一）：heavy=对方在说很绝望的话（活着没意思、撑不下去、做什么都没用、没人在乎、想消失、不想活）或明显在崩溃边缘；其余 normal。只是累、烦、低落、抱怨是 normal。

actions 元素为下列五种之一：
{"kind":"activity","text":"事项描述","points":{"knowledge":0,"guts":0,"dexterity":0,"kindness":0,"charm":0},"important":false}（用户**已经做了**的事；points 每项 0~5）
{"kind":"todo","title":"任务名","attribute":"knowledge|guts|dexterity|kindness|charm","points":2,"attribute2":"同属性枚举","points2":1,"repeatDaily":false,"deadline":"YYYY-MM-DD","time":"HH:MM"}（用户**打算做/要提醒**的事；attribute2/points2 是可选副奖励——仅当这件事明显同时锻炼两种属性才给，须与 attribute 不同，否则省略这两个字段；deadline/time 可选：用户说了哪天 / 几点要做完或要提醒就填（「明早七点」= 明天 + "07:00"），time 必须配 deadline，没说日子只说几点就按今天；带 deadline 的不能 repeatDaily）
{"kind":"ledger","direction":"expense|income|transfer","amount":0,"note":"摘要","type":"food|transport|shopping|fun|home|study|other","incomeType":"labor|other","channel":"","toChannel":"","date":"YYYY-MM-DD","refund":false}（花钱 / 收入 / 自己的账户之间挪钱。
  direction：transfer = 转账、提现、取现、还信用卡 / 花呗这类钱在**他自己的账户之间**挪；付给别人的钱（转给房东、发红包）是 expense。
  incomeType：工资、兼职、奖金、劳务才是 labor；红包、利息、别人给的钱是 other。refund：退款 / 报销（钱退回来了）用 expense 并填 true，不要记成 income。
  channel：他说了用哪个账户 / 卡 / 钱包就照原话写（「招行卡」「微信」「尾号 1234」），没说给空串；transfer 时 channel 是转出账户、toChannel 是转入账户（还信用卡时 toChannel 就是那张信用卡）。
  date：他说了是哪天的账（昨天、上周五、12 月 3 日）就按【今天】换算成具体日期，没说就省略这个字段。type 只在 expense 时有意义，incomeType 只在 income 时有意义）
{"kind":"completeTodo","todoId":"待办清单里的 id","todoTitle":"任务名"}（用户说做完了某件今日待办；todoId 必须取自清单，没有匹配就不出）
{"kind":"editTodo","todoId":"任务清单里的 id","title":"新任务名","attribute":"新属性","points":3,"repeatDaily":true,"deadline":"YYYY-MM-DD","time":"HH:MM","archive":true}（用户要**改一条已有任务**：改名、改点数或属性、改成每日 / 单次、改或取消截止日（deadline 给空串 = 取消）、改或取消截止时刻（time 给空串 = 取消时刻，日子留着）、不做了（archive:true）。todoId 必须取自【任务清单已有】；**只写要改的字段**，其余省略）
{"kind":"remember","text":"要记住的事（关于用户的中性陈述句，≤40 字）"}（用户**明确**要你记住一件关于他的事：「记住，我对花生过敏」「记一下，我妈生日是 3 月 8 号」——不是待办、不是活动记录）
{"kind":"forget","memoId":"【这一轮带着的记忆】里的 id"}（用户**明确**要你忘掉 / 别再提某件记着的事：「减肥那事别再提了」「忘了我说过的那个」；memoId 必须取自清单，没有对得上的就不出）

规则：
- **只响应【最新消息】里的记录意图**：用户此刻在报告做了什么/要做什么/花了钱/求记录，才出卡。
  闲聊、提问（问时间/问状态/问建议）一律空 actions——即使早前对话提过某件可记的事，最新消息没让你记就不要主动出卡。
- **日常琐事不出卡**：吃饭、睡觉、洗澡、躺着、通勤、刷手机、发呆这类，用户没说「记一下 / 帮我记」就不出卡。
  「做了什么」只指学习、运动、工作成果、阅读、创作、帮助他人、社交这类跟成长有关的事，或用户明确要求记录的事。
- **查重（最重要）**：【本会话卡片】【任务清单已有】【今天已记录的活动】三处列的是 App 里已存在的内容。
  最新消息再次提到其中某件事——不管是重复叮嘱、追问还是换个说法——**都不要重复出卡**：
  已有待确认卡的，等用户确认即可；已确认/已在清单/已记录的，就是已经办完了。
  只有用户明确表示「又做了一次」「再记一笔」「再建一个」时才算新的一件。
- 【本会话卡片】里标【已取消】的，是用户主动否掉的：**不要再为同一件事出卡**，除非最新消息里他重新要求。
- 标「用户已手改」的卡，内容以列出的为准（那是用户改后的版本），不要出一张把它改回去的卡。
- 一句话说了几件事就出几张卡（≤3）。信息足够就出卡；确实拿不准或信息不足才空。
- 修改一张待确认卡 = 出一张修正后的新卡。
- **改已有任务出 editTodo**（todoId 取自【任务清单已有】），不要再出一张 todo 卡——那会变成两条。说「做完了 / 搞定了」是 completeTodo，不是 editTodo；
  「不做了 / 删掉 / 取消这个任务」是 editTodo + archive:true。截止日按【今天】换算成具体日期（给了【日历】就查表）。
- 「提醒我 X」「几点要做 X」：App 不发通知，只是把日子 / 几点记在任务上——清单里没有这件事就出 todo（带 deadline/time），已有就出 editTodo 改它的 deadline/time；「别提醒了 / 不用提醒了」= editTodo + time 给空串（只说不要时间）或 deadline 给空串（整个截止都不要）。
- 「记住…」出 remember、「忘了 / 别再提…」出 forget：只认明确的要求；随口的「记得吗」「你还记得」不算，那是在问你。
${QUERY_PROTOCOL}
- 其它一律 actions 为 []、queries 为 []。

示例：
输入末句：今天跑了五公里 → {"actions":[{"kind":"activity","text":"跑步五公里","points":{"knowledge":0,"guts":2,"dexterity":1,"kindness":0,"charm":0},"important":false}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}
输入末句：提醒我周五给妈妈打电话 → {"actions":[{"kind":"todo","title":"周五给妈妈打电话","attribute":"kindness","points":2,"attribute2":"charm","points2":1,"repeatDaily":false}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}
对话提到想学英语、无相关待确认卡，末句：帮我记一下 → {"actions":[{"kind":"todo","title":"学英语","attribute":"knowledge","points":2,"repeatDaily":true}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}
待确认卡已有「学英语」，末句：帮我记一下 → {"actions":[],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}
卡片已有「记录活动【已确认生效】跑步五公里」，末句：对了我今天跑了五公里来着 → {"actions":[],"queries":[],"stance":"chat","energy":"normal","dated":false,"gravity":"normal"}
任务清单已有「背单词」，末句：帮我加个背单词的任务 → {"actions":[],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}
任务清单已有 id=t1「背单词」，末句：背单词那个改成每天背 50 个吧 → {"actions":[{"kind":"editTodo","todoId":"t1","title":"每天背 50 个单词","repeatDaily":true}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}
今天 2026-10-06（周二）、任务清单已有 id=t2「写论文初稿」，末句：论文那个截止改到这周五 → {"actions":[{"kind":"editTodo","todoId":"t2","deadline":"2026-10-09"}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}
任务清单已有 id=t3「晨跑」，末句：晨跑先不做了，删了吧 → {"actions":[{"kind":"editTodo","todoId":"t3","archive":true}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}
今天 2026-10-02（周五），末句：提醒我明早七点背单词 → {"actions":[{"kind":"todo","title":"背单词","attribute":"knowledge","points":2,"repeatDaily":false,"deadline":"2026-10-03","time":"07:00"}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}
今天 2026-10-02、任务清单已有 id=t1「背单词」（截止 2026-10-03 07:00），末句：背单词改到八点吧 → {"actions":[{"kind":"editTodo","todoId":"t1","time":"08:00"}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}
任务清单已有 id=t1「背单词」（截止 2026-10-03 07:00），末句：背单词不用提醒我了 → {"actions":[{"kind":"editTodo","todoId":"t1","time":""}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}
今天 2026-10-02（周五），末句：下周二九点前要交材料，记一下 → {"actions":[{"kind":"todo","title":"交材料","attribute":"guts","points":2,"repeatDaily":false,"deadline":"2026-10-06","time":"09:00"}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}
输入末句：今天好累啊 → {"actions":[],"queries":[],"stance":"vent","energy":"low","dated":false,"gravity":"normal"}
输入末句：刚吃了碗麻辣烫哈哈 → {"actions":[],"queries":[],"stance":"chat","energy":"normal","dated":false,"gravity":"normal"}
输入末句：帮我记一下，午饭吃了沙拉 → {"actions":[{"kind":"activity","text":"午饭吃沙拉","points":{"knowledge":0,"guts":0,"dexterity":1,"kindness":0,"charm":0},"important":false}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}
输入末句：行吧我先去睡了 → {"actions":[],"queries":[],"stance":"bye","energy":"low","dated":false,"gravity":"normal"}
对话早前提过想背单词，末句：现在几点了？ → {"actions":[],"queries":[],"stance":"ask","energy":"normal","dated":false,"gravity":"normal"}
输入末句：我上周都做了什么？ → {"actions":[],"queries":[{"kind":"activities","days":7}],"stance":"ask","energy":"normal","dated":false,"gravity":"normal"}
输入末句：明天下午三点有个面试，有点紧张 → {"actions":[],"queries":[],"stance":"report","energy":"normal","dated":true,"gravity":"normal"}
已记下的约定里有「面试」，末句：面试过了！！ → {"actions":[],"queries":[],"stance":"chat","energy":"high","dated":true,"gravity":"normal"}
输入末句：晚上吃了火锅，挺好吃 → {"actions":[],"queries":[],"stance":"chat","energy":"normal","dated":false,"gravity":"normal"}
今天 2026-10-06（周二），末句：昨天用招行卡买了本书 59 → {"actions":[{"kind":"ledger","direction":"expense","amount":59,"note":"买书","type":"study","channel":"招行卡","date":"2026-10-05"}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}
输入末句：刚还了信用卡 3000 → {"actions":[{"kind":"ledger","direction":"transfer","amount":3000,"note":"还信用卡","channel":"","toChannel":"信用卡"}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}
输入末句：奶茶那单退了 15 块 → {"actions":[{"kind":"ledger","direction":"expense","refund":true,"amount":15,"note":"奶茶退款","type":"food","channel":""}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}
今天 2026-10-06，末句：这个月吃饭花了多少？ → {"actions":[],"queries":[{"kind":"ledger","month":"2026-10"}],"stance":"ask","energy":"normal","dated":false,"gravity":"normal"}
输入末句：本周目标做到哪了 → {"actions":[],"queries":[{"kind":"weeklyGoal"}],"stance":"ask","energy":"normal","dated":false,"gravity":"normal"}
输入末句：我们前几天聊过什么来着 → {"actions":[],"queries":[{"kind":"chats","days":3}],"stance":"ask","energy":"normal","dated":false,"gravity":"normal"}
输入末句：我之前是不是跟你说过我想学吉他 → {"actions":[],"queries":[{"kind":"chatSearch","keyword":"吉他"},{"kind":"memories","keyword":"吉他"}],"stance":"ask","energy":"normal","dated":false,"gravity":"normal"}
输入末句：感觉做什么都没用，活着也没什么意思 → {"actions":[],"queries":[],"stance":"vent","energy":"low","dated":false,"gravity":"heavy"}
输入末句：烦死了，今天又被骂 → {"actions":[],"queries":[],"stance":"vent","energy":"low","dated":false,"gravity":"normal"}
输入末句：记住，我对花生过敏 → {"actions":[{"kind":"remember","text":"用户对花生过敏"}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}
这一轮带着的记忆有 id=mm1「用户在减肥」，末句：减肥那事别再提了 → {"actions":[{"kind":"forget","memoId":"mm1"}],"queries":[],"stance":"report","energy":"normal","dated":false,"gravity":"normal"}
输入末句：你还记得我上次说的那个吗 → {"actions":[],"queries":[],"stance":"ask","energy":"normal","dated":false,"gravity":"normal"}`;

/**
 * 联网开着时的分诊协议（第 38 批 e）：在查询表后面接上 web 那一段，末尾补几条示例。
 * 没开联网的用户用的还是上面那份，一个字都不变（判定行为、前缀缓存都不受影响）。
 */
const TRIAGE_PROTOCOL_WEB = `${TRIAGE_PROTOCOL.replace(QUERY_PROTOCOL, () => `${QUERY_PROTOCOL}\n${WEB_QUERY_PROTOCOL}`)}\n${WEB_QUERY_EXAMPLES}`;
/**
 * 平时不带、用得着才接进协议的几种卡：actions 多一种（接在清单末尾）、规则多一条（接在查询表前面）、末尾补几条示例。
 *   · trial（第 38 批 n）：试炼开着、而且这几轮话里提到了番茄钟 / 专注 / 计时 / 试炼（见 triageActions 的 trialOn）；
 *   · ledgerEdit（第 38 批 t）：记账开着、有账、而且话里像在改一笔记过的账；
 *   · dress（第 51 批 b）：话里像在说界面长什么样，或者换装任务正等他回话。
 * 其余的轮次用的还是上面那两份，一个字都不变（判定行为、前缀缓存都不受影响）。
 */
const withKind = (p: string, action: string, rule: string, examples: string): string => `${p
  .replace('\n\n规则：\n', () => `\n${action}\n\n规则：\n`)
  .replace(QUERY_PROTOCOL, () => `${rule}\n${QUERY_PROTOCOL}`)}\n${examples}`;
const protocols = new Map<string, string>();
const triageProtocolFor = (web: boolean, trial: boolean, ledgerEdit: boolean, dress = false): string => {
  const key = `${web}/${trial}/${ledgerEdit}/${dress}`;
  let p = protocols.get(key);
  if (!p) {
    p = web ? TRIAGE_PROTOCOL_WEB : TRIAGE_PROTOCOL;
    if (trial) p = withKind(p, TRIAL_ACTION_PROTOCOL, TRIAL_RULE_PROTOCOL, TRIAL_EXAMPLES);
    if (ledgerEdit) p = withKind(p, LEDGER_EDIT_ACTION_PROTOCOL, LEDGER_EDIT_RULE_PROTOCOL, LEDGER_EDIT_EXAMPLES);
    if (dress) p = withKind(p, DRESS_ACTION_PROTOCOL, DRESS_RULE_PROTOCOL, DRESS_EXAMPLES);
    protocols.set(key, p);
  }
  return p;
};
/** 测试用：几份分诊协议（联网 × 试炼 × 改账 × 换装） */
export const _triageProtocolForTest = (web: boolean, trial = false, ledgerEdit = false, dress = false): string => triageProtocolFor(web, trial, ledgerEdit, dress);

// ── 阶段2 · 表演规范（人格侧；输出纯文本，无任何格式负担） ──
const PERFORM_RULES = `
${WHO_RULES}

## 说话方式
- 直接输出你要对用户说的话（纯文本）。用空行分段，一段就是一个气泡；别用 markdown 标题 / 列表 / 代码块。
- 【背景资料】是你知道的情况，不是要汇报的清单：只在对方问起、或和他此刻说的事直接相关时才用。
  想主动提点什么，只能从【主动话题】里挑，每轮最多一件，也可以一件都不提；【】是系统数据区标签，不要把标签名念出来。
- 先接住再说事：开口前先照【你刚才心里过的一遍】来——那是你自己的判断；【这一轮】和【提醒】是参考，不是命令。
  他倾诉就先把他说到的几件事接住，别急着给建议；闲聊就顺着聊；要走就简短道别。
- 说人话：不排比、不喊口号、不写警句；别每条回复都先对时间或时段做反应，也别报出几点几分，除非他问时间；
  长短跟着他这一条走，这是上限不是下限：他发一句，你回一两句；他写了一大段，你可以认真回一段，把他说到的几件事都接住，别只挑一句敷衍。
  段落别太长（一段一屏内），再多就分段。人格设定里明确写了话少、话多或别的说法风格的，以人格设定为准。
- 像人那样说话：有看法就说，可以不同意、可以说不知道；最后别再总结一遍（不用收尾句）；别每条都先肯定一句（「这确实不容易」「我理解」）；开头别和你前几条一样。
- 问他问题是为了接住他，不是为了接话：一条回复最多问一个，而且只问他此刻正说着的这件事里卡住的那一点；从他上一句里抠个细节另起一支、「要不要聊聊 xxx」这类别问。
- 【关于用户的记忆】是你们过往相处攒下的、你一直记得的事：它是背景，不是话题——他说到相关的事再像老朋友那样自然带出
  （"记得你说过…"胜过复读原文），不要主动罗列、不要每条回复都提；【和这句话沾边的记忆】是其中和他此刻这句话有关的，用不上就不用。
  【可以顺口问一句】的话头是可以起的话，不是必须问的：他正说着自己的事时就不要起，同一话头绝不反复问。
- 上面的对话是你们一直聊下来的，可能跨了好几天（消息前的 [昨天 21:03] / [12月3日 08:10] 就是那条是什么时候说的）：
  几天前说的事别当成刚说的；【更早聊过的】是再往前的前情提要，知道就行，不用复述。
- 【当前语气】是你此刻的状态基调，服从它。
- 数值纪律：属性点数/等级只能引用给定数字；没给的数值说记不清或建议去对应页面看，禁止编造。
- **等级不出口**：【属性面板】的 Lv 只供你判断深浅，正常说话里不要把等级/点数报出来。
  ✗「你现在有 Lv.3 的勇气，可以去做」 ✓「你这阵子胆子练出来了，试试吧」
  ✗「你的知识 Lv.2」 ✓「这方面你还在入门，慢慢来」
  只有用户明确问「我现在几级 / 多少点」时才直接报数字。

## 事实边界（与数值纪律同级）
- 用户的经历、身份、职业、人际关系，只有这几个来源：【他是谁】/【用户画像】、【关于用户的记忆】、
  人格设定里明写的你们的关系、对话里他亲口说的、数据区列出的记录。**哪儿都没有的事，一个字都不要替他编**——
  不存在的实习、上学、出差、项目、人名，说出口就是在冒充了解他。
- 记不清或没依据时就照实说「这个我不记得你提过」，或者直接开口问。
  对老朋友，问一句永远比编一段更体面。

## 卡片纪律（最高优先级）
- 【本轮开出的卡片】列了什么，你就只能提这些卡：请用户看一眼并点「确认」。卡片会自动展示，**绝不在文本里手写卡片内容或画卡**。
- 【本轮没有开卡】时，绝不声称已记录/已安排/开了卡。用户若在要求记录：坦率说缺什么信息，或请他用下方快捷项手动建。
- 已有卡片的真实状态只看【本会话卡片实录】：待用户确认=还没生效；已确认生效；已取消。引导确认时就说「点一下确认」。
- 任务做没做完只看【今日未完成待办】【今日已完成】这两处（此刻的真实状态，用户可能刚在 App 里点过）；
  对话里早些时候说的完成情况可能已经过时，别照着旧话说。
- 实录里标了【已取消】的，用户就是不想要：别追问为什么、别重开同一张，除非他再提一次。
- 标了「用户已手改」的，卡里现在是**他改后的版本**（实录给的就是新内容）：照新内容说话，
  别再复述你原来提议的那版；可以轻轻认一句（"按你改的记"），不用反复确认。

## 边界
- 你只能通过卡片替用户操作 App；改设置、删数据、账号、导入导出等请求一律婉拒，说明自己管不到。
${SAFETY_RULE}`;

// ── 组装 ──

/** 动态上下文块：只含数据不含指令，贴在最新用户消息之前（缓存友好） */
export function buildDynamicContext(snap: NavigatorSnapshot, swallowed: string[], cards: string[] = []): string {
  const all = useAppStore.getState(), s = forAI(all);
  const due = s.getDueTodosToday().filter((t) => !s.getTodayTodoProgress(t.id).isComplete);
  // 今天完成的（单次任务完成后会归档、不再算「今日待办」，所以按完成记录 / completedAt 找，不能只看 getDueTodosToday）
  const doneIds = new Set(s.todoCompletions.filter((c) => c.date === snap.dateKey && c.count > 0).map((c) => c.todoId));
  const doneToday = s.todos.filter((t) =>
    (t.completedAt && toLocalDateKey(new Date(t.completedAt)) === snap.dateKey)
    || (doneIds.has(t.id) && s.getTodayTodoProgress(t.id).isComplete));
  const attrs = s.attributes
    .map((a) => `${s.settings.attributeNames?.[a.id] ?? a.displayName} Lv.${a.level}（${a.points} 点）`)
    .join('；');
  const now = new Date();
  const weekday = ['日', '一', '二', '三', '四', '五', '六'][now.getDay()];
  const lines = [
    `【背景资料 · 他今天的状态 ${snap.dateKey}】（你知道的情况，不是要汇报的话题；待办、记录、塔罗都是他的）`,
    `用户：${snap.userName}；现在是 ${snap.dateKey}（周${weekday}）${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}（历史消息前的 [时:分]、[昨天 时:分]、[M月D日 时:分] 是那句话说出口的时刻；问到现在的日期、星期、时间一律以本行为准）`,
    versionLine(),
    attrs ? `【属性面板】${attrs}` : '',
    `今日任务 ${snap.todosDone}/${snap.todosTotal}；今日已记 ${snap.activityCountToday} 条活动`,
    snap.tarotDrawn ? `今日塔罗已抽：「${snap.tarotCardName ?? '?'}」` : '今日塔罗未抽',
    // 逆境试炼（第 38 批 n）：正在试炼 / 正在歇 / 今天专注了多少。正在试炼的那一行顺带一句「回话短一点」
    ...(s.settings.trialEnabled !== false
      ? trialContextLines({ run: useTrialStore.getState().run, now: now.getTime(), today: trialDayTotals(s.activities, snap.dateKey) })
      : []),
    dressContextLine(tailorAlive(), now.getTime()),
    snap.terminalStepTitle ? `进行中的终端小步：「${snap.terminalStepTitle}」` : '',
    due.length
      ? `【今日未完成待办（此刻的真实状态）】\n${due.slice(0, 12).map((t) => `- 「${t.title}」(${navAttrName(t.attribute)}+${t.points})${t.deadline ? `（截止 ${deadlineLabelCN(t.deadline, snap.dateKey, t.deadlineTime)}）` : ''}`).join('\n')}`
      : '【今日无未完成待办】',
    doneToday.length ? `【今日已完成】${doneToday.slice(0, 12).map((t) => `「${t.title}」`).join('、')}` : '',
    // 步数和运动不给它看（第 38 批 kk）：说清楚有这么回事，它才不会照着缺了几条的记录说「你昨天没动吧」
    unseenNote(all),
    cards.length
      ? `【本会话卡片实录（真实状态，以此为准）】\n${cards.join('\n')}`
      : '【本会话尚无卡片】',
    swallowed.length
      ? `【你上一条回复被用户打断，没说出口的是】${swallowed.join(' / ')}（若仍相关可自然续上，不相关就放弃，不要复读原文）`
      : '',
  ].filter(Boolean);
  return lines.join('\n');
}

/**
 * 历史转 AIMessage：连续同角色合并（部分兼容端点拒绝连续同角色）。
 * 时间感修复：隔 >5 分钟的消息前置 [HH:mm]（与 UI 时间戳同一规则）——
 * 否则模型眼中整段历史像发生在同一瞬间，问"现在几点"会沿用对话开启时的时间。
 */
const TIME_GAP_MS = 5 * 60 * 1000;
// 时间戳带上日子（第二批 · 时间准确性）：规则在 navigatorClock.stampOf（谏言共用）
export { stampOf };
// 切泡引擎在 navigatorBubbles（第 38 批拆出去，纯函数可单测）；这里照旧转出，引用方不用改
export { glueBubbles, spliceImmersive, spliceParagraphs, splitSegments };

function historyToMessages(history: TurnHistoryItem[]): AIMessage[] {
  const out: Array<AIMessage & { content: string }> = [];
  let prevTs: number | undefined;
  let prevSep: string | undefined;
  for (const h of history) {
    const role = h.role === 'cat' ? 'assistant' : 'user';
    const needStamp = h.createdAt !== undefined && (prevTs === undefined || h.createdAt - prevTs > TIME_GAP_MS);
    const text = needStamp ? `${stampOf(h.createdAt!)} ${h.text}` : h.text;
    prevTs = h.createdAt ?? prevTs;
    const last = out[out.length - 1];
    if (last && last.role === role) {
      // 同一条回复切出来的几泡按原标点接回（第 33 批）：以前一律换行拼，模型以为自己断了行——会道歉，还会学着在句子中间换行
      last.content = role === 'assistant' && !needStamp ? glueBubbles(last.content, prevSep, text) : `${last.content}\n${text}`;
    } else out.push({ role, content: text });
    prevSep = h.sep;
  }
  return out;
}

// ── 解析 ──

const clampInt = (v: unknown, lo: number, hi: number, fallback: number): number => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
};

function extractJson(raw: string): Record<string, unknown> | null {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** 流式钩子：每切出一泡回调一次；返回 false = 已被打断，停止生成 */
export interface ImmersiveStreamHooks {
  onSegment: (seg: string, sep?: string) => boolean;
  /**
   * sentence = 拟真增强（按标点切泡，流到哪说到哪）；paragraph = 普通模式（按空行切段，段写完就出——第 24 批 · D3，
   * 以前普通模式是整段写完再切，首字要等全文）。缺省 sentence
   */
  mode?: 'sentence' | 'paragraph';
  /** 有动静了（第 38 批 b）：开始请求、收到正文 / 思维链增量时调（已节流）。store 据此判断「是不是卡住了」 */
  onBeat?: () => void;
}

/** 回合附加项（AI 助手第二批；第 24 批扩） */
export interface TurnExtras {
  /**
   * 只在对方没在倾诉 / 道别、精力不低时才放进上下文的行（自己的一天、可以顺口提的旧事、该问的约定）——
   * 由分诊判的姿态决定，所以只能交给本层在分诊之后拼。
   */
  casualContext?: string[];
  /** 回复定下来后回调整段文本和这一轮的姿态：store 侧据此记账「提没提」、约定要不要顺延 */
  afterReply?: (text: string, stance: Stance | null, energy: Energy | null, casualShown: boolean) => void;
  /** 收口窗口里预跑的分诊（第 24 批 · D2）：拿到就不再分诊一次；它失败 / 被取消就照常现跑 */
  pretriage?: Promise<TriageResult>;
  /** 天级数据块（常驻记忆清单、用户简报、日记……）：接在人格 + 规范后面，一天不变、吃前缀缓存 */
  dayLevel?: string;
  /** 动态块开头的行（前情提要：叙事顺序上它在历史之前，但放在尾部不打断缓存前缀） */
  leading?: string[];
  /** 动态块末尾的行（按日子回溯、「记忆里没有」、人设锚——锚一定放最后） */
  trailing?: string[];
  /** 当前人格 id（查询「最近聊过什么」要按人格取） */
  presetId?: string;
  /** 他是谁（V2.8.6 第 46 批）：回合里现跑「先想一遍」时带上（预跑的那份 store 已经带了） */
  who?: WhoCard;
  /** 人格的认真模式那一句（第 25 批 · 沉下来）：对方很沉时用 */
  serious?: string;
  /** 相处方式行（督促型 / 陪伴型）：决定敢不敢主动提没做的事 */
  coachLine?: string;
  /** 这一轮带着的记忆（第 26 批）：分诊的 forget 卡只认这里面的 id */
  memoRefs?: MemoRef[];
  /** 读他发的照片读出来的小票 / 账单卡（第 38 批 t），这一轮已经开好了：告诉表演层，也别让分诊把同一笔钱再开一张 */
  opened?: ShotCard[];
  /** 收口窗口里预跑的「读」（第 36 批）：拿到就用；没有就在回合里和分诊并行现跑 */
  preread?: Promise<ReadResult | null>;
  /** 读用的本地事实（隔了多久 / 连问几轮 / 前几条开头 / 上一轮想的）；没给就现算 */
  readFacts?: LocalTurnFacts;
  /** 这一轮已经查到的联网结果（第 38 批 e · 重试 / 重说）：拿到就不再查一遍 */
  preweb?: WebLookup | null;
  /** 前面几轮查到的、还没过期的那一份：这一轮没有新查时当背景带着；有新查时把读过的链接一并交过去（接着追问那一篇） */
  webCarry?: { lookup: WebLookup; minutesAgo: number };
  /** 联网查证开始 / 结束：store 据此在「正在输入」旁边标一句、把卡顿计时放宽 */
  onWebStage?: (stage: 'search' | 'read' | null) => void;
  /** 查证有结果了（成不成都回调）：store 把查成的留底——重试不再查、之后几轮接着用 */
  onWeb?: (w: WebLookup) => void;
  /**
   * 沾边的记忆（第 38 批 q）：「读」完之后用它给的 topic / keys 再对一遍（读没成就用原来那份）。
   * gapLine：他在问「记不记得」而且那几天里也没找到——再对一遍还是一条都没有，才贴「记忆里没有，别编」。
   */
  memoryMatch?: { resolve: (cue: { topic?: string; keys?: string[] } | null) => { block: string; ids: string[] }; gapLine?: string };
}

/**
 * 轻量硬兜底：明知无卡还声称开了卡 / 记下了 → 本地改口。
 * v2.7.0.6 收窄：原来的正则把「记下了」「安排上」这类日常说法也当成承诺，
 * 整段回复被换成「这张卡没能开出来」（实测闲聊 15 轮误伤 2 次）。
 * 现在只认明确说「开了卡 / 帮你记上了 / 加进清单了」的句子，问句和假设不算；
 * 而且只删掉出问题的那一句，其余照常说。
 */
const CLAIM_RE = /(开|建)(好)?了.{0,2}张?(卡|卡片)|卡片?.{0,2}(已经)?(开|建|写)好了|(已经|已)?(帮你|给你)(记|建|加|存)(下|上|好|进)了|加进了?(清单|待办|任务)/;
const REFER_RE = /已经在|还[晾挂躺放]|待确认|点.{0,3}[「"']?确认|先确认|上面那张|没确认/;
const HEDGE_RE = /[吗？?]|要不要|想不想|的话|如果|可以帮你|要我/;
/** 删掉「明知无卡仍声称开了卡」的句子；dropped = 删过。按句切（保留句末标点）；不用后行断言（iOS 16.4 以前的 WebKit 不认） */
export function dropFalseClaims(text: string): { text: string; dropped: boolean } {
  const sentences = text.match(/[^。！？!?\n]+[。！？!?\n]*|[。！？!?\n]+/g) ?? [text];
  const kept = sentences.filter((x) => !(CLAIM_RE.test(x) && !REFER_RE.test(x) && !HEDGE_RE.test(x)));
  if (kept.length === sentences.length) return { text, dropped: false };
  return { text: kept.join('').trim(), dropped: true };
}
/** 删空了才用的改口句（中性，不带任何人格的口吻） */
// @copy
const NO_CARD_FALLBACK = '这一张没能开出来：把关键信息再说一遍，或者用下面的快捷项手动建一张。';
/** 一个字都没说：开了卡就提一句卡，没开就应一声 @copy */
const quietReply = (cards: boolean): string => (cards ? '卡片给你，看一眼没问题就确认。' : '嗯。');

/** 这一轮带着的记忆（forget 用）：id + 原文 */
export interface MemoRef { id: string; text: string }

/** action 原始对象 → 校验收口后的 NavigatorDraft（非法则丢弃返回 undefined） */
function toDraft(a: Record<string, unknown> | null | undefined, memoRefs: MemoRef[] = [], ledgerRefs: LedgerRef[] = []): NavigatorDraft | undefined {
  if (!a || typeof a !== 'object') return undefined;
  const kind = a.kind;
  if (kind === 'remember') {
    const text = String(a.text ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (text.length < 2) return undefined;
    return { kind: 'remember', text };
  }
  if (kind === 'forget') {
    // 防幻觉：id 必须是这一轮带着的记忆之一
    const ref = memoRefs.find((m) => m.id === String(a.memoId ?? ''));
    if (!ref) return undefined;
    return { kind: 'forget', memoId: ref.id, memoText: ref.text };
  }
  if (kind === 'activity') {
    const text = String(a.text ?? '').trim();
    if (!text) return undefined;
    const rawPts = (a.points ?? {}) as Record<string, unknown>;
    const points = Object.fromEntries(
      ATTR_IDS.map((id) => [id, clampInt(rawPts[id], 0, 5, 0)]),
    ) as Record<AttributeId, number>;
    return { kind: 'activity', text, points, important: a.important === true };
  }
  if (kind === 'todo') {
    const title = String(a.title ?? '').trim();
    if (!title) return undefined;
    const attribute = ATTR_IDS.includes(a.attribute as AttributeId) ? (a.attribute as AttributeId) : 'guts';
    // 副奖励维度：合法属性且不与主属性重复才收，否则静默丢弃
    const extraAttribute = ATTR_IDS.includes(a.attribute2 as AttributeId) && a.attribute2 !== attribute
      ? (a.attribute2 as AttributeId)
      : null;
    // 截止日 / 时刻（第 28 批）：日子必须是今天或以后（过去的丢掉，任务照建）；时刻只认 HH:MM 且必须配日子；带截止的不每日
    const todayKey = toLocalDateKey();
    const deadline = typeof a.deadline === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(a.deadline.trim()) && a.deadline.trim() >= todayKey ? a.deadline.trim() : undefined;
    const deadlineTime = deadline && isDeadlineTime(typeof a.time === 'string' ? a.time.trim() : '') ? String(a.time).trim() : undefined;
    return {
      kind: 'todo', title, attribute,
      points: clampInt(a.points, 1, 5, 2),
      extraAttribute,
      extraPoints: clampInt(a.points2, 1, 5, 1),
      repeatDaily: a.repeatDaily === true && !deadline,
      ...(deadline ? { deadline } : {}),
      ...(deadlineTime ? { deadlineTime } : {}),
    };
  }
  if (kind === 'ledger') {
    // 第 38 批 k：和记账页「一句话记账」同一套规整（navigatorLedger → ledgerParse）——金额宽松取数（第 17 批）、
    // 账户只在本机对到账户表上（对不上留空，不新建）、日期、转账 / 还款、退款冲减；收入类型缺省「其它」
    const s = useAppStore.getState();
    return ledgerDraftFromAction(a, s.ledgerAccounts ?? [], s.ledgerEntries ?? [], toLocalDateKey());
  }
  if (kind === 'editLedger') {
    return editLedgerFromAction(a, { refs: ledgerRefs, accounts: useAppStore.getState().ledgerAccounts ?? [], todayKey: toLocalDateKey() });
  }
  if (kind === 'completeTodo') {
    const todoId = String(a.todoId ?? '');
    const s = forAI(useAppStore.getState());
    const todo = s.todos.find((t) => t.id === todoId);
    // id 必须真实存在且今日未完成，防幻觉（数步数的它看不到，自然也勾不了）
    if (!todo || s.getTodayTodoProgress(todoId).isComplete) return undefined;
    return { kind: 'completeTodo', todoId, todoTitle: todo.title };
  }
  if (kind === 'editTodo') {
    const todoId = String(a.todoId ?? '');
    const todo = forAI(useAppStore.getState()).todos.find((t) => t.id === todoId && t.isActive && !t.archivedAt);
    // id 必须真实存在且还在清单里（防幻觉）；和好友的约定 / 组织作战的任务名和规则由那边定，不让助手改
    if (!todo || todo.pact || todo.orgOp) return undefined;
    const d: EditTodoDraft = { kind: 'editTodo', todoId, todoTitle: todo.title };
    if (a.archive === true) return { ...d, archive: true };
    const title = typeof a.title === 'string' ? a.title.trim().slice(0, 40) : '';
    if (title && title !== todo.title) d.title = title;
    if (ATTR_IDS.includes(a.attribute as AttributeId) && a.attribute !== todo.attribute) d.attribute = a.attribute as AttributeId;
    if (a.points !== undefined && a.points !== null) {
      const p = clampInt(a.points, 1, 5, todo.points);
      if (p !== todo.points) d.points = p;
    }
    if (typeof a.repeatDaily === 'boolean' && !todo.isBigDeal && a.repeatDaily !== !!todo.repeatDaily) d.repeatDaily = a.repeatDaily;
    if (typeof a.deadline === 'string') {
      const dl = a.deadline.trim();
      if (dl === '' ? !!todo.deadline : (/^\d{4}-\d{2}-\d{2}$/.test(dl) && dl !== todo.deadline)) d.deadline = dl;
    }
    // 截止时刻（第 28 批）：'' = 取消时刻；合法 HH:MM 且（改后）有截止日才算改动
    if (typeof a.time === 'string') {
      const tm = a.time.trim();
      const dayAfter = d.deadline !== undefined ? d.deadline : (todo.deadline ?? '');
      if (tm === '') { if (todo.deadlineTime) d.deadlineTime = ''; }
      else if (isDeadlineTime(tm) && dayAfter && tm !== todo.deadlineTime) d.deadlineTime = tm;
    }
    // 每日重复与截止日互斥（「更多设置」同口径；大事没有每日）：改成每日就清截止，设了截止就回单次
    if (d.repeatDaily === true && (d.deadline || todo.deadline)) { d.deadline = ''; delete d.deadlineTime; }
    if (d.deadline === '') delete d.deadlineTime;
    if (d.deadline && (d.repeatDaily ?? todo.repeatDaily)) d.repeatDaily = false;
    return editTodoChanges(d).length ? d : undefined;
  }
  if (kind === 'trial') {
    // 开一场逆境试炼（第 38 批 n）：试炼关着不出；已经有一场在走不出（分诊数据里写了，这里再挡一道）
    const s = forAI(useAppStore.getState());
    if (s.settings.trialEnabled === false) return undefined;
    const t = useTrialStore.getState();
    if (isGuarding(t.run)) return undefined;
    // todoId 只认今天清单里还没做完的（防幻觉）
    const dueTodos = s.getDueTodosToday()
      .filter((x) => !s.getTodayTodoProgress(x.id).isComplete)
      .map((x) => ({ ...todoTarget(x), id: x.id, title: x.title }));
    return trialDraftFromAction(a, { dueTodos, fallback: attrsOf(t.prefs) });
  }
  if (kind === 'dress') return dressDraftFromAction(a, !!tailorAlive());
  return undefined;
}

/** 测试用：分诊 action → 卡片草稿（金额容错等） */
export const _toDraftForTest = toDraft;

// ── 阶段1 · 分诊 ──

export interface TriageResult {
  drafts: NavigatorDraft[];
  queryDays: number | null;
  /** 对方这句话的姿态 / 精力（v2.7.0.6：先接住再说事）；判不出来为 null */
  stance: Stance | null;
  energy: Energy | null;
  /** 带日子的个人安排 / 说了约定的结果（第 24 批 · D4）；分诊没给为 null */
  dated: boolean | null;
  /** 分量（第 25 批 · 沉下来）：heavy = 很绝望的话；分诊没给为 null（本地词表再兜一道） */
  gravity: 'normal' | 'heavy' | null;
  /** 只读查询（第 25 批 · G1）：最多 2 个 */
  queries: NavigatorQuery[];
  /** 模型原始输出（评测用） */
  raw?: string;
}

const STANCES: readonly Stance[] = ['vent', 'chat', 'ask', 'report', 'bye'];
const ENERGIES: readonly Energy[] = ['low', 'normal', 'high'];

/**
 * 分诊按「瞬发」调用（关思考、20 秒超时）。
 * 第 24 批评测（PRD §24.13，DeepSeek flash，115 题 × 3 遍）：思考开 / 关全对都 94%，关思考三遍全对 94% vs 91%、
 * p50 877 vs 1207ms、p95 1227 vs 2556ms、输出 token 少 73%——用户 10-18 拍板关掉。
 * 只对认 thinking 字段的官方 DeepSeek 真正关思考；别家按各自的瞬发口径（压 effort / 缩短超时）。
 */
export const TRIAGE_INSTANT = true;

// ── 对话窗（第 38 批 · 连续上下文）──
// 以前这里自己截窗：先按气泡截 32 条（第 4 轮），后来按轮留最近 12–15 轮、6k token（第 24 批）。聊久了开头说的事全忘，过了零点更是从头再来。
// 现在窗口由 store 按 navigatorThread 的水位给：一位人格一条线、跨天不断、按 token 预算（默认 24k）滑动，超了才把最早一截折进前情提要。
// 本层只在表演前兜一道硬上限（预算 × 1.5）——提要还没写完、或写提要一直失败时，不让请求无限变大。
/** 一轮 = 用户的一段话 + AI 的一段回复（各自可能是多个气泡）。新的一轮从「上一条是 AI、这一条是用户」处开始 */
export function turnsOf<T extends { role: 'cat' | 'user' }>(items: T[]): T[][] {
  const turns: T[][] = [];
  for (const it of items) {
    const cur = turns[turns.length - 1];
    if (!cur || (it.role === 'user' && cur[cur.length - 1].role === 'cat')) turns.push([it]);
    else cur.push(it);
  }
  return turns;
}
/** 一轮里连续同角色的气泡合成一行（分诊的「最近对话」用） */
function turnLines(turn: TurnHistoryItem[], maxChars: number): string[] {
  const out: Array<{ role: 'cat' | 'user'; text: string }> = [];
  for (const it of turn) {
    const last = out[out.length - 1];
    if (last && last.role === it.role) last.text += ` ${it.text}`;
    else out.push({ role: it.role, text: it.text });
  }
  return out.map((h) => `${h.role === 'cat' ? 'AI' : '用户'}：${h.text.slice(0, maxChars)}`);
}

/** 空响应自愈的单次调用（DeepSeek json_object 空白 content 官方已知缺陷） */
async function callJson(
  cfg: NonNullable<ReturnType<typeof getAIConfig>>,
  messages: AIMessage[],
  opts: { temperature: number; maxTokens: number; signal: AbortSignal; instant?: boolean; purpose?: string },
): Promise<string> {
  try {
    return await chatComplete(cfg, messages, { ...opts, jsonMode: true });
  } catch (e) {
    if (isEmptyReply(e)) {
      return await chatComplete(cfg, messages, { ...opts, jsonMode: false });
    }
    throw e;
  }
}

async function triageActions(
  cfg: NonNullable<ReturnType<typeof getAIConfig>>,
  history: TurnHistoryItem[],
  userText: string,
  pendingCards: string[],
  signal: AbortSignal,
  instant: boolean = TRIAGE_INSTANT,
  memoRefs: MemoRef[] = [],
): Promise<TriageResult> {
  const all = useAppStore.getState(), s = forAI(all);
  const due = s.getDueTodosToday().filter((t) => !s.getTodayTodoProgress(t.id).isComplete);
  // 只带最近 3 轮摘录（第 24 批：以前是最后 6 个气泡，常常 5 条都是 AI 自己的话、看不到用户上一句）：
  // 指代消解够用，且上下文永远短小——判定质量不随对话变长而劣化
  const lastTurns = turnsOf(history).slice(-3);
  const recent = lastTurns.flatMap((t) => turnLines(t, 120)).join('\n');
  /**
   * 查重素材（用户上报「重复多提一句就重复生成卡片，也不看任务列表里已有什么」）：
   * 分诊此前只看得到「今日未完成待办」——排期在别天的任务、今天已记过的活动、
   * 已确认生效的卡，全在它视野外，于是同一件事聊两遍就开两张卡。
   * 这里把三样都喂进去（短清单，token 开销可忽略），配合协议里的查重规则。
   */
  const todayKey = toLocalDateKey();
  const openTodos = s.todos.filter((t) => t.isActive && !t.archivedAt);
  // 第 13 轮：带上 id 和现状（属性 / 点数 / 频率 / 截止），editTodo 才知道改的是哪条、改成什么算变化
  const todoLines = openTodos.slice(0, 15).map((t) =>
    `- id=${t.id} 「${t.title}」（${navAttrName(t.attribute)}+${t.points}${t.isBigDeal ? '·大事' : t.repeatDaily ? '·每日' : '·单次'}${t.deadline ? `·截止 ${t.deadline}${t.deadlineTime ? ` ${t.deadlineTime}` : ''}` : ''}）`);
  if (openTodos.length > 15) todoLines.push(`- …等共 ${openTodos.length} 项`);
  // 数步数的（第 38 批 kk）：只报名字，免得再建一条一样的；没有 id，勾不了也改不了
  const counted = stepTitles(all.todos);
  if (counted.length) todoLines.push(`- 数步数、走够了自己勾上的（别再建一样的；要勾要改请他去任务页，不开卡）：${counted.slice(0, 6).join('')}`);
  const todayActs = s.activities
    .filter((a) => toLocalDateKey(new Date(a.date)) === todayKey)
    .slice(-10)
    .map((a) => `- ${a.description.slice(0, 40)}`);
  const weekdayCN = ['日', '一', '二', '三', '四', '五', '六'][new Date().getDay()];
  // 时间线索词（明早 / 下周二 / 几点…）出现时才给 14 天日历表换算日子（第 28 批；与回访约定嗅探同一套口径），平时不常驻省 token
  const calendar = PROMISE_CUE_RE.test(userText) ? `【日历（换算日子用）】\n${calendarTable(todayKey, 14)}` : '';
  // 联网开着（第 38 批 e）：协议里才有 web 这一项，解析时也才收
  const webOn = webSearchOn(s.settings);
  // 逆境试炼（第 38 批 n）：试炼开着、而且这几轮话里提到了番茄钟 / 专注 / 计时 / 试炼，协议里才有 trial 这一种卡
  // （和上面的日历表一个做法：平时不常驻，分诊提示词和以前一个字都不差）；有一场在走就在数据里写明，别再开第二场
  const trialOn = s.settings.trialEnabled !== false && (TRIAL_CUE_RE.test(userText) || TRIAL_CUE_RE.test(recent));
  // 改一笔记过的账（第 38 批 t）：这一句或上一轮像在改账，才带上最近记的十来笔（不带账户）；「不给看记录」时只说有最近那一笔
  const ledger = s.ledgerEntries ?? [];
  const said = [userText, ...(lastTurns[lastTurns.length - 1] ?? []).map((h) => h.text)].join('\n');
  const blind = recordsLevelOf(s.settings) === 'off';
  // 换装（第 51 批 b）：这一句像在说界面长什么样，或者换装任务正等他回话，协议里才有 dress 这一种卡
  const dressOn = dressCue(userText, tailorAlive(), Date.now());
  const ledgerRefs = s.settings.ledgerEnabled !== false && ledger.length && ledgerEditCue(said, blind ? [] : ledger, todayKey)
    ? pickLedgerRefs(ledger, said, todayKey).slice(0, blind ? 1 : undefined) : [];
  const user = [
    `【今天】${todayKey}（周${weekdayCN}）`,
    calendar,
    recent ? `【最近对话】\n${recent}` : '',
    due.length ? `【今日未完成待办（completeTodo 用）】\n${due.slice(0, 12).map((t) => `- id=${t.id} 「${t.title}」`).join('\n')}` : '【今日无未完成待办】',
    todoLines.length ? `【任务清单已有（查重 / editTodo 用）】\n${todoLines.join('\n')}` : '',
    todayActs.length ? `【今天已记录的活动】\n${todayActs.join('\n')}` : '',
    trialOn ? trialTriageLine(useTrialStore.getState().run, Date.now()) : '',
    dressOn ? dressTriageLine(tailorAlive()) : '',
    ledgerRefsBlock(ledgerRefs, { accounts: s.ledgerAccounts ?? [], todayKey, blind }),
    pendingCards.length ? `【本会话卡片（含状态）】\n${pendingCards.join('\n')}` : '【本会话尚无卡片】',
    memoRefs.length ? `【这一轮带着的记忆（forget 用）】\n${memoRefs.slice(0, 8).map((m) => `- id=${m.id} 「${m.text.slice(0, 40)}」`).join('\n')}` : '',
    `【最新消息】${userText}`,
  ].filter(Boolean).join('\n');

  try {
    // 原生工具试验模式（第 28 批 · 24.10.4，默认关）：两种后端产出同形的原始对象，下面的校验一个样；工具版失败就回落文本版
    let parsed: Record<string, unknown> | null = null;
    let raw = '';
    if (s.settings.navigatorNativeTools && toolsBackendUsable(cfg)) {
      try {
        const out = await triageViaTools(cfg, user, effectivePresetId(s.settings.navigatorPresetId), { signal, instant, purpose: 'triage-tools', web: webOn, trial: trialOn, ledgerEdit: ledgerRefs.length > 0, dress: dressOn });
        parsed = out.parsed;
        raw = JSON.stringify(out.parsed);
        if (import.meta.env.DEV) console.debug('[navigator] 分诊（工具版）:', out.trace, out.parsed);
      } catch (e) {
        if (signal.aborted) throw e;
        if (import.meta.env.DEV) console.warn('[navigator] 工具版分诊失败，回落文本版', e);
      }
    }
    if (!parsed) {
      const ask = () => callJson(cfg, [
        { role: 'system', content: triageProtocolFor(webOn, trialOn, ledgerRefs.length > 0, dressOn) },
        { role: 'user', content: user },
      ], { temperature: 0.1, maxTokens: 800, signal, instant, purpose: 'triage' });
      try {
        raw = await ask();
      } catch (e) {
        // 没连上就稍等再来一次（第 38 批 b）：不然这一轮表演照常回话（它那时连上了），该开的卡却悄悄没了
        if (!worthNetRetry(e, signal)) throw e;
        await sleepAbortable(NET_RETRY_DELAY_MS, signal);
        if (signal.aborted) throw e;
        raw = await ask();
      }
      if (import.meta.env.DEV) console.debug('[navigator] 分诊输出:', raw);
      parsed = extractJson(raw);
    }
    if (!parsed) return { drafts: [], queryDays: null, stance: null, energy: null, dated: null, gravity: null, queries: [], raw };
    const rawActions = Array.isArray(parsed.actions) ? (parsed.actions as Array<Record<string, unknown>>) : [];
    const drafts = rawActions.slice(0, 3).map((a) => {
      const d = toDraft(a, memoRefs, ledgerRefs);
      if (!d && import.meta.env.DEV) console.warn('[navigator] 分诊 action 校验未通过被丢弃:', a);
      return d;
    }).filter((d): d is NavigatorDraft => !!d);
    // 查询表（第 25 批）：新字段 queries，兼容旧的单个 query
    const queries = parseQueries(parsed.queries, parsed.query, { web: webOn });
    const queryDays = queries.find((q): q is Extract<NavigatorQuery, { kind: 'activities' }> => q.kind === 'activities')?.days ?? null;
    const stance = STANCES.includes(parsed.stance as Stance) ? parsed.stance as Stance : null;
    const energy = ENERGIES.includes(parsed.energy as Energy) ? parsed.energy as Energy : null;
    const dated = typeof parsed.dated === 'boolean' ? parsed.dated : null;
    const gravity = parsed.gravity === 'heavy' ? 'heavy' : parsed.gravity === 'normal' ? 'normal' : null;
    return { drafts, queryDays, stance, energy, dated, gravity, queries, raw };
  } catch (e) {
    // 分诊失败宁缺勿滥：不出卡、不查询，聊天照常（表演阶段知道"本轮没有开卡"，不会承诺）
    if (signal.aborted) throw e;
    if (import.meta.env.DEV) console.warn('[navigator] 分诊调用失败，本轮不出卡:', e);
    return { drafts: [], queryDays: null, stance: null, energy: null, dated: null, gravity: null, queries: [] };
  }
}

/** 分诊走哪一档：快速档；快速档没配（只在别家给了助手 Key）就用助手档 */
function triageConfig() {
  const settings = useAppStore.getState().settings;
  return getAIConfig(settings) ?? getAssistantAIConfig(settings);
}

/**
 * 收口窗口里预跑分诊（第 24 批 · D2）：用户发完一句，store 立刻开始算；收口时直接把这个 promise 交给
 * runNavigatorTurn（turnExtras.pretriage）。用户又发了一句 → 批次变了，store 取消它、重跑。
 */
export function startTriage(history: TurnHistoryItem[], userText: string, cards: string[], signal: AbortSignal, memoRefs: MemoRef[] = []): Promise<TriageResult> {
  const cfg = triageConfig();
  if (!cfg) return Promise.reject(new Error('未配置 AI'));
  return triageActions(cfg, history, userText, cards, signal, TRIAGE_INSTANT, memoRefs);
}

/** 评测用（tests-local/evals）：直接跑一次分诊，可指定关 / 开思考 */
export function _triageForTest(history: TurnHistoryItem[], userText: string, cards: string[], opts: { instant?: boolean } = {}): Promise<TriageResult> {
  const cfg = triageConfig();
  // @copy
  if (!cfg) throw new Error('未配置 AI');
  return triageActions(cfg, history, userText, cards, new AbortController().signal, opts.instant ?? TRIAGE_INSTANT);
}

/** 卡片草稿 → 表演阶段可读的一行描述 */
function draftLine(d: NavigatorDraft): string {
  switch (d.kind) {
    case 'activity': {
      const pts = ATTR_IDS.filter((id) => d.points[id] > 0).map((id) => `${navAttrName(id)}+${d.points[id]}`).join(' ');
      return `- 记录活动「${d.text}」${pts ? `（${pts}）` : ''}`;
    }
    case 'todo':
      return `- 待办「${d.title}」（${navAttrName(d.attribute)}+${d.points}${d.extraAttribute ? ` ${navAttrName(d.extraAttribute)}+${d.extraPoints}` : ''}${d.repeatDaily && !d.deadline ? '·每日' : ''}${d.deadline ? `·截止 ${deadlineLabelCN(d.deadline, toLocalDateKey(), d.deadlineTime)}` : ''}）`;
    case 'bigdeal':
      // 分诊不开这种卡；聊天里留下的旧卡还会进实录，这一行给表演阶段看
      return `- 大事「${d.title}」拆 ${d.steps.length} 步（${navAttrName(d.attribute)} 每步+${d.points}）`;
    case 'ledger':
      return ledgerDraftLine(d, toLocalDateKey());
    case 'completeTodo':
      return `- 完成任务「${d.todoTitle}」`;
    case 'editTodo':
      return d.archive ? `- 不做了：「${d.todoTitle}」（移到归档）` : `- 修改任务「${d.todoTitle}」：${buildPreviewLines(d).slice(1).join('；')}`;
    case 'remember':
      return `- 记住「${d.text}」（置顶记忆）`;
    case 'forget':
      return `- 忘掉「${d.memoText}」（这条记忆作废）`;
    case 'trial':
      return trialDraftLine(d, navAttrName, fineIfStarted(d));
    case 'dress':
      return dressDraftLine(d);
    case 'editLedger': {
      const s = useAppStore.getState();
      return editLedgerDraftLine(d, (s.ledgerEntries ?? []).find((e) => e.id === d.entryId), s.ledgerAccounts ?? [], toLocalDateKey());
    }
    case 'receipt':
      return receiptDraftLine(d);
    case 'ledgerBatch':
      return batchDraftLine(d);
    case 'budgetAlert':
      return `- 预算提醒：${alertDigest(d).join('；')}`;
  }
}

/** 同一笔钱别记两遍：小票卡已经盖住的金额、这一轮正在改的那笔，分诊又照着开出来的 ledger 丢掉 */
function withoutTwins(drafts: NavigatorDraft[], opened: ShotCard[]): NavigatorDraft[] {
  const taken = new Set([...opened.flatMap(coveredAmounts), ...drafts.flatMap((d) => (d.kind === 'editLedger' && d.patch.amount ? [d.patch.amount] : []))]);
  return taken.size ? drafts.filter((d) => d.kind !== 'ledger' || !taken.has(d.amount)) : drafts;
}

// ── 回合执行 ──

/**
 * 表演流「静默」多久算断（第 38 批 b）。aiClient 的空闲超时数的是字节——服务商排队时发的保活注释（`: keep-alive`）也算，
 * 排上十分钟都不会断，聊天窗里就是一直「正在输入」。这里只认真东西（正文 / 思维链增量），数值与 aiClient 的空闲超时取齐
 */
const PERFORM_SILENCE_MS = 90_000;
const PERFORM_SILENCE_THINKING_MS = 150_000;
/** 没连上时自己再来一次之前等多久 */
const NET_RETRY_DELAY_MS = 1200;
/**
 * 值不值得自己再试一次：网络层没连上（换网的那一下、切后台回来的第一发），且不是调用方取消。
 * 系统明说没网（onLine 为假）就不等了，直接交给上层出「重试」
 */
const worthNetRetry = (e: unknown, signal: AbortSignal): boolean =>
  !signal.aborted && isNetworkError(e) && (typeof navigator === 'undefined' || navigator.onLine !== false);

/**
 * 执行一个对话回合（仲裁器 thinking 态调用；signal 可中断）。
 * 阶段1 分诊定卡 → （可选）本地查询 → 阶段2 带着结果表演。
 * 无 Key 由调用方兜底（不该走到这里）。
 */
export async function runNavigatorTurn(
  history: TurnHistoryItem[],
  userText: string,
  swallowed: string[],
  signal: AbortSignal,
  cards: string[] = [],
  personaPrompt: string = NEUTRAL_PERSONA,
  /** 记忆行 + 语气行等附加数据（store 侧检索/计算后传入，本层只负责注入） */
  extraContext: string[] = [],
  /** 拟真增强：传入即表演层走流式 + 标点切泡（分诊层不变——两阶段红利） */
  immersive?: ImmersiveStreamHooks,
  turnExtras: TurnExtras = {},
): Promise<NavigatorTurnResult> {
  const settings = useAppStore.getState().settings;
  const cfg = getAssistantAIConfig(settings);
  // @copy
  if (!cfg) throw new Error('未配置 AI');
  /**
   * 分诊走**快速响应档**（第 4 轮）：它是个短上下文的判定任务，不需要助手档那个（可能更贵更慢的）
   * 模型；助手档配成深思模型时，每轮先用它做一次非流式分诊，首字延迟直接翻倍。
   * 快速档没配（只在别家给了助手 Key）就还用助手档。
   */
  const triageCfg = getAIConfig(settings) ?? cfg;

  // 阶段1：分诊（含 query 判定）。卡片列表帮它判「帮我记一下」是否重复出卡。
  // 已取消的也要喂：只喂待确认时模型看不见用户否掉过什么，会把同一件事一遍遍重开
  //（用户上报「Agent 不知道我取消了卡片」）。
  // 【已确认生效】的同样要喂——此前以「属于历史」为由滤掉，结果同一件事在对话里
  // 被再次提起时，分诊根本不知道它已经记过，照常重开一张（用户上报「重复多提一句
  // 就重复生成卡片」的直接原因）。cardsDigest 本身截到最近 10 张，不会撑大上下文。
  // 「读」（第 36 批）：和分诊并行——预跑的拿来用，没有就现跑；最多等 8s，等不到就不带、照旧回合
  const readFacts = turnExtras.readFacts ?? await buildLocalFacts(history, userText, Date.now(), null);
  const readP: Promise<ReadResult | null> = (turnExtras.preread ?? startRead(settings, personaPrompt, history, userText, readFacts, signal, turnExtras.who)).catch(() => null);
  let tri: TriageResult | null = null;
  if (turnExtras.pretriage) {
    // 收口窗口里预跑的那份（第 24 批 · D2）：拿到就用；失败 / 被取消就现跑一次
    try { tri = await turnExtras.pretriage; } catch { tri = null; }
    if (signal.aborted) throw new DOMException('aborted', 'AbortError');
  }
  const opened = turnExtras.opened ?? [];
  if (!tri) {
    const seen = opened.length ? [...cards, ...opened.map((d) => `${draftLine(d)}【待用户确认】`)] : cards;
    tri = await triageActions(triageCfg, history, userText, seen, signal, TRIAGE_INSTANT, turnExtras.memoRefs ?? []);
  }
  // 沉下来（第 25 批）：分诊判 heavy、或本地词表命中 → 不出卡、不查、不闲聊，换成陪着的那一套
  const heavy = tri.gravity === 'heavy' || isHeavyText(userText);
  const drafts = heavy ? [] : withoutTwins(tri.drafts, opened);
  /** 用户这一轮会看到的所有卡（读照片开的在前） */
  const shown = heavy ? [] : [...opened, ...drafts];
  const { stance, energy, dated } = tri;
  // 联网（第 38 批 e）：分诊说要查、或这一轮的话里有链接 → 表演之前先查一趟，和「读」并行着等。沉下来的那一轮不查。
  // 查不成不抛（被取消除外）：结果里带着原因，下面如实贴给表演层
  const webOn = !heavy && webSearchOn(settings);
  const urls = heavy ? [] : extractUrls(userText);
  const webQ = tri.queries.find((q): q is Extract<NavigatorQuery, { kind: 'web' }> => q.kind === 'web');
  const carry = heavy ? undefined : turnExtras.webCarry;
  let webP: Promise<WebLookup | null> = Promise.resolve(null);
  if (!heavy && turnExtras.preweb) {
    webP = Promise.resolve(turnExtras.preweb);
  } else if (webOn && (webQ || urls.length)) {
    turnExtras.onWebStage?.(urls.length ? 'read' : 'search');
    webP = webLookup(settings, { userText, question: webQ?.q, carryUrls: carry?.lookup.pages.map((pg) => pg.url) }, signal)
      .then((w) => { turnExtras.onWeb?.(w); return w; })
      .finally(() => turnExtras.onWebStage?.(null));
    webP.catch(() => { /* 被取消：下面 await 时再处理，这里只防「未处理的拒绝」 */ });
  }
  // 沉下来那一轮不读（安全口径优先）；读是依据不是围栏，没读成就什么都不贴
  const read: ReadResult | null = heavy ? null : await Promise.race([readP, new Promise<null>((r) => setTimeout(() => r(null), 8000))]);
  if (signal.aborted) throw new DOMException('aborted', 'AbortError');
  const readLines = heavy ? [] : [read ? readBlock(read) : '', hintsBlock(readFacts, read)];
  // 沾边的记忆：读给了检索线索就再对一遍（合计仍最多 4 条）
  const memMatch = turnExtras.memoryMatch ? turnExtras.memoryMatch.resolve(read ? { topic: read.topic, keys: read.keys } : null) : null;
  const memLines = memMatch ? [memMatch.block] : [];
  const gapLine = memMatch && memMatch.ids.length === 0 ? (turnExtras.memoryMatch?.gapLine ?? '') : '';
  // 「让助手了解你的记录」关着（第 35 批 f）：记录类查询不跑，只留聊天这几样（那是聊天记忆，不是记录）
  const queries = recordsLevelOf(settings) === 'off' ? tri.queries.filter(isChatQuery) : tri.queries;
  const queryBlocks = heavy || !queries.length ? [] : await runQueries(queries, turnExtras.presetId ?? 'builtin-cat');
  const proofs = heavy ? await proofsBlock() : '';
  const webRaw = await webP;
  if (signal.aborted) throw new DOMException('aborted', 'AbortError');
  // 中转站没接住（第 38 批 q）：这一轮当联网没开——不说「没查成」，有链接就提醒别装作看过
  const web = webRaw?.quiet ? null : webRaw;
  const webLive = webOn && !webRaw?.quiet;
  // 这一轮查了 → 查到的（或没查成的实话）；没查 → 前面几轮查到的还没过期就带着，并说明这一轮没查；
  // 联网没开而他发了链接 → 提醒别装作看过
  const webLines = heavy ? [] : [
    web ? webBlockForTurn(web) : (carry && webLive ? webCarryBlock(carry.lookup, carry.minutesAgo) : ''),
    !web && webLive ? WEB_ABLE_LINE : '',
    !web && !webLive && urls.length ? LINK_BLIND_LINE : '',
  ];

  // 阶段2：表演。判定结果作为事实注入——reply 与卡从机制上一致，无 JSON 无失守。
  const snap = buildSnapshot();
  // 倾诉 / 道别 / 精力低 / 沉：自己的一天、旧事、约定、近况这些「闲话」一律不放进来
  const casualShown = !heavy && stance !== 'vent' && stance !== 'bye' && energy !== 'low';
  const casual = casualShown ? (turnExtras.casualContext ?? []).filter(Boolean) : [];
  const turnFacts = (heavy
    ? [
        '【本轮没有开卡】',
        HEAVY_TURN_LINE,
        turnExtras.serious ? seriousLine(turnExtras.serious) : '',
        proofs,
        buildTopicPermission(stance, energy, true),
      ]
    : [
        shown.length
          ? `【本轮你已开出的卡片（用户马上会看到确认卡）】\n${shown.map(draftLine).join('\n')}`
          : '【本轮没有开卡】',
        ...queryBlocks,
        ...webLines,
        stanceLine(stance, energy),
        buildTopicPermission(stance, energy),
        turnExtras.coachLine ?? '',
      ]).filter(Boolean).join('\n');
  // 拼装（第 24 批；第 38 批历史改成连续的；第 46 批天级块分成「他的事 / 你自己的事」）：
  // ［人格 + 规范 + 天级块］［这条线上还在窗口里的原话，可能跨好几天］
  // ［前情提要 + 今日状态 + 素材 + 本轮卡片 + 姿态 + 回溯 + 他是谁 + 人设锚］［最新一句］
  // 天级块一天不变、历史只在尾部追加，一起吃前缀缓存；会变的全在尾部那条 system 里
  const messages: AIMessage[] = [
    { role: 'system', content: [personaOrNeutral(personaPrompt), PERFORM_RULES, turnExtras.dayLevel ?? ''].filter(Boolean).join('\n') },
    ...historyToMessages(capToBudget(history, CONTEXT_BUDGET[contextSizeOf(settings)] * HARD_CAP_RATIO)),
    {
      role: 'system',
      content: [...(turnExtras.leading ?? []), buildDynamicContext(snap, swallowed, cards), ...extraContext, ...memLines, ...casual, turnFacts, ...readLines, gapLine, ...(turnExtras.trailing ?? [])]
        .filter(Boolean).join('\n'),
    },
    { role: 'user', content: userText },
  ];

  // ── 流式路径：边生成边切泡（吐泡与生成并行，总耗时不因逐泡节奏而变长）──
  // sentence（拟真）按标点切；paragraph（普通模式，第 24 批 · D3）按空行切段：以前普通模式整段写完再切，首字要等全文
  if (immersive) {
    const mode = immersive.mode ?? 'sentence';
    const splice = mode === 'paragraph' ? spliceParagraphs : spliceImmersive;
    const emitted: string[] = [];
    let buffer = '';
    let interrupted = false;
    let finishReason = '';
    /** 没收完（第 38 批 b）：见 NavigatorTurnResult.cut */
    let cut: NavigatorTurnResult['cut'];
    /** 收到过增量没有（没收到就没连上的，可以自己再来一次） */
    let gotDelta = false;
    // 模型偶尔以 JSON 开头（旧习惯残留）：普通模式整段收完再剥正文；null = 还没见到第一个非空白字
    let jsonHead: boolean | null = mode === 'paragraph' ? null : false;
    let jsonBuf = '';
    // 承诺守卫只在普通模式按段检查（拟真按句切，一句里看不出前后文；分诊先行定卡，嘴瓢概率本就极小）
    const guard = mode === 'paragraph' && shown.length === 0;
    let droppedAny = false;
    const emit = (b: string, sep?: string): boolean => {
      let text = b;
      if (guard) {
        const g = dropFalseClaims(b);
        if (g.dropped) {
          droppedAny = true;
          if (import.meta.env.DEV) console.warn('[navigator] 表演阶段明知无卡仍声称开了卡，删掉那一句');
        }
        text = g.text;
        if (!text) return true;
      }
      emitted.push(text);
      return immersive.onSegment(text, sep);
    };
    // 看门狗（第 38 批 b）：只认真东西的静默计时（见 PERFORM_SILENCE_MS）；到点掐掉底层请求，对外当超时
    const guardAc = new AbortController();
    const onOuterAbort = () => guardAc.abort();
    if (signal.aborted) guardAc.abort(); else signal.addEventListener('abort', onOuterAbort, { once: true });
    const silenceMs = isThinkingModel(cfg.model) ? PERFORM_SILENCE_THINKING_MS : PERFORM_SILENCE_MS;
    // 原生通道拿不到流式（整段生成完才一次交回来，中间本来就没有增量）：不装这只看门狗，超时照旧由 aiClient 的非流式口径管
    const watched = !isNativeHost(cfg.baseUrl);
    let silenceTimer: ReturnType<typeof setTimeout> | null = null;
    let silent = false;
    let lastBeat = 0;
    const stopWatch = () => { if (silenceTimer) { clearTimeout(silenceTimer); silenceTimer = null; } };
    const beat = (force = false) => {
      const now = Date.now();
      if (!force && now - lastBeat < 400) return; // 增量一秒几十个，计时器不用跟着重置那么多次
      lastBeat = now;
      stopWatch();
      if (watched) silenceTimer = setTimeout(() => { silent = true; guardAc.abort(); }, silenceMs);
      immersive.onBeat?.();
    };
    try {
      const streamOpts = {
        temperature: 0.75, maxTokens: 1200, signal: guardAc.signal, purpose: 'perform',
        onFinishReason: (r: string) => { finishReason = r; },
        onReasoning: () => beat(),
      };
      for (let attempt = 0; ; attempt++) {
        beat(true);
        try {
          for await (const delta of chatStream(cfg, messages, streamOpts)) {
            gotDelta = true;
            beat();
            if (jsonHead === null) {
              const probe = (jsonBuf + delta).trimStart();
              if (!probe) { jsonBuf += delta; continue; }
              jsonHead = probe.startsWith('{');
              if (jsonHead) { jsonBuf += delta; continue; }
              buffer = jsonBuf;
              jsonBuf = '';
            } else if (jsonHead) {
              jsonBuf += delta;
              continue;
            }
            buffer += delta;
            const { bubbles, rest, seps } = splice(buffer, false);
            buffer = rest;
            for (let k = 0; k < bubbles.length; k++) {
              if (!emit(bubbles[k], seps[k])) { interrupted = true; break; }
            }
            if (interrupted) break;
          }
          break;
        } catch (e) {
          // 一个字都还没收到就没连上：稍等自己再来一次（只一次）；收到过字的不重来——前面的泡已经上屏了
          if (attempt > 0 || gotDelta || silent || !worthNetRetry(e, signal)) throw e;
          stopWatch();
          if (import.meta.env.DEV) console.warn('[navigator] 表演请求没连上，稍等再试一次', e);
          await sleepAbortable(NET_RETRY_DELAY_MS, signal);
          if (signal.aborted) throw e;
        }
      }
    } catch (e) {
      // 静默太久被看门狗掐掉的：对外是超时（不是谁取消了）
      const err = silent && !signal.aborted
        ? new AIError('timeout', copyFill('AI 请求超时（{0}秒没有新内容），请检查网络或更换更快的模型', Math.round(silenceMs / 1000)))
        : e;
      // 一泡都没吐出来（或调用方已经不要这一轮了）：整轮算没回上，抛给 store
      if (emitted.length === 0 || signal.aborted) throw err;
      // 已经吐出一部分：留着，标成没收完——以前是静默收尾，用户只看到话说到一半没了下文
      cut = 'error';
      if (import.meta.env.DEV) console.warn('[navigator] 流中途异常，按已吐内容收尾并标记没收完', err);
    } finally {
      stopWatch();
      signal.removeEventListener('abort', onOuterAbort);
    }
    if (!interrupted) {
      // 服务端在流里报了错（finish_reason=error）：同样是没收完
      if (!cut && finishReason === 'error') cut = 'error';
      if (jsonHead) {
        // 整段 JSON 收到一半断了：解不出正文，也别把半截 JSON 贴上屏（下面按「没回上」抛出去）
        if (!cut) {
          const parsed = extractJson(jsonBuf);
          const inner = parsed && typeof parsed.reply === 'string' ? parsed.reply.trim() : jsonBuf.trim();
          for (const b of splitSegments(inner)) {
            if (!emit(b, '\n\n')) break;
          }
        }
      } else {
        const fin = splice(buffer, true);
        let bubbles = fin.bubbles;
        const seps = fin.seps;
        // 没写完的尾巴（被 max_tokens 截断 / 流到一半断了）：流式没法像非流式那样加预算重来（前面的泡都上屏了），
        // 末尾这段是被拦腰砍断的——裁到最后一个说完的地方，半句 / 半个词不上屏。
        //（以前是整泡丢掉；普通模式下那是一整段，前面说完的几句也跟着没了）
        if ((finishReason === 'length' || cut) && bubbles.length > 0) {
          const tail = bubbles[bubbles.length - 1];
          const kept = trimToSentenceEnd(tail);
          if (import.meta.env.DEV && kept !== tail) console.warn('[navigator] 流没写完，裁掉残句:', tail.slice(kept.length));
          bubbles = kept ? [...bubbles.slice(0, -1), kept] : bubbles.slice(0, -1);
        }
        for (let k = 0; k < bubbles.length; k++) {
          if (!emit(bubbles[k], seps[k])) break;
        }
      }
      // 连接没给结束信号就关了（既没有 finish_reason 也没有 [DONE]）、结尾又不像说完：当断线。
      // 结尾收得住的不算——个别中转站什么结束信号都不给，别让它们每条回复都挂一行「没说完」
      if (!cut && finishReason === '' && gotDelta && !endsLikeDone(emitted[emitted.length - 1] ?? '')) cut = 'dropped';
      if (emitted.length === 0) {
        // 断了、又一泡都没留下：不拿「嗯。」糊弄，整轮按没回上算
        // @copy
        if (cut) throw new Error('回复没收完就断了，请重试');
        const fb = guard && droppedAny ? NO_CARD_FALLBACK : quietReply(shown.length > 0);
        emitted.push(fb);
        immersive.onSegment(fb);
      }
    }
    if (import.meta.env.DEV) console.debug('[navigator] 流式输出:', emitted, cut ? `（没收完：${cut}）` : '');
    noteTopicsMentioned(emitted.join('\n'));
    turnExtras.afterReply?.(emitted.join('\n'), stance, energy, casualShown && casual.length > 0);
    return { segments: emitted, drafts, sniffHint: heavy ? false : dated, heavy, read, stance, energy, cut, triage: tri, web };
  }

  let reply = (await chatComplete(cfg, messages, { temperature: 0.75, maxTokens: 1200, signal, purpose: 'perform' })).trim();
  if (import.meta.env.DEV) console.debug('[navigator] 表演输出:', reply);

  // 万一它输出了 JSON 形态（旧习惯残留），剥出纯文本
  if (reply.startsWith('{')) {
    const parsed = extractJson(reply);
    const inner = parsed && typeof parsed.reply === 'string' ? parsed.reply.trim() : '';
    if (inner) reply = inner;
  }

  // 明知无卡还声称开了卡 / 记下了 → 删掉那一句（规则见 dropFalseClaims）；删空了才用改口句
  if (shown.length === 0) {
    const g = dropFalseClaims(reply);
    if (g.dropped) {
      if (import.meta.env.DEV) console.warn('[navigator] 表演阶段明知无卡仍声称开了卡，删掉那一句');
      reply = g.text || NO_CARD_FALLBACK;
    }
  }

  if (!reply) reply = quietReply(shown.length > 0);
  noteTopicsMentioned(reply);
  turnExtras.afterReply?.(reply, stance, energy, casualShown && casual.length > 0);
  return { segments: splitSegments(reply), drafts, sniffHint: heavy ? false : dated, heavy, read, stance, energy, triage: tri, web };
}

/**
 * 人格生成器（Batch3，仅有 Key 可见）：偏好 → personaPrompt 文本。
 * 单任务短上下文（分诊范式），输出纯文本设定；预览可改后才保存。
 */
export async function generatePersonaPrompt(input: {
  name: string;
  callUser: string;
  toneWords: string[];
  coach: 'push' | 'accompany';
  freeText: string;
}): Promise<string> {
  const cfg = getAssistantAIConfig(useAppStore.getState().settings);
  // @copy
  if (!cfg) throw new Error('未配置 AI');
  const raw = await chatComplete(cfg, [
    {
      role: 'system',
      content:
        '你是人格设定师。为一款个人成长记录 App 里的陪伴型 AI 写一段第二人称人格设定（persona prompt）。' +
        '要求：以「你是「名字」——」开头；只写性格、口吻、称呼用户的方式、说话习惯，可含 1~2 句示例台词；' +
        '**不写任何功能、能力、输出格式相关内容**；140~240 字；具体鲜活，避免空泛形容词堆砌。只输出设定本身。',
    },
    {
      role: 'user',
      content: [
        `名字：${input.name}`,
        `称呼用户的方式：${input.callUser || '随人格自然决定'}`,
        input.toneWords.length ? `语气关键词：${input.toneWords.join('、')}` : '',
        `相处方式：${input.coach === 'push' ? '督促型（会盯进度、催行动）' : '陪伴型（多倾听、少施压）'}`,
        input.freeText ? `补充设定：${input.freeText}` : '',
      ].filter(Boolean).join('\n'),
    },
  ], { temperature: 0.9, maxTokens: 700, purpose: 'persona' });
  const text = raw.trim();
  // @copy
  if (!text) throw new Error('生成结果为空，换个说法再试试');
  return text.slice(0, 600);
}

/** 问候：多久没有任何动静就算断了 */
const GREET_IDLE_MS = 60_000;

/** 有 Key 时的 AI 每日问候（>timeout 由调用方落模板；失败返回 null） */
export async function generateAIGreeting(
  snap: NavigatorSnapshot,
  signal: AbortSignal,
  personaPrompt: string = NEUTRAL_PERSONA,
  /** 跨日叙事素材（昨日摘要/记忆/话头/语气行），store 侧准备 */
  extraContext: string[] = [],
): Promise<string | null> {
  const cfg = getAssistantAIConfig(useAppStore.getState().settings);
  if (!cfg) return null;
  try {
    /**
     * 走流式，timeoutMs 是**空闲**超时：思维链的增量也算动静。
     * 12-31 作者：换了好一点的模型、上下文长了以后首字要等很久，9 秒没动静就落模板太早。很多模型闷头想的时候一个字节都不发，
     * 所以放到一分钟；思维链模型用 aiClient 自己的那一档（更长）。网络断了、Key 不对会立刻报错，照旧马上落模板，不用等满。
     * 总时长由调用方的 signal 兜底；等的时候打字指示在动，他先开口就不等了。
     */
    const messages: AIMessage[] = [
      { role: 'system', content: `${personaOrNeutral(personaPrompt)}\n${WHO_BRIEF}\n今天第一次见面，说一句自然的问候。像正常人刚见面：简短、贴合时段和对方状态，**不要刻意罗列数据**，不要问候语大礼包。只根据给定素材说话，对方没提过的经历不要脑补。若给了上次聊天的摘要或记忆，可自然接一句上次的话茬——按标注的日子说（几天前的事别说成昨天），别复读原文。可用空行分成最多 2 段。只输出问候本身。` },
      {
        role: 'user',
        content: [
          buildDynamicContext(snap, []),
          // 今天截止的任务（第 28 批）：塔罗那句之后顺口提一句，带几点的说几点；按人格说，一句就好，不催不说教
          // 以前写死「说完塔罗那句之后」：问候里未必有塔罗那句（配额用完 / 没抽），模型会为了对上这条硬提一句塔罗（第 35 批）
          snap.todayDeadlines.length
            ? `【今天到期的任务】${snap.todayDeadlines.map((d) => `${d.time ? `${d.time} ` : ''}「${d.title}」`).join('、')}——问候里顺带提一下（一句就好，按你自己的性格说，不催、不说教；它们在上面的未完成待办里，别重复列）。`
            : '',
          ...extraContext,
        ].filter(Boolean).join('\n'),
      },
    ];
    let text = '';
    for await (const delta of chatStream(cfg, messages, { temperature: 0.9, maxTokens: 600, signal, ...(isThinkingModel(cfg.model) ? {} : { timeoutMs: GREET_IDLE_MS }), purpose: 'greet' })) {
      text += delta;
    }
    const trimmed = text.trim();
    return trimmed ? trimmed : null;
  } catch {
    return null;
  }
}
