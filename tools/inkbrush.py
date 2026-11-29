"""먹 그림 붓 도구: 붓털 자국·비백(먹이 말라 갈라짐)·번짐·담묵 바림·한지 결·낙관.

tools/paint_ink.py 가 이 도구로 그림을 하나씩 그린다. 좌표는 그림 크기 기준(픽셀)이고
안쪽에서는 SS 배로 크게 그린 뒤 줄여 매끈하게 만든다.
"""
import math

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ndi

SS = 2                                   # 슈퍼샘플 배수
PAPER = np.array([250, 247, 240], np.float32)   # 그림 바탕 한지: 게임 바탕(#f1eadc)·판(#faf6ec)보다 밝게 — darken 으로 겹치면 네모 테두리가 안 보인다
INK = np.array([22, 20, 18], np.float32)        # 먹
VERMILION = np.array([178, 52, 38], np.float32) # 낙관 주홍
SEAL_FONT = '/usr/share/fonts/opentype/noto/NotoSerifCJK-Black.ttc'


def fbm(h, w, scale, octaves=4, seed=0):
    """부드러운 잡음 0~1 (여러 크기 잡음을 겹침)."""
    rng = np.random.default_rng(seed)
    out = np.zeros((h, w), np.float32)
    amp, total = 1.0, 0.0
    for o in range(octaves):
        s = max(2, int(scale / (2 ** o)))
        gh, gw = h // s + 3, w // s + 3
        g = rng.random((gh, gw)).astype(np.float32)
        z = ndi.zoom(g, s, order=3)[:h, :w]
        if z.shape != (h, w):
            z = np.pad(z, [(0, h - z.shape[0]), (0, w - z.shape[1])], mode='edge')
        out += z * amp
        total += amp
        amp *= 0.5
    out /= total
    return (out - out.min()) / max(1e-6, out.max() - out.min())


def catmull(points, step=1.0):
    """점 몇 개를 지나는 매끈한 곡선 (간격 step 픽셀)."""
    p = np.asarray(points, np.float64)
    if len(p) < 2:
        return p
    p = np.vstack([p[0] * 2 - p[1], p, p[-1] * 2 - p[-2]])
    out = []
    for i in range(1, len(p) - 2):
        p0, p1, p2, p3 = p[i - 1], p[i], p[i + 1], p[i + 2]
        seg = np.linalg.norm(p2 - p1)
        n = max(2, int(seg / step))
        t = np.linspace(0, 1, n, endpoint=False)[:, None]
        out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t ** 2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(p[-2][None])
    return np.vstack(out)


class Sheet:
    def __init__(self, w, h, seed=1):
        self.w, self.h = w, h
        self.W, self.H = w * SS, h * SS
        self.ink = np.zeros((self.H, self.W), np.float32)    # 먹 농도(쌓임)
        self.red = np.zeros((self.H, self.W), np.float32)    # 주홍
        self.rng = np.random.default_rng(seed)
        self.seed = seed
        self.fiber = fbm(self.H, self.W, 3 * SS, 2, seed + 77)    # 한지 섬유: 먹 가장자리가 이 결을 따라 거칠어진다

    # ---------- 붓 ----------
    def stroke(self, pts, width, ink=1.0, dry=0.35, taper=(0.12, 0.3), bristles=None,
               wobble=0.06, pressure=None, bleed=1.0, splay=1.0):
        """붓 한 획. pts: 지나갈 점들(그림 픽셀), width: 가장 굵을 때 붓 폭.
        dry: 0이면 먹이 끝까지 촉촉, 1이면 끝으로 갈수록 붓털이 많이 갈라진다(비백).
        taper: (시작, 끝) 가늘어지는 길이 비율. pressure: t(0~1) → 굵기 배율 함수."""
        rng = self.rng
        P = catmull(np.asarray(pts, np.float64) * SS, step=1.5)
        if len(P) < 3:
            return
        d = np.diff(P, axis=0)
        seglen = np.hypot(d[:, 0], d[:, 1])
        L = np.concatenate([[0], np.cumsum(seglen)])
        t = L / max(L[-1], 1e-6)
        tang = np.vstack([d, d[-1:]])
        tang /= np.maximum(np.hypot(tang[:, 0], tang[:, 1])[:, None], 1e-6)
        nrm = np.stack([-tang[:, 1], tang[:, 0]], 1)
        a, b = taper
        prof = np.ones_like(t)
        if a > 0:
            prof = np.minimum(prof, np.clip(t / a, 0, 1) ** 0.6)
        if b > 0:
            prof = np.minimum(prof, np.clip((1 - t) / b, 0, 1) ** 0.8)
        if pressure is not None:
            prof = prof * np.array([pressure(x) for x in t])
        # 손떨림: 굵기가 조금씩 흔들린다
        jit = 1 + wobble * np.interp(L, np.linspace(0, L[-1], 12), rng.normal(0, 1, 12))
        wpx = width * SS * np.clip(prof * jit, 0.02, 2)
        n = bristles or int(np.clip(width * 1.3, 6, 46))
        bw = max(1, int(round(width * SS / n * 2.1)))
        runs = []                                             # (점들, 농도) — 먼저 다 계산하고 그 범위만 그린다
        for i in range(n):
            off = (i + 0.5) / n - 0.5 + rng.normal(0, 0.12 / n)
            off *= splay
            k = np.clip(rng.normal(1.0, 0.18), 0.4, 1.2)          # 붓털마다 머금은 먹
            # 비백: 끝으로 갈수록(먹이 마를수록) 바깥 붓털부터 끊긴다
            edge = abs(off) * 2
            dryness = dry * (t ** 1.3) * (0.55 + edge) * 1.6
            corr = (6 + rng.random() * 26) * SS               # 붓털마다 끊기는 길이가 다르다
            m = max(4, int(L[-1] / corr))
            nz = np.interp(L, np.linspace(0, L[-1], m), rng.random(m))
            keep = (nz > dryness) & (wpx > 0.6)
            xy = P + nrm * (off * wpx)[:, None]
            # 먹 농도: 붓털마다 다르고, 마른 붓일수록 끝으로 가며 옅어진다
            tone = np.clip(k * ink * (1 - 0.4 * dry * t), 0, 1)
            idx = np.flatnonzero(np.diff(np.concatenate([[0], keep.astype(np.int8), [0]])))
            for s0, e0 in zip(idx[::2], idx[1::2]):
                for s1 in range(s0, e0 - 1, 40):          # 40점마다 농도를 바꿔 가며 그린다
                    e1 = min(e0, s1 + 41)
                    if e1 - s1 >= 2:
                        runs.append((xy[s1:e1], int(255 * tone[s1])))
        if not runs:
            return
        allp = np.vstack([r[0] for r in runs])
        mg = int(bw + 10 * SS * max(bleed, 0.3) + 4)
        x0 = max(0, int(allp[:, 0].min()) - mg)
        y0 = max(0, int(allp[:, 1].min()) - mg)
        x1 = min(self.W, int(allp[:, 0].max()) + mg + 1)
        y1 = min(self.H, int(allp[:, 1].max()) + mg + 1)
        if x1 <= x0 or y1 <= y0:
            return
        layer = Image.new('L', (x1 - x0, y1 - y0), 0)
        dr = ImageDraw.Draw(layer)
        for pts_, val in runs:
            dr.line([(p[0] - x0, p[1] - y0) for p in pts_], fill=val, width=bw, joint='curve')
        lay = np.asarray(layer, np.float32) / 255.0
        if bleed > 0:
            # 번짐: 촉촉한 먹이 종이로 살짝 퍼지고 가장자리에 먹이 고인다
            soft = ndi.gaussian_filter(lay, 1.2 * SS * bleed)
            lay = np.maximum(lay, soft * 0.75)
            rim = np.clip(lay - ndi.gaussian_filter(lay, 3 * SS), 0, 1)
            lay = np.clip(lay + rim * 0.35, 0, 1.2)
        # 가장자리(반쯤 묻은 곳)만 한지 섬유를 따라 거칠게
        f = self.fiber[y0:y1, x0:x1] - 0.5
        lay = np.clip(lay + f * np.clip(lay * (1.2 - lay), 0, 0.3) * 4.5, 0, 1.2)
        sub = self.ink[y0:y1, x0:x1]
        self.ink[y0:y1, x0:x1] = sub + lay * (1.15 - np.clip(sub, 0, 1) * 0.4)

    def dot(self, x, y, r, ink=1.0, squash=1.0, angle=0.0):
        """붓끝으로 콕 찍은 점(이끼점·태점)."""
        dx, dy = math.cos(angle) * r, math.sin(angle) * r * squash
        self.stroke([(x - dx, y - dy), (x, y), (x + dx, y + dy)], r * 1.6, ink=ink, dry=0.1, taper=(0.35, 0.45), wobble=0.15)

    # ---------- 담묵 바림 ----------
    def wash(self, mask, density=0.35, soft=4, mottle=0.6, edge=0.9, grain=0.35, seed=None, rough=0.0):
        """mask: (h, w) 0~1 (그림 픽셀 크기). 물 많은 먹을 넓게 칠한다:
        가장자리는 번지고(soft), 얼룩지고(mottle), 마르면서 테두리에 먹이 고인다(edge)."""
        sd = self.seed if seed is None else seed
        m = np.asarray(mask, np.float32)
        if m.shape != (self.H, self.W):
            m = ndi.zoom(m, (self.H / m.shape[0], self.W / m.shape[1]), order=1)[: self.H, : self.W]
        if rough > 0:
            # 윤곽만 울퉁불퉁하게: 칠할 곳의 테두리를 잡음으로 흔들고, 안쪽 농담은 그대로 둔다
            sup = ndi.gaussian_filter((m > 0.02).astype(np.float32), 5 * SS)
            rn = fbm(self.H, self.W, 40 * SS, 3, sd + 41) - 0.5
            m = m * np.clip((sup - 0.5 + rn * rough) * 6 + 0.5, 0, 1)
        m = ndi.gaussian_filter(m, soft * SS)
        n1 = fbm(self.H, self.W, 220 * SS, 4, sd + 11)
        n2 = fbm(self.H, self.W, 18 * SS, 2, sd + 29)
        body = m * (1 - mottle + mottle * n1 * 1.7)
        body = np.clip(body + (self.fiber - 0.5) * 0.25 * m, 0, None)
        rim = np.clip(m - ndi.gaussian_filter(m, 4 * SS), 0, 1) * 2.5      # 마르면서 물 가장자리에 먹이 고인 자국
        g = 1 - grain + grain * n2 * 1.4
        self.ink = self.ink + np.clip(body + rim * edge, 0, 1.4) * density * g

    def poly_mask(self, polys, blur=0):
        im = Image.new('L', (self.w, self.h), 0)
        d = ImageDraw.Draw(im)
        for p in polys:
            d.polygon([tuple(map(float, q)) for q in p], fill=255)
        m = np.asarray(im, np.float32) / 255
        return ndi.gaussian_filter(m, blur) if blur else m

    def ellipse_mask(self, items):
        im = Image.new('L', (self.w, self.h), 0)
        d = ImageDraw.Draw(im)
        for (cx, cy, rx, ry) in items:
            d.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=255)
        return np.asarray(im, np.float32) / 255

    def begin_clip(self):
        """이후 붓질을 end_clip(mask) 의 모양 안에만 남긴다(마스킹 테이프처럼)."""
        self._saved = self.ink.copy()

    def end_clip(self, mask):
        m = np.asarray(mask, np.float32)
        if m.shape != (self.H, self.W):
            m = ndi.zoom(m, (self.H / m.shape[0], self.W / m.shape[1]), order=1)[: self.H, : self.W]
        self.ink = self._saved + (self.ink - self._saved) * m
        self._saved = None

    def blob_mask(self, lobes, flat=None, wob=0.08, seed=0):
        """구름 덩이 모양: 동그라미들의 테두리를 잡음으로 흔들고, flat 아래는 평평하게 자른다.
        lobes: [(cx, cy, r, 납작함)] (그림 픽셀)."""
        rng = np.random.default_rng(seed)
        polys = []
        for (cx, cy, r, sq) in lobes:
            n = 72
            ph = rng.random(3) * 6.3
            pts = []
            for i in range(n):
                a = 2 * math.pi * i / n
                k = 1 + wob * (math.sin(3 * a + ph[0]) * 0.5 + math.sin(5 * a + ph[1]) * 0.3 + math.sin(9 * a + ph[2]) * 0.2)
                pts.append((cx + r * k * math.cos(a), cy + r * k * sq * math.sin(a)))
            polys.append(pts)
        m = self.poly_mask(polys)
        if flat is not None:
            m[int(flat):, :] = 0
        return m

    def erase(self, mask, amount=1.0):
        """먹을 덜어 낸다(마커 그림의 흰 틈처럼 종이를 남김). mask 는 그림 픽셀 크기."""
        m = np.asarray(mask, np.float32)
        if m.shape != (self.H, self.W):
            m = ndi.zoom(m, (self.H / m.shape[0], self.W / m.shape[1]), order=1)[: self.H, : self.W]
        self.ink *= 1 - np.clip(m * amount, 0, 1)

    def line_mask(self, pts, width):
        """곡선을 따라 굵기 width 인 띠 모양 (erase·wash 용)."""
        im = Image.new('L', (self.w, self.h), 0)
        d = ImageDraw.Draw(im)
        P = catmull(pts, 1.0)
        d.line([tuple(p) for p in P], fill=255, width=max(1, int(width)), joint='curve')
        return np.asarray(im, np.float32) / 255

    # ---------- 붉은 것 ----------
    def red_disc(self, cx, cy, r, density=0.85):
        yy, xx = np.mgrid[0:self.H, 0:self.W].astype(np.float32)
        d = np.hypot(xx - cx * SS, yy - cy * SS) / (r * SS)
        n = fbm(self.H, self.W, 60 * SS, 3, self.seed + 5)
        edge = 1 + (n - 0.5) * 0.06
        m = np.clip((edge - d) / 0.05, 0, 1)
        body = 0.88 + 0.12 * fbm(self.H, self.W, 140 * SS, 3, self.seed + 7)
        self.red = np.maximum(self.red, m * density * body)

    def seal(self, x, y, size, text='樂', density=0.9):
        """낙관: 붉은 네모 바탕에 글자를 하얗게 판 도장 (찍힌 듯 얼룩)."""
        s = int(size * SS)
        im = Image.new('L', (s, s), 0)
        d = ImageDraw.Draw(im)
        d.rounded_rectangle([0, 0, s - 1, s - 1], radius=s * 0.08, fill=255)
        f = ImageFont.truetype(SEAL_FONT, int(s * 0.72), index=0)
        bb = d.textbbox((0, 0), text, font=f)
        d.text(((s - (bb[2] - bb[0])) / 2 - bb[0], (s - (bb[3] - bb[1])) / 2 - bb[1]), text, font=f, fill=0)
        d.rectangle([s * 0.07, s * 0.07, s * 0.93, s * 0.93], outline=0, width=max(1, int(s * 0.03)))
        m = np.asarray(im, np.float32) / 255
        n = fbm(s, s, max(4, s // 6), 3, self.seed + 3)
        m = m * np.clip(0.55 + n * 0.9, 0, 1)
        X, Y = int(x * SS), int(y * SS)
        h, w = m.shape
        self.red[Y:Y + h, X:X + w] = np.maximum(self.red[Y:Y + h, X:X + w], m * density)

    # ---------- 마무리 ----------
    def render(self, path, quality=90):
        h, w = self.H, self.W
        # 한지: 옅은 얼룩 + 섬유 결. 가장자리로 갈수록 결을 옅게(게임 바탕과 겹칠 때 이음매가 안 보이게)
        mott = fbm(h, w, 300 * SS, 4, self.seed + 101) - 0.5
        fib = fbm(h, w, 6 * SS, 2, self.seed + 103) - 0.5
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        edge = np.minimum.reduce([xx, yy, w - 1 - xx, h - 1 - yy]) / (0.08 * min(w, h))
        fade = np.clip(edge, 0, 1)
        tex = (mott * 7 + fib * 5) * fade
        paper = PAPER[None, None, :] + tex[..., None] * np.array([1.0, 1.0, 1.1])[None, None, :]
        paper = np.minimum(paper, 252)
        a = 1 - np.exp(-1.9 * np.clip(self.ink, 0, None))     # 먹은 겹칠수록 진해지되 끝없이 검어지지 않는다
        a = a[..., None]
        img = paper * (1 - a) + INK[None, None, :] * a
        r = np.clip(self.red, 0, 1)[..., None]
        img = img * (1 - r) + (img / 255.0 * VERMILION[None, None, :]) * r   # 주홍은 먹 위에 곱하듯
        out = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8), 'RGB')
        out = out.resize((self.w, self.h), Image.LANCZOS)
        out.save(path, quality=quality, optimize=True, progressive=True)
        return out
