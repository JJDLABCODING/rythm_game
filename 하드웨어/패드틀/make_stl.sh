#!/usr/bin/env bash
# pad.scad 로 자주 쓸 크기의 STL 과 미리보기 그림을 한꺼번에 만든다.
#   bash make_stl.sh
set -e
cd "$(dirname "$0")"
mkdir -p stl png
gen() {  # 이름, -D 설정들...
  local name=$1; shift
  openscad -q -o "stl/$name-body.stl" -D 'part="body"' "$@" pad.scad
  openscad -q -o "stl/$name-ring.stl" -D 'part="ring"' "$@" pad.scad
  # 미리보기 그림용 부품(단면) → png/ (render_preview.py 가 색칠해 그린다)
  mkdir -p "pv/$name"
  for pv in body ring rubber piezo foam; do
    openscad -q -o "pv/$name/$pv.stl" -D "part=\"pv_$pv\"" -D 'cut=true' "$@" pad.scad
  done
  echo "$name"
}
gen round-r80        -D 'shape="round"' -D 'pad_r=80'
gen round-r100       -D 'shape="round"' -D 'pad_r=100'
gen round-r100-2zone -D 'shape="round"' -D 'pad_r=100' -D 'zones=2'
gen square150        -D 'shape="square"' -D 'pad_w=150'
gen square150-2zone  -D 'shape="square"' -D 'pad_w=150' -D 'zones=2'
# 큰 원형(반지름 150, 지름 약 320mm)은 프린터 판에 안 들어가 4조각: 같은 조각을 4번 출력해 핀으로 맞춘다
openscad -q -o stl/round-r150-quarter-body.stl -D 'part="body"' -D 'shape="round"' -D 'pad_r=150' -D 'split=true' pad.scad
openscad -q -o stl/round-r150-quarter-ring.stl -D 'part="ring"' -D 'shape="round"' -D 'pad_r=150' -D 'split=true' pad.scad
echo round-r150-quarter
"$(cd ../.. && pwd)/.venv/bin/python" render_preview.py
