/** 设置的目录：八个分区、搜索索引、每个分区现在的状态 */
import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store';
import { useNavigatorStore } from '@/store/navigator';
import { resolveLevelDifficulty } from '@/utils/levelDifficulty';
import { residentSupported } from '@/utils/nativeResident';
import { resolveNavigatorPreset } from '@/constants/navigatorPresets';
import { summaryVoiceName } from '@/utils/summaryAI';
import { inBrowserTab } from '@/utils/installPrompt';
import { useHealth } from '@/utils/healthRun';
import { getActivePack, getWornPack, usePack, usePackFlow } from '@/themepack/runtime';
import { skinChannel } from '@/ui/channel';

import type { SectionMeta } from './kit';
import type { SettingsSectionId } from './nav';

// @copy
export const SECTIONS: Array<SectionMeta & { id: SettingsSectionId }> = [
  { id: 'appearance', title: '外观与声音', glyph: 'palette', desc: '主题色、夜间、音效与音乐' },
  { id: 'display', title: '显示与动效', glyph: 'display', desc: '底部栏、开屏、天气与背景图' },
  { id: 'ai', title: 'AI 服务', glyph: 'key', desc: '连接、服务商、模型分档' },
  { id: 'summary', title: 'AI 总结', glyph: 'spark', desc: '沟通风格、预设、自动撰写' },
  { id: 'assistant', title: '助手', glyph: 'mask', desc: '人格、记忆、主动与实验' },
  { id: 'notifications', title: '通知提醒', glyph: 'bell', desc: '每日提醒、主动找你、写完提醒' },
  { id: 'growth', title: '属性与成长', glyph: 'growth', desc: '属性名称、等级需求、逆流' },
  { id: 'play', title: '玩法扩展', glyph: 'play', desc: '记账、委托 AI 卡、关键词、战场' },
];
/** 宫格底下那一条：不占格子，进去也是一个分区 @copy */
export const FLOW_META: SectionMeta & { id: SettingsSectionId } = { id: 'flow', title: '排版和手势', glyph: 'sidebar', desc: '首页放哪几块、先后、快慢、左右划' };

/** 开屏关掉以后，挑哪套、多快这几行就收起来了 */
/** 自定义那套本来就是素的，用着主题包时版式归包管 */
const plainFits = () => useAppStore.getState().user?.theme !== 'custom' && !getActivePack();
const splashOn = () => useAppStore.getState().settings.splashWhen !== 'never';

/** 设置中心的搜索：rowId 就是那一行的 id（data-setting-row），没有 id 的写它的 aria-label @copy */
export const SEARCH_INDEX: Array<{ sectionId: SettingsSectionId; rowId?: string; label: string; keys: string; /** 只在这个条件成立时才出现在搜索里（平台专属的行） */ when?: () => boolean }> = [
  { sectionId: 'appearance', rowId: 'theme', label: '主题色', keys: '颜色 蓝 黄 红 粉 自定义 theme color' },
  { sectionId: 'appearance', rowId: 'plainUi', label: '朴素界面', keys: '朴素 简洁 干净 旧版 上一版 蓝色 界面 版式 风格 plain classic', when: plainFits },
  { sectionId: 'appearance', rowId: 'themePack', label: '主题包', keys: '主题包 皮肤 载入 导入 换皮 字体 文案 自定义 theme pack skin' },
  { sectionId: 'appearance', rowId: 'customSoundScheme', label: '音效方案', keys: '自定义 音效 清亮 复古 霓虹' },
  { sectionId: 'appearance', rowId: 'customTarotSet', label: '塔罗卡面', keys: '自定义 牌 卡面' },
  { sectionId: 'appearance', rowId: 'soundMuted', label: '静音模式', keys: '静音 音效 mute' },
  { sectionId: 'appearance', rowId: 'soundVolume', label: '音量', keys: '音量 大小 volume' },
  { sectionId: 'appearance', rowId: 'soundRespectSilent', label: '响应系统静音模式', keys: '静音 拨键 振动 系统' },
  { sectionId: 'appearance', rowId: 'darkMode', label: '夜间模式', keys: '夜间 暗色 深色 dark' },
  { sectionId: 'appearance', rowId: 'bgm', label: '背景音乐', keys: '音乐 bgm 导入 播放' },
  { sectionId: 'appearance', rowId: 'newSettingsUi', label: '使用新版设置', keys: '新版 旧版 竖版 宫格 手风琴 设置页' },
  { sectionId: 'display', rowId: 'install', label: '添加到桌面', keys: '桌面 主屏幕 主屏 安装 装 图标 全屏 pwa app 程序坞 浏览器 safari', when: inBrowserTab },
  { sectionId: 'display', rowId: 'sidebarLayout', label: '左侧栏布局', keys: 'iPad 平板 侧栏 布局' },
  { sectionId: 'display', rowId: 'bottomNav', label: '底部栏', keys: '底部栏 底栏 导航 自定义 入口 行动 任务 记录 羁绊 菜单 记账 统计 成就 占卜 战场 tab' },
  { sectionId: 'display', rowId: 'splashWhen', label: '开屏什么时候放', keys: '开屏 启动 入场 动画 关闭 关掉 跳过 不放 每天 第一次 直接进入 splash' },
  { sectionId: 'display', rowId: 'splashStyle', label: '开场动画', keys: '开屏 启动 过场 splash', when: splashOn },
  { sectionId: 'display', rowId: 'splashDay', label: '日期动画', keys: '开屏 启动 日期 日历 月相 每天 splash', when: splashOn },
  { sectionId: 'display', rowId: 'splashSpeed', label: '开屏速率', keys: '快 慢 速率', when: splashOn },
  { sectionId: 'display', rowId: 'weather', label: '天气', keys: '天气 和风 城市 月相' },
  { sectionId: 'display', rowId: 'backgroundImage', label: '背景图片', keys: '背景 图片 壁纸 透明度' },
  { sectionId: 'ai', rowId: 'aiService', label: 'AI 服务 · 连接', keys: 'key api 密钥 服务商 deepseek openai kimi 模型 自定义' },
  { sectionId: 'ai', rowId: '自定义 API 地址', label: '自定义 API 地址', keys: '中转 base url 地址' },
  { sectionId: 'ai', rowId: 'tarotDailyDeliberate', label: '每日塔罗改走深思熟虑', keys: '塔罗 模型 思考' },
  { sectionId: 'ai', rowId: 'summaryDeliberate', label: '成长总结改走深思熟虑', keys: '总结 模型 思考' },
  { sectionId: 'ai', rowId: 'aiTiers', label: '模型分档', keys: '模型 快速响应 深思熟虑 视觉 听觉 选择模型 model' },
  { sectionId: 'ai', rowId: 'aiDiagnostics', label: '复制 AI 诊断信息', keys: '诊断 连不上 报错 失败 用量' },
  { sectionId: 'summary', rowId: 'summaryFamiliar', label: '沟通风格 · 熟悉的人', keys: '蓝蝶 青侍 典藏 双子 风格' },
  { sectionId: 'summary', rowId: 'summaryPresets', label: '总结预设', keys: '预设 prompt 自定义 风格' },
  { sectionId: 'summary', rowId: 'summaryAutoWrite', label: '自动撰写上一期总结', keys: '自动 总结 周 月' },
  { sectionId: 'assistant', rowId: 'navigatorPersonas', label: '助手 · 人格', keys: '人格 黑猫 助手 切换 navigator' },
  { sectionId: 'assistant', rowId: 'navigatorPersonas', label: '新建人格', keys: '新建 自定义 人格 生成 头像 喜好 口吻' },
  { sectionId: 'assistant', rowId: 'navigatorImmersive', label: '拟真增强', keys: '拟真 沉浸 打字 气泡' },
  { sectionId: 'assistant', rowId: 'navigatorBriefing', label: '让助手了解你的记录', keys: '记录 近况 了解 简报 塔罗 档位 关 中 高' },
  { sectionId: 'assistant', rowId: 'navigatorTemperament', label: '性格', keys: '性格 主动 补一句 话头 心思 自适应 跟着你 手动调整 节奏 内敛 收着 自然 外放' },
  { sectionId: 'assistant', rowId: 'navigatorDaydream', label: '走神', keys: '走神 联想 旧事' },
  { sectionId: 'assistant', rowId: 'wishAgentProposals', label: '主动提议更新愿望进度', keys: '愿望 进度 提议' },
  { sectionId: 'assistant', rowId: 'navigatorWebSearch', label: '联网搜索', keys: '联网 搜索 上网 网页 链接 web search 新闻 天气 来源' },
  { sectionId: 'assistant', rowId: 'navigatorNotebook', label: '记事本', keys: '记事本 记忆 画像' },
  { sectionId: 'assistant', rowId: 'navigatorProfileAuto', label: '画像自动更新', keys: '画像 自动 更新 长期目标 偏好' },
  { sectionId: 'assistant', rowId: 'navigatorProfileFromRecords', label: '画像参考我的记录', keys: '画像 记录 愿望 倒计时 近况' },
  { sectionId: 'assistant', rowId: 'navigatorMemoryIsolated', label: '记忆按人格隔离', keys: '记忆 隔离 人格 共享' },
  { sectionId: 'assistant', rowId: 'navigatorContextSize', label: '对话记多长', keys: '上下文 记忆 长度 压缩 忘 前情提要 精简 标准 长记忆' },
  { sectionId: 'assistant', rowId: 'navigatorShowRecall', label: '显示「想起了几件事」', keys: '想起 记忆 显示 召回' },
  { sectionId: 'assistant', rowId: 'navigatorArchive', label: '整理旧对话', keys: '整理 归档 对话' },
  { sectionId: 'assistant', rowId: 'navigatorPush', label: '主动找你', keys: '主动 推送 想念' },
  { sectionId: 'assistant', rowId: 'ledgerAlert', label: '预算提醒', keys: '记账 预算 提醒 超支 花钱 通知', when: () => useAppStore.getState().settings.ledgerEnabled !== false },
  { sectionId: 'assistant', rowId: 'assistantModel', label: '对话模型', keys: '模型 助手 深思熟虑' },
  { sectionId: 'assistant', rowId: 'navigatorNativeTools', label: '实验：原生工具调用', keys: '工具 tools 实验' },
  { sectionId: 'notifications', rowId: 'notificationsEnabled', label: '每日提醒', keys: '提醒 通知 每日 总开关 权限' },
  { sectionId: 'notifications', rowId: 'notifSlots', label: '提醒时段', keys: '时段 时间 几点 内容 塔罗 待办 测试通知' },
  { sectionId: 'notifications', rowId: 'notifAIVoice', label: '让助手来写提醒文案', keys: '提醒 文案 助手 口吻' },
  { sectionId: 'notifications', rowId: 'navigatorPushNotif', label: '助手会主动找你', keys: '主动 推送 通知' },
  { sectionId: 'notifications', rowId: 'aiJobDoneNotify', label: 'AI 写完了提醒你', keys: '写完 后台 提醒' },
  { sectionId: 'notifications', rowId: 'deliveryCheck', label: '提醒能不能准时到', keys: '送达 体检 自启动 电池优化 省电 准点 精确闹钟 收不到 测试提醒 通知权限', when: residentSupported },
  { sectionId: 'notifications', rowId: 'watch', label: '后台存活', keys: '后台 保活 常驻 自启动 收不到 被杀 推送', when: residentSupported },
  { sectionId: 'notifications', rowId: 'resident', label: '常驻通知栏', keys: '常驻 后台 保活 通知栏 记一句 收不到 被杀 推送', when: residentSupported },
  { sectionId: 'notifications', rowId: 'todoAutoCalendar', label: '自动加到日历', keys: '日历 截止 任务 自动' },
  { sectionId: 'growth', rowId: 'countercurrentEnabled', label: '逆流', keys: '逆流 衰减 预警' },
  { sectionId: 'growth', rowId: 'attributeNames', label: '属性名称', keys: '属性 名字 知识 胆量 灵巧 温柔 魅力' },
  { sectionId: 'growth', rowId: 'aiPresetNames', label: 'AI 匹配成就 / 技能名称', keys: '成就 技能 名称 匹配' },
  { sectionId: 'growth', rowId: 'levelDifficulty', label: '难度档', keys: '简单 困难 难度' },
  { sectionId: 'growth', rowId: 'levelThresholds', label: '等级需求', keys: '等级 阈值 点数 升级' },
  { sectionId: 'growth', rowId: 'levelTitles', label: '等级称号', keys: '称号 四字 等级' },
  { sectionId: 'play', rowId: 'ledgerEnabled', label: '记账', keys: '记账 货币 消费' },
  { sectionId: 'play', rowId: 'ledgerCycle', label: '预算周期', keys: '记账 预算 周期 发薪日 自然月' },
  { sectionId: 'play', rowId: 'trialEnabled', label: '逆境试炼', keys: '试炼 番茄钟 专注 计时 番茄' },
  { sectionId: 'play', rowId: 'trialFineEnabled', label: '没走满扣 1 点', keys: '试炼 番茄钟 扣点 惩罚 提前收工 半途', when: () => useAppStore.getState().settings.trialEnabled !== false },
  { sectionId: 'play', rowId: 'health', label: '步数和运动', keys: '健康 步数 计步 走路 跑步 骑行 运动 手环 手表', when: () => !!useHealth.getState().device?.able },
  { sectionId: 'play', rowId: 'lifeQuestAiCard', label: '今日委托多一张 AI 写的', keys: '委托 AI 卡 委托板' },
  { sectionId: 'play', rowId: 'keywordRules', label: '关键词规则', keys: '关键词 加分 规则' },
  { sectionId: 'play', rowId: 'battleEnabled', label: '逆影战场', keys: '战场 战斗 persona 开启' },
  { sectionId: 'flow', rowId: 'flowHome', label: '首页放哪几块', keys: '首页 排版 布局 顺序 先后 模块 收起 下一件 写一句 简洁 home' },
  { sectionId: 'flow', rowId: 'flowRoutines', label: '流程', keys: '流程 早上 晚上 睡前 例行 习惯 一步一步 routine' },
  { sectionId: 'flow', rowId: 'flowCards', label: '小卡片', keys: '卡片 小卡片 拼 数字 进度条 按钮 首页 card' },
  { sectionId: 'flow', rowId: 'flowPace', label: '换页和弹窗多快', keys: '动画 动效 快慢 速度 换页 切页 弹窗 关掉动画 点了就到 没有动画' },
  { sectionId: 'flow', rowId: 'flowCelebrate', label: '做完以后的庆祝', keys: '庆祝 完成 动画 整屏 弹窗 关掉' },
  { sectionId: 'flow', rowId: 'flowHaptics', label: '震动', keys: '震动 触感 振动 不震 haptic' },
  { sectionId: 'flow', rowId: 'flowSounds', label: '每件事响什么声', keys: '音效 声音 换页 完成 升级 不响' },
  { sectionId: 'flow', rowId: 'flowSwipeLeft', label: '任务左右划', keys: '左划 右划 滑动 手势 完成 明天 重要 swipe' },
  { sectionId: 'flow', rowId: 'flowStart', label: '打开先到哪页', keys: '启动 打开 首页 默认 先到 start' },
  { sectionId: 'flow', rowId: 'flowCenter', label: '中间的键点一下', keys: '中间 助手 猫 按钮 点一下 换' },
  { sectionId: 'flow', rowId: 'flowWheel', label: '转盘上的七格', keys: '转盘 轮盘 长按 快捷' },
  { sectionId: 'flow', rowId: 'flowMenu', label: '菜单的先后', keys: '菜单 顺序 先后 收起 隐藏 战场 占卜 menu' },
];

// @copy
const PROVIDER_LABEL: Record<string, string> = { openai: 'OpenAI', deepseek: 'DeepSeek', kimi: 'Kimi', qwen: '通义', gemini: 'Gemini', minimax: 'MiniMax', custom: '自定义' };
// @copy
const THEME_LABEL: Record<string, string> = { blue: '蓝', yellow: '黄', red: '红', pink: '粉', custom: '自定义' };
// @copy
export const SPLASH_LABEL: Record<string, string> = { velvet: '靛蓝色房间', p5: '红黑剪报', p3: '深夜月光', p4: '黄色警戒线', day4: '黄色日历带', day5: '红黑日历页' };

/** 每个分区现在是什么状态，一行话：宫格每块下面、竖排收着的条子上都写它 @copy */
export const useSummaries = (): Record<SettingsSectionId, { text: string; status?: 'ok' | 'warn' | 'off' }> => {
  const { user, settings } = useAppStore(useShallow(s => ({ user: s.user, settings: s.settings })));
  const presets = useNavigatorStore(s => s.presets);
  const packName = usePack()?.name, flowPack = usePackFlow() && getWornPack()?.name;
  return useMemo(() => {
    const theme = packName ?? THEME_LABEL[user?.theme ?? 'blue'] ?? '蓝';
    const sound = settings.soundMuted ? '静音' : `音效 ${settings.soundVolume ?? 80}%`;
    const night = skinChannel(user?.theme) === 'p5' ? '' : ` · 夜间${settings.darkMode ? '开' : '关'}`;
    const providerKey = settings.summaryApiProvider ?? 'deepseek';
    const provider = providerKey === 'custom' ? (settings.customProviderName?.trim() || '自定义') : (PROVIDER_LABEL[providerKey] ?? providerKey);
    const hasKey = !!settings.summaryApiKey?.trim();
    const presetName = resolveNavigatorPreset(settings.navigatorPresetId, presets).name;
    const slots = settings.notificationSlots?.length ?? 0;
    const notifOn = !!settings.notificationsEnabled;
    const difficulty = resolveLevelDifficulty(settings) === 'hard' ? '困难' : '简单';
    const keywordTotal = settings.keywordRules.reduce((n, r) => n + r.keywords.length, 0);
    const mine = Object.keys(settings.flow ?? {}).length;
    return {
      flow: { text: mine ? `自己排了 ${mine} 样` : flowPack ? `照「${flowPack}」的` : '首页放哪几块 · 先后 · 快慢 · 左右划' },
      appearance: { text: `${theme}${night} · ${sound}${settings.bgmEnabled ? ' · BGM 开' : ''}` },
      display: { text: `背景图${settings.backgroundImage ? '开' : '关'} · 开屏 ${settings.splashWhen === 'never' ? '关' : SPLASH_LABEL[settings.splashStyle ?? 'velvet'] ?? '靛蓝色房间'}` },
      ai: { text: hasKey ? `${provider} · 已配置${settings.summaryModel ? ` · ${settings.summaryModel}` : ''}` : `${provider} · 还没填 Key`, status: hasKey ? 'ok' : 'off' },
      summary: { text: `${summaryVoiceName(settings, presetName)} · 自动撰写${settings.summaryAutoWrite === false ? '关' : '开'}` },
      assistant: { text: `${presetName} · ${settings.navigatorMemoryIsolated ? '记忆按人格' : '记忆共享'} · 主动找你${settings.navigatorPushEnabled !== false ? '开' : '关'}` },
      notifications: { text: notifOn ? `每日 ${slots} 个时段 · 写完提醒${settings.aiJobDoneNotify === false ? '关' : '开'}` : '每日提醒关', status: notifOn ? 'ok' : 'off' },
      growth: { text: `${settings.levelThresholds.length} 级 · ${difficulty}档 · 逆流${settings.countercurrentEnabled ? '开' : '关'}` },
      play: { text: `记账${settings.ledgerEnabled !== false ? '开' : '关'} · 试炼${settings.trialEnabled !== false ? '开' : '关'} · 委托 AI 卡${settings.lifeQuestAiCard ? '开' : '关'} · 关键词 ${keywordTotal} 词` },
    };
  }, [user?.theme, packName, flowPack, settings, presets]);
};
