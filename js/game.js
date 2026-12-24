/*
 * 리듬타운 게임 화면: 노트 그리기, 키 입력, 판정, 점수, 일시정지, 결과.
 * 판정 시각은 오디오 출력 시계(RT.audio.songTime)를 기준으로 계산한다.
 */
(function (root) {
  'use strict';
  const RT = (root.RT = root.RT || {});

  /* ---------- 설정 (판정 보정·타격음) ---------- */
  const SETTINGS_KEY = 'rhythmtown.settings';
  RT.settings = { offset: 0, hitSound: true, hitKit: RT.cleanHitKit(null) };
  try {
    const saved = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    if (typeof saved.offset === 'number') RT.settings.offset = Math.max(-200, Math.min(200, saved.offset));
    if (typeof saved.hitSound === 'boolean') RT.settings.hitSound = saved.hitSound;
    if (saved.hitKit) RT.settings.hitKit = RT.cleanHitKit(saved.hitKit);
  } catch (_) { /* 저장소를 못 쓰면 기본값 */ }
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(RT.settings)); } catch (_) { /* 무시 */ }
  }
  RT.saveSettings = saveSettings;

  /* ---------- 상수 ---------- */
  // 1인: D F J K (또는 방향키) 4레인.
  // 2인: 북 4개를 둘이 나눈다 — 1P 는 D F(청·적 레인), 2P 는 J K(황·백 레인). 같은 채보를 반씩 맡는다.
  const KEYMAPS = {
    1: [[['KeyD', 'ArrowLeft'], ['KeyF', 'ArrowDown'], ['KeyJ', 'ArrowUp'], ['KeyK', 'ArrowRight']]],
    2: [
      [['KeyD', 'ArrowLeft'], ['KeyF', 'ArrowDown']],
      [['KeyJ', 'ArrowUp'], ['KeyK', 'ArrowRight']],
    ],
  };
  const KEY_LABELS = { 1: [['D', 'F', 'J', 'K']], 2: [['D', 'F'], ['J', 'K']] };
  // 플레이어가 맡는 레인: base 부터 count 개 (2인: 1P 0·1, 2P 2·3)
  const LANE_SPLIT = { 1: [[0, 4]], 2: [[0, 2], [2, 2]] };
  RT.keyLabels = KEY_LABELS;

  // 북(레인) 4개로 메뉴 고르기: ① 위 ② 아래 ③ 다음 ④ 선택. 키보드는 그 레인의 키.
  const NAV_WORDS = ['위', '아래', '다음', '선택'];
  RT.navWords = NAV_WORDS;
  RT.drumNavHint = function (players) {
    const keys = KEY_LABELS[1][0]; // 2인도 북 4개 그대로(D F J K)
    return `🥁 북으로 고르기 ${keys.map((k, i) => `<kbd>${k}</kbd>${NAV_WORDS[i]}`).join(' ')}`;
  };

  // 오방색: 청·적·황·백 (전통 안료 색)
  const LANE_COLORS = ['#3f7fcf', '#d2453b', '#e8b53f', '#efe4cc'];
  const LANE_NAMES = ['청', '적', '황', '백'];
  RT.laneColors = LANE_COLORS;
  // 판 위(옻칠 바탕)에서 쓰는 밝은 색과, 결과표(한지 바탕)에서 쓰는 진한 색
  const PLAYER_COLORS = ['#7fc3dc', '#ec8fa3'];
  const PLAYER_INK = ['#2d6f8c', '#b0496a'];
  const FONT = "'Noto Sans KR', system-ui, sans-serif";
  const SERIF = "'Song Myung', 'Noto Serif KR', serif";
  const BRUSH = "'Nanum Brush Script', 'Song Myung', serif";
  // 전통 색: 먹·한지·금박·남청·주홍, 단청 다섯 색
  const INK = '#17120f';
  const HANJI = '#f6ecd6';
  const GOLD = '#c9a45a';
  const NAVY = '#1b2b4f';
  const VERMILION = '#b8352b';
  const DANCHEONG = ['#2e7a68', '#2c5a9c', '#b33a30', '#e2b44c', '#f3ead6'];

  // 판정 이름은 판소리 추임새에서 따왔다. color: 판 위 글자, ink: 결과표 글자
  const JUDGE = {
    perfect: { text: '얼쑤!', color: '#f5c84c', ink: '#9a6b12', weight: 1 },
    great: { text: '좋다!', color: '#8fd0d8', ink: '#2f7a86', weight: 0.7 },
    good: { text: '잘한다', color: '#ef9a6a', ink: '#b4532a', weight: 0.4 },
    miss: { text: '어이쿠', color: '#a3978c', ink: '#7a6f66', weight: 0 },
  };
  const MILESTONES = { 20: '얼씨구!', 50: '좋구나!', 100: '지화자!', 150: '명창이로다!', 200: '얼씨구 절씨구!' };

  function rankOf(score) {
    if (score >= 800000) return { name: '명창', letter: 'S' };
    if (score >= 550000) return { name: '고수', letter: 'A' };
    if (score >= 300000) return { name: '한량', letter: 'B' };
    if (score >= 100000) return { name: '풋내기', letter: 'C' };
    return { name: '새내기', letter: 'F' };
  }
  RT.rankOf = rankOf;

  /* ---------- 플레이어 (점수·판정) ---------- */
  class Player {
    // base·count: 이 플레이어가 맡는 채보 레인(2인은 반씩). 안에서는 0 부터 센 자기 레인 번호를 쓴다.
    constructor(index, notes, cfg, base = 0, count = 4) {
      this.index = index;
      this.cfg = cfg;
      this.base = base;
      this.count = count;
      const mine = notes.filter((n) => n.lane >= base && n.lane < base + count);
      this.total = mine.length;
      this.lanes = [[], [], [], []];
      for (const n of mine) this.lanes[n.lane - base].push({ ...n, lane: n.lane - base, judged: null });
      this.head = [0, 0, 0, 0]; // 아직 판정하지 않은 첫 노트
      this.drawFrom = [0, 0, 0, 0];
      this.pressed = [0, 0, 0, 0];
      this.flash = [-1, -1, -1, -1];
      this.bursts = [];
      this.sparks = []; // 맞혔을 때 튀는 불꽃
      this.whiffs = []; // 박자를 놓친 입력(삑사리)
      this.punch = [-1, -1, -1, -1]; // 받침 원이 눌렸다 튀어 오르는 시각
      this.shake = null; // 판 흔들림 { at, kind }
      this.comboAt = -1;
      this.counts = { perfect: 0, great: 0, good: 0, miss: 0 };
      this.sum = 0;
      this.combo = 0;
      this.maxCombo = 0;
      this.judgeShown = null;
      this.milestone = null;
      this.judgedCount = 0;
    }

    get score() {
      return this.total ? Math.round((1e6 * this.sum) / this.total) : 0;
    }

    get accuracy() {
      return this.judgedCount ? this.sum / this.judgedCount : 1;
    }

    advance(lane) {
      const arr = this.lanes[lane];
      while (this.head[lane] < arr.length && arr[this.head[lane]].judged) this.head[lane]++;
    }

    // 키를 누른 시각 t(곡 시간)로 판정한다. 너무 이르면 무시한다.
    press(lane, t, wallNow) {
      this.advance(lane);
      const note = this.lanes[lane][this.head[lane]];
      if (!note) return null;
      const dt = t - note.time;
      const [p, g, ok] = this.cfg.windows;
      if (Math.abs(dt) > ok) return null;
      const kind = Math.abs(dt) <= p ? 'perfect' : Math.abs(dt) <= g ? 'great' : 'good';
      this.apply(note, kind, dt, wallNow);
      this.flash[lane] = wallNow;
      this.bursts.push({ lane, at: wallNow, kind });
      this.punch[lane] = wallNow;
      this.spawnSparks(lane, kind, wallNow);
      if (kind === 'perfect') this.shake = { at: wallNow, kind: 'hit' };
      return kind;
    }

    // 박자가 틀린 입력: 판정(점수)은 바꾸지 않고 소리·화면으로만 알려 준다.
    whiff(lane, wallNow) {
      this.whiffs.push({ lane, at: wallNow });
      this.punch[lane] = wallNow;
      this.shake = { at: wallNow, kind: 'whiff' };
    }

    // 불꽃 조각: 처음 속도와 방향만 정해 두고 그릴 때 시간으로 위치를 계산한다.
    spawnSparks(lane, kind, wallNow) {
      const count = kind === 'perfect' ? 16 : kind === 'great' ? 10 : 5;
      const speed = kind === 'perfect' ? 1 : kind === 'great' ? 0.75 : 0.5;
      for (let i = 0; i < count; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.15;
        const v = (260 + Math.random() * 420) * speed;
        this.sparks.push({
          lane, at: wallNow, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
          life: 280 + Math.random() * 260, size: 1.5 + Math.random() * 2.2,
          gold: kind === 'perfect' && Math.random() < 0.6,
        });
      }
      if (this.sparks.length > 240) this.sparks.splice(0, this.sparks.length - 240);
    }

    // 판정선을 지나간 노트는 놓친 것으로 처리한다.
    update(t, wallNow) {
      const ok = this.cfg.windows[2];
      for (let lane = 0; lane < 4; lane++) {
        this.advance(lane);
        const arr = this.lanes[lane];
        while (this.head[lane] < arr.length && t - arr[this.head[lane]].time > ok) {
          this.apply(arr[this.head[lane]], 'miss', 0, wallNow);
          this.advance(lane);
        }
      }
    }

    apply(note, kind, dt, wallNow) {
      note.judged = kind;
      this.counts[kind]++;
      this.judgedCount++;
      this.sum += JUDGE[kind].weight;
      if (kind === 'miss') {
        this.combo = 0;
      } else {
        this.combo++;
        this.comboAt = wallNow;
        this.maxCombo = Math.max(this.maxCombo, this.combo);
        if (MILESTONES[this.combo]) this.milestone = { text: MILESTONES[this.combo], at: wallNow };
      }
      let timing = '';
      if (kind === 'great' || kind === 'good') timing = dt < 0 ? '빠름' : '느림';
      this.judgeShown = { kind, at: wallNow, timing };
    }

    get done() {
      return this.judgedCount >= this.total;
    }
  }

  /* ---------- 게임 ---------- */
  class Game {
    // song: RT.songs 의 곡, buffer: 음원 곡이면 미리 풀어 둔 AudioBuffer
    constructor({ players, difficulty, song, buffer, onHome }) {
      this.playerCount = players;
      this.difficulty = difficulty;
      this.onHome = onHome;
      this.song = song || RT.songs[0];
      this.buffer = buffer || null;
      this.cfg = RT.DIFFICULTY[difficulty];
      this.el = document.getElementById('game');
      this.canvas = document.getElementById('game-canvas');
      this.ctx2d = this.canvas.getContext('2d');
      this.pauseEl = document.getElementById('pause-menu');
      this.resultEl = document.getElementById('result');
      this.state = 'idle';
      this.raf = 0;
      this.pointers = new Map();
      this.reducedMotion = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.auto = /[?&]auto=1/.test(root.location.search); // 시연용 자동 연주

      // 배경 먹 산수화(붉은 해가 있는 그림): 다 불러오면 배경을 다시 그린다.
      // 상은 '범 내려온 밤': 같은 산수화를 핏빛 밤하늘의 먹 산으로 쓰고, 금빛 범(호랑이 얼굴 그림)을 띄운다.
      this.hard = difficulty === '상';
      const art = this.hard ? [SANSU, TIGER] : [SANSU];
      if (!SANSU.src) SANSU.src = 'img/art/sansu.jpg';
      if (this.hard && !TIGER.src) TIGER.src = 'img/art/tiger-face.jpg';
      for (const img of art) {
        if (!img.complete) img.addEventListener('load', () => { if (this.state !== 'idle' && this.W) this.paintLayers(); }, { once: true });
      }
      // 한글 웹글꼴은 글자 묶음별로 나눠 받으므로, 캔버스에 쓸 글자를 미리 불러 둔다.
      if (document.fonts && document.fonts.load) {
        const words = '얼쑤!좋다잘한다어이쿠빠름느림삑준비하나둘셋넷연속얼씨구좋구나지화자명창이로다절씨구樂휴쉼난이도PLAYER0123456789';
        document.fonts.load(`40px 'Nanum Brush Script'`, words).catch(() => {});
        document.fonts.load(`40px 'Song Myung'`, words + this.song.title + this.song.subtitle).catch(() => {});
      }

      this.onKeyDown = this.onKeyDown.bind(this);
      this.onKeyUp = this.onKeyUp.bind(this);
      this.onResize = this.onResize.bind(this);
      this.onVisibility = this.onVisibility.bind(this);
      this.onPointerDown = this.onPointerDown.bind(this);
      this.onPointerUp = this.onPointerUp.bind(this);
      this.onArduino = this.onArduino.bind(this);
      this.offArduino = null;
      this.frame = this.frame.bind(this);
    }

    start() {
      const audio = RT.audio;
      audio.ensure();
      audio.loadHits(RT.settings.hitKit.flat()); // 고른 타격음을 카운트다운 동안 준비한다
      const chart = this.song.buildChart(this.difficulty);
      this.lastNoteTime = chart.length ? chart[chart.length - 1].time : 0;
      this.endTime = Math.min(this.song.length, this.lastNoteTime + 2.8);
      this.players = [];
      LANE_SPLIT[this.playerCount].forEach(([base, count], i) => this.players.push(new Player(i, chart, this.cfg, base, count)));

      // 박 네 번으로 시작을 알린다 (하나·둘·셋·넷 다음이 곡의 첫 박)
      const beat = this.song.beat;
      const first = this.song.firstBeat || 0;
      const events = this.song.buildEvents();
      for (let i = 4; i >= 1; i--) events.push({ time: first - i * beat, inst: 'pak', vel: i === 4 ? 1 : 0.8 });
      events.sort((a, b) => a.time - b.time);
      const file = this.song.audio ? { buffer: this.buffer, skip: this.song.audioDelay } : null;
      if (file && !file.buffer) throw new Error('음원을 아직 불러오지 못했습니다.');
      audio.start(events, Math.max(0.8, 4 * beat + 0.7 - first), file);

      this.el.hidden = false;
      this.pauseEl.hidden = true;
      this.resultEl.hidden = true;
      document.body.classList.add('playing');
      this.onResize();
      root.addEventListener('keydown', this.onKeyDown);
      root.addEventListener('keyup', this.onKeyUp);
      root.addEventListener('resize', this.onResize);
      document.addEventListener('visibilitychange', this.onVisibility);
      root.addEventListener('blur', this.onVisibility);
      this.canvas.addEventListener('pointerdown', this.onPointerDown);
      root.addEventListener('pointerup', this.onPointerUp);
      root.addEventListener('pointercancel', this.onPointerUp);
      if (RT.arduino) this.offArduino = RT.arduino.on(this.onArduino); // 아두이노 패드 타격도 키처럼 받는다
      this.state = 'playing';
      this.raf = requestAnimationFrame(this.frame);
      this.canvas.focus({ preventScroll: true });
    }

    destroy() {
      RT.audio.stop();
      cancelAnimationFrame(this.raf);
      this.state = 'idle';
      root.removeEventListener('keydown', this.onKeyDown);
      root.removeEventListener('keyup', this.onKeyUp);
      root.removeEventListener('resize', this.onResize);
      document.removeEventListener('visibilitychange', this.onVisibility);
      root.removeEventListener('blur', this.onVisibility);
      this.canvas.removeEventListener('pointerdown', this.onPointerDown);
      root.removeEventListener('pointerup', this.onPointerUp);
      root.removeEventListener('pointercancel', this.onPointerUp);
      if (this.offArduino) { this.offArduino(); this.offArduino = null; }
      this.pauseEl.hidden = true;
      this.resultEl.hidden = true;
    }

    /* ----- 입력 ----- */

    lookup(code) {
      const maps = KEYMAPS[this.playerCount];
      for (let p = 0; p < maps.length; p++) {
        for (let lane = 0; lane < maps[p].length; lane++) if (maps[p][lane].includes(code)) return [p, lane];
      }
      return null;
    }

    onKeyDown(e) {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        e.preventDefault();
        if (this.state === 'playing') this.pause();
        else if (this.state === 'paused' && e.code === 'Escape') this.resume();
        return;
      }
      if (this.state === 'finished' && e.code === 'KeyR') { e.preventDefault(); this.restart(); return; }
      const hit = this.lookup(e.code);
      if (!hit) return;
      e.preventDefault();
      if (e.repeat) return;
      if (this.state === 'paused' || this.state === 'finished') { this.navInput(this.players[hit[0]].base + hit[1]); return; }
      if (this.state !== 'playing') return;
      this.press(hit[0], hit[1], e.timeStamp);
    }

    onKeyUp(e) {
      const hit = this.lookup(e.code);
      if (hit && this.players) this.players[hit[0]].pressed[hit[1]] = 0;
    }

    press(p, lane, stamp) {
      const player = this.players[p];
      if (!player) return;
      const wall = performance.now();
      player.pressed[lane] = wall;
      const t = RT.audio.songTime(stamp && stamp > 0 ? stamp : wall);
      const kind = player.press(lane, t, wall);
      if (kind) {
        RT.audio.hit(kind, player.base + lane);
      } else {
        player.whiff(lane, wall);
        RT.audio.miss(player.base + lane);
      }
    }

    onPointerDown(e) {
      if (this.state !== 'playing') return;
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      this.fields.forEach((f, p) => {
        if (x >= f.x && x < f.x + f.w) {
          const lane = Math.min(this.players[p].count - 1, Math.floor((x - f.x) / f.laneW));
          this.pointers.set(e.pointerId, [p, lane]);
          this.press(p, lane, e.timeStamp);
        }
      });
      e.preventDefault();
    }

    onPointerUp(e) {
      const hit = this.pointers.get(e.pointerId);
      if (hit && this.players) this.players[hit[0]].pressed[hit[1]] = 0;
      this.pointers.delete(e.pointerId);
    }

    // 아두이노(js/arduino.js)가 보낸 줄: HIT n / UP n. n 1~4 = 북 4개(5~8 도 같은 자리로 받는다).
    // 2인은 우노 하나의 북 4개를 나눠 쓴다: 1·2 번 북 = 1P(D F), 3·4 번 북 = 2P(J K).
    onArduino(ev) {
      if (ev.type !== 'hit' && ev.type !== 'up') return;
      const n = ev.lane;
      if (!(n >= 1 && n <= 8)) return;
      const g = (n - 1) % 4; // 북 번호(0~3). 2인: 1·2 번 북 = 1P, 3·4 번 북 = 2P
      const p = this.playerCount === 2 && g >= 2 ? 1 : 0;
      const lane = this.players && this.players[p] ? g - this.players[p].base : g;
      if (ev.type === 'up') {
        if (this.players && this.players[p]) this.players[p].pressed[lane] = 0;
        return;
      }
      if (this.state === 'paused' || this.state === 'finished') { this.navInput(g); return; }
      if (this.state !== 'playing') return;
      this.press(p, lane, ev.t); // ev.t: 줄을 받은 순간(performance.now) — 키 입력의 timeStamp 와 같은 시계
    }

    onVisibility() {
      // 다른 탭·창으로 가면 자동으로 멈춘다.
      if ((document.hidden || !document.hasFocus()) && this.state === 'playing') this.pause();
    }

    /* ----- 일시정지·결과 ----- */

    pause() {
      if (this.state !== 'playing') return;
      this.state = 'paused';
      RT.audio.pause();
      for (const pl of this.players) pl.pressed = [0, 0, 0, 0];
      this.renderPauseMenu();
      this.pauseEl.hidden = false;
      this.openNav(this.pauseEl);
    }

    resume() {
      if (this.state !== 'paused') return;
      this.pauseEl.hidden = true;
      this.state = 'playing';
      RT.audio.resume();
      this.canvas.focus({ preventScroll: true });
    }

    restart() {
      const opts = { players: this.playerCount, difficulty: this.difficulty, song: this.song, buffer: this.buffer, onHome: this.onHome };
      this.destroy();
      RT.currentGame = new Game(opts);
      RT.currentGame.start();
    }

    home() {
      this.destroy();
      this.el.hidden = true;
      document.body.classList.remove('playing');
      if (this.onHome) this.onHome();
    }

    renderPauseMenu() {
      const s = RT.settings;
      this.pauseEl.innerHTML = `
        <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="pause-title">
          <span class="eyebrow">쉼 · 休</span>
          <h2 id="pause-title">잠시 쉬어 가기</h2>
          <div class="menu-buttons">
            <button class="start" data-act="resume" type="button">계속하기 <span>▶</span></button>
            <button class="ghost" data-act="restart" type="button">처음부터 다시</button>
            <button class="ghost" data-act="home" type="button">시작 화면으로</button>
          </div>
          <div class="settings">
            <div class="setting-row">
              <span>판정 보정 <small>'느림'이 자주 나오면 −, '빠름'이 자주 나오면 +</small></span>
              <span class="stepper">
                <button type="button" data-act="off-" aria-label="판정 보정 줄이기">−</button>
                <output id="offset-value">${s.offset > 0 ? '+' : ''}${s.offset}ms</output>
                <button type="button" data-act="off+" aria-label="판정 보정 늘리기">+</button>
              </span>
            </div>
            <label class="setting-row"><span>타격음 <small>북·장구 소리, 빗나가면 삑사리</small></span><input type="checkbox" data-act="hitsound" ${s.hitSound ? 'checked' : ''}></label>
          </div>
          <p class="hint drum-hint">${RT.drumNavHint(this.playerCount)}</p>
          <p class="hint">Esc 키로 계속하기</p>
        </div>`;
      this.pauseEl.querySelectorAll('[data-act]').forEach((el) => {
        const act = el.dataset.act;
        const handler = () => {
          if (act === 'resume') this.resume();
          else if (act === 'restart') this.restart();
          else if (act === 'home') this.home();
          else if (act === 'off-' || act === 'off+') {
            s.offset = Math.max(-200, Math.min(200, s.offset + (act === 'off+' ? 10 : -10)));
            this.pauseEl.querySelector('#offset-value').textContent = `${s.offset > 0 ? '+' : ''}${s.offset}ms`;
            saveSettings();
          } else if (act === 'hitsound') {
            s.hitSound = el.checked;
            saveSettings();
          }
        };
        el.addEventListener(el.type === 'checkbox' ? 'change' : 'click', handler);
      });
    }

    finish() {
      this.state = 'finished';
      RT.audio.stop();
      if (RT.recordScore) {
        this.players.forEach((pl) => RT.recordScore({
          song: this.song.title,
          difficulty: this.difficulty,
          player: this.playerCount === 2 ? `${pl.index + 1}P` : 'PLAYER',
          players: this.playerCount,
          score: pl.score,
          accuracy: pl.accuracy,
        }));
      }
      const cards = this.players.map((pl) => {
        const acc = pl.accuracy;
        const rank = rankOf(pl.score);
        const full = pl.counts.miss === 0 && pl.total > 0;
        const label = this.playerCount === 2 ? `${pl.index + 1}P` : 'PLAYER';
        return `
          <article class="result-card" style="--accent:${PLAYER_INK[pl.index]}">
            <div class="result-head"><span class="tag">${label}</span>${full ? '<span class="badge">완창! 풀콤보</span>' : ''}</div>
            <div class="rank"><b>${rank.letter}</b><span>${rank.name}</span></div>
            <div class="score">${pl.score.toLocaleString('ko-KR')}</div>
            <dl>
              <div><dt>정확도</dt><dd>${(acc * 100).toFixed(1)}%</dd></div>
              <div><dt>최대 연속</dt><dd>${pl.maxCombo}</dd></div>
              <div><dt style="color:${JUDGE.perfect.ink}">얼쑤</dt><dd>${pl.counts.perfect}</dd></div>
              <div><dt style="color:${JUDGE.great.ink}">좋다</dt><dd>${pl.counts.great}</dd></div>
              <div><dt style="color:${JUDGE.good.ink}">잘한다</dt><dd>${pl.counts.good}</dd></div>
              <div><dt>어이쿠</dt><dd>${pl.counts.miss}</dd></div>
            </dl>
          </article>`;
      });
      let headline = '한 판 잘 놀았다!';
      if (this.playerCount === 2) {
        const [a, b] = this.players;
        headline = a.score === b.score ? '무승부! 둘 다 명콤비' : `${a.score > b.score ? 1 : 2}P 승리!`;
      }
      this.resultEl.innerHTML = `
        <div class="sheet wide" role="dialog" aria-modal="true" aria-labelledby="result-title">
          <span class="seal" aria-hidden="true">樂</span>
          <span class="eyebrow">판 결과 · ${this.song.title} · 난이도 ${this.difficulty}</span>
          <h2 id="result-title">${headline}</h2>
          <div class="result-cards">${cards.join('')}</div>
          <div class="menu-buttons row">
            <button class="start" data-act="restart" type="button">다시 하기 <span>↻</span></button>
            <button class="ghost" data-act="home" type="button">시작 화면으로</button>
          </div>
          <p class="hint drum-hint">${RT.drumNavHint(this.playerCount)}</p>
          <p class="hint">R 키로 다시 하기</p>
        </div>`;
      this.resultEl.querySelector('[data-act="restart"]').addEventListener('click', () => this.restart());
      this.resultEl.querySelector('[data-act="home"]').addEventListener('click', () => this.home());
      this.resultEl.hidden = false;
      this.openNav(this.resultEl);
      // 결과 위에 명예의 전당(최고 플레이어 5명)을 띄운다 — js/account.js
      if (RT.onGameFinished) {
        RT.onGameFinished(this.players.map((pl) => ({
          label: this.playerCount === 2 ? `${pl.index + 1}P` : 'PLAYER',
          song: this.song.title, difficulty: this.difficulty, players: this.playerCount,
          score: pl.score, accuracy: pl.accuracy,
        })));
      }
    }

    /* ----- 북(레인)으로 메뉴 고르기 (일시정지·결과 화면) ----- */

    // 메뉴가 열리면 첫 버튼에 표시. 열린 직후 0.8초는 북 입력을 받지 않는다(곡 끝에 치던 북이 바로 눌리지 않게).
    openNav(box) {
      this.navBox = box;
      this.navIndex = 0;
      this.navOpenedAt = performance.now();
      this.showNav();
    }

    navButtons() {
      return this.navBox ? [...this.navBox.querySelectorAll('.menu-buttons button')] : [];
    }

    showNav() {
      const list = this.navButtons();
      list.forEach((b, i) => b.classList.toggle('nav-focus', i === this.navIndex));
      if (list[this.navIndex]) list[this.navIndex].focus({ preventScroll: true });
    }

    // lane 0 위 · 1 아래 · 2 다음 · 3 선택
    navInput(lane) {
      // 명예의 전당 창이 떠 있으면 북 입력은 그 창이 받는다(K = 닫기)
      if (document.body.classList.contains('in-account')) { if (RT.account) RT.account.navInput(lane); return; }
      if (performance.now() - this.navOpenedAt < 800) return;
      const list = this.navButtons();
      if (!list.length) return;
      if (lane === 3) { list[this.navIndex].click(); return; }
      const step = lane === 0 ? -1 : 1;
      this.navIndex = (this.navIndex + step + list.length) % list.length;
      this.showNav();
    }

    /* ----- 화면 배치 ----- */

    onResize() {
      const dpr = Math.min(2, root.devicePixelRatio || 1);
      const W = this.el.clientWidth || root.innerWidth;
      const H = this.el.clientHeight || root.innerHeight;
      this.W = W;
      this.H = H;
      this.canvas.width = Math.round(W * dpr);
      this.canvas.height = Math.round(H * dpr);
      this.canvas.style.width = W + 'px';
      this.canvas.style.height = H + 'px';
      this.ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0);

      const n = this.playerCount;
      this.top = 74;
      this.hitY = H - Math.max(110, H * 0.17);
      this.fields = [];
      if (n === 1) {
        const fw = Math.min(440, W - 32);
        this.fields.push({ x: (W - fw) / 2, w: fw, laneW: fw / 4 });
      } else {
        // 2인: 왼쪽 절반 = 1P(D F), 오른쪽 절반 = 2P(J K). 판마다 레인 2개.
        const half = W / 2;
        const fw = Math.min(300, half - 40);
        for (let i = 0; i < 2; i++) this.fields.push({ x: half * i + (half - fw) / 2, w: fw, laneW: fw / 2 });
      }
      this.dpr = dpr;
      this.paintLayers();
    }

    // 창 크기가 바뀌거나 그림을 다 불러오면 바뀌지 않는 배경 층을 다시 그린다.
    paintLayers() {
      const { W, H, dpr } = this;
      this.horizon = H * 0.8;
      this.art = artLayout(W, this.horizon);
      if (this.hard) {
        this.bg = this.paintNightSky(W, H, dpr);
        this.front = this.paintChrome(layer(W, H, dpr), W, H);
      } else {
        this.bg = this.paintBackground(W, H, dpr);
        this.front = null;
      }
    }

    // 바깥 금박 이중 테두리(로비와 같은 틀), 머리띠 아래 단청 띠, 청사초롱 (판 뒤에 숨는 자리는 건너뛴다)
    paintChrome(c, W, H) {
      const g = c.getContext('2d');
      g.strokeStyle = '#c4a65f';
      g.lineWidth = 1;
      g.strokeRect(10.5, 64.5, W - 21, H - 75);
      g.strokeStyle = '#c4a65f66';
      g.strokeRect(15.5, 69.5, W - 31, H - 85);
      drawDancheong(g, 0, 52, W, 8);
      const used = this.fields || [];
      const lr = Math.max(15, Math.min(24, W * 0.016));
      for (const fx of [0.05, 0.13, 0.21, 0.79, 0.87, 0.95]) {
        const x = W * fx;
        if (used.some((f) => x > f.x - 40 && x < f.x + f.w + 40)) continue;
        drawChosaLantern(g, x, 60, 96 + Math.sin(fx * 9) * 14, lr);
      }
      return c;
    }

    // 전통 배경: 일월오봉도처럼 한지 위 먹 산수화, 붉은 해와 흰 달, 청사초롱 (창 크기가 바뀔 때만 다시 그린다)
    // 맨 아래 물결은 장단에 맞춰 출렁이므로 매 프레임 drawFloor 에서 그린다.
    paintBackground(W, H, dpr) {
      const c = layer(W, H, dpr);
      const g = c.getContext('2d');
      const horizon = this.horizon;
      // 한지 바탕
      const paper = g.createLinearGradient(0, 0, 0, H);
      paper.addColorStop(0, '#f7efdf');
      paper.addColorStop(0.7, '#efe1c6');
      paper.addColorStop(1, '#e4d2b0');
      g.fillStyle = paper;
      g.fillRect(0, 0, W, H);
      // 한지 닥섬유 결
      let seed = 11;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      g.strokeStyle = '#a5845a';
      g.lineWidth = 0.7;
      for (let i = 0; i < 260; i++) {
        g.globalAlpha = 0.04 + rnd() * 0.07;
        const x = rnd() * W;
        const y = rnd() * H;
        const a = rnd() * Math.PI;
        const l = 6 + rnd() * 22;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + 3, y + Math.sin(a) * l * 0.5 - 3, x + Math.cos(a) * l, y + Math.sin(a) * l);
        g.stroke();
      }
      g.globalAlpha = 1;
      // 먹 산수화 (그림 안에 붉은 해가 있다). 그림 바탕이 한지색이라 multiply 로 겹친다.
      if (this.art) {
        const { ix, iy, iw, ih } = this.art;
        g.save();
        g.globalCompositeOperation = 'multiply';
        g.globalAlpha = 0.92;
        g.drawImage(SANSU, ix, iy, iw, ih);
        g.restore();
        // 흰 달: 일월오봉도처럼 해(그림 x 75%, y 23%)의 맞은편에 같은 높이로 띄운다.
        drawMoon(g, W - (ix + iw * 0.75), iy + ih * 0.234, ih * 0.078);
      } else {
        // 그림을 못 불러오면 해와 달, 먹 봉우리를 직접 그린다
        const mr = Math.max(28, Math.min(W, H) * 0.06);
        g.fillStyle = '#c4604f';
        g.beginPath();
        g.arc(W * 0.75, H * 0.26, mr, 0, Math.PI * 2);
        g.fill();
        drawMoon(g, W * 0.25, H * 0.26, mr);
        for (let layer = 0; layer < 2; layer++) {
          g.fillStyle = layer ? '#3a3632aa' : '#8a857f66';
          g.beginPath();
          g.moveTo(0, horizon);
          const peaks = layer ? 6 : 9;
          for (let i = 0; i <= peaks; i++) {
            const x = (i / peaks) * W;
            const y = horizon - H * (layer ? 0.2 : 0.32) * (0.55 + 0.45 * Math.abs(Math.sin(i * 2.3 + layer)));
            g.quadraticCurveTo(x - W / peaks / 2, y + H * 0.12, x, y);
          }
          g.lineTo(W, horizon);
          g.fill();
        }
      }
      return this.paintChrome(c, W, H);
    }

    // 상 '범 내려온 밤': 핏빛으로 물든 밤하늘과 별 (창 크기가 바뀔 때만 다시 그린다)
    paintNightSky(W, H, dpr) {
      const c = layer(W, H, dpr);
      const g = c.getContext('2d');
      const hz = this.horizon;
      const sky = g.createLinearGradient(0, 0, 0, hz);
      sky.addColorStop(0, '#040309');
      sky.addColorStop(0.45, '#12070f');
      sky.addColorStop(0.8, '#3d0c12');
      sky.addColorStop(1, '#7a1d12');
      g.fillStyle = sky;
      g.fillRect(0, 0, W, hz);
      g.fillStyle = '#0a0710';
      g.fillRect(0, hz, W, H - hz);
      let seed = 23;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      g.fillStyle = '#fff3d6';
      for (let i = 0; i < 140; i++) {
        g.globalAlpha = 0.15 + rnd() * 0.6;
        const s = rnd() < 0.12 ? 1.8 : 1;
        g.fillRect(rnd() * W, 60 + rnd() * hz * 0.55, s, s);
      }
      // 핏빛 띠구름
      g.globalAlpha = 1;
      for (let i = 0; i < 7; i++) {
        const y = hz * (0.42 + rnd() * 0.45);
        const cw = W * (0.25 + rnd() * 0.4);
        const cx = rnd() * W;
        const cloud = g.createRadialGradient(cx, y, 0, cx, y, cw / 2);
        cloud.addColorStop(0, '#9b2a1c33');
        cloud.addColorStop(1, '#9b2a1c00');
        g.save();
        g.translate(cx, y);
        g.scale(1, 0.12);
        g.translate(-cx, -y);
        g.fillStyle = cloud;
        g.fillRect(cx - cw / 2, y - cw / 2, cw, cw);
        g.restore();
      }
      return c;
    }

    // 상: 붉은 보름달·돌아가는 팔괘 고리·금빛 범·먹 산·박마다 퍼지는 금빛 고리·불티와 화염 (매 프레임)
    drawNight(g, now, wall) {
      const W = this.W;
      const H = this.H;
      const pulse = this.pulse || 0;
      const calm = this.reducedMotion;
      const beat = this.song.beat;
      const sinceFirst = now - (this.song.firstBeat || 0);
      const beatNo = Math.floor(sinceFirst / beat);
      const phase = this.song.beatPhase(now);
      const heat = Math.min(1, Math.max(0, ...this.players.map((pl) => pl.combo)) / 60); // 연속이 쌓일수록 불길이 세진다
      g.drawImage(this.bg, 0, 0, W, H);

      // 달: 산수화의 붉은 해 자리(그림 x 75%, y 23%)에 띄워 먹 산 뒤로 숨긴다
      const a = this.art;
      const mx = a ? a.ix + a.iw * 0.75 : W * 0.75;
      const my = a ? a.iy + a.ih * 0.234 : H * 0.28;
      const mr = a ? a.ih * 0.115 : Math.min(W, H) * 0.08;
      g.save();
      const halo = g.createRadialGradient(mx, my, mr * 0.6, mx, my, mr * (4.2 + pulse));
      halo.addColorStop(0, hexA('#ff7a3d', 0.45 + pulse * 0.3));
      halo.addColorStop(0.35, hexA('#c2311f', 0.18 + pulse * 0.12));
      halo.addColorStop(1, '#c2311f00');
      g.fillStyle = halo;
      g.fillRect(mx - mr * 5.5, my - mr * 5.5, mr * 11, mr * 11);
      const moon = g.createRadialGradient(mx - mr * 0.3, my - mr * 0.3, mr * 0.1, mx, my, mr);
      moon.addColorStop(0, '#ffe7b0');
      moon.addColorStop(0.55, '#f0a04a');
      moon.addColorStop(1, '#b8341f');
      g.fillStyle = moon;
      g.beginPath();
      g.arc(mx, my, mr * (1 + pulse * 0.03), 0, Math.PI * 2);
      g.fill();
      // 달 안의 삼태극은 거꾸로, 팔괘 고리는 박마다 한 칸씩 '탁' 돌아간다
      const tick = calm ? 0 : (Math.max(0, beatNo) + (sinceFirst >= 0 ? 1 - Math.pow(1 - Math.min(1, phase * 5), 3) : 0)) * (Math.PI / 16);
      g.translate(mx, my);
      g.save();
      g.rotate(-tick * 0.5);
      g.globalAlpha = 0.22;
      drawSamtaegeuk(g, 0, 0, mr * 0.72);
      g.restore();
      g.rotate(tick);
      g.globalAlpha = 0.55 + pulse * 0.4;
      g.globalCompositeOperation = 'lighter';
      const ring = ringSprite(Math.round(mr * 2.35));
      g.drawImage(ring, -ring.R, -ring.R, ring.R * 2, ring.R * 2);
      g.restore();

      // 금빛 범: 달 맞은편 하늘에서 내려다본다. 박마다 눈이 붉게 번뜩인다.
      const tiger = tigerSprite(a ? a.ih * 0.66 : H * 0.5);
      if (tiger) {
        const tw = tiger.cw;
        const th = tiger.ch;
        const tx = W - mx - tw / 2;
        const ty = my - th * 0.42;
        g.save();
        g.globalCompositeOperation = 'screen';
        g.globalAlpha = 0.42 + pulse * 0.35 + heat * 0.2;
        g.drawImage(tiger, tx, ty, tw, th);
        g.globalCompositeOperation = 'lighter';
        for (const ex of [0.355, 0.645]) {
          const er = tw * (0.05 + pulse * 0.03);
          const eye = g.createRadialGradient(tx + tw * ex, ty + th * 0.49, 0, tx + tw * ex, ty + th * 0.49, er);
          eye.addColorStop(0, hexA('#ffd36b', 0.5 + pulse * 0.5));
          eye.addColorStop(0.4, hexA('#ff3a1f', 0.35 + pulse * 0.5));
          eye.addColorStop(1, '#ff3a1f00');
          g.globalAlpha = 1;
          g.fillStyle = eye;
          g.fillRect(tx + tw * ex - er, ty + th * 0.49 - er, er * 2, er * 2);
        }
        g.restore();
      }

      // 먹 산: 한지색 바탕은 그대로 두고 먹만 짙게 (multiply) — 달과 범이 산 뒤로 숨는다
      if (a) {
        g.save();
        g.globalCompositeOperation = 'multiply';
        g.drawImage(SANSU, a.ix, a.iy, a.iw, a.ih);
        g.restore();
      }

      // 마디 첫 박마다 달에서 금빛 고리가 퍼진다
      if (!calm && beatNo >= 0) {
        for (let back = 0; back < 2; back++) {
          const bn = beatNo - back;
          if (bn < 0 || bn % 4 !== 0) continue;
          const age = (sinceFirst - bn * beat) / (beat * 2.5);
          if (age > 1) continue;
          g.save();
          g.globalCompositeOperation = 'lighter';
          g.strokeStyle = hexA('#f3c46a', (1 - age) * 0.7);
          g.lineWidth = 3 * (1 - age) + 0.5;
          g.beginPath();
          g.arc(mx, my, mr * (1.2 + age * 7), 0, Math.PI * 2);
          g.stroke();
          g.restore();
        }
      }

      this.drawFloor(g, Math.max(0, now), pulse);
      this.drawFire(g, now, pulse, heat);
      g.drawImage(this.front, 0, 0, W, H);
    }

    // 불티(위로 날리는 불씨)와 물결 위 화염문 불꽃. 상태 없이 시각으로 위치를 계산한다.
    drawFire(g, now, pulse, heat) {
      const W = this.W;
      const H = this.H;
      const hz = this.horizon;
      const t = this.reducedMotion ? 0 : performance.now() / 1000;
      g.save();
      g.globalCompositeOperation = 'lighter';
      // 화염문: 물결 위로 넘실대는 불꽃 혀
      const n = Math.ceil(W / 46);
      for (let k = 0; k <= n; k++) {
        const x = (k / n) * W;
        const flick = 0.6 + 0.4 * Math.sin(t * 6.3 + k * 1.7) * Math.sin(t * 3.1 + k * 0.9);
        const h = H * (0.035 + 0.05 * heat) * flick * (1 + pulse * 0.8);
        const w = 26 + 10 * Math.sin(k * 2.3);
        const lean = Math.sin(t * 2 + k) * w * 0.35;
        const grad = g.createLinearGradient(0, hz + 6, 0, hz - h);
        grad.addColorStop(0, hexA('#c2311f', 0.55));
        grad.addColorStop(0.6, hexA('#f08a2c', 0.35));
        grad.addColorStop(1, '#ffd36b00');
        g.fillStyle = grad;
        g.beginPath();
        g.moveTo(x - w / 2, hz + 8);
        g.quadraticCurveTo(x - w * 0.45 + lean * 0.3, hz - h * 0.45, x + lean, hz - h);
        g.quadraticCurveTo(x + w * 0.45 + lean * 0.3, hz - h * 0.45, x + w / 2, hz + 8);
        g.fill();
      }
      // 불티
      const count = 36 + Math.round(heat * 60);
      for (let i = 0; i < count; i++) {
        const r1 = fract(Math.sin(i * 12.9898) * 43758.5453);
        const r2 = fract(Math.sin(i * 78.233) * 12345.678);
        const speed = 40 + r2 * 90;
        const rise = (t * speed + r1 * H) % (hz * 0.95);
        const y = hz + 10 - rise;
        const x = r1 * W + Math.sin(t * (0.8 + r2) + i) * 24;
        const life = 1 - rise / (hz * 0.95);
        const s = 1 + r2 * 2.2;
        g.fillStyle = hexA(r2 > 0.6 ? '#ffd36b' : '#ff7a3d', life * (0.55 + pulse * 0.35));
        g.beginPath();
        g.arc(x, y, s, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }

    // 지평선 아래 민화 물결: 줄마다 장단에 맞춰 좌우로 번갈아 출렁인다 (상은 금빛 물마루의 밤바다)
    drawFloor(g, now, pulse) {
      const W = this.W;
      const H = this.H;
      const hz = this.horizon;
      const rows = 5;
      const night = this.hard;
      const fills = night ? ['#2a1420', '#22101c', '#1b0d18', '#150a13', '#0f070e'] : ['#d9e4e1', '#b9ced2', '#95b2c1', '#6f92ad', '#4c6f93'];
      const crest = night ? '#d8a24a' : '#fbf5e6';
      const phase = this.song.beatPhase(now);
      const swing = this.reducedMotion ? 0 : Math.sin(phase * Math.PI * 2);
      g.save();
      for (let k = 0; k < rows; k++) {
        const r = 10 + k * 5; // 앞줄일수록 큰 물결
        const y = hz + ((H - hz) * k) / rows - pulse * 3 * (k + 1) / rows;
        const off = ((k % 2 ? 1 : -1) * swing * r * 0.6) - r * 2;
        g.beginPath();
        g.moveTo(-r * 4, H);
        g.lineTo(-r * 4, y);
        for (let x = off; x < W + r * 2; x += r * 2) g.arc(x + r, y, r, Math.PI, 0);
        g.lineTo(W + r * 4, H);
        g.closePath();
        g.fillStyle = fills[k];
        g.fill();
        g.strokeStyle = crest;
        g.lineWidth = night ? 1.5 : 2;
        g.stroke();
        // 물결 안쪽의 가는 흰 선
        g.strokeStyle = crest + '99';
        g.lineWidth = 1;
        g.beginPath();
        for (let x = off; x < W + r * 2; x += r * 2) {
          g.moveTo(x + r * 1.55, y + r * 0.1);
          g.arc(x + r, y + r * 0.1, r * 0.55, 0, Math.PI, true);
        }
        g.stroke();
      }
      g.restore();
    }

    /* ----- 매 프레임 ----- */

    frame(wall) {
      this.raf = requestAnimationFrame(this.frame);
      const now = RT.audio.songTime(performance.now());
      if (this.state === 'playing') {
        if (this.auto) this.autoPlay(now);
        for (const pl of this.players) pl.update(now, wall);
        if (now >= this.endTime) this.finish();
      }
      this.draw(now, wall);
    }

    autoPlay(now) {
      for (let p = 0; p < this.players.length; p++) {
        const pl = this.players[p];
        for (let lane = 0; lane < pl.count; lane++) {
          pl.advance(lane);
          const n = pl.lanes[lane][pl.head[lane]];
          if (n && now >= n.time) {
            const wall = performance.now();
            const kind = pl.press(lane, n.time + (p === 1 ? 0.04 : 0), wall);
            pl.pressed[lane] = wall;
            setTimeout(() => { pl.pressed[lane] = 0; }, 70);
            RT.audio.hit(kind || 'perfect', pl.base + lane);
          }
        }
      }
    }

    draw(now, wall) {
      const g = this.ctx2d;
      const W = this.W;
      const H = this.H;
      g.clearRect(0, 0, W, H);
      // 박자 빛: 박이 떨어질 때 1 → 금방 0 으로 줄어든다
      const beatPhase = this.song.beatPhase(now);
      this.pulse = now >= (this.song.firstBeat || 0) - 0.05 && this.state === 'playing' && !this.reducedMotion ? Math.exp(-beatPhase * 7) : 0;
      if (this.hard) {
        this.drawNight(g, now, wall);
      } else {
        g.drawImage(this.bg, 0, 0, W, H);
        this.drawFloor(g, Math.max(0, now), this.pulse);
      }
      this.drawTopBar(g, now);
      this.players.forEach((pl, i) => {
        // 타격감: 얼쑤면 판이 아래로 '쿵' 눌리고, 삑사리면 좌우로 흔들린다.
        let dx = 0;
        let dy = 0;
        const sh = pl.shake;
        if (sh && !this.reducedMotion) {
          const age = (wall - sh.at) / 1000;
          if (sh.kind === 'hit' && age < 0.12) dy = 5 * (1 - age / 0.12);
          else if (sh.kind === 'whiff' && age < 0.22) dx = Math.sin(age * 90) * 6 * (1 - age / 0.22);
        }
        g.save();
        g.translate(dx, dy);
        this.drawField(g, pl, this.fields[i], now, wall);
        g.restore();
      });
      this.drawCountdown(g, now);
    }

    drawTopBar(g, now) {
      const W = this.W;
      const sec = this.song.sectionAt(Math.max(0, now));
      // 남청 머리띠와 금박 선
      g.fillStyle = this.hard ? '#0c0910' : NAVY;
      g.fillRect(0, 0, W, 52);
      g.fillStyle = GOLD;
      g.fillRect(0, 47, W, 1);
      g.fillStyle = HANJI;
      g.font = `400 21px ${SERIF}`;
      g.textBaseline = 'middle';
      g.textAlign = 'left';
      g.fillText(`♬ ${this.song.title}`, 18, 25);
      const tw = g.measureText(`♬ ${this.song.title}`).width;
      g.font = `500 11px ${FONT}`;
      g.fillStyle = '#b9c3d6';
      if (W > 520) g.fillText(`${this.song.subtitle} · ${sec.label}`, 30 + tw, 26);
      // 난이도 배지: 금박 테두리 도장
      g.textAlign = 'center';
      g.font = `400 14px ${SERIF}`;
      const bx = W - 104;
      if (this.hard) {
        g.fillStyle = VERMILION;
        g.fillRect(bx - 34, 13, 68, 25);
      }
      g.strokeStyle = this.hard ? '#f6ecd6' : GOLD;
      g.lineWidth = 1;
      g.strokeRect(bx - 34 + (this.hard ? 3 : 0), 13.5 + (this.hard ? 3 : 0), 68 - (this.hard ? 6 : 0), 24 - (this.hard ? 6 : 0));
      g.fillStyle = this.hard ? '#f6ecd6' : '#e8c879';
      g.fillText(`난이도 ${this.difficulty}`, bx, 26);
      // 진행 막대: 금실
      const p = Math.max(0, Math.min(1, now / this.endTime));
      g.fillStyle = '#ffffff14';
      g.fillRect(0, 49, W, 3);
      const bar = g.createLinearGradient(0, 0, W, 0);
      bar.addColorStop(0, '#a9853f');
      bar.addColorStop(1, '#f3d48a');
      g.fillStyle = bar;
      g.fillRect(0, 49, W * p, 3);
    }

    drawField(g, pl, f, now, wall) {
      const { x, w, laneW } = f;
      const top = this.top;
      const hitY = this.hitY;
      const H = this.H;
      const scroll = this.cfg.scroll;
      const noteTop = top + 58; // 점수판·단청 띠 아래에서 노트가 나온다
      const span = hitY - noteTop;
      const fh = H - top - 12;

      // 판 바탕: 먹빛 옻칠 판에 금박 이중 테두리
      const pulse = this.pulse || 0;
      const pc0 = PLAYER_COLORS[pl.index];
      g.save();
      g.shadowColor = '#3b2a1a66';
      g.shadowBlur = 18;
      g.shadowOffsetY = 6;
      const lacquer = g.createLinearGradient(0, top, 0, top + fh);
      lacquer.addColorStop(0, '#241b1c');
      lacquer.addColorStop(1, '#120d0e');
      g.fillStyle = lacquer;
      roundRect(g, x, top, w, fh, 8);
      g.fill();
      g.restore();
      g.lineWidth = 2;
      g.strokeStyle = hexA('#d8b56a', 0.7 + pulse * 0.3);
      if (this.hard) {
        // 상: 연속이 쌓일수록 판 테두리가 불빛으로 달아오른다
        const heat = Math.min(1, pl.combo / 60);
        g.save();
        g.shadowColor = '#ff5a1f';
        g.shadowBlur = 10 + pulse * 14 + heat * 16;
        g.strokeStyle = hexA(mix('#d8b56a', '#ff6a2a', 0.35 + heat * 0.5), 0.8 + pulse * 0.2);
        g.stroke();
        g.restore();
      } else {
        g.stroke();
      }
      g.lineWidth = 1;
      g.strokeStyle = hexA('#d8b56a', 0.3);
      roundRect(g, x + 5, top + 5, w - 10, fh - 10, 5);
      g.stroke();
      // 점수판 아래 단청 띠
      drawDancheong(g, x + 6, top + 47, w - 12, 7);

      // 레인 바탕·구분선과 누를 때 빛
      for (let lane = 0; lane < pl.count; lane++) {
        const lx = x + lane * laneW;
        g.fillStyle = hexA(LANE_COLORS[pl.base + lane], 0.045);
        g.fillRect(lx + 1, noteTop, laneW - 2, H - 18 - noteTop);
        if (lane > 0) {
          g.fillStyle = hexA('#d8b56a', 0.16);
          g.fillRect(lx, noteTop, 1, H - 22 - noteTop);
        }
        const pressed = pl.pressed[lane];
        const flashAge = (wall - pl.flash[lane]) / 1000;
        const glowAlpha = Math.max(pressed ? 0.3 : 0, flashAge < 0.22 ? 0.7 * (1 - flashAge / 0.22) : 0);
        if (glowAlpha > 0) {
          const reach = flashAge < 0.22 ? 0.55 + 0.35 * (1 - flashAge / 0.22) : 0.55;
          const grad = g.createLinearGradient(0, hitY, 0, hitY - span * reach);
          grad.addColorStop(0, hexA(LANE_COLORS[pl.base + lane], glowAlpha));
          grad.addColorStop(1, hexA(LANE_COLORS[pl.base + lane], 0));
          g.fillStyle = grad;
          g.fillRect(lx + 2, hitY - span * reach, laneW - 4, span * reach);
          // 맞힌 순간 레인 가운데로 솟는 금빛 줄기
          if (flashAge < 0.12) {
            const k = 1 - flashAge / 0.12;
            const bw = laneW * 0.3 * k;
            const beam = g.createLinearGradient(0, hitY, 0, hitY - span * 0.8);
            beam.addColorStop(0, hexA('#fff3d0', 0.8 * k));
            beam.addColorStop(1, hexA('#fff3d0', 0));
            g.fillStyle = beam;
            g.fillRect(lx + laneW / 2 - bw / 2, hitY - span * 0.8, bw, span * 0.8);
          }
        }
      }

      // 판정선: 붉은 매듭끈 (박자마다 밝아진다), 양 끝에 매듭과 술
      g.fillStyle = '#7d1f1a';
      g.fillRect(x + 10, hitY - 3.5, w - 20, 7);
      g.fillStyle = hexA('#d8483c', 0.85 + pulse * 0.15);
      g.fillRect(x + 10, hitY - 2.5, w - 20, 4);
      g.fillStyle = hexA('#ffd9a0', 0.35 + pulse * 0.5);
      g.fillRect(x + 10, hitY - 2, w - 20, 1.2);
      for (const kx of [x + 10, x + w - 10]) drawKnot(g, kx, hitY);

      // 받침: 삼태극을 그린 북면 (누르면 쏙 들어갔다 튀어나온다)
      for (let lane = 0; lane < pl.count; lane++) {
        const cx = x + lane * laneW + laneW / 2;
        const pAge = (wall - pl.punch[lane]) / 1000;
        let squash = 1;
        if (!this.reducedMotion && pAge >= 0 && pAge < 0.2) squash = pAge < 0.05 ? 1 - 0.18 * (pAge / 0.05) : 0.82 + 0.18 * (1 - Math.exp(-(pAge - 0.05) * 30)) + 0.08 * Math.sin((pAge - 0.05) * 40) * (1 - pAge / 0.2);
        const r = Math.min(laneW * 0.36, 32) * squash;
        g.drawImage(drumSprite(Math.min(laneW * 0.36, 32)), cx - r - 3, hitY - r - 3, (r + 3) * 2, (r + 3) * 2);
        g.beginPath();
        g.arc(cx, hitY, r + 1, 0, Math.PI * 2);
        g.lineWidth = pl.pressed[lane] ? 3.5 : 2.5;
        g.strokeStyle = hexA(LANE_COLORS[pl.base + lane], pl.pressed[lane] ? 1 : 0.85);
        g.stroke();
        if (pl.pressed[lane]) {
          g.fillStyle = hexA(LANE_COLORS[pl.base + lane], 0.4);
          g.fill();
        }
        // 키 표시
        const label = KEY_LABELS[this.playerCount][pl.index][lane];
        g.font = `900 ${Math.round(Math.min(19, laneW * 0.23))}px ${FONT}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineJoin = 'round';
        g.lineWidth = 4;
        g.strokeStyle = INK;
        g.strokeText(label, cx, hitY + 1);
        g.fillStyle = '#fffaf0';
        g.fillText(label, cx, hitY + 1);
        g.font = `400 12px ${SERIF}`;
        g.fillStyle = hexA(LANE_COLORS[pl.base + lane], 0.85);
        g.fillText(LANE_NAMES[pl.base + lane], cx, hitY + r + 15);
      }

      // 노트: 옻칠 나무 패
      g.save();
      g.beginPath();
      g.rect(x, noteTop, w, H - noteTop);
      g.clip();
      const noteW = laneW * 0.8;
      const noteH = Math.max(15, Math.min(22, laneW * 0.21));
      for (let lane = 0; lane < pl.count; lane++) {
        const arr = pl.lanes[lane];
        while (pl.drawFrom[lane] < arr.length && arr[pl.drawFrom[lane]].time < now - 0.5) pl.drawFrom[lane]++;
        for (let i = pl.drawFrom[lane]; i < arr.length; i++) {
          const n = arr[i];
          const dt = n.time - now;
          if (dt > scroll) break;
          if (n.judged && n.judged !== 'miss') continue;
          const y = hitY - (dt / scroll) * span;
          if (y < noteTop - noteH) continue;
          const nx = x + lane * laneW + (laneW - noteW) / 2;
          g.globalAlpha = n.judged === 'miss' ? Math.max(0, 0.35 + dt) : 1;
          drawNote(g, nx, y - noteH / 2, noteW, noteH, pl.base + lane);
          g.globalAlpha = 1;
        }
      }
      g.restore();

      // 타격 효과: 북소리처럼 퍼지는 빛 원과 고리 (얼쑤는 고리 두 겹)
      const baseR = Math.min(laneW * 0.36, 32);
      pl.bursts = pl.bursts.filter((b) => wall - b.at < 380);
      g.save();
      g.globalCompositeOperation = 'lighter';
      for (const b of pl.bursts) {
        const age = (wall - b.at) / 380;
        const cx = x + b.lane * laneW + laneW / 2;
        const color = b.kind === 'perfect' ? '#f5c84c' : LANE_COLORS[pl.base + b.lane];
        const big = b.kind === 'perfect' ? 1 : b.kind === 'great' ? 0.75 : 0.5;
        if (age < 0.35) {
          const k = 1 - age / 0.35;
          const fr = baseR * (1.1 + 0.6 * big * (1 - k));
          const disc = g.createRadialGradient(cx, hitY, 0, cx, hitY, fr);
          disc.addColorStop(0, hexA('#fff6dc', 0.85 * k * big));
          disc.addColorStop(0.45, hexA(color, 0.55 * k * big));
          disc.addColorStop(1, hexA(color, 0));
          g.fillStyle = disc;
          g.fillRect(cx - fr, hitY - fr, fr * 2, fr * 2);
        }
        const rings = b.kind === 'perfect' ? [0, 0.18] : [0];
        for (const delay of rings) {
          const a = (age - delay) / (1 - delay);
          if (a < 0) continue;
          const ease = 1 - Math.pow(1 - a, 3);
          const r = baseR * (1 + (this.reducedMotion ? 0.25 : 1.3 * big) * ease);
          g.beginPath();
          g.arc(cx, hitY, r, 0, Math.PI * 2);
          g.strokeStyle = hexA(color, (1 - a) * (delay ? 0.6 : 1));
          g.lineWidth = (5 * big + 1) * (1 - a) + 1;
          g.stroke();
        }
      }
      g.restore();
      // 꽃잎: 맞히면 매화 꽃잎과 금박 조각이 흩날린다
      if (!this.reducedMotion) {
        pl.sparks = pl.sparks.filter((sp) => wall - sp.at < sp.life);
        for (const sp of pl.sparks) {
          const tt = (wall - sp.at) / 1000;
          const k = 1 - (wall - sp.at) / sp.life;
          const sx = x + sp.lane * laneW + laneW / 2 + sp.vx * tt;
          const sy = hitY + sp.vy * tt + 900 * tt * tt;
          const s = sp.size * 1.6;
          g.fillStyle = hexA(sp.gold ? '#f5c84c' : (pl.base + sp.lane) % 2 ? '#f4a3b5' : LANE_COLORS[pl.base + sp.lane], k);
          g.beginPath();
          g.ellipse(sx, sy, s * 1.5, s * 0.75, sp.vx * 0.01 + tt * 9, 0, Math.PI * 2);
          g.fill();
        }
      } else {
        pl.sparks.length = 0;
      }

      // 삑사리: 받침 위에 먹붓 X 표시와 '삑!' 글자
      pl.whiffs = pl.whiffs.filter((wf) => wall - wf.at < 420);
      for (const wf of pl.whiffs) {
        const age = (wall - wf.at) / 420;
        const cx = x + wf.lane * laneW + laneW / 2;
        const a = 1 - age;
        g.save();
        g.globalAlpha = a;
        const red = g.createLinearGradient(0, hitY + 20, 0, hitY - span * 0.35);
        red.addColorStop(0, '#b8352b66');
        red.addColorStop(1, '#b8352b00');
        g.fillStyle = red;
        g.fillRect(x + wf.lane * laneW + 2, hitY - span * 0.35, laneW - 4, span * 0.35 + 20);
        const xr = baseR * 0.55 * (this.reducedMotion ? 1 : 1 + 0.25 * Math.max(0, 1 - age * 6));
        g.strokeStyle = '#e2553f';
        g.lineWidth = 5;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(cx - xr, hitY - xr);
        g.lineTo(cx + xr, hitY + xr * 0.9);
        g.moveTo(cx + xr * 0.9, hitY - xr);
        g.lineTo(cx - xr, hitY + xr);
        g.stroke();
        g.font = `400 ${Math.round(Math.min(34, laneW * 0.38))}px ${BRUSH}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineWidth = 5;
        g.lineJoin = 'round';
        g.strokeStyle = INK;
        const ty = hitY - baseR - 18 - (this.reducedMotion ? 0 : age * 22);
        const tilt = this.reducedMotion ? 0 : Math.sin(age * 40) * 0.12 * a;
        g.translate(cx, ty);
        g.rotate(tilt);
        g.strokeText('삑!', 0, 0);
        g.fillStyle = '#ff9a86';
        g.fillText('삑!', 0, 0);
        g.restore();
      }

      // 점수판
      const pc = PLAYER_COLORS[pl.index];
      g.textBaseline = 'middle';
      g.textAlign = 'left';
      g.font = `400 14px ${SERIF}`;
      g.fillStyle = pc;
      g.fillText(this.playerCount === 2 ? `${pl.index + 1}P` : 'PLAYER', x + 16, top + 22);
      g.textAlign = 'right';
      g.font = `800 20px ${FONT}`;
      g.fillStyle = HANJI;
      g.fillText(String(pl.score).padStart(7, '0'), x + w - 16, top + 22);
      // 정확도 막대
      g.fillStyle = '#ffffff12';
      g.fillRect(x + 16, top + 37, w - 32, 3);
      g.fillStyle = pc;
      g.fillRect(x + 16, top + 37, (w - 32) * (pl.judgedCount / Math.max(1, pl.total)) * pl.accuracy, 3);

      // 연속(콤보)
      const midY = noteTop + span * 0.38;
      if (pl.combo >= 3) {
        const cAge = (wall - pl.comboAt) / 1000;
        const cPop = this.reducedMotion || cAge > 0.15 ? 0 : 1 - cAge / 0.15;
        g.save();
        g.textAlign = 'center';
        g.translate(x + w / 2, midY);
        g.scale(1 + 0.22 * cPop, 1 + 0.22 * cPop);
        g.font = `400 ${Math.round(Math.min(72, w * 0.17))}px ${SERIF}`;
        g.fillStyle = hexA(pc, 0.25 + pulse * 0.25 + 0.5 * cPop);
        g.fillText(pl.combo, 0, 0);
        g.restore();
        g.textAlign = 'center';
        g.font = `400 13px ${SERIF}`;
        g.fillStyle = '#f6ecd677';
        g.fillText('연속', x + w / 2, midY + 42);
      }

      // 판정 글자: 붓글씨 추임새, 얼쑤에는 붉은 낙관
      const j = pl.judgeShown;
      if (j && wall - j.at < 520) {
        const age = (wall - j.at) / 520;
        const pop = this.reducedMotion ? 1 : 1 + 0.25 * Math.max(0, 1 - age * 5);
        const info = JUDGE[j.kind];
        g.save();
        g.translate(x + w / 2, hitY - span * 0.24);
        g.scale(pop, pop);
        g.globalAlpha = age < 0.7 ? 1 : 1 - (age - 0.7) / 0.3;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        const size = Math.round(Math.min(62, w * 0.155));
        g.font = `400 ${size}px ${BRUSH}`;
        g.lineJoin = 'round';
        g.lineWidth = 7;
        g.strokeStyle = INK;
        g.strokeText(info.text, 0, 0);
        g.fillStyle = info.color;
        g.fillText(info.text, 0, 0);
        if (j.kind === 'perfect') drawSeal(g, g.measureText(info.text).width / 2 + size * 0.32, -size * 0.12, size * 0.42);
        if (j.timing) {
          g.font = `700 12px ${FONT}`;
          g.fillStyle = j.timing === '빠름' ? '#8fc8ec' : '#f2a58a';
          g.fillText(j.timing, 0, size * 0.55);
        }
        g.restore();
      }

      // 추임새 (연속 기록)
      const m = pl.milestone;
      if (m && wall - m.at < 1100) {
        const age = (wall - m.at) / 1100;
        g.save();
        g.globalAlpha = age < 0.75 ? 1 : 1 - (age - 0.75) / 0.25;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = `400 ${Math.round(Math.min(48, w * 0.12))}px ${BRUSH}`;
        g.lineJoin = 'round';
        g.lineWidth = 6;
        g.strokeStyle = INK;
        const my = midY - 58 - (this.reducedMotion ? 0 : age * 18);
        g.strokeText(m.text, x + w / 2, my);
        g.fillStyle = '#f3d48a';
        g.fillText(m.text, x + w / 2, my);
        g.restore();
      }
    }

    drawCountdown(g, now) {
      const first = this.song.firstBeat || 0;
      const rel = now - first; // 곡의 첫 박 기준
      if (rel >= 0.4 || this.state !== 'playing' && this.state !== 'paused') return;
      const beat = this.song.beat;
      const words = ['하나', '둘', '셋', '넷'];
      let text = '준비';
      if (rel >= -4 * beat) {
        const i = Math.min(3, Math.floor((rel + 4 * beat) / beat));
        text = rel >= 0 ? '얼쑤!' : words[i];
      }
      const cy = this.H * 0.36;
      g.save();
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `400 ${Math.round(Math.min(120, this.W * 0.17))}px ${BRUSH}`;
      g.lineJoin = 'round';
      g.lineWidth = 10;
      g.strokeStyle = INK;
      g.strokeText(text, this.W / 2, cy);
      g.fillStyle = HANJI;
      g.fillText(text, this.W / 2, cy);
      if (rel < -4 * beat + 0.2 || text === '하나') {
        g.font = `600 13px ${FONT}`;
        const keys = KEY_LABELS[this.playerCount].map((k, i) => (this.playerCount === 2 ? `${i + 1}P ` : '') + k.join(' ')).join('   ·   ');
        const msg = `${keys}   (Esc 일시정지)`;
        const mw = g.measureText(msg).width + 32;
        g.fillStyle = hexA(NAVY, 0.88);
        roundRect(g, this.W / 2 - mw / 2, cy + 50, mw, 30, 4);
        g.fill();
        g.strokeStyle = GOLD;
        g.lineWidth = 1;
        g.stroke();
        g.fillStyle = HANJI;
        g.fillText(msg, this.W / 2, cy + 66);
      }
      g.restore();
    }
  }

  /* ---------- 그리기 도구 ---------- */
  const SANSU = new Image(); // 배경 먹 산수화 (Game 이 처음 만들어질 때 불러온다)
  const TIGER = new Image(); // 상 배경의 범 얼굴 먹 그림

  function layer(W, H, dpr) {
    const c = document.createElement('canvas');
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
    return c;
  }

  // 산수화 자리: 위쪽 붉은 해가 머리띠에 가리지 않도록 내리고, 산자락은 물결 뒤로 숨긴다.
  function artLayout(W, horizon) {
    if (!SANSU.complete || !SANSU.naturalWidth) return null;
    const k = Math.max(W / SANSU.naturalWidth, (horizon * 0.95) / SANSU.naturalHeight);
    const iw = SANSU.naturalWidth * k;
    const ih = SANSU.naturalHeight * k;
    return { ix: (W - iw) / 2, iy: Math.max(horizon + ih * 0.04 - ih, 40), iw, ih };
  }

  function fract(v) {
    return v - Math.floor(v);
  }

  // 팔괘 고리: 금빛 두 겹 원 사이에 건·태·리·진·손·감·간·곤 여덟 괘와 눈금
  function ringSprite(R) {
    const pad = 4;
    const c = cached(`ring|${R}`, (R + pad) * 2, (R + pad) * 2, (g) => {
      g.translate(R + pad, R + pad);
      g.strokeStyle = '#e8c56f';
      g.fillStyle = '#e8c56f';
      g.lineWidth = 2;
      for (const r of [R, R * 0.74]) {
        g.beginPath();
        g.arc(0, 0, r, 0, Math.PI * 2);
        g.stroke();
      }
      g.lineWidth = 1;
      g.beginPath();
      g.arc(0, 0, R * 0.95, 0, Math.PI * 2);
      g.stroke();
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        const l = i % 8 === 0 ? 0.06 : 0.03;
        g.beginPath();
        g.moveTo(Math.cos(a) * R * 0.95, Math.sin(a) * R * 0.95);
        g.lineTo(Math.cos(a) * R * (0.95 - l), Math.sin(a) * R * (0.95 - l));
        g.stroke();
      }
      const bw = R * 0.16;
      const bh = R * 0.025;
      for (let i = 0; i < 8; i++) {
        g.save();
        g.rotate((i / 8) * Math.PI * 2 + Math.PI / 8);
        g.translate(0, -R * 0.83);
        for (let line = 0; line < 3; line++) {
          const y = (line - 1) * bh * 2.2;
          if ((7 - i) & (1 << line)) {
            g.fillRect(-bw / 2, y - bh / 2, bw, bh);
          } else {
            g.fillRect(-bw / 2, y - bh / 2, bw * 0.42, bh);
            g.fillRect(bw * 0.08, y - bh / 2, bw * 0.42, bh);
          }
        }
        g.restore();
      }
    });
    c.R = R + pad;
    return c;
  }

  // 범 얼굴 먹 그림을 뒤집어(먹 → 빛) 금빛으로 물들인다. 검은 바탕은 screen 으로 겹치면 사라진다.
  const canFilter = typeof CanvasRenderingContext2D !== 'undefined' && 'filter' in CanvasRenderingContext2D.prototype;
  function tigerSprite(h) {
    if (!canFilter || !TIGER.complete || !TIGER.naturalWidth) return null;
    const ch = Math.round(h);
    const cw = Math.round((h * TIGER.naturalWidth) / TIGER.naturalHeight);
    const c = cached(`tiger|${ch}`, cw, ch, (g) => {
      g.filter = 'invert(1) contrast(1.4)';
      g.drawImage(TIGER, 0, 0, cw, ch);
      g.filter = 'none';
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = '#f6c46a';
      g.fillRect(0, 0, cw, ch);
    });
    c.cw = cw;
    c.ch = ch;
    return c;
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  // 단청 띠: 녹·청·적·황·백 칸을 되풀이하고, 칸마다 작은 꽃점을 찍는다.
  function drawDancheong(g, x, y, w, h) {
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    const unit = h * 2.2;
    let i = 0;
    for (let px = x; px < x + w; px += unit, i++) {
      g.fillStyle = DANCHEONG[i % 5];
      g.fillRect(px, y, unit + 0.5, h);
      g.fillStyle = i % 5 === 4 ? VERMILION : '#f3ead6';
      g.beginPath();
      g.arc(px + unit / 2, y + h / 2, h * 0.22, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#00000055';
    g.fillRect(x, y + h - 1, w, 1);
    g.fillStyle = '#ffffff44';
    g.fillRect(x, y, w, 1);
    g.restore();
  }

  // 청사초롱: 붉은 몸통 위아래에 푸른 단, 금빛 살과 붉은 술
  function drawChosaLantern(g, x, top, y, r) {
    g.save();
    g.strokeStyle = '#5b4632';
    g.lineWidth = 1.2;
    g.beginPath();
    g.moveTo(x, top);
    g.lineTo(x, y - r * 1.45);
    g.stroke();
    const glow = g.createRadialGradient(x, y, 0, x, y, r * 3);
    glow.addColorStop(0, '#ffcf8a55');
    glow.addColorStop(1, '#ffcf8a00');
    g.fillStyle = glow;
    g.fillRect(x - r * 3, y - r * 3, r * 6, r * 6);
    const w = r * 1.7;
    const h = r * 2.5;
    g.fillStyle = '#3b2a1e';
    g.fillRect(x - w * 0.42, y - h / 2 - 4, w * 0.84, 4);
    g.fillRect(x - w * 0.42, y + h / 2, w * 0.84, 4);
    roundRect(g, x - w / 2, y - h / 2, w, h, r * 0.45);
    g.save();
    g.clip();
    g.fillStyle = '#c8372d';
    g.fillRect(x - w / 2, y - h / 2, w, h);
    g.fillStyle = '#25508f';
    g.fillRect(x - w / 2, y - h / 2, w, h * 0.2);
    g.fillRect(x - w / 2, y + h / 2 - h * 0.2, w, h * 0.2);
    const shine = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
    shine.addColorStop(0, '#00000033');
    shine.addColorStop(0.4, '#ffe2a855');
    shine.addColorStop(1, '#00000044');
    g.fillStyle = shine;
    g.fillRect(x - w / 2, y - h / 2, w, h);
    g.strokeStyle = '#e8c56f88';
    g.lineWidth = 1;
    for (const k of [-0.25, 0, 0.25]) {
      g.beginPath();
      g.moveTo(x + w * k, y - h / 2);
      g.quadraticCurveTo(x + w * k * 1.25, y, x + w * k, y + h / 2);
      g.stroke();
    }
    g.restore();
    g.strokeStyle = '#3b2a1e';
    g.lineWidth = 1.2;
    g.stroke();
    // 술
    g.strokeStyle = '#b8352b';
    g.lineWidth = 1.5;
    for (let k = -2; k <= 2; k++) {
      g.beginPath();
      g.moveTo(x + k * 1.6, y + h / 2 + 4);
      g.lineTo(x + k * 2.2, y + h / 2 + 4 + r * 1.1);
      g.stroke();
    }
    g.restore();
  }

  function drawMoon(g, x, y, r) {
    g.save();
    g.fillStyle = '#fffdf6';
    g.shadowColor = '#c9b98a';
    g.shadowBlur = 24;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.strokeStyle = '#b9a77a88';
    g.lineWidth = 1.5;
    g.stroke();
  }

  // 판정선 끝의 매듭: 금빛 마름모와 짧은 술
  function drawKnot(g, x, y) {
    g.save();
    g.translate(x, y);
    g.fillStyle = '#e0bf6e';
    g.strokeStyle = '#7d1f1a';
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, -7);
    g.lineTo(7, 0);
    g.lineTo(0, 7);
    g.lineTo(-7, 0);
    g.closePath();
    g.fill();
    g.stroke();
    g.strokeStyle = '#c8372d';
    g.lineWidth = 1.4;
    for (const k of [-2, 0, 2]) {
      g.beginPath();
      g.moveTo(k, 7);
      g.lineTo(k * 1.4, 18);
      g.stroke();
    }
    g.restore();
  }

  // 붉은 낙관(도장)
  function drawSeal(g, x, y, s) {
    g.save();
    g.translate(x, y);
    g.rotate(-0.12);
    g.fillStyle = VERMILION;
    roundRect(g, -s / 2, -s / 2, s, s, s * 0.12);
    g.fill();
    g.strokeStyle = '#f6ecd6';
    g.lineWidth = Math.max(1, s * 0.05);
    roundRect(g, -s * 0.38, -s * 0.38, s * 0.76, s * 0.76, s * 0.06);
    g.stroke();
    g.fillStyle = '#f6ecd6';
    g.font = `900 ${Math.round(s * 0.56)}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('樂', 0, s * 0.03);
    g.restore();
  }

  // 그림 조각은 무거우므로 크기·색별로 한 번만 그려 두고 복사한다.
  const sprites = new Map();
  function cached(key, w, h, paint) {
    let c = sprites.get(key);
    if (c) return c;
    const dpr = Math.min(2, root.devicePixelRatio || 1);
    c = document.createElement('canvas');
    c.width = Math.ceil(w * dpr);
    c.height = Math.ceil(h * dpr);
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    paint(g);
    if (sprites.size > 96) sprites.clear();
    sprites.set(key, c);
    return c;
  }

  // 받침 북면: 붉은 테두리에 금빛 징, 한지색 가죽 위 삼태극
  function drawSamtaegeuk(g, cx, cy, r) {
    const colors = ['#c0392b', '#e3b23c', '#24589e'];
    for (let i = 0; i < 3; i++) {
      const a = (i * 2 * Math.PI) / 3 - Math.PI / 2;
      const b = a + (2 * Math.PI) / 3;
      g.beginPath();
      // 바깥 호(a→b), 안쪽으로 볼록한 반원(b→중심), 오목한 반원(중심→a)
      g.arc(cx, cy, r, a, b);
      g.arc(cx + Math.cos(b) * r / 2, cy + Math.sin(b) * r / 2, r / 2, b, b + Math.PI, false);
      g.arc(cx + Math.cos(a) * r / 2, cy + Math.sin(a) * r / 2, r / 2, a + Math.PI, a, true);
      g.closePath();
      g.fillStyle = colors[i];
      g.fill();
    }
  }
  function drumSprite(r) {
    const R = Math.round(r);
    const S = (R + 3) * 2;
    return cached(`drum|${R}`, S, S, (g) => {
      const c = S / 2;
      g.beginPath();
      g.arc(c, c, R, 0, Math.PI * 2);
      g.fillStyle = '#8a2f23';
      g.fill();
      g.beginPath();
      g.arc(c, c, R * 0.8, 0, Math.PI * 2);
      g.fillStyle = '#efe2c4';
      g.fill();
      g.globalAlpha = 0.9;
      drawSamtaegeuk(g, c, c, R * 0.62);
      g.globalAlpha = 1;
      g.fillStyle = '#e8c56f';
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        g.beginPath();
        g.arc(c + Math.cos(a) * R * 0.9, c + Math.sin(a) * R * 0.9, Math.max(1.2, R * 0.045), 0, Math.PI * 2);
        g.fill();
      }
    });
  }

  // 노트: 오방색 옻칠 나무패, 금테와 가운데 꽃 마름모
  const NOTE_PAD = 4;
  function noteSprite(w, h, lane) {
    const W = Math.round(w);
    const H = Math.round(h);
    return cached(`note|${lane}|${W}|${H}`, W + NOTE_PAD * 2, H + NOTE_PAD * 2, (g) => {
      const x = NOTE_PAD;
      const y = NOTE_PAD;
      const color = LANE_COLORS[lane];
      g.fillStyle = '#00000066';
      roundRect(g, x + 1, y + 2.5, W - 2, H - 1, 4);
      g.fill();
      const body = g.createLinearGradient(0, y, 0, y + H);
      body.addColorStop(0, mix(color, '#ffffff', 0.35));
      body.addColorStop(0.5, color);
      body.addColorStop(1, mix(color, '#000000', 0.3));
      roundRect(g, x + 0.75, y + 0.75, W - 1.5, H - 1.5, 4);
      g.fillStyle = body;
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = '#ecd28c';
      g.stroke();
      // 양옆 금선과 가운데 꽃 마름모
      const mid = y + H / 2;
      const orn = lane === 3 ? VERMILION : '#f8efd8';
      g.strokeStyle = hexA(orn, 0.7);
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x + 6, mid);
      g.lineTo(x + W / 2 - H * 0.45, mid);
      g.moveTo(x + W / 2 + H * 0.45, mid);
      g.lineTo(x + W - 6, mid);
      g.stroke();
      const d = H * 0.32;
      g.beginPath();
      g.moveTo(x + W / 2, mid - d);
      g.lineTo(x + W / 2 + d, mid);
      g.lineTo(x + W / 2, mid + d);
      g.lineTo(x + W / 2 - d, mid);
      g.closePath();
      g.fillStyle = orn;
      g.fill();
      g.strokeStyle = '#7a5a22';
      g.lineWidth = 0.8;
      g.stroke();
    });
  }

  function drawNote(g, x, y, w, h, lane) {
    g.drawImage(noteSprite(w, h, lane), x - NOTE_PAD, y - NOTE_PAD, w + NOTE_PAD * 2, h + NOTE_PAD * 2);
  }

  function mix(a, b, t) {
    const p = parseInt(a.slice(1), 16);
    const q = parseInt(b.slice(1), 16);
    const ch = (s) => Math.round(((p >> s) & 255) * (1 - t) + ((q >> s) & 255) * t);
    return `#${((1 << 24) | (ch(16) << 16) | (ch(8) << 8) | ch(0)).toString(16).slice(1)}`;
  }

  function hexA(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
  }

  RT.Game = Game;
  RT.JUDGE = JUDGE;
})(typeof window !== 'undefined' ? window : globalThis);
