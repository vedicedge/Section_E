import { describe, expect, it } from 'vitest';
import { FunInputError, MAX_CAPTION, MAX_IMAGE_BYTES, cleanCaption, displayName, sniffImage, validateUpload } from '@/lib/fun/model';

const u32be = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u32le = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const u24le = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255];

function png(w: number, h: number, pad = 0): Uint8Array {
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...u32be(13), 0x49, 0x48, 0x44, 0x52, ...u32be(w), ...u32be(h), 8, 6, 0, 0, 0, ...new Array(pad).fill(0)]);
}
function jpeg(w: number, h: number): Uint8Array {
  // SOI, an APP0 segment to skip, then SOF2 (progressive) with the size.
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc2, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 0, 0, 0]);
}
function riff(chunk: string, body: number[]): Uint8Array {
  const fourcc = [...chunk].map((c) => c.charCodeAt(0));
  return new Uint8Array([0x52, 0x49, 0x46, 0x46, ...u32le(4 + 8 + body.length), 0x57, 0x45, 0x42, 0x50, ...fourcc, ...u32le(body.length), ...body]);
}
const webpX = (w: number, h: number) => riff('VP8X', [0x10, 0, 0, 0, ...u24le(w - 1), ...u24le(h - 1)]);
const webpLossy = (w: number, h: number) => riff('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, w & 255, (w >> 8) & 0x3f, h & 255, (h >> 8) & 0x3f]);
function webpLossless(w: number, h: number): Uint8Array {
  const bits = (w - 1) | ((h - 1) << 14);
  return riff('VP8L', [0x2f, ...u32le(bits)]);
}

describe('sniffImage', () => {
  it('reads PNG, JPEG and all three WebP flavours with their size', () => {
    expect(sniffImage(png(600, 400))).toEqual({ mime: 'image/png', width: 600, height: 400 });
    expect(sniffImage(jpeg(1280, 720))).toEqual({ mime: 'image/jpeg', width: 1280, height: 720 });
    expect(sniffImage(webpX(512, 512))).toEqual({ mime: 'image/webp', width: 512, height: 512 });
    expect(sniffImage(webpLossy(800, 450))).toEqual({ mime: 'image/webp', width: 800, height: 450 });
    expect(sniffImage(webpLossless(300, 200))).toEqual({ mime: 'image/webp', width: 300, height: 200 });
  });
  it('rejects anything else, including SVG text and truncated files', () => {
    expect(sniffImage(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sniffImage(png(10, 10).slice(0, 12))).toBeNull();
    expect(sniffImage(new Uint8Array())).toBeNull();
    expect(sniffImage(png(0, 10))).toBeNull();
  });
});

describe('validateUpload', () => {
  it('accepts a meme of any shape', () => {
    expect(validateUpload('section', png(600, 400))).toEqual({ mime: 'image/png', width: 600, height: 400 });
    expect(validateUpload('ooc', webpLossy(1280, 900)).mime).toBe('image/webp');
  });
  it('rejects non-images and files that are too big', () => {
    expect(() => validateUpload('section', new TextEncoder().encode('<svg/>'))).toThrow(FunInputError);
    expect(() => validateUpload('section', png(600, 400, MAX_IMAGE_BYTES))).toThrow(/too big/);
  });
  it('only takes 512×512 stickers with transparency (WebP, or PNG from browsers that can’t make WebP)', () => {
    expect(validateUpload('sticker', webpX(512, 512))).toEqual({ mime: 'image/webp', width: 512, height: 512 });
    expect(validateUpload('sticker', png(512, 512))).toEqual({ mime: 'image/png', width: 512, height: 512 });
    expect(() => validateUpload('sticker', webpX(300, 300))).toThrow('Stickers must be 512×512');
    expect(() => validateUpload('sticker', jpeg(512, 512))).toThrow('Stickers must be 512×512');
  });
});

describe('displayName', () => {
  it('shows first name and last initial', () => {
    expect(displayName('Aarav Mehta')).toBe('Aarav M.');
    expect(displayName('gajanan shivaji rahane')).toBe('Gajanan R.');
    expect(displayName('  Cher ')).toBe('Cher');
  });
});

describe('cleanCaption', () => {
  it('trims, collapses spaces and allows none', () => {
    expect(cleanCaption('  CF   lecture,\n Tuesday ')).toBe('CF lecture, Tuesday');
    expect(cleanCaption('')).toBeNull();
    expect(cleanCaption(undefined)).toBeNull();
    expect(cleanCaption('x'.repeat(MAX_CAPTION))).toHaveLength(MAX_CAPTION);
    expect(() => cleanCaption('x'.repeat(MAX_CAPTION + 1))).toThrow(FunInputError);
  });
});
