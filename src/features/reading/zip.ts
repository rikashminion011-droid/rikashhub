/** A small reader of .epub files, which are zip files: the list of what is inside, and one file at a time. */
const MAX_FILE = 60_000_000;

export class Zip {
  private constructor(
    private readonly data: Uint8Array<ArrayBuffer>,
    private readonly files: Map<string, { at: number; packed: number; size: number; method: number }>,
  ) {}
  static open(data: Uint8Array<ArrayBuffer>): Zip {
    const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
    let end = -1;
    for (let i = data.length - 22; i >= 0 && i > data.length - 66_000; i--)
      if (v.getUint32(i, true) === 0x06054b50) {
        end = i;
        break;
      }
    if (end < 0) throw new Error("not a zip file");
    const files = new Map<string, { at: number; packed: number; size: number; method: number }>();
    const count = v.getUint16(end + 10, true);
    let p = v.getUint32(end + 16, true);
    for (let i = 0; i < count && p + 46 <= data.length && v.getUint32(p, true) === 0x02014b50; i++) {
      const name = v.getUint16(p + 28, true);
      files.set(new TextDecoder().decode(data.subarray(p + 46, p + 46 + name)), { method: v.getUint16(p + 10, true), packed: v.getUint32(p + 20, true), size: v.getUint32(p + 24, true), at: v.getUint32(p + 42, true) });
      p += 46 + name + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
    return new Zip(data, files);
  }
  has(name: string) {
    return this.files.has(name);
  }
  async bytes(name: string): Promise<Uint8Array<ArrayBuffer> | null> {
    const f = this.files.get(name);
    if (!f) return null;
    if (f.size > MAX_FILE) throw new Error("a file inside is too large");
    const v = new DataView(this.data.buffer, this.data.byteOffset, this.data.byteLength);
    const from = f.at + 30 + v.getUint16(f.at + 26, true) + v.getUint16(f.at + 28, true);
    const packed = this.data.slice(from, from + f.packed);
    if (f.method === 0) return packed;
    if (f.method !== 8) throw new Error("packed in a way that is not known");
    const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
    const parts: Uint8Array[] = [];
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_FILE) throw new Error("a file inside is too large");
      parts.push(value);
    }
    const out = new Uint8Array(size);
    let at = 0;
    for (const part of parts) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  }
  async text(name: string): Promise<string | null> {
    const b = await this.bytes(name);
    return b && new TextDecoder().decode(b);
  }
}
