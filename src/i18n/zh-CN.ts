/**
 * 按 id 管理的界面文案（中文是基准，别的语言和主题包都照着它的键来）。
 *
 * 新写的界面、以及 JSX 之外拼出来的字（toast、按钮状态、数组里的标签）放这里，用 t('键') 取。
 * JSX 里直接写的中文不用搬：构建时会自动接上（scripts/copyPlugin.ts），能翻译、能被主题包改。
 */
export const zhCN = {
  'nav.home': '首页',
  'nav.assistant': '{@assistant}',
  'nav.assistant.hint': '{@assistant}（长按打开快捷跳转）',

  'pack.title': '主题包',
  'pack.desc': '换掉整个 App 的颜色、字体、版式、音效和用词。只改长相，你的数据不动。',
  'pack.none': '没有使用',
  'pack.builtin': '内置',
  'pack.import': '载入主题包',
  'pack.importing': '正在检查…',
  'pack.use': '使用',
  'pack.using': '使用中',
  'pack.leave': '停用，回到原来的主题',
  'pack.export': '导出',
  'pack.remove': '删除',
  'pack.remove.confirm': '再点一次删除',
  'pack.by': '{author} · {version}',
  'pack.installed': '「{name}」装好了',
  'pack.failed': '这个文件装不上',
  'pack.more': '还有 {n} 处',
  'pack.warnings': '有 {n} 处没用上，其余照常生效',
  'pack.rights': '主题包是别人做的，素材版权由作者负责。请只载入你信得过的文件。',
  'pack.docs': '自己做一个',
  'pack.trial.title': '保留「{name}」吗？',
  'pack.trial.body': '{n} 秒后自动换回去',
  'pack.trial.keep': '保留',
  'pack.trial.revert': '换回去',
} as const;

export type CopyKey = keyof typeof zhCN;
