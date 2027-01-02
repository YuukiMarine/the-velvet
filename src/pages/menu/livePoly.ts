/**
 * 菜单高亮的活多边形（12-31 作者：高亮那几块的顶点要各走各的，照长按助手那圈轮盘的做法）。
 * 每个顶点有自己能走的一小块地方，隔 0.13 秒各挑一个新落点，每帧朝它追 0.18 成——和 P3Highlight / P4Highlight / P5Highlight 同一副节奏。
 * 菜单上的比轮盘大得多，蓝、黄两套按作者的意思放慢了一点（GENTLE）；红的没动。
 * 那边是一条 svg，这里要连字一起裁（切到的部分翻色），所以改的是 clip-path；几个元素可以共用一副顶点，边就对得上。
 * 离开菜单、关了动效就停，停在样式里写的那个形状。
 */
import { useEffect, type RefObject } from 'react';
import { usePageLive } from '@/ui/pageLive';
import { useBoldness } from '@/utils/boldness';
import { lerpK, startLowFpsLoop } from '@/utils/rafThrottle';

/** 一个顶点能走到哪：x 从几到几、y 从几到几，都是百分比，别出 0…100（外面没有东西可露，会被切成怪形状） */
type Box = [x0: number, x1: number, y0: number, y1: number];
export interface LivePoly { /** 哪些元素用这一副顶点 */ on: string; box: Box[] }

const aim = (box: Box[]) => box.flatMap(([a, b, c, d]) => [a + Math.random() * (b - a), c + Math.random() * (d - c)]);
const shape = (p: number[]) => { let s = ''; for (let i = 0; i < p.length; i += 2) s += `${i ? ',' : ''}${p[i].toFixed(1)}% ${p[i + 1].toFixed(1)}%`; return `polygon(${s})`; };

/** 慢几成：1.2 = 每一步多等两成、追得也慢两成 */
export const GENTLE = 1.2;

/** key 一变（换了一行）就重新去找元素 */
export const useLivePoly = (host: RefObject<HTMLElement>, polys: LivePoly[], live: boolean, key: string, slow = 1) => {
  const bold = useBoldness(), front = usePageLive();
  useEffect(() => {
    const root = host.current;
    if (!root || !live || !bold || !front) return;
    const sets = polys.map(({ on, box }) => ({ els: [...root.querySelectorAll<HTMLElement>(on)], box, cur: aim(box), to: aim(box), last: 0, was: '' }));
    const stop = startLowFpsLoop(root, 60, (t, dt) => {
      const k = lerpK(0.18 / slow, dt);
      for (const s of sets) {
        if (t - s.last > 130 * slow) { s.to = aim(s.box); s.last = t; }
        for (let i = 0; i < s.cur.length; i++) s.cur[i] += (s.to[i] - s.cur[i]) * k;
        const now = shape(s.cur);
        if (now !== s.was) { s.was = now; for (const el of s.els) el.style.clipPath = now; }
      }
    });
    return () => { stop(); for (const s of sets) for (const el of s.els) el.style.clipPath = ''; };
  }, [host, polys, live, bold, front, key, slow]);
};
