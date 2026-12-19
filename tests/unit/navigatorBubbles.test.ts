import { describe, expect, it } from 'vitest';
import { endsLikeDone, glueBubbles, spliceImmersive, spliceParagraphs, splitSegments, trimToSentenceEnd } from '@/utils/navigatorBubbles';

/** 一次性切完 */
const split = (text: string): string[] => spliceImmersive(text, true).bubbles;

/** 模拟流式：按码位一小块一小块喂（真实的增量不会把代理对劈开），把陆续切出来的泡收齐 */
function stream(text: string, chunk = 1): string[] {
  const cps = Array.from(text);
  const out: string[] = [];
  let buffer = '';
  for (let i = 0; i < cps.length; i += chunk) {
    buffer += cps.slice(i, i + chunk).join('');
    const r = spliceImmersive(buffer, false);
    out.push(...r.bubbles);
    buffer = r.rest;
  }
  out.push(...spliceImmersive(buffer, true).bubbles);
  return out;
}

/** 同一段文本：一次性切、逐字喂、三字一喂，结果必须一样 */
function expectSplit(text: string, bubbles: string[]) {
  expect(split(text)).toEqual(bubbles);
  expect(stream(text, 1)).toEqual(bubbles);
  expect(stream(text, 3)).toEqual(bubbles);
}

describe('拟真切泡 · 老规矩（回归）', () => {
  it('句号删掉断泡，逗号顿号不断', () => {
    expectSplit('今天不错。明天继续。', ['今天不错', '明天继续']);
    expectSplit('你好，世界、朋友', ['你好，世界、朋友']);
  });
  it('问号 / 叹号 / 分号留着断泡', () => {
    expectSplit('真的吗？我不信！好吧；算了', ['真的吗？', '我不信！', '好吧；', '算了']);
    expectSplit('Hello! How are you? Fine.', ['Hello!', 'How are you?', 'Fine']);
  });
  it('双破折号删掉断泡，单破折号留着', () => {
    expectSplit('我想——算了', ['我想', '算了']);
    expectSplit('A—B', ['A—B']);
  });
  it('省略号留着断泡', () => {
    expectSplit('嗯……好吧', ['嗯……', '好吧']);
    expectSplit('……你认真的？', ['……', '你认真的？']);
  });
  it('换行断泡', () => {
    expectSplit('第一行\n第二行\n\n第三行', ['第一行', '第二行', '第三行']);
  });
  it('小数 / 版本号 / 词内点不断', () => {
    expectSplit('3.14 是圆周率。', ['3.14 是圆周率']);
    expectSplit('看 config.json 就行。', ['看 config.json 就行']);
    expectSplit('升到 v2.8.5 了。', ['升到 v2.8.5 了']);
    expectSplit('用 Node.js 写的。', ['用 Node.js 写的']);
  });
  it('seps 记着删掉的原文', () => {
    const r = spliceImmersive('今天不错。 明天继续！\n好', true);
    expect(r.bubbles).toEqual(['今天不错', '明天继续！', '好']);
    expect(r.seps).toEqual(['。 ', '\n', '']);
    expect(r.bubbles.map((b, i) => b + r.seps[i]).join('')).toBe('今天不错。 明天继续！\n好');
  });
  it('开头模仿的时间戳剥掉', () => {
    expectSplit('[12:30] 来了。', ['来了']);
  });
});

describe('拟真切泡 · 括号与颜文字（回归）', () => {
  it('颜文字整组独立成泡，手跟着走', () => {
    expectSplit('好呀(≧▽≦)走吧。', ['好呀', '(≧▽≦)', '走吧']);
    expectSplit('太棒了ヽ(✿ﾟ▽ﾟ)ノ', ['太棒了', 'ヽ(✿ﾟ▽ﾟ)ノ']);
    expectSplit('(；´Д｀)。', ['(；´Д｀)']);
    expectSplit('掀桌(╯°□°）╯︵ ┻━┻ 不干了。', ['掀桌', '(╯°□°）╯︵ ┻━┻', '不干了']);
  });
  it('文字括注：句中留在句里，句首单独一泡', () => {
    expectSplit('10月28日（周三）10:00 见。', ['10月28日（周三）10:00 见']);
    expectSplit('（甩了甩尾巴）别急。', ['（甩了甩尾巴）', '别急']);
    expectSplit('我觉得（其实我也这么想。）可以的。', ['我觉得（其实我也这么想。）可以的']);
  });
  it('颜文字后面紧跟的句末标点跟着颜文字，不单独成泡', () => {
    expectSplit('太好了(≧▽≦)！走吧。', ['太好了', '(≧▽≦)！', '走吧']);
    expectSplit('(；´Д｀)……我不行了。', ['(；´Д｀)……', '我不行了']);
  });
});

describe('拟真切泡 · 连着的句末标点是一簇', () => {
  it('多个叹号 / 问号不拆开', () => {
    expectSplit('太好了！！！', ['太好了！！！']);
    expectSplit('真的吗？！你确定？？', ['真的吗？！', '你确定？？']);
    expectSplit('什么!? Really?!', ['什么!?', 'Really?!']);
    expectSplit('？？？', ['？？？']);
    expectSplit('！！', ['！！']);
  });
  it('省略号和叹号 / 问号混着也是一簇', () => {
    expectSplit('啊……！不会吧。', ['啊……！', '不会吧']);
    expectSplit('你……？', ['你……？']);
    expectSplit('等等…………', ['等等…………']);
  });
  it('句号写的省略号留着', () => {
    expectSplit('好吧。。。那就这样。', ['好吧。。。', '那就这样']);
    expectSplit('嗯...好吧', ['嗯...', '好吧']);
    expectSplit('嗯...', ['嗯...']);
    expectSplit('well... ok.', ['well...', 'ok']);
  });
  it('簇后面的波浪号跟着走', () => {
    expectSplit('好耶！～走吧', ['好耶！～', '走吧']);
    expectSplit('好呀～我们走吧。', ['好呀～我们走吧']);
  });
  it('句号夹在簇里照删', () => {
    expectSplit('他居然答应了。……我不知道。', ['他居然答应了……', '我不知道']);
    expectSplit('好的！。然后呢？', ['好的！', '然后呢？']);
  });
  it('独立成行的省略号 / 问号是故意的，单独一泡', () => {
    expectSplit('他答应了。\n……\n我不知道说什么。', ['他答应了', '……', '我不知道说什么']);
    expectSplit('你说什么\n？？？', ['你说什么', '？？？']);
  });
});

describe('拟真切泡 · 引号是一个整体', () => {
  it('引号里只有标点', () => {
    expectSplit('“！！！”', ['“！！！”']);
    expectSplit('他回了一个“？？？”。', ['他回了一个“？？？”']);
  });
  it('冒号领起的引语：整组留着，引语完了就断', () => {
    expectSplit('他说：“快跑！”然后就没影了。', ['他说：“快跑！”', '然后就没影了']);
    expectSplit('我只想说：“太棒了！！！”', ['我只想说：“太棒了！！！”']);
    expectSplit('你可以这样回：“谢谢你的邀请！不过这周末我有点事，下次一定。”', ['你可以这样回：“谢谢你的邀请！不过这周末我有点事，下次一定。”']);
    expectSplit('小明：“你好！”小红：“你好呀！”', ['小明：“你好！”', '小红：“你好呀！”']);
  });
  it('引语在前、说明在后：不断', () => {
    expectSplit('“快跑！”他喊道。', ['“快跑！”他喊道']);
  });
  it('引语夹在句子中间：不断', () => {
    expectSplit('你可以对自己说“我可以的！”然后深呼吸。', ['你可以对自己说“我可以的！”然后深呼吸']);
    expectSplit('她问：“你吃了吗？”，我说吃了。', ['她问：“你吃了吗？”，我说吃了']);
    expectSplit('听到“哇！”的一声。', ['听到“哇！”的一声']);
    expectSplit('你刚才说“不想动”，是累了吗？', ['你刚才说“不想动”，是累了吗？']);
  });
  it('两段引语挨着：中间断', () => {
    expectSplit('“太好了！”“是啊！”', ['“太好了！”', '“是啊！”']);
  });
  it('引号后面还有句末标点', () => {
    expectSplit('你是说“算了吧”？', ['你是说“算了吧”？']);
    expectSplit('她问：“你吃了吗？”。然后走了。', ['她问：“你吃了吗？”', '然后走了']);
  });
  it('直角引号 / 书名号 / 方括号同理', () => {
    expectSplit('「主人今天也辛苦了！要不要先休息一下？」', ['「主人今天也辛苦了！要不要先休息一下？」']);
    expectSplit('《你好，李焕英！》很好看。', ['《你好，李焕英！》很好看']);
    expectSplit('【重要！】明天开会。', ['【重要！】明天开会']);
    expectSplit('（歪头）「怎么了？」', ['（歪头）', '「怎么了？」']);
  });
  it('成对的直引号', () => {
    expectSplit('他说："快跑！"然后跑了。', ['他说："快跑！"', '然后跑了']);
    expectSplit('He said "Wait! Stop!" and left.', ['He said "Wait! Stop!" and left']);
  });
  it('英文缩写里的撇号不当引号', () => {
    expectSplit("It's fine. Don't worry!", ["It's fine", "Don't worry!"]);
    expectSplit('I’m fine! Don’t worry.', ['I’m fine!', 'Don’t worry']);
  });
  it('超长的引号：里面按句断，右引号跟着最后一句', () => {
    const long = '“' + '这是很长的第一句话，'.repeat(6) + '到这里结束。' + '这是第二句话，'.repeat(5) + '真的结束了！”然后呢？';
    const out = split(long);
    expect(out.length).toBe(3);
    expect(out[0].startsWith('“这是很长的第一句话')).toBe(true);
    expect(out[0].endsWith('到这里结束')).toBe(true);
    expect(out[1].endsWith('真的结束了！”')).toBe(true);
    expect(out[2]).toBe('然后呢？');
    expect(stream(long, 1)).toEqual(out);
  });
  it('超长引号以句号收尾：句号是引文里的，连同右引号留着', () => {
    const long = '“' + '这是很长的第一句话，'.repeat(6) + '到这里结束。' + '这是第二句话，'.repeat(5) + '真的结束了。”';
    const out = split(long);
    expect(out[out.length - 1].endsWith('真的结束了。”')).toBe(true);
    expect(out.every((b) => !/^[”’」』》】]/.test(b))).toBe(true);
    expect(stream(long, 1)).toEqual(out);
  });
  it('没合上的引号不会吞掉后文', () => {
    expectSplit('他说“好。\n然后走了。', ['他说“好', '然后走了']);
  });
  it('收尾的引号永远不会单独成泡，也不会出现在泡首', () => {
    for (const t of ['他说：“好！”', '“真的吗？”', '她喊：「快跑！！」', '我说“不。”', '『再见……』']) {
      const out = split(t);
      expect(out.every((b) => !/^[”’」』》】！？!?。]+$/.test(b)), t).toBe(true);
      expect(out.every((b) => !/^[”’」』》】]/.test(b)), t).toBe(true);
    }
  });
});

describe('拟真切泡 · emoji', () => {
  it('句末标点后面的 emoji 留在这一泡', () => {
    expectSplit('太棒了！🎉 继续加油！💪', ['太棒了！🎉', '继续加油！💪']);
    expectSplit('好的！🎉🎉🎉', ['好的！🎉🎉🎉']);
    expectSplit('爱你！❤️ 晚安。', ['爱你！❤️', '晚安']);
    expectSplit('一家人！👨‍👩‍👧 真好。', ['一家人！👨‍👩‍👧', '真好']);
  });
  it('句号删掉、emoji 留下', () => {
    expectSplit('今天真不错。🎉', ['今天真不错🎉']);
  });
  it('空格 + emoji + 正文：emoji 是下一句的句首', () => {
    expectSplit('对了！ 📌明天带伞。', ['对了！', '📌明天带伞']);
  });
  it('没有句末标点时 emoji 不触发断泡', () => {
    expectSplit('今天真不错🎉然后去吃饭', ['今天真不错🎉然后去吃饭']);
  });
  it('紧贴左括号的符号是颜文字的手', () => {
    expectSplit('好耶！✧(≖ ◡ ≖✿)', ['好耶！', '✧(≖ ◡ ≖✿)']);
  });
});

describe('拟真切泡 · 不是句末的标点', () => {
  it('列表编号不单独成泡', () => {
    expectSplit('1. 早睡\n2. 早起', ['1. 早睡', '2. 早起']);
    expectSplit('1) 早睡\n2) 早起', ['1) 早睡', '2) 早起']);
    expectSplit('（1）早睡。（2）早起。', ['（1）早睡', '（2）早起']);
    expectSplit('(a) 第一种。(b) 第二种。', ['(a) 第一种', '(b) 第二种']);
  });
  it('网址整段照抄', () => {
    expectSplit('看这个 https://example.com/a?b=1&c=2.html 就行。', ['看这个 https://example.com/a?b=1&c=2.html 就行']);
    expectSplit('地址是https://example.com/path。记一下！', ['地址是https://example.com/path', '记一下！']);
    expectSplit('[文档](https://example.com/path/to/a-very-long-page?x=1)看一下。', ['[文档](https://example.com/path/to/a-very-long-page?x=1)', '看一下']);
    expectSplit('去 www.example.com 看看？', ['去 www.example.com 看看？']);
  });
  it('网址参数里的问号', () => {
    expectSplit('打开 example.com/a?b=1 试试。', ['打开 example.com/a?b=1 试试']);
  });
  it('颜文字 :( ;)', () => {
    expectSplit('好难过 :(', ['好难过 :(']);
    expectSplit('好的 ;) 走吧。', ['好的 ;)', '走吧']);
  });
  it('markdown 强调的右半边跟着前一句', () => {
    expectSplit('**重点！**记住了。', ['**重点！**', '记住了']);
    expectSplit('好的！*甩尾巴*走吧。', ['好的！', '*甩尾巴*走吧']);
  });
});

describe('拟真切泡 · 流式', () => {
  it('没写完的半句留在 rest，不提前出泡', () => {
    const r = spliceImmersive('今天不错。明天', false);
    expect(r.bubbles).toEqual(['今天不错']);
    expect(r.rest).toBe('明天');
  });
  it('句末标点顶到块尾：先不出（后面可能还有标点 / 引号 / emoji）', () => {
    expect(spliceImmersive('太好了！', false)).toEqual({ bubbles: [], rest: '太好了！', seps: [] });
    expect(spliceImmersive('太好了！！！你', false).bubbles).toEqual(['太好了！！！']);
  });
  it('引号没合上：整句先留着', () => {
    const r = spliceImmersive('他说：“快跑！', false);
    expect(r.bubbles).toEqual([]);
    expect(r.rest).toBe('他说：“快跑！');
  });
  it('怎么分块结果都一样（样本集）', () => {
    const samples = [
      '太好了！！！真的吗？！“当然！”他说。然后……就没有然后了。',
      '哈哈(≧▽≦)你也太可爱了吧！！🎉 那就这么定了。明天见～',
      '（歪头）「主人今天也辛苦了！要不要先休息一下？」\n嗯……我去泡茶。',
      '1. 早睡\n2. 早起\n3. 喝水！！\n就这三条。',
      '他说：“我今天去了超市，买了很多东西。”她说：“真的吗？！”',
      'Well... I think it\'s fine! See https://a.b/c?d=1. OK?',
      '好吧。。。那“算了”？不——还是去吧！～',
    ];
    for (const s of samples) {
      const once = split(s);
      for (const n of [1, 2, 3, 5, 8]) expect(stream(s, n), `${s} @${n}`).toEqual(once);
    }
  });
  it('怎么分块结果都一样（随机串），且正文一个字都不丢', () => {
    const alphabet = ['好', '的', '你', 'a', 'b', '1', '2', ' ', '\n', '。', '.', '！', '？', '!', '?', '…', '；', '，', '、', '：',
      '“', '”', '「', '」', '《', '》', '"', '(', ')', '（', '）', '—', '～', '🎉', '❤️', '*', '[', ']', '‘', '’'];
    // 可复现的伪随机
    let seed = 20261219;
    const rand = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const strip = (s: string) => s.replace(/[\s。.—，、”’」』》〉】〕］\]）)]/g, '');
    for (let n = 0; n < 3000; n++) {
      const len = 1 + Math.floor(rand() * 24);
      let s = '';
      for (let k = 0; k < len; k++) s += alphabet[Math.floor(rand() * alphabet.length)];
      const once = spliceImmersive(s, true);
      expect(stream(s, 1), JSON.stringify(s)).toEqual(once.bubbles);
      expect(stream(s, 4), JSON.stringify(s)).toEqual(once.bubbles);
      // 泡 + sep 接回去，除了可删的标点 / 空白之外和原文一致
      const glued = once.bubbles.map((b, i) => b + once.seps[i]).join('');
      expect(strip(glued), JSON.stringify(s)).toBe(strip(s));
      // 不出空泡
      expect(once.bubbles.every((b) => b.trim().length > 0), JSON.stringify(s)).toBe(true);
    }
  });
});

describe('普通模式分段 / 接回历史', () => {
  it('spliceParagraphs 按空行切', () => {
    expect(spliceParagraphs('第一段。\n\n第二段！\n\n第三', false)).toEqual({ bubbles: ['第一段。', '第二段！'], rest: '第三', seps: ['\n\n', '\n\n'] });
    expect(spliceParagraphs('第三', true).bubbles).toEqual(['第三']);
  });
  it('splitSegments 最多 6 段，多的并进末段', () => {
    expect(splitSegments('a\n\nb\n\nc')).toEqual(['a', 'b', 'c']);
    expect(splitSegments(['1', '2', '3', '4', '5', '6', '7'].join('\n\n'))).toEqual(['1', '2', '3', '4', '5', '6\n7']);
  });
  it('glueBubbles：有记录按记录接，没有就补句号', () => {
    expect(glueBubbles('今天不错', '。', '明天继续')).toBe('今天不错。明天继续');
    expect(glueBubbles('真的吗？', '', '我不信')).toBe('真的吗？我不信');
    expect(glueBubbles('今天不错', undefined, '明天继续')).toBe('今天不错。明天继续');
    expect(glueBubbles('Hello!', undefined, 'How are you')).toBe('Hello! How are you');
  });
});

describe('断线 / 截断时的收尾', () => {
  it('trimToSentenceEnd：裁到最后一个说完的地方', () => {
    expect(trimToSentenceEnd('今天不错。明天我们再去看')).toBe('今天不错。');
    expect(trimToSentenceEnd('真的吗？那可太好了！我其实一直')).toBe('真的吗？那可太好了！');
    // 句末标点后面的收尾引号 / 括号一并留下
    expect(trimToSentenceEnd('他说：“明天见！”然后就')).toBe('他说：“明天见！”');
    expect(trimToSentenceEnd('（就这么定了。）接下来')).toBe('（就这么定了。）');
    // 口语里拿波浪号收尾
    expect(trimToSentenceEnd('好呀～那我们先')).toBe('好呀～');
  });
  it('trimToSentenceEnd：本来就收住了的原样返回（只去尾部空白）', () => {
    expect(trimToSentenceEnd('今天不错。')).toBe('今天不错。');
    expect(trimToSentenceEnd('今天不错。\n')).toBe('今天不错。');
    expect(trimToSentenceEnd('OK. See you tomorrow!')).toBe('OK. See you tomorrow!');
  });
  it('trimToSentenceEnd：整段都没说完 → 空（半句不上屏）', () => {
    expect(trimToSentenceEnd('我其实一直想跟你说的是')).toBe('');
    expect(trimToSentenceEnd('')).toBe('');
    expect(trimToSentenceEnd('   ')).toBe('');
  });
  it('trimToSentenceEnd：列表里前几行是完整的，按换行裁', () => {
    expect(trimToSentenceEnd('要带的东西：\n- 雨伞\n- 充电宝\n- 身份')).toBe('要带的东西：\n- 雨伞\n- 充电宝');
    // 换行后面那行自己收住了就全留
    expect(trimToSentenceEnd('第一行\n第二行说完了。')).toBe('第一行\n第二行说完了。');
  });
  it('trimToSentenceEnd：英文句点要像句末才算（小数 / 版本号不算）', () => {
    expect(trimToSentenceEnd('It works. The next step is')).toBe('It works.');
    expect(trimToSentenceEnd('升到了 v2.8 之后速度是原来的 3.5')).toBe('');
    expect(trimToSentenceEnd('好了。现在的版本是 3.')).toBe('好了。');
  });
  it('endsLikeDone：句末标点 / 收尾符号 / emoji / 颜文字算说完', () => {
    for (const t of ['今天不错。', '真的吗？', '好呀~', '（笑）', '他说“好”', 'Done.', '晚安 🌙', '冲鸭 ✨', '好耶ヽ(✿ﾟ▽ﾟ)ノ', '就这样 **加粗**', '嗯…']) {
      expect(endsLikeDone(t), t).toBe(true);
    }
  });
  it('endsLikeDone：断在半句上的不算', () => {
    for (const t of ['我其实一直想', '今天不错，', '然后我们去了那个', 'and then we', '', '   ']) {
      expect(endsLikeDone(t), t).toBe(false);
    }
  });
});

