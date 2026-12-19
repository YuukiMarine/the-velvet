/**
 * 聊天里「一次发出的多张图」怎么并成一组显示（第 38 批 d）。
 *
 * 库里仍是「一条消息一张图」——视觉转述、重试、记录卡挂图都按消息算，老版本读这些数据也不受影响。
 * 一次发出的几条由 userSend 连着推进去，时间戳一毫秒挨一毫秒；文字只在最后一条上。
 * 这里按「紧挨着、前面几条都只有图」把它们认回来：窗口里并成一块宫格，由最后一条代表整组。
 *
 * 分开发的两张图（隔了几秒）不并：那是两次发送，各是各的泡。
 */

export interface AlbumMessage {
  id: string;
  role: string;
  text?: string;
  imageDataUrl?: string;
  createdAt: number;
  sessionId?: string;
}

/** 同一次发送里相邻两条的时间差不会超过这个数（nextMsgAt 逐条 +1ms；留足余量给慢机器） */
export const ALBUM_GAP_MS = 120;

export interface Albums<T extends AlbumMessage> {
  /** 组里最后一条的 id → 整组（按发出顺序，至少两条） */
  byTail: Map<string, T[]>;
  /** 被并进别的行、自己不单独显示的消息 id */
  hidden: Set<string>;
}

export function buildAlbums<T extends AlbumMessage>(messages: T[]): Albums<T> {
  const byTail = new Map<string, T[]>();
  const hidden = new Set<string>();
  let run: T[] = [];
  const flush = () => {
    if (run.length > 1) {
      byTail.set(run[run.length - 1].id, run);
      for (const m of run.slice(0, -1)) hidden.add(m.id);
    }
    run = [];
  };
  for (const m of messages) {
    const isShot = m.role === 'user' && !!m.imageDataUrl;
    const last = run[run.length - 1];
    const joins = isShot && !!last
      && !last.text
      && m.sessionId === last.sessionId
      && m.createdAt >= last.createdAt
      && m.createdAt - last.createdAt <= ALBUM_GAP_MS;
    if (joins) {
      run.push(m);
    } else {
      flush();
      if (isShot) run = [m];
    }
  }
  flush();
  return { byTail, hidden };
}
