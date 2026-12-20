"""상 난이도 '북 채보': 키보드 대신 사람이 실제 북(피에조 패드)을 두 손으로 치도록 고친다.

tools/analyze_song.py 가 새 곡을 만들 때 상 채보에 쓰고,
tools/remake_hard_charts.py 가 이미 만든 곡(js/songs/*.js)의 상 채보를 다시 만들 때 쓴다.
(numpy 없이 돈다)

왜 바꾸나
  키보드 상 채보는 16분음표(130 BPM 에서 0.115초)가 수십~수백 개 이어졌다. 북은 채나 손을
  들어 다른 북으로 옮겨 쳐야 하고, 패드(하드웨어/펌웨어/piezo_4ch)는 한 번 친 뒤 울림이
  가라앉을 때까지(최소 50ms, 실제 북은 더 길게) 같은 패드를 다시 세지 않는다.

규칙 (음악에 맞춘 원래 상 노트에서 고른다 — 노트 시각은 원래 값 그대로)
  1) 바탕은 8분음표: 양손을 번갈아 치는 빠르기 (130 BPM 에서 0.23초).
  2) 16분음표 '덩-기-덕' 굴림: 마디의 둘째·넷째 박에서만 (마디마다 두 번까지).
     박·16분·8분 세 노트를 이웃한 북으로 한 칸씩 옮겨 가며 양손 번갈아 치고, 앞뒤로는 8분음표 이상
     쉰다. 16분음표 간격은 이 굴림 안에서만 나온다 (16분음표 넷 이상 연속 없음).
  3) 동시치기는 두 북만(양손). 마디마다 한 번까지, 박 위에서만, 앞뒤로 8분음표 이상 쉰다.
     원래 채보의 동시치기를 살리고, 없으면 두 마디마다 첫 박에 넣는다 (원래 노트가 있는 자리만).
  4) 바로 이어지는 노트 묶음은 같은 북을 다시 치지 않는다 (계단 순서 0→1→3→2 로 옮김).
"""
STAIR = (0, 1, 3, 2)
# 양손 동시치기로 고를 두 북 (멀리 벌린 짝부터)
CHORD_PAIRS = ((0, 2), (1, 3), (0, 3), (1, 2), (0, 1), (2, 3))
BAR = 16  # 한 마디 = 16분음표 16칸


def _groups(notes, s16, first_beat):
    """[[시각, 레인], …] → [(격자 위치, 시각, [레인…])] (같은 시각끼리 묶음)"""
    out = []
    for time, lane in sorted(notes, key=lambda n: n[0]):
        if out and out[-1][1] == time:
            out[-1][2].append(lane)
            continue
        out.append((round((time - first_beat) / s16), time, [lane]))
    return out


def drum_hard_chart(notes, bpm, first_beat):
    s16 = 60 / bpm / 4
    src = _groups(notes, s16, first_beat)

    # 1·2) 노트 자리 고르기: kind = 'one'(한 북) · 'double2'·'roll3'(굴림의 둘째·셋째) · 'chord'
    picked = []  # [pos, time, src_lanes, kind]
    doubles_in_bar = {}
    for k, (pos, time, lanes) in enumerate(src):
        prev = picked[-1] if picked else None
        gap = pos - prev[0] if prev else 99
        if pos % 2 == 0:
            if gap >= 2:
                picked.append([pos, time, lanes, 'one'])
            elif gap == 1 and prev[3] == 'double2':
                picked.append([pos, time, lanes, 'roll3'])
            continue
        # 16분음표 자리: 둘째·넷째 박 첫 노트 바로 뒤에서만 굴림을 시작한다
        bar = pos // BAR
        if (gap == 1 and (prev[0] % 8) == 4 and prev[3] == 'one' and doubles_in_bar.get(bar, 0) < 2
                and (len(picked) < 2 or prev[0] - picked[-2][0] >= 2)):
            picked.append([pos, time, lanes, 'double2'])
            doubles_in_bar[bar] = doubles_in_bar.get(bar, 0) + 1


    # 3) 동시치기: 박 위, 마디마다 한 번, 앞뒤 8분음표 이상 비어 있을 때
    chord_bars = set()
    for k, g in enumerate(picked):
        pos, _, lanes, kind = g
        if kind != 'one' or pos % 4 != 0 or (pos // BAR) in chord_bars:
            continue
        before = pos - picked[k - 1][0] if k > 0 else 99
        after = picked[k + 1][0] - pos if k + 1 < len(picked) else 99
        if before < 2 or after < 2:
            continue
        bar = pos // BAR
        if len(lanes) >= 2 or (pos % BAR == 0 and bar % 2 == 0):
            g[3] = 'chord'
            chord_bars.add(bar)

    # 4) 레인: 원래 레인(소리 높낮이)을 살리되, 이어지는 묶음과 겹치지 않게 옮긴다.
    out = []
    prev_lanes = set()
    roll = []  # 지금 굴림의 레인들
    for pos, time, lanes, kind in picked:
        want = lanes[0]
        if kind == 'double2':
            last = next(iter(prev_lanes))
            near = [l for l in (last - 1, last + 1) if 0 <= l <= 3]
            chosen = [want if want in near else near[0]]
        elif kind == 'roll3':
            step = roll[1] - roll[0]
            nxt = roll[1] + step
            chosen = [nxt if 0 <= nxt <= 3 else roll[1] - step]
        elif kind == 'chord':
            pairs = [p for p in CHORD_PAIRS if not (set(p) & prev_lanes)]
            with_want = [p for p in pairs if want in p]
            chosen = list((with_want or pairs)[0])
        else:
            lane = want
            if lane in prev_lanes:
                order = [STAIR[(STAIR.index(lane) + s) % 4] for s in range(1, 5)]
                lane = next(l for l in order if l not in prev_lanes)
            chosen = [lane]
        roll = roll + chosen if kind in ('double2', 'roll3') else list(chosen)
        for lane in sorted(chosen):
            out.append([time, lane])
        prev_lanes = set(chosen)
    return out


def drum_hard_chart_by_tempo(notes, tempo):
    """템포 구간(analyze_song.py 의 tempo 목록)마다 따로 북 채보로 고친다."""
    out = []
    for k, tp in enumerate(tempo):
        end = tempo[k + 1]['from'] if k + 1 < len(tempo) else float('inf')
        part = [n for n in notes if tp['from'] <= n[0] < end]
        out += drum_hard_chart(part, tp['bpm'], tp['firstBeat'])
    return out
