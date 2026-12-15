/* five default avatar (chains and other screens, unchanged). */
const SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 256 256'><circle cx='128' cy='128' r='128' fill='#d6d6d4'/><circle cx='128' cy='100' r='40' fill='#fff'/><path d='M42 256v-8c0-46 38-78 86-78s86 32 86 78v8z' fill='#fff'/></svg>";
const URI = "data:image/svg+xml;utf8," + encodeURIComponent(SVG);
/** Same default for everyone without a photo; the name argument is kept for callers. */
export function defAv(_name?: string | null): string { return URI; }

/* Line placeholder for profiles with no picture: a filleted-square profile glyph inside a filleted-square tile. No circles, no colors:
   tile #E5E5EA, glyph #8E8E93, person knocked out in the tile color. Every corner uses the dock squircle ratio (30% of the side). */
const LINE_SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 256 256'>"
  + "<defs><clipPath id='g'><rect x='53' y='53' width='150' height='150' rx='45'/></clipPath></defs>"
  + "<rect width='256' height='256' rx='77' fill='#E5E5EA'/>"
  + "<rect x='53' y='53' width='150' height='150' rx='45' fill='#8E8E93'/>"
  + "<g clip-path='url(#g)' fill='#E5E5EA'>"
  + "<rect x='102' y='75' width='52' height='52' rx='16'/>"
  + "<rect x='78' y='140' width='100' height='70' rx='30'/>"
  + "</g></svg>";
const LINE_URI = "data:image/svg+xml;utf8," + encodeURIComponent(LINE_SVG);
export function lineFallbackAv(_name?: string | null): string { return LINE_URI; }
