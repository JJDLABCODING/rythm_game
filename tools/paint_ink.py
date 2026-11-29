"""리듬타운 먹 그림을 새로 그린다 → img/art/<이름>.jpg (그림마다 다른 JPG) + js/art.js(목록).

    .venv/bin/python tools/paint_ink.py            # 모두
    .venv/bin/python tools/paint_ink.py hanok sansu  # 몇 장만
    .venv/bin/python tools/paint_ink.py --sheet    # 모아 보기 img/art-sheet.jpg 도 만들기

이미지/ 의 연필 스케치는 소재·분위기만 참고한다(그대로 따라 그리지 않음).
붓·먹 표현은 tools/inkbrush.py. 그림을 새로 추가하려면 아래에 함수를 만들고 PAINTINGS 에 넣는다.
필요한 패키지: numpy, scipy, pillow
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
from scipy import ndimage as ndi

sys.path.insert(0, str(Path(__file__).resolve().parent))
from inkbrush import Sheet, fbm  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'img' / 'art'
ART_JS = ROOT / 'js' / 'art.js'


# ---------- 도우미 ----------
def spiral(cx, cy, r0, r1, turns, start=0.0, cw=True, n=60, squash=1.0):
    """r0 → r1 로 감기는 소용돌이 점들."""
    out = []
    for i in range(n + 1):
        t = i / n
        a = start + (1 if cw else -1) * turns * 2 * math.pi * t
        r = r0 + (r1 - r0) * t
        out.append((cx + r * math.cos(a), cy + r * math.sin(a) * squash))
    return out


def arc(cx, cy, r, a0, a1, n=24, squash=1.0):
    return [(cx + r * math.cos(a0 + (a1 - a0) * i / n), cy + r * math.sin(a0 + (a1 - a0) * i / n) * squash) for i in range(n + 1)]


def jitter(pts, amt, rng):
    return [(x + rng.normal(0, amt), y + rng.normal(0, amt)) for x, y in pts]


# ---------- 산수: 구름 기둥처럼 솟은 봉우리, 붉은 해, 물안개 ----------
def mid_disp(n, rough, rng, amp=1.0):
    """1차원 중점 변위 잡음 (산 능선용), 길이 n, 평균 0."""
    size = 1
    while size < n:
        size *= 2
    a = np.zeros(size + 1)
    step, sc = size, amp
    while step > 1:
        half = step // 2
        for i in range(half, size, step):
            a[i] = (a[i - half] + a[i + half]) / 2 + rng.normal(0, sc)
        step, sc = half, sc * rough
    return a[:n] - a[:n].mean()


def sansu():
    W, H = 1800, 1000
    s = Sheet(W, H, seed=21)
    rng = s.rng
    s.red_disc(1350, 235, 96, 0.78)
    xs = np.arange(W, dtype=np.float64)
    yy = np.arange(H)[:, None]

    def ridge(base, peaks, jag):
        """비대칭 봉우리: 왼쪽·오른쪽 기울기가 다르고, 능선은 들쭉날쭉."""
        y = np.full(W, float(base))
        for px, ph, wl, wr in peaks:
            d = np.where(xs < px, (px - xs) / wl, (xs - px) / wr)
            prof = np.clip(1 - d, 0, 1)
            prof = (prof ** 0.75) * (1 + 0.12 * np.sin(d * 8 + px))          # 위가 둥근 바위 기둥 같은 산
            y = np.minimum(y, base - ph * prof)
        return y + mid_disp(W, 0.55, rng, jag)

    layers = [
        # 바닥, 봉우리(x, 높이, 왼쪽 폭, 오른쪽 폭), 먹, 안개 깊이, 들쭉날쭉
        (640, [(300, 260, 300, 220), (820, 180, 200, 200), (1080, 330, 300, 260), (1580, 240, 260, 300)], 0.2, 230, 14),
        (800, [(120, 380, 180, 250), (620, 320, 260, 190), (1250, 430, 230, 300), (1720, 330, 220, 180)], 0.34, 240, 20),
        (1010, [(330, 650, 170, 230), (560, 470, 130, 160), (1490, 560, 230, 150), (1700, 330, 120, 140)], 0.62, 300, 26),
    ]
    for li, (base, peaks, dens, mist, jag) in enumerate(layers):
        r = ridge(base, peaks, jag)
        dist = yy - r[None, :]
        below = (dist >= 0).astype(np.float32)
        hgt = np.clip(base - r, 0, None)[None, :]                    # 그 자리 산 높이
        depth = hgt * 0.55 + 25                                       # 높은 봉우리일수록 길게 내려오다 안개에 잠긴다
        fade = np.clip(1 - dist / depth, 0, 1) ** 1.1
        fade *= np.clip(hgt / 60, 0, 1)                               # 봉우리 사이 낮은 곳은 거의 비운다
        top = 0.7 + 0.3 * np.exp(-np.clip(dist, 0, None) / 25)        # 능선에 먹이 조금 더 고인다
        s.wash(below * fade * top, density=dens, soft=1.4, mottle=0.65, edge=1.2, seed=100 + li, rough=0.12)
        if li == 0:
            continue
        # 피마준: 능선에서 비탈을 따라 비스듬히 내려오는 마른 붓결(가까운 산일수록 많이)
        for px, ph, wl, wr in peaks:
            for _ in range(int(ph / (30 if li == 2 else 60))):
                side = -1 if rng.random() < 0.5 else 1
                wside = wl if side < 0 else wr
                x = px + side * abs(rng.normal(0, wside * 0.3))
                x = int(np.clip(x, 2, W - 3))
                y0 = r[x] + rng.uniform(4, 14)
                hloc = max(10.0, base - r[x])
                ln = min(hloc * 0.45, rng.uniform(40, 110))
                run = side * ln * wside / max(ph, 1) * 0.9               # 비탈 기울기를 따라 옆으로
                s.stroke([(x, y0), (x + run * 0.5, y0 + ln * 0.55), (x + run, y0 + ln)], rng.uniform(3, 5) + li,
                         ink=rng.uniform(0.25, 0.45), dry=0.95, taper=(0.15, 0.7), bleed=0.4)
        # 가까운 산 능선만 진한 붓으로, 끊어 가며 굵기를 바꿔서
        if li == 2:
            x = 0
            while x < W - 20:
                ln = int(rng.uniform(40, 130))
                x1 = min(W - 1, x + ln)
                high = (base - r[int(x)]) > 170 and (base - r[int(x1)]) > 170     # 봉우리 윗부분만
                if high and rng.random() < 0.75:
                    pts = [(xx, r[int(xx)] + 1.5) for xx in np.linspace(x, x1, 7)]
                    s.stroke(pts, rng.uniform(5, 11), ink=0.95, dry=0.6, taper=(0.2, 0.4), bleed=0.8, wobble=0.25)
                x = x1 + int(rng.uniform(5, 50))
            # 태점: 능선에 찍은 먹점
            for _ in range(46):
                xk = int(rng.uniform(40, W - 40))
                if r[xk] > base - 140:
                    continue
                s.dot(xk + rng.normal(0, 3), r[xk] + rng.uniform(0, 8), rng.uniform(2.5, 5.5), ink=0.95, angle=rng.uniform(-0.6, 0.6), squash=0.6)
            # 봉우리 위 소나무: 줄기는 비스듬히, 솔잎은 짧은 가로 붓질 뭉치
            for px, cnt in ((330, 2), (560, 1), (1480, 2)):
                for k in range(cnt):
                    x = int(px + rng.normal(0, 28))
                    y = r[x] + 3
                    h = rng.uniform(55, 85)
                    lean = rng.normal(0, 10)
                    s.stroke([(x, y), (x + lean * 0.4, y - h * 0.5), (x + lean, y - h)], 3.2, ink=0.95, dry=0.4, taper=(0.05, 0.5))
                    for j in range(5):
                        yj = y - h * (0.3 + j * 0.16)
                        xj = x + lean * (0.3 + j * 0.16)
                        wj = (30 - j * 4.5) * rng.uniform(0.8, 1.15)
                        s.stroke([(xj - wj, yj + rng.normal(4, 2)), (xj, yj - 2), (xj + wj * rng.uniform(0.7, 1.2), yj + rng.normal(5, 2))], rng.uniform(5, 8), ink=0.9, dry=0.75, taper=(0.3, 0.4), bleed=1.4, bristles=10)
    # 산허리를 지나는 물안개: 먹을 덜어 내 흰 띠를 남긴다
    yy2, xx2 = np.mgrid[0:H, 0:W].astype(np.float32)
    band = np.zeros((H, W), np.float32)
    for cy, x0, x1, th in ((610, 0, 1100, 38), (700, 1150, 1800, 46), (840, 0, 820, 60)):
        n = fbm(1, W, 160, 3, int(cy))[0] - 0.5
        core = np.exp(-((yy2 - cy - n[None, :] * 40) / th) ** 2)
        span = np.clip(np.minimum(xx2 - x0, x1 - xx2) / 160, 0, 1)
        band = np.maximum(band, core * span)
    s.erase(band, 0.85)
    return s


def cloud_body(s, lobes, flat, tone=0.85, scrub=0.75, seed=0, outline=1.0, gaps=True, swirl=None):
    """먹구름 한 덩이: 마른 붓으로 쓸어 칠한 몸통 + 덩이 테두리 붓선 + 흰 틈 + 소용돌이."""
    rng = s.rng
    m = s.blob_mask(lobes, flat=flat, seed=seed)
    ys, xs = np.nonzero(m > 0.5)
    x0, x1, y0, y1 = xs.min(), xs.max(), ys.min(), ys.max()
    # 몸통: 덩이마다 위쪽은 진하고 아래로 옅어지는 담묵 + 가로로 쓸어 내린 마른 붓질(모양 밖으로는 안 나간다)
    yy = np.arange(s.h, dtype=np.float32)[:, None]
    grad = np.zeros((s.h, s.w), np.float32)
    for (cx, cy, r, sq) in lobes:
        top = cy - r * sq
        g = np.clip(1 - (yy - top) / (r * sq * 2.2), 0.25, 1)
        grad = np.maximum(grad, g * np.broadcast_to(1.0, (1, s.w)))
    soft = ndi.gaussian_filter(m, 2.0)
    # 붓 결: 가로로 길게 늘인 얼룩(쓸고 지나간 붓 자국처럼 농담이 줄지어 바뀐다)
    small = rng.random((s.h // 14 + 2, s.w // 110 + 2)).astype(np.float32)
    streak = ndi.zoom(small, (s.h / (small.shape[0] - 2), s.w / (small.shape[1] - 2)), order=3)[: s.h, : s.w]
    streak = np.clip(streak, 0, 1)
    s.wash(soft * grad * (0.72 + 0.4 * streak), density=tone * 1.25, soft=0.8, mottle=0.4, edge=1.2, seed=seed + 1, rough=0.12, grain=0.2)
    # 덩이마다 위쪽 테두리를 굵다 가늘게 한 번에 긋는다
    for (cx, cy, r, sq) in lobes:
        a0 = math.pi * rng.uniform(0.9, 1.05)
        a1 = math.pi * rng.uniform(1.95, 2.1)
        s.stroke(arc(cx, cy, r * 1.02, a0, a1, 30, squash=sq), 7 * outline, ink=1.0, dry=0.45, taper=(0.25, 0.35),
                 pressure=lambda t: 0.5 + 0.7 * math.sin(t * math.pi), bleed=0.9)
    # 앞 덩이와 뒤 덩이 사이 흰 틈(종이를 남김)
    if gaps:
        for (cx, cy, r, sq) in lobes[1:]:
            s.erase(s.line_mask(arc(cx, cy, r * 1.0, math.pi * 1.05, math.pi * 1.95, 30, squash=sq), 6), 0.9)
    if swirl:
        cx, cy, r, sq = swirl
        s.erase(s.line_mask(spiral(cx, cy, r, r * 0.1, 1.7, start=-0.4, n=120, squash=sq), 10), 0.95)
        s.stroke(spiral(cx, cy, r * 0.86, r * 0.12, 1.45, start=0.0, n=120, squash=sq), 9, ink=1.0, dry=0.3, taper=(0.1, 0.55),
                 pressure=lambda t: 1.1 - 0.7 * t)


# ---------- 줄구름: 길게 흐르다 끝이 말리는 구름 띠 ----------
def cloud_bands():
    W, H = 1600, 640
    s = Sheet(W, H, seed=33)
    rng = s.rng
    bands = [(120, 180, 930, 1, 3), (250, 620, 1450, -1, 2), (450, 130, 700, 1, 2), (530, 900, 1470, -1, 3)]
    for y, x0, x1, d, lines in bands:
        amp = rng.uniform(8, 16)
        ph = rng.uniform(0, 6.3)
        for k in range(lines):
            dy = k * 15
            xa = x0 + k * rng.uniform(20, 60) * d
            xb = x1 - k * rng.uniform(30, 90) * d
            if d < 0:
                xa, xb = xb, xa                                  # 늘 말리는 쪽에서 끝나도록 붓 방향을 맞춘다
            pts = [(x, y + dy + amp * math.sin((x - x0) / (x1 - x0) * math.pi * 1.6 + ph)) for x in np.linspace(xa, xb, 7)]
            if k == 0:
                # 첫 줄은 끝에서 그대로 이어서 동그랗게 말린다 (한 획)
                ex, ey = pts[-1]
                pts = pts + spiral(ex, ey + 19, 19, 4, 1.05, start=-math.pi / 2, cw=d > 0)[2:]
            s.stroke(pts, 7 - k * 1.8, ink=0.95 - k * 0.2, dry=(0.35 if k == 0 else 0.6 + k * 0.1), taper=(0.06, 0.12), bleed=0.9, wobble=0.25,
                     pressure=(lambda t: 0.6 + 0.4 * math.sin(t * math.pi * 1.2)) if k == 0 else (lambda t: 0.55 + 0.45 * math.sin(t * math.pi)))
    # 가운데 먹구름 한 덩이
    cloud_body(s, [(800, 330, 92, 0.72), (700, 350, 70, 0.7), (900, 355, 66, 0.68), (630, 375, 46, 0.7)], flat=395, tone=0.8, seed=5,
               outline=0.8, swirl=(808, 322, 56, 0.72))
    return s


# ---------- 소용돌이 먹구름: 짙은 먹 덩이, 흰 틈, 가운데 소용돌이 ----------
def cloud_swirl():
    W, H = 1400, 820
    s = Sheet(W, H, seed=45)
    lobes = [(700, 350, 215, 0.74), (430, 420, 150, 0.72), (975, 410, 160, 0.7), (250, 480, 100, 0.75), (1150, 480, 110, 0.72)]
    cloud_body(s, lobes, flat=545, tone=1.0, scrub=0.45, seed=9, outline=1.3, swirl=(705, 345, 150, 0.74))
    # 오른쪽 아래로 흘러가며 끝이 말리는 꼬리 두 가닥 (흐르는 리본)
    s.stroke([(780, 560), (920, 600), (1060, 590), (1170, 610), (1210, 660)], 22, ink=1.0, dry=0.5, taper=(0.15, 0.1),
             pressure=lambda t: 0.4 + 0.6 * math.sin(t * math.pi * 0.85 + 0.15))
    s.stroke(spiral(1185, 670, 30, 4, 1.0, start=-0.3), 10, ink=1.0, dry=0.35, taper=(0.0, 0.6), pressure=lambda t: 1 - 0.7 * t)
    s.stroke([(520, 560), (640, 610), (800, 640), (950, 660), (1060, 700)], 12, ink=0.85, dry=0.65, taper=(0.15, 0.4),
             pressure=lambda t: 0.5 + 0.5 * math.sin(t * math.pi))
    return s


# ---------- 바람 리본: 굵고 가늘게 흐르는 먹 리본 ----------
def wind():
    W, H = 1400, 900
    s = Sheet(W, H, seed=57)
    # 큰 리본: 왼쪽 아래에서 휘돌아 위로 빠진다. 굵기는 꺾이는 곳마다 바뀐다
    s.stroke([(110, 720), (330, 600), (560, 660), (720, 740), (860, 620), (820, 460), (700, 360), (760, 220), (900, 150)], 58,
             ink=1.0, dry=0.5, taper=(0.05, 0.3), splay=1.05, bleed=1.0,
             pressure=lambda t: 0.35 + 0.65 * abs(math.sin(t * math.pi * 1.5 + 0.25)))
    # 같은 붓으로 따라 그은 가는 결
    s.stroke([(170, 680), (350, 575), (540, 625)], 9, ink=0.85, dry=0.6, taper=(0.1, 0.6))
    s.stroke([(800, 420), (720, 330), (770, 230)], 7, ink=0.7, dry=0.7, taper=(0.1, 0.6))
    # 작은 리본: 오른쪽, 끝이 말린다
    s.stroke([(960, 780), (1090, 690), (1080, 560), (1170, 470), (1290, 480)], 38, ink=1.0, dry=0.5, taper=(0.08, 0.15),
             pressure=lambda t: 0.4 + 0.6 * math.sin(t * math.pi * 0.95))
    s.stroke(spiral(1300, 500, 30, 3, 1.05, start=-math.pi / 2), 13, ink=1.0, dry=0.35, taper=(0.0, 0.6), pressure=lambda t: 1 - 0.7 * t)
    # 옅은 바람 결 세 줄
    for k, y in enumerate((250, 300, 350)):
        s.stroke([(180 + k * 30, y), (380, y - 18), (560 - k * 30, y + 4)], 4, ink=0.45, dry=0.85, taper=(0.1, 0.5))
    return s


# ---------- 피어오르는 구름: 가는 연기가 오르다 소용돌이 구름이 된다 ----------
def wisp():
    W, H = 640, 1500
    s = Sheet(W, H, seed=69)
    rng = s.rng
    # 연기 기둥: 아래는 가늘고 위로 갈수록 넓게 퍼지는 담묵
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    t = np.clip((1450 - yy) / 1300, 0, 1)
    sway = 320 + 40 * np.sin(yy / 170) + 25 * np.sin(yy / 63)
    width = 8 + 150 * t ** 1.6
    plume = np.exp(-((xx - sway) / width) ** 2) * np.clip(t * 4, 0, 1) * np.clip((1 - t) * 3, 0, 1)
    s.wash(plume, density=0.32, soft=3, mottle=0.8, edge=0.9, seed=4, rough=0.2)
    # 가운데 줄기: 흔들리며 오르는 가는 먹선
    stem = [(330, 1470), (300, 1330), (355, 1190), (305, 1050), (350, 930), (300, 800), (345, 690)]
    s.stroke(stem, 8, ink=0.9, dry=0.55, taper=(0.5, 0.1), pressure=lambda t: 0.3 + 0.7 * t)
    s.stroke([(350, 1420), (335, 1270), (380, 1130), (340, 1000)], 3.5, ink=0.55, dry=0.75, taper=(0.3, 0.3))
    # 연기가 넓어지는 곳에서 크게 말리는 소용돌이 셋 (연기 줄기에서 이어져 나온다)
    for (cx, cy, r, d, sx, sy) in ((380, 640, 70, 1, 335, 760), (255, 500, 62, -1, 315, 620), (370, 360, 52, 1, 300, 470)):
        a0 = math.atan2(sy - cy, sx - cx)
        pts = arc(cx, cy, r, a0, a0 + d * 4.6, 40, squash=0.9)
        s.stroke(pts, 7, ink=0.95, dry=0.45, taper=(0.15, 0.05), pressure=lambda t: 0.5 + 0.6 * math.sin(t * math.pi))
        s.stroke(spiral(cx, cy, r * 0.72, 3, 1.25, start=a0 + d * 4.6, cw=d > 0, squash=0.9), 5.5, ink=0.95, dry=0.35, taper=(0.02, 0.55),
                 pressure=lambda t: 1 - 0.6 * t)
    # 맨 위 흩어지는 꼬리
    s.stroke([(300, 250), (330, 170), (295, 100), (330, 30)], 5, ink=0.6, dry=0.8, taper=(0.1, 0.7))
    return s


# ---------- 한옥: 처마가 날렵하게 들린 기와집, 소나무, 물안개 ----------
def hand_line(s, p0, p1, w, **kw):
    """손으로 그은 직선: 가운데가 살짝 흔들린다."""
    rng = s.rng
    (x0, y0), (x1, y1) = p0, p1
    L = math.hypot(x1 - x0, y1 - y0)
    amt = min(3.0, L * 0.006)
    pts = [(x0 + (x1 - x0) * t + rng.normal(0, amt), y0 + (y1 - y0) * t + rng.normal(0, amt)) if 0 < t < 1 else (x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)
           for t in (0, 0.33, 0.66, 1)]
    kw.setdefault('taper', (0.03, 0.06))
    s.stroke(pts, w, **kw)


def needles(s, cx, cy, size, ink=0.9):
    """솔잎 뭉치: 짧은 잔가지 위로 솔잎이 부채꼴로 촘촘히 선다 + 밑에 옅은 먹."""
    rng = s.rng
    m = s.blob_mask([(cx, cy - size * 0.18, size * 0.95, 0.38)], seed=int(cx))
    s.wash(m, density=0.28, soft=3, mottle=0.8, edge=0.8, seed=int(cx + cy), rough=0.3)
    n = int(size * 0.7)
    for i in range(n):
        u = (i + rng.random()) / n
        bx = cx + (u - 0.5) * size * 1.5                    # 잔가지를 따라
        by = cy + abs(u - 0.5) * size * 0.25
        a = -math.pi / 2 + (u - 0.5) * 2.4 + rng.normal(0, 0.12)   # 가운데는 위로, 양끝은 옆으로 눕는다
        ln = size * rng.uniform(0.32, 0.48) * (1 - abs(u - 0.5) * 0.6)
        s.stroke([(bx, by), (bx + math.cos(a) * ln, by + math.sin(a) * ln)], rng.uniform(2.0, 3.0), ink=ink, dry=0.4, taper=(0.02, 0.75), bleed=0.6, bristles=5)
    s.stroke([(cx - size * 0.75, cy + size * 0.12), (cx, cy), (cx + size * 0.75, cy + size * 0.12)], 4, ink=0.9, dry=0.5, taper=(0.2, 0.2))


def pine(s, x, y, h, lean=1, scale=1.0):
    """굵게 비틀린 줄기 + 층층이 납작한 솔잎 뭉치 소나무."""
    rng = s.rng
    k = scale
    trunk = [(x, y), (x + lean * 26 * k, y - h * 0.25), (x - lean * 6 * k, y - h * 0.5), (x + lean * 46 * k, y - h * 0.75), (x + lean * 110 * k, y - h * 0.95)]
    s.stroke(trunk, 30 * k, ink=0.85, dry=0.75, taper=(0.0, 0.55), splay=1.0, wobble=0.25)
    s.stroke([(p[0] - 8 * k, p[1]) for p in trunk[:4]], 5 * k, ink=1.0, dry=0.6, taper=(0.1, 0.4))
    for i in range(7):                                       # 껍질 비늘
        t = rng.uniform(0.05, 0.7)
        j = int(t * (len(trunk) - 1))
        px = trunk[j][0] + (trunk[j + 1][0] - trunk[j][0]) * (t * (len(trunk) - 1) - j)
        py = trunk[j][1] + (trunk[j + 1][1] - trunk[j][1]) * (t * (len(trunk) - 1) - j)
        s.stroke([(px - 8 * k, py), (px + 6 * k, py - 4 * k)], 4 * k, ink=0.9, dry=0.5, taper=(0.2, 0.3))
    clusters = [(trunk[4][0] + 20 * k, trunk[4][1] - 10 * k, 95), (trunk[3][0] + lean * 120 * k, trunk[3][1] + 10 * k, 80),
                (trunk[3][0] - lean * 70 * k, trunk[3][1] - 30 * k, 70), (trunk[2][0] + lean * 110 * k, trunk[2][1] + 30 * k, 75)]
    for (cx, cy, sz), src in zip(clusters, (trunk[4], trunk[3], trunk[3], trunk[2])):
        s.stroke([src, ((src[0] + cx) / 2, (src[1] + cy) / 2 + 12 * k), (cx, cy + 8 * k)], 8 * k, ink=0.85, dry=0.6, taper=(0.05, 0.6))
        needles(s, cx, cy, sz * k)


def hanok():
    W, H = 1600, 1000
    s = Sheet(W, H, seed=81)
    rng = s.rng
    ground = 850
    # 기단(돌 받침): 옅은 먹 + 돌 이음매
    base = s.poly_mask([[(310, 762), (1290, 762), (1305, ground), (295, ground)]])
    s.wash(base * np.linspace(0.4, 1, s.h)[:, None], density=0.22, soft=1.5, mottle=0.8, edge=1.0, seed=1, rough=0.3)
    hand_line(s, (300, 762), (1300, 762), 6, ink=0.9, dry=0.5)
    for row in (792, 822):
        x = 310 + rng.uniform(0, 40)
        while x < 1280:
            w = rng.uniform(70, 140)
            if not (715 < x < 885) and x + w < 1285:
                hand_line(s, (x, row), (x + w * 0.88, row + rng.normal(0, 2)), 3, ink=0.5, dry=0.85)
                hand_line(s, (x + w, row - 26), (x + w + rng.normal(0, 3), row + 1), 3, ink=0.45, dry=0.85)
            x += w
    for k, y in enumerate((778, 802, 826, 850)):
        hand_line(s, (735 - k * 7, y), (865 + k * 7, y), 4, ink=0.8, dry=0.55)
    hand_line(s, (735, 765), (710, 852), 4, ink=0.7, dry=0.6)
    hand_line(s, (865, 765), (890, 852), 4, ink=0.7, dry=0.6)
    # 기둥 다섯, 주춧돌
    cols = [390, 595, 800, 1005, 1210]
    for x in cols:
        hand_line(s, (x, 522), (x, 752), 16, ink=0.95, dry=0.35, taper=(0.0, 0.0))
        s.dot(x, 757, 12, ink=0.75, squash=0.4)
    # 창방
    hand_line(s, (355, 520), (1245, 520), 14, ink=1.0, dry=0.35, taper=(0.02, 0.02))
    hand_line(s, (375, 546), (1225, 546), 5, ink=0.85, dry=0.45)
    # 양쪽 칸: 창살 문, 가운데 두 칸: 열린 대청(안쪽 그늘)
    for i in range(4):
        x0, x1 = cols[i] + 13, cols[i + 1] - 13
        if i in (1, 2):
            m = s.poly_mask([[(x0, 550), (x1, 550), (x1, 752), (x0, 752)]])
            s.wash(m * np.clip(np.linspace(2.2, -0.6, s.h), 0, 1)[:, None] ** 1.4, density=0.55, soft=2, mottle=0.7, edge=0.3, seed=10 + i)
            hand_line(s, (x0 + 6, 702), (x1 - 6, 702), 4, ink=0.7, dry=0.6)
            continue
        y0, y1 = 568, 735
        for x in (x0, x1):
            hand_line(s, (x, y0), (x, y1), 4.5, ink=0.85, dry=0.45)
        for y in (y0, y1):
            hand_line(s, (x0, y), (x1, y), 4.5, ink=0.85, dry=0.45)
        xm = (x0 + x1) / 2
        hand_line(s, (xm, y0), (xm, y1), 4, ink=0.8, dry=0.45)
        for gx in np.arange(x0 + 17, x1 - 8, 17):
            if abs(gx - xm) > 6:
                hand_line(s, (gx, y0 + 4), (gx, y1 - 4), 1.7, ink=0.5, dry=0.55, bleed=0.4)
        for gy in np.arange(y0 + 30, y1 - 10, 30):
            hand_line(s, (x0 + 3, gy), (x1 - 3, gy), 1.7, ink=0.5, dry=0.55, bleed=0.4)
    # 처마 밑 그늘과 서까래 끝
    under = s.poly_mask([[(330, 452), (800, 468), (1270, 452), (1250, 512), (350, 512)]])
    yv = np.arange(s.h, dtype=np.float32)[:, None]
    s.wash(under * np.clip((515 - yv) / 60, 0, 1) ** 1.6, density=0.55, soft=2.5, mottle=0.6, edge=0.2, seed=21)
    for x in np.arange(330, 1280, 24):
        u = (x - 800) / 470
        s.dot(x, 462 + 10 * (1 - u * u) + 8, 3.6, ink=0.85)
    # 지붕: 앙곡(가운데 처지고 양 끝이 들림), 아래쪽이 짙은 기와
    eave = [(120, 338), (220, 398), (390, 446), (800, 466), (1210, 446), (1380, 398), (1480, 338)]
    roof_poly = [(470, 266), (800, 260), (1130, 266), (1300, 340), (1480, 338), (1210, 446), (800, 466), (390, 446), (120, 338), (300, 340)]
    rm = s.poly_mask([roof_poly])
    yy = np.arange(s.h, dtype=np.float32)[:, None]
    s.wash(rm * np.clip((yy - 250) / 200, 0.2, 1.0), density=0.7, soft=1.2, mottle=0.65, edge=1.3, seed=31, rough=0.06)
    # 기와골: 용마루에서 처마로 내려오는 줄 (가운데는 곧고 양끝으로 갈수록 휜다)
    s.begin_clip()
    for k in range(0, 37):
        u = k / 36
        top = (470 + 660 * u, 268)
        xs = [p[0] for p in eave]
        ex = 140 + (1460 - 140) * u
        ey = np.interp(ex, xs, [p[1] for p in eave]) - 6
        mid = ((top[0] + ex) / 2 + (ex - 800) * 0.04, (top[1] + ey) / 2 + 6)
        s.stroke([top, mid, (ex, ey)], 2.3, ink=0.55, dry=0.75, taper=(0.15, 0.1), bleed=0.4)
    s.end_clip(ndi.gaussian_filter(rm, 2))
    # 처마선: 한 붓에 굵게, 양 끝이 하늘로
    s.stroke([(95, 318)] + eave + [(1505, 318)], 12, ink=1.0, dry=0.35, taper=(0.1, 0.1),
             pressure=lambda t: 0.6 + 0.5 * math.sin(t * math.pi))
    s.stroke([(150, 362), (390, 458), (800, 476), (1210, 458), (1450, 362)], 4.5, ink=0.85, dry=0.55, taper=(0.1, 0.1))
    # 내림마루
    s.stroke([(472, 266), (330, 312), (200, 350), (115, 334)], 9, ink=0.95, dry=0.45, taper=(0.02, 0.25))
    s.stroke([(1128, 266), (1270, 312), (1400, 350), (1485, 334)], 9, ink=0.95, dry=0.45, taper=(0.02, 0.25))
    # 용마루: 굵은 먹, 끝이 살짝 들린다
    s.stroke([(448, 246), (480, 258), (640, 254), (800, 252), (960, 254), (1120, 258), (1152, 246)], 19, ink=1.0, dry=0.3, taper=(0.04, 0.04))
    s.stroke([(452, 252), (440, 236)], 9, ink=1.0, dry=0.3, taper=(0.05, 0.5))
    s.stroke([(1148, 252), (1160, 236)], 9, ink=1.0, dry=0.3, taper=(0.05, 0.5))
    # 왼쪽 소나무
    pine(s, 230, ground + 30, 580, lean=-1, scale=0.85)
    # 풀 덤불 몇 군데
    for gx in (280, 420, 560, 1060, 1190, 1330):
        for _ in range(6):
            x = gx + rng.normal(0, 14)
            hgt = rng.uniform(16, 36)
            a = rng.normal(0, 0.35)
            s.stroke([(x, ground + 4), (x + math.sin(a) * hgt, ground + 4 - math.cos(a) * hgt)], 2.4, ink=0.75, dry=0.45, taper=(0.0, 0.85), bleed=0.4)
    # 아래 물안개
    yy2 = np.arange(H, dtype=np.float32)[:, None]
    s.erase(np.broadcast_to(np.clip((yy2 - 862) / 110, 0, 1), (H, W)), 1.0)
    return s


# ---------- 호랑이 얼굴: 민화 호랑이처럼 정면, 좌우 대칭 ----------
def fur_outline(s, pts_center, rx, ry, a0, a1, n, length, width, ink=0.95, out=1.0, jag=0.25):
    """타원 둘레를 따라 바깥으로 뻗는 털 붓질 (윤곽 겸 털)."""
    rng = s.rng
    cx, cy = pts_center
    for i in range(n):
        a = a0 + (a1 - a0) * (i + rng.random() * 0.6) / n
        r0x, r0y = rx * (1 - 0.08), ry * (1 - 0.08)
        x0, y0 = cx + r0x * math.cos(a), cy + r0y * math.sin(a)
        ln = length * rng.uniform(0.7, 1.3)
        da = a + rng.normal(0, jag) + 0.35 * out                   # 조금 비스듬히 휘어 나간다
        x1, y1 = x0 + ln * math.cos(da), y0 + ln * math.sin(da)
        xm, ym = (x0 + x1) / 2 + rng.normal(0, 3), (y0 + y1) / 2 + rng.normal(0, 3)
        s.stroke([(x0, y0), (xm, ym), (x1, y1)], width * rng.uniform(0.8, 1.2), ink=ink, dry=0.55, taper=(0.05, 0.85), bleed=0.6)


def tiger_face():
    W, H = 1000, 1100
    s = Sheet(W, H, seed=93)
    rng = s.rng
    C = 500
    HY = 590                                                     # 얼굴 가운데

    def both(fn, pts, *a, **kw):
        """왼쪽 획을 긋고 가운데 기준으로 뒤집어 오른쪽에도 긋는다(조금씩 다르게)."""
        fn(pts, *a, **kw)
        fn([(2 * C - x + rng.normal(0, 1.5), y + rng.normal(0, 1.5)) for x, y in pts], *a, **kw)

    # 얼굴 바탕: 옅은 먹 얼룩 (주둥이·눈 둘레는 비운다)
    face = s.blob_mask([(C, HY, 340, 0.9), (C - 200, HY + 90, 160, 1.0), (C + 200, HY + 90, 160, 1.0)], wob=0.06, seed=2)
    light = s.ellipse_mask([(C - 75, 790, 110, 80), (C + 75, 790, 110, 80), (C - 140, 545, 80, 70), (C + 140, 545, 80, 70), (C, 840, 120, 70)])
    s.wash(face * (1 - ndi.gaussian_filter(light, 14) * 0.95), density=0.2, soft=5, mottle=0.9, edge=0.4, seed=3, rough=0.2)
    # 귀: 털 난 반원, 안쪽은 비우고 털 몇 가닥
    for sx in (-1, 1):
        ex, ey = C + sx * 250, 300
        s.stroke(arc(ex, ey, 78, math.pi * (0.95 if sx < 0 else -0.05), math.pi * (2.05 if sx < 0 else 1.05) - (0 if sx < 0 else 0), 30) if False else
                 arc(ex, ey, 78, math.pi * 0.85, math.pi * 2.15, 30), 16, ink=1.0, dry=0.45, taper=(0.3, 0.3),
                 pressure=lambda t: 0.5 + 0.6 * math.sin(t * math.pi))
        for k in range(5):
            a = math.pi * (1.2 + k * 0.15)
            s.stroke([(ex + 20 * math.cos(a), ey + 30 + 20 * math.sin(a)), (ex + 55 * math.cos(a), ey + 30 + 55 * math.sin(a))], 4, ink=0.7, dry=0.6, taper=(0.1, 0.8))
    # 머리 둘레 털: 정수리는 짧게, 뺨은 길고 굵게 뻗는다
    fur_outline(s, (C, HY), 330, 310, math.pi * 1.28, math.pi * 1.72, 16, 28, 7, out=0)
    fur_outline(s, (C, HY + 40), 360, 300, math.pi * 0.55, math.pi * 1.2, 22, 62, 11, out=1)
    fur_outline(s, (C, HY + 40), 360, 300, math.pi * -0.2, math.pi * 0.45, 22, 62, 11, out=-1)
    # 이마 王자 + 양옆으로 휘어 오르는 굵은 줄무늬
    for k, y in enumerate((345, 388, 431)):
        w = 74 - k * 8
        s.stroke([(C - w, y + 8), (C, y - 4), (C + w, y + 8)], 17 - k * 2, ink=1.0, dry=0.4, taper=(0.35, 0.35))
    s.stroke([(C, 330), (C + 2, 380), (C, 445)], 11, ink=1.0, dry=0.35, taper=(0.3, 0.4))
    for k in range(4):
        y0 = 335 + k * 42
        both(s.stroke, [(C - 108 - k * 6, y0 + 40), (C - 175, y0 + 8), (C - 262 + k * 12, y0 + 22)], 20 - k * 3, ink=1.0, dry=0.45, taper=(0.2, 0.75),
             pressure=lambda t: 0.6 + 0.5 * math.sin(t * math.pi * 0.8))
    # 뺨 줄무늬: 바깥에서 안으로 뾰족하게, 둘씩 짝지어
    for k, y in enumerate((640, 700, 765)):
        both(s.stroke, [(C - 370, y - 20), (C - 300, y - 2), (C - 228 + k * 12, y + 22)], 26 - k * 4, ink=1.0, dry=0.45, taper=(0.05, 0.8),
             pressure=lambda t: 1.1 - 0.5 * t)
    # 눈썹: 굵게, 안쪽으로 내려오며 매섭게
    both(s.stroke, [(C - 230, 480), (C - 160, 462), (C - 82, 492)], 22, ink=1.0, dry=0.4, taper=(0.35, 0.2),
         pressure=lambda t: 0.6 + 0.5 * math.sin(t * math.pi))
    # 눈: 크고 둥글게 부리부리
    for sx in (-1, 1):
        ex, ey = C + sx * 140, 548
        s.wash(s.ellipse_mask([(ex, ey, 46, 42)]), density=0.32, soft=1, mottle=0.4, edge=1.6, seed=11 + sx)
        s.wash(s.ellipse_mask([(ex + sx * 3, ey + 2, 22, 24)]), density=1.8, soft=0.6, mottle=0.2, edge=0.5, seed=13 + sx)
        s.erase(s.ellipse_mask([(ex - 10, ey - 12, 8, 8)]), 0.95)
        s.stroke(arc(ex, ey, 50, math.pi * 0.98, math.pi * 2.02, 30, squash=0.9), 11, ink=1.0, dry=0.3, taper=(0.1, 0.15))
        s.stroke(arc(ex, ey, 50, math.pi * 0.05, math.pi * 0.95, 24, squash=0.9), 5, ink=0.95, dry=0.4, taper=(0.2, 0.2))
        s.stroke([(ex - sx * 52, ey + 6), (ex - sx * 70, ey + 22)], 6, ink=0.95, dry=0.4, taper=(0.1, 0.6))   # 눈물점(안쪽 눈꼬리)
    # 콧등: 두 줄이 나란히 내려와 코로
    both(s.stroke, [(C - 44, 500), (C - 36, 590), (C - 52, 672)], 7, ink=0.85, dry=0.5, taper=(0.3, 0.2))
    nose = s.poly_mask([[(C - 80, 682), (C + 80, 682), (C + 44, 730), (C, 744), (C - 44, 730)]])
    s.wash(nose, density=1.5, soft=1.5, mottle=0.3, edge=0.8, seed=17)
    s.erase(s.ellipse_mask([(C - 26, 696, 16, 6)]), 0.6)
    s.stroke([(C - 82, 680), (C, 672), (C + 82, 680)], 9, ink=1.0, dry=0.3, taper=(0.1, 0.1))
    # 입: ㅅ 모양, 송곳니, 아래턱
    s.stroke([(C, 742), (C, 790)], 7, ink=1.0, dry=0.3, taper=(0.05, 0.1))
    both(s.stroke, [(C, 788), (C - 55, 832), (C - 130, 838), (C - 185, 808)], 8, ink=1.0, dry=0.35, taper=(0.05, 0.45))
    both(s.stroke, [(C - 66, 834), (C - 58, 878), (C - 48, 838)], 6, ink=0.95, dry=0.3, taper=(0.05, 0.05))
    s.stroke(arc(C, 845, 88, 0.3, math.pi - 0.3, 20, squash=0.55), 7, ink=0.9, dry=0.5, taper=(0.2, 0.2))
    # 수염 구멍 점과 수염
    for sx in (-1, 1):
        for r_ in range(3):
            for c_ in range(3):
                s.dot(C + sx * (82 + c_ * 27 + r_ * 6), 760 + r_ * 22 + c_ * 4, 3.4, ink=0.95)
        for k in range(3):
            y = 768 + k * 26
            s.stroke([(C + sx * 165, y), (C + sx * 280, y - 14 + k * 12), (C + sx * (420 + k * 20), y - 34 + k * 32)], 2.8, ink=0.85, dry=0.5, taper=(0.05, 0.85))
    # 턱 밑 털: 아래로 뻗는 짧은 붓
    fur_outline(s, (C, 860), 150, 70, math.pi * 0.2, math.pi * 0.8, 12, 40, 7, out=0, jag=0.3)
    return s


# ---------- 호랑이: 구름 사이를 성큼 걷는 옆모습 ----------
def tiger():
    W, H = 1600, 1000
    s = Sheet(W, H, seed=105)
    rng = s.rng
    # 발밑 구름: 흐르는 줄구름 몇 가닥 + 먹구름 두 덩이 (호랑이가 구름을 밟고 간다)
    for y, x0, x1, d in ((840, 200, 700, 1), (880, 760, 1420, -1), (930, 380, 1000, 1)):
        amp = 10
        pts = [(x, y + amp * math.sin((x - x0) / 110)) for x in np.linspace(x0, x1, 8)]
        if d < 0:
            pts = pts[::-1]
        ex, ey = pts[-1]
        s.stroke(pts + spiral(ex, ey + 17, 17, 3, 1.0, start=-math.pi / 2, cw=d > 0)[2:], 6, ink=0.8, dry=0.45, taper=(0.05, 0.1), wobble=0.25)
        s.stroke([(p[0], p[1] + 13) for p in pts[1:-1]], 3, ink=0.5, dry=0.7, taper=(0.1, 0.3))
    cloud_body(s, [(420, 830, 70, 0.62), (350, 850, 48, 0.62), (495, 852, 50, 0.62)], flat=880, tone=0.55, seed=4, outline=0.7, swirl=(422, 826, 40, 0.62))
    cloud_body(s, [(1130, 840, 72, 0.62), (1055, 860, 50, 0.62), (1205, 860, 52, 0.62)], flat=890, tone=0.55, seed=5, outline=0.7, swirl=(1132, 836, 42, 0.62))

    # 몸: 어깨가 솟고 허리가 잘록, 엉덩이가 둥근 곡선
    back = [(470, 352), (560, 318), (680, 340), (800, 350), (920, 322), (1010, 318), (1075, 360), (1092, 440)]
    belly = [(1050, 560), (960, 572), (860, 580), (740, 590), (620, 575), (500, 548)]
    body_poly = back + [(1080, 520)] + belly + [(440, 470)]
    legs = [
        # 어깨/엉덩이 쪽 위 두 점(앞, 뒤), 발 위치, 굵기, 먼 다리인가 — 걷는 자세(앞뒤로 벌림)
        ((470, 500), (560, 540), (360, 800), 74, False),     # 앞 가까운 다리: 앞으로 뻗음
        ((560, 520), (640, 555), (600, 800), 62, True),      # 앞 먼 다리: 뒤로
        ((965, 500), (1080, 480), (1095, 800), 78, False),   # 뒤 가까운 다리: 뒤로
        ((860, 545), (945, 560), (850, 800), 64, True),      # 뒤 먼 다리: 앞으로
    ]
    def leg_shape(top_f, top_b, paw, w, hind):
        pf = (paw[0] - w * 0.42, paw[1] - 18)
        pb = (paw[0] + w * 0.42, paw[1] - 18)
        if hind:
            # 허벅지는 넓고 발목에서 뒤로 꺾인다
            knee = ((top_f[0] + top_b[0]) / 2 + (paw[0] - top_f[0]) * 0.1, top_f[1] + (paw[1] - top_f[1]) * 0.55)
            front = [top_f, (top_f[0] - 10, top_f[1] + 110), (knee[0] - w * 0.3, knee[1]), (pf[0] + 6, pf[1] - 100), pf]
            backl = [top_b, (top_b[0] + 40, top_b[1] + 90), (knee[0] + w * 0.75, knee[1] + 20), (pb[0] + 14, pb[1] - 120), pb]
        else:
            front = [top_f, ((top_f[0] + pf[0]) / 2 - 10, (top_f[1] + pf[1]) / 2), pf]
            backl = [top_b, ((top_b[0] + pb[0]) / 2 + 4, (top_b[1] + pb[1]) / 2 + 30), pb]
        return front, backl

    leg_lines = []
    polys = [body_poly]
    for i, (tf, tb, paw, w, far) in enumerate(legs):
        f, b_ = leg_shape(tf, tb, paw, w, hind=False)
        leg_lines.append((f, b_, paw, w, far, i >= 2))
        polys.append(f + [(paw[0] + w * 0.45, paw[1] - 4), (paw[0] - w * 0.45, paw[1] - 4)][::-1] + b_[::-1])
    m_body = s.poly_mask(polys)
    yy = np.arange(s.h, dtype=np.float32)[:, None]
    s.wash(m_body * np.clip(1.2 - (yy - 320) / 400, 0.3, 1), density=0.24, soft=3, mottle=0.85, edge=0.6, seed=6, rough=0.1)
    # 다리: 먼 다리는 옅게
    for f, b_, paw, w, far, hind in sorted(leg_lines, key=lambda L: not L[4]):
        ink = 0.5 if far else 1.0
        lw = 6 if far else 9
        s.stroke(f, lw, ink=ink, dry=0.45, taper=(0.1, 0.05))
        s.stroke(b_, lw * 0.85, ink=ink, dry=0.5, taper=(0.1, 0.05))
        # 발: 둥근 발등 + 발가락
        s.stroke(arc(paw[0], paw[1] - 12, w * 0.5, math.pi * 1.0, math.pi * 2.0, 20, squash=0.45), lw, ink=ink, dry=0.4, taper=(0.1, 0.1))
        s.stroke([(paw[0] - w * 0.52, paw[1] - 10), (paw[0] + w * 0.52, paw[1] - 10)], lw * 0.8, ink=ink, dry=0.5, taper=(0.15, 0.15))
        for k in (-1, 0, 1):
            s.stroke([(paw[0] + k * w * 0.22, paw[1] - 20), (paw[0] + k * w * 0.24, paw[1] - 6)], 3.5, ink=ink, dry=0.4, taper=(0.1, 0.5))
        # 다리 줄무늬: 앞쪽 선에서 안으로 짧게
        from inkbrush import catmull as _cm
        F = _cm(f, 2)
        for k in range(3 if not hind else 4):
            j = int(len(F) * (0.3 + k * 0.15))
            x0, y0 = F[min(j, len(F) - 1)]
            s.stroke([(x0 + 2, y0), (x0 + w * 0.35, y0 - 6), (x0 + w * 0.6, y0 + 4)], 13 - k * 2, ink=ink, dry=0.45, taper=(0.05, 0.8))
    # 등선: 한 붓, 굵다 가늘게
    s.stroke(back, 11, ink=1.0, dry=0.45, taper=(0.08, 0.15), pressure=lambda t: 0.7 + 0.4 * math.sin(t * math.pi * 2))
    # 배선 + 배 털
    s.stroke(belly[1:], 7, ink=0.9, dry=0.55, taper=(0.15, 0.2))
    for x in np.arange(640, 980, 30):
        y = np.interp(x, [p[0] for p in belly[::-1]], [p[1] for p in belly[::-1]])
        s.stroke([(x, y), (x + rng.normal(4, 3), y + rng.uniform(14, 24))], 4, ink=0.8, dry=0.5, taper=(0.05, 0.85))
    # 엉덩이·허벅지 곡선
    s.stroke([(985, 340), (1050, 390), (1050, 470), (1000, 530), (965, 545)], 8, ink=0.85, dry=0.55, taper=(0.2, 0.3))
    s.stroke([(520, 360), (580, 420), (560, 500)], 6, ink=0.7, dry=0.6, taper=(0.2, 0.4))
    # 몸 줄무늬: 등에서 내려오며 몸 곡면을 따라 휘고, 굵기·길이·간격이 제각각
    from inkbrush import catmull
    B = catmull(back, 2)
    xs_ = np.linspace(590, 1050, 10) + rng.normal(0, 8, 10)
    for k, x in enumerate(xs_):
        j = int(np.argmin(np.abs(B[:, 0] - x)))
        bx, by = B[j]
        ln = rng.uniform(90, 175) * (0.8 if 760 < x < 880 else 1.0)
        lean = (x - 820) / 260 * 30 + rng.normal(0, 8)            # 앞쪽은 앞으로, 뒤쪽은 뒤로 기운다
        s.stroke([(bx, by + 4), (bx + lean * 0.4 + 8, by + ln * 0.5), (bx + lean, by + ln)], rng.uniform(18, 28), ink=1.0, dry=0.45, taper=(0.02, 0.85),
                 pressure=lambda t: 1.1 - 0.6 * t)
        if rng.random() < 0.5:
            s.stroke([(bx + 20, by + 10), (bx + 24 + lean * 0.3, by + ln * 0.45)], 10, ink=1.0, dry=0.5, taper=(0.02, 0.85))
    # 꼬리: 엉덩이에서 S자로 솟아 끝이 말린다, 고리 무늬
    tail = [(1085, 380), (1170, 340), (1240, 270), (1220, 180), (1265, 110), (1330, 95)]
    s.stroke(tail, 30, ink=0.35, dry=0.3, taper=(0.02, 0.2), pressure=lambda t: 1 - 0.35 * t)
    s.stroke(tail, 6, ink=1.0, dry=0.4, taper=(0.02, 0.1))
    from inkbrush import catmull
    T = catmull(tail, 2)
    for k in range(1, 7):
        i = int(len(T) * k / 7.2)
        (x, y), (x2, y2) = T[i], T[min(len(T) - 1, i + 4)]
        dx, dy = x2 - x, y2 - y
        L = math.hypot(dx, dy) or 1
        nx, ny = -dy / L, dx / L
        r = 16 - k * 1.2
        s.stroke([(x - nx * r, y - ny * r), (x + nx * r, y + ny * r)], 9, ink=1.0, dry=0.3, taper=(0.1, 0.1))
    s.stroke(spiral(1342, 113, 18, 3, 0.9, start=-math.pi / 2), 10, ink=1.0, dry=0.3, taper=(0.02, 0.6))
    # 머리(왼쪽, 살짝 돌아본 옆얼굴)
    hx, hy = 385, 420
    head = s.blob_mask([(hx, hy, 118, 0.92), (hx - 95, hy + 45, 62, 0.75)], wob=0.04, seed=8)
    s.wash(head * (1 - ndi.gaussian_filter(s.ellipse_mask([(hx - 110, hy + 50, 55, 40)]), 8)), density=0.22, soft=3, mottle=0.8, edge=0.6, seed=9)
    s.stroke(arc(hx, hy, 120, math.pi * 1.05, math.pi * 1.75, 24, squash=0.92), 9, ink=1.0, dry=0.45, taper=(0.1, 0.3))
    fur_outline(s, (hx + 10, hy + 20), 115, 110, math.pi * -0.35, math.pi * 0.55, 14, 46, 10, out=-1)
    s.stroke(arc(hx + 35, hy - 112, 40, math.pi * 0.95, math.pi * 2.05, 20), 13, ink=1.0, dry=0.4, taper=(0.3, 0.3))    # 귀
    # 눈·눈썹
    s.wash(s.ellipse_mask([(hx - 45, hy - 20, 26, 22)]), density=0.35, soft=1, mottle=0.3, edge=1.5, seed=19)
    s.wash(s.ellipse_mask([(hx - 50, hy - 18, 12, 14)]), density=1.8, soft=0.6, mottle=0.2, edge=0.4, seed=20)
    s.erase(s.ellipse_mask([(hx - 55, hy - 25, 4, 4)]), 0.95)
    s.stroke(arc(hx - 45, hy - 20, 28, math.pi * 1.0, math.pi * 2.0, 20, squash=0.85), 8, ink=1.0, dry=0.3, taper=(0.1, 0.2))
    s.stroke([(hx - 95, hy - 60), (hx - 50, hy - 62), (hx, hy - 45)], 16, ink=1.0, dry=0.4, taper=(0.3, 0.2))
    # 콧등·코·주둥이·입
    s.stroke([(hx - 80, hy - 40), (hx - 130, hy + 5), (hx - 155, hy + 30)], 7, ink=0.95, dry=0.4, taper=(0.1, 0.2))
    s.wash(s.poly_mask([[(hx - 170, hy + 25), (hx - 128, hy + 22), (hx - 140, hy + 52)]]), density=1.5, soft=1.2, mottle=0.3, edge=0.6, seed=21)
    s.stroke([(hx - 140, hy + 52), (hx - 120, hy + 82), (hx - 80, hy + 92), (hx - 40, hy + 80)], 7, ink=1.0, dry=0.35, taper=(0.05, 0.4))
    s.stroke([(hx - 100, hy + 88), (hx - 96, hy + 112), (hx - 88, hy + 90)], 5, ink=0.95, dry=0.3, taper=(0.05, 0.05))
    s.stroke(arc(hx - 70, hy + 105, 45, 0.2, math.pi - 0.4, 16, squash=0.5), 6, ink=0.9, dry=0.5, taper=(0.2, 0.3))
    for r_ in range(2):
        for c_ in range(3):
            s.dot(hx - 115 + c_ * 20, hy + 55 + r_ * 18, 3, ink=0.95)
    for k in range(3):
        s.stroke([(hx - 80, hy + 60 + k * 14), (hx - 190, hy + 40 + k * 26), (hx - 270, hy + 20 + k * 40)], 2.6, ink=0.85, dry=0.5, taper=(0.05, 0.85))
    # 머리 줄무늬
    for k in range(3):
        s.stroke([(hx - 10 + k * 30, hy - 95 + k * 6), (hx + 5 + k * 34, hy - 55), (hx - 5 + k * 40, hy - 20)], 16 - k * 3, ink=1.0, dry=0.45, taper=(0.1, 0.8))
    for k, y in enumerate((hy + 20, hy + 60)):
        s.stroke([(hx + 115, y), (hx + 60, y + 6), (hx + 10, y + 20)], 18 - k * 4, ink=1.0, dry=0.45, taper=(0.05, 0.85))
    return s


PAINTINGS = {
    'sansu': ('산수 — 솟은 봉우리와 붉은 해', sansu),
    'cloud-bands': ('줄구름', cloud_bands),
    'cloud-swirl': ('소용돌이 먹구름', cloud_swirl),
    'wind': ('바람 리본', wind),
    'wisp': ('옆으로 흐르는 구름', wisp),
    'hanok': ('한옥과 소나무', hanok),
    'tiger-face': ('호랑이 얼굴', tiger_face),
    'tiger': ('구름 사이를 걷는 호랑이', tiger),
}


# 다 그린 뒤 시계 방향으로 돌릴 각도. 2026-11-29 사용자 요청: wisp 는 구름이라 시계 방향 90도(세로 → 가로로 흐르는 구름)
ROTATE_CW = {'wisp': 90}


def write_manifest():
    from PIL import Image
    made = {}
    for name, (label, _) in PAINTINGS.items():
        f = OUT / f'{name}.jpg'
        if f.exists():
            with Image.open(f) as im:
                made[name] = {'src': f'img/art/{name}.jpg', 'w': im.width, 'h': im.height, 'label': label}
    js = ('// tools/paint_ink.py 가 그린 먹 그림 목록 (손으로 고치지 말 것)\n'
          '// JPG 라 바탕이 한지색이다 — 한지 바탕 위에 겹칠 때는 darken(어두운 쪽 남기기)으로 그린다.\n'
          'window.RT = window.RT || {};\nRT.art = ' + json.dumps(made, ensure_ascii=False, indent=2) + ';\n')
    ART_JS.write_text(js, encoding='utf-8')
    return made


def contact_sheet(made):
    from PIL import Image
    cell = 560
    names = list(made)
    cols = 3
    rows = (len(names) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * cell, rows * cell), (241, 234, 220))
    for i, n in enumerate(names):
        im = Image.open(ROOT / made[n]['src'])
        im.thumbnail((cell - 20, cell - 20))
        sheet.paste(im, ((i % cols) * cell + (cell - im.width) // 2, (i // cols) * cell + (cell - im.height) // 2))
    out = ROOT / 'img' / 'art-sheet.jpg'
    sheet.save(out, quality=85)
    print('모아 보기:', out)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    names = args or list(PAINTINGS)
    OUT.mkdir(parents=True, exist_ok=True)
    for n in names:
        label, fn = PAINTINGS[n]
        s = fn()
        im = s.render(OUT / f'{n}.jpg')
        if n in ROTATE_CW:
            # 다 그린 뒤 시계 방향으로 돌린다 (사용자 요청)
            im = im.rotate(-ROTATE_CW[n], expand=True)
            im.save(OUT / f'{n}.jpg', quality=90, optimize=True, progressive=True)
        print(f'img/art/{n}.jpg {im.width}×{im.height} — {label}')
    made = write_manifest()
    if '--sheet' in sys.argv:
        contact_sheet(made)


if __name__ == '__main__':
    main()
