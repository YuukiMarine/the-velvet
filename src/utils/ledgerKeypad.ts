/**
 * ledgerKeypad.ts — 记账数字键盘的算式（第 38 批 s），纯逻辑。
 *
 * 键盘上的内容是一串字：'35'、'28+7'、'100-35.5'。只有加和减，从左往右算；金额最多两位小数。
 * 界面上的减号写成「−」，存的时候一律用 '-'。
 * signed：对账时余额可以是 0 或负数（透支），开头能打一个负号；其余地方金额都是正的。
 */
import { roundMoney } from '@/utils/ledgerFormat';

export type KeypadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | '+' | '-' | 'back' | 'clear';

/** 一个数最多几位整数（九亿以内，够用；再长金额条也摆不下） */
export const TERM_INT_MAX = 9;
/** 一串算式最多几个数 */
export const TERMS_MAX = 8;

const isOp = (c: string) => c === '+' || c === '-';

/** 把一串算式切成 [数, 号, 数, 号, 数…]；最后一个数可能还没打完（空串或「12.」） */
function split(expr: string): { terms: string[]; ops: string[] } {
  const terms: string[] = [''];
  const ops: string[] = [];
  for (const c of expr) {
    if (isOp(c)) { ops.push(c); terms.push(''); } else terms[terms.length - 1] += c;
  }
  return { terms, ops };
}
const join = (terms: string[], ops: string[]) => terms.map((t, i) => (i === 0 ? t : ops[i - 1] + t)).join('');

/** 往一个数后面接一位；不合规矩（第三位小数、太长）就原样返回 */
function appendDigit(term: string, d: string): string {
  const dot = term.indexOf('.');
  if (dot >= 0) return term.length - dot - 1 >= 2 ? term : term + d;
  if (term === '0') return d; // 「0」后面直接打 5 = 5
  return term.length >= TERM_INT_MAX ? term : term + d;
}

/** 按下一个键之后的算式 */
export function pressKey(expr: string, key: KeypadKey, signed = false): string {
  if (key === 'clear') return '';
  if (key === 'back') return expr.slice(0, -1);
  const { terms, ops } = split(expr);
  const i = terms.length - 1;
  if (key === '+' || key === '-') {
    if (expr === '') return signed && key === '-' ? '-' : expr; // 金额没有负的，开头不接号
    if (expr === '-') return key === '-' ? expr : '';          // 只打了个负号又按加号：不要负号了
    if (terms[i] === '') return expr.slice(0, -1) + key;       // 刚按过号：换成新的这个
    if (terms.length >= TERMS_MAX) return expr;
    terms[i] = terms[i].replace(/\.$/, '');                    // 「12.」接号 = 「12」接号
    return join(terms, ops) + key;
  }
  if (key === '.') {
    if (terms[i].includes('.')) return expr;
    terms[i] = terms[i] === '' ? '0.' : `${terms[i]}.`;
  } else {
    terms[i] = appendDigit(terms[i], key);
  }
  return join(terms, ops);
}

/** 还是一道没算完的式子（按「完成」前要先算出来）。「35+」这种只多了个号的也算 */
export const isPending = (expr: string): boolean => /[+-]/.test(expr.slice(1));

/** 算出来是多少；空的 / 没有数是 0。结果可能是 0 或负数（5−8），由界面拦 */
export function evalExpr(expr: string): number {
  const { terms, ops } = split(expr);
  let sum = Number(terms[0]) || 0;
  for (let i = 1; i < terms.length; i++) {
    const n = Number(terms[i]) || 0;
    sum += ops[i - 1] === '-' ? -n : n;
  }
  return roundMoney(sum);
}

/** 数 → 键盘里的写法：整数不带小数，小数去掉末尾的 0；不是正数就空着（signed 时 0 和负数照写） */
export function toExpr(n: number, signed = false): string {
  const v = roundMoney(n);
  if (signed ? !Number.isFinite(v) : !(v > 0)) return '';
  return Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, '');
}

/** 按了「=」：算成一个数。算出来不是正数就返回 null（界面提示，式子留着） */
export function settleExpr(expr: string, signed = false): string | null {
  const v = evalExpr(expr);
  return signed || v > 0 ? toExpr(v, signed) : null;
}

/** 输入框里直接打字 / 粘贴进来的一段 → 合规矩的算式（「￥1,234.50」「28＋7」「十二」→ 1234.5 / 28+7 / 空） */
export function parseExpr(raw: string, signed = false): string {
  const s = String(raw ?? '')
    .replace(/[＋]/g, '+').replace(/[－−–—]/g, '-')
    .replace(/[。．]/g, '.')
    // 千分位的逗号直接去掉；「12,5」这种把逗号当小数点的键盘（欧洲区域）还认成小数
    .replace(/[,，](?=\d{3}(?:\D|$))/g, '')
    .replace(/[,，、]/g, '.');
  let out = '';
  for (const c of s) if (/[\d.+-]/.test(c)) out = pressKey(out, c as KeypadKey, signed);
  return out;
}

const groupInt = (t: string) => t.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
/** 显示用：每个数加千分位，减号写成「−」 */
export function exprText(expr: string): string {
  const { terms, ops } = split(expr);
  return terms.map((t, i) => {
    const dot = t.indexOf('.');
    const shown = dot >= 0 ? groupInt(t.slice(0, dot)) + t.slice(dot) : groupInt(t);
    return (i === 0 ? '' : ops[i - 1] === '-' ? '−' : '+') + shown;
  }).join('');
}

/** 算式上方的小字预览（「= 35」）：至少两个数、最后一个数打了才有 */
export function exprPreview(expr: string): number | null {
  const { terms } = split(expr);
  return terms.length >= (terms[0] === '' ? 3 : 2) && terms[terms.length - 1] !== '' ? evalExpr(expr) : null;
}
