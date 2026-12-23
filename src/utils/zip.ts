/**
 * zip.ts — 把几份文件装进一个压缩包（第 38 批 ff，导出用）。
 *
 * 只写不读，够用就好：每份 deflate 压过的才标 8，压不动 / 老 WebView 没有 CompressionStream 就原样装（标 0），
 * 两种任何解压软件都认。文件名按 UTF-8 写并打上标记（第 11 位），中文名在 Windows / macOS / 手机上都不乱码。
 * 单个文件和总大小都到不了 4 GB，不写 zip64。
 */
const CRC_TABLE = ((): Uint32Array => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** 备好的一份：装包只剩下拼接 */
export interface ZipEntry { name: Uint8Array; crc: number; rawSize: number; data: Uint8Array; deflated: boolean; at: Date }

type Squeeze = (raw: Uint8Array) => Promise<Uint8Array | null>;

/** 用系统自带的压缩；没有、认不得这个格式、压完反而更大 → null（那就原样装） */
export const deflateRaw: Squeeze = async (raw) => {
  try {
    const CS = (globalThis as { CompressionStream?: new (f: string) => { readable: ReadableStream<Uint8Array>; writable: WritableStream<Uint8Array> } }).CompressionStream;
    if (!CS || !raw.length) return null;
    const cs = new CS('deflate-raw'), w = cs.writable.getWriter();
    void w.write(raw).catch(() => undefined);
    void w.close().catch(() => undefined);
    const out = new Uint8Array(await new Response(cs.readable).arrayBuffer());
    return out.length < raw.length ? out : null;
  } catch {
    return null;
  }
};

export async function zipEntry(name: string, content: string | Uint8Array, at: Date, squeeze: Squeeze = deflateRaw): Promise<ZipEntry> {
  const enc = new TextEncoder(), raw = typeof content === 'string' ? enc.encode(content) : content;
  const small = await squeeze(raw);
  return { name: enc.encode(name), crc: crc32(raw), rawSize: raw.length, data: small ?? raw, deflated: !!small, at };
}

const LOCAL = 30, CENTRAL = 46, END = 22;
/** 装好以后多大（一个字节不差） */
export const zipSize = (entries: ZipEntry[]): number => entries.reduce((n, e) => n + LOCAL + CENTRAL + e.name.length * 2 + e.data.length, END);

export function zipFiles(entries: ZipEntry[]): Uint8Array {
  const out = new Uint8Array(zipSize(entries)), v = new DataView(out.buffer), at: number[] = [];
  let p = 0;
  const u16 = (n: number) => { v.setUint16(p, n, true); p += 2; }, u32 = (n: number) => { v.setUint32(p, n >>> 0, true); p += 4; };
  const put = (b: Uint8Array) => { out.set(b, p); p += b.length; };
  /** 版本 / 标记 / 压缩方式 / 时间 / 校验 / 两个大小 / 名字长度：本地头和目录里是同一段 */
  const common = (e: ZipEntry) => {
    const d = e.at, y = Math.min(Math.max(d.getFullYear(), 1980), 2107);
    u16(20); u16(0x0800); u16(e.deflated ? 8 : 0);
    u16((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1));
    u16(((y - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate());
    u32(e.crc); u32(e.data.length); u32(e.rawSize); u16(e.name.length); u16(0);
  };
  for (const e of entries) { at.push(p); u32(0x04034b50); common(e); put(e.name); put(e.data); }
  const dir = p;
  entries.forEach((e, i) => { u32(0x02014b50); u16(20); common(e); u16(0); u16(0); u16(0); u32(0); u32(at[i]); put(e.name); });
  const size = p - dir;
  u32(0x06054b50); u16(0); u16(0); u16(entries.length); u16(entries.length); u32(size); u32(dir); u16(0);
  return out;
}
