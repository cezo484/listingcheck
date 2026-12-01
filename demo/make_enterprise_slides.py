#!/usr/bin/env python3
"""ListingCheck Enterprise Decision Assurance demo slides, 1280x720."""
from PIL import Image, ImageDraw, ImageFont
import os

W, H = 1280, 720
OUT = "/tmp/lc-enterprise/slides"
os.makedirs(OUT, exist_ok=True)

BG = (14, 22, 40)
PANEL = (23, 33, 58)
WHITE = (241, 245, 249)
MUTED = (148, 163, 184)
TEAL = (45, 212, 191)
GREEN = (74, 222, 128)
AMBER = (251, 191, 36)
RED = (248, 113, 113)
DIMLINE = (51, 65, 85)

FD = "/usr/share/fonts/truetype/dejavu/"
def font(name, size):
    return ImageFont.truetype(FD + name, size)

F_TITLE = font("DejaVuSans-Bold.ttf", 76)
F_H1 = font("DejaVuSans-Bold.ttf", 44)
F_H2 = font("DejaVuSans-Bold.ttf", 30)
F_BODY = font("DejaVuSans.ttf", 27)
F_BODY_B = font("DejaVuSans-Bold.ttf", 27)
F_SMALL = font("DejaVuSans.ttf", 21)
F_SMALL_B = font("DejaVuSans-Bold.ttf", 21)
F_MONO = font("DejaVuSansMono.ttf", 22)
F_MONO_S = font("DejaVuSansMono.ttf", 19)
F_BIG = font("DejaVuSans-Bold.ttf", 92)

def base():
    img = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(img)
    d.rectangle([0, 0, W, 8], fill=TEAL)
    return img, d

def badge(d, text="TESTNET  |  Ethereum Sepolia"):
    tw = d.textlength(text, font=F_SMALL_B)
    x0, y0 = W - 40 - tw - 28, 30
    d.rounded_rectangle([x0, y0, x0 + tw + 28, y0 + 40], radius=8, outline=AMBER, width=2)
    d.text((x0 + 14, y0 + 8), text, font=F_SMALL_B, fill=AMBER)

def footer(d, n):
    d.line([60, H - 56, W - 60, H - 56], fill=DIMLINE, width=1)
    d.text((60, H - 44), "ListingCheck  |  Enterprise Decision Assurance  |  Tencent 01", font=F_SMALL, fill=MUTED)
    d.text((W - 90, H - 44), f"{n} / 7", font=F_SMALL, fill=MUTED)

def heading(d, kicker, title):
    d.text((60, 44), kicker.upper(), font=F_SMALL_B, fill=TEAL)
    d.text((60, 76), title, font=F_H1, fill=WHITE)

def save(img, name):
    img.save(f"{OUT}/{name}")
    print("wrote", name)

# 1 Title
img, d = base(); badge(d)
d.text((60, 170), "ListingCheck", font=F_TITLE, fill=WHITE)
d.text((60, 270), "Enterprise Decision Assurance", font=F_H2, fill=TEAL)
d.rectangle([60, 350, 1220, 352], fill=DIMLINE)
d.text((60, 385), "Evidence before a business decision is signed.", font=F_BODY, fill=WHITE)
d.text((60, 435), "Telegraph intelligence, cross-checked into a decision note.", font=F_BODY, fill=MUTED)
d.text((60, 570), "Telegraph Hackathon Season II  |  Tencent 01 extension", font=F_BODY, fill=WHITE)
d.text((60, 615), "Demo by cezo484  |  All results shown are testnet results.", font=F_SMALL, fill=MUTED)
save(img, "e01_title.png")

# 2 Decision context
img, d = base(); badge(d)
heading(d, "01  The decision", "A listings committee leans APPROVE")
rows = [
    ("Question", "Approve this token counterparty for listing?"),
    ("Initial lean", "APPROVE, based on the issuer's claims"),
    ("Claims", "Audited contract  |  organic volume  |  sanctions compliant"),
]
y = 190
for k, v in rows:
    d.rounded_rectangle([60, y, 1220, y + 110], radius=12, fill=PANEL)
    d.text((90, y + 16), k, font=F_BODY_B, fill=TEAL)
    d.text((90, y + 58), v, font=F_BODY, fill=WHITE)
    y += 132
d.text((60, 620), "The agent investigates before anyone signs.", font=F_BODY, fill=MUTED)
footer(d, 2); save(img, "e02_decision.png")

# 3 Investigation
img, d = base(); badge(d)
heading(d, "02  Investigation", "Six Telegraph checks, bought in parallel")
checks = [
    ("Contract audit", "inconclusive", AMBER),
    ("On-chain metric", "clear", GREEN),
    ("Sanctions screen (address)", "clear", GREEN),
    ("Wash trading", "caution", AMBER),
    ("Social bot check", "clear", GREEN),
    ("Counterparty sanctions screen", "clear", GREEN),
]
y = 165
for name, outcome, col in checks:
    d.rounded_rectangle([60, y, 1220, y + 68], radius=10, fill=PANEL)
    d.text((90, y + 18), name, font=F_BODY_B, fill=WHITE)
    ow = d.textlength(outcome, font=F_BODY_B)
    d.text((1190 - ow, y + 18), outcome, font=F_BODY_B, fill=col)
    y += 78
footer(d, 3); save(img, "e03_checks.png")

# 4 Evidence chart
img, d = base(); badge(d)
heading(d, "03  The evidence", "One claim does not survive the check")
d.text((60, 190), "Artificial share of trading volume", font=F_BODY_B, fill=WHITE)
# bar: 32% artificial vs 68% organic
x0, y0, bw = 60, 250, 1160
d.rounded_rectangle([x0, y0, x0 + bw, y0 + 70], radius=10, fill=(30, 44, 74))
d.rounded_rectangle([x0, y0, x0 + int(bw * 0.32), y0 + 70], radius=10, fill=RED)
d.text((x0 + 20, y0 + 20), "32% artificial", font=F_BODY_B, fill=WHITE)
d.text((x0 + int(bw * 0.32) + 20, y0 + 20), "68% organic", font=F_BODY_B, fill=WHITE)
rows = [
    ("Wash trading", "32% of volume is artificial. Claim: organic volume. Not supported."),
    ("Contract audit", "Answer unreadable as a clear result. Claim: audited and safe. Unproven."),
    ("Sanctions", "No match on address or entity. Claim: compliant. Supported."),
]
y = 370
for k, v in rows:
    d.text((60, y), k, font=F_BODY_B, fill=TEAL)
    d.text((330, y), v, font=F_BODY, fill=WHITE)
    y += 56
footer(d, 4); save(img, "e04_evidence.png")

# 5 Decision change
img, d = base(); badge(d)
heading(d, "04  Decision change", "The evidence moves the decision")
d.rounded_rectangle([60, 190, 560, 330], radius=12, fill=PANEL)
d.text((90, 215), "Before evidence", font=F_SMALL_B, fill=MUTED)
d.text((90, 250), "APPROVE", font=F_H1, fill=GREEN)
d.text((600, 240), "->", font=F_BIG, fill=TEAL)
d.rounded_rectangle([720, 190, 1220, 330], radius=12, fill=PANEL)
d.text((750, 215), "After evidence", font=F_SMALL_B, fill=MUTED)
d.text((750, 250), "CONDITIONAL", font=F_H1, fill=AMBER)
d.text((750, 300), "APPROVE", font=F_H1, fill=AMBER)
gates = [
    "Signing gate 1: obtain a readable contract audit result.",
    "Signing gate 2: resolve the wash-trading caution.",
    "Conditions are gates before signing, not follow-ups after.",
]
y = 390
for g in gates:
    d.text((60, y), g, font=F_BODY, fill=WHITE)
    y += 54
footer(d, 5); save(img, "e05_change.png")

# 6 Note terminal
img, d = base(); badge(d, "DEMO MODE  |  Fixture answers, free")
heading(d, "05  The note", "$ npm run enterprise-demo")
d.rounded_rectangle([60, 168, 1220, 640], radius=12, fill=(8, 13, 26))
lines = [
    ("# Enterprise decision note", WHITE),
    ("Initial lean: approve", MUTED),
    ("", WHITE),
    ("## Decision after evidence: CONDITIONAL APPROVE", AMBER),
    ("", WHITE),
    ("Material risks:", TEAL),
    ("- Wash trading: 32% of volume is artificial.", WHITE),
    ("Missing information:", TEAL),
    ("- Contract audit evidence could not be read clearly.", WHITE),
    ("", WHITE),
    ("Requests: 6    Total spent: $0.06 USDC (testnet)", TEAL),
]
y = 192
for txt, col in lines:
    d.text((90, y), txt, font=F_MONO, fill=col)
    y += 38
footer(d, 6); save(img, "e06_note.png")

# 7 Try it / end
img, d = base(); badge(d)
heading(d, "06  Try it", "Free to reproduce, no wallet needed")
d.rounded_rectangle([60, 168, 1220, 420], radius=12, fill=(8, 13, 26))
cmds = [
    "$ git clone https://github.com/cezo484/listingcheck",
    "$ npm install",
    "$ npm test              # 77 tests, all passing",
    "$ npm run enterprise-demo",
]
y = 194
for c in cmds:
    d.text((90, y), c, font=F_MONO, fill=WHITE)
    y += 52
d.text((60, 460), "Hunyuan integration point: an ADP agent invokes this mode", font=F_BODY, fill=WHITE)
d.text((60, 500), "and presents the note. No live Hunyuan call is claimed.", font=F_BODY, fill=MUTED)
d.text((60, 580), "Evidence before signing.  |  Demo by cezo484", font=F_H2, fill=TEAL)
footer(d, 7); save(img, "e07_tryit.png")

print("All enterprise slides done.")
