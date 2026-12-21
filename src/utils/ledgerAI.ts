/**
 * ledgerAI.ts — F5 心相记账「一句话 / 拍照」录入里**调模型**的那一半。
 *
 * 照搬 activityAI 范式：低温、严格 JSON、解析兜底。离线解析、把模型结果规整成一笔账都在 ledgerParse.ts（纯函数、有单测）。
 * 页面统一调 parseLedgerBatch（有 Key 走模型、失败或无 Key 退离线；离线再取不出金额返回空数组 → 转手动）。
 *
 * 账户列表**不发给模型**：模型只按句子 / 图上的原话写出账户名，本机再对到账户表上（记账的财务数据只留本机）。
 */
import type { LedgerAccount, Settings } from '@/types';
import { chatComplete, getAIConfig, getVisionAIConfig } from '@/utils/aiClient';
import { extractJSONArray, tryExtractJSON } from '@/utils/aiJson';
import { recognizeText } from '@/utils/ocr';
import { accountMentions } from '@/utils/ledgerAccounts';
import { extractDate, localTodayKey, normalizeAIResult, parseLedgerOfflineBatch, type LedgerParsed } from '@/utils/ledgerParse';
import { readShot, type ShotReading } from '@/utils/ledgerReceipt';

export type LedgerAIResult = LedgerParsed;

const FIELD_RULES = `- direction："expense" 花钱 / "income" 收入（工资、兼职、红包、利息、别人转给我的钱）/ "transfer" 自己的账户之间挪钱（转账、提现、取现、还信用卡 / 花呗、给自己的卡充值）。付给别人的钱（转账给房东、发红包）是 expense，不是 transfer
- amount：金额数字（元，正数，识别不出给 0）
- 若 expense：type ∈ food 餐饮 / transport 交通 / shopping 购物 / fun 娱乐 / home 居住 / study 学习 / other 其它（拿不准用 other）；这笔是退款 / 报销（钱退回来了）就加 "refund": true——退款不算 income
- 若 income：incomeType ∈ labor（工资 / 兼职 / 劳务 / 奖金）/ other
- note：≤12 字中文摘要（不含金额、日期、账户）`;

const OUTPUT_RULE = `**只输出严格合法 JSON 数组**，不要代码块、不要多余文字：
[{"direction":"expense","amount":0,"type":"food","incomeType":null,"refund":false,"note":"","channel":"","toChannel":"","date":""}]`;

const SYSTEM_PROMPT_BATCH = `你是一个记账助手。用户一句话报一笔或多笔（如"早餐15 地铁4 午饭30""昨天招行卡买书59""还信用卡3000"）。
把每一笔解析成数组里的一个对象：
${FIELD_RULES}
- channel：句子里说了用哪个账户 / 卡 / 钱包（如"招行卡""微信""尾号1234"）就照原话写，没说写 ""。transfer 时 channel 是转出账户，另用 toChannel 写转入账户（还信用卡时 toChannel 就是那张信用卡）
- date：句子里说了哪天（昨天、上周五、12月3日）就换算成 "YYYY-MM-DD"，没说写 ""

${OUTPUT_RULE}`;

/** 小票的字段（助手里发小票照片用的是同一份说法，见 navigatorRegistry） */
export const RECEIPT_RULES = `- merchant：商家名（≤12 字，认不出写 ""）
- date：票上印的交易日期 "YYYY-MM-DD"，没有写 ""；time："HH:MM"，没有写 ""
- channel：付款方式照原样写（如"招商银行信用卡(5678)""零钱""花呗"），没有写 ""
- type：整单算哪一类（同下面的 type）
- items：逐项列商品，每项 {"name":"≤10 字","amount":这一项的总价（单价 × 数量，票面价，不减优惠）,"type":"…"}；type ∈ food 吃的喝的 / transport 交通 / shopping 日用百货、衣服、数码 / fun 娱乐 / home 居住 / study 学习 / other 其它。小计、合计、税、找零都不是商品，不要列进来；看不清明细就给 []
- discount：优惠 / 满减 / 券合计（正数），没有写 0
- paid：**实付金额**（优惠之后真正付掉的钱），读不出写 0`;

const SYSTEM_PROMPT_SHOT = `你是一个记账助手。用户拍了一张小票 / 账单 / 支付截图，读图后只输出一个严格合法的 JSON 对象，不要代码块、不要多余文字。

一、**一次消费**（购物小票、餐厅结账单、付款成功页）：
{"kind":"receipt","merchant":"","type":"food","date":"","time":"","channel":"","items":[{"name":"","amount":0,"type":"food"}],"discount":0,"paid":0}
${RECEIPT_RULES}

二、**好几笔互不相干的账**（账单列表截图），或者是收款 / 转账 / 还款 / 退款：
{"kind":"list","entries":[{"direction":"expense","amount":0,"type":"food","incomeType":null,"refund":false,"note":"","channel":"","toChannel":"","date":""}]}
${FIELD_RULES}
- channel：图上写了付款方式就照原样写，没有写 ""。transfer 时 channel 是转出账户，另用 toChannel 写转入账户；图上看不出是转到自己的账户就用 expense
- date：图上印了交易日期就写 "YYYY-MM-DD"，没有写 ""

读不出金额就输出 {"kind":"list","entries":[]}。`;

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const todayLine = (todayKey: string): string => {
  const [y, m, d] = todayKey.split('-').map(Number);
  return `今天是 ${todayKey}（${WEEKDAYS[new Date(y, m - 1, d).getDay()]}）。`;
};

/**
 * 模型的数组 → 一笔笔账。模型没管的两样，用整句在本机补：
 *   · 一笔都没带日期，而句子里说了（「昨天…」）→ 都用那天；
 *   · 收支里一笔都没带账户，而句子里正好提到一个 → 都用它。
 */
function finishAI(arr: Array<Record<string, unknown>>, text: string, accounts: readonly LedgerAccount[], todayKey: string): LedgerParsed[] {
  const results = arr.map(o => normalizeAIResult(o, accounts, todayKey, arr.length === 1 ? text : '')).filter(r => r.amount > 0);
  if (!results.length || !text) return results;
  if (results.every(r => !r.date)) {
    const date = extractDate(text, todayKey).date;
    if (date) for (const r of results) r.date = date;
  }
  const flows = results.filter(r => r.direction !== 'transfer');
  if (flows.length && flows.every(r => !r.channel)) {
    const ms = accountMentions(text, accounts);
    if (ms.length === 1) for (const r of flows) r.channel = ms[0].name;
  }
  return results;
}

/**
 * 一句话解析成若干笔：有 Key → 模型出数组（能处理各种说法）；否则 / 失败 → 本机切分逐段解析。
 * 返回有效（amount>0）的条目，可能 0 条、1 条或多条；页面据长度决定单笔卡 / 批量卡。
 */
export async function parseLedgerBatch(
  text: string,
  settings: Settings,
  accounts: readonly LedgerAccount[] = [],
  signal?: AbortSignal,
): Promise<LedgerParsed[]> {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const todayKey = localTodayKey();

  const cfg = getAIConfig(settings);
  if (cfg) {
    try {
      // 瞬发：用户输完一句就在等这笔账落下来（关思考）
      const raw = await chatComplete(cfg, [
        { role: 'system', content: SYSTEM_PROMPT_BATCH },
        { role: 'user', content: `${todayLine(todayKey)}\n用户输入：${trimmed}\n\n请输出 JSON 数组。` },
      ], { temperature: 0.2, maxTokens: 900, signal, instant: true });
      const results = finishAI(extractJSONArray(raw), trimmed, accounts, todayKey);
      if (results.length) return results;
    } catch {
      /* 退离线切分 */
    }
  }
  return parseLedgerOfflineBatch(trimmed, accounts, todayKey);
}

// ── 拍照记账（FS3.2 三级降级链）─────────────────────────────────────────────

/** 拍照记账的结果：读到了什么 + 走了哪条路（UI 据此说人话） */
export interface LedgerShotOutcome extends ShotReading {
  /** vision=视觉模型读图 / ocr=本机离线取字后再解析 / none=两条路都不通 */
  via: 'vision' | 'ocr' | 'none';
  /** OCR 路径下识别到的原文（供用户核对/手改） */
  ocrText?: string;
}

/** 模型的回答 → 对象或数组（有的模型不听话，直接给一个数组） */
function parseShotReply(raw: string): Parameters<typeof readShot>[0] {
  const firstArray = raw.indexOf('[');
  const firstObject = raw.indexOf('{');
  if (firstArray >= 0 && (firstObject < 0 || firstArray < firstObject)) return { list: extractJSONArray(raw) };
  return { object: tryExtractJSON(raw) };
}

/**
 * 从一张图解析账目。三级降级（PRD FS3.2）：
 *   ① 配了视觉档 → 图直接喂模型，效果最好；小票按「逐项 + 优惠 + 实付」读（第 38 批 s）；
 *   ② 否则本机有离线 OCR（原生 ML Kit / Vision）→ 取字后交给现有文字链路；
 *   ③ 都没有 → via='none'，页面提示手输。
 * 图片只在这两条路里流动：视觉档发给用户自己配的服务商，OCR 全程不出设备。
 */
export async function parseLedgerShot(
  dataUrl: string,
  settings: Settings,
  accounts: readonly LedgerAccount[] = [],
  signal?: AbortSignal,
): Promise<LedgerShotOutcome> {
  const todayKey = localTodayKey();
  // ① 视觉档
  const vcfg = getVisionAIConfig(settings);
  if (vcfg) {
    try {
      const raw = await chatComplete(vcfg, [
        { role: 'system', content: SYSTEM_PROMPT_SHOT },
        {
          role: 'user',
          content: [
            { type: 'text', text: `${todayLine(todayKey)}这是我的消费凭证，请按要求输出 JSON。` },
            { type: 'image_url', image_url: { url: dataUrl } },
          ],
        },
        // 一张超市长票三四十项：给够长度，免得明细写到一半被截断
      ], { temperature: 0.1, maxTokens: 2400, signal });
      const read = readShot(parseShotReply(raw), accounts, todayKey);
      if (read.receipt || read.entries.length) return { ...read, via: 'vision' };
    } catch {
      /* 视觉失败 → 继续往下降级 */
    }
  }

  // ② 本机离线 OCR → 复用文字链路（OCR 出来的是一坨小票文本，交给批量解析更合适）
  const text = await recognizeText(dataUrl);
  if (text) {
    const entries = await parseLedgerBatch(text, settings, accounts, signal);
    return { entries: entries.filter(r => r.amount > 0), via: 'ocr', ocrText: text };
  }

  return { entries: [], via: 'none' };
}
