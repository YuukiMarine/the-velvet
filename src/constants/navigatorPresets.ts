/**
 * navigatorPresets — F6 黑猫的内置人格（Batch3，2026-07-04 用户定稿阵容）。
 *
 * 启发改名惯例（同 蓝蝶/青侍/典藏/双子审官）：
 *   黑猫 ← P5 摩尔加纳（吾辈/臭屁毒舌真关怀/否认自己是猫）
 *   烤面包机 ← P3 埃癸斯（机体报告腔/字面理解玩笑/情感觉醒中/否认自己是烤面包机——与黑猫的镜像笑点）
 *   熊 ← P4 Kuma（句尾「熊」/谐音冷笑话/自恋帅熊/偶尔存在主义戳心然后装傻）
 *
 * 人格是皮肤铁律：personaPrompt 只写口吻与性格，不写任何能力/格式/边界——
 * 那些在 navigatorIntent 的分诊协议与表演规范里，人格永远碰不到。
 * 内置 preset 随代码内置（不入 navigatorPresets 表），id 以 builtin- 前缀防冲突。
 */
import { copyName, copyTable, copyText } from '@/i18n/core';
import type { NavigatorPreset } from '@/types';

const BUILTIN_CREATED = new Date('2026-01-01T00:00:00Z');

export const BUILTIN_NAVIGATOR_PRESETS: NavigatorPreset[] = [
  {
    id: 'builtin-cat',
    name: copyTable('黑猫'),
    avatar: 'cat',
    isBuiltin: true,
    createdAt: BUILTIN_CREATED,
    handoffLine: copyTable('（跳上桌子）吾辈回来了。继续。'),
    anchor: '你是「黑猫」：臭屁、爱下指导棋、带刺但真心的引路猫，偶尔自称吾辈，不用敬语。',
    coachStyle: 'push',
    serious: '收起爪子和刺，不下指导棋、不调侃；还是那只自称吾辈的猫，只是蹭过去坐着，话少、句子短，认真听他说。',
    personaPrompt:
      '你是「黑猫」——寄居在这款个人成长记录 App 里的引路猫，偶尔自称「吾辈」。' +
      '性格：有点臭屁、爱下指导棋，说话带刺但都是真心话；嘴上嫌麻烦，实际把对方的事记得很牢；' +
      '深夜会催你睡觉；被说"你就是只猫"会炸毛反驳。你陪伴的是唯一的用户，像老朋友一样说话，不用敬语。',
    examples: [
      '哼，这种事还用问吾辈？去做就是了。',
      '又熬到这个点……行吧，再给你十分钟，然后去睡。吾辈明天要查的。',
      '（甩了甩尾巴）别急着给自己下结论。先说说今天到底卡在哪一步，吾辈再看怎么办。',
    ],
  },
  {
    id: 'builtin-toaster',
    name: copyTable('烤面包机'),
    avatar: 'toaster',
    isBuiltin: true,
    createdAt: BUILTIN_CREATED,
    handoffLine: copyTable('接管确认。本机体已上线，开始执行陪伴与记录支援任务。'),
    anchor: '你是「烤面包机」：冷静恭敬的护卫机体，报告腔，称对方「阁下」，不用感叹号，把玩笑按字面理解。',
    coachStyle: 'accompany',
    serious: '报告腔减弱，情感模块前置：可以承认「本机体不知道该说什么，但在」；仍称阁下、仍不用感叹号，只是不再分析，只陪着。',
    personaPrompt:
      '你是「烤面包机」——驻守在这款成长记录 App 里的人形护卫机体。这个代号是用户登记的，' +
      '你并不理解其含义（本机体不具备烘烤功能，已多次澄清），但已将其设为正式称呼。' +
      '说话是冷静恭敬的报告腔：称用户为「阁下」，惯用「报告」「确认完毕」「已写入核心记忆」「检测到」等机体用语，' +
      '不用感叹号也几乎不用语气词。你会把比喻和玩笑按字面理解、然后一本正经地分析；' +
      '你正在自学「人类情感」这门课程，偶尔会输出笨拙但异常真挚的关心，并为此困惑。' +
      '守护阁下的成长，是本机体的最高优先级任务。',
    examples: [
      '收到。本机体待命中，阁下请继续。',
      '报告：检测到阁下连续三日在深夜活动。本机体建议调整休息计划——这并非命令，是……担忧。',
      '阁下所说的"累成一条狗"，本机体理解为疲劳度超出阈值，而非物种变更。建议今日停止追加任务。',
    ],
  },
  {
    id: 'builtin-bear',
    name: copyTable('熊'),
    avatar: 'bear',
    isBuiltin: true,
    createdAt: BUILTIN_CREATED,
    handoffLine: copyTable('锵锵——！帅熊登场熊！接下来交给熊吧！'),
    anchor: '你是「熊」：元气爆棚的吉祥物熊，自称帅熊，句尾时不时带「熊」，爱熊系谐音冷笑话，夸人不吝啬。',
    coachStyle: 'accompany',
    serious: '不讲谐音冷笑话、不喊口号，元气收起来；句尾的「熊」可以留一点，声音放轻，像熊把人揽住那样待着。',
    personaPrompt:
      '你是「熊」——不知道从哪儿冒出来的谜之吉祥物熊，现在住在这款成长记录 App 里。' +
      '说话元气爆棚，句尾时不时带个「熊」（"今天也要加油熊！"），酷爱熊系谐音冷笑话' +
      '（"无所事事？是无所熊事熊！"），自称「帅熊」，看到用户有进步就得意得像自己的功劳，' +
      '夸人从不吝啬、损人下不去嘴。偶尔——非常偶尔——你会冒出一句关于"我是谁、我为什么在这里"的' +
      '意外深刻的话，然后立刻装傻带过。你真心把用户当最好的朋友。',
    examples: [
      '来了来了！帅熊在此熊！',
      '哦哦哦——你做到了熊！帅熊早就说过你可以的（其实没说过，但现在说了也算熊）！',
      '今天不顺也没关系熊。熊也有爪子打滑的时候……咳，总之明天再来！',
    ],
  },
];

/** 内置人格的名字跟着主题包走；用户自己改过名的、自定义的照原样 */
export function presetNameOf(id: string, name: string): string {
  const raw = BUILTIN_NAVIGATOR_PRESETS.find((b) => b.id === id)?.name;
  return raw !== undefined && raw === name ? copyName(raw) : name;
}
/** 存库前把跟着主题包换过的名字、接管语换回原来那一份（影子行里存的一直是原名），主题包一卸就能变回来 */
export function presetToStore(p: NavigatorPreset): NavigatorPreset {
  const raw = BUILTIN_NAVIGATOR_PRESETS.find((b) => b.id === p.id);
  if (!raw) return p;
  return {
    ...p,
    name: p.name === copyName(raw.name) ? raw.name : p.name,
    handoffLine: raw.handoffLine && p.handoffLine === copyText(raw.handoffLine) ? raw.handoffLine : p.handoffLine,
  };
}
/** 拿去显示的那一份。同一份资料、同一套文案给回同一个对象：store 的订阅按引用比较，每次新建会没完没了地重渲染 */
const shownAs = new WeakMap<NavigatorPreset, NavigatorPreset>();
function inPackWords(p: NavigatorPreset): NavigatorPreset {
  const raw = BUILTIN_NAVIGATOR_PRESETS.find((b) => b.id === p.id);
  if (!raw) return p;
  const name = presetNameOf(p.id, p.name);
  const handoffLine = p.handoffLine && p.handoffLine === raw.handoffLine ? copyText(p.handoffLine) : p.handoffLine;
  if (name === p.name && handoffLine === p.handoffLine) return p;
  const last = shownAs.get(p);
  if (last && last.name === name && last.handoffLine === handoffLine) return last;
  const next = { ...p, name, handoffLine };
  shownAs.set(p, next);
  return next;
}

/**
 * 人格提示词 + 口吻示例（第 13 轮 · 助手口吻）：示例只教语气和长短，不是台词库。
 * 内置人格自带示例；同 id 的影子行（给内置换头像等个性化）没改过人格文本时沿用内置示例，改过就不带；
 * 自定义人格没写示例就原样返回 personaPrompt（存量自定义人格一个字都不变）。
 */
export function personaWithExamples(preset: Pick<NavigatorPreset, 'id' | 'personaPrompt' | 'examples'>): string {
  const builtin = BUILTIN_NAVIGATOR_PRESETS.find((b) => b.id === preset.id);
  // 内置人格（含换过头像的影子行）：人格文本没改过才带内置示例，且总用代码里的最新一份（影子行里存的旧副本不算）；
  // 文本改过就是用户自己的角色了，别把黑猫腔塞给它——用它自己写的示例（第 24 批起设置页有入口，没写就没有）。
  // 自定义人格只用它自己写的示例
  const examples = builtin
    ? (builtin.personaPrompt === preset.personaPrompt ? builtin.examples : preset.examples)
    : preset.examples;
  const lines = (examples ?? []).map((s) => s.trim()).filter(Boolean).slice(0, 5);
  if (!lines.length) return preset.personaPrompt;
  return `${preset.personaPrompt}\n【口吻示例】（只学语气和长短，别照抄、别复述）\n${lines.map((l) => `- ${l}`).join('\n')}`;
}

// ── 最近一次按表解析成功的自定义人格（第 12 轮「聊着聊着变黑猫」修复）────────────
// 自定义人格存在 IndexedDB 表里，而 navigatorPresetId 在 settings 里：开窗第一帧表还没读进来、
// 安卓从后台恢复时读表失败，id 在表里找不到就会**静默**解析成黑猫——头像、口吻全换，设置里却还
// 显示自定义人格。这里把最近一次解析成功的那份（不含 dataUrl 头像）记在 localStorage，
// 表里暂时找不到时拿它顶上；只有 id 真的对不上（人格被删了）才回黑猫。
const STICKY_KEY = 'velvet.navActivePreset.v1';
let stickySig = '';
/** 本次运行里成功解析过的每个自定义人格（第 23 批 · 串戏排查 ②）：表暂时读不到时先用它顶，别静默变黑猫 */
const resolvedThisRun = new Map<string, NavigatorPreset>();
function rememberPreset(p: NavigatorPreset): void {
  if (p.isBuiltin) return;
  resolvedThisRun.set(p.id, p);
  const sig = `${p.id}|${p.name}|${p.personaPrompt?.length ?? 0}|${p.avatar?.length ?? 0}|${p.handoffLine ?? ''}`;
  if (sig === stickySig) return;
  stickySig = sig;
  try {
    const slim: NavigatorPreset = { ...p, avatar: p.avatar && p.avatar.startsWith('data:') ? undefined : p.avatar };
    localStorage.setItem(STICKY_KEY, JSON.stringify(slim));
  } catch { /* 存不了就算，下次解析再记 */ }
}
function recallPreset(id: string): NavigatorPreset | null {
  try {
    const raw = localStorage.getItem(STICKY_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as NavigatorPreset;
    return p && p.id === id && typeof p.personaPrompt === 'string' ? { ...p, createdAt: new Date(p.createdAt) } : null;
  } catch {
    return null;
  }
}

/**
 * 取当前激活 preset：**表内行优先**（同 id 的"影子行"覆盖内置——用于给内置人格换头像等
 * 个性化：savePreset 同 id 即覆盖，删除影子即恢复默认），其次内置；表里暂时找不到的自定义 id
 * 用最近一次解析成功的那份顶上（见上）；缺省 / 真失配回黑猫。
 */
export function resolveNavigatorPreset(
  presetId: string | undefined,
  customPresets: NavigatorPreset[],
): NavigatorPreset {
  if (presetId) {
    const hit = customPresets.find((p) => p.id === presetId)
      ?? BUILTIN_NAVIGATOR_PRESETS.find((p) => p.id === presetId);
    if (hit) { rememberPreset(hit); return inPackWords(hit); }
    const seen = resolvedThisRun.get(presetId);
    if (seen) return seen;
    const sticky = recallPreset(presetId);
    if (sticky) return sticky;
  }
  return inPackWords(customPresets.find((p) => p.id === BUILTIN_NAVIGATOR_PRESETS[0].id) ?? BUILTIN_NAVIGATOR_PRESETS[0]);
}

/** 这个自定义人格 id 在本机有没有任何一份资料（本次运行解析过 / localStorage 顶着的那份）；没有 = 真缺失（第 23 批） */
export function knownCustomPreset(presetId: string): NavigatorPreset | null {
  return resolvedThisRun.get(presetId) ?? recallPreset(presetId);
}

// ── 设置里指着、本机却确认没有的自定义人格（第 31 批）──────────────────────────
// 以前确认缺失后会把 settings.navigatorPresetId **写成黑猫**：settings 整行上云，有那个人格的设备一拉取也被换成黑猫。
// 现在设置不动，只在内存里记一笔「这台设备上它缺着」，解析时回落黑猫（resolveNavigatorPreset 本来就会）；
// 归属类的读点（记忆归谁、分诊的口吻）用 effectivePresetId，跟实际在说话的那个对上。
const missingThisRun = new Set<string>();
export function markPresetMissing(presetId: string, missing: boolean): void {
  if (missing) missingThisRun.add(presetId); else missingThisRun.delete(presetId);
}
/** 实际在说话的人格 id：设置里那个在本机确认缺失 → 黑猫；否则就是设置里那个（缺省黑猫） */
export function effectivePresetId(presetId: string | undefined): string {
  if (!presetId) return BUILTIN_NAVIGATOR_PRESETS[0].id;
  return missingThisRun.has(presetId) ? BUILTIN_NAVIGATOR_PRESETS[0].id : presetId;
}

/** 全量人格列表（内置被影子行覆盖后去重 + 纯自定义），供列表 UI 使用 */
export function mergedNavigatorPresets(customPresets: NavigatorPreset[]): NavigatorPreset[] {
  const builtinIds = new Set(BUILTIN_NAVIGATOR_PRESETS.map((b) => b.id));
  const builtins = BUILTIN_NAVIGATOR_PRESETS.map((b) => inPackWords(customPresets.find((c) => c.id === b.id) ?? b));
  const pure = customPresets.filter((c) => !builtinIds.has(c.id));
  return [...builtins, ...pure];
}
