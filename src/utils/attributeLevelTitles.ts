import type { AttributeId, AttributeLevelTitles, AttributeNames, Settings } from '@/types';
import { chatComplete, getAIConfig } from '@/utils/aiClient';
import { tryExtractJSON } from '@/utils/aiJson';
import { copyTable, copyText } from '@/i18n/core';

export const ATTRIBUTE_IDS: AttributeId[] = ['knowledge', 'guts', 'dexterity', 'kindness', 'charm'];

export const DEFAULT_ATTRIBUTE_LEVEL_TITLES: AttributeLevelTitles = copyTable({
  knowledge: ['蒙昧初开', '略有所知', '渐入学理', '博闻强识', '真知灼见', '洞察万象', '智识如海', '通晓万法', '星海智者', '全知之眼'],
  guts: ['畏首畏尾', '勉强应战', '临危不乱', '勇往直前', '无畏之心', '铁胆英魂', '逆境不折', '破局之勇', '王道胆魄', '无惧无畏'],
  dexterity: ['手忙脚乱', '稍具准头', '心手相应', '巧思灵动', '精准无误', '妙手天成', '神乎其技', '千变万化', '匠心巅峰', '天工之手'],
  kindness: ['冷眼旁观', '懂得体谅', '温言相待', '暖意渐深', '慈心如灯', '守护之心', '春风化雨', '万物可亲', '圣者慈悲', '普照群心'],
  charm: ['平平无奇', '略有好感', '引人注目', '风度初成', '光彩照人', '迷人气场', '众望所归', '万众倾心', '星辰魅影', '王者风华'],
});

/** 等级比称号多时接着用的；最后一句兜底 */
const GENERIC_EXTRA_TITLES = copyTable(['无名新星', '锋芒初现', '高阶觉醒', '极境将至', '命运之冠']);
const LAST_TITLE = copyTable('终极之境');

/**
 * 满级后的精通称号（第 6 轮）：每颗星一句，★6 起沿用最后一句再带星数。
 * 不走 AI、不随用户改名——它是满级之后的读数，不是等级本身。
 */
export const MASTERY_TITLES: Record<AttributeId, string[]> = copyTable({
  knowledge: ['学海无涯', '穷理尽性', '博古通今', '智照寰宇', '万象归一'],
  guts: ['百战不殆', '虽千万人', '孤军亦进', '天不能拘', '无畏之极'],
  dexterity: ['游刃有余', '出神入化', '巧夺天工', '万物皆器', '心手合一'],
  kindness: ['润物无声', '海纳百川', '慈悲为怀', '光照四方', '万心归暖'],
  charm: ['光芒万丈', '倾城之姿', '众星拱月', '风华绝代', '万世流芳'],
});

const BUILT_IN = new Set([...Object.values(DEFAULT_ATTRIBUTE_LEVEL_TITLES).flat(), ...GENERIC_EXTRA_TITLES, LAST_TITLE, ...Object.values(MASTERY_TITLES).flat()]);
/** 给人看的称号：自带的跟着主题包走，用户（或 AI）起的照原样。存库和发给别人的一直是原来那几个字，别人的名片到了这边也从这里过 */
export const titleShown = (title: string): string => {
  const [word, star] = title.split(' ★');
  return BUILT_IN.has(word) ? `${copyText(word)}${star ? ` ★${star}` : ''}` : title;
};

/** 精通 ★stars 的称号；stars ≤ 0 时回落到 Lv.10 的等级称号（由调用方决定要不要显示） */
export const getMasteryTitle = (attributeId: AttributeId, stars: number): string => titleShown(rawMasteryTitle(attributeId, stars));
export function rawMasteryTitle(attributeId: AttributeId, stars: number): string {
  const list = MASTERY_TITLES[attributeId] ?? MASTERY_TITLES.knowledge;
  if (stars <= 0) return list[0];
  if (stars <= list.length) return list[stars - 1];
  return `${list[list.length - 1]} ★${stars}`;
}

const LEVEL_TITLE_SYSTEM_PROMPT = [
  '你是一个沉浸式成长系统的称号设计器。',
  '任务：为用户自定义的五维人格属性生成每一级的四字中文等级称号。',
  '要求：',
  '1. 每个称号必须严格四个中文字符，不要标点、空格、数字、英文。',
  '2. 等级越高越强，从普通、笨拙、未觉醒，逐渐到稀有、传奇、近乎神话。',
  '3. 五个维度要贴合各自含义，避免同质化，不要每个属性都套同一组词。',
  '4. 保留 Persona 式的戏剧感，但不要直接引用受版权保护的原作称号。',
  '5. 只输出 JSON，不要 Markdown，不要解释。',
].join('\n');

export function normalizeAttributeLevelTitles(
  input: Partial<Record<AttributeId, string[]>> | undefined,
  maxLevel: number,
): AttributeLevelTitles {
  const levelCount = clampLevelCount(maxLevel);
  const normalized = {} as AttributeLevelTitles;
  for (const id of ATTRIBUTE_IDS) {
    normalized[id] = Array.from({ length: levelCount }, (_, index) => {
      const fallback = fallbackTitle(id, index);
      return normalizeTitle(input?.[id]?.[index], fallback);
    });
  }
  return normalized;
}

export const getAttributeLevelTitle = (...of: Parameters<typeof rawLevelTitle>): string => titleShown(rawLevelTitle(...of));
export function rawLevelTitle(
  titles: Partial<Record<AttributeId, string[]>> | undefined,
  attributeId: AttributeId,
  level: number,
): string {
  const index = Math.max(0, Math.floor(level || 1) - 1);
  return normalizeTitle(titles?.[attributeId]?.[index], fallbackTitle(attributeId, index));
}

export function patchAttributeLevelTitle(
  titles: Partial<Record<AttributeId, string[]>> | undefined,
  attributeId: AttributeId,
  levelIndex: number,
  value: string,
  maxLevel: number,
): AttributeLevelTitles {
  const normalized = normalizeAttributeLevelTitles(titles, maxLevel);
  normalized[attributeId] = [...normalized[attributeId]];
  normalized[attributeId][levelIndex] = normalizeTitle(value, fallbackTitle(attributeId, levelIndex));
  return normalized;
}

// @copy
export async function generateAttributeLevelTitles(
  settings: Settings,
  maxLevel: number,
  signal?: AbortSignal,
): Promise<AttributeLevelTitles> {
  const cfg = getAIConfig(settings);
  if (!cfg) {
    throw new Error('请先在「设置 → AI 服务」里填写 API Key，再刷新等级称号');
  }
  const levelCount = clampLevelCount(maxLevel);
  const raw = await chatComplete(cfg, [
    { role: 'system', content: LEVEL_TITLE_SYSTEM_PROMPT },
    { role: 'user', content: buildLevelTitlePrompt(settings.attributeNames, levelCount) },
  ], { temperature: 0.85, maxTokens: 900, signal, instant: true }); // 瞬发：设置页里点一下就等着

  const parsed = parseTitleJson(raw);
  if (!hasAnyTitle(parsed)) {
    throw new Error('AI 返回的等级称号格式不可用，请重试');
  }
  return normalizeAttributeLevelTitles(parsed, levelCount);
}

function buildLevelTitlePrompt(attributeNames: AttributeNames, levelCount: number): string {
  const names = ATTRIBUTE_IDS.map(id => `${id}: ${attributeNames[id] || id}`).join('\n');
  return [
    `需要生成的最高等级：Lv.${levelCount}`,
    '五维属性如下：',
    names,
    '',
    '请输出如下 JSON 结构：',
    '{"knowledge":["四字称号", "..."],"guts":[],"dexterity":[],"kindness":[],"charm":[]}',
    `每个数组必须正好 ${levelCount} 项。`,
  ].join('\n');
}

function parseTitleJson(raw: string): Partial<Record<AttributeId, string[]>> {
  const parsed = tryExtractJSON(raw);
  if (!parsed) return {};
  {
    const root = ('titles' in parsed && parsed.titles && typeof parsed.titles === 'object')
      ? parsed.titles
      : parsed;
    const result: Partial<Record<AttributeId, string[]>> = {};
    for (const id of ATTRIBUTE_IDS) {
      const value = (root as Record<string, unknown>)[id];
      if (Array.isArray(value)) {
        result[id] = value.filter((item): item is string => typeof item === 'string');
      }
    }
    return result;
  }
}

function hasAnyTitle(value: Partial<Record<AttributeId, string[]>>): boolean {
  return ATTRIBUTE_IDS.some(id => (value[id] ?? []).some(item => normalizeTitle(item, '') !== ''));
}

function normalizeTitle(value: string | undefined, fallback: string): string {
  const cleaned = (value || '')
    .replace(/[\s:：,，.。;；"'“”‘’`~!！?？、|/\\()[\]{}<>《》【】]/g, '')
    .trim();
  const chars = Array.from(cleaned);
  if (chars.length >= 4) return chars.slice(0, 4).join('');
  if (chars.length > 0) return cleaned;
  return fallback;
}

function fallbackTitle(attributeId: AttributeId, index: number): string {
  return DEFAULT_ATTRIBUTE_LEVEL_TITLES[attributeId]?.[index]
    ?? GENERIC_EXTRA_TITLES[index - DEFAULT_ATTRIBUTE_LEVEL_TITLES[attributeId].length]
    ?? LAST_TITLE;
}

function clampLevelCount(maxLevel: number): number {
  return Math.max(1, Math.min(10, Math.floor(maxLevel || 5)));
}
