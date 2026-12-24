/** 灯箱壳：订阅这条记录的图，图被删光就自动收起 */
import { useEffect } from 'react';
import { ImageLightbox } from '@/components/ImageLightbox';
import { useActivityImages } from '@/utils/activityImages';

export const LightboxFor = ({ id, index, onIndex, onClose }: { id: string; index: number; onIndex: (i: number) => void; onClose: () => void }) => {
  const images = useActivityImages(id);
  useEffect(() => { if (!images.length) onClose(); }, [images.length, onClose]);
  return images.length ? <ImageLightbox images={images} index={Math.min(index, images.length - 1)} onIndexChange={onIndex} onClose={onClose} /> : null;
};
