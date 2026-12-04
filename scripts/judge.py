"""Decide whether a campus image is a photograph or a flyer.

A photograph is a picture of people or a place. A flyer is a graphic or a
page of type. The decision uses Tesseract (confident word count) and OpenCV's
DNN face detector plus the HOG person detector. Prints:

    kind words faces

kind is photo, flyer, or excluded (the file could not be read).
"""

from __future__ import annotations

import sys
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parent
MODEL_DIR = ROOT / "models"
PROTO = str(MODEL_DIR / "deploy.prototxt")
WEIGHTS = str(MODEL_DIR / "res10_300x300_ssd_iter_140000.caffemodel")

_NET: cv2.dnn.Net | None = None
_HOG: cv2.HOGDescriptor | None = None
_EYES: cv2.CascadeClassifier | None = None


def _net() -> cv2.dnn.Net:
    global _NET
    if _NET is None:
        _NET = cv2.dnn.readNetFromCaffe(PROTO, WEIGHTS)
    return _NET


def _hog() -> cv2.HOGDescriptor:
    global _HOG
    if _HOG is None:
        _HOG = cv2.HOGDescriptor()
        _HOG.setSVMDetector(cv2.HOGDescriptor_getDefaultPeopleDetector())
    return _HOG


def _load(path: str) -> np.ndarray | None:
    image = cv2.imread(path)
    if image is None:
        return None
    height, width = image.shape[:2]
    if width > 1000:
        image = cv2.resize(image, (1000, int(height * 1000 / width)), interpolation=cv2.INTER_AREA)
    return image


def _eyes() -> cv2.CascadeClassifier:
    global _EYES
    if _EYES is None:
        _EYES = cv2.CascadeClassifier("/usr/share/opencv4/haarcascades/haarcascade_eye.xml")
    return _EYES


def _faces(image: np.ndarray) -> int:
    """DNN face boxes. A wide box with no eyes is a pattern, not a person."""
    height, width = image.shape[:2]
    blob = cv2.dnn.blobFromImage(cv2.resize(image, (300, 300)), 1.0, (300, 300), (104.0, 177.0, 123.0))
    net = _net()
    net.setInput(blob)
    detections = net.forward()
    eyes = _eyes()
    count = 0
    for index in range(detections.shape[2]):
        confidence = float(detections[0, 0, index, 2])
        if confidence < 0.7:
            continue
        x1, y1, x2, y2 = (detections[0, 0, index, 3:7] * [width, height, width, height]).astype(int)
        x1 = max(0, int(x1))
        y1 = max(0, int(y1))
        x2 = min(width - 1, int(x2))
        y2 = min(height - 1, int(y2))
        box_width = (x2 - x1) / max(width, 1)
        crop = image[y1 : y1 + max(1, (y2 - y1) // 2), x1:x2]
        found = 0
        if crop.size:
            gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
            found = len(eyes.detectMultiScale(gray, 1.08, 3, minSize=(6, 6)))
        if found == 0 and box_width > 0.22:
            continue
        count += 1
    return count


def _people(image: np.ndarray) -> int:
    """HOG person detector. Display type scores as a weak hit, so only strong boxes count."""
    height, width = image.shape[:2]
    scale = min(1.0, 640 / max(width, 1))
    small = cv2.resize(image, (max(64, int(width * scale)), max(64, int(height * scale))))
    rects, weights = _hog().detectMultiScale(small, winStride=(8, 8), padding=(8, 8), scale=1.05)
    return sum(1 for weight in weights if float(weight) >= 1.2)


def _words(image: np.ndarray) -> int:
    import subprocess
    import tempfile

    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    big = cv2.resize(gray, None, fx=1.3, fy=1.3, interpolation=cv2.INTER_CUBIC)
    with tempfile.NamedTemporaryFile(suffix=".png") as handle:
        cv2.imwrite(handle.name, big)
        try:
            out = subprocess.check_output(
                ["tesseract", handle.name, "stdout", "--psm", "6", "tsv"],
                stderr=subprocess.DEVNULL,
                timeout=20,
            ).decode("utf-8", "ignore")
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
            return 0
    count = 0
    for line in out.splitlines()[1:]:
        parts = line.split("\t")
        if len(parts) < 12:
            continue
        text = parts[11].strip()
        try:
            confidence = float(parts[10])
        except ValueError:
            continue
        if confidence < 55 or len(text) < 4 or not text.isalpha():
            continue
        if any(letter in text.lower() for letter in "aeiou"):
            count += 1
    return count


def _texture(image: np.ndarray) -> tuple[float, float, float, float]:
    small = cv2.resize(image, (240, 160), interpolation=cv2.INTER_AREA)
    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY).astype(np.float32)
    hsv = cv2.cvtColor(small, cv2.COLOR_BGR2HSV)
    stds: list[float] = []
    height, width = gray.shape
    for y in range(0, height - 8, 8):
        for x in range(0, width - 8, 8):
            stds.append(float(gray[y : y + 8, x : x + 8].std()))
    values = np.array(stds) if stds else np.array([0.0])
    saturation = float((hsv[:, :, 1] > 120).mean())
    mask = ((hsv[:, :, 1] > 140) & (hsv[:, :, 2] > 80)).astype(np.uint8)
    count, _, stats, _ = cv2.connectedComponentsWithStats(mask, 8)
    areas = stats[1:, cv2.CC_STAT_AREA] if count > 1 else np.array([0])
    largest = float(areas.max()) / float(small.shape[0] * small.shape[1]) if len(areas) else 0.0
    return float(np.median(values)), float(np.percentile(values, 20)), saturation, largest


def judge_image(image: np.ndarray | None) -> tuple[str, int, int]:
    if image is None:
        return "excluded", 0, 0
    height, width = image.shape[:2]
    if width > 1000:
        image = cv2.resize(image, (1000, int(height * 1000 / width)), interpolation=cv2.INTER_AREA)
    words = _words(image)
    faces = _faces(image)
    people = _people(image)
    median, low, saturation, largest = _texture(image)
    # A big slab of one saturated color is display type or an illustration,
    # even when a pattern inside it trips the face detector.
    if largest > 0.09 or words >= 6:
        return "flyer", words, faces
    person = faces > 0 or people > 0
    # Type sitting on a flat designed background is a poster, not a portrait.
    if person and not (words >= 1 and low < 6):
        return "photo", words, faces
    # A scene: almost no readable type, photographic texture, not a flat graphic.
    if words == 0 and not person and median >= 12 and saturation < 0.42 and low >= 1.5:
        return "photo", words, faces
    return "flyer", words, faces


def judge(path: str) -> tuple[str, int, int]:
    return judge_image(_load(path))


def main() -> None:
    if len(sys.argv) != 2:
        print("excluded 0 0")
        raise SystemExit(2)
    kind, words, faces = judge(sys.argv[1])
    print(f"{kind} {words} {faces}")


if __name__ == "__main__":
    main()
