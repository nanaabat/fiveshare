#!/usr/bin/env python3
"""v11 catalog pass (run once; idempotent). Rules from Jesse: every image or clip appears on ONE post only; a post without its own qualifying media is dropped; official venue / event
images are used with credit and a link; show / film / game posts get a clean still (a text-free frame of the official trailer, chosen by scripts' OCR pass) with the source credited;
every post gets a real profile picture (official YouTube channel avatar, or a crop of the post's own media); new Prime posts (Maxton Hall, Nine to Six) are added.
Usage: python3 scripts/wine-v11-patch.py   (needs Pillow; reads work files from /workspace/fiveshare-wine-shots/v11/work)"""
import json, os, copy, shutil
from PIL import Image
ROOT = "/workspace/fiveshare-wine/"; W = "/workspace/fiveshare-wine-shots/v11/work/"
CAT = ROOT + "src/fs/wine-catalog.json"; PUB = ROOT + "public/"
cat = json.load(open(CAT)); posts = {p["id"]: p for p in cat["posts"]}
before = len(posts)
# ---- 1. stock reuse: one post per file ----
STOCK = {  # post id -> stock file base name (cuisine / mood fit); every file appears once
 "rest-hartford-fleming-s-prime-steakhouse": "dinner-2", "rest-hartford-gather55": "dinner-3", "rest-hartford-the-laurel": "dinner-4", "rest-chicago-cari-o": "plate-2",
 "rest-houston-nancy-s-hustle": "rest-1", "rest-nyc-thai-diner": "rest-2", "rest-nyc-via-carota": "rest-6", "rest-boston-neptune-oyster": "rest-8",
 "rest-hartford-ruth-s-chris-steak-house": "rest-10", "rest-nyc-cho-dang-gol": "rest-11", "rest-nyc-le-veau-d-or": "rest-12", "ev-hartford-firstnight": "party-2"}
proto = {}
for p in cat["posts"]:
    for c in p["media"]["clips"]:
        f = (c.get("poster") or "").split("/")[-1].rsplit(".", 1)[0]
        if f and f not in proto: proto[f] = c
OFFICIAL = {  # post id -> (source file in work/og, site, creator, page url)
 "rest-atlanta-kamayan-atl": ("rest-atlanta-kamayan-atl-0.jpg", "kamayanatl.com", "Kamayan ATL", "https://kamayanatl.com/"),
 "rest-la-holbox": ("rest-la-holbox-0.jpg", "holboxla.com", "Holbox", "https://www.holboxla.com/"),
 "ev-accra-amapiano-brunch": ("ev-accra-amapiano-brunch-0.jpg", "afrofuture.com", "AfroFuture (official event poster)", "https://www.afrofuture.com/upcoming-events/amapiano-brunch-with-jazzwrld-thukuthela"),
 "ev-lagos-wizkid": ("ev-lagos-wizkid-0.jpg", "dettydecfest.com", "Detty December Festival (official)", "https://dettydecfest.com/")}
os.makedirs(PUB + "wine-example/official", exist_ok=True)
for pid, (fn, site, creator, url) in OFFICIAL.items():
    im = Image.open(W + "og/" + fn).convert("RGB"); im.thumbnail((1600, 1600)); out = "wine-example/official/" + pid + ".jpg"; im.save(PUB + out, quality=90)
    posts[pid]["media"] = {"type": "photo", "clips": [{"poster": out, "video": "", "label": "", "handle": posts[pid]["who"], "platform": "instagram", "credit": {"site": site, "creator": creator, "title": "Official image", "pageUrl": url, "license": "Official press image of the venue / event, shown with credit and a link", "mood": False}}]}
keep = set(STOCK) | set(OFFICIAL)
for pid, base in STOCK.items():
    c = copy.deepcopy(proto[base]); posts[pid]["media"] = {"type": "video" if c.get("video") else "photo", "clips": [c]}
drop = [pid for pid, p in posts.items() if p["group"] in ("restaurant", "event") and pid not in keep]
for pid in drop: del posts[pid]
# a trailer used by two posts: the Tantara finale keeps it, part 2 keeps the other two
tp = posts["kd-tantara-p2"]["media"]["clips"]; posts["kd-tantara-p2"]["media"]["clips"] = [c for c in tp if c["yt"]["id"] != "jotnnMcKTBU"]
# ---- 2. new Prime content ----
def eng(a, b): return {"tapins": a, "going": b, "chain": 2, "loves": a // 3, "sends": 3, "example": True}
NEW = [
 {"id": "prime-maxton-s3", "date": "2026-12-16", "group": "prime", "kind": "film", "category": "watch", "cta": "tickets", "city": None, "who": "primevideo", "verified": True,
  "title": "Maxton Hall: new episodes 3 and 4 · Dec 16", "links": {"watchOn": {"label": "Prime Video", "url": "https://www.primevideo.com/detail/0QLSFJPFR39IUZVB490POFMPZJ"}},
  "sources": [{"label": "About Amazon: Maxton Hall Season 3 (episodes 1-2 Dec 9, two new episodes each week, finale Dec 23)", "url": "https://www.aboutamazon.com/news/entertainment/maxton-hall-prime-video", "checked": "2026-12-15"}, {"label": "Prime Video: Maxton Hall Season 3", "url": "https://www.primevideo.com/detail/0QLSFJPFR39IUZVB490POFMPZJ", "checked": "2026-12-15"}],
  "tags": ["prime", "romance", "drama"], "media": {"type": "yt", "clips": [{"yt": {"id": "DT_0VPfvDko", "channel": "Prime Video"}, "label": "Official trailer", "handle": "Prime Video"}]}, "engagement": eng(212, 188)},
 {"id": "prime-maxton-finale", "date": "2026-12-23", "group": "prime", "kind": "film", "category": "watch", "cta": "tickets", "city": None, "who": "primevideo", "verified": True,
  "title": "Maxton Hall finale: episodes 5 and 6 · Dec 23", "links": {"watchOn": {"label": "Prime Video", "url": "https://www.primevideo.com/detail/0QLSFJPFR39IUZVB490POFMPZJ"}},
  "sources": [{"label": "About Amazon: Maxton Hall Season 3 (series finale Dec 23)", "url": "https://www.aboutamazon.com/news/entertainment/maxton-hall-prime-video", "checked": "2026-12-15"}],
  "tags": ["prime", "romance", "drama"], "media": {"type": "yt", "clips": [{"yt": {"id": "VoZ1bc0YUo0", "channel": "Prime Video"}, "label": "Official teaser", "handle": "Prime Video"}]}, "engagement": eng(176, 154)},
 {"id": "prime-nine-to-six", "date": "2026-12-16", "group": "kdrama", "kind": "film", "category": "watch", "cta": "tickets", "city": None, "who": "primevideo", "verified": True,
  "title": "Nine to Six: episode 7 · Dec 16", "links": {"watchOn": {"label": "Prime Video", "url": "https://www.primevideo.com/detail/0JRZLO4QTYXGBBQWGCQ0LF4W5H"}},
  "sources": [{"label": "Pixel Twelve: Nine to Six schedule (episode 7 airs Wed Dec 16, 9 pm KST on SBS; 12 episodes)", "url": "https://pixeltwelve.com/articles/nine-to-six-episode-schedule-cast-where-to-watch", "checked": "2026-12-15"}, {"label": "Amazon MGM Studios press: Nine to Six (launched Nov 25, 2026)", "url": "https://press.amazonmgmstudios.com/us/en/original-series/nine-to-six/1", "checked": "2026-12-15"}, {"label": "Prime Video: Nine to Six", "url": "https://www.primevideo.com/detail/0JRZLO4QTYXGBBQWGCQ0LF4W5H", "checked": "2026-12-15"}],
  "tags": ["kdrama", "prime", "romance", "office"], "media": {"type": "yt", "clips": [{"yt": {"id": "Tp8EdzRITTw", "channel": "Prime Video Singapore"}, "label": "Official teaser trailer", "handle": "Prime Video Singapore"}, {"yt": {"id": "b9khfFqfB9Q", "channel": "Prime Video Singapore"}, "label": "Teaser", "handle": "Prime Video Singapore"}]}, "engagement": eng(231, 204)}]
for n in NEW: posts[n["id"]] = n
# ---- 3. clean stills for every trailer clip (frames chosen by stills.py: OCR text-free, sharp, no letterbox) ----
res = json.load(open(W + "still-res.json")) if os.path.exists(W + "still-res.json") else {}
for p in posts.values():
    for c in p["media"]["clips"]:
        if c.get("yt") and os.path.exists(PUB + "wine-example/stills/" + c["yt"]["id"] + ".jpg"):
            c["still"] = {"src": "wine-example/stills/" + c["yt"]["id"] + ".jpg", "credit": "frame from the official trailer, " + c["yt"]["channel"] + " on YouTube", "url": "https://www.youtube.com/watch?v=" + c["yt"]["id"]}
# ---- 4. profile pictures ----
av = json.load(open(W + "avatars.json")); os.makedirs(PUB + "wine-example/avatar", exist_ok=True)
for pid, p in posts.items():
    a = av.get(pid)
    if a and a.get("file"):
        p["avatar"] = "wine-example/avatar/" + a["file"]; p["avatarCredit"] = a["channel"] + " channel picture on YouTube"; continue
    c = p["media"]["clips"][0]; src = PUB + c["poster"] if c.get("poster") else None
    if src and os.path.exists(src):
        im = Image.open(src).convert("RGB"); w, h = im.size; s = min(w, h); l = (w - s) // 2; t = 0 if h > w else (h - s) // 2
        im.crop((l, t, l + s, t + s)).resize((160, 160), Image.LANCZOS).save(PUB + "wine-example/avatar/av-" + pid + ".jpg", quality=90)
        p["avatar"] = "wine-example/avatar/av-" + pid + ".jpg"
        cr = c.get("credit") or {}
        p["avatarCredit"] = "cropped from this post's own image" + (" (" + cr.get("creator", "") + ", " + cr.get("site", "") + ")" if cr.get("creator") else "")
cat["posts"] = sorted(posts.values(), key=lambda p: (p["date"], p["id"])); cat["generated"] = "2026-12-15"
json.dump(cat, open(CAT, "w"), indent=1, ensure_ascii=False); open(CAT, "a").write("\n")
print("posts before", before, "after", len(cat["posts"]), "dropped", len(drop))
import collections; print(collections.Counter(p["group"] for p in cat["posts"]))
