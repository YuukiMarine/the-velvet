/**
 * 主题包换了品牌词之后，让 AI 也跟着叫新名字。
 *
 * 提示词本身不让主题包改：助手手里有工具，整段放开等于让一个外来文件指挥它。
 * 所以只在发出去的那一刻补一句「哪个叫哪个」，词是校验过的短名字（i18n/core.ts 的 plainName）。
 * 补在最后一条 system 上：助手的前缀（人格 + 规范 + 历史）一个字不动，服务商那边的前缀缓存不受影响。
 */
import { renamedTerms } from '@/i18n/core';
import type { AIMessage } from '@/utils/aiClient';

const textOf = (m: AIMessage): string =>
  typeof m.content === 'string' ? m.content : m.content.map((p) => (p.type === 'text' ? p.text : '')).join('\n');

/** 只列这次真的提到的词；一个都没提到就原样返回，不多花一个 token */
export const namesLine = (pairs: Array<[string, string]>, said: string): string => {
  const used = pairs.filter(([from]) => said.includes(from));
  if (!used.length) return '';
  return `【叫法】这个 App 里有些东西换了名字：${used.map(([from, to]) => `「${from}」现在叫「${to}」`).join('，')}。`
    + '说到它们时一律用新名字；平常用词和用户自己写的原话照旧，也不用提换过名字这件事。';
};

export const withNames = (messages: AIMessage[]): AIMessage[] => {
  const pairs = renamedTerms();
  if (!pairs.length) return messages;
  let at = messages.length - 1;
  while (at >= 0 && (messages[at].role !== 'system' || typeof messages[at].content !== 'string')) at--;
  if (at < 0) return messages;
  const line = namesLine(pairs, messages.map(textOf).join('\n'));
  return line ? messages.map((m, i) => (i === at ? { ...m, content: `${m.content as string}\n\n${line}` } : m)) : messages;
};
