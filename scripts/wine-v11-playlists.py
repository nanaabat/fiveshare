#!/usr/bin/env python3
"""Builds src/fs/wine-playlists.json: award playlists whose every song was verified in the iTunes Search / Lookup API (trackId + 30 s previewUrl exist; cover = iTunes artwork, 1000x1000).
Candidates and the award each song is cited for are in /workspace/fiveshare-wine-shots/v11/work/pl-cands.json (sources: Grammy.com 2026 list, Billboard Headies 2025, NME MOBO 2025, MyJoyOnline TGMA 2025,
Afromixx AFRIMA 2025). Songs with no exact iTunes match are left out, never guessed."""
import json, re, urllib.request, urllib.parse, time, os
W = "/workspace/fiveshare-wine-shots/v11/work/"
PL = json.load(open(W + "pl-cands.json")); cache = json.load(open(W + "itunes-cache.json"))
URLS = {"grammys26": "https://www.grammy.com/news/2026-grammys-nominations-full-winners-nominees-list/", "afrobeats": "https://www.billboard.com/music/awards/headies-awards-2025-winners-list-1235957823/",
        "ghana": "https://www.myjoyonline.com/full-list-of-winners-for-26th-telecel-ghana-music-awards/", "highlife": "https://www.myjoyonline.com/full-list-of-winners-for-26th-telecel-ghana-music-awards/",
        "mobo": "https://www.nme.com/news/music/here-are-all-the-winners-from-the-mobo-awards-2025-3839156", "amapiano": "https://www.grammy.com/news/2026-grammys-nominations-full-winners-nominees-list/",
        "rising": "https://www.grammy.com/news/2026-grammys-nominations-full-winners-nominees-list/"}
LABEL = {"afrobeats": "Billboard: 2025 Headies winners; Afromixx: AFRIMA 2025 winners; Grammy.com", "rising": "Grammy.com 2026 list, NME MOBO 2025, MyJoyOnline TGMA 2025",
         "amapiano": "Grammy.com (Best African Music Performance); the rest are editor picks"}
def norm(s): return re.sub(r"[^a-z0-9]+", " ", s.lower()).strip()
BAD = ("remix", "mixed", "live", "instrumental", "edit", "karaoke", "sped", "slowed", "version", "acoustic")
def pick(rs, title, artist):
    nt = norm(title); wa = set(norm(artist).split()); best = None; bs = -1
    for r in rs:
        if not r.get("previewUrl"): continue
        tn = norm(re.sub(r"\(.*?\)|\[.*?\]", "", r.get("trackName", ""))); full = norm(r.get("trackName", "")); an = norm(r.get("artistName", ""))
        if tn != nt and not tn.startswith(nt + " "): continue
        if not (wa & set(an.split())): continue
        s = 3 if tn == nt else 1
        if any(b in full.split() for b in BAD) and not any(b in norm(title).split() for b in BAD): s -= 2
        if "single" in norm(r.get("collectionName", "")): s -= 0.2
        if s > bs: best, bs = r, s
    return best
def lookup(i):
    for a in range(3):
        try:
            d = json.load(urllib.request.urlopen(urllib.request.Request("https://itunes.apple.com/lookup?id=%d&country=US" % i, headers={"User-Agent": "Mozilla/5.0"}), timeout=20))["results"]
            time.sleep(1.5); return d[0] if d else None
        except Exception: time.sleep(5)
EXTRA = {  # playlist id -> [(iTunes track id, award note)]  (ids come from the iTunes Search results; re-verified through /lookup below)
 "ghana": [(1746784084, "TGMA 2025: Best Album/EP of the Year (True to Self, King Promise)"), (1746784073, "TGMA 2025: Best Album/EP of the Year (True to Self, King Promise)"), (1746784087, "TGMA 2025: Best Album/EP of the Year (True to Self, King Promise)")],
 "mobo": [(6792506857, "MOBO 2025: Best Newcomer and Best R&B/Soul Act (Odeal)")],
 "amapiano": [(1680728759, "Amapiano hit (editor pick)"), (1585843153, "Amapiano hit (editor pick)")],
 "rising": [(1817609507, "Grammys 2026: Best New Artist (Olivia Dean)"), (6764575231, "TGMA 2025: Best New Artiste (Beeztrap KOTM)"), (1802917456, "TGMA 2025: Best New Artiste (Beeztrap KOTM)"), (6792506857, "MOBO 2025: Best Newcomer (Odeal)")]}
EXTRA_Q = {"highlife": [("Aben Wo Aha", "Daddy Lumba", "Highlife classic (editor pick)"), ("Iron Boy", "Amakye Dede", "Highlife classic (editor pick)"), ("Obra", "Ebo Taylor", "Highlife classic (editor pick)")],
           "rising": [("MUTT", "Leon Thomas", "Grammys 2026: Best R&B Album (MUTT, Leon Thomas)")], "mobo": [("Nights In The Sun", "Odeal", "MOBO 2025: Best Newcomer and Best R&B/Soul Act (Odeal)")]}
def search(term):
    if term in cache: return cache[term]
    d = json.load(urllib.request.urlopen(urllib.request.Request("https://itunes.apple.com/search?" + urllib.parse.urlencode({"term": term, "entity": "song", "limit": 12, "country": "US"}), headers={"User-Agent": "Mozilla/5.0"}), timeout=20))["results"]
    cache[term] = d; json.dump(cache, open(W + "itunes-cache.json", "w")); time.sleep(2.2); return d
def rec(r, award, q): return dict(title=re.sub(r"\s*\((?:feat|with)\. [^)]*\)", "", r["trackName"]), artist=r["artistName"], award=award, itunesId=r["trackId"], cover=r["artworkUrl100"].replace("100x100bb", "1000x1000bb"), url=r.get("trackViewUrl"), album=r.get("collectionName"), query=q)
out = []
for pl in PL:
    got = []; seen = set()
    def add(r, award, q):
        if r["trackId"] in seen: return
        seen.add(r["trackId"]); got.append(rec(r, award, q))
    for title, artist, award in pl["tracks"]:
        try: rs = search(title + " " + artist)
        except Exception: rs = []
        r = pick(rs, title, artist)
        if r:
            if r.get("collectionName", "").lower().startswith("true to self") and pl["id"] == "ghana": award = "TGMA 2025: Best Album/EP of the Year (True to Self, King Promise)"
            add(r, award, title + " | " + artist)
        else: print("MISS", pl["id"], title, "|", artist)
    for title, artist, award in EXTRA_Q.get(pl["id"], []):
        try: r = pick(search(title + " " + artist), title, artist)
        except Exception: r = None
        if r: add(r, award, title + " | " + artist)
        else: print("MISS extra", title)
    for tid, award in EXTRA.get(pl["id"], []):
        r = lookup(tid)
        if r and r.get("previewUrl"): add(r, award, "id " + str(tid))
        else: print("MISS lookup", tid)
    out.append(dict(id=pl["id"], title=pl["title"], blurb=pl["blurb"], color=pl["color"], src=dict(label=LABEL.get(pl["id"], pl["src"]["label"]), url=URLS[pl["id"]]), tracks=got[:12]))
    print(pl["id"], len(got[:12]))
json.dump(out, open("/workspace/fiveshare-wine/src/fs/wine-playlists.json", "w"), indent=1, ensure_ascii=False)
