import { describe, expect, it } from 'vitest';
import { buildAlbums, ALBUM_GAP_MS, type AlbumMessage } from '@/utils/navigatorAlbums';

let t = 1_000_000;
const user = (id: string, o: Partial<AlbumMessage> & { gap?: number } = {}): AlbumMessage => {
  t += o.gap ?? 1;
  return { id, role: 'user', createdAt: t, sessionId: 's1', text: o.text ?? '', imageDataUrl: o.imageDataUrl, ...('sessionId' in o ? { sessionId: o.sessionId } : {}) };
};
const img = (id: string, o: Partial<AlbumMessage> & { gap?: number } = {}) => user(id, { imageDataUrl: `data:${id}`, ...o });
const cat = (id: string, gap = 5000): AlbumMessage => { t += gap; return { id, role: 'cat', createdAt: t, sessionId: 's1', text: '嗯' }; };

const ids = (ms: AlbumMessage[] | undefined) => (ms ?? []).map((m) => m.id);

describe('buildAlbums：一次发出的多张图并成一组', () => {
  it('三张图 + 文字跟在最后一张：并成一组，由最后一条代表', () => {
    const ms = [cat('c0'), img('a', { gap: 9000 }), img('b'), img('c', { text: '看看这几张' }), cat('c1')];
    const al = buildAlbums(ms);
    expect([...al.byTail.keys()]).toEqual(['c']);
    expect(ids(al.byTail.get('c'))).toEqual(['a', 'b', 'c']);
    expect([...al.hidden]).toEqual(['a', 'b']);
  });

  it('单张图不成组', () => {
    const al = buildAlbums([cat('c0'), img('a', { gap: 9000, text: '一张' }), cat('c1')]);
    expect(al.byTail.size).toBe(0);
    expect(al.hidden.size).toBe(0);
  });

  it('隔了几秒分开发的两张图：各是各的泡', () => {
    const al = buildAlbums([img('a', { gap: 9000 }), img('b', { gap: 4000 })]);
    expect(al.byTail.size).toBe(0);
    expect(al.hidden.size).toBe(0);
  });

  it('紧挨着的门槛：刚好在门槛内并、超过就不并', () => {
    expect(buildAlbums([img('a', { gap: 9000 }), img('b', { gap: ALBUM_GAP_MS })]).byTail.has('b')).toBe(true);
    expect(buildAlbums([img('a', { gap: 9000 }), img('b', { gap: ALBUM_GAP_MS + 1 })]).byTail.size).toBe(0);
  });

  it('带文字的那条只能是组里最后一条：后面再来的图另起一组', () => {
    // 第一次发：a b（文字在 b）；紧接着（同一毫秒级）不可能再有图——这里造一个极端：b 带字后面又挨着两张
    const ms = [img('a', { gap: 9000 }), img('b', { text: '第一批' }), img('c'), img('d')];
    const al = buildAlbums(ms);
    expect(ids(al.byTail.get('b'))).toEqual(['a', 'b']);
    expect(ids(al.byTail.get('d'))).toEqual(['c', 'd']);
    expect([...al.hidden].sort()).toEqual(['a', 'c']);
  });

  it('中间夹了一条纯文字：断开', () => {
    const ms = [img('a', { gap: 9000 }), user('txt', { text: '中间一句' }), img('b'), img('c')];
    const al = buildAlbums(ms);
    expect(al.byTail.has('a')).toBe(false);
    expect(ids(al.byTail.get('c'))).toEqual(['b', 'c']);
  });

  it('助手的话、卡片不进组，也会把组断开', () => {
    const ms: AlbumMessage[] = [img('a', { gap: 9000 }), { id: 'k', role: 'card', createdAt: (t += 1), sessionId: 's1' }, img('b')];
    const al = buildAlbums(ms);
    expect(al.byTail.size).toBe(0);
  });

  it('不同会话的不并（上拉出来的前几天的图，和今天的挨不上）', () => {
    const ms = [img('a', { gap: 9000, sessionId: 'old' }), img('b', { sessionId: 's1' })];
    expect(buildAlbums(ms).byTail.size).toBe(0);
  });

  it('两次各发两张：两组', () => {
    const ms = [img('a', { gap: 9000 }), img('b'), cat('c1'), img('c', { gap: 9000 }), img('d', { text: '再来两张' })];
    const al = buildAlbums(ms);
    expect(ids(al.byTail.get('b'))).toEqual(['a', 'b']);
    expect(ids(al.byTail.get('d'))).toEqual(['c', 'd']);
  });

  it('六张：一组六条，前五条隐藏', () => {
    const ms = [img('1', { gap: 9000 }), img('2'), img('3'), img('4'), img('5'), img('6')];
    const al = buildAlbums(ms);
    expect(ids(al.byTail.get('6'))).toEqual(['1', '2', '3', '4', '5', '6']);
    expect(al.hidden.size).toBe(5);
  });
});
