"""Collect people and scene photographs from each school's public pages.

Instagram files are not downloaded. These are the school's own pages. A picture
that the judge calls a flyer is dropped. Face centers are stored so tiles can
crop onto a person.
"""

from __future__ import annotations

import html
import re
import sqlite3
import threading
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import cv2
import numpy as np

DB = Path(__file__).resolve().parents[1] / "data" / "fiveshare.sqlite"
UA = "Mozilla/5.0 (compatible; Fiveshare/1.0; public campus page)"

LISTINGS = [
    ("amherst", "Amherst College", ["https://www.amherst.edu/", "https://www.amherst.edu/news"]),
    ("mtholyoke", "Mount Holyoke College", ["https://www.mtholyoke.edu/", "https://www.mtholyoke.edu/news/news-stories"]),
    ("smith", "Smith College", ["https://www.smith.edu/", "https://www.smith.edu/news-events", "https://www.smith.edu/news-events/news"]),
    ("hampshire", "Hampshire College", ["https://www.hampshire.edu/", "https://www.hampshire.edu/news"]),
    ("umass", "UMASS", ["https://www.umass.edu/"]),
    ("mit", "MIT", ["https://www.mit.edu/"]),
    ("harvard", "Harvard College", ["https://www.harvard.edu/"]),
    ("bu", "Boston University", ["https://www.bu.edu/"]),
    ("northeastern", "Northeastern", ["https://www.northeastern.edu/"]),
]


def fetch(url: str, limit: int = 20_000_000) -> bytes | None:
    request = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,image/*;q=0.9,*/*;q=0.8"})
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            if response.status != 200:
                return None
            data = response.read(limit)
            if len(data) >= limit:
                return None
            return data
    except Exception:
        return None


def upgrade(url: str) -> str:
    url = html.unescape(url).split("#")[0].split("?")[0]
    url = re.sub(r"/styles/[^/]+/(?:public|private)/", "/", url)
    url = re.sub(r"\.(jpe?g|png)\.webp$", r".\1", url, flags=re.I)
    return url


def page_images(page_url: str, text: str) -> list[str]:
    found: list[str] = []
    for match in re.finditer(r'(?:src|content)="([^"]+\.(?:jpe?g|png|webp)[^"]*)"', text, re.I):
        absolute = urllib.request.urljoin(page_url, html.unescape(match.group(1)))
        if re.search(r"logo|icon|sprite|favicon|footer|badge|wordmark|thumbnail|emoji|arrow", absolute, re.I):
            continue
        if re.search(r"/(?:1_1_320|16_9_320|200x|96x96|thumbnail)/", absolute, re.I):
            continue
        original = upgrade(absolute)
        if original not in found:
            found.append(original)
    return found


def article_links(page_url: str, text: str) -> list[str]:
    links: list[str] = []
    for match in re.finditer(r'href="([^"]+)"', text):
        href = urllib.request.urljoin(page_url, html.unescape(match.group(1))).split("#")[0]
        if any(token in href for token in ("/news", "/stories", "/story")) and href.rstrip("/") != page_url.rstrip("/"):
            if "?" in href or href.endswith((".jpg", ".png", ".pdf", ".webp")):
                continue
            if href not in links:
                links.append(href)
    return links[:6]


def focal_and_luma(image: np.ndarray) -> tuple[int, int, int, int]:
    height, width = image.shape[:2]
    small = image
    if width > 800:
        small = cv2.resize(image, (800, int(height * 800 / width)))
    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
    luma = int(gray.mean())
    net = focal_and_luma.net
    if net is None:
        return 50, 36, luma, 0
    blob = cv2.dnn.blobFromImage(cv2.resize(small, (300, 300)), 1.0, (300, 300), (104.0, 177.0, 123.0))
    with FACE_LOCK:
        net.setInput(blob)
        detections = net.forward()
    boxes = []
    sh, sw = small.shape[:2]
    for index in range(detections.shape[2]):
        confidence = float(detections[0, 0, index, 2])
        if confidence < 0.6:
            continue
        x1, y1, x2, y2 = detections[0, 0, index, 3:7]
        boxes.append((max(0.0, float(x1)), max(0.0, float(y1)), min(1.0, float(x2)), min(1.0, float(y2)), confidence))
    if not boxes:
        return 50, 38, luma, 0
    weight = 0.0
    cx = 0.0
    cy = 0.0
    for x1, y1, x2, y2, confidence in boxes:
        area = max(0.001, (x2 - x1) * (y2 - y1))
        cx += ((x1 + x2) / 2) * area
        cy += ((y1 + y2) / 2) * area
        weight += area
    return int(round(100 * cx / weight)), int(round(100 * cy / weight)), luma, len(boxes)


focal_and_luma.net = None
FACE_LOCK = threading.Lock()


def prepare_net() -> None:
    proto = Path(__file__).resolve().parent / "models" / "deploy.prototxt"
    weights = Path(__file__).resolve().parent / "models" / "res10_300x300_ssd_iter_140000.caffemodel"
    focal_and_luma.net = cv2.dnn.readNetFromCaffe(str(proto), str(weights))


def looks_designed(image: np.ndarray) -> bool:
    small = cv2.resize(image, (240, 160))
    hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
    mask = ((hsv[:, :, 1] > 150) & (hsv[:, :, 2] > 80)).astype(np.uint8)
    count, _, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
    if count <= 1:
        return False
    largest = float(stats[1:, cv2.CC_STAT_AREA].max()) / float(small.shape[0] * small.shape[1])
    return largest > 0.16


def classify_one(item: tuple[str, str, str, str]) -> tuple | None:
    school_id, name, image_url, page_url = item
    data = fetch(image_url, 8_000_000)
    if not data:
        return None
    image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None or min(image.shape[0], image.shape[1]) < 480:
        return None
    focal_x, focal_y, luma, faces = focal_and_luma(image)
    if faces < 1 or looks_designed(image):
        return None
    return (school_id, name, image_url, page_url, focal_x, focal_y, int(image.shape[1]), luma, faces)


def collect() -> list[tuple[str, str, str, str]]:
    items: list[tuple[str, str, str, str]] = []
    seen: set[tuple[str, str]] = set()
    for school_id, name, pages in LISTINGS:
        for page in pages:
            raw = fetch(page, 1_200_000)
            if not raw:
                print("miss", page)
                continue
            text = raw.decode("utf-8", "ignore")
            targets = [page, *article_links(page, text)]
            for target in targets:
                body = text if target == page else None
                if body is None:
                    got = fetch(target, 700_000)
                    if not got:
                        continue
                    body = got.decode("utf-8", "ignore")
                for image in page_images(target, body):
                    key = (school_id, image)
                    if key in seen:
                        continue
                    seen.add(key)
                    if sum(1 for item in items if item[0] == school_id) >= 28:
                        continue
                    items.append((school_id, name, image, target))
    print("candidates", len(items))
    return items


def main() -> None:
    items = collect()
    kept: list[tuple] = []
    prepare_net()
    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = [pool.submit(classify_one, item) for item in items]
        done = 0
        for future in as_completed(futures):
            done += 1
            result = future.result()
            if result:
                kept.append(result)
            if done % 15 == 0 or done == len(items):
                print("checked", done, "/", len(items), "kept", len(kept))
    db = sqlite3.connect(DB)
    for column, kind in (("focal_x", "INTEGER"), ("focal_y", "INTEGER"), ("width_px", "INTEGER"), ("luma", "INTEGER")):
        have = {row[1] for row in db.execute("PRAGMA table_info(school_covers)")}
        if column not in have:
            db.execute(f"ALTER TABLE school_covers ADD COLUMN {column} {kind}")
    db.execute("DELETE FROM school_covers WHERE source = 'page'")
    # Prefer photographs of people, then larger files. Cap each school.
    kept.sort(key=lambda row: (row[0], -(row[8] > 0), -row[6]))
    per_school: dict[str, int] = {}
    for school_id, name, image_url, page_url, focal_x, focal_y, width_px, luma, _faces in kept:
        count = per_school.get(school_id, 0)
        if count >= 18:
            continue
        per_school[school_id] = count + 1
        db.execute(
            """INSERT OR REPLACE INTO school_covers
               (school_id, image_url, page_url, credit, source, category, focal_x, focal_y, width_px, luma)
               VALUES (?, ?, ?, ?, 'page', NULL, ?, ?, ?, ?)""",
            (school_id, image_url, page_url, name, focal_x, focal_y, width_px, luma),
        )
    db.commit()
    print(db.execute("SELECT school_id, COUNT(*) FROM school_covers WHERE source = 'page' GROUP BY school_id").fetchall())


if __name__ == "__main__":
    main()
