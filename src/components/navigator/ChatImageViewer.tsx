/**
 * ChatImageViewer —— 聊天里发出的图的全屏查看（第 38 批 d · 多图）。
 *
 * 宫格里的图是裁成方块的缩略，点开在这里整张看全；多张时左右切（按钮 / 方向键 / 横划）。
 * 点空白处、✕、返回键、Esc 关。图就是消息上那份 data URL，不过库、不联网。
 */
import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useBackHandler } from '@/utils/useBackHandler';
import { useModalA11y } from '@/utils/useModalA11y';
import { zClass } from '@/utils/zIndex';

interface Props {
  images: string[];
  index: number;
  onIndexChange: (i: number) => void;
  onClose: () => void;
}

/** 横划超过这么多像素才算翻页（再短的当成点了一下） */
const SWIPE_PX = 44;

export function ChatImageViewer({ images, index, onIndexChange, onClose }: Props) {
  const ref = useModalA11y(true, onClose, { closeOnEscape: true, trapFocus: true });
  useBackHandler(true, onClose);
  const safe = Math.min(Math.max(0, index), images.length - 1);
  const many = images.length > 1;

  const go = (d: number) => {
    const n = safe + d;
    if (n >= 0 && n < images.length) onIndexChange(n);
  };
  const goRef = useRef(go);
  goRef.current = go;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') goRef.current(-1);
      if (e.key === 'ArrowRight') goRef.current(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // 横划翻页；划过之后紧跟着的那次 click 不算「点空白处关闭」
  const startX = useRef<number | null>(null);
  const swiped = useRef(false);

  if (!images.length) return null;
  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-label={many ? `查看图片，第 ${safe + 1} 张，共 ${images.length} 张` : '查看图片'}
      data-testid="chat-image-viewer"
      className={`fixed inset-0 ${zClass.confirm} flex items-center justify-center`}
      style={{ background: 'rgba(0,0,0,0.92)', touchAction: 'pan-y' }}
      onClick={() => { if (swiped.current) { swiped.current = false; return; } onClose(); }}
      onPointerDown={(e) => { startX.current = e.clientX; swiped.current = false; }}
      onPointerUp={(e) => {
        const from = startX.current;
        startX.current = null;
        if (from === null || !many) return;
        const dx = e.clientX - from;
        if (Math.abs(dx) < SWIPE_PX) return;
        swiped.current = true;
        go(dx < 0 ? 1 : -1);
      }}
      onPointerCancel={() => { startX.current = null; }}
    >
      <img
        src={images[safe]}
        alt={many ? `第 ${safe + 1} 张图片` : '图片'}
        draggable={false}
        onClick={(e) => { e.stopPropagation(); swiped.current = false; }}
        className="max-h-[calc(100%-7rem)] max-w-full select-none object-contain"
      />
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onClose(); }}
        aria-label="关闭"
        className="absolute right-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-[15px] font-black text-white"
        style={{ top: 'calc(0.75rem + var(--app-safe-top, 0px))' }}
      >
        ✕
      </button>
      {many && (
        <>
          <div
            className="absolute left-1/2 -translate-x-1/2 rounded-full bg-white/15 px-3 py-1 text-[12px] font-black tabular-nums text-white"
            style={{ top: 'calc(1rem + var(--app-safe-top, 0px))' }}
          >
            {safe + 1} / {images.length}
          </div>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); go(-1); }}
            disabled={safe === 0}
            aria-label="上一张"
            className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-[20px] font-black text-white disabled:opacity-25"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); go(1); }}
            disabled={safe === images.length - 1}
            aria-label="下一张"
            className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white/15 text-[20px] font-black text-white disabled:opacity-25"
          >
            ›
          </button>
        </>
      )}
    </div>,
    document.body,
  );
}
