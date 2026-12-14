/* five default avatar: soft light-grey circle with a rounded white head and shoulders (silhouette). One inline SVG, crisp at any size, light and dark. */
const SVG = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 256 256'><circle cx='128' cy='128' r='128' fill='#d6d6d4'/><circle cx='128' cy='100' r='40' fill='#fff'/><path d='M42 256v-8c0-46 38-78 86-78s86 32 86 78v8z' fill='#fff'/></svg>";
const URI = "data:image/svg+xml;utf8," + encodeURIComponent(SVG);
/** Same default for everyone without a photo; the name argument is kept for callers. */
export function defAv(_name?: string | null): string { return URI; }
