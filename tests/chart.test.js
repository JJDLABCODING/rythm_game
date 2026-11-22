// 채보 검사: node tests/chart.test.js
// tools/analyze_song.py 가 만든 js/songs/*.js 의 노트가 박자 격자 위에 있는지, 난이도별 밀도·간격·레인이 올바른지 확인한다.
'use strict';
const path = require('path');
const fs = require('fs');
const assert = require('assert');
require(path.join(__dirname, '..', 'js', 'difficulty.js'));
const DIFF = globalThis.RT.DIFFICULTY;

const [ph, gh, oh] = DIFF['하'].windows;
const [ps, gs, os] = DIFF['상'].windows;
assert(ps < ph && gs < gh && os < oh, '상 판정 범위가 하보다 좁아야 함');
assert(DIFF['상'].scroll < DIFF['하'].scroll, '상 노트가 하보다 빨라야 함');

const songDir = path.join(__dirname, '..', 'js', 'songs');
for (const f of fs.readdirSync(songDir).filter((n) => n.endsWith('.js'))) require(path.join(songDir, f));
const songs = globalThis.RT.songData || [];
assert(songs.length > 0, '곡이 하나도 없음');

// index.html 이 곡 파일을 모두 불러오는지
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
for (const d of songs) assert(html.includes(`js/songs/${d.id}.js`), `${d.id}: index.html 에 스크립트가 없음`);

const minGapSteps = { 하: 4, 중: 2, 상: 1 };
const stats = {};
for (const d of songs) {
  const beat = 60 / d.bpm;
  const counts = {};
  for (const k of ['하', '중', '상']) {
    const notes = d.charts[k];
    // 짧은 곡도 있으니 곡 길이에 비례해 본다(하: 2초에 1개 이상)
    assert(notes && notes.length > d.length * 0.5, `${d.id} ${k}: 노트가 너무 적다 (${notes && notes.length})`);
    const seen = new Set();
    let prev = -Infinity;
    for (const [t, lane] of notes) {
      assert(lane >= 0 && lane <= 3, `${d.id} ${k}: 레인 범위 밖`);
      assert(t > 0 && t < d.length, `${d.id} ${k}: 곡 길이 밖 노트 ${t}`);
      assert(t >= prev, `${d.id} ${k}: 노트 순서가 섞임`);
      assert(!seen.has(`${t}:${lane}`), `${d.id} ${k}: 같은 시각·레인 중복 ${t}`);
      seen.add(`${t}:${lane}`);
      if (t !== prev) assert(t - prev >= (minGapSteps[k] * beat) / 4 - 0.002, `${d.id} ${k}: 간격이 너무 좁음 ${t}`);
      // 노트가 16분음표 격자 위에 있는지
      const pos = (t - d.firstBeat) / (beat / 4);
      assert(Math.abs(pos - Math.round(pos)) < 0.02, `${d.id} ${k}: 박자 격자 밖 노트 ${t}`);
      prev = t;
    }
    const lanes = [0, 0, 0, 0];
    for (const [, lane] of notes) lanes[lane]++;
    assert(lanes.every((c) => c >= notes.length * 0.15), `${d.id} ${k}: 레인이 치우침 ${lanes}`);
    counts[k] = notes.length;
  }
  assert(counts['하'] < counts['중'] && counts['중'] < counts['상'], `${d.id}: 난이도별 노트 수 순서`);
  assert(fs.existsSync(path.join(__dirname, '..', d.audio)), `${d.id}: 음원 파일 없음 ${d.audio}`);
  stats[d.title] = { notes: `${counts['하']}/${counts['중']}/${counts['상']}`, nps: +(counts['상'] / d.length).toFixed(2), bpm: d.bpm, sec: d.length };
}

console.table(stats); // notes = 하/중/상 노트 수, nps = 상 기준 초당 노트
console.log('채보 검사 통과');
