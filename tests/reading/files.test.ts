import { deflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { delivery, genderOf } from "@/features/reading/speech";
import { Zip } from "@/features/reading/zip";

/** A small zip file, one entry packed and one not. */
function zipOf(files: Record<string, { text: string; packed: boolean }>): Uint8Array<ArrayBuffer> {
  const parts: Buffer[] = [];
  const list: Buffer[] = [];
  let at = 0;
  for (const [name, f] of Object.entries(files)) {
    const body = f.packed ? deflateRawSync(f.text) : Buffer.from(f.text);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(f.packed ? 8 : 0, 10);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(Buffer.byteLength(f.text), 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(at, 42);
    parts.push(head, Buffer.from(name), body);
    list.push(entry, Buffer.from(name));
    at += 30 + name.length + body.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(at, 16);
  return new Uint8Array(Buffer.concat([...parts, ...list, end]));
}

describe("the files inside an EPUB", () => {
  it("reads packed and plain files", async () => {
    const long = "கதை தொடங்குகிறது. ".repeat(500);
    const zip = Zip.open(zipOf({ mimetype: { text: "application/epub+zip", packed: false }, "a/b.xhtml": { text: long, packed: true } }));
    expect(await zip.text("mimetype")).toBe("application/epub+zip");
    expect(await zip.text("a/b.xhtml")).toBe(long);
    expect(await zip.text("nothing")).toBeNull();
  });
  it("refuses what is not a zip file", () => {
    expect(() => Zip.open(new Uint8Array(100))).toThrow();
  });
});

describe("the way of reading aloud", () => {
  const plain = { rate: 1, pitch: 1 };
  it("is steady in Natural, and changes with the sentence in Expressive", () => {
    expect(delivery("He left.", { ...plain, style: "NATURAL" })).toMatchObject({ rate: 1, pitch: 1 });
    const asks = delivery("Did he leave?", { ...plain, style: "EXPRESSIVE" });
    expect(asks.pitch).toBeGreaterThan(delivery("He left.", { ...plain, style: "EXPRESSIVE" }).pitch);
  });
  it("rests longer and reads slower in Calm, and stays inside what voices can do", () => {
    expect(delivery("He left.", { ...plain, style: "CALM" }).rest).toBeGreaterThan(delivery("He left.", { ...plain, style: "NATURAL" }).rest);
    expect(delivery("Run!", { rate: 2.5, pitch: 2, style: "EXPRESSIVE" })).toMatchObject({ rate: 2.5, pitch: 2 });
  });
  it("knows a voice's type only from its name", () => {
    expect(genderOf("Microsoft Heera - English (India)")).toBe("female");
    expect(genderOf("Google UK English Male")).toBe("male");
    expect(genderOf("en-in-x-end-local")).toBeNull();
  });
});
