/**
 * minimalStep — 离线「第一步」模板（AI 拆解不可用时的兜底）。
 *
 * 供「帮我拆」（任务表单 / 黑猫递刀）没填 Key / 网络失败时放一条能照着做的。
 * 第 39 批：原来按皮肤换三种腔调（怪盗 / 综艺 / 讨论板），写得像谜语，合成一套大白话。
 */

const ACTION_TITLE_RE = /^(做|写|读|看|查|改|整理|发送|联系|打开|关闭|完成|提交|练习|复习|背|跑|走|呼吸|喝|洗|收拾|准备|确认|列|选择|选|预约|回复|发|听|画|剪|拍|录|算|检查|标记|归档|安装|下载|上传|打印|打包|清理|删除|移动|复制)/;
const DIRECT_ACTION_HINT_RE = /(呼吸|冥想|拉伸|喝水|关灯|洗澡|睡觉|散步|站起来|坐下|休息)/;

// @copy
const TEMPLATES: Array<(t: string) => string> = [
  (t) => `把「${t}」要用的东西拿到手边`,
  (t) => `给「${t}」定五分钟闹钟，响了就可以停`,
  (t) => `写下「${t}」的第一步是什么`,
  (t) => `不必完美。为「${t}」写下第一行就好。`,
];

/** 把一件事拆成「第一步」。idx 缺省随机。 @copy */
export const minimalStep = (title: string, idx?: number): string => {
  const cleanTitle = title.trim();
  if (ACTION_TITLE_RE.test(cleanTitle) || DIRECT_ACTION_HINT_RE.test(cleanTitle)) return `先做两分钟「${cleanTitle}」`;
  const i = idx === undefined ? Math.floor(Math.random() * TEMPLATES.length) : ((idx % TEMPLATES.length) + TEMPLATES.length) % TEMPLATES.length;
  return TEMPLATES[i](cleanTitle);
};
