"""Mark graphics, collages, and near-duplicate hashes on config/photo-fit.json.

Also pulls more Hampshire, Mount Holyoke, Amherst, and UMass photos so a row
can be filled with photographs instead of Instagram embeds.
"""

from __future__ import annotations

import json
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import fit  # noqa: E402

OUT = fit.OUT
UA = "Fiveshare/1.0 (campus calendar; educational; photo harvest)"

EXTRA_PAGES = [
    ("hampshire", "Hampshire College", "https://hampshireathletics.com/"),
    ("hampshire", "Hampshire College", "https://hampshireathletics.com/sports/msoc/index"),
    ("hampshire", "Hampshire College", "https://hampshireathletics.com/sports/wsoc/index"),
    ("hampshire", "Hampshire College", "https://hampshireathletics.com/sports/wbkb/index"),
    ("hampshire", "Hampshire College", "https://www.hampshire.edu/news"),
    ("hampshire", "Hampshire College", "https://www.hampshire.edu/student-life/outdoor-programs-recreation-and-athletics"),
    ("hampshire", "Hampshire College", "https://www.hampshire.edu/student-life/arts"),
    ("mtholyoke", "Mount Holyoke College", "https://www.mtholyoke.edu/news/news-stories"),
    ("mtholyoke", "Mount Holyoke College", "https://athletics.mtholyoke.edu/"),
    ("umass", "UMASS", "https://www.umass.edu/news/news"),
    ("umass", "UMASS", "https://umassathletics.com/"),
    ("amherst", "Amherst College", "https://www.amherst.edu/news"),
    ("amherst", "Amherst College", "https://athletics.amherst.edu/"),
]


def dhash(image: np.ndarray) -> str:
    gray = cv2.cvtColor(cv2.resize(image, (9, 8)), cv2.COLOR_BGR2GRAY)
    bits = 0
    flat = (gray[:, 1:] > gray[:, :-1]).flatten()
    for index, value in enumerate(flat):
        if value:
            bits |= 1 << int(index)
    return f"{bits:016x}"


def graphic_reason(image: np.ndarray) -> str | None:
    """Graphics, collages, and roster cards: flat fields, a hard panel split, or a text plate."""
    height, width = image.shape[:2]
    small = cv2.resize(image, (320, max(16, int(height * 320 / width))))
    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
    hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
    block = 16
    rows, cols = gray.shape
    flat = 0
    total = 0
    for y in range(0, rows - block, block):
        for x in range(0, cols - block, block):
            total += 1
            if float(gray[y : y + block, x : x + block].std()) < 12:
                flat += 1
    flat_frac = flat / max(total, 1)
    pixels = small.reshape(-1, 3)
    quantized = (pixels // 8).astype(np.int32)
    packed = (quantized[:, 0] << 16) | (quantized[:, 1] << 8) | quantized[:, 2]
    _values, counts = np.unique(packed, return_counts=True)
    dominant = float(counts.max()) / len(packed)
    dark = float((gray < 25).mean())
    saturation = float(hsv[:, :, 1].mean())
    # A line drawing or a near-solid poster field. Smooth photographs are kept;
    # roster cards and collages are caught by the seam test and by filename checks.
    if dominant > 0.72 or (dark > 0.82 and saturation < 25):
        return "graphic"
    edges = np.abs(cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3))
    seam = 0.0
    for x in range(int(cols * 0.18), int(cols * 0.82)):
        column = edges[:, x]
        if float((column > 40).mean()) > seam and float(column.mean()) > float(edges.mean()) * 3:
            seam = float((column > 40).mean())
    if seam > 0.75:
        return "collage"
    # A burned-in name plate is a thin, high-contrast horizontal band.
    canny = cv2.Canny(gray, 80, 160)
    row_density = canny.mean(axis=1)
    median = float(np.median(row_density) + 1e-6)
    run = 0
    best = 0
    for hot in row_density > median * 3.2:
        run = run + 1 if hot else 0
        best = max(best, run)
    band = best / rows
    if 0.035 < band < 0.22:
        hot_rows = canny[row_density > median * 2.4]
        if hot_rows.size and float((hot_rows > 0).mean()) > 0.1 and flat_frac > 0.12:
            return "graphic"
    # A poster often puts a flat color field over one end and a block of type over the other.
    top_n = max(1, int(rows * 0.36))
    bot_n = int(rows * 0.6)
    top = gray[:top_n]
    bottom = gray[bot_n:]
    top_edge = float(canny[:top_n].mean())
    bottom_edge = float(canny[bot_n:].mean()) if bottom.size else 0.0
    top_sat = float(hsv[:top_n, :, 1].mean())
    bot_sat = float(hsv[bot_n:, :, 1].mean()) if bottom.size else 0.0
    # A muted flat field plus a type-heavy opposite edge. A saturated stage photo is not this.
    if float(top.std()) < 26 and top_sat < 80 and bottom_edge > max(30.0, top_edge * 2.2):
        return "graphic"
    if float(bottom.std()) < 26 and bot_sat < 80 and top_edge > max(30.0, bottom_edge * 2.2):
        return "graphic"
    return None


def fetch_image(url: str) -> np.ndarray | None:
    request = urllib.request.Request(url, headers={"User-Agent": fit.UA, "Accept": "image/avif,image/webp,image/*,*/*"})
    try:
        with urllib.request.urlopen(request, timeout=18) as response:
            data = response.read(8_000_000)
    except Exception:
        return None
    image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    return image


def commons_jobs() -> list[tuple[str, str, str, str]]:
    query = urllib.parse.urlencode(
        {
            "action": "query",
            "generator": "search",
            "gsrsearch": "Hampshire College",
            "gsrnamespace": 6,
            "gsrlimit": 20,
            "prop": "imageinfo",
            "iiprop": "url|mime|size",
            "format": "json",
        }
    )
    request = urllib.request.Request(
        "https://commons.wikimedia.org/w/api.php?" + query,
        headers={"User-Agent": UA, "Accept": "application/json"},
    )
    jobs = []
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            body = json.loads(response.read().decode("utf-8", "ignore"))
    except Exception as error:
        print("commons miss", error)
        return jobs
    for page in (body.get("query") or {}).get("pages", {}).values():
        info = (page.get("imageinfo") or [None])[0]
        if not info:
            continue
        mime = info.get("mime") or ""
        size = int(info.get("size") or 0)
        url = info.get("url") or ""
        if not mime.startswith("image/") or "svg" in mime or size > 12_000_000 or size < 40_000:
            continue
        jobs.append(("hampshire", "Hampshire College", url, "https://commons.wikimedia.org/wiki/" + urllib.parse.quote(page.get("title", ""))))
    print("commons", len(jobs))
    return jobs


def harvest(existing: set[str]) -> list[dict]:
    root = Path(__file__).resolve().parent / "models"
    fit.NET = cv2.dnn.readNetFromCaffe(str(root / "deploy.prototxt"), str(root / "res10_300x300_ssd_iter_140000.caffemodel"))
    jobs: list[tuple[str, str, str, str]] = []
    seen = set(existing)

    def push(school_id: str, name: str, image: str, page: str) -> None:
        image = fit.upgrade(image)
        if image in seen or fit.JUNK.search(image):
            return
        seen.add(image)
        jobs.append((school_id, name, image, page))

    def scrape(entry: tuple[str, str, str]) -> list[tuple[str, str, str, str]]:
        school_id, name, page = entry
        raw = fit.fetch(page, 1_200_000)
        if not raw:
            print("miss", page)
            return []
        text = raw.decode("utf-8", "ignore")
        found = [(school_id, name, image, page) for image in fit.images_from(page, text)]
        for link in fit.article_links(page, text)[:6]:
            article = fit.fetch(link, 800_000)
            if not article:
                continue
            found.extend((school_id, name, image, link) for image in fit.images_from(link, article.decode("utf-8", "ignore"))[:6])
        print("page", school_id, len(found), page)
        return found

    with ThreadPoolExecutor(max_workers=6) as pool:
        for batch in pool.map(scrape, EXTRA_PAGES):
            for item in batch:
                push(*item)
    for item in commons_jobs():
        push(*item)
    print("new urls", len(jobs))
    found: list[dict] = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        futures = [pool.submit(fit.measure, *job) for job in jobs]
        for future in as_completed(futures):
            result = future.result()
            if result:
                found.append(result)
    print("new measured", len(found))
    return found


def annotate(records: list[dict]) -> None:
    pending = [record for record in records if not record.get("reject") and not record.get("hash")]
    print("hashing", len(pending))

    def one(record: dict) -> tuple[dict, str | None, str | None]:
        image = fetch_image(record["imageUrl"])
        if image is None:
            return record, None, None
        return record, dhash(image), graphic_reason(image)

    done = 0
    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = [pool.submit(one, record) for record in pending]
        for future in as_completed(futures):
            record, digest, reason = future.result()
            done += 1
            if digest:
                record["hash"] = digest
            if reason and not record.get("reject"):
                record["reject"] = reason
            if done % 40 == 0 or done == len(pending):
                print("annotated", done, flush=True)


def main() -> None:
    payload = json.loads(OUT.read_text())
    images = payload["images"]
    known = {fit.upgrade(item["imageUrl"]) for item in images}
    images.extend(harvest(known))
    annotate(images)
    counts: dict[str, dict[str, int]] = {}
    for item in images:
        bucket = counts.setdefault(item["schoolId"], {"measured": 0, "kept": 0, "soft": 0, "blocky": 0, "small": 0, "nobody": 0, "graphic": 0, "collage": 0})
        bucket["measured"] += 1
        bucket[item.get("reject") or "kept"] = bucket.get(item.get("reject") or "kept", 0) + 1
    payload["counts"] = counts
    payload["images"] = images
    OUT.write_text(json.dumps(payload, indent=2) + "\n")
    print(json.dumps({key: counts[key] for key in ("hampshire", "mtholyoke", "amherst", "umass", "smith") if key in counts}, indent=2))


if __name__ == "__main__":
    main()
