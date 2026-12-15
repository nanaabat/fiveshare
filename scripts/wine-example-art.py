#!/usr/bin/env python3
"""Generates the EXAMPLE (fake, placeholder) art for the Wine feed draft: public/wine-example/*.jpg.
Flat vector-ish scenes only, nothing real. No blur filters (soft look comes from stacked translucent shapes).
Run: python3 scripts/wine-example-art.py"""
import math, random, os
from PIL import Image, ImageDraw

W, H = 560, 700
OUT = os.path.join(os.path.dirname(__file__), "..", "public", "wine-example")
os.makedirs(OUT, exist_ok=True)

def lerp(a, b, t): return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))

def vgrad(top, bot, mid=None):
    im = Image.new("RGB", (W, H)); d = ImageDraw.Draw(im)
    for y in range(H):
        t = y / (H - 1)
        c = lerp(top, bot, t) if mid is None else (lerp(top, mid, t * 2) if t < .5 else lerp(mid, bot, (t - .5) * 2))
        d.line([(0, y), (W, y)], fill=c)
    return im

def discs(im, rnd, n, palette, rmin, rmax, alpha=(40, 110), ymin=0, ymax=1):
    ov = Image.new("RGBA", im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
    for _ in range(n):
        r = rnd.randint(rmin, rmax); x = rnd.randint(-r // 2, W + r // 2); y = int(rnd.uniform(ymin, ymax) * H)
        c = rnd.choice(palette); d.ellipse([x - r, y - r, x + r, y + r], fill=c + (rnd.randint(*alpha),))
    im.paste(Image.alpha_composite(im.convert("RGBA"), ov).convert("RGB"))

def grain(im, rnd, amt=7):
    px = im.load()
    for _ in range(W * H // 6):
        x = rnd.randrange(W); y = rnd.randrange(H); r, g, b = px[x, y]; k = rnd.randint(-amt, amt)
        px[x, y] = (max(0, min(255, r + k)), max(0, min(255, g + k)), max(0, min(255, b + k)))

def party(seed, v):
    rnd = random.Random(seed)
    pals = [((24, 18, 60), (150, 40, 120)), ((10, 28, 70), (210, 90, 60)), ((40, 12, 50), (230, 120, 90)), ((12, 20, 40), (60, 120, 190))]
    top, bot = pals[v % 4]; im = vgrad(top, bot)
    discs(im, rnd, 46, [(255, 210, 120), (255, 150, 190), (160, 200, 255), (255, 255, 255)], 14, 70, (30, 100))
    d = ImageDraw.Draw(im)
    for i in range(14): d.line([(rnd.randint(0, W), 0), (rnd.randint(0, W), rnd.randint(40, 280))], fill=(255, 235, 190), width=2)  # string lights
    for i in range(18): x = rnd.randint(0, W); y = rnd.randint(0, H); s = rnd.randint(4, 9); d.rectangle([x, y, x + s, y + s * 2], fill=rnd.choice([(255, 220, 90), (255, 120, 160), (120, 220, 255)]))  # confetti
    for i in range(7):  # silhouettes
        x = 40 + i * 80 + rnd.randint(-15, 15); h = rnd.randint(150, 230); d.ellipse([x - 22, H - h - 44, x + 22, H - h], fill=(14, 10, 24)); d.rounded_rectangle([x - 34, H - h, x + 34, H + 10], 26, fill=(14, 10, 24))
    return im

def trip(seed, v):
    rnd = random.Random(seed)
    skies = [((250, 214, 190), (255, 244, 232)), ((150, 190, 232), (240, 246, 252)), ((60, 80, 140), (240, 170, 140)), ((200, 220, 240), (255, 255, 255))]
    top, bot = skies[v % 4]; im = vgrad(top, bot); d = ImageDraw.Draw(im)
    sx, sy = rnd.randint(120, 440), rnd.randint(120, 260); d.ellipse([sx - 54, sy - 54, sx + 54, sy + 54], fill=(255, 246, 220))
    cols = [(150, 168, 205), (108, 128, 170), (70, 90, 135), (38, 54, 92)]
    for li, c in enumerate(cols):
        base = 330 + li * 90; pts = [(0, H), (0, base)]; x = 0
        while x < W: x += rnd.randint(50, 120); pts.append((x, base - rnd.randint(40, 170) + (x % 7) * 3))
        pts += [(W, H)]; d.polygon(pts, fill=c)
        for p in pts[2:-1:2]:  # snow caps
            d.polygon([(p[0] - 20, p[1] + 30), p, (p[0] + 20, p[1] + 30)], fill=(244, 248, 255))
    for i in range(10): x = rnd.randint(0, W); y = rnd.randint(520, 680); d.polygon([(x, y), (x - 14, y + 46), (x + 14, y + 46)], fill=(22, 40, 48))  # pines
    return im

def film(seed, v):
    rnd = random.Random(seed)
    cur = [((70, 8, 18), (150, 20, 36)), ((24, 24, 44), (80, 70, 120)), ((60, 22, 8), (180, 90, 30)), ((8, 40, 56), (30, 120, 130))][v % 4]
    im = vgrad(cur[0], cur[1]); d = ImageDraw.Draw(im)
    for x in range(0, W, 28): d.rectangle([x, 0, x + 12, H], fill=lerp(cur[0], cur[1], .5 + .4 * math.sin(x / 22.0)))  # curtain folds
    sc = [90, 150, 470, 380]; ov = Image.new("RGBA", im.size, (0, 0, 0, 0)); od = ImageDraw.Draw(ov)
    od.polygon([(W // 2 - 12, H), (W // 2 + 12, H), (sc[2], sc[3]), (sc[0], sc[3])], fill=(255, 240, 200, 38))  # projector beam
    im.paste(Image.alpha_composite(im.convert("RGBA"), ov).convert("RGB")); d = ImageDraw.Draw(im)
    d.rectangle([sc[0], sc[1], sc[2], sc[3]], fill=(250, 244, 228)); d.rectangle([sc[0] + 20, sc[1] + 20, sc[2] - 20, sc[3] - 20], fill=lerp((250, 190, 120), (120, 150, 210), (v % 4) / 3))
    d.polygon([(250, 330), (310, 250), (370, 330)], fill=(30, 24, 36)); d.ellipse([300, 190, 340, 230], fill=(30, 24, 36))
    for r in range(4):
        y = 470 + r * 60
        for i in range(8): x = 30 + i * 66 + (r % 2) * 20; d.rounded_rectangle([x, y, x + 52, y + 80], 14, fill=(18, 6, 10))
    return im

def game(seed, v):
    rnd = random.Random(seed)
    felt = [(26, 94, 70), (120, 40, 40), (30, 60, 110), (200, 140, 60)][v % 4]
    im = Image.new("RGB", (W, H), felt); d = ImageDraw.Draw(im)
    for y in range(0, H, 6): d.line([(0, y), (W, y)], fill=lerp(felt, (0, 0, 0), .06))
    for i in range(6):  # cards
        cx, cy, a = rnd.randint(80, 480), rnd.randint(90, 610), rnd.uniform(-.8, .8); pts = []
        for dx, dy in [(-40, -58), (40, -58), (40, 58), (-40, 58)]: pts.append((cx + dx * math.cos(a) - dy * math.sin(a), cy + dx * math.sin(a) + dy * math.cos(a)))
        d.polygon(pts, fill=(250, 248, 240), outline=(30, 30, 30)); d.ellipse([cx - 9, cy - 9, cx + 9, cy + 9], fill=rnd.choice([(200, 30, 50), (24, 24, 30)]))
    for i in range(4):  # dice
        x, y = rnd.randint(60, 440), rnd.randint(60, 600); s = 74; d.rounded_rectangle([x, y, x + s, y + s], 16, fill=(252, 250, 244), outline=(20, 20, 20), width=2)
        for px, py in rnd.choice([[(.5, .5)], [(.25, .25), (.75, .75)], [(.25, .25), (.5, .5), (.75, .75)], [(.25, .25), (.75, .25), (.25, .75), (.75, .75)]]): d.ellipse([x + px * s - 6, y + py * s - 6, x + px * s + 6, y + py * s + 6], fill=(20, 20, 20))
    for i in range(10): x, y = rnd.randint(30, 530), rnd.randint(30, 670); d.ellipse([x - 20, y - 20, x + 20, y + 20], fill=rnd.choice([(240, 190, 40), (230, 90, 70), (80, 170, 230)]), outline=(20, 20, 20), width=2)
    return im

def dinner(seed, v):
    rnd = random.Random(seed)
    cloth = [(246, 238, 224), (232, 214, 190), (210, 180, 160), (60, 40, 34)][v % 4]
    im = Image.new("RGB", (W, H), cloth); d = ImageDraw.Draw(im)
    for y in range(0, H, 4): d.line([(0, y), (W, y)], fill=lerp(cloth, (120, 90, 60), .035))
    for i in range(3):
        cx, cy = 140 + (i % 2) * 280 + rnd.randint(-20, 20), 180 + i * 190
        d.ellipse([cx - 104, cy - 104, cx + 104, cy + 104], fill=(252, 252, 250), outline=(205, 200, 190), width=3); d.ellipse([cx - 66, cy - 66, cx + 66, cy + 66], outline=(225, 220, 212), width=3)
        d.ellipse([cx - 30, cy - 24, cx + 30, cy + 30], fill=rnd.choice([(196, 90, 50), (120, 150, 60), (220, 170, 70)]))
        d.rectangle([cx - 150, cy - 70, cx - 138, cy + 70], fill=(188, 188, 192)); d.rectangle([cx + 138, cy - 70, cx + 150, cy + 70], fill=(188, 188, 192))
    ov = Image.new("RGBA", im.size, (0, 0, 0, 0)); od = ImageDraw.Draw(ov)
    for cx, cy in [(300, 90), (290, 560)]:
        for r, a in [(110, 26), (80, 40), (52, 60), (28, 90)]: od.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 190, 90, a))
    im.paste(Image.alpha_composite(im.convert("RGBA"), ov).convert("RGB")); d = ImageDraw.Draw(im)
    for cx, cy in [(300, 90), (290, 560)]: d.rounded_rectangle([cx - 9, cy - 16, cx + 9, cy + 40], 5, fill=(250, 244, 230)); d.ellipse([cx - 6, cy - 34, cx + 6, cy - 14], fill=(255, 170, 40))
    d.ellipse([430, 330, 490, 390], fill=(110, 20, 40), outline=(60, 10, 20), width=2)  # wine glass from above
    return im

def books(seed, v):
    rnd = random.Random(seed)
    walls = [((58, 38, 30), (120, 78, 52)), ((24, 34, 52), (70, 84, 112)), ((52, 30, 40), (130, 80, 90)), ((30, 46, 40), (90, 120, 96))][v % 4]
    im = vgrad(walls[0], walls[1]); d = ImageDraw.Draw(im)
    for r_ in range(3):  # shelves of upright books
        y0 = 90 + r_ * 190; x = 14
        while x < W - 30:
            w = rnd.randint(22, 44); h = rnd.randint(110, 165)
            c = rnd.choice([(190, 70, 50), (232, 190, 90), (70, 110, 150), (230, 224, 206), (60, 130, 100), (150, 60, 100), (210, 140, 70)])
            d.rectangle([x, y0 + 170 - h, x + w, y0 + 170], fill=c, outline=lerp(c, (0, 0, 0), .35))
            d.rectangle([x + 4, y0 + 170 - h + 14, x + w - 4, y0 + 170 - h + 20], fill=lerp(c, (255, 255, 255), .5))
            x += w + rnd.randint(1, 5)
        d.rectangle([0, y0 + 170, W, y0 + 184], fill=(34, 22, 16))
    ov = Image.new("RGBA", im.size, (0, 0, 0, 0)); od = ImageDraw.Draw(ov)
    lx, ly = [(430, 560), (130, 560), (300, 600), (440, 520)][v % 4]
    for rr, a in [(210, 22), (150, 36), (96, 58), (50, 90)]: od.ellipse([lx - rr, ly - rr, lx + rr, ly + rr], fill=(255, 205, 120, a))
    im.paste(Image.alpha_composite(im.convert("RGBA"), ov).convert("RGB")); d = ImageDraw.Draw(im)
    d.polygon([(lx - 38, ly - 30), (lx + 38, ly - 30), (lx + 22, ly - 78), (lx - 22, ly - 78)], fill=(244, 214, 150)); d.rectangle([lx - 4, ly - 30, lx + 4, ly + 40], fill=(40, 30, 24)); d.ellipse([lx - 30, ly + 36, lx + 30, ly + 52], fill=(40, 30, 24))
    for i in range(3):  # stack of books and an open book on the table
        bx, by, bw = 40 + i * 6, 560 - i * 30, 190 - i * 14; c = [(190, 70, 50), (70, 110, 150), (232, 190, 90)][i]
        d.rounded_rectangle([bx, by, bx + bw, by + 28], 5, fill=c, outline=lerp(c, (0, 0, 0), .4)); d.rectangle([bx + 8, by + 6, bx + bw - 6, by + 22], fill=(246, 240, 224))
    d.polygon([(250, 640), (390, 628), (420, 676), (250, 690)], fill=(250, 246, 232), outline=(80, 60, 40)); d.polygon([(250, 640), (110, 628), (80, 676), (250, 690)], fill=(244, 238, 222), outline=(80, 60, 40))
    for k in range(5): d.line([(270, 650 + k * 8), (395, 642 + k * 8)], fill=(150, 140, 120), width=2); d.line([(230, 650 + k * 8), (105, 642 + k * 8)], fill=(150, 140, 120), width=2)
    return im

SCENES = {"books": books, "party": party, "trip": trip, "film": film, "game": game, "dinner": dinner}
if __name__ == "__main__":
    import sys
    only = sys.argv[1:]
    for name, fn in SCENES.items():
        if only and name not in only: continue
        for i in range(4):
            im = fn(sum(map(ord, name)) + i * 17, i)
            grain(im, random.Random(i + 3), 5)
            im.save(os.path.join(OUT, f"{name}-{i + 1}.jpg"), quality=74, optimize=True, progressive=True)
    print("ok", len(os.listdir(OUT)))
