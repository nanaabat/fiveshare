"""Measure campus photos for sharpness, blockiness, and where the people are.

The site decides which photo can fill a slot. This script only records facts:
pixel size, a Laplacian-variance sharpness score, a JPEG blockiness ratio,
and normalized face and person boxes. config/photo-fit.json is the record.
"""

from __future__ import annotations

import html
import json
import re
import threading
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
SEED = ROOT / "config" / "school-photos.json"
OUT = ROOT / "config" / "photo-fit.json"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
NET = None
LOCK = threading.Lock()
HOG = cv2.HOGDescriptor()
HOG.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())

PAGES = [
    ("amherst", "Amherst College", "https://athletics.amherst.edu/"),
    ("amherst", "Amherst College", "https://www.amherst.edu/news"),
    ("amherst", "Amherst College", "https://www.amherst.edu/campuslife/arts"),
    ("mtholyoke", "Mount Holyoke College", "https://athletics.mtholyoke.edu/"),
    ("mtholyoke", "Mount Holyoke College", "https://www.mtholyoke.edu/news"),
    ("smith", "Smith College", "https://smithpioneers.com/"),
    ("smith", "Smith College", "https://www.smith.edu/news"),
    ("smith", "Smith College", "https://www.smith.edu/academics/theatre"),
    ("hampshire", "Hampshire College", "https://athletics.hampshire.edu/"),
    ("hampshire", "Hampshire College", "https://www.hampshire.edu/news"),
    ("hampshire", "Hampshire College", "https://www.hampshire.edu/arts"),
    ("umass", "UMASS", "https://umassathletics.com/"),
    ("umass", "UMASS", "https://www.umass.edu/gateway/news"),
    ("mit", "MIT", "https://news.mit.edu/"),
    ("harvard", "Harvard College", "https://news.harvard.edu/gazette/"),
    ("harvard", "Harvard College", "https://gocrimson.com/"),
    ("bu", "Boston University", "https://www.bu.edu/articles/"),
    ("bu", "Boston University", "https://goterriers.com/"),
    ("northeastern", "Northeastern", "https://news.northeastern.edu/"),
    ("northeastern", "Northeastern", "https://nuhuskies.com/"),
]

JUNK = re.compile(
    r"logo|icon|sprite|favicon|badge|wordmark|placeholder|thumbnail_default|rotator|sportsmanship|spacer|1x1|pixel|avatar|emoji|spinner|banner-ad",
    re.I,
)


def fetch(url: str, limit: int = 8_000_000) -> bytes | None:
    request = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,image/avif,image/webp,image/*,*/*;q=0.8"})
    try:
        with urllib.request.urlopen(request, timeout=16) as response:
            if response.status != 200:
                return None
            data = response.read(limit + 1)
            return None if len(data) > limit else data
    except Exception:
        return None


def upgrade(url: str) -> str:
    url = html.unescape(url).split("#")[0]
    url = re.sub(r"/styles/[^/]+/(?:public|private)/", "/", url)
    url = re.sub(r"/photos/(\d+)/(?:tiny|small|medium|big|huge|square_\d+)/", r"/photos/\1/original/", url, flags=re.I)
    url = re.sub(
        r"(/live/image/)(?:scale/\dx/)?gid/(\d+)/(?:width/\d+/height/\d+/(?:crop/\d+/)?)?",
        r"\1gid/\2/",
        url,
        flags=re.I,
    )
    url = re.sub(r"-\d{3,4}x\d{3,4}(?=\.(?:jpe?g|png|webp)$)", "", url, flags=re.I)
    try:
        parts = urllib.request.urlparse(url)
        query = urllib.parse.parse_qsl(parts.query, keep_blank_values=False)
        kept = [(key, value) for key, value in query if key.lower() not in {"w", "width", "h", "height", "resize", "quality", "q", "fit", "crop", "auto", "fm", "preset", "maxwidth"}]
        url = urllib.parse.urlunparse(parts._replace(query=urllib.parse.urlencode(kept)))
    except Exception:
        pass
    return url


def largest_srcset(value: str, page: str) -> str | None:
    best = None
    best_w = -1
    for part in value.split(","):
        bits = part.strip().split()
        if not bits:
            continue
        width = 0
        if len(bits) > 1:
            match = re.search(r"(\d+)w", bits[1])
            width = int(match.group(1)) if match else 0
        if width >= best_w:
            best_w = width
            best = urllib.request.urljoin(page, bits[0])
    return best


def images_from(page: str, text: str) -> list[str]:
    found: list[str] = []

    def add(raw: str | None) -> None:
        if not raw:
            return
        absolute = upgrade(urllib.request.urljoin(page, html.unescape(raw.strip())))
        if not re.search(r"\.(?:jpe?g|png|webp)(?:$|\?)", absolute, re.I):
            return
        if JUNK.search(absolute):
            return
        if absolute not in found:
            found.append(absolute)

    for srcset in re.findall(r'srcset=["\']([^"\']+)["\']', text, re.I):
        add(largest_srcset(srcset, page))
    for raw in re.findall(r'(?:src|content)=["\']([^"\']+\.(?:jpe?g|png|webp)[^"\']*)["\']', text, re.I):
        add(raw)
    for raw in re.findall(r"https?://[^\"'\s>]+\.(?:jpe?g|png|webp)", text, re.I):
        add(raw)
    return found[:40]


def article_links(page: str, text: str) -> list[str]:
    links = []
    for raw in re.findall(r'href=["\']([^"\']+)["\']', text, re.I):
        absolute = urllib.request.urljoin(page, html.unescape(raw))
        if not absolute.startswith("http"):
            continue
        if re.search(r"/(news|articles|story|stories|sports|galleries)/", absolute, re.I) and absolute not in links and absolute != page:
            links.append(absolute.split("#")[0])
        if len(links) >= 8:
            break
    return links


def category_of(url: str, page: str) -> str:
    hay = f"{url} {page}".lower()
    if re.search(r"sport|athlet|soccer|basket|hockey|lacrosse|track|field-hockey|softball|baseball|volleyball|swim", hay):
        return "sports"
    if re.search(r"theat|music|concert|recital|dance|gallery|museum|art-|arts|perform", hay):
        return "arts/performance"
    if re.search(r"lecture|research|academ|seminar|colloqu|science", hay):
        return "academic"
    if re.search(r"campus|commencement|quad|aerial", hay):
        return "campus"
    return "social"


def boxes_of(detections, threshold: float) -> list[dict]:
    boxes = []
    for index in range(detections.shape[2]):
        confidence = float(detections[0, 0, index, 2])
        if confidence < threshold:
            continue
        x1, y1, x2, y2 = [float(value) for value in detections[0, 0, index, 3:7]]
        x1, y1 = max(0.0, x1), max(0.0, y1)
        x2, y2 = min(1.0, x2), min(1.0, y2)
        w, h = x2 - x1, y2 - y1
        if w < 0.02 or h < 0.02 or w * h < 0.0015:
            continue
        boxes.append({"x": round(x1, 4), "y": round(y1, 4), "w": round(w, 4), "h": round(h, 4)})
    boxes.sort(key=lambda box: box["w"] * box["h"], reverse=True)
    return boxes[:12]


def faces_of(image: np.ndarray) -> list[dict]:
    height, width = image.shape[:2]
    small = image
    if width > 800:
        small = cv2.resize(image, (800, int(height * 800 / width)))
    blob = cv2.dnn.blobFromImage(cv2.resize(small, (300, 300)), 1.0, (300, 300), (104.0, 177.0, 123.0))
    with LOCK:
        NET.setInput(blob)
        detections = NET.forward()
    return boxes_of(detections, 0.5)


def people_of(image: np.ndarray) -> list[dict]:
    height, width = image.shape[:2]
    scale = 960 / width if width > 960 else 1
    small = cv2.resize(image, (int(width * scale), int(height * scale))) if scale < 1 else image
    with LOCK:
        found, _weights = HOG.detectMultiScale(small, winStride=(8, 8), padding=(8, 8), scale=1.05)
    boxes = []
    sh, sw = small.shape[:2]
    for (x, y, w, h) in found:
        if w < 24 or h < 48:
            continue
        boxes.append({
            "x": round(float(x) / sw, 4),
            "y": round(float(y) / sh, 4),
            "w": round(float(w) / sw, 4),
            "h": round(float(h) / sh, 4),
        })
    boxes.sort(key=lambda box: box["w"] * box["h"], reverse=True)
    return boxes[:10]


def laplacian_var(image: np.ndarray) -> float:
    height, width = image.shape[:2]
    scale = 800 / width if width > 800 else 1
    small = cv2.resize(image, (int(width * scale), max(1, int(height * scale)))) if scale < 1 else image
    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
    return round(float(cv2.Laplacian(gray, cv2.CV_64F).var()), 2)


def blockiness(image: np.ndarray) -> float:
    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    height, width = gray.shape
    if width > 1400:
        gray = cv2.resize(gray, (1400, max(16, int(height * 1400 / width))), interpolation=cv2.INTER_AREA)
    values = gray.astype(np.float32)
    height, width = values.shape
    height -= height % 8
    width -= width % 8
    if height < 32 or width < 32:
        return 1.0
    values = values[:height, :width]
    horizontal = np.abs(np.diff(values, axis=1))
    edge_h = horizontal[:, 7::8]
    mask_h = np.ones(horizontal.shape[1], dtype=bool)
    mask_h[7::8] = False
    rest_h = horizontal[:, mask_h]
    vertical = np.abs(np.diff(values, axis=0))
    edge_v = vertical[7::8, :]
    mask_v = np.ones(vertical.shape[0], dtype=bool)
    mask_v[7::8] = False
    rest_v = vertical[mask_v, :]
    return round(float((edge_h.mean() + edge_v.mean()) / (rest_h.mean() + rest_v.mean() + 1e-6)), 3)


def measure(school_id: str, name: str, image_url: str, page_url: str) -> dict | None:
    data = fetch(image_url)
    if not data:
        return None
    image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        return None
    height, width = image.shape[:2]
    if min(width, height) < 360:
        return {
            "schoolId": school_id,
            "imageUrl": image_url,
            "pageUrl": page_url,
            "credit": name,
            "category": category_of(image_url, page_url),
            "width": int(width),
            "height": int(height),
            "laplacian": 0,
            "blockiness": 0,
            "luma": 0,
            "saturation": 0,
            "faces": [],
            "people": [],
            "reject": "small",
        }
    faces = faces_of(image)
    people = people_of(image) if len(faces) < 6 else []
    small = cv2.resize(image, (360, max(1, int(height * 360 / width))))
    hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
    luma = int(cv2.cvtColor(small, cv2.COLOR_BGR2GRAY).mean())
    saturation = int(hsv[:, :, 1].mean())
    sharp = laplacian_var(image)
    blocks = blockiness(image)
    reject = None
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
        "imageUrl": image_url,
        "pageUrl": page_url,
        "credit": name,
        "category": category_of(image_url, page_url),
        "width": int(width),
        "height": int(height),
        "laplacian": sharp,
        "blockiness": blocks,
        "luma": luma,
        "saturation": saturation,
        "faces": faces,
        "people": people,
        "reject": reject,
    }


def collect() -> list[tuple[str, str, str, str]]:
    jobs: list[tuple[str, str, str, str]] = []
    seen: set[str] = set()

    def push(school_id: str, name: str, image: str, page: str) -> None:
        image = upgrade(image)
        if image in seen or JUNK.search(image):
            return
        seen.add(image)
        jobs.append((school_id, name, image, page))

    if SEED.exists():
        for item in json.loads(SEED.read_text()):
            push(item["schoolId"], item.get("credit") or item["schoolId"], item["imageUrl"], item.get("pageUrl") or item["imageUrl"])

    pages: list[tuple[str, str, str]] = list(PAGES)
    if SEED.exists():
        for item in json.loads(SEED.read_text()):
            page = item.get("pageUrl") or ""
            if page.startswith("http"):
                pages.append((item["schoolId"], item.get("credit") or item["schoolId"], page))

    def scrape(entry: tuple[str, str, str]) -> list[tuple[str, str, str, str]]:
        school_id, name, page = entry
        raw = fetch(page, 1_200_000)
        if not raw:
            print("miss", page, flush=True)
            return []
        text = raw.decode("utf-8", "ignore")
        found = [(school_id, name, image, page) for image in images_from(page, text)]
        for link in article_links(page, text):
            article = fetch(link, 900_000)
            if not article:
                continue
            found.extend((school_id, name, image, link) for image in images_from(link, article.decode("utf-8", "ignore"))[:8])
        print("page", school_id, len(found), page, flush=True)
        return found

    with ThreadPoolExecutor(max_workers=8) as pool:
        for batch in pool.map(scrape, pages):
            for school_id, name, image, page in batch:
                push(school_id, name, image, page)
    return jobs


def main() -> None:
    global NET
    model = Path(__file__).resolve().parent / "models"
    NET = cv2.dnn.readNetFromCaffe(str(model / "deploy.prototxt"), str(model / "res10_300x300_ssd_iter_140000.caffemodel"))
    jobs = collect()
    print("scoring", len(jobs), flush=True)
    measured: list[dict] = []
    with ThreadPoolExecutor(max_workers=6) as pool:
        futures = [pool.submit(measure, *job) for job in jobs]
        done = 0
        for future in as_completed(futures):
            done += 1
            result = future.result()
            if result:
                measured.append(result)
            if done % 25 == 0 or done == len(jobs):
                print("checked", done, "decoded", len(measured), flush=True)
    measured.sort(key=lambda item: (item["schoolId"], item.get("reject") or "", -item["width"]))
    counts: dict[str, dict[str, int]] = {}
    for item in measured:
        bucket = counts.setdefault(item["schoolId"], {"measured": 0, "kept": 0, "soft": 0, "blocky": 0, "small": 0, "nobody": 0})
        bucket["measured"] += 1
        bucket[item["reject"] or "kept"] += 1
    OUT.write_text(json.dumps({"counts": counts, "images": measured}, indent=2) + "\n")
    kept = [item for item in measured if not item["reject"]]
    seed = [
        {
            "schoolId": item["schoolId"],
            "imageUrl": item["imageUrl"],
            "pageUrl": item["pageUrl"],
            "credit": item["credit"],
            "focalX": int(round(100 * (item["faces"][0]["x"] + item["faces"][0]["w"] / 2))) if item["faces"] else 50,
            "focalY": int(round(100 * (item["faces"][0]["y"] + item["faces"][0]["h"] / 2))) if item["faces"] else 40,
            "widthPx": item["width"],
            "luma": item["luma"],
            "energy": round(len(item["faces"]) * 2 + len(item["people"]) + item["luma"] / 40, 2),
        }
        for item in kept
    ]
    SEED.write_text(json.dumps(seed, indent=2) + "\n")
    print(json.dumps(counts, indent=2))
    print("kept", len(kept), "file", OUT)


if __name__ == "__main__":
    main()
