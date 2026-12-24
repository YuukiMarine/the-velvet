/**
 * ActivityImagesSheet — 已有记录的「管理图片」抽屉（v2.7.0.6）。
 * 长按记录 → 菜单 → 这里：一排小图（最多 3 张）+ 添加 + 删除（问一次）；点小图进灯箱。
 */
import { useEffect, useRef, useState } from 'react';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SheetModal } from '@/components/SheetModal';
import { FormError, FormNote, Shots } from '@/ui/dialog/parts';
import { ImageLightbox } from '@/components/ImageLightbox';
import {
  useActivityImages, prepareActivityImage, addActivityImages, removeActivityImage, MAX_IMAGES_PER_ACTIVITY,
} from '@/utils/activityImages';
import { copyText } from '@/i18n/core';
import { copyFill } from '@/i18n/source';
import { triggerLightHaptic } from '@/utils/feedback';

interface Props {
  activityId: string | null;
  title?: string;
  onClose: () => void;
}

export function ActivityImagesSheet({ activityId, title, onClose }: Props) {
  const images = useActivityImages(activityId ?? '');
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<number | null>(null);
  /** 正要删的那张 */
  const [gone, setGone] = useState<string | null>(null);
  const room = MAX_IMAGES_PER_ACTIVITY - images.length;
  useEffect(() => { setHint(null); setBad(null); }, [activityId]);

  const handleFiles = async (files: File[]) => {
    if (!activityId || !files.length || busy) return;
    setBusy(true);
    setHint(null);
    setBad(null);
    try {
      const take = files.slice(0, Math.max(0, room));
      const prepared = [];
      for (const f of take) prepared.push(await prepareActivityImage(f));
      const added = await addActivityImages(activityId, prepared);
      triggerLightHaptic();
      if (files.length > take.length) setHint(copyFill('每条记录最多 {0} 张，多出的没有加', MAX_IMAGES_PER_ACTIVITY));
      else if (!added.length) setHint(copyText('已经满了'));
    } catch (e) {
      setBad(e instanceof Error ? e.message : copyText('图片处理失败'));
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (id: string) => {
    await removeActivityImage(id);
    triggerLightHaptic();
  };

  return (
    <>
      <SheetModal isOpen={!!activityId} onClose={onClose} title={title ?? '记录图片'}>
        <Shots
          big pics={images.map((im) => ({ id: im.id, src: im.thumbDataUrl }))} onOpen={setLightbox} onDrop={(i) => setGone(images[i]?.id ?? null)}
          add={room > 0 ? { label: busy ? '处理中…' : <>还可 {room} 张</>, aria: '添加图片', busy, onTap: () => fileRef.current?.click() } : undefined}
        />
        {hint && <FormNote>{hint}</FormNote>}
        {bad && <FormError>{bad}</FormError>}
        {!images.length && <p className="mt-4 text-[13px] font-medium leading-relaxed opacity-80">这条记录还没有图片。图片只存在本机，不上云，可在「账号与数据」单独导出图片包。</p>}
        <input
          ref={fileRef} type="file" accept="image/*" multiple className="hidden"
          // 先拷出文件再清 value（Chromium 清 value 会原地清空 FileList）
          onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; void handleFiles(files); }}
        />
      </SheetModal>
      <ConfirmDialog
        isOpen={!!gone} title="删掉这张图？" description="图片只存在这台设备上，删了找不回来。" tone="danger" confirmText="删除"
        onConfirm={() => { if (gone) void handleRemove(gone); setGone(null); }} onCancel={() => setGone(null)}
      />
      {lightbox !== null && images[lightbox] && (
        <ImageLightbox
          images={images}
          index={lightbox}
          onIndexChange={setLightbox}
          onClose={() => setLightbox(null)}
          onDeleted={() => setLightbox((v) => (v === null || images.length <= 1 ? null : Math.max(0, Math.min(v, images.length - 2))))}
        />
      )}
    </>
  );
}
