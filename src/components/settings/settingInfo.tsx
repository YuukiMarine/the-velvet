/**
 * 设置项「!」里的说明文字（第 39 批 f）。新旧两版设置页、AI 服务 / 天气 / 音乐这些共用块都从这里取，改一处就够。
 *
 * 写法：说这一项做什么、花什么、有什么限制，一两句大白话；标题自己说得清的不写进来。
 * 当前状态、警告、缺 Key、缺权限不放这里——那些要直接露在行上。
 */
import { ALERT_LIMITS } from '@/utils/ledgerAlerts';
import { BGM_MAX_TRACKS } from '@/utils/bgm';
import { TRIAL_FINE_DAILY_MAX } from '@/utils/trial';
import { RECORDS_LEVELS, RECORDS_LEVEL_DESC, RECORDS_LEVEL_LABELS } from '@/utils/navigatorBriefing';
import { MANUAL_TEMPERAMENTS, TEMPERAMENT_DESC, TEMPERAMENT_LABELS } from '@/utils/navigatorPace';
import { CONTEXT_SIZES, CONTEXT_SIZE_DESC, CONTEXT_SIZE_LABELS } from '@/utils/navigatorThread';
import { InfoOptions } from './InfoHint';

export const SETTING_INFO = {
  // ── 外观与声音 ──
  customTarotSet: '星象页抽到的牌用哪套画面。桌面小组件上的牌一直是蓝色那套，不跟着变。',
  newSettingsUiOn: '关掉就回到竖排的旧设置页；想换回来，在那边「主题」最下面打开。两版改的是同一份数据。',
  newSettingsUiOff: '打开后换成宫格式的新设置页，还在逐步开放。两版改的是同一份数据，随时能换回来。',
  bgm: `只在这台设备上播放，不上云、不进备份，最多 ${BGM_MAX_TRACKS} 首、单首 20 MB。逆境试炼里的「音律」也能挑这些歌。请只导入你有权使用的音频，录屏或分享时注意版权。`,

  // ── 显示与动效 ──
  sidebarLayout: '开着：宽屏时导航在左边一列。关着：用手机布局，导航在底部，平板上放大铺满。只影响这台设备。',
  bottomNav: '首页和助手的位置固定。要换另外三格：先点一格，再挑一个入口放进去。宽屏的左侧栏用同一个顺序。',
  weather: '配好以后，点一下首页的月相就能切成天气，切换会被记住。Key 和城市只存在这台设备上，不随云同步上传，但会进本地备份文件。',

  // ── AI 服务 ──
  aiProvider: '每家的 Key 分开存，切来切去不会丢。右上角打勾的是填过 Key 的，绿勾是测试通过的。',
  aiProtocol: '大多数中转站和平台选「OpenAI 兼容」（/chat/completions）。「Anthropic」走 /v1/messages：官方 Claude、只给 Anthropic 格式地址的中转站、DeepSeek 等家的 /anthropic 口用它；选了它，听觉档用不了。',
  aiKey: 'Key 存在这台设备上，会跟着本地备份走。默认不上云；要随云同步上传，到「账号与数据」的「云同步 · 数据类目选择」里打开「AI 模型 API」。换了 Key 要重新测试连接。',
  aiBaseUrl: '用中转站就填它给的接口地址，一般以 /v1 结尾。多贴的 /chat/completions 会自动去掉，少了 /v1 测试连接时会自动补上。',
  aiBaseUrlAnthropic: '填它给的 Anthropic 地址，比如 https://api.anthropic.com 或 https://api.deepseek.com/anthropic，带不带 /v1 都行。',
  tierFast: (provider: string) => `记账解析、每日塔罗、活动打分、成长总结这些批量的活儿用它，要快、便宜。跑在当前连接（${provider}）上。`,
  tarotDailyDeliberate: '每天多等几秒，换更贴的解读。深思熟虑没配时自动用快速响应。',
  summaryDeliberate: '周报月报一期一封，多等一两分钟。它在后台写，关掉页面也不会断。',
  tierDeliberate: '助手对话、中长期占卜，还有逆影战场的生成（召唤 Persona，区层、伪神、满月心魔显形）用它。可以跨服务商选更强的模型，用那家已存的 Key 直连；留空就跟随快速响应。',
  tierVision: '拍小票记账这类看图的活儿用它。没配也能记账：App 里用本机离线识字，再不行就手输。图片只发给你自己配的服务商。',
  tierAudio: '配好后助手输入栏会出现话筒：按住说话，松手转成文字填进输入框，发不发你决定。走 /audio/transcriptions 端点，模型名如 whisper-1、SenseVoiceSmall、qwen3-asr-flash。不配也行，输入法自带的语音键一直能用。',
  aiDiagnostics: (n: number) => `最近 ${n} 次请求的成败、耗时和服务商，不含聊天内容和 Key。遇到连不上时复制给我们。`,

  // ── AI 总结 ──
  summaryNavigatorVoice: '按它平时的口吻写成一封信。换了助手就换人写，信不会进它的聊天记录。',
  summaryAutoWrite: '新的一周、一个月第一次打开时，上一期还没写就在后台写好，写完在顶部提醒你一次。用当前选的风格。',

  // ── 助手 ──
  personas: '换人格会打开它今天的对话，原来那段还在。换的是性格和说话方式，能做的事一样。',
  navigatorImmersive: '回复一句一句冒出来，像真人打字。低性能模式下自动停用。',
  navigatorBriefing: (
    <InfoOptions
      items={RECORDS_LEVELS.map((v) => [RECORDS_LEVEL_LABELS[v], `${RECORDS_LEVEL_DESC[v]}。`] as const)}
      tail="记录是你的，不受「记忆按人格隔离」影响。「刚认识」的人格头 7 天看不到。"
    />
  ),
  navigatorTemperament: (
    <InfoOptions
      lead="管它有多主动：回完要不要再补一句，要不要起话头，心里的想法露多少。"
      items={[['自适应', `${TEMPERAMENT_DESC.auto}。只在这台设备上算，只记次数，不记聊了什么。`], ...MANUAL_TEMPERAMENTS.map((v) => [TEMPERAMENT_LABELS[v], `${TEMPERAMENT_DESC[v]}。`] as const)]}
    />
  ),
  navigatorDaydream: '闲聊时偶尔想起一件旧事，比如说到咖啡，想起你那次把咖啡洒在键盘上。你心情不好或在倾诉时不会，五轮内不重复。',
  wishAgentProposals: '你在聊天里提到某个愿望有进展，它会问一句要不要更新进度，你点了确认才改。同一个愿望 6 小时内最多问一次。关掉后它还是知道你的愿望，只是不主动问。',
  navigatorNotebook: '它记住的关于你的事：长期画像和零散记忆。可以改、可以删，只存在这台设备上。',
  navigatorProfileAuto: '开着：聊天收进记忆时，顺手更新记事本里的画像（长期目标、偏好、雷区这些），锁住的块不动。关着：画像只有你自己改，它只记零散的事。',
  navigatorProfileFromRecords: '每 5 天看一次你的愿望、倒计时、宣告卡、做成的大事、每日任务和本周目标，整理「长期目标」和「近况」。偏好和雷区只认你在聊天里说过的。',
  navigatorMemoryIsolated: '关着：所有人格共用一本记事本。开着：各记各的，以前没标人格的算「共享」，谁都读得到；在记事本里可以把一条挪给别的人格。关掉不会丢东西。',
  navigatorContextSize: (
    <InfoOptions
      lead="每次回话时带上多少之前的原话。过了零点也接着记，超出的最早一段它只记大意。聊天记录一直留在这台设备上，往上翻都在。"
      items={CONTEXT_SIZES.map((v) => [CONTEXT_SIZE_LABELS[v], `${CONTEXT_SIZE_DESC[v]}。`] as const)}
    />
  ),
  navigatorShowRecall: '在回复下面标出这句话用到了哪几条记忆，点开可以改、删，或让它别再提。',
  navigatorArchive: '把还没归档的聊天收进记忆。平时它会自己做。',
  navigatorPush: (name: string) => `每天最多一条：约好的事过后问你一句结果，认识满一个月这样的日子，或者好几天没见。锁屏上只写「${name}有话想跟你说」，夜里 22:30 到早上 8:30 不发。`,
  ledgerAlert: (name: string) => `花得快了，${name}会在对话里说一声；没设预算就不说。${ALERT_LIMITS}。`,
  assistantModel: '只管助手的对话、每日问候和生成人格，可以用别家的模型（用那家已存的 Key）。不选就跟随「深思熟虑」档；在这里换，不影响占卜等其他用深思熟虑的功能。',
  navigatorNativeTools: '判断要不要开卡、要不要先查你的记录时，改用模型厂商的工具调用接口。回复不受影响，服务商不支持会自动退回。只在 OpenAI 兼容接口上生效。',
  personaAvatar: '上传的图只存在这台设备上，不上云。',
  personaExamples: '一行一句，最多 5 句。它照着学语气和长短，不会照着念。',
  personaCoach: (
    <InfoOptions items={[['陪伴型', '只提好事和快到的事。'], ['督促型', '会提你没做的事，一天一次，只说事实。']]} />
  ),
  personaKnowSince: '选「刚认识」：头 7 天它只知道你今天的状态，之后才看得到你的记录。',
  personaTraits: '它每天的小状态会用到。用「、」隔开；留空的话，第一次用到时按人格设定自动写。',

  // ── 通知提醒 ──
  notificationsEnabled: '在你选的时段提醒抽塔罗、没做完的待办、逆流预警这些。文案在手机上生成，不经服务器。',
  notifAIVoice: '每天用当前人格的口吻写一套推送文案，一天一次，走助手档模型。没配 AI 或没写成，就用内置文案。',
  aiJobDoneNotify: '塔罗解读、成长总结、区层显形在后台写完时，你不在 App 里就提醒一条；人在 App 里只在顶部横幅提示。',
  todoAutoCalendar: '在任务页保存、或确认了助手的任务卡之后，直接打开手机日历的新建页，标题和时间都填好，你点保存就行。关着也能在任务的长按菜单里手动加。',

  // ── 属性与成长 ──
  countercurrentEnabled: '一项属性连着 3 天没加过点，第 4 天起每天扣 1 点。前一天首页会提醒，当天加过点就不扣。',
  attributeNames: '改了名字以后，可以让 AI 把成就和技能的名字也换成对得上的：先给建议，你挑着用，随时能还原。',
  levelThresholds: '每一级一共要攒多少点，后一级要比前一级多。换成困难档，要攒的点更多，等级标签也会换一套配色，别人看你时也看得到。',
  levelTitles: '每个属性的每一级显示一个四字称号。「AI 刷新」先给建议，你再选用到哪几个属性上。',

  // ── 玩法 ──
  ledger: '账目只存在这台设备上，不上云。',
  spendEval: '记账时可以评「值」或「不值」。评了值的 +1 SP，比例写进月报。',
  trial: '番茄钟：一次只做一件事，专注的时间折成属性点。关掉后各处的入口都收起来，已有的记录不动。',
  trialFine: `倒计时没走满就收工，从记着的那一项扣 1 点。头 1 分钟反悔不扣，一天最多扣 ${TRIAL_FINE_DAILY_MAX} 点，扣到 0 为止。走满了也不多给点。`,
  lifeQuestAiCard: '三张题库卡之外，每天再多一张按你最近 7 天的记录写的。会把记录标题发给你配的 AI 服务；没配 AI 时不出现。',
  battleEnabled: '关掉后，首页和菜单里都不再出现战场。',
  battleVerdict: '下塔结算时让 AI 说一句，要先填好 API Key。',

  // ── 账号与数据 ──
  imagesBackup: '图片不在主备份里，也不上云。换机时先导主备份恢复记录，再导图片包，图片会按记录挂回去。',
} as const;
