import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { crc32, deflateRaw, zipEntry, zipFiles, zipSize, type ZipEntry } from '@/utils/zip';

const dec = new TextDecoder();
/** 照规范从尾巴往回读：目录 → 每份的本地头 → 内容（压过的解开、对校验） */
function unzip(bytes: Uint8Array): Array<{ name: string; text: string; method: number; at: string }> {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), end = bytes.length - 22;
  expect(v.getUint32(end, true)).toBe(0x06054b50);
  const n = v.getUint16(end + 10, true), dirSize = v.getUint32(end + 12, true), dir = v.getUint32(end + 16, true);
  expect(dir + dirSize).toBe(end);
  let p = dir;
  return Array.from({ length: n }, () => {
    expect(v.getUint32(p, true)).toBe(0x02014b50);
    const flags = v.getUint16(p + 8, true), method = v.getUint16(p + 10, true), time = v.getUint16(p + 12, true), date = v.getUint16(p + 14, true);
    const crc = v.getUint32(p + 16, true), size = v.getUint32(p + 20, true), raw = v.getUint32(p + 24, true), len = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
    expect(flags & 0x0800).toBe(0x0800);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + len));
    p += 46 + len;
    expect(v.getUint32(at, true)).toBe(0x04034b50);
    // 本地头和目录里写的是同一份
    expect([v.getUint16(at + 8, true), v.getUint32(at + 14, true), v.getUint32(at + 18, true), v.getUint32(at + 22, true), v.getUint16(at + 26, true)]).toEqual([method, crc, size, raw, len]);
    const body = bytes.subarray(at + 30 + len, at + 30 + len + size), data = method === 8 ? new Uint8Array(inflateRawSync(body)) : body;
    expect(data.length).toBe(raw);
    expect(crc32(data)).toBe(crc);
    const pad = (x: number) => String(x).padStart(2, '0');
    return { name, text: dec.decode(data), method, at: `${1980 + (date >> 9)}-${pad((date >> 5) & 15)}-${pad(date & 31)} ${pad(time >> 11)}:${pad((time >> 5) & 63)}` };
  });
}
const squeeze = async (raw: Uint8Array) => { const out = new Uint8Array(deflateRawSync(raw)); return out.length < raw.length ? out : null; };
const AT = new Date(2026, 11, 25, 21, 7, 30);
const LONG = '日期,内容\r\n'.concat('2026-12-25,跑步五公里\r\n'.repeat(400));

describe('压缩包', () => {
  it('校验码和标准答案一致', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });

  it('几份装一起：名字、内容、时间都读得回来；压得动的压，压不动的原样放', async () => {
    const list = [await zipEntry('成长记录.csv', LONG, AT, squeeze), await zipEntry('短.md', '# 一', AT, squeeze), await zipEntry('空.csv', '', AT, squeeze)];
    const zip = zipFiles(list), back = unzip(zip);
    expect(zip.length).toBe(zipSize(list));
    expect(back.map(x => [x.name, x.method])).toEqual([['成长记录.csv', 8], ['短.md', 0], ['空.csv', 0]]);
    expect(back[0].text).toBe(LONG);
    expect(back[1].text).toBe('# 一');
    expect(back[2].text).toBe('');
    expect(back[0].at).toBe('2026-12-25 21:07');
    expect(zip.length).toBeLessThan(LONG.length / 4);
  });

  it('老 WebView 没有自带的压缩：全部原样放，照样打得开', async () => {
    const list: ZipEntry[] = [await zipEntry('a.csv', LONG, AT, async () => null)];
    expect(unzip(zipFiles(list))).toEqual([{ name: 'a.csv', text: LONG, method: 0, at: '2026-12-25 21:07' }]);
  });

  it('系统自带的压缩：有就用，没有给 null（不抛）', async () => {
    const raw = new TextEncoder().encode(LONG), out = await deflateRaw(raw);
    if (out) expect(dec.decode(inflateRawSync(out))).toBe(LONG);
    const g = globalThis as { CompressionStream?: unknown }, keep = g.CompressionStream;
    try {
      g.CompressionStream = undefined;
      expect(await deflateRaw(raw)).toBeNull();
      g.CompressionStream = class { constructor() { throw new TypeError('Unsupported format'); } };
      expect(await deflateRaw(raw)).toBeNull();
    } finally { g.CompressionStream = keep; }
  });

  it('一份都没有也是个合法的空包', () => { expect(unzip(zipFiles([]))).toEqual([]); });
});
