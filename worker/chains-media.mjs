// Chain media: photos and videos for rings, cast stories and chain bubbles, kept in Workers KV (binding MEDIA).
//   POST /api/chains/media?type=<mime>   raw bytes in the body (signed in). Returns { url, kind, bytes }.
//   GET  /api/chains/media/:id           serves the bytes; honors Range so iOS Safari can play video.
// Keys are random uuids (unguessable links, like Line photo links). No blur, no transcoding: we store what the phone sends.

export const MEDIA_TYPES = {
  "video/mp4": "video", "video/quicktime": "video", "video/webm": "video",
  "image/jpeg": "image", "image/png": "image", "image/webp": "image",
};
export const VIDEO_MAX = 25 * 1024 * 1024 - 64 * 1024; // KV values cap at 25 MiB
export const IMAGE_MAX = 8 * 1024 * 1024;

/** Check the first bytes match the claimed type, so a renamed file can't pass as a video. */
export function sniffOk(type, u8) {
  const at = (i, ...b) => b.every((x, k) => u8[i + k] === x);
  if (type === "video/mp4" || type === "video/quicktime") return u8.length > 12 && at(4, 0x66, 0x74, 0x79, 0x70); // ....ftyp
  if (type === "video/webm") return at(0, 0x1a, 0x45, 0xdf, 0xa3);
  if (type === "image/jpeg") return at(0, 0xff, 0xd8, 0xff);
  if (type === "image/png") return at(0, 0x89, 0x50, 0x4e, 0x47);
  if (type === "image/webp") return at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50);
  return false;
}

/** "bytes=a-b" -> [start, end] inclusive, or null when absent/unsatisfiable. */
export function parseRange(h, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(h || "").trim());
  if (!m || (m[1] === "" && m[2] === "")) return null;
  let a, b;
  if (m[1] === "") { const n = Number(m[2]); a = Math.max(0, size - n); b = size - 1; }
  else { a = Number(m[1]); b = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1); }
  if (!(a <= b) || a >= size) return "bad";
  return [a, b];
}

const ID = /^\/api\/chains\/media\/([0-9a-f-]{36})$/;

export async function handleChainMedia(req, env, p, url, h) {
  const { currentUser, json, fail, limited } = h;
  if (p === "/api/chains/media") {
    if (req.method !== "POST") return fail(req, 405, "POST a photo or video");
    const u = await currentUser(req, env);
    if (!u) return fail(req, 401, "Sign in first");
    if (!env.MEDIA) return fail(req, 503, "Media uploads aren't set up yet");
    const type = String(url.searchParams.get("type") || "").toLowerCase().split(";")[0].trim();
    const kind = MEDIA_TYPES[type];
    if (!kind) return fail(req, 400, "Send an MP4, MOV, WebM, JPEG, PNG or WebP");
    const max = kind === "video" ? VIDEO_MAX : IMAGE_MAX;
    const len = Number(req.headers.get("content-length") || 0);
    if (len > max) return fail(req, 413, kind === "video" ? "Videos can be up to 25 MB. Try a shorter clip." : "Photos can be up to 8 MB.");
    if (limited && limited("chainmedia:" + u.id, 20)) return fail(req, 429, "Slow down a little");
    const buf = await req.arrayBuffer();
    if (!buf.byteLength) return fail(req, 400, "That file is empty");
    if (buf.byteLength > max) return fail(req, 413, kind === "video" ? "Videos can be up to 25 MB. Try a shorter clip." : "Photos can be up to 8 MB.");
    if (!sniffOk(type, new Uint8Array(buf, 0, Math.min(16, buf.byteLength)))) return fail(req, 400, "That file doesn't look like a " + kind);
    const id = crypto.randomUUID();
    await env.MEDIA.put("cm/" + id, buf, { metadata: { ct: type, by: u.id, at: new Date().toISOString(), size: buf.byteLength } });
    return json(req, { url: url.origin + "/api/chains/media/" + id, kind, bytes: buf.byteLength }, 201);
  }
  const m = ID.exec(p);
  if (!m) return null;
  if (req.method !== "GET" && req.method !== "HEAD") return fail(req, 405, "GET only");
  if (!env.MEDIA) return fail(req, 404, "Not found");
  const got = await env.MEDIA.getWithMetadata("cm/" + m[1], { type: "arrayBuffer", cacheTtl: 3600 });
  if (!got || !got.value) return fail(req, 404, "Not found");
  const buf = got.value, size = buf.byteLength, ct = (got.metadata && got.metadata.ct) || "application/octet-stream";
  const base = { "content-type": ct, "accept-ranges": "bytes", "cache-control": "public, max-age=31536000, immutable", "access-control-allow-origin": "*", "access-control-expose-headers": "content-range, content-length, accept-ranges", "x-content-type-options": "nosniff" };
  const r = parseRange(req.headers.get("range"), size);
  if (r === "bad") return new Response(null, { status: 416, headers: { ...base, "content-range": "bytes */" + size } });
  if (r) {
    const [a, b] = r;
    return new Response(req.method === "HEAD" ? null : buf.slice(a, b + 1), { status: 206, headers: { ...base, "content-range": "bytes " + a + "-" + b + "/" + size, "content-length": String(b - a + 1) } });
  }
  return new Response(req.method === "HEAD" ? null : buf, { status: 200, headers: { ...base, "content-length": String(size) } });
}
