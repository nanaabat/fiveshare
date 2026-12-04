"""Relabel every event image and refresh school news photographs.

Downloads are classified with scripts/judge.py. A download that fails is
stored as excluded, not as a photo. School rows then borrow only the covers
that came back as photographs.
"""

from __future__ import annotations

import html
import re
import sqlite3
import urllib.request
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

import cv2
import numpy as np

from judge import judge_image

DB = Path(__file__).resolve().parents[1] / "data" / "fiveshare.sqlite"
UA = "Mozilla/5.0 (compatible; Fiveshare/1.0; +https://fiveshare.local)"

LISTINGS = [
    ("amherst", "Amherst College", ["https://www.amherst.edu/news", "https://www.amherst.edu/"]),
    ("mtholyoke", "Mount Holyoke College", ["https://www.mtholyoke.edu/news/news-stories", "https://www.mtholyoke.edu/"]),
    ("smith", "Smith College", ["https://www.smith.edu/news-events", "https://www.smith.edu/news-events/news"]),
    ("hampshire", "Hampshire College", ["https://www.hampshire.edu/news"]),
    ("umass", "UMASS", ["https://www.umass.edu/"]),
]


def fetch(url: str, limit: int = 22_000_000) -> bytes | None:
    request = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,image/*;q=0.9,*/*;q=0.8"})
    try:
        with urllib.request.urlopen(request, timeout=18) as response:
            if response.status != 200:
                return None
            return response.read(limit)
    except Exception:
        return None


def upgrade(url: str) -> str:
    url = html.unescape(url).split("#")[0].split("?")[0]
    url = re.sub(r"/styles/[^/]+/(?:public|private)/", "/", url)
    url = re.sub(r"\.(jpe?g|png)\.webp$", r".\1", url, flags=re.I)
    return url


def wide_style(url: str) -> bool:
    match = re.search(r"/styles/[^/]*?(\d{3,4})", url)
    return bool(match and int(match.group(1)) >= 640)


def page_images(page_url: str, html_text: str) -> list[tuple[str, str]]:
    found: list[tuple[str, str]] = []
    for match in re.finditer(r'(?:src|content)="([^"]+\.(?:jpe?g|png|webp)[^"]*)"', html_text, re.I):
        absolute = urllib.request.urljoin(page_url, html.unescape(match.group(1)))
        if re.search(r"logo|icon|sprite|favicon|footer-bg", absolute, re.I):
            continue
        styled = html.unescape(absolute).split("#")[0]
        original = upgrade(styled)
        found.append((original, page_url))
        if original != styled.split("?")[0] and wide_style(styled):
            found.append((styled.split("?")[0], page_url))
    return found


def article_links(page_url: str, html_text: str) -> list[str]:
    links = []
    for match in re.finditer(r'href="([^"]+)"', html_text):
        href = urllib.request.urljoin(page_url, html.unescape(match.group(1)))
        if any(token in href for token in ("/news", "/stories", "/story", "/article")) and href.rstrip("/") != page_url.rstrip("/"):
            if "?" in href or href.endswith((".jpg", ".png", ".pdf")):
                continue
            links.append(href.split("#")[0])
    unique = []
    for link in links:
        if link not in unique:
            unique.append(link)
    return unique[:8]


def collect_covers() -> list[tuple[str, str, str, str]]:
    """(school_id, name, image_url, page_url)"""
    covers: list[tuple[str, str, str, str]] = []
    seen: set[tuple[str, str]] = set()
    for school_id, name, pages in LISTINGS:
        for page in pages:
            text = fetch(page, 1_500_000)
            if not text:
                print("listing failed", page)
                continue
            html_text = text.decode("utf-8", "ignore")
            targets = [page, *article_links(page, html_text)]
            for target in targets:
                body = html_text if target == page else None
                if body is None:
                    raw = fetch(target, 800_000)
                    if not raw:
                        continue
                    body = raw.decode("utf-8", "ignore")
                for image, source in page_images(target, body):
                    key = (school_id, image)
                    if key in seen:
                        continue
                    seen.add(key)
                    covers.append((school_id, name, image, source))
    print("cover candidates", len(covers))
    return covers


def classify_one(url: str) -> tuple[str, str, int, int, int]:
    data = fetch(url)
    if not data:
        return url, "excluded", 0, 0, 0
    image = cv2.imdecode(np.frombuffer(data, dtype=np.uint8), cv2.IMREAD_COLOR)
    if image is None:
        return url, "excluded", 0, 0, 0
    kind, words, faces = judge_image(image)
    return url, kind, words, faces, int(image.shape[1])


def main() -> None:
    covers = collect_covers()
    db = sqlite3.connect(DB)
    event_urls = [row[0] for row in db.execute("SELECT DISTINCT image_url FROM events WHERE image_url IS NOT NULL")]
    urls = list(dict.fromkeys([*event_urls, *[item[2] for item in covers]]))
    print("classifying", len(urls))
    results: dict[str, tuple[str, int, int, int]] = {}
    with ProcessPoolExecutor(max_workers=4) as pool:
        futures = [pool.submit(classify_one, url) for url in urls]
        done = 0
        for future in as_completed(futures):
            url, kind, words, faces, width = future.result()
            results[url] = (kind, words, faces, width)
            done += 1
            if done % 25 == 0 or done == len(urls):
                print("classified", done, "/", len(urls), kind)

    db.execute("DELETE FROM image_kinds")
    db.executemany(
        "INSERT INTO image_kinds (image_url, kind, words, score, checked_at) VALUES (?, ?, ?, ?, strftime('%s','now')*1000)",
        [(url, kind, words, faces) for url, (kind, words, faces, _width) in results.items()],
    )
    db.execute("DELETE FROM school_covers WHERE source = 'page'")
    kept = 0
    for school_id, name, image, page in covers:
        kind, _words, _faces, width = results.get(image, ("excluded", 0, 0, 0))
        if kind != "photo" or width < 600:
            continue
        db.execute(
            "INSERT OR IGNORE INTO school_covers (school_id, image_url, page_url, credit, source, category) VALUES (?, ?, ?, ?, 'page', NULL)",
            (school_id, image, page, name),
        )
        kept += 1
    db.commit()
    print("covers kept", kept)
    print(db.execute("SELECT kind, COUNT(*) FROM image_kinds GROUP BY kind").fetchall())
    print(db.execute("SELECT school_id, COUNT(*) FROM school_covers GROUP BY school_id").fetchall())


if __name__ == "__main__":
    main()
