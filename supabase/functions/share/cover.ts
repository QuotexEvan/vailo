// Covers are uploaded by uploadImage. Never follow user-supplied external URLs,
// redirects, transformations or paths outside this project's covers bucket.
const COVER = /^\/storage\/v1\/object\/public\/covers\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\/\d+\.(?:jpg|png|webp)$/i;
const MAX_BYTES = 5 * 1024 * 1024;

function isImage(data: Uint8Array, type: string) {
  const matches = (offset: number, ...bytes: number[]) => bytes.every((v, i) => data[offset + i] === v);
  if (type === 'image/jpeg') return matches(0, 255, 216, 255);
  if (type === 'image/png') return matches(0, 137, 80, 78, 71, 13, 10, 26, 10);
  return type === 'image/webp' && matches(0, 82, 73, 70, 70) && matches(8, 87, 69, 66, 80);
}

export async function fetchCover(raw: string, project: string) {
  const url = new URL(raw);
  if (url.origin !== new URL(project).origin || url.username || url.password ||
      url.search || url.hash || !COVER.test(url.pathname)) return null;
  const res = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) });
  const type = res.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (!res.ok || !res.body || !type || !['image/jpeg', 'image/png', 'image/webp'].includes(type) ||
      Number(res.headers.get('content-length')) > MAX_BYTES) {
    await res.body?.cancel();
    return null;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return isImage(bytes, type) ? { bytes, type } : null;
}
