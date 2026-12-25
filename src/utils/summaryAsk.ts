/**
 * 看完信「接着问一句」（第 38 批 dd，从弹窗里搬出来）。
 *
 * 问出去以后，关掉弹窗、换一封看都不打断：答完记在**那一封**上——还没存的记进草稿，存过的记进归档。
 * 没接上的不算一次（以前断在半截的也占掉三次里的一次）。一回只问一句。
 */
import { create } from 'zustand';
import { useAppStore } from '@/store';
import type { PeriodSummary, PeriodSummaryFollowUp, Settings } from '@/types';
import { chatStream, type AIConfig } from '@/utils/aiClient';
import { effectiveModelName } from '@/utils/aiProviders';
import { SUMMARY_FOLLOWUP_LIMIT, SUMMARY_FOLLOWUP_MAX_TOKENS, SUMMARY_META_MARK, followUpsOf, parseSummaryResult, visibleSummaryText } from '@/utils/summaryAI';
import { attachDraftFollowUp, resolveKeyFor, useSummaryJobs } from '@/utils/summaryJobs';
import { formatApiError } from '@/utils/tarotAI';

/** busy：正在等回话；没接上时 q 还留着，输入框里能接着用 */
interface AskState { id: string | null; q: string; a: string; busy: boolean; error: string | null }
const IDLE: AskState = { id: null, q: '', a: '', busy: false, error: null };
export const useSummaryAsk = create<AskState>(() => IDLE);

type Msg = { role: 'system' | 'user' | 'assistant'; content: string };
export type AskLetter = Pick<PeriodSummary, 'id' | 'content' | 'followUp' | 'followUps' | 'reqContext'>;
/** 能问：还剩几次；不能：为什么 */
export type AskGate = { ok: true; left: number; cfg: AIConfig; messages: Msg[] } | { ok: false; why: string };

// @copy
export function askGate(s: AskLetter, settings: Settings): AskGate {
  const left = SUMMARY_FOLLOWUP_LIMIT - followUpsOf(s).length, rc = s.reqContext;
  if (left <= 0) return { ok: false, why: `${SUMMARY_FOLLOWUP_LIMIT} 次都问完了` };
  if (!rc?.messages?.length) return { ok: false, why: '这封信写得早，当时的内容没留下来，没法接着问' };
  // 深思熟虑档可能指向别家：用写这封信时那家的钥匙。存档里的模型名可能已经退役，换成继任者再问，不然 404
  const apiKey = resolveKeyFor(settings, rc.provider);
  if (!apiKey) return { ok: false, why: '写这封信的那家 AI 现在没有密钥，接不上' };
  return { ok: true, left, messages: rc.messages, cfg: { apiKey, baseUrl: rc.baseUrl, model: effectiveModelName(rc.model), provider: rc.provider } };
}

/** 答完记到那一封上：信可能刚从草稿存进归档，也可能已经被删了 */
async function keep(id: string, fu: PeriodSummaryFollowUp): Promise<void> {
  const { summaries, saveSummary } = useAppStore.getState(), kept = summaries.find(s => s.id === id);
  if (kept) await saveSummary({ ...kept, followUps: [...followUpsOf(kept), fu], followUp: undefined });
  else if (useSummaryJobs.getState().job?.draft?.id === id) attachDraftFollowUp(fu);
}

export async function askAboutLetter(s: AskLetter, text: string): Promise<boolean> {
  const question = text.trim(), gate = askGate(s, useAppStore.getState().settings);
  if (!question || !gate.ok || useSummaryAsk.getState().busy) return false;
  useSummaryAsk.setState({ id: s.id, q: question, a: '', busy: true, error: null });
  let answer = '';
  try {
    const messages: Msg[] = [
      ...gate.messages,
      { role: 'assistant', content: s.content },
      ...followUpsOf(s).flatMap((f): Msg[] => [{ role: 'user', content: f.question }, { role: 'assistant', content: f.answer }]),
      // 系统提示里的写法规则要求正文后带 META 行；追问不需要（就算照写了，下面也会剥掉）
      { role: 'user', content: `${question}\n\n（直接回答即可，不需要 ${SUMMARY_META_MARK} 那两行。）` },
    ];
    for await (const chunk of chatStream(gate.cfg, messages, { temperature: 0.7, maxTokens: SUMMARY_FOLLOWUP_MAX_TOKENS })) {
      answer += chunk;
      useSummaryAsk.setState({ a: visibleSummaryText(answer) });
    }
    const clean = parseSummaryResult(answer).content.trim();
    // @copy
    if (!clean) throw new Error('这一句没有回话，再问一次试试');
    await keep(s.id, { question, answer: clean, createdAt: new Date() });
    useSummaryAsk.setState(IDLE);
    return true;
  } catch (e) {
    useSummaryAsk.setState({ a: '', busy: false, error: formatApiError(e) });
    return false;
  }
}
