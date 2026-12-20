const descriptions = {
  하: '첫 박자부터 천천히. 리듬과 친해지는 시간.',
  중: '조금 더 빠르게. 비트에 몸을 맡겨 봐.',
  상: '범 내려온 밤. 박마다 북을 힘차게! 덩-덕 붙임과 두 북 동시치기도 나온다.',
};
const SONG_KEY = 'rhythmtown.song';
const RECORD_KEY = 'rhythmtown.records';

RT.recordScore = (record) => {
  try {
    const records = JSON.parse(localStorage.getItem(RECORD_KEY) || '[]');
    records.push({ ...record, date: Date.now() });
    records.sort((a, b) => b.score - a.score);
    localStorage.setItem(RECORD_KEY, JSON.stringify(records.slice(0, 10)));
  } catch (_) { /* 저장소가 없어도 플레이는 계속한다 */ }
};

function fmtTime(sec) {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// 곡 카드: RT.songs 에서 만든다 (곡을 추가하면 자동으로 늘어난다)
function renderSongs() {
  let saved = null;
  try { saved = localStorage.getItem(SONG_KEY); } catch (_) { /* 저장소 없음 */ }
  const current = RT.getSong(saved).id;
  document.getElementById('song-options').innerHTML = RT.songs
    .map((song) => {
      const tag = '원곡';
      return `<label class="choice"><input type="radio" name="song" value="${escapeHtml(song.id)}"${song.id === current ? ' checked' : ''}>
        <span class="choice-body"><span class="song-tag">${tag}</span><strong>${escapeHtml(song.title)}</strong>
        <small>${Math.round(song.bpm)} BPM · ${fmtTime(song.length)}</small><span class="check" aria-hidden="true">✓</span></span></label>`;
    })
    .join('');
}

function getSelection() {
  return {
    songId: document.querySelector('input[name="song"]:checked').value,
    players: Number(document.querySelector('input[name="players"]:checked').value),
    difficulty: document.querySelector('input[name="difficulty"]:checked').value,
  };
}

function keyGuideHtml(players) {
  const keys = (list) => list.map((k) => `<kbd>${k}</kbd>`).join('');
  const ard = RT.arduino && RT.arduino.connected
    ? `<span class="ard-guide"><b>🔌 패드</b>아두이노 연결됨${players === 2 ? '<small>1~4 = 1P · 5~8 = 2P</small>' : ''}</span>`
    : '';
  if (players === 2) {
    return `<span><b>1P</b>${keys(RT.keyLabels[2][0])}</span><span><b>2P</b>${keys(RT.keyLabels[2][1])}<small>또는 방향키</small></span>${ard}`;
  }
  return `<span><b>조작</b>${keys(RT.keyLabels[1][0])}<small>또는 방향키 · 화면 터치</small></span>${ard}`;
}

/* ----- 키마다 북 고르기: 레인별 타격음(RT.settings.hitKit)의 주 소리를 바꾼다 ----- */
const LANE_NAMES = ['청', '적', '황', '백'];

function laneKeys(players, lane) {
  return players === 2
    ? [RT.keyLabels[2][0][lane], RT.keyLabels[2][1][lane]]
    : [RT.keyLabels[1][0][lane]];
}

function drumOptions(selected) {
  return RT.HIT_GROUPS.map((g) => `<optgroup label="${escapeHtml(g.name)}">${
    RT.HITS.filter((h) => h.group === g.id)
      .map((h) => `<option value="${h.id}"${h.id === selected ? ' selected' : ''}>${escapeHtml(h.name)} — ${escapeHtml(h.note)}</option>`)
      .join('')
  }</optgroup>`).join('');
}

function renderDrumPick() {
  const players = Number(document.querySelector('input[name="players"]:checked').value);
  const kit = RT.settings.hitKit;
  document.getElementById('drum-pick').innerHTML = kit.map((ids, lane) => {
    const layer = ids[1] && RT.HIT_BY_ID[ids[1]];
    return `<div class="dp-row" style="--c:${RT.laneColors[lane]}">
      <span class="dp-key" data-lane="${lane}">${laneKeys(players, lane).map((k) => `<kbd>${escapeHtml(k)}</kbd>`).join('')}<i>${LANE_NAMES[lane]}</i></span>
      <select data-lane="${lane}" aria-label="${LANE_NAMES[lane]} 레인(${laneKeys(players, lane).join('·')} 키) 소리">${drumOptions(ids[0])}</select>
      <button type="button" class="dp-play" data-lane="${lane}" aria-label="${LANE_NAMES[lane]} 레인 소리 들어 보기">▶</button>
      ${layer ? `<small class="dp-layer">+ ${escapeHtml(layer.name)} 겹침</small>` : ''}
    </div>`;
  }).join('');
}

// 레인의 소리를 그대로(겹칠 소리까지) 들려준다
function playLane(lane) {
  RT.audio.ensure();
  RT.settings.hitKit[lane].forEach((id, i) => RT.audio.playHit(id, i ? 0.8 : 1));
}

function updateDrumKeys(players) {
  document.querySelectorAll('#drum-pick .dp-key').forEach((el) => {
    const lane = Number(el.dataset.lane);
    el.innerHTML = laneKeys(players, lane).map((k) => `<kbd>${escapeHtml(k)}</kbd>`).join('') + `<i>${LANE_NAMES[lane]}</i>`;
  });
}

function updateSelection() {
  const { songId, players, difficulty } = getSelection();
  const song = RT.getSong(songId);
  // 큰 네온 제목과 곡 정보를 고른 곡으로 바꾼다
  const words = song.title.split(' ');
  const title = document.getElementById('title');
  title.querySelector('.w1').textContent = words[0];
  title.querySelector('.w2').textContent = words.slice(1).join(' ') || '';
  title.classList.toggle('long', words.slice(1).join(' ').length > 3 || words[0].length > 3);
  document.getElementById('title-en').textContent = song.en || 'RHYTHM TOWN';
  document.getElementById('title-kind').textContent = `· ${song.subtitle || '원곡'}`;
  document.getElementById('info-bpm').textContent = `${Math.round(song.bpm)} BPM`;
  document.getElementById('info-len').textContent = fmtTime(song.length);
  document.getElementById('info-kind').textContent = '원곡';
  document.title = `리듬타운 · ${song.title}`;

  document.getElementById('summary').textContent = `${song.title} · ${players}인 · 난이도 ${difficulty}`;
  const count = song.noteCounts ? song.noteCounts[difficulty] : null;
  document.getElementById('level-description').textContent = descriptions[difficulty] + (count ? ` (노트 ${count}개)` : '');
  document.getElementById('key-guide').innerHTML = keyGuideHtml(players);
  updateDrumKeys(players);
  document.getElementById('drum-nav-hint').innerHTML = `${RT.drumNavHint(1)} <small>${navRowName()}</small>`;
  if (song.audio) RT.audio.prefetch(song.audio).catch(() => {});
  try { localStorage.setItem(SONG_KEY, song.id); } catch (_) { /* 저장소 없음 */ }
}

function showError(message) {
  let el = document.querySelector('.load-error');
  if (!el) {
    el = document.createElement('p');
    el.className = 'load-error';
    el.setAttribute('role', 'alert');
    document.getElementById('start').after(el);
  }
  el.textContent = message;
}

const setupScreen = document.getElementById('setup-screen');
const siteScene = document.querySelector('.scene');
const siteTopbar = document.getElementById('site-topbar');
const siteFootnote = document.getElementById('site-footnote');
const cloudCurtain = document.getElementById('cloud-curtain');
let starting = false;
let cloudCurtainTimer = 0;

function showSetupScreen() {
  setupScreen.hidden = false;
  siteScene.hidden = false;
  siteTopbar.hidden = false;
  siteFootnote.hidden = false;
  document.body.classList.remove('playing');
}

function sweepCloudsOnLaunch() {
  window.clearTimeout(cloudCurtainTimer);
  cloudCurtain.hidden = false;
  cloudCurtain.classList.remove('is-sweeping');
  void cloudCurtain.offsetWidth;
  cloudCurtain.classList.add('is-sweeping');
  cloudCurtainTimer = window.setTimeout(() => {
    cloudCurtain.classList.remove('is-sweeping');
    cloudCurtain.hidden = true;
  }, 1600);
}

async function startGame() {
  if (starting) return;
  const { songId, players, difficulty } = getSelection();
  const song = RT.getSong(songId);
  const button = document.getElementById('start');
  const label = button.querySelector('.start-text');
  starting = true;
  const old = document.querySelector('.load-error');
  if (old) old.remove();
  try {
    RT.audio.ensure(); // 버튼을 누른 순간에 소리를 켠다 (휴대폰 정책)
    let buffer = null;
    if (song.audio) {
      button.classList.add('loading');
      label.textContent = '음원 불러오는 중…';
      buffer = await RT.audio.loadBuffer(song.audio);
    }
    if (RT.currentGame) RT.currentGame.destroy();
    RT.currentGame = new RT.Game({
      players,
      difficulty,
      song,
      buffer,
      onHome: () => {
        RT.currentGame = null;
        showSetupScreen();
        navRow = -1; // 돌아오면 시작 버튼부터
        showNav();
        document.getElementById('start').focus({ preventScroll: true });
      },
    });
    setupScreen.hidden = true;
    siteScene.hidden = true;
    siteTopbar.hidden = true;
    siteFootnote.hidden = true;
    RT.currentGame.start();
  } catch (err) {
    console.error(err);
    showError(`음원을 불러오지 못했습니다: ${err.message}`);
  } finally {
    starting = false;
    button.classList.remove('loading');
    label.textContent = '이 설정으로 플레이';
  }
}

renderSongs();
document.getElementById('song-options').addEventListener('change', updateSelection);
document.querySelectorAll('input[name="players"], input[name="difficulty"]').forEach((input) => {
  input.addEventListener('change', updateSelection);
});
document.getElementById('start').addEventListener('click', startGame);
renderDrumPick();
const drumPick = document.getElementById('drum-pick');
drumPick.addEventListener('change', (e) => {
  const sel = e.target.closest('select[data-lane]');
  if (!sel) return;
  const lane = Number(sel.dataset.lane);
  RT.settings.hitKit[lane] = [sel.value]; // 여기서 고르면 그 소리 하나만 낸다(겹칠 소리는 '타격음 고르기'에서)
  RT.settings.hitKit = RT.cleanHitKit(RT.settings.hitKit);
  RT.saveSettings();
  RT.audio.loadHits([sel.value]);
  const row = sel.closest('.dp-row');
  const layer = row.querySelector('.dp-layer');
  if (layer) layer.remove();
  playLane(lane);
});
drumPick.addEventListener('click', (e) => {
  const btn = e.target.closest('.dp-play');
  if (btn) playLane(Number(btn.dataset.lane));
});
const soundLab = new RT.SoundLab();
document.getElementById('open-lab').addEventListener('click', () => soundLab.open());
// 타격음 시험실에서 바꾼 소리를 시작 화면의 북 고르기에도 반영한다
const closeSoundLab = soundLab.close.bind(soundLab);
soundLab.close = () => { closeSoundLab(); renderDrumPick(); };
// 아두이노를 연결·해제하면 조작 안내를 바꾼다
if (RT.arduino) RT.arduino.on((ev) => { if (ev.type === 'ready' || ev.type === 'closed' || ev.type === 'status') updateSelection(); });
const arduinoLab = new RT.ArduinoLab();
document.getElementById('open-arduino').addEventListener('click', () => arduinoLab.open());
document.getElementById('pause-button').addEventListener('click', () => {
  if (RT.currentGame) RT.currentGame.pause();
});

/* ----- 북(레인) 4개로 시작 화면 고르기: D 위 · F 아래 · J 다음 · K 선택 ----- */
// 줄: 곡 → 인원 → 난이도 → (북 4개, 칸이 보일 때만) → 시작 버튼. 처음에는 시작 버튼에 있어 K 한 번이면 바로 시작한다.
function navRows() {
  const rows = [
    { el: document.getElementById('song-options').closest('fieldset'), name: '곡', radio: 'song' },
    { el: document.querySelector('.options.players').closest('fieldset'), name: '인원', radio: 'players' },
    { el: document.querySelector('.options.levels').closest('fieldset'), name: '난이도', radio: 'difficulty' },
  ];
  if (!document.getElementById('drum-pick-set').hidden) { // 북 고르기 칸이 보일 때만 그 줄도 고른다
    document.querySelectorAll('#drum-pick .dp-row').forEach((el, lane) => rows.push({ el, name: `${LANE_NAMES[lane]} 북`, lane }));
  }
  rows.push({ el: document.getElementById('start'), name: '시작', start: true });
  return rows;
}
let navRow = -1; // -1 = 시작 버튼(마지막 줄)

function navRowName() {
  const rows = navRows();
  const row = rows[navRow < 0 ? rows.length - 1 : navRow];
  return row ? `지금: ${row.name}` : '';
}

function showNav() {
  const rows = navRows();
  if (navRow < 0 || navRow >= rows.length) navRow = rows.length - 1;
  rows.forEach((r, i) => r.el.classList.toggle('nav-focus', i === navRow));
  rows[navRow].el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  const hint = document.getElementById('drum-nav-hint').querySelector('small');
  if (hint) hint.textContent = navRowName();
}

function navInput(lane) {
  if (setupScreen.hidden || document.body.classList.contains('in-lab') || starting) return;
  const rows = navRows();
  if (navRow < 0 || navRow >= rows.length) navRow = rows.length - 1;
  const row = rows[navRow];
  if (lane === 0) navRow = (navRow - 1 + rows.length) % rows.length;
  else if (lane === 1) navRow = (navRow + 1) % rows.length;
  else if (lane === 2) {
    if (row.radio) { // 다음 보기를 고른다
      const inputs = [...document.querySelectorAll(`input[name="${row.radio}"]`)];
      const i = inputs.findIndex((x) => x.checked);
      const next = inputs[(i + 1) % inputs.length];
      next.checked = true;
      next.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (row.lane != null) { // 다음 소리로 바꾸고 들려준다
      const sel = row.el.querySelector('select');
      sel.selectedIndex = (sel.selectedIndex + 1) % sel.options.length;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    } else navRow = 0; // 시작 버튼에서 '다음'은 맨 위(곡)로
  } else if (lane === 3) {
    if (row.start) { startGame(); return; }
    navRow = (navRow + 1) % rows.length; // 고른 것을 정하고 다음 줄로
  }
  showNav();
}

// 키보드 D F J K 도 같은 동작 (게임 중에는 게임이 키를 받는다)
document.addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const lane = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'].indexOf(e.code);
  if (lane < 0 || setupScreen.hidden || document.body.classList.contains('in-lab')) return;
  e.preventDefault();
  navInput(lane);
});
// 아두이노 패드: 레인 1~4(2P 우노 5~8 도 같은 자리)
if (RT.arduino) RT.arduino.on((ev) => { if (ev.type === 'hit' && ev.lane >= 1 && ev.lane <= 8) navInput((ev.lane - 1) % 4); });
// 타격음 시험실에서 돌아오면 북 줄을 다시 그리므로 표시를 다시 붙인다
soundLab.close = ((close) => () => { close(); showNav(); })(soundLab.close);

// 브라우저가 이전 라디오 선택을 복원한 경우에도 표시를 맞춘다.
window.addEventListener('pageshow', updateSelection);
updateSelection();
showNav();
sweepCloudsOnLaunch();
