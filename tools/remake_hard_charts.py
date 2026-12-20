"""이미 만든 곡(js/songs/*.js)의 상 채보를 '북 채보'(tools/drum_chart.py)로 다시 만든다.

    python tools/remake_hard_charts.py            # 모든 곡
    python tools/remake_hard_charts.py horangi-bul-jangdan

원본 WAV 가 없어도 된다: 음악에 맞춰 둔 지금의 상 노트에서 북으로 칠 노트를 고른다.
하·중 채보와 나머지 곡 정보는 그대로 두고, 파일 모양도 analyze_song.py 가 쓰는 그대로 쓴다.
"""
import json
import pathlib
import re
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from drum_chart import drum_hard_chart  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
PATTERN = re.compile(r'(  RT\.songData\.push\()(\{.*\})(\);\n)', re.S)


def main():
    only = set(sys.argv[1:])
    for path in sorted((ROOT / 'js' / 'songs').glob('*.js')):
        text = path.read_text(encoding='utf-8')
        m = PATTERN.search(text)
        song = json.loads(m.group(2))
        if only and song['id'] not in only:
            continue
        dump = lambda s: json.dumps(s, ensure_ascii=False, separators=(',', ':'))
        if dump(song) != m.group(2):
            raise SystemExit(f'{path.name}: 파일 모양이 analyze_song.py 와 달라 고치지 않음')
        tempo = song.get('tempo') or [{'bpm': song['bpm'], 'firstBeat': song['firstBeat'], 'from': 0}]
        if len(tempo) > 1:
            raise SystemExit(f'{path.name}: 템포가 여러 구간인 곡은 analyze_song.py 로 다시 만드세요')
        before = len(song['charts']['상'])
        song['charts']['상'] = drum_hard_chart(song['charts']['상'], tempo[0]['bpm'], tempo[0]['firstBeat'])
        notes = song['charts']['상']
        lanes = [sum(1 for n in notes if n[1] == l) for l in range(4)]
        print(f"{song['id']}: 상 노트 {before} → {len(notes)}개, 초당 {len(notes) / song['length']:.2f}개, 레인 {lanes}")
        path.write_text(text[:m.start(2)] + dump(song) + text[m.end(2):], encoding='utf-8')


if __name__ == '__main__':
    main()
