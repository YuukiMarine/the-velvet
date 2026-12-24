import { useEffect, useState, type RefObject } from 'react';

/**
 * 进场动作等滚到眼前才放：返回 true 时样式把动画停在第一帧（见各处的 [data-wait]），看见一次就放，之后不再管。
 * off = 关了动效，或者压根不用等；浏览器没有 IntersectionObserver 也不等，免得一直停在第一帧
 */
export const useOnSight = (ref: RefObject<HTMLElement | null>, off = false, threshold = 0.18): boolean => {
  const [wait, setWait] = useState(() => !off && typeof IntersectionObserver !== 'undefined');
  useEffect(() => {
    if (!wait || !ref.current) return;
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) setWait(false); }, { threshold });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [wait, ref, threshold]);
  return wait && !off;
};
