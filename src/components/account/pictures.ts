import { copyFill } from '@/i18n/source';

/** 导完图片包说一句 */
export const picturesIn = (r: { imported: number; duplicates: number; orphaned: number }): string =>
  copyFill('导进来 {0} 张', r.imported) + (r.duplicates ? copyFill('，跳过重复的 {0} 张', r.duplicates) : '') + (r.orphaned ? copyFill('，{0} 张找不到所属的记录（先恢复备份，再导图片包）', r.orphaned) : '');
