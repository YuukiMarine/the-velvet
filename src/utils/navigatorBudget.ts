/**
 * navigatorBudget.ts — 预算提醒的接线（第 38 批 t，样稿 D1）：现在该不该说、说过了记一笔、用当前人格的口吻怎么说。
 * 判断规则和模板在 utils/ledgerAlerts（纯函数）；这里只负责取数、记账、请 AI 把同样几个数说成人话。
 */
import { db } from '@/db';
import { toLocalDateKey, useAppStore } from '@/store';
import { chatComplete, getAssistantAIConfig } from '@/utils/aiClient';
import {
  alertFacts, alertPrefsOf, alertStillTrue, alertTemplate, alertTextOk, dueAlert, markRaised,
  type AlertKind, type AlertState, type BudgetAlertDraft,
} from '@/utils/ledgerAlerts';
import { budgetPulse } from '@/utils/ledgerBudget';
import { recordsLevelOf } from '@/utils/navigatorBriefing';
import { anchorLine, anchorOf } from '@/utils/navigatorPersona';
import { personaWithExamples } from '@/constants/navigatorPresets';
import type { NavigatorPreset, Settings } from '@/types';

const stateNow = async (): Promise<AlertState> => {
  const row = await db.ledgerMeta.get('alerts');
  return row?.id === 'alerts' ? { lastDay: row.lastDay, raised: row.raised ?? [] } : { raised: [] };
};

/** 这一期的预算脉搏；没设预算为 null */
async function pulseOn(today: string) {
  if (!useAppStore.getState().ledgerLoaded) await useAppStore.getState().loadLedger();
  const s = useAppStore.getState();
  const period = s.getLedgerPeriod(today);
  const limit = s.getBudget(period.key)?.monthlyLimit ?? 0;
  return limit > 0 ? { period, pulse: budgetPulse(s.ledgerEntries, period, limit, today) } : null;
}

/** 到 when 那天该说哪一件；没有为 null */
export async function budgetAlertDue(when: Date = new Date()): Promise<BudgetAlertDraft | null> {
  const prefs = alertPrefsOf(useAppStore.getState().settings);
  if (!prefs.on) return null;
  const today = toLocalDateKey(when);
  const now = await pulseOn(today);
  return now ? dueAlert({ ...now, prefs, state: await stateNow(), today }) : null;
}

/** 从通知点进来：那件事还成立就说，数用现在的 */
export async function budgetAlertAgain(why: AlertKind): Promise<BudgetAlertDraft | null> {
  if (!alertPrefsOf(useAppStore.getState().settings).on) return null;
  const now = await pulseOn(toLocalDateKey());
  return now ? alertStillTrue(why, now.period, now.pulse) : null;
}

/** 说过了：今天不再说，这一期同一件事也不再说 */
export async function noteBudgetAlert(d: BudgetAlertDraft, day: string = toLocalDateKey()): Promise<void> {
  await db.ledgerMeta.put({ id: 'alerts', ...markRaised(await stateNow(), d, day) });
}

/** 「也发通知」开着没有（要系统提醒的总开关也开着；和「助手找你」那个开关互不相干） */
export const budgetPushOn = (s: Settings): boolean => {
  const p = alertPrefsOf(s);
  return !!s.notificationsEnabled && p.on && p.push;
};

const TELL_MS = 8000;

/** 这件事怎么说：一两句，每句一泡。AI 只拿到那几个数；说错数、超时、没 Key，或者没让助手看记录，就用模板 */
export async function budgetAlertLines(d: BudgetAlertDraft, preset: NavigatorPreset, signal?: AbortSignal): Promise<string[]> {
  const fallback = alertTemplate(d, preset.id);
  const { settings } = useAppStore.getState();
  const cfg = recordsLevelOf(settings) === 'off' ? null : getAssistantAIConfig(settings);
  if (!cfg) return fallback;
  try {
    const raw = await chatComplete(cfg, [
      { role: 'system', content: `${personaWithExamples(preset)}\n${anchorLine(anchorOf(preset))}` },
      {
        role: 'user',
        content: `你记着对方的预算，现在要主动跟他说一声。事实（**数字只能照抄这里的，别自己算、别改**）：\n${alertFacts(d).map(x => `- ${x}`).join('\n')}\n`
          + '用你自己的口吻说一到两句，一句一行：先说现状，再说照这样会怎样，或者问一句要不要看看钱花在哪了。说事实，不说教、不吓人、不催、不列清单，不用表情符号，不要加引号。只输出这一两句。',
      },
    ], { temperature: 0.8, maxTokens: 200, instant: true, timeoutMs: TELL_MS, signal, purpose: 'budget-alert' });
    const lines = raw.replace(/```[a-z]*/gi, '').split(/\n+/).map(x => x.trim().replace(/^["“「]|["”」]$/g, '').trim()).filter(Boolean).slice(0, 2);
    const text = lines.join('');
    return text.length >= 8 && text.length <= 140 && alertTextOk(text, d) ? lines : fallback;
  } catch {
    return fallback;
  }
}
