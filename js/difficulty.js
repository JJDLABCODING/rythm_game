/*
 * 난이도 설정: 노트 속도(scroll, 판정선까지 걸리는 초)와 판정 범위(windows: 얼쑤·좋다·잘한다, 초).
 * 노트 자체는 tools/analyze_song.py 가 곡마다 만든다(js/songs/*.js).
 */
(function (root) {
  'use strict';
  const RT = (root.RT = root.RT || {});
  RT.DIFFICULTY = {
    하: { scroll: 1.7, windows: [0.05, 0.095, 0.14] },
    중: { scroll: 1.3, windows: [0.042, 0.08, 0.12] },
    상: { scroll: 1.0, windows: [0.034, 0.066, 0.1] },
  };
})(typeof window !== 'undefined' ? window : globalThis);
