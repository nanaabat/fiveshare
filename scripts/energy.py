"""Score campus photos for vivid group energy and pull athletics pictures.

A high score means several people, strong color, and an outdoor or stage scene.
A single posed headshot in a plain room scores low. Flyers are not downloaded
from Instagram.
"""

from __future__ import annotations

import html
import json
import re
import sqlite3
import threading
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import cv2
import numpy as np

DB = Path(__file__).resolve().parents[1] / "data" / "fiveshare.sqlite"
SEED = Path(__file__).resolve().parents[1] / "config" / "school-photos.json"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
NET = None
LOCK = threading.Lock()

PAGES = [
    ("amherst", "Amherst College", "https://athletics.amherst.edu/"),
    ("mtholyoke", "Mount Holyoke College", "https://athletics.mtholyoke.edu/"),
    ("smith", "Smith College", "https://smithpioneers.com/"),
    ("hampshire", "Hampshire College", "https://athletics.hampshire.edu/"),
    ("umass", "UMASS", "https://umassathletics.com/"),
    ("amherst", "Amherst College", "https://www.amherst.edu/campuslife/arts"),
    ("smith", "Smith College", "https://www.smith.edu/academics/theatre"),
]


def fetch(url: str, limit: int = 7_000_000) -> bytes | None:
    request = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,image/*;q=0.9,*/*;q=0.8"})
    try:
        with urllib.request.urlopen(request, timeout=14) as response:
            if response.status != 200:
                return None
            data = response.read(limit)
            return None if len(data) >= limit else data
    except Exception:
        return None


def images_from(page: str, text: str) -> list[str]:
    found: list[str] = []
    chunks = re.findall(r'(?:src|content)="([^"]+\.(?:jpe?g|png|webp)[^"]*)"', text, re.I)
    chunks += re.findall(r'https?://[^"\'\s>]+\.(?:jpe?g|png|webp)', text, re.I)
    for raw in chunks:
        absolute = urllib.request.urljoin(page, html.unescape(raw)).split("?")[0]
        if re.search(r"logo|icon|sprite|favicon|badge|wordmark|placeholder|thumbnail_default|rotator|sportsmanship", absolute, re.I):
            continue
        absolute = re.sub(r"/styles/[^/]+/(?:public|private)/", "/", absolute)
        if absolute not in found:
            found.append(absolute)
    return found[:30]


def faces_of(image: np.ndarray) -> list[tuple[float, float, float]]:
    small = image
    height, width = image.shape[:2]
    if width > 640:
        small = cv2.resize(image, (640, int(height * 640 / width)))
    blob = cv2.dnn.blobFromImage(cv2.resize(small, (300, 300)), 1.0, (300, 300), (104.0, 177.0, 123.0))
    with LOCK:
        NET.setInput(blob)
        detections = NET.forward()
    boxes = []
    for index in range(detections.shape[2]):
        confidence = float(detections[0, 0, index, 2])
        if confidence < 0.55:
            continue
        x1, y1, x2, y2 = [float(value) for value in detections[0, 0, index, 3:7]]
        area = max(0.0, min(1.0, x2) - max(0.0, x1)) * max(0.0, min(1.0, y2) - max(0.0, y1))
        if area < 0.004:
            continue
        boxes.append(((max(0.0, x1) + min(1.0, x2)) / 2, (max(0.0, y1) + min(1.0, y2)) / 2, area))
    return boxes


def measure(image: np.ndarray) -> tuple[float, int, int, int, int] | None:
    height, width = image.shape[:2]
    if min(height, width) < 420:
        return None
    boxes = faces_of(image)
    small = cv2.resize(image, (360, int(height * 360 / width)))
    hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
    sat = float(hsv[:, :, 1].mean())
    luma = int(cv2.cvtColor(small, cv2.COLOR_BGR2GRAY).mean())
    rgb = cv2.cvtColor(small, cv2.COLOR_BGR2RGB).astype(np.float32)
    red, green, blue = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    rg = red - green
    yb = 0.5 * (red + green) - blue
    colorfulness = float(np.hypot(rg.std(), yb.std()) + 0.3 * np.hypot(rg.mean(), yb.mean()))
    top = hsv[: max(1, int(small.shape[0] * 0.38))]
    sky = float(((top[:, :, 0] > 90) & (top[:, :, 0] < 140) & (top[:, :, 1] > 30)).mean())
    grass = float(((hsv[:, :, 0] > 35) & (hsv[:, :, 0] < 90) & (hsv[:, :, 1] > 35)).mean())
    outdoor = sky > 0.06 or grass > 0.1
    people = len(boxes)
    biggest = max((box[2] for box in boxes), default=0.0)
    headshot = people <= 1 and biggest > 0.045 and sat < 90 and not outdoor
    stage = luma < 95 and sat > 65 and people >= 1
    energy = (
        min(people, 8) * 1.7
        + colorfulness / 20
        + sat / 42
        + (3.0 if outdoor else 0)
        + (2.4 if stage else 0)
        + (2.0 if people >= 3 else 0)
        - (3.4 if headshot else 0)
        - (1.8 if sat < 32 else 0)
    )
    if people:
        biggest = max(boxes, key=lambda box: box[2])
        focal_x = int(round(100 * biggest[0]))
        focal_y = int(round(100 * biggest[1]))
    else:
        focal_x, focal_y = 50, 40
    return energy, people, focal_x, focal_y, luma


def score_url(item: tuple[str, str, str, str]) -> tuple | None:
    school_id, name, image_url, page_url = item
    data = fetch(image_url)
    if not data:
        return None
    image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        return None
    measured = measure(image)
    if not measured:
        return None
    energy, people, focal_x, focal_y, luma = measured
    return (school_id, name, image_url, page_url, focal_x, focal_y, int(image.shape[1]), luma, round(energy, 2), people)


def main() -> None:
    global NET
    root = Path(__file__).resolve().parent / "models"
    NET = cv2.dnn.readNetFromCaffe(str(root / "deploy.prototxt"), str(root / "res10_300x300_ssd_iter_140000.caffemodel"))
    db = sqlite3.connect(DB)
    columns = {row[1] for row in db.execute("PRAGMA table_info(school_covers)")}
    if "energy" not in columns:
        db.execute("ALTER TABLE school_covers ADD COLUMN energy REAL")
    jobs: list[tuple[str, str, str, str]] = []
    seen: set[str] = set()
    for school_id, _name, page in PAGES:
        raw = fetch(page, 900_000)
        if not raw:
            print("miss", page)
            continue
        for image in images_from(page, raw.decode("utf-8", "ignore")):
            if image in seen:
                continue
            seen.add(image)
            jobs.append((school_id, _name, image, page))
    existing = db.execute(
        "SELECT school_id, COALESCE(credit, school_id), image_url, page_url FROM school_covers WHERE source = 'page'"
    ).fetchall()
    for row in existing:
        if row[2] not in seen:
            seen.add(row[2])
            jobs.append(tuple(row))
    events = db.execute(
        """SELECT school_id, school_id, image_url, url FROM (
             SELECT school_id, image_url, url FROM events
             WHERE image_url IS NOT NULL AND school_id IN ('amherst','mtholyoke','smith','hampshire','umass')
             GROUP BY image_url
           ) LIMIT 80"""
    ).fetchall()
    for row in events:
        if row[2] not in seen:
            seen.add(row[2])
            jobs.append((row[0], row[0], row[2], row[3] or row[2]))
    print("scoring", len(jobs))
    scored: list[tuple] = []
    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = [pool.submit(score_url, job) for job in jobs]
        done = 0
        for future in as_completed(futures):
            done += 1
            result = future.result()
            if result and result[9] >= 1:
                scored.append(result)
            if done % 20 == 0 or done == len(jobs):
                print("checked", done, "kept faces", len(scored))
    scored.sort(key=lambda row: (row[0], -row[8]))
    per: dict[str, int] = {}
    db.execute("DELETE FROM school_covers WHERE source = 'page'")
    for school_id, name, image_url, page_url, focal_x, focal_y, width_px, luma, energy, people in scored:
        count = per.get(school_id, 0)
        if count >= 16:
            continue
        if people < 2 and energy < 8:
            continue
        per[school_id] = count + 1
        db.execute(
            """INSERT INTO school_covers
               (school_id, image_url, page_url, credit, source, category, focal_x, focal_y, width_px, luma, energy)
               VALUES (?, ?, ?, ?, 'page', NULL, ?, ?, ?, ?, ?)""",
            (school_id, image_url, page_url, name, focal_x, focal_y, width_px, luma, energy),
        )
    db.commit()
    print(db.execute("SELECT school_id, COUNT(*), ROUND(MAX(energy),1), ROUND(AVG(energy),1) FROM school_covers WHERE source='page' GROUP BY school_id").fetchall())
    rows = db.execute(
        """SELECT school_id, image_url, page_url, credit, focal_x, focal_y, width_px, luma, energy
           FROM school_covers WHERE source='page' ORDER BY energy DESC"""
    ).fetchall()
    photos = [
        {
            "schoolId": row[0],
            "imageUrl": row[1],
            "pageUrl": row[2],
            "credit": row[3],
            "focalX": row[4],
            "focalY": row[5],
            "widthPx": row[6],
            "luma": row[7],
            "energy": row[8],
        }
        for row in rows
    ]
    SEED.write_text(json.dumps(photos, indent=2) + "\n")
    print("seed", len(photos), "top", [(item["schoolId"], item["energy"]) for item in photos[:8]])


if __name__ == "__main__":
    main()
