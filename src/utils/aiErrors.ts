/**
 * AI 调用失败的缘由。
 *
 * 判断一律看 code，不看 message：message 是给人看的，主题包能换掉里面的字，拿它认错误迟早会认不出来。
 */
import { copyText } from '@/i18n/core';

/** empty = 一个字都没回来；timeout = 等到头了还没动静；offline = 没连上，或者半路断了 */
export type AIErrorCode = 'empty' | 'timeout' | 'offline';

export class AIError extends Error {
  code: AIErrorCode;
  constructor(code: AIErrorCode, message: string) {
    super(message);
    this.name = 'AIError';
    this.code = code;
  }
}

/** 空响应：多半是这家不认 JSON 模式，调用方据此去掉 jsonMode 再试一次 */
export const isEmptyReply = (e: unknown): boolean => e instanceof AIError && e.code === 'empty';
export const isAITimeout = (e: unknown): boolean => e instanceof AIError && e.code === 'timeout';

/** 没连上。浏览器只给一句英文（Failed to fetch），那句记进诊断；给人看的是这句 @copy */
export const offlineError = (): AIError => new AIError('offline', typeof navigator !== 'undefined' && navigator.onLine === false
  ? '网络断开了：连上网后再试一次。'
  : '连不上 AI 服务：网络断了或不稳定，稍后再试一次。网页版用中转站时，也可能是它没开放跨域访问（CORS）。');

/** 报错里带没带某一句固定的提示：原句和换过字的那句都认 */
export const saysHint = (e: unknown, hint: string): boolean =>
  e instanceof Error && (e.message.includes(hint) || e.message.includes(copyText(hint)));
