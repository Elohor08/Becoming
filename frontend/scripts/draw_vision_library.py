"""Draws the Becoming vision board library: original flat illustrations in
the brand palette. Writes frontend/public/library/<key>.svg."""

import math
import os
import sys

OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)

NAVY = "#14213D"
NAVY2 = "#2C3D6B"
CORAL = "#E8553A"
CORAL_T = "#FCE4DA"
AMBER = "#F2A93B"
BLUSH = "#FCD9C4"
SAGE = "#8FB996"
FOREST = "#3F7D5C"
DEEP = "#2E5E4E"
CREAM = "#FFF7EE"
SAND = "#FBEFE3"
SKY = "#BFD7EA"
SKY2 = "#8DB4D6"
WHITE = "#FFFFFF"
BROWN = "#A86B45"
BROWN2 = "#7A4A2E"
PLUM = "#6D4C7D"
TEAL = "#3C8D93"

W, H = 480, 320


def svg(body, bg):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">'
        f'<rect width="{W}" height="{H}" fill="{bg}"/>{body}</svg>'
    )


def circle(cx, cy, r, fill, extra=""):
    return f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{fill}" {extra}/>'


def rect(x, y, w, h, fill, rx=0, extra=""):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" {extra}/>'


def path(d, fill="none", stroke=None, sw=0, extra=""):
    s = f' stroke="{stroke}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round"' if stroke else ""
    return f'<path d="{d}" fill="{fill}"{s} {extra}/>'


def poly(points, fill):
    return f'<polygon points="{" ".join(f"{x},{y}" for x, y in points)}" fill="{fill}"/>'


def hills(y, colour, amp=18, waves=2.0, phase=0.0):
    pts = []
    for i in range(0, W + 1, 12):
        pts.append((i, y + amp * math.sin(i / W * math.pi * 2 * waves + phase)))
    d = "M0," + str(H) + " " + " ".join(f"L{x:.1f},{yy:.1f}" for x, yy in pts) + f" L{W},{H} Z"
    return path(d, colour)


def leaf(cx, cy, length, angle, fill):
    a = math.radians(angle)
    tx, ty = cx + length * math.cos(a), cy - length * math.sin(a)
    nx, ny = -math.sin(a) * length * 0.32, -math.cos(a) * length * 0.32
    mx, my = (cx + tx) / 2, (cy + ty) / 2
    return path(f"M{cx:.1f},{cy:.1f} Q{mx + nx:.1f},{my + ny:.1f} {tx:.1f},{ty:.1f} Q{mx - nx:.1f},{my - ny:.1f} {cx:.1f},{cy:.1f} Z", fill)


def plant(x, y, scale=1.0, pot=CORAL):
    s = scale
    out = ""
    for ang, ln, col in [(100, 46, FOREST), (60, 40, SAGE), (135, 38, SAGE), (80, 52, DEEP), (30, 30, FOREST), (155, 30, FOREST)]:
        out += leaf(x, y - 4 * s, ln * s, ang, col)
    out += path(f"M{x - 20 * s},{y - 6 * s} L{x + 20 * s},{y - 6 * s} L{x + 15 * s},{y + 24 * s} L{x - 15 * s},{y + 24 * s} Z", pot)
    out += rect(x - 23 * s, y - 10 * s, 46 * s, 8 * s, pot, 3 * s, 'opacity="0.85"')
    return out


def sun(cx, cy, r, fill=AMBER, rays=False):
    out = circle(cx, cy, r, fill)
    if rays:
        for i in range(12):
            a = i * math.pi / 6
            out += path(f"M{cx + (r + 8) * math.cos(a):.1f},{cy + (r + 8) * math.sin(a):.1f} L{cx + (r + 20) * math.cos(a):.1f},{cy + (r + 20) * math.sin(a):.1f}", stroke=fill, sw=5)
    return out


def cloud(x, y, s=1.0, fill=WHITE):
    return (
        circle(x, y, 18 * s, fill) + circle(x + 22 * s, y - 10 * s, 24 * s, fill) + circle(x + 48 * s, y, 18 * s, fill)
        + rect(x, y - 2 * s, 48 * s, 20 * s, fill, 0)
    )


ART = {}


def art(key, label, category):
    def wrap(fn):
        ART[key] = (label, category, fn)
        return fn
    return wrap


@art("sunrise-run", "Morning run", "health")
def _():
    b = sun(240, 190, 62, AMBER)
    b += hills(200, BLUSH, 16, 1.4, 0.6) + hills(230, CORAL, 14, 1.1, 2.0) + hills(262, NAVY2, 10, 0.9, 1.0)
    b += path("M170,320 C200,290 250,280 236,258 C226,244 236,236 240,232 L244,232 C246,240 240,246 252,258 C276,282 300,300 330,320 Z", CREAM)
    b += path("M250,320 C256,296 256,280 244,262 C238,252 242,240 242,234", stroke=CORAL, sw=3, extra='stroke-dasharray="10 10"')
    b += path("M300,246 L300,206", stroke=CREAM, sw=3) + poly([(300, 206), (326, 214), (300, 222)], CORAL)
    return svg(b, CORAL_T)


@art("healthy-plate", "Eating well", "health")
def _():
    b = rect(0, 0, W, H, SAND)
    b += circle(240, 162, 118, WHITE) + circle(240, 162, 96, CREAM)
    # greens
    for i, (ang, col) in enumerate([(0, SAGE), (50, FOREST), (100, SAGE), (150, DEEP), (200, SAGE), (250, FOREST), (300, SAGE)]):
        a = math.radians(ang)
        b += leaf(206 + 26 * math.cos(a), 150 + 26 * math.sin(a), 44, ang + 90, col)
    # avocado
    b += path("M286,118 C312,118 318,160 300,176 C284,190 262,180 262,158 C262,136 270,118 286,118 Z", "#C8DFA0")
    b += circle(288, 160, 11, BROWN)
    # tomatoes
    b += circle(262, 214, 14, CORAL) + circle(290, 204, 12, CORAL) + circle(236, 226, 11, CORAL)
    # egg
    b += path("M180,200 C176,180 204,176 214,192 C224,208 206,228 190,224 C180,222 182,210 180,200 Z", WHITE) + circle(198, 204, 9, AMBER)
    # fork
    b += rect(388, 70, 8, 190, NAVY2, 4) + rect(380, 60, 24, 36, NAVY2, 6)
    b += rect(80, 80, 10, 180, NAVY2, 5)
    return svg(b, SAND)


@art("strength", "Getting stronger", "health")
def _():
    b = rect(0, 230, W, 90, BLUSH)
    b += rect(300, 40, 130, 150, WHITE, 8) + rect(362, 40, 6, 150, SKY2) + rect(300, 112, 130, 6, SKY2)
    # dumbbell
    b += rect(130, 228, 170, 14, NAVY, 7)
    for x in (110, 136, 276, 302):
        b += rect(x - 10, 196, 22, 78, NAVY2 if x in (110, 302) else NAVY, 6)
    # bottle
    b += rect(352, 180, 40, 88, SKY2, 12) + rect(362, 166, 20, 18, NAVY2, 4) + rect(352, 212, 40, 20, WHITE, 0, 'opacity="0.6"')
    # mat
    b += rect(40, 284, 400, 14, CORAL, 7)
    return svg(b, CORAL_T)


@art("calm-lake", "Peace and rest", "personal")
def _():
    b = circle(330, 96, 34, CREAM) + circle(344, 88, 30, NAVY2)
    for x, y in [(80, 60), (140, 110), (210, 50), (420, 140), (390, 50)]:
        b += circle(x, y, 2.5, CREAM)
    b += hills(176, NAVY, 20, 1.2, 1.2)
    b += rect(0, 200, W, 120, "#22335C")
    for y in (222, 246, 272, 296):
        b += rect(140 + (y % 40), y, 200 - (y % 30), 3, CREAM, 1.5, 'opacity="0.25"')
    b += rect(318, 210, 30, 3, CREAM, 1.5, 'opacity="0.6"')
    for x in (40, 52, 64, 420, 432):
        b += path(f"M{x},320 C{x + 4},280 {x - 6},250 {x + 2},220", stroke=DEEP, sw=4)
    return svg(b, NAVY2)


@art("reading", "Reading more", "education")
def _():
    b = rect(0, 250, W, 70, BROWN)
    books = [(120, 60, CORAL), (112, 48, NAVY2), (128, 42, SAGE), (116, 52, AMBER), (124, 40, PLUM)]
    y = 250
    for i, (w, h, col) in enumerate(books):
        w2 = w + 40
        y -= h / 1.6
        b += rect(150 - (i % 2) * 10, y, w2, h / 1.6 - 3, col, 4)
        b += rect(160 - (i % 2) * 10, y + 8, w2 - 20, 3, CREAM, 1.5, 'opacity="0.5"')
    # mug
    b += rect(330, 196, 56, 54, CREAM, 8) + path("M386,208 C408,208 408,238 386,238", stroke=CREAM, sw=7)
    for x in (346, 362):
        b += path(f"M{x},186 C{x - 8},172 {x + 8},164 {x},150", stroke=WHITE, sw=3)
    b += plant(84, 226, 0.9, NAVY2)
    return svg(b, SAND)


@art("graduation", "Graduating", "education")
def _():
    b = circle(240, 160, 120, CORAL_T)
    b += poly([(240, 80), (370, 130), (240, 180), (110, 130)], NAVY)
    b += path("M170,152 L170,200 C200,226 280,226 310,200 L310,152 L240,180 Z", NAVY2)
    b += path("M240,130 L340,150 L340,212", stroke=AMBER, sw=4) + circle(340, 222, 10, AMBER)
    b += circle(240, 130, 7, AMBER)
    # scroll
    b += rect(300, 238, 130, 30, CREAM, 15, f'stroke="{BROWN}" stroke-width="2"') + rect(360, 234, 10, 38, CORAL, 3)
    return svg(b, SAND)


@art("work-desk", "Dream job", "career")
def _():
    b = rect(0, 236, W, 14, BROWN) + rect(40, 250, 12, 70, BROWN2) + rect(428, 250, 12, 70, BROWN2)
    b += rect(150, 120, 180, 112, NAVY, 10) + rect(160, 130, 160, 92, SKY, 4)
    for i, w in enumerate((110, 80, 130, 60)):
        b += rect(174, 146 + i * 18, w, 8, WHITE if i else CORAL, 4)
    b += path("M130,236 L350,236 L330,226 L150,226 Z", NAVY2)
    # lamp
    b += path("M390,236 L390,150 L420,120", stroke=NAVY, sw=6) + path("M400,112 L446,112 L436,140 L410,140 Z", AMBER)
    b += plant(84, 210, 0.8, CORAL)
    b += rect(360, 206, 30, 30, CREAM, 4)
    return svg(b, CORAL_T)


@art("growth-chart", "Business growing", "finance")
def _():
    b = rect(70, 40, 340, 240, WHITE, 16)
    for y in (100, 150, 200):
        b += rect(100, y, 280, 2, SAND)
    for i, h in enumerate((40, 70, 60, 110, 150)):
        b += rect(110 + i * 54, 250 - h, 34, h, [SKY2, SKY2, SKY2, CORAL, CORAL][i], 6)
    b += path("M118,210 L172,178 L226,190 L280,132 L340,86", stroke=NAVY, sw=5)
    b += poly([(340, 72), (356, 96), (330, 96)], NAVY)
    return svg(b, SAND)


@art("savings-jar", "Saving money", "finance")
def _():
    b = rect(0, 260, W, 60, BLUSH)
    b += path("M170,110 L310,110 L320,140 C340,170 340,250 316,262 L164,262 C140,250 140,170 160,140 Z", "#DCEAF2")
    b += rect(176, 96, 128, 20, NAVY2, 6)
    for i, (x, y) in enumerate([(200, 240), (238, 244), (276, 240), (218, 222), (258, 222), (240, 200), (206, 204), (276, 206)]):
        b += f'<ellipse cx="{x}" cy="{y}" rx="18" ry="8" fill="{AMBER}" stroke="#C98A24" stroke-width="2"/>'
    for i in range(5):
        b += f'<ellipse cx="380" cy="{254 - i * 12}" rx="26" ry="9" fill="{AMBER}" stroke="#C98A24" stroke-width="2"/>'
    b += leaf(240, 180, 40, 70, FOREST) + leaf(240, 180, 34, 120, SAGE) + path("M240,196 L240,176", stroke=FOREST, sw=3)
    return svg(b, SAND)


@art("new-home", "A home of my own", "lifestyle")
def _():
    b = sun(380, 70, 30, AMBER)
    b += hills(250, SAGE, 10, 1.0, 0.3)
    b += rect(140, 150, 200, 120, CREAM) + poly([(120, 156), (240, 70), (360, 156)], CORAL)
    b += rect(218, 200, 44, 70, NAVY, 4) + circle(252, 236, 3, AMBER)
    b += rect(160, 176, 40, 36, SKY) + rect(280, 176, 40, 36, SKY)
    b += rect(178, 176, 4, 36, CREAM) + rect(298, 176, 4, 36, CREAM)
    b += rect(300, 86, 20, 40, NAVY2)
    b += path("M240,270 C240,290 200,300 190,320", stroke=SAND, sw=18)
    b += circle(80, 200, 34, FOREST) + rect(76, 220, 8, 50, BROWN2)
    return svg(b, SKY)


@art("travel", "See the world", "lifestyle")
def _():
    b = cloud(60, 230, 1.4) + cloud(300, 250, 1.2) + cloud(330, 90, 0.9, CREAM)
    b += sun(110, 80, 34, AMBER)
    # plane
    b += path("M150,170 L340,130 C362,126 376,136 362,146 L180,196 Z", WHITE)
    b += poly([(250, 150), (300, 100), (318, 104), (290, 160)], NAVY2)
    b += poly([(236, 176), (270, 214), (252, 218), (214, 182)], NAVY2)
    b += poly([(160, 176), (150, 146), (164, 144), (182, 170)], CORAL)
    for x in (262, 284, 306, 328):
        b += circle(x, 146 - (x - 262) * 0.2, 4, SKY2)
    b += path("M150,176 C110,186 80,180 40,170", stroke=WHITE, sw=3, extra='stroke-dasharray="8 10" opacity="0.8"')
    return svg(b, SKY2)


@art("beach", "Time off", "lifestyle")
def _():
    b = sun(360, 92, 40, AMBER)
    b += rect(0, 170, W, 60, TEAL) + rect(0, 186, W, 4, WHITE, 0, 'opacity="0.35"') + rect(0, 206, W, 3, WHITE, 0, 'opacity="0.25"')
    b += path(f"M0,230 C120,214 300,226 {W},214 L{W},{H} L0,{H} Z", "#F4D9A8")
    b += path("M110,300 C112,240 124,190 150,150", stroke=BROWN2, sw=10)
    for ang in (20, 60, 110, 150, 190):
        b += leaf(150, 150, 66, ang, FOREST if ang % 40 else SAGE)
    b += path("M300,290 L330,196", stroke=NAVY, sw=4) + path("M270,206 C290,170 370,170 390,206 Z", CORAL)
    b += path("M300,206 C312,186 348,186 360,206 Z", CREAM)
    return svg(b, BLUSH)


@art("summit", "Reaching the top", "personal")
def _():
    b = sun(120, 90, 30, CREAM)
    b += poly([(20, 320), (170, 130), (260, 240), (320, 170), (470, 320)], NAVY2)
    b += poly([(170, 130), (140, 168), (160, 160), (176, 176), (196, 160)], WHITE)
    b += poly([(120, 320), (270, 90), (420, 320)], NAVY)
    b += poly([(270, 90), (238, 140), (258, 132), (272, 150), (290, 130), (302, 140)], WHITE)
    b += path("M270,90 L270,50", stroke=CREAM, sw=3) + poly([(270, 50), (300, 60), (270, 70)], CORAL)
    return svg(b, "#F6C7A8")


@art("family-table", "Time with family", "relationships")
def _():
    b = circle(240, 160, 130, BROWN) + circle(240, 160, 118, "#B97A52")
    for i in range(5):
        a = math.radians(-90 + i * 72)
        x, y = 240 + 80 * math.cos(a), 160 + 80 * math.sin(a)
        b += circle(x, y, 26, WHITE) + circle(x, y, 18, CREAM)
        b += circle(x, y, 8, [CORAL, SAGE, AMBER, CORAL, SAGE][i])
    b += circle(240, 160, 30, CREAM) + circle(230, 156, 6, CORAL) + circle(248, 164, 6, CORAL) + circle(244, 148, 6, AMBER)
    b += circle(240, 160, 30, "none", f'stroke="{SAND}" stroke-width="4"')
    return svg(b, SAND)


@art("love", "Love and partnership", "relationships")
def _():
    b = circle(200, 170, 62, "none", f'stroke="{AMBER}" stroke-width="16"') + circle(280, 170, 62, "none", f'stroke="#F6C45E" stroke-width="16"')
    b += path("M200,108 A62,62 0 0 1 262,170", stroke=AMBER, sw=16)
    b += path("M240,92 C240,76 262,70 270,86 C278,70 300,76 300,92 C300,112 270,126 270,130 C270,126 240,112 240,92 Z", CORAL)
    for x, y in [(110, 70), (380, 90), (360, 250), (90, 250)]:
        b += path(f"M{x},{y - 10} L{x + 3},{y - 3} L{x + 10},{y} L{x + 3},{y + 3} L{x},{y + 10} L{x - 3},{y + 3} L{x - 10},{y} L{x - 3},{y - 3} Z", WHITE)
    return svg(b, BLUSH)


@art("faith", "Growing in faith", "spiritual")
def _():
    for i in range(9):
        a = math.radians(200 + i * 17.5)
        b_ = f'M240,200 L{240 + 260 * math.cos(a):.1f},{200 + 260 * math.sin(a):.1f}'
        ART.setdefault("_rays", []).append(b_)
    b = "".join(path(d, stroke=CREAM, sw=10, extra='opacity="0.55"') for d in ART.pop("_rays"))
    b += rect(0, 250, W, 70, BROWN)
    b += path("M120,250 C160,232 210,232 240,246 C270,232 320,232 360,250 L360,262 C320,246 270,246 240,260 C210,246 160,246 120,262 Z", CREAM)
    b += path("M130,246 C170,230 212,230 238,242 L238,170 C212,158 170,158 130,172 Z", WHITE)
    b += path("M350,246 C310,230 268,230 242,242 L242,170 C268,158 310,158 350,172 Z", WHITE)
    for i in range(4):
        b += rect(150, 186 + i * 12, 70, 3, SKY2, 1.5) + rect(262, 186 + i * 12, 70, 3, SKY2, 1.5)
    b += rect(236, 170, 8, 90, CORAL)
    b += rect(392, 196, 20, 56, CREAM, 3) + path("M402,196 C394,184 404,176 402,166 C410,176 410,188 402,196 Z", AMBER)
    return svg(b, "#F7D9B8")


@art("garden", "Growing things", "personal")
def _():
    b = sun(400, 70, 30, AMBER)
    b += rect(0, 246, W, 74, "#8A5A3C")
    for x in (60, 125, 190, 255, 320):
        b += path(f"M{x},250 L{x},200", stroke=FOREST, sw=4)
        b += leaf(x, 222, 30, 40, SAGE) + leaf(x, 214, 30, 140, FOREST)
        b += circle(x, 196, 12, [CORAL, AMBER, BLUSH, CORAL, AMBER][(x // 80) % 5])
    b += rect(0, 246, W, 10, BROWN2)
    # watering can
    b += path("M370,196 L430,196 L426,246 L374,246 Z", SKY2) + path("M430,208 L462,184", stroke=SKY2, sw=8) + path("M370,206 C350,206 350,236 370,236", stroke=SKY2, sw=6)
    b += rect(384, 190, 32, 8, NAVY2, 3)
    return svg(b, SKY)


@art("music", "Making music", "creativity")
def _():
    b = path("M220,96 L246,96 L250,170 L216,170 Z", BROWN2)
    b += path("M233,170 C190,170 170,200 180,230 C186,246 170,262 184,284 C200,306 266,306 282,284 C296,262 280,246 286,230 C296,200 276,170 233,170 Z", CORAL)
    b += circle(233, 240, 16, NAVY) + rect(224, 60, 18, 40, NAVY, 4)
    for i in range(3):
        b += rect(230 + i * 3 - 3, 90, 1.5, 180, CREAM, 0, 'opacity="0.8"')
    b += rect(216, 268, 34, 8, NAVY, 2)
    b += path("M330,90 L330,150", stroke=NAVY, sw=5) + f'<ellipse cx="320" cy="152" rx="13" ry="10" fill="{NAVY}"/>' + path("M330,90 L356,100 L356,120", stroke=NAVY, sw=5)
    b += path("M130,130 L130,176", stroke=NAVY2, sw=4) + f'<ellipse cx="121" cy="178" rx="11" ry="8" fill="{NAVY2}"/>'
    b += path("M380,180 L380,222", stroke=PLUM, sw=4) + f'<ellipse cx="371" cy="224" rx="11" ry="8" fill="{PLUM}"/>'
    return svg(b, SAND)


@art("painting", "Creating art", "creativity")
def _():
    b = path("M170,300 L230,70 M310,300 L250,70 M240,80 L240,300", stroke=BROWN2, sw=8)
    b += rect(150, 90, 180, 140, WHITE, 4)
    b += sun(280, 130, 18, AMBER) + path("M156,226 L156,190 C190,160 220,200 250,176 C280,152 300,180 324,170 L324,226 Z", SAGE)
    b += path("M156,226 L156,206 C200,190 250,214 324,196 L324,226 Z", FOREST)
    b += rect(140, 226, 200, 10, BROWN2, 3)
    # palette
    b += path("M360,250 C360,220 420,206 444,232 C460,250 440,262 430,258 C416,254 420,276 400,280 C376,284 360,270 360,250 Z", "#E9C89E")
    for x, y, c in [(384, 238, CORAL), (404, 230, AMBER), (424, 236, SKY2), (382, 262, SAGE)]:
        b += circle(x, y, 7, c)
    return svg(b, CORAL_T)


@art("city-lights", "Big city dreams", "career")
def _():
    b = circle(380, 70, 26, CREAM)
    blds = [(20, 180, 60), (80, 130, 50), (130, 160, 44), (174, 90, 56), (230, 140, 46), (276, 110, 60), (336, 170, 40), (376, 120, 54), (430, 160, 50)]
    for x, top, w in blds:
        b += rect(x, top, w, H - top, NAVY)
        for wy in range(top + 14, H - 10, 22):
            for wx in range(x + 8, x + w - 8, 14):
                if (wx * 7 + wy * 3) % 5 < 3:
                    b += rect(wx, wy, 6, 9, AMBER if (wx + wy) % 3 else CREAM, 1)
    b += rect(198, 60, 8, 30, NAVY)
    return svg(b, NAVY2)


@art("speaker", "Leading and speaking", "leadership")
def _():
    b = poly([(240, 0), (150, 320), (330, 320)], "#F7E6C2")
    b += rect(0, 262, W, 58, CORAL)
    b += path("M240,262 L240,170", stroke=NAVY, sw=6) + path("M210,262 L270,262", stroke=NAVY, sw=8)
    b += rect(226, 120, 28, 54, NAVY2, 14) + rect(230, 128, 20, 3, CREAM, 1.5, 'opacity="0.5"') + rect(230, 138, 20, 3, CREAM, 1.5, 'opacity="0.5"')
    b += path("M218,154 C218,184 262,184 262,154", stroke=NAVY, sw=5)
    for x in (60, 110, 370, 420):
        b += circle(x, 300, 18, NAVY) + rect(x - 20, 304, 40, 20, NAVY, 10)
    return svg(b, NAVY2)


@art("first-car", "My first car", "finance")
def _():
    b = hills(250, SAGE, 8, 1.0, 1.0) + rect(0, 262, W, 58, "#6B6F7A") + rect(0, 288, W, 4, CREAM, 0, 'opacity="0.7"')
    b += path("M90,250 L110,200 C120,180 140,170 170,170 L290,170 C320,170 340,186 356,206 L392,214 C408,218 414,232 414,250 Z", CORAL)
    b += path("M150,206 L166,182 L236,182 L236,206 Z", SKY) + path("M250,206 L250,182 L292,182 C306,182 318,192 328,206 Z", SKY)
    b += circle(160, 256, 26, NAVY) + circle(160, 256, 11, "#C9C3BA") + circle(346, 256, 26, NAVY) + circle(346, 256, 11, "#C9C3BA")
    b += rect(398, 226, 14, 8, AMBER, 3)
    b += cloud(60, 80, 0.9) + cloud(320, 60, 0.8)
    return svg(b, SKY)


@art("journal-desk", "Writing my story", "personal")
def _():
    b = rect(0, 0, W, H, SAND)
    b += path("M110,70 L330,60 L350,250 L130,262 Z", WHITE)
    for i in range(7):
        b += path(f"M{140 + i * 1},{100 + i * 20} L{310 + i * 2},{94 + i * 20}", stroke=SKY2, sw=3)
    b += path("M150,200 C170,180 190,220 210,196", stroke=CORAL, sw=3)
    b += path("M360,80 L400,250", stroke=NAVY, sw=10) + poly([(396, 246), (406, 246), (402, 266)], NAVY2)
    b += rect(356, 66, 14, 20, AMBER, 3, 'transform="rotate(-13 363 76)"')
    b += plant(70, 236, 0.75, NAVY2)
    return svg(b, SAND)


keys = []
for key, (label, category, fn) in ART.items():
    with open(os.path.join(OUT, f"{key}.svg"), "w", encoding="utf-8") as f:
        f.write(fn())
    keys.append((key, label, category))
print(len(keys))
for k in keys:
    print(*k, sep="|")
