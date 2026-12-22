/** 英文词典。只覆盖按 id 管理的那部分，缺的自动退回中文——还没到能给用户开语言开关的程度（见 public/theme-pack 的说明） */
import type { CopyKey } from './zh-CN';

export const en: Partial<Record<CopyKey, string>> = {
  'nav.home': 'Home',
  'nav.assistant.hint': '{@assistant} (hold for shortcuts)',
  'pack.title': 'Theme packs',
  'pack.desc': 'Change colours, type, layout, sounds and wording across the whole app. Your data stays as it is.',
  'pack.none': 'None in use',
  'pack.builtin': 'Built in',
  'pack.import': 'Load a theme pack',
  'pack.importing': 'Checking…',
  'pack.use': 'Use',
  'pack.using': 'In use',
  'pack.leave': 'Stop using it',
  'pack.export': 'Export',
  'pack.remove': 'Delete',
  'pack.remove.confirm': 'Tap again to delete',
  'pack.installed': '“{name}” is installed',
  'pack.failed': 'This file can’t be installed',
  'pack.more': '{n, plural, one{# more issue} other{# more issues}}',
  'pack.warnings': '{n, plural, one{# setting was} other{# settings were}} skipped. Everything else works.',
  'pack.rights': 'Packs are made by other people, who are responsible for the rights to what’s inside. Load only files you trust.',
  'pack.docs': 'Make your own',
  'pack.trial.title': 'Keep “{name}”?',
  'pack.trial.body': '{n, plural, one{Switching back in # second} other{Switching back in # seconds}}',
  'pack.trial.keep': 'Keep',
  'pack.trial.revert': 'Switch back',
};
