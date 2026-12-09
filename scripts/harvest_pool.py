"""Add official Flickr and recent news-gallery photos to config/photo-fit.json.

Soft taste (candid, colorful, not athletic) is applied later, when the board
is arranged. This script only collects and measures. Flickr credits are
"<School> on Flickr" and the page link is the photo on Flickr.

Mount Holyoke does not publish an official Flickr photostream. Its pool comes
from news and arts galleries.
"""

from __future__ import annotations

import argparse
import html
import json
import re
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import annotate  # noqa: E402
import fit  # noqa: E402

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
FLICKR = [
    ("amherst", "Amherst College", "amherstcollege", "32340236@N03"),
    ("smith", "Smith College", "smithcollege", "32763671@N04"),
    ("umass", "UMass Amherst", "umassamherst", "35584526@N02"),
    ("hampshire", "Hampshire College", "hampshirecollege", "26735446@N08"),
]
TERMS = [
    "holi",
    "homecoming",
    "commencement",
    "festival",
    "orientation",
    "parade",
    "concert",
    "dance",
    "recital",
    "performance",
    "graduation",
    "celebration",
    "party",
    "theater",
    "students",
]
NEWS: list[tuple[str, str, str]] = []
for page in range(0, 18):
    NEWS.append(("mtholyoke", "Mount Holyoke College", f"https://www.mtholyoke.edu/news/news-stories?page={page}"))
    NEWS.append(("smith", "Smith College", f"https://www.smith.edu/news-events?page={page}"))
    NEWS.append(("hampshire", "Hampshire College", f"https://www.hampshire.edu/news?page={page}"))
NEWS.extend(
    [
        ("amherst", "Amherst College", "https://www.amherst.edu/news/amherst-in-pictures"),
        ("amherst", "Amherst College", "https://www.amherst.edu/news"),
        ("amherst", "Amherst College", "https://www.amherst.edu/news/magazine"),
        ("amherst", "Amherst College", "https://www.amherst.edu/campuslife/arts"),
        ("smith", "Smith College", "https://www.smith.edu/academics/theatre"),
        ("smith", "Smith College", "https://www.smith.edu/news-events/news"),
        ("hampshire", "Hampshire College", "https://www.hampshire.edu/student-life/arts"),
        ("umass", "UMass Amherst", "https://www.umass.edu/news/news-events"),
        ("umass", "UMass Amherst", "https://arts.umass.edu/"),
        ("umass", "UMass Amherst", "https://www.umass.edu/gateway/umass-stories"),
        ("mtholyoke", "Mount Holyoke College", "https://www.mtholyoke.edu/news"),
    ]
)
ARTS = [
    "https://www.mtholyoke.edu/academics/the-arts",
    "https://www.mtholyoke.edu/news/news-stories?topic%5B0%5D=181",
    "https://fac.umass.edu/",
    "https://www.smith.edu/academics/arts",
    "https://www.hampshire.edu/academics/arts",
]
STORY = re.compile(
    r"/(news-stories|news-events/news|umass-stories|stories|news)/[a-z0-9][a-z0-9-]{6,}",
    re.I,
)
YEAR = re.compile(r"\b(20\d{2})\b")
SKIP_PATH = re.compile(r"login|calendar|events/calendar|tag/|topic|page=|search|mailto:|\.pdf$", re.I)


def fetch(url: str, limit: int = 2_000_000) -> bytes | None:
    headers = {"User-Agent": UA, "Accept": "text/html,image/avif,image/webp,image/*,*/*;q=0.8"}
    if "flickr.com" in url or "staticflickr.com" in url:
        headers["Referer"] = "https://www.flickr.com/"
    request = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(request, timeout=18) as response:
            if response.status != 200:
                return None
            data = response.read(limit + 1)
            return None if len(data) > limit else data
    except Exception:
        return None


def flickr_from_html(text: str, slug: str) -> list[tuple[str, str]]:
    found: list[tuple[str, str]] = []
    seen: set[str] = set()
    for server, photo_id, secret in re.findall(
        r"live\.staticflickr\.com/(\d+)/(\d+)_([A-Za-z0-9]+)(?:_[a-z])?\.jpg",
        text,
    ):
        if photo_id in seen:
            continue
        seen.add(photo_id)
        image = f"https://live.staticflickr.com/{server}/{photo_id}_{secret}_b.jpg"
        page = f"https://www.flickr.com/photos/{slug}/{photo_id}/"
        found.append((image, page))
    return found


def collect_flickr() -> list[tuple[str, str, str, str, str]]:
    jobs: list[tuple[str, str, str]] = []
    for school_id, name, slug, nsid in FLICKR:
        for term in TERMS:
            for page in (1, 2):
                query = urllib.parse.urlencode({"user_id": nsid, "text": term, "view_all": 1, "page": page})
                jobs.append((school_id, name, f"https://www.flickr.com/search/?{query}"))
        jobs.append((school_id, name, f"https://embedr.flickr.com/photostreams/{nsid}"))

    def pull(job: tuple[str, str, str]) -> list[tuple[str, str, str, str, str]]:
        school_id, name, url = job
        raw = fetch(url, 1_200_000)
        if not raw:
            return []
        slug = next(item[2] for item in FLICKR if item[0] == school_id)
        term = ""
        parsed = urllib.parse.urlparse(url)
        if "text=" in (parsed.query or ""):
            term = urllib.parse.parse_qs(parsed.query).get("text", [""])[0]
        rows = []
        for image, page in flickr_from_html(raw.decode("utf-8", "ignore"), slug):
            category = term if term in TERMS else "social"
            rows.append((school_id, f"{name} on Flickr", image, page, category))
        print("flickr", school_id, len(rows), url[:90], flush=True)
        return rows

    found: list[tuple[str, str, str, str, str]] = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        for batch in pool.map(pull, jobs):
            found.extend(batch)
    return found


def recent_enough(text: str) -> bool:
    years = [int(year) for year in YEAR.findall(text[:6000])]
    if not years:
        return True
    return max(years) >= 2024


def story_links(page: str, text: str) -> list[str]:
    links: list[str] = []
    host = urllib.parse.urlparse(page).netloc
    for raw in re.findall(r'href=["\']([^"\']+)["\']', text, re.I):
        absolute = urllib.request.urljoin(page, html.unescape(raw)).split("#")[0]
        parsed = urllib.parse.urlparse(absolute)
        if parsed.netloc and parsed.netloc != host:
            continue
        if SKIP_PATH.search(absolute) or not STORY.search(parsed.path):
            continue
        if absolute not in links and absolute.rstrip("/") != page.rstrip("/"):
            links.append(absolute)
        if len(links) >= 24:
            break
    return links


def collect_news() -> list[tuple[str, str, str, str, str]]:
    pages = list(NEWS)
    for url in ARTS:
        school = "mtholyoke" if "mtholyoke" in url else "umass" if "umass" in url else "smith" if "smith" in url else "hampshire"
        name = {"mtholyoke": "Mount Holyoke College", "umass": "UMass Amherst", "smith": "Smith College", "hampshire": "Hampshire College"}[school]
        pages.append((school, name, url))

    def scrape(entry: tuple[str, str, str]) -> list[tuple[str, str, str, str, str]]:
        school_id, name, page = entry
        raw = fetch(page, 1_200_000)
        if not raw:
            print("miss", page, flush=True)
            return []
        text = raw.decode("utf-8", "ignore")
        rows: list[tuple[str, str, str, str, str]] = []
        for image in fit.images_from(page, text)[:12]:
            rows.append((school_id, name, image, page, fit.category_of(image, page)))
        for link in story_links(page, text):
            article = fetch(link, 900_000)
            if not article:
                continue
            body = article.decode("utf-8", "ignore")
            if not recent_enough(body):
                continue
            for image in fit.images_from(link, body)[:6]:
                rows.append((school_id, name, image, link, fit.category_of(image, link)))
        print("news", school_id, len(rows), page, flush=True)
        return rows

    found: list[tuple[str, str, str, str, str]] = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        for batch in pool.map(scrape, pages):
            found.extend(batch)
    return found


def measure_one(school_id: str, name: str, image_url: str, page_url: str, category: str) -> dict | None:
    data = fetch(image_url, 8_000_000)
    used = image_url
    if not data and image_url.endswith("_b.jpg"):
        used = image_url.replace("_b.jpg", "_c.jpg")
        data = fetch(used, 8_000_000)
    if not data:
        return None
    image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        return None
    height, width = image.shape[:2]
    if min(width, height) < 360:
        return {
            "schoolId": school_id,
            "imageUrl": used,
            "pageUrl": page_url,
            "credit": name,
            "category": category,
            "width": int(width),
            "height": int(height),
            "laplacian": 0,
            "blockiness": 0,
            "luma": 0,
            "saturation": 0,
            "faces": [],
            "people": [],
            "reject": "small",
            "hash": None,
        }
    faces = fit.faces_of(image)
    people = fit.people_of(image) if len(faces) < 6 else []
    small = cv2.resize(image, (360, max(1, int(height * 360 / width))))
    hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
    luma = int(cv2.cvtColor(small, cv2.COLOR_BGR2GRAY).mean())
    saturation = int(hsv[:, :, 1].mean())
    sharp = fit.laplacian_var(image)
    blocks = fit.blockiness(image)
    reject = annotate.graphic_reason(image)
    if reject is None:
        if sharp < 70:
            reject = "soft"
        elif blocks > 1.55:
            reject = "blocky"
        elif width < 500 or height < 400:
            reject = "small"
        elif not faces and not people:
            reject = "nobody"
    return {
        "schoolId": school_id,
        "imageUrl": used,
        "pageUrl": page_url,
        "credit": name,
        "category": category,
        "width": int(width),
        "height": int(height),
        "laplacian": sharp,
        "blockiness": blocks,
        "luma": luma,
        "saturation": saturation,
        "faces": faces,
        "people": people,
        "reject": reject,
        "hash": annotate.dhash(image),
    }


def canon(url: str) -> str:
    return url.split("?")[0].rstrip("/")


def merge(records: list[dict]) -> None:
    payload = json.loads(fit.OUT.read_text())
    images = payload["images"]
    by_key = {f"{item['schoolId']}:{canon(item['imageUrl'])}": item for item in images}
    added = 0
    for record in records:
        key = f"{record['schoolId']}:{canon(record['imageUrl'])}"
        previous = by_key.get(key)
        if previous and previous.get("width", 0) >= record["width"]:
            continue
        by_key[key] = record
        added += 1
    merged = list(by_key.values())
    merged.sort(key=lambda item: (item["schoolId"], item.get("reject") or "", -item["width"]))
    counts: dict[str, dict[str, int]] = {}
    for item in merged:
        bucket = counts.setdefault(item["schoolId"], {"measured": 0, "kept": 0, "soft": 0, "blocky": 0, "small": 0, "nobody": 0, "graphic": 0, "collage": 0})
        bucket["measured"] += 1
        bucket[item.get("reject") or "kept"] = bucket.get(item.get("reject") or "kept", 0) + 1
    fit.OUT.write_text(json.dumps({"counts": counts, "images": merged}, indent=2) + "\n")
    print("merged", added, "total", len(merged), flush=True)


def candid_counts(records: list[dict]) -> None:
    athletic = re.compile(r"soccer|basket|hockey|lacrosse|volleyball|baseball|softball|tennis|swim|track|athlet", re.I)
    print("candid event photos")
    for school_id, _name, _slug, _nsid in [("mtholyoke", "", "", "")] + [(row[0], "", "", "") for row in FLICKR]:
        rows = [item for item in records if item["schoolId"] == school_id]
        good = []
        for item in rows:
            if item.get("reject") in {"graphic", "collage", "small", "soft", "blocky"}:
                continue
            if not item.get("faces") and len(item.get("people") or []) < 1:
                continue
            hay = f"{item.get('category') or ''} {item['imageUrl']} {item['pageUrl']}"
            if athletic.search(hay) or item.get("category") == "sports":
                continue
            good.append(item)
        flickr = sum(1 for item in good if "on Flickr" in (item.get("credit") or ""))
        print(f"  {school_id}: pool {len(rows)} candid {len(good)} flickr {flickr}", flush=True)


SYNONYMS = {
    "holi": ["holi"],
    "homecoming": ["homecoming"],
    "commencement": ["commencement", "diploma"],
    "graduation": ["graduation", "commencement", "graduate"],
    "festival": ["festival"],
    "orientation": ["orientation"],
    "parade": ["parade"],
    "concert": ["concert", "recital"],
    "dance": ["dance"],
    "recital": ["recital", "concert"],
    "performance": ["performance", "perform", "concert", "theater", "theatre", "dance"],
    "celebration": ["celebration", "celebrate"],
    "party": ["party"],
    "theater": ["theater", "theatre"],
}


def confirm_flickr_categories() -> None:
    """Flickr search is loose. Keep an event category only when the photo's own title says so."""
    payload = json.loads(fit.OUT.read_text())
    targets = [
        item
        for item in payload["images"]
        if "on Flickr" in (item.get("credit") or "") and item.get("category") in SYNONYMS
    ]

    def check(item: dict) -> tuple[str, str]:
        raw = fetch(item["pageUrl"], 500_000)
        if not raw:
            return item["imageUrl"], item["category"]
        text = raw.decode("utf-8", "ignore")
        if "Page Not Found" in text[:800] or "<title>Flickr: Page Not Found" in text:
            return item["imageUrl"], "social"
        title = re.search(r'property="og:title" content="([^"]*)"', text)
        description = re.search(r'property="og:description" content="([^"]*)"', text)
        hay = html.unescape(((title.group(1) if title else "") + " " + (description.group(1) if description else ""))).lower()
        words = SYNONYMS[item["category"]]
        if any(re.search(rf"\b{re.escape(word)}\b", hay) for word in words):
            return item["imageUrl"], item["category"]
        return item["imageUrl"], "social"

    updated = 0
    with ThreadPoolExecutor(max_workers=6) as pool:
        futures = [pool.submit(check, item) for item in targets]
        done = 0
        for future in as_completed(futures):
            done += 1
            image_url, category = future.result()
            for item in payload["images"]:
                if item["imageUrl"] == image_url and item.get("category") != category:
                    item["category"] = category
                    updated += 1
            if done % 40 == 0 or done == len(targets):
                print("titled", done, "downgraded", updated, flush=True)
    fit.OUT.write_text(json.dumps(payload, indent=2) + "\n")
    print("category updates", updated, flush=True)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--only", choices=["flickr", "news", "all"], default="all")
    parser.add_argument("--retitle", action="store_true")
    args = parser.parse_args()
    if args.retitle:
        confirm_flickr_categories()
        return
    model = Path(__file__).resolve().parent / "models"
    fit.NET = cv2.dnn.readNetFromCaffe(str(model / "deploy.prototxt"), str(model / "res10_300x300_ssd_iter_140000.caffemodel"))
    jobs: list[tuple[str, str, str, str, str]] = []
    if args.only in {"flickr", "all"}:
        jobs.extend(collect_flickr())
    if args.only in {"news", "all"}:
        jobs.extend(collect_news())
    payload = json.loads(fit.OUT.read_text())
    have = {f"{item['schoolId']}:{canon(item['imageUrl'])}" for item in payload["images"]}
    fresh: list[tuple[str, str, str, str, str]] = []
    seen: set[str] = set()
    per_school: dict[str, int] = {}

    def identity(school_id: str, image: str) -> str:
        photo_id = re.search(r"/(\d+)_[A-Za-z0-9]+", image)
        if photo_id and "staticflickr.com" in image:
            return f"{school_id}:flickr:{photo_id.group(1)}"
        return f"{school_id}:{canon(image)}"

    for school_id, name, image, page, category in jobs:
        if fit.JUNK.search(image):
            continue
        key = identity(school_id, image)
        if key in seen or f"{school_id}:{canon(image)}" in have:
            continue
        if per_school.get(school_id, 0) >= 160:
            continue
        seen.add(key)
        per_school[school_id] = per_school.get(school_id, 0) + 1
        fresh.append((school_id, name, image, page, category))
    print("measuring", len(fresh), {school: count for school, count in per_school.items()}, flush=True)
    measured: list[dict] = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        futures = [pool.submit(measure_one, *job) for job in fresh]
        done = 0
        for future in as_completed(futures):
            done += 1
            result = future.result()
            if result:
                measured.append(result)
            if done % 20 == 0 or done == len(fresh):
                print("checked", done, "decoded", len(measured), flush=True)
    merge(measured)
    everything = json.loads(fit.OUT.read_text())["images"]
    valley = {"amherst", "mtholyoke", "smith", "hampshire", "umass"}
    candid_counts([item for item in everything if item["schoolId"] in valley])


if __name__ == "__main__":
    main()
