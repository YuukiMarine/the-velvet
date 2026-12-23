/** 网页端生成出来的那份文件：浏览器已经自动存了一次，这里留一条能再点开 / 另存为的（原生端走分享面板，没有这一条） */
import { useCallback, useEffect, useRef, useState } from 'react';
import { CrossIcon } from '@/components/icons';
import { Mark } from '@/ui/Mark';

export interface SavedLink { url: string; filename: string; size: string }

/** 链接占着一份内存：换下一份、收起来、离开这一页的时候都还回去 */
export const useSavedLink = () => {
  const [link, setLink] = useState<SavedLink | null>(null), held = useRef<string | null>(null);
  const free = () => { if (held.current) URL.revokeObjectURL(held.current); held.current = null; };
  const put = useCallback((next: SavedLink | null) => { free(); held.current = next?.url ?? null; setLink(next); }, []);
  useEffect(() => free, []);
  return [link, put] as const;
};

export const SavedFile = ({ link, onClose }: { link: SavedLink | null; onClose: () => void }) => link && (
  <div className="sv-file">
    <Mark name="doc" size={22} />
    <a href={link.url} download={link.filename} target="_blank" rel="noopener noreferrer"><b>{link.filename}</b><small>{link.size} · 点开看，或另存为</small></a>
    <button type="button" aria-label="收起这份文件" onClick={onClose}><CrossIcon className="h-3 w-3" /></button>
  </div>
);
