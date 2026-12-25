/**
 * native.ts — Capacitor 原生平台工具
 *
 * 所有原生 API 均做懒加载，在 Web 环境中不会引入任何 native bundle。
 */

import { Capacitor } from '@capacitor/core';

/** 是否运行在 Android/iOS 原生 Capacitor 容器中 */
export const isNative = (): boolean => Capacitor.isNativePlatform();

/**
 * 导出备份文件：
 *  - Android/iOS：写入 Cache 目录后调起系统分享面板
 *  - Web：降级为 Blob 下载
 *
 * @returns 成功时返回 null；Web 端下载时返回 { url, filename, size }；
 *          发生错误时 throw
 * @copy
 */
export async function exportBackup(
  filename: string,
  jsonString: string,
): Promise<{ url: string; filename: string; size: string } | null> {
  if (isNative()) {
    // ── 原生平台：写文件 → 分享 ──────────────────────────
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');

    // 写入 Cache 目录（无需权限申请）
    await Filesystem.writeFile({
      path: filename,
      data: jsonString,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
    });

    // 获取原生 URI
    const { uri } = await Filesystem.getUri({
      path: filename,
      directory: Directory.Cache,
    });

    // 调起系统分享面板（可发往微信、邮件、文件管理等）
    await Share.share({
      title: '靛蓝色房间 · 数据备份',
      text: `备份文件：${filename}`,
      files: [uri],
      dialogTitle: '分享/保存备份文件',
    });

    return null; // 原生分享，无需返回 Blob URL
  } else {
    // ── Web 端：Blob 下载 ─────────────────────────────────
    const sizeOf = (s: string) => {
      const bytes = new Blob([s]).size;
      return bytes < 1024 * 1024
        ? `${(bytes / 1024).toFixed(1)} KB`
        : `${(bytes / 1024 / 1024).toFixed(2)} MB`;
    };

    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return { url, filename, size: sizeOf(jsonString) };
  }
}

/**
 * 分享面板上点了「取消」：iOS / 安卓的 Share 插件都会以「Share canceled」拒绝。
 * 那不是导出失败——调用方拿它来区分，别把「导出失败：Share canceled」糊到用户脸上。
 */
export const isShareCancel = (e: unknown): boolean =>
  /cancel/i.test(e instanceof Error ? e.message : typeof e === 'string' ? e : String((e as { message?: unknown } | null)?.message ?? ''));

/**
 * 导出一份文本文件（第 38 批 o · 给人看的导出：CSV / Markdown）：
 *  - Android/iOS：写入 Cache 目录后调起系统分享面板（存到「文件」、发给自己、用表格 / 笔记软件打开）
 *  - Web：Blob 下载，返回 { url, filename, size } 供界面留一个「另存为」的链接
 * 和 exportBackup 是同一条路，只是 MIME 和分享面板上的标题不同。失败时 throw。
 * @copy
 */
export async function exportTextFile(
  filename: string,
  text: string,
  opts: { mime: string; title: string },
): Promise<{ url: string; filename: string; size: string } | null> {
  if (isNative()) {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    await Filesystem.writeFile({ path: filename, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    const { uri } = await Filesystem.getUri({ path: filename, directory: Directory.Cache });
    await Share.share({ title: opts.title, text: filename, files: [uri], dialogTitle: '保存 / 分享导出的文件' });
    return null;
  }
  return downloadBlob(new Blob([text], { type: opts.mime }), filename);
}

/** 几 KB / 几 MB：给人看的文件大小 */
export const fileSize = (bytes: number): string => (bytes < 1024 * 1024 ? `${Math.max(0.1, bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

function downloadBlob(blob: Blob, filename: string): { url: string; filename: string; size: string } {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return { url, filename, size: fileSize(blob.size) };
}

/** 导出一份二进制文件（第 38 批 ff · 压缩包）：路子同 exportTextFile，原生端按 base64 落盘 @copy */
export async function exportBinaryFile(
  filename: string,
  bytes: Uint8Array,
  opts: { mime: string; title: string },
): Promise<{ url: string; filename: string; size: string } | null> {
  const blob = new Blob([bytes as BlobPart], { type: opts.mime });
  if (!isNative()) return downloadBlob(blob, filename);
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const { Share } = await import('@capacitor/share');
  const data = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error ?? new Error('读不出文件'));
    r.readAsDataURL(blob);
  });
  await Filesystem.writeFile({ path: filename, data, directory: Directory.Cache });
  const { uri } = await Filesystem.getUri({ path: filename, directory: Directory.Cache });
  await Share.share({ title: opts.title, text: filename, files: [uri], dialogTitle: '保存 / 分享导出的文件' });
  return null;
}

/**
 * 保存 / 分享一张图片（记录配图灯箱的「保存」）：
 *  - 原生：写进 Cache 后调系统分享面板（iOS 面板里有「存储图像」，安卓可存到相册 / 发给别人）
 *  - Web：触发下载
 * @copy
 */
export async function shareImage(dataUrl: string, filename: string, title = '记录配图'): Promise<void> {
  if (isNative()) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    const base64 = dataUrl.split(',')[1] ?? '';
    await Filesystem.writeFile({ path: filename, data: base64, directory: Directory.Cache });
    const { uri } = await Filesystem.getUri({ path: filename, directory: Directory.Cache });
    await Share.share({ title, files: [uri], dialogTitle: '保存 / 分享图片' });
    return;
  }
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
