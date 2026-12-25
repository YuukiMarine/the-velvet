import { copyFill } from '@/i18n/source';

/** 导完图片包说一句 */
export const picturesIn = (r: { imported: number; duplicates: number; orphaned: number }): string =>
  copyFill('已导入 {0} 张', r.imported) + (r.duplicates ? copyFill('，跳过重复 {0} 张', r.duplicates) : '') + (r.orphaned ? copyFill('，{0} 张找不到所属记录（先导主备份再导图片包）', r.orphaned) : '');
