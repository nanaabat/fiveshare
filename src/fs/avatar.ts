/* five default avatar (chains and other screens, unchanged). */
const SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 256 256'><circle cx='128' cy='128' r='128' fill='#d6d6d4'/><circle cx='128' cy='100' r='40' fill='#fff'/><path d='M42 256v-8c0-46 38-78 86-78s86 32 86 78v8z' fill='#fff'/></svg>";
const URI = "data:image/svg+xml;utf8," + encodeURIComponent(SVG);
/** Same default for everyone without a photo; the name argument is kept for callers. */
export function defAv(_name?: string | null): string { return URI; }

/* Line placeholder for profiles with no picture: ONE filleted square (30% radius) filling the whole avatar edge to edge, solid #111 (the verified tick's black),
   with a pure white person (head and shoulders, filleted to match) knocked out of it. Black and white only; no inner tile, no padding, no gray. */
const LINE_SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 256 256'>"
  + "<defs><clipPath id='t'><rect width='256' height='256' rx='77'/></clipPath></defs>"
  + "<rect width='256' height='256' rx='77' fill='#111111'/>"
  + "<g clip-path='url(#t)' fill='#ffffff'>"
  + "<rect x='100' y='56' width='56' height='56' rx='17'/>"
  + "<rect x='64' y='128' width='128' height='130' rx='38'/>"
  + "</g></svg>";
const LINE_URI = "data:image/svg+xml;utf8," + encodeURIComponent(LINE_SVG);
export function lineFallbackAv(_name?: string | null): string { return LINE_URI; }
