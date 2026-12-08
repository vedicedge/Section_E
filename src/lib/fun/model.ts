/**
 * Fun corner rules, kept free of the database so they can be unit-tested: which lanes and reactions
 * exist, what an upload must look like, and how names and captions are shown.
 */

export type FunLane = 'section' | 'ooc' | 'sticker';
export type FunReaction = 'laugh' | 'fire' | 'skull';
export type FunStatus = 'pending' | 'live' | 'declined';
export type FunMime = 'image/webp' | 'image/jpeg' | 'image/png';

export const FUN_LANES: { id: FunLane; label: string; blurb: string }[] = [
  { id: 'section', label: 'From Section E', blurb: 'Memes about things that happened in class' },
  { id: 'ooc', label: 'Out of context', blurb: 'Anything funny, not about class' },
  { id: 'sticker', label: 'Stickers', blurb: 'Cut-outs for the WhatsApp groups' },
];
export const FUN_REACTIONS: { id: FunReaction; emoji: string; label: string }[] = [
  { id: 'laugh', emoji: '😂', label: 'Laughing' },
  { id: 'fire', emoji: '🔥', label: 'Fire' },
  { id: 'skull', emoji: '💀', label: 'Dead' },
];

export const MAX_IMAGE_BYTES = 150 * 1024;
export const MAX_CAPTION = 140;
export const DAILY_POST_LIMIT = 5;
export const STICKER_SIZE = 512;

export function isFunLane(v: unknown): v is FunLane {
  return v === 'section' || v === 'ooc' || v === 'sticker';
}
export function isFunReaction(v: unknown): v is FunReaction {
  return v === 'laugh' || v === 'fire' || v === 'skull';
}

/** A problem with what the student sent; the API turns it into a 422 with this message. */
export class FunInputError extends Error {}

export interface ImageInfo {
  mime: FunMime;
  width: number;
  height: number;
}

const ascii = (b: Uint8Array, at: number, s: string) => [...s].every((c, i) => b[at + i] === c.charCodeAt(0));

/** Works out the real type and size of an image from its bytes; null for anything else (SVG, PDF…). */
export function sniffImage(b: Uint8Array): ImageInfo | null {
  const ok = (mime: FunMime, width: number, height: number): ImageInfo | null => (width > 0 && height > 0 ? { mime, width, height } : null);
  const be32 = (at: number) => ((b[at]! << 24) | (b[at + 1]! << 16) | (b[at + 2]! << 8) | b[at + 3]!) >>> 0;

  // PNG: signature, then the IHDR chunk with width and height.
  if (b.length >= 24 && b[0] === 0x89 && ascii(b, 1, 'PNG') && ascii(b, 12, 'IHDR')) return ok('image/png', be32(16), be32(20));

  // JPEG: walk the segments to the first start-of-frame marker.
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1]!;
      if (marker === 0xff) {
        i += 1;
        continue;
      }
      const len = (b[i + 2]! << 8) | b[i + 3]!;
      const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
      if (isSof) return ok('image/jpeg', (b[i + 7]! << 8) | b[i + 8]!, (b[i + 5]! << 8) | b[i + 6]!);
      if (len < 2) return null;
      i += 2 + len;
    }
    return null;
  }

  // WebP: RIFF container; the first chunk says which flavour it is.
  if (b.length >= 25 && ascii(b, 0, 'RIFF') && ascii(b, 8, 'WEBP')) {
    const le24 = (at: number) => b[at]! | (b[at + 1]! << 8) | (b[at + 2]! << 16);
    if (b.length < 30 && !ascii(b, 12, 'VP8L')) return null;
    if (ascii(b, 12, 'VP8X')) return ok('image/webp', le24(24) + 1, le24(27) + 1);
    if (ascii(b, 12, 'VP8L') && b[20] === 0x2f) {
      const bits = (b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24)) >>> 0;
      return ok('image/webp', (bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
    if (ascii(b, 12, 'VP8 ') && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) {
      return ok('image/webp', (b[26]! | (b[27]! << 8)) & 0x3fff, (b[28]! | (b[29]! << 8)) & 0x3fff);
    }
  }
  return null;
}

/** Checks an upload for a lane: a real image, small enough, and stickers exactly 512×512 WebP or PNG. */
export function validateUpload(lane: FunLane, bytes: Uint8Array): ImageInfo {
  if (bytes.length === 0) throw new FunInputError('Choose an image to post.');
  if (bytes.length > MAX_IMAGE_BYTES) throw new FunInputError('That image is too big. Try a smaller one.');
  const info = sniffImage(bytes);
  if (!info) throw new FunInputError('That file isn’t a JPG, PNG or WebP image.');
  // WebP is what WhatsApp wants; PNG is allowed because Safari can't encode WebP. JPEG has no transparency.
  if (lane === 'sticker' && (info.mime === 'image/jpeg' || info.width !== STICKER_SIZE || info.height !== STICKER_SIZE)) {
    throw new FunInputError('Stickers must be 512×512 with a see-through background. Upload it again from the Fun corner page.');
  }
  return info;
}

/** "Aarav Mehta" → "Aarav M.": the name shown on posts. */
export function displayName(full: string): string {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
  if (parts.length === 0) return 'Someone';
  if (parts.length === 1) return cap(parts[0]!);
  return `${cap(parts[0]!)} ${parts[parts.length - 1]!.charAt(0).toUpperCase()}.`;
}

export function cleanCaption(input: unknown): string | null {
  const text = typeof input === 'string' ? input.replace(/\s+/g, ' ').trim() : '';
  if (!text) return null;
  if (text.length > MAX_CAPTION) throw new FunInputError(`Keep the caption to ${MAX_CAPTION} characters.`);
  return text;
}
