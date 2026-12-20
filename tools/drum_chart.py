"""상 난이도 '북 채보': 키보드 대신 사람이 실제 북(피에조 패드)을 두 손으로 치도록 고친다.

tools/analyze_song.py 가 새 곡을 만들 때 상 채보에 쓰고,
tools/remake_hard_charts.py 가 이미 만든 곡(js/songs/*.js)의 상 채보를 다시 만들 때 쓴다.
(numpy 없이 돈다)

왜 바꾸나
  키보드 상 채보는 16분음표(130 BPM 에서 0.115초)가 수십~수백 개 이어졌다. 북은 채나 손을
  들어 다른 북으로 옮겨 쳐야 하고, 패드(하드웨어/펌웨어/piezo_4ch)는 한 번 친 뒤 울림이
  가라앉을 때까지(최소 50ms, 실제 북은 더 길게) 같은 패드를 다시 세지 않는다.

규칙 (음악에 맞춘 원래 상 노트에서 고른다 — 노트 시각은 원래 값 그대로)
  2026-12-20 북으로 쳐 보니 8분음표 바탕·16분음표 굴림도 너무 어려워, 사용자 요청으로 50% 쉽게 고쳤다.
  1) 바탕은 4분음표: 박마다 한 번 (130 BPM 에서 0.46초).
  2) 8분음표는 '덩-덕' 붙임 하나만: PICKUP_EVERY 마디마다, 마디 끝(넷째 박 뒤 8분음표)에서
     다음 마디 첫 박으로 넘어갈 때 (넷째 박·붙임·첫 박 = 양손 번갈아 세 번). 16분음표는 없다.
  3) 동시치기는 두 북만(양손). CHORD_EVERY 마디마다 첫 박에서, 앞뒤로 한 박 이상 쉰다
     (원래 노트가 있는 자리만).
  4) 바로 이어지는 노트 묶음은 같은 북을 다시 치지 않는다 (계단 순서 0→1→3→2 로 옮김).
     한 북만 너무 많이 치게 되면(가장 적게 친 북보다 BALANCE 개 넘게 많으면) 가장 적게 친 북으로 옮긴다.
"""
STAIR = (0, 1, 3, 2)
# 양손 동시치기로 고를 두 북 (멀리 벌린 짝부터)
CHORD_PAIRS = ((0, 2), (1, 3), (0, 3), (1, 2), (0, 1), (2, 3))
BAR = 16  # 한 마디 = 16분음표 16칸
PICKUP_EVERY = 2  # 몇 마디마다 '덩-덕' 8분음표 붙임을 둘까
CHORD_EVERY = 4  # 몇 마디마다 첫 박에 두 북 동시치기를 둘까
BALANCE = 4  # 북마다 친 수가 이만큼 넘게 벌어지면 덜 친 북으로 옮긴다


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

    # 1·2) 노트 자리 고르기: kind = 'one'(한 북) · 'chord'(두 북)
    picked = []  # [pos, time, src_lanes, kind]
    for pos, time, lanes in src:
        prev = picked[-1] if picked else None
        gap = pos - prev[0] if prev else 99
        bar = pos // BAR
        if pos % 4 == 0 and gap >= 2:
            picked.append([pos, time, lanes, 'one'])
        elif (pos % BAR == 14 and gap >= 2 and bar % PICKUP_EVERY == PICKUP_EVERY - 1
              and (bar + 1) % CHORD_EVERY != 0):
            picked.append([pos, time, lanes, 'one'])  # 다음 마디 첫 박으로 넘어가는 '덩-덕'

    # 3) 동시치기: CHORD_EVERY 마디마다 첫 박, 앞뒤로 한 박 이상 비어 있을 때
    for k, g in enumerate(picked):
        pos = g[0]
        if pos % BAR != 0 or (pos // BAR) % CHORD_EVERY != 0:
            continue
        before = pos - picked[k - 1][0] if k > 0 else 99
        after = picked[k + 1][0] - pos if k + 1 < len(picked) else 99
        if before >= 4 and after >= 4:
            g[3] = 'chord'

    # 4) 레인: 원래 레인(소리 높낮이)을 살리되, 이어지는 묶음과 겹치지 않게 옮긴다.
    out = []
    prev_lanes = set()
    used = [0, 0, 0, 0]
    for pos, time, lanes, kind in picked:
        want = lanes[0]
        if kind == 'chord':
            pairs = [p for p in CHORD_PAIRS if not (set(p) & prev_lanes)]
            with_want = [p for p in pairs if want in p]
            chosen = list((with_want or pairs)[0])
        else:
            lane = want
            if lane in prev_lanes:
                order = [STAIR[(STAIR.index(lane) + s) % 4] for s in range(1, 5)]
                lane = next(l for l in order if l not in prev_lanes)
            if used[lane] > min(used) + BALANCE:
                lane = min((l for l in range(4) if l not in prev_lanes), key=lambda l: (used[l], abs(l - want)))
            chosen = [lane]
        for lane in sorted(chosen):
            out.append([time, lane])
            used[lane] += 1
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
