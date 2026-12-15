/* A photo that fails to load never shows the browser's broken "?" tile.
   - A Line's attached photo: the whole media block is hidden, the text stays.
   - Anything else (event posters, heroes, avatars): the image goes invisible and its box shows a soft neutral fill. */
const HIDE_BLOCK = ".ii1-line-card__media-item";

function mark(img: HTMLImageElement) {
  if (!img.getAttribute("src")) return;
  img.classList.add("is-broken-img");
  const item = img.closest<HTMLElement>(HIDE_BLOCK);
  if (item) { item.classList.add("is-broken-media"); return; }
  img.parentElement?.classList.add("has-broken-img");
}
function unmark(img: HTMLImageElement) {
  if (!img.classList.contains("is-broken-img")) return;
  img.classList.remove("is-broken-img");
  img.closest(HIDE_BLOCK)?.classList.remove("is-broken-media");
  img.parentElement?.classList.remove("has-broken-img");
}

export function watchBrokenImages(root: Document = document): () => void {
  const onError = (e: Event) => { if (e.target instanceof HTMLImageElement) mark(e.target); };
  const onLoad = (e: Event) => { if (e.target instanceof HTMLImageElement) unmark(e.target); };
  root.addEventListener("error", onError, true);
  root.addEventListener("load", onLoad, true);
  // Images that already failed before this ran.
  root.querySelectorAll("img").forEach((i) => { if (i.complete && i.naturalWidth === 0 && i.currentSrc) mark(i); });
  return () => { root.removeEventListener("error", onError, true); root.removeEventListener("load", onLoad, true); };
}
