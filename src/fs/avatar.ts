/* five default avatar (chains and other screens, unchanged). */
const SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 256 256'><circle cx='128' cy='128' r='128' fill='#d6d6d4'/><circle cx='128' cy='100' r='40' fill='#fff'/><path d='M42 256v-8c0-46 38-78 86-78s86 32 86 78v8z' fill='#fff'/></svg>";
const URI = "data:image/svg+xml;utf8," + encodeURIComponent(SVG);
/** Same default for everyone without a photo; the name argument is kept for callers. */
export function defAv(_name?: string | null): string { return URI; }

/* Line placeholder for profiles with no picture (Instagram style): ONE flush circle (Jesse: everything in Line is a circle profile) filling the whole avatar edge to edge,
   light grey #EAEAEC, with a darker grey #828186 person: round head upper-centre, shoulders running off the bottom edge and clipped by the tile.
   Both greys sampled from Jesse's placeholder-grey-ref.jpg. No black, no white, no inner tile. */
const LINE_SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 256 256'>"
  + "<defs><clipPath id='t'><circle cx='128' cy='128' r='128'/></clipPath></defs>"
  + "<circle cx='128' cy='128' r='128' fill='#EAEAEC'/>"
  + "<g clip-path='url(#t)' fill='#828186'>"
  + "<circle cx='128' cy='102' r='41'/>"
  + "<ellipse cx='128' cy='240' rx='86' ry='72'/>"
  + "</g></svg>";
const LINE_URI = "data:image/svg+xml;utf8," + encodeURIComponent(LINE_SVG);
export function lineFallbackAv(_name?: string | null): string { return LINE_URI; }

/* Live's Line placeholder (solid black person, no disc). Kept for the dock tabs, Chains and Yours, which stay exactly as live; the grey circle above is for Ladder cards and their lines. */
const LIVE_LINE_SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'><circle cx='32' cy='20' r='11' fill='#111111'/><path d='M8 58c1.4-14 9.2-21 24-21s22.6 7 24 21c.3 2.4-1.5 4-4 4H12c-2.5 0-4.3-1.6-4-4z' fill='#111111'/></svg>";
export function liveLineFallbackAv(_name?: string | null): string { return "data:image/svg+xml;utf8," + encodeURIComponent(LIVE_LINE_SVG); }
