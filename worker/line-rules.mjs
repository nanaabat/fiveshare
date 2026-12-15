// Line length rules, shared by the worker (server checks) and the composer (src/fs/nana-line.tsx).
// Text-only Line: up to 280 characters, like a post on X.
// Line with a photo or video: one sentence that sits on one line above the media (42 characters fits the
// 343pt caption box at a 393pt-wide phone in Inter 0.98rem); anything longer continues as the next line(s).

export const LINE_LIMITS = Object.freeze({ media: 42, text: 280 });

// Words that end in a period without ending the sentence ("vs.", "st.", "dec.", "a.m.").
const ABBR = /(?:^|[\s(])(?:vs|v|st|mr|mrs|ms|dr|jr|sr|no|ft|mt|ave|blvd|rd|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|etc|approx|e\.g|i\.e|a\.m|p\.m|u\.s)\.$/i;

/** Split text into sentences: a break is . ! ? or … (plus closing quotes/brackets) followed by space, or a newline. */
export function sentences(text) {
  const t = String(text || "").trim();
  if (!t) return [];
  const out = [];
  let start = 0;
  const re = /([.!?\u2026]+["'\u201d\u2019)\]]*)(\s+)(?=\S)|\s*\n+\s*/g;
  let m;
  while ((m = re.exec(t))) {
    const end = m[1] ? m.index + m[1].length : m.index;
    const piece = t.slice(start, end).trim();
    if (m[1] && ABBR.test(piece) && !/[!?\u2026]/.test(m[1])) continue; // "knicks vs. spurs" stays one sentence
    if (piece) out.push(piece);
    start = m.index + m[0].length;
  }
  const rest = t.slice(start).trim();
  if (rest) out.push(rest);
  return out;
}

export const isOneSentence = (text) => sentences(text).length <= 1;

/** A caption that may sit above a photo or video: one sentence, one line. */
export function mediaCaptionOk(text) {
  const t = String(text || "").trim();
  return t.length <= LINE_LIMITS.media && isOneSentence(t);
}

function wrapWords(text, max) {
  const out = []; let cur = "";
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (!cur) cur = w.length > max ? w.slice(0, max) : w;
    else if ((cur + " " + w).length <= max) cur += " " + w;
    else { out.push(cur); cur = w.length > max ? w.slice(0, max) : w; }
  }
  if (cur) out.push(cur);
  return out;
}

/**
 * Break a long draft into a chain of lines, like an X thread: the first line follows the post's rule
 * (one sentence of 42 characters or fewer above media, 280 for text-only), every later line is text-only (280),
 * packed by whole sentences and never cut mid-word.
 */
export function splitIntoLines(text, hasMedia = false) {
  const all = sentences(text);
  if (all.length === 0) return [];
  const lines = [];
  let rest = all;
  if (hasMedia) {
    const [first, ...more] = wrapWords(all[0], LINE_LIMITS.media);
    lines.push(first);
    rest = [...(more.length ? [more.join(" ")] : []), ...all.slice(1)];
  }
  let cur = "";
  for (const s of rest) {
    const pieces = s.length > LINE_LIMITS.text ? wrapWords(s, LINE_LIMITS.text) : [s];
    for (const p of pieces) {
      if (!cur) cur = p;
      else if ((cur + " " + p).length <= LINE_LIMITS.text) cur += " " + p;
      else { lines.push(cur); cur = p; }
    }
  }
  if (cur) lines.push(cur);
  return lines;
}
