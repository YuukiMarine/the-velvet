/**
 * 助手气泡切分引擎（第 38 批从 navigatorIntent 拆出来重写）。
 *
 * 纯函数：不碰 store / 网络 / DOM，单测见 tests/unit/navigatorBubbles.test.ts。
 * 兼容性纪律：不用后行断言、不用 \p{…}（老 iOS WebView 的正则引擎不认，整个模块会解析失败）。
 *
 * ── 拟真模式（按句切泡）的规则表 ──
 *
 * 一、断点（用户定稿的老规矩，没动）
 *   · 句号「。」、句末的英文句点「.」、换行、双破折号「——」→ 删掉标点，断泡
 *   · 问号 / 叹号 / 分号（中英）、省略号 → 留着标点，断泡
 *   · 逗号、顿号、冒号 → 不断
 *
 * 二、句末标点是「一簇」，不是一个一个的（第 38 批）
 *   · 连着的句末标点整簇留在同一泡：「！！！」「？！」「……！」「!?」「。。。」「...」
 *   · 簇后面紧跟的波浪号也跟着走：「好耶！～」
 *   · 单个句号夹在簇里照删：「他居然答应了。……」→「他居然答应了……」
 *   · 收尾的引号 / 括号 / 书名号跟着前一句走，不会被甩到下一泡开头：「……快跑！”」
 *     这时句号是引文里的，留着不删：「……最后一句。”」
 *   · 句末标点后面紧跟的 emoji 留在这一泡：「太棒了！🎉」（「空格 + emoji + 正文」才算下一句的句首）
 *
 * 三、引号是一个整体（第 38 批）
 *   · “” ‘’ 「」 『』 《》 〈〉 【】 〔〕 [] 和成对的直引号 "…"：整组 ≤ 80 字、不跨行 → 组内一律不断
 *     「他说：“快跑！别回头！”」「“！！！”」「【重要！】」都是完整的一泡
 *   · 冒号领起的引语（「他说：“……！”」）以句末标点收尾 → 引语说完这句话就完了，在右引号后面断
 *   · 引语在前、说明在后（「“快跑！”他喊道。」）或夹在句中（「对自己说“我可以的！”然后深呼吸」）→ 不断，接着往下
 *   · 两段引语挨着（「“太好了！”“是啊！”」）→ 中间断
 *   · 超长 / 没合上 / 跨行的引号 → 里面照常按句断，右引号按第二条跟着最后一句走
 *
 * 四、括号（第 13 轮、第 33 批的规矩，没动）
 *   · 颜文字「(；´Д｀)」「ヽ(✿ﾟ▽ﾟ)ノ」：整组独立成泡，紧贴的「手」跟着走
 *   · 文字括注「（周三）」「（笑）」：句中的留在句里；句首的（动作描写）单独一泡
 *
 * 五、不是句末的标点不断（第 38 批补）
 *   · 小数 / 版本号「3.14」「v2.8.5」、词内点「config.json」（老规矩）
 *   · 网址整段照抄：「https://a.com/x?b=1&c=2」里的 ? . ! 都不断
 *   · 列表编号：「1. 早睡」「2) 早起」「（3）喝水」的编号不单独成泡
 *   · 路径里的「../」、颜文字「:(」「;)」
 *
 * seps 与 bubbles 一一对应：断泡时删掉的原文（句号 / 双破折号 / 换行 / 空白），拼回历史时按它接
 * （第 33 批：以前一律换行拼，模型以为自己断了行）。
 * rest 保存跨 chunk 还定不下来的半句；isFinal 时全量清空。重扫是幂等的——同一段文本无论怎么分块喂进来，切出的泡都一样。
 */

/** 切泡结果：bubbles 与 seps 一一对应；rest = 还没法定夺、留到下一块再扫的半句 */
export interface SpliceResult { bubbles: string[]; rest: string; seps: string[] }

// ── 括号组 / 颜文字（第 13 轮、第 33 批；逻辑原样搬过来）──

/** 括号：中英文可以混着配对（颜文字常见「(╯°□°）」） */
const PAREN_OPEN = '(（';
const PAREN_CLOSE = ')）';
/** 括号组最长多少字还当它是「一个颜文字 / 一句括注」：再长、没合上或跨了行，就按普通文本断句 */
const PAREN_GROUP_MAX = 30;
/**
 * 颜文字的「手」：括号外紧贴着的符号——ヽ(✿ﾟ▽ﾟ)ノ、Σ(っ °Д °;)っ、(╯°□°）╯︵ ┻━┻、＼(^o^)／、ლ(╹◡╹ლ)。
 * 只认符号区（箭头 / 数学 / 制表 / 几何 / 杂项符号 / 装饰符号）、组合附加符和一小撮常见的手部字符；
 * 汉字、普通假名、字母数字、空白、句读一律不算——宁可漏认，也别把正文吸进颜文字。
 * 不用 \p{…}：老 WebView 的正则引擎不认，整个模块会解析失败（同下面「不用后行断言」的顾虑）。
 */
// eslint-disable-next-line no-misleading-character-class -- 组合附加符号（U+0300–036F）就是要单独当「手」认
const KAOMOJI_ARM = /[°´ʰ-˿̀-ͯ←-⏿─-➿ʔʕΣεσψωз٩۶୧୨งლᕕᕗᕤᕦ〃っづゝゞッノヽヾ︵＜＞＼ﾉ\\]/;
/**
 * 「软」手：括号前只在整泡就是它们时才吸进去（「好呀~(≧▽≦)」的 ~ 留给前句，「~(￣▽￣)~」「m(_ _)m」才算手）；
 * 括号后紧贴着就算，但字母后面不能再跟字母数字（「(笑)ok」的 o 是正文）。
 */
const KAOMOJI_SOFT_ARM = /[~～\/／_*oOwmdbqp]/;

/** cur 末尾有几个字符是颜文字左边的「手」，要跟着括号组走 */
function prefixArmLength(cur: string): number {
  let n = 0;
  while (n < 3 && n < cur.length && KAOMOJI_ARM.test(cur[cur.length - 1 - n])) n++;
  if (n > 0) return n;
  const t = cur.trim();
  if (t && t.length <= 3 && [...t].every((c) => KAOMOJI_ARM.test(c) || KAOMOJI_SOFT_ARM.test(c))) return cur.length;
  return 0;
}

/** 右括号后面紧贴着的「手」到哪儿为止（返回结束下标）；-1 = 扫到 buffer 末尾还定不下来，等下一块 */
function suffixArmEnd(buf: string, from: number, isFinal: boolean): number {
  let end = from;
  let k = from;
  let afterSpace = false;
  while (k < buf.length && k - from < 6) {
    const c = buf[k];
    if (KAOMOJI_ARM.test(c)) { k++; end = k; afterSpace = false; continue; }
    if (!afterSpace && KAOMOJI_SOFT_ARM.test(c)) {
      if (/[A-Za-z]/.test(c)) {
        const nx = buf[k + 1];
        if (nx === undefined) { if (!isFinal) return -1; }
        else if (/[A-Za-z0-9]/.test(nx)) break;
      }
      k++; end = k; continue;
    }
    // 手中间可以隔一个空格（「╯︵ ┻━┻」），但空格后面只认硬手；结尾的空格不算进来
    if (c === ' ' && end > from) { afterSpace = true; k++; continue; }
    break;
  }
  if (k >= buf.length && !isFinal && k - from < 6) return -1;
  return end;
}

type ParenScan = { kind: 'group'; close: number; end: number } | { kind: 'pending' } | { kind: 'open' };

/** 从左括号起找配对的右括号（可嵌套、中英混配）：配上了 → 整组（连同后面的手）；没配上 / 太长 / 跨行 → open；还没收到 → pending */
function scanParenGroup(buf: string, start: number, isFinal: boolean): ParenScan {
  let depth = 0;
  for (let k = start; k < buf.length; k++) {
    const c = buf[k];
    if (c === '\n' || k - start >= PAREN_GROUP_MAX) return { kind: 'open' };
    if (PAREN_OPEN.includes(c)) depth++;
    else if (PAREN_CLOSE.includes(c) && --depth === 0) {
      const end = suffixArmEnd(buf, k + 1, isFinal);
      return end < 0 ? { kind: 'pending' } : { kind: 'group', close: k, end };
    }
  }
  return isFinal ? { kind: 'open' } : { kind: 'pending' };
}

/** 断泡处记进 sep 的空白 */
const SEP_WS = /[ \t\r\n\u3000]/;
/** 文字括注里可以有的字：汉字、字母数字（含全角）、空格、普通标点、括号（嵌套括注） */
const ASIDE_CHARS = /^[\u3400-\u4dbf\u4e00-\u9fffA-Za-z0-9Ａ-Ｚａ-ｚ０-９\s，。、；：？！,.;:?!'"“”‘’「」『』《》（）()·%％+\-#&@]*$/;

/**
 * 括号里是文字括注还是颜文字（第 33 批 · b2）：只有汉字 / 字母 / 数字 / 空格 / 普通标点，并且有汉字、或有字母、
 * 或数字开头 = 文字括注（「（周三）」「（笑）」「(DeepSeek)」「(1)」）；带颜文字符号的、只有符号的都是颜文字。
 * 字母颜文字单列：三个字母、首尾同字母（QAQ / TAT / OwO / QwQ）。
 */
function isTextAside(inner: string): boolean {
  if (!ASIDE_CHARS.test(inner)) return false;
  const t = inner.trim();
  if (/^([A-Za-z])[A-Za-z]\1$/i.test(t)) return false;
  return /[\u3400-\u4dbf\u4e00-\u9fffA-Za-zＡ-Ｚａ-ｚ]/.test(t) || /^[0-9０-９]/.test(t);
}

// ── 引号组 ──

/** 引号 / 书名号 / 方括号：左右按下标一一对应（直引号 " 开闭同形，单独处理；直撇号 ' 是英文缩写的一部分，不当引号） */
const QUOTE_OPEN = '“‘「『《〈【〔［[';
const QUOTE_CLOSE = '”’」』》〉】〕］]';
/** 引号组最长多少字还整组留在一泡里（比括号宽：引的常常是一整句话，甚至是替用户拟好的一段回复） */
const QUOTE_GROUP_MAX = 80;
/** 引文以句末标点收尾（后面可以再跟嵌套的右引号 / 空格） */
const QUOTE_INNER_END = /[。！？!?…‼⁉.][”’」』》〉】〕］\]）)"\s]*$/;
/** 右引号后面跟着这些 = 句子还没完（「“快跑！”，他说」「“太棒了！”的时候」），不在引号后面断 */
const QUOTE_CONTINUES = '，、,；;：:的地得之”’」』》〉】〕］]）)';

type QuoteScan = { kind: 'group'; close: number } | { kind: 'pending' } | { kind: 'open' };

/** 从左引号起找配对的右引号（同类可嵌套）：配上了 → 整组；太长 / 跨行 / 到头没配上 → open；还没收到 → pending */
function scanQuoteGroup(buf: string, start: number, isFinal: boolean): QuoteScan {
  const open = buf[start];
  const idx = QUOTE_OPEN.indexOf(open);
  const close = idx >= 0 ? QUOTE_CLOSE[idx] : open; // 直引号开闭同形
  let depth = 0;
  for (let k = start + 1; k < buf.length; k++) {
    const c = buf[k];
    if (c === '\n' || k - start > QUOTE_GROUP_MAX + 1) return { kind: 'open' };
    if (c === close) {
      if (depth === 0) return { kind: 'group', close: k };
      depth--;
    } else if (c === open) depth++;
  }
  return isFinal ? { kind: 'open' } : { kind: 'pending' };
}

/** s 里不重叠地出现了几次 mark */
function countOf(s: string, mark: string): number {
  let n = 0;
  for (let k = s.indexOf(mark); k >= 0; k = s.indexOf(mark, k + mark.length)) n++;
  return n;
}

// ── 句末标点簇 ──

/** 留着断的句末标点（连着出现的算一簇，整簇留在同一泡） */
const STRONG_END = '！？!?…‼⁉';
/** 可能开启一簇句末标点的字符 */
const CLUSTER_START = `${STRONG_END}。.；;`;
/** 英文句点后面跟着这些（或文本就此结束）才算句号；紧跟字母数字的是词内点（config.json / 网址） */
const DOT_END = /[\s"'”』」）)\]】>》]/;
/** 列表编号：「1」「12」「a」「三」——后面跟「.」「)」或包在括号里时不单独成泡 */
const LIST_MARK = /^(?:\d{1,2}|[A-Za-z]|[一二三四五六七八九十]{1,3})$/;

/** ASCII 的 ? / ! 夹在一串不带空格的 ASCII 里（网址参数 a?b=1、没写协议头的链接）：不是句末 */
function inAsciiWord(buf: string, k: number): boolean {
  const prev = buf[k - 1] ?? '';
  const next = buf[k + 1] ?? '';
  return /[A-Za-z0-9\/=&%_.#+-]/.test(prev) && /[A-Za-z0-9=&%\/#_-]/.test(next);
}

// ── 网址 ──

/** buf[i] 起是不是一个网址的开头（http:// https:// www.），且不是某个英文词的中间 */
function urlStartsAt(buf: string, i: number): boolean {
  const c = buf[i];
  if (c !== 'h' && c !== 'H' && c !== 'w' && c !== 'W') return false;
  const prev = buf[i - 1];
  if (prev !== undefined && /[A-Za-z0-9]/.test(prev)) return false;
  return /^(?:https?:\/\/|www\.)/i.test(buf.slice(i, i + 8));
}

/** 网址到哪儿为止（空白 / 中文和全角标点 / 引号尖括号之前；结尾的句读不算网址的一部分）；-1 = 顶到 buffer 末尾，等下一块 */
function urlEnd(buf: string, i: number, isFinal: boolean): number {
  let k = i;
  while (k < buf.length) {
    const c = buf.charCodeAt(k);
    if (c <= 0x20 || c > 0x7e || c === 0x22 || c === 0x3c || c === 0x3e || c === 0x60) break;
    k++;
  }
  if (k >= buf.length && !isFinal) return -1;
  while (k > i && '.,;:!?)]}\'*'.includes(buf[k - 1])) k--;
  return k;
}

// ── emoji ──

/** buf[k] 起是不是一个 emoji 字符；是 → 返回它之后的下标，不是 → k。按码位区间认（不用 \p{…}） */
function emojiAt(buf: string, k: number): number {
  const c = buf.charCodeAt(k);
  // U+1F000–U+1FBFF（表情、符号、旗帜、肤色修饰）：高代理 D83C–D83E
  if (c >= 0xd83c && c <= 0xd83e) {
    const lo = buf.charCodeAt(k + 1);
    return lo >= 0xdc00 && lo <= 0xdfff ? k + 2 : k;
  }
  // 基本平面里的符号：杂项符号 / 装饰符号（☀ ✨ ❤ ♪ ★）、杂项技术符号（⌚ ⏰）、星星箭头（⭐）等
  if ((c >= 0x2600 && c <= 0x27bf) || (c >= 0x2b00 && c <= 0x2bff) || (c >= 0x2300 && c <= 0x23ff)
    || c === 0x3030 || c === 0x303d || c === 0x3297 || c === 0x3299) return k + 1;
  return k;
}

/** 从 from 起连着的一串 emoji（含变体选择符 / 零宽连接符 / 键帽）到哪儿为止；没有 → from */
function emojiRunEnd(buf: string, from: number): number {
  let k = from;
  for (;;) {
    const n = emojiAt(buf, k);
    if (n > k) { k = n; continue; }
    const c = buf.charCodeAt(k);
    if (k > from && (c === 0xfe0f || c === 0x200d || c === 0x20e3)) { k++; continue; }
    return k;
  }
}

/**
 * 模型偶尔会模仿历史标注、在回复开头自带一个 [HH:mm] 时间戳——那是给它看的注释，
 * 不是它该说的话，上屏前剥掉。
 */
const stripStamp = (s: string): string => s.replace(/^\[(?:昨天 |\d{1,2}月\d{1,2}日 )?\d{1,2}:\d{2}\]\s*/, '');

/**
 * 拟真切泡引擎：扫描流式 buffer，切出可即时发出的气泡。规则见文件头。
 */
export function spliceImmersive(buffer: string, isFinal: boolean): SpliceResult {
  const bubbles: string[] = [];
  const seps: string[] = [];
  let cur = '';
  const flush = (sep = '') => {
    const body = cur.trimEnd();
    const t = stripStamp(body.trim());
    if (t) { bubbles.push(t); seps.push(cur.slice(body.length) + sep); }
    else if (seps.length) seps[seps.length - 1] += cur + sep; // 「好的。↵」「(；´Д｀)。」：没有新泡，删掉的都记在前一泡后面
    cur = '';
  };
  /** 这一泡还定不下来：连同前面没断的半句原样留到下一块再判（前半句里没有断点，重扫是幂等的） */
  const pend = (i: number): SpliceResult => ({ bubbles, rest: cur + buffer.slice(i), seps });

  /**
   * 断点后可删的：空白、句号、英文句点、双破折号、落单的右括号 / 右引号 / 逗号顿号——都记进这一泡的 sep。
   * 连着两个以上的句号是省略号的写法（「。。。」「...」），不删，留给下一泡。
   * 一直到 buffer 末尾、流还没完 → null：这一泡先不出，整段留到下一块再判
   */
  const sepEnd = (from: number): number | null => {
    let k = from;
    for (;;) {
      const c = buffer[k];
      if (c === undefined) return isFinal ? k : null;
      if (c === '。' || c === '.') {
        const nx = buffer[k + 1];
        if (nx === c) return k;
        if (nx === undefined && !isFinal) return null;
        // 英文句点后面紧跟字母数字的是词内点（「.NET」「.5」），不删
        if (c === '.' && nx !== undefined && !DOT_END.test(nx)) return k;
        k++;
        continue;
      }
      if (SEP_WS.test(c) || PAREN_CLOSE.includes(c) || c === '，' || c === '、' || (c !== '’' && QUOTE_CLOSE.includes(c))) { k++; continue; }
      if (c === '—' && buffer[k + 1] === '—') { k += 2; continue; }
      if (c === '—' && k === buffer.length - 1 && !isFinal) return null;
      return k;
    }
  };

  /**
   * 从 i 起扫一簇句末标点（body = 这一泡到目前为止的正文，判列表编号用）：
   *   null            → 簇顶到了 buffer 末尾、流还没完，等下一块
   *   { plain }       → 不是句末（小数点 / 词内点 / 列表编号 / 网址参数 / 颜文字）：[i, plain) 原样进正文
   *   { kept, dropped, end } → 是句末：kept 留在泡里；dropped 是最后一个保留字符之后被删掉的句号
   */
  const scanCluster = (i: number, body: string): { plain: number } | { kept: string; dropped: string; end: number } | null => {
    let j = i;
    let kept = '';
    let dropped = '';
    for (;;) {
      const c = buffer[j];
      if (c === undefined) {
        if (!isFinal) return null;
        break;
      }
      if (STRONG_END.includes(c)) {
        if (j === i && (c === '?' || c === '!') && inAsciiWord(buffer, j)) return { plain: j + 1 };
        kept += c; dropped = ''; j++;
        continue;
      }
      if (c === '；' || c === ';') {
        if (j !== i) break; // 分号只当簇头：「！；」这种不会有
        if (c === ';') {
          // 颜文字「;)」「;-)」
          const n1 = buffer[j + 1];
          if (n1 === undefined && !isFinal) return null;
          if (n1 === ')' || (n1 === '-' && buffer[j + 2] === ')')) return { plain: j + 1 };
        }
        kept += c; j++;
        continue;
      }
      if (c === '。') {
        let n = 1;
        while (buffer[j + n] === '。') n++;
        if (buffer[j + n] === undefined && !isFinal) return null; // 后面可能还有句号
        if (n >= 2) { kept += buffer.slice(j, j + n); dropped = ''; } // 「。。。」当省略号留着
        else dropped += c;
        j += n;
        continue;
      }
      if (c === '.') {
        let n = 1;
        while (buffer[j + n] === '.') n++;
        const after = buffer[j + n];
        // 句末的 '.' 若顶到 buffer 末尾且流没完：可能是省略号 / 小数 / 网址的开头——留给下一块
        if (after === undefined && !isFinal) return null;
        if (n >= 2) {
          // 路径里的「../」不是省略号
          if (after === '/' || after === '\\' || buffer[j - 1] === '/') {
            if (j === i) return { plain: j + n };
            break;
          }
          kept += buffer.slice(j, j + n); dropped = ''; j += n; // 「...」当省略号留着
          continue;
        }
        // 单个点：小数 / 版本号（前后都是数字）、词内点（后面紧跟字母数字：Node.js / index.html）不是句号
        const prev = buffer[j - 1] ?? '';
        const wordDot = (/\d/.test(prev) && /\d/.test(after ?? '')) || (after !== undefined && !DOT_END.test(after));
        if (j === i) {
          if (wordDot) return { plain: j + 1 };
          // 列表编号「1. 早睡」：编号不单独成泡
          if (after !== undefined && /^\d{1,2}$/.test(body.trim())) return { plain: j + 1 };
        } else if (wordDot) break;
        dropped += c; j++;
        continue;
      }
      if ((c === '～' || c === '~') && kept) { kept += c; dropped = ''; j++; continue; }
      break;
    }
    return { kept, dropped, end: j };
  };

  /** k 处的直引号是不是收尾的（body = 这一泡到 k 之前的正文）。null = 还定不下来 */
  const straightQuoteCloses = (k: number, body: string): boolean | null => {
    // 这一泡里已经有奇数个直引号：这个是配对的右半边
    if (countOf(body, '"') % 2 === 1) return true;
    const next = buffer[k + 1];
    if (next === undefined) return isFinal ? true : null;
    // 左引号后面不会紧跟空白 / 标点
    if (SEP_WS.test(next) || CLUSTER_START.includes(next) || '，、,：:'.includes(next) || QUOTE_CLOSE.includes(next) || PAREN_CLOSE.includes(next)) return true;
    // 往后找：同一行、限长内还有一个 → 这是下一句的开头；没有 → 收尾的（它的左半边在前面的泡里）
    for (let m = k + 1; m < buffer.length; m++) {
      const c = buffer[m];
      if (c === '\n' || m - k > QUOTE_GROUP_MAX + 1) return true;
      if (c === '"') return false;
    }
    return isFinal ? true : null;
  };

  /** from 起紧跟着的收尾符号（右引号 / 右括号 / 配对的直引号 / markdown 强调的右半边）到哪儿为止；null = 等下一块 */
  const closersEnd = (from: number, body: string): number | null => {
    let k = from;
    for (;;) {
      const c = buffer[k];
      if (c === undefined) return isFinal ? k : null;
      if (QUOTE_CLOSE.includes(c) || PAREN_CLOSE.includes(c)) { k++; continue; }
      if (c === '"') {
        const r = straightQuoteCloses(k, body + buffer.slice(from, k));
        if (r === null) return null;
        if (!r) return k;
        k++;
        continue;
      }
      if (c === '*') {
        // 「**重点！**」：这一泡里已经有奇数个同样的星号串 → 这是右半边
        let n = 1;
        while (buffer[k + n] === '*') n++;
        if (buffer[k + n] === undefined && !isFinal) return null;
        if (n <= 3 && countOf(body + buffer.slice(from, k), buffer.slice(k, k + n)) % 2 === 1) { k += n; continue; }
      }
      return k;
    }
  };

  /**
   * 收泡：from 起依次吃掉 ①句末标点簇 ②收尾的引号 / 括号 ③紧跟的 emoji（留在泡里），④可删的空白 / 句号 / 破折号（记进 sep）。
   * body = 这一泡到 from 之前的正文。返回 keep（接在 body 后面留在泡里的）、sep（删掉的）、end（下一泡从哪开始）；
   * null = 顶到 buffer 末尾还没定，整泡留到下一块再判；{ plain } = from 处其实不是断点（只在 allowPlain 时返回）
   */
  const closeOut = (from: number, body: string, allowPlain = false): { keep: string; sep: string; end: number } | { plain: number } | null => {
    let k = from;
    let keep = '';
    let dropped = '';
    let first = true;
    for (;;) {
      // ①② 标点簇和收尾符号可以交替出现（「！”」「。”」「”！」）
      for (;;) {
        const c = buffer[k];
        if (c === undefined) {
          if (!isFinal) return null;
          break;
        }
        if (CLUSTER_START.includes(c)) {
          const r = scanCluster(k, first ? body : '');
          if (r === null) return null;
          if ('plain' in r) {
            if (first && allowPlain) return r;
            break;
          }
          keep += r.kept;
          dropped = r.kept ? r.dropped : dropped + r.dropped;
          k = r.end;
          first = false;
          continue;
        }
        const ce = closersEnd(k, body + keep);
        if (ce === null) return null;
        if (ce === k) break;
        // 句号后面紧跟着收尾的引号 / 括号：句号是引文里的，留着（「……最后一句。”」）
        keep += dropped + buffer.slice(k, ce);
        dropped = '';
        k = ce;
        first = false;
      }
      // ③ 紧跟的 emoji：「太棒了！🎉」。中间隔着空格、后面又紧贴正文的是下一句的句首（「对了！ 📌明天带伞」）；紧贴左括号的是颜文字的手
      let e = k;
      while (buffer[e] === ' ' || buffer[e] === '\u3000') e++;
      if (buffer[e] === undefined && !isFinal) return null;
      const em = emojiRunEnd(buffer, e);
      if (em === e) break;
      const after = buffer[em];
      if (after === undefined && !isFinal) return null;
      const leadsNext = e > k && after !== undefined && !SEP_WS.test(after) && !CLUSTER_START.includes(after) && !QUOTE_CLOSE.includes(after);
      const isArm = after !== undefined && PAREN_OPEN.includes(after);
      if (leadsNext || isArm) break;
      keep += buffer.slice(k, em); // 前面删掉的句号不恢复：「今天真不错。🎉」→「今天真不错🎉」
      dropped = '';
      k = em;
      first = false;
    }
    // ④ 可删的
    const end = sepEnd(k);
    if (end === null) return null;
    return { keep, sep: dropped + buffer.slice(k, end), end };
  };

  for (let i = 0; i < buffer.length; i++) {
    const ch = buffer[i];

    // 网址整段照抄（里面的 . ? ! ; 都不是断点）
    if (urlStartsAt(buffer, i)) {
      const end = urlEnd(buffer, i, isFinal);
      if (end < 0) return pend(i);
      cur += buffer.slice(i, end);
      i = end - 1;
      continue;
    }

    if (PAREN_OPEN.includes(ch)) {
      // 括号里直接是网址（markdown 链接、括注的链接）：括号当普通字符，网址走上面那条
      if (urlStartsAt(buffer, i + 1)) { cur += ch; continue; }
      // 颜文字「:(」「;(」「=(」「:-(」：不是括号组的开头
      const pv = buffer[i - 1];
      if (ch === '(' && (pv === ':' || pv === ';' || pv === '=' || (pv === '-' && (buffer[i - 2] === ':' || buffer[i - 2] === ';')))) {
        const nx = buffer[i + 1];
        if (nx === undefined && !isFinal) return pend(i);
        if (nx === undefined || SEP_WS.test(nx) || nx === '(' || CLUSTER_START.includes(nx)) { cur += ch; continue; }
      }
      const g = scanParenGroup(buffer, i, isFinal);
      // 右括号还没到：连同前面没断的半句原样留到下一块再判
      if (g.kind === 'pending') return pend(i);
      const armLen = prefixArmLength(cur);
      if (g.kind === 'group' && armLen === 0 && !KAOMOJI_ARM.test(buffer[g.close + 1] ?? '') && isTextAside(buffer.slice(i + 1, g.close))) {
        const group = buffer.slice(i, g.close + 1);
        // 文字括注：句中的接在句里；句首的列表编号「（1）早睡」也留在句里；句首的动作描写单独一泡
        if (cur.trim() || LIST_MARK.test(buffer.slice(i + 1, g.close).trim())) { cur += group; i = g.close; continue; }
        const r = closeOut(g.close + 1, cur + group);
        if (r === null || 'plain' in r) return pend(i);
        cur += group + r.keep;
        flush(r.sep);
        i = r.end - 1;
        continue;
      }
      if (g.kind === 'group') {
        const arms = cur.slice(cur.length - armLen);
        const group = arms + buffer.slice(i, g.end);
        const r = closeOut(g.end, group);
        if (r === null || 'plain' in r) return pend(i);
        cur = cur.slice(0, cur.length - armLen);
        flush();
        cur = group + r.keep;
        flush(r.sep);
        i = r.end - 1;
        continue;
      }
      const arms = cur.slice(cur.length - armLen);
      cur = cur.slice(0, cur.length - armLen);
      flush();
      cur = arms + ch;
      continue;
    }
    if (PAREN_CLOSE.includes(ch)) {
      if (cur.trim()) {
        // 列表编号「1) 早睡」「a）……」：不断
        if (LIST_MARK.test(cur.trim())) { cur += ch; continue; }
        const r = closeOut(i + 1, cur + ch);
        if (r === null || 'plain' in r) return pend(i);
        cur += ch + r.keep;
        flush(r.sep);
        i = r.end - 1;
      } else if (seps.length) seps[seps.length - 1] += ch;
      continue;
    }

    // 引号组：整组不断
    if (QUOTE_OPEN.includes(ch) || (ch === '"' && countOf(cur, '"') % 2 === 0)) {
      const g = scanQuoteGroup(buffer, i, isFinal);
      if (g.kind === 'pending') return pend(i);
      if (g.kind === 'group') {
        const whole = buffer.slice(i, g.close + 1);
        if (QUOTE_INNER_END.test(buffer.slice(i + 1, g.close))) {
          // 引文以句末标点收尾：冒号领起的（「他说：“……！”」）、或后面紧跟着另一段引语的，引语完了这句话就完了
          const next = buffer[g.close + 1];
          if (next === undefined && !isFinal) return pend(i);
          const led = /[：:][ \u3000]*$/.test(cur);
          const nextOpens = next !== undefined && (QUOTE_OPEN.includes(next) || next === '"');
          if (next !== undefined && (led || nextOpens) && !QUOTE_CONTINUES.includes(next)) {
            const r = closeOut(g.close + 1, cur + whole);
            if (r === null || 'plain' in r) return pend(i);
            cur += whole + r.keep;
            flush(r.sep);
            i = r.end - 1;
            continue;
          }
        }
        cur += whole;
        i = g.close;
        continue;
      }
      // 没合上 / 太长 / 跨行：左引号当普通字符，里面照常按句断
      cur += ch;
      continue;
    }

    // 删掉标点断泡（换行 / 双破折号）：删掉的连同后面的空白记进 sep
    let cutLen = 0;
    if (ch === '\n') cutLen = 1;
    else if (ch === '—') {
      // 双破折号「——」：删除并断泡；末位单个 — 非 final → 挂起等下一块拼对
      if (buffer[i + 1] === '—') cutLen = 2;
      else if (i === buffer.length - 1 && !isFinal) return pend(i);
      else { cur += ch; continue; } // 孤立单破折号原样保留
    }
    if (cutLen) {
      const k = sepEnd(i + cutLen);
      if (k === null) return pend(i);
      flush(buffer.slice(i, k));
      i = k - 1;
      continue;
    }

    // 句末标点簇（句号 / 英文句点 / 问号 / 叹号 / 分号 / 省略号）
    if (CLUSTER_START.includes(ch)) {
      const r = closeOut(i, cur, true);
      if (r === null) return pend(i);
      if ('plain' in r) { cur += buffer.slice(i, r.plain); i = r.plain - 1; continue; }
      cur += r.keep;
      flush(r.sep);
      i = r.end - 1;
      continue;
    }
    cur += ch;
  }
  if (isFinal) { flush(); return { bubbles, rest: '', seps }; }
  return { bubbles, rest: cur, seps };
}

/** reply 文本 → 分段（空行切，≤6 段，去空；超出的不丢，并入末段） */
export function splitSegments(reply: string): string[] {
  const parts = reply
    .split(/\n{2,}/)
    .map((s) => stripStamp(s.trim()))
    .filter(Boolean);
  // 超过上限时不 slice 丢弃剩余——长回复被无声吃掉后半截，正是用户看到的
  // 「错误地省略语句」来源之一。改为末段合并保底。上限 4 → 6（第 13 轮：回复长短跟着用户走，长回复别硬挤成四泡）
  const segs = parts.length > 6 ? [...parts.slice(0, 5), parts.slice(5).join('\n')] : parts;
  return segs.length ? segs : [stripStamp(reply.trim())].filter(Boolean);
}

/**
 * 普通模式的流式切段（第 24 批 · D3）：按空行切，一段写完就出；最后一段等 isFinal。
 * 与 splitSegments 同一口径（去时间戳、去空），只是不设 6 段上限（流式没法提前合并）。
 */
export function spliceParagraphs(buffer: string, isFinal: boolean): SpliceResult {
  const parts = buffer.split(/\n{2,}/);
  const rest = isFinal ? '' : (parts.pop() ?? '');
  const bubbles = parts.map((p) => stripStamp(p.trim())).filter(Boolean);
  return { bubbles, rest, seps: bubbles.map(() => '\n\n') };
}

/** 两泡接回一段：有切泡记录按记录原样接；老消息没有 → 泡尾已有标点直接接、没有补句号，英文词之间补个空格 */
export function glueBubbles(a: string, sep: string | undefined, b: string): string {
  if (sep !== undefined) return a + sep + b;
  const head = a + (/[。！？!?；;…~～）)」』”"、，,.:：]$/.test(a) ? '' : '。');
  return /[A-Za-z0-9.,!?;:)'"]$/.test(head) && /^[A-Za-z0-9("']/.test(b) ? `${head} ${b}` : head + b;
}

// ── 断线 / 截断时的收尾（第 38 批 b） ──

/** 句末标点（含口语里当句末用的波浪号） */
const CUT_END = '。！？!?…‼⁉~～';
/** 句末标点后面紧跟着、该一并留下的收尾符号 */
const CUT_TRAIL = '”’」』》〉】〕］]）)"\'~～';

/** 英文句点算不算句末：后面是空白 / 收尾符号；落在最末尾时前面不能是数字（「3.」多半是被拦腰砍断的小数） */
function dotEndsSentence(t: string, i: number): boolean {
  const next = t[i + 1];
  if (next === undefined) return !/[0-9]/.test(t[i - 1] ?? '');
  return /\s/.test(next) || CUT_TRAIL.indexOf(next) >= 0;
}

/**
 * 没写完的一段话裁到最后一个「说完了的地方」：句末标点（连同紧跟的收尾引号 / 括号），或上一个换行（列表里前几行是完整的）。
 * 整段都找不到 → ''（半句不上屏）；本来就收住了的原样返回（只去掉尾部空白）。
 * 用在流到一半断线、被输出上限截断时：以前是把最后一泡整个丢掉（普通模式下那是一整段）。
 */
export function trimToSentenceEnd(text: string): string {
  const t = text.replace(/\s+$/, '');
  for (let i = t.length - 1; i >= 0; i--) {
    const ch = t[i];
    if (ch === '\n') return t.slice(0, i).replace(/\s+$/, '');
    if (CUT_END.indexOf(ch) >= 0 || (ch === '.' && dotEndsSentence(t, i))) {
      let end = i + 1;
      while (end < t.length && CUT_TRAIL.indexOf(t[end]) >= 0) end++;
      return t.slice(0, end);
    }
  }
  return '';
}

/** 收得住的结尾符号：句末标点、收尾引号 / 括号、Markdown 收尾 */
const DONE_TAIL = '。！？!?….~～‼⁉」』”’"\')）】]〕］》〉*`>';

/**
 * 这段话像不像说完了：末尾是句末标点 / 收尾符号 / 颜文字的手 / emoji。
 * 只在「连接没给结束信号就关了」时拿来兜底判断是不是断线——口语里不带标点收尾的句子也会被当成没说完，
 * 所以别用它判正常结束的回复。
 */
export function endsLikeDone(text: string): boolean {
  const t = text.replace(/\s+$/, '');
  if (!t) return false;
  const last = t[t.length - 1];
  if (DONE_TAIL.indexOf(last) >= 0) return true;
  const code = last.charCodeAt(0);
  // 代理对的后半（emoji 等增补平面字符）、变体选择符、杂项符号 / 装饰符号
  if ((code >= 0xdc00 && code <= 0xdfff) || code === 0xfe0f || (code >= 0x2600 && code <= 0x27bf) || (code >= 0x2b00 && code <= 0x2bff)) return true;
  return KAOMOJI_ARM.test(last);
}
