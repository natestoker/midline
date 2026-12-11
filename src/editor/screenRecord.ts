// Screen recording helpers that need no browser: choosing a file type,
// labels, and giving a browser-made WebM its length.
//
// A WebM written live by MediaRecorder has no length in its header, so
// players show no total time and can't jump around in it until it has
// played through once. fixWebmDuration writes the length in.

export const MAX_RECORD_SECONDS = 600;
export const BIG_RECORDING = 25 * 1024 * 1024;

const TYPES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];
// MP4 first when asked for (a video file to hand to other people), where the
// browser can write one.
export function pickRecordType(supported: (type: string) => boolean, preferMp4 = false): string {
  const order = preferMp4 ? ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', ...TYPES] : TYPES;
  return order.find((t) => { try { return supported(t); } catch { return false; } }) ?? '';
}

export function sizeLabel(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
export function clockLabel(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// What to tell the author when sharing did not start.
export function explainRecordError(err: unknown): string {
  const name = (err as { name?: string } | null)?.name ?? '';
  if (name === 'NotAllowedError' || name === 'AbortError') return 'Nothing was shared, so nothing was recorded. Choose Start recording and pick a screen, window or tab.';
  if (name === 'NotFoundError') return 'The browser found nothing it could share.';
  if (name === 'NotReadableError') return 'The browser could not read that screen or microphone. Another app may be using it.';
  return 'The recording could not start in this browser.';
}

// ---- WebM length ------------------------------------------------------------------
const ID_EBML = 0x1a45dfa3, ID_SEGMENT = 0x18538067, ID_INFO = 0x1549a966, ID_CLUSTER = 0x1f43b675, ID_DURATION = 0x4489, ID_SCALE = 0x2ad7b1;

function readId(b: Uint8Array, pos: number): { len: number; id: number } | null {
  const first = b[pos];
  if (first === undefined || first === 0) return null;
  let len = 1, mask = 0x80;
  while (!(first & mask)) { mask >>= 1; len++; }
  if (len > 4 || pos + len > b.length) return null;
  let id = 0;
  for (let i = 0; i < len; i++) id = id * 256 + b[pos + i];
  return { len, id };
}
function readSize(b: Uint8Array, pos: number): { len: number; value: number; unknown: boolean } | null {
  const first = b[pos];
  if (first === undefined || first === 0) return null;
  let len = 1, mask = 0x80;
  while (!(first & mask)) { mask >>= 1; len++; }
  if (pos + len > b.length) return null;
  let value = first & (mask - 1), ones = value === mask - 1;
  for (let i = 1; i < len; i++) { value = value * 256 + b[pos + i]; if (b[pos + i] !== 0xff) ones = false; }
  return { len, value, unknown: ones };
}
function writeSize(n: number): number[] {
  for (let len = 1; len <= 8; len++) {
    if (n < Math.pow(2, 7 * len) - 1) {
      const out: number[] = [];
      let v = n;
      for (let i = 0; i < len; i++) { out.unshift(v % 256); v = Math.floor(v / 256); }
      out[0] |= 0x80 >> (len - 1);
      return out;
    }
  }
  return [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
}

// Returns the same bytes when the file is not a WebM of the live kind, or
// already says how long it is.
export function fixWebmDuration(bytes: Uint8Array, milliseconds: number): Uint8Array {
  if (!(milliseconds > 0)) return bytes;
  let pos = 0;
  const head = readId(bytes, pos);
  if (!head || head.id !== ID_EBML) return bytes;
  const headSize = readSize(bytes, pos + head.len);
  if (!headSize || headSize.unknown) return bytes;
  pos += head.len + headSize.len + headSize.value;
  const seg = readId(bytes, pos);
  if (!seg || seg.id !== ID_SEGMENT) return bytes;
  const segSize = readSize(bytes, pos + seg.len);
  // A segment with a stated size would need that size changed as well;
  // live recordings never state one.
  if (!segSize || !segSize.unknown) return bytes;
  pos += seg.len + segSize.len;
  while (pos < bytes.length) {
    const id = readId(bytes, pos);
    if (!id || id.id === ID_CLUSTER) return bytes;
    const size = readSize(bytes, pos + id.len);
    if (!size || size.unknown) return bytes;
    const dataStart = pos + id.len + size.len, dataEnd = dataStart + size.value;
    if (dataEnd > bytes.length) return bytes;
    if (id.id !== ID_INFO) { pos = dataEnd; continue; }
    let scale = 1_000_000;
    for (let p = dataStart; p < dataEnd;) {
      const cid = readId(bytes, p);
      const csize = cid && readSize(bytes, p + cid.len);
      if (!cid || !csize || csize.unknown) return bytes;
      const cstart = p + cid.len + csize.len;
      if (cid.id === ID_DURATION) return bytes;
      if (cid.id === ID_SCALE) { let v = 0; for (let i = 0; i < csize.value; i++) v = v * 256 + bytes[cstart + i]; if (v > 0) scale = v; }
      p = cstart + csize.value;
    }
    const duration = new Uint8Array(11);
    duration.set([0x44, 0x89, 0x88]);
    new DataView(duration.buffer).setFloat64(3, (milliseconds * 1_000_000) / scale);
    const sizeBytes = writeSize(size.value + duration.length);
    const out = new Uint8Array(pos + id.len + sizeBytes.length + size.value + duration.length + (bytes.length - dataEnd));
    let o = 0;
    out.set(bytes.subarray(0, pos + id.len), o); o += pos + id.len;
    out.set(sizeBytes, o); o += sizeBytes.length;
    out.set(bytes.subarray(dataStart, dataEnd), o); o += size.value;
    out.set(duration, o); o += duration.length;
    out.set(bytes.subarray(dataEnd), o);
    return out;
  }
  return bytes;
}

// A finished take, ready to keep: the plain file type only (a codec list
// has a comma in it, which would cut a data: address short), and a WebM
// with its length written in.
export async function sealRecording(blob: Blob, seconds: number): Promise<Blob> {
  const type = (blob.type || 'video/webm').split(';')[0];
  if (/webm/i.test(type)) {
    try {
      const fixed = fixWebmDuration(new Uint8Array(await blob.arrayBuffer()), seconds * 1000);
      return new Blob([fixed as unknown as BlobPart], { type });
    } catch { /* keep the take as recorded */ }
  }
  return new Blob([blob], { type });
}
