"""붓글씨 제목 이미지(이미지/, 투명 PNG)를 글씨 부분만 잘라 img/title/<이름>.png 와 js/titles.js 로 만든다.

    .venv/bin/python tools/make_titles.py

어떤 파일을 무슨 이름으로 쓸지는 tools/titles.json. "song" 을 적으면 그 곡 제목 자리에 이미지가 나온다.
제목은 사용자가 직접 쓴 완성본이라 그리거나 고치지 않고 자르고 줄이기만 한다.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / '이미지'
OUT = ROOT / 'img' / 'title'
CONF = ROOT / 'tools' / 'titles.json'
JS = ROOT / 'js' / 'titles.js'
MAX = 900   # 긴 변


def main():
    conf = {k: v for k, v in json.loads(CONF.read_text(encoding='utf-8')).items() if not k.startswith('_')}
    OUT.mkdir(parents=True, exist_ok=True)
    titles, songs = {}, {}
    for fname, info in conf.items():
        im = Image.open(SRC / fname).convert('RGBA')
        a = np.asarray(im)[..., 3]
        ys, xs = np.nonzero(a > 8)
        pad = 24
        box = (max(0, xs.min() - pad), max(0, ys.min() - pad), min(im.width, xs.max() + pad + 1), min(im.height, ys.max() + pad + 1))
        im = im.crop(box)
        s = MAX / max(im.size)
        if s < 1:
            im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
        out = OUT / f"{info['name']}.png"
        im.save(out, optimize=True)
        entry = {'src': f"img/title/{info['name']}.png", 'w': im.width, 'h': im.height, 'label': info.get('label', info['name'])}
        titles[info['name']] = entry
        if info.get('song'):
            songs[info['song']] = info['name']
        print(f'{fname} → {out.relative_to(ROOT)} {im.width}×{im.height}')
    JS.write_text('// tools/make_titles.py 가 만든 붓글씨 제목 목록 (손으로 고치지 말 것)\nwindow.RT = window.RT || {};\n'
                  'RT.titles = ' + json.dumps(titles, ensure_ascii=False, indent=2) + ';\n'
                  'RT.songTitleArt = ' + json.dumps(songs, ensure_ascii=False) + ';\n', encoding='utf-8')
    print('js/titles.js')


if __name__ == '__main__':
    main()
