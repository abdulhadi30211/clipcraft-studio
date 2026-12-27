import { Blob as NodeBlob } from "node:buffer";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const page = readFileSync(resolve(process.cwd(), "public/clipper/index.html"), "utf8");

function between(start: string, end: string): string {
  const a = page.indexOf(start);
  const b = page.indexOf(end, a);
  if (a < 0 || b < 0) throw new Error(`not found: ${start}`);
  return page.slice(a, b);
}

describe("clipper page", () => {
  it("writes the real length into a recorded WebM clip", async () => {
    const source = between("function p3FixWebmDuration(", "/* any player in the page");
    // the page's own function, run with Node's Blob (the test DOM's Blob cannot be read back)
    const fix = new Function("Blob", `${source}; return p3FixWebmDuration;`)(NodeBlob) as (
      blob: NodeBlob,
      ms: number,
    ) => Promise<NodeBlob>;
    // EBML header, Segment of unknown size, Info with a 1 ms timecode scale, then a Cluster id
    const bytes = new Uint8Array([
      0x1a,
      0x45,
      0xdf,
      0xa3,
      0x84,
      0x42,
      0x82,
      0x81,
      0x00,
      0x18,
      0x53,
      0x80,
      0x67,
      0x01,
      0xff,
      0xff,
      0xff,
      0xff,
      0xff,
      0xff,
      0xff,
      0x15,
      0x49,
      0xa9,
      0x66,
      0x87,
      0x2a,
      0xd7,
      0xb1,
      0x83,
      0x0f,
      0x42,
      0x40,
      0x1f,
      0x43,
      0xb6,
      0x75,
      0x01,
      0xff,
      0xff,
      0xff,
      0xff,
      0xff,
      0xff,
      0xff,
      ...new Array<number>(32).fill(0),
    ]);
    const fixed = new Uint8Array(await (await fix(new NodeBlob([bytes]), 22_600)).arrayBuffer());
    expect(fixed.length).toBe(bytes.length + 18);
    let at = -1;
    for (let i = 0; i < fixed.length - 10; i++) {
      if (fixed[i] === 0x44 && fixed[i + 1] === 0x89 && fixed[i + 2] === 0x88) at = i;
    }
    expect(at).toBeGreaterThan(0);
    expect(new DataView(fixed.buffer).getFloat64(at + 3)).toBe(22_600);
  });

  it("shows no Roman Urdu in the English page text", () => {
    const body = between("<body", "/* ===== interface language");
    const text = body.replace(/<[^>]+>/g, " ");
    const urdu = text.match(/\b(karein|dabayein|hain|nahi|aap ke|khud|tayyar|ho gaya|chalega)\b/gi);
    expect(urdu).toBeNull();
  });

  it("keeps a Roman Urdu version for every fixed English sentence", () => {
    const pairs = JSON.parse(between("var UI_TEXT_PAIRS = ", ";\nvar UI_ATTR_PAIRS").slice(20)) as [
      string,
      string,
    ][];
    expect(pairs.length).toBeGreaterThan(200);
    for (const [en, ur] of pairs) {
      expect(en.length).toBeGreaterThan(0);
      expect(ur.length).toBeGreaterThan(0);
    }
  });
});
