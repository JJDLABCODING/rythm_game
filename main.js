const descriptions = {
  하: '첫 박자부터 천천히. 리듬과 친해지는 시간.',
  중: '조금 더 빠르게. 비트에 몸을 맡겨 봐.',
  상: '쉴 틈 없이 쏟아지는 비트. 한계에 도전해 봐.',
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
  if (players === 2) {
    return `<span><b>1P</b>${keys(RT.keyLabels[2][0])}</span><span><b>2P</b>${keys(RT.keyLabels[2][1])}<small>또는 방향키</small></span>`;
  }
  return `<span><b>조작</b>${keys(RT.keyLabels[1][0])}<small>또는 방향키 · 화면 터치</small></span>`;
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

const introScene = document.getElementById('cinematic-intro');
const whiteFade = document.getElementById('white-fade');
const openingMenu = document.getElementById('opening-menu');
const setupScreen = document.getElementById('setup-screen');
const siteScene = document.querySelector('.scene');
const siteTopbar = document.getElementById('site-topbar');
const siteFootnote = document.getElementById('site-footnote');
const recordDialog = document.getElementById('record-dialog');
const recordList = document.getElementById('record-list');
const openingPlay = document.getElementById('play-now');
const openingPlayLabel = openingPlay.querySelector('span');
const cloudCurtain = document.getElementById('cloud-curtain');
let openingState = 'intro';
let starting = false;
let cloudCurtainTimer = 0;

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

function showOpeningMenu() {
  openingState = 'menu';
  introScene.hidden = true;
  whiteFade.hidden = true;
  openingMenu.hidden = false;
  openingMenu.classList.add('revealed');
  recordDialog.hidden = true;
  siteScene.hidden = true;
  siteTopbar.hidden = true;
  setupScreen.hidden = true;
  siteFootnote.hidden = true;
  document.body.classList.remove('settings-open');
}

function beginIntro() {
  if (openingState !== 'intro') return;
  openingState = 'transition';
  introScene.classList.add('departing');
  whiteFade.hidden = false;
  whiteFade.classList.remove('clearing');
  whiteFade.classList.add('washing');
  window.setTimeout(() => {
    introScene.hidden = true;
    openingMenu.hidden = false;
    openingMenu.classList.add('revealed');
    whiteFade.classList.remove('washing');
    whiteFade.classList.add('clearing');
  }, 2100);
  window.setTimeout(() => {
    whiteFade.hidden = true;
    whiteFade.classList.remove('clearing');
    openingState = 'menu';
    openingPlay.focus({ preventScroll: true });
  }, 3050);
}

function openSettings() {
  openingState = 'settings';
  openingMenu.hidden = true;
  siteScene.hidden = false;
  siteTopbar.hidden = false;
  setupScreen.hidden = false;
  siteFootnote.hidden = false;
  recordDialog.hidden = true;
  document.body.classList.add('settings-open');
  document.getElementById('settings-back').focus({ preventScroll: true });
}

function renderRecords() {
  let records = [];
  try { records = JSON.parse(localStorage.getItem(RECORD_KEY) || '[]'); } catch (_) { /* 저장소 없음 */ }
  if (!records.length) {
    recordList.innerHTML = '<li class="record-empty">첫 연주를 마치면 이곳에 기록이 남습니다.</li>';
    return;
  }
  recordList.innerHTML = records.map((record, index) => `
    <li><span class="record-rank">${String(index + 1).padStart(2, '0')}</span>
      <span class="record-song"><b>${escapeHtml(record.song)}</b><small>${escapeHtml(record.player)} · 난이도 ${escapeHtml(record.difficulty)}</small></span>
      <strong>${Number(record.score).toLocaleString('ko-KR')}</strong></li>`).join('');
}

window.addEventListener('keydown', (event) => {
  if (openingState === 'intro' && event.code === 'Space') {
    event.preventDefault();
    if (!event.repeat) beginIntro();
  } else if (event.code === 'Escape' && !recordDialog.hidden) {
    recordDialog.hidden = true;
    openingPlay.focus({ preventScroll: true });
  }
});
document.getElementById('begin-intro').addEventListener('click', beginIntro);
document.getElementById('open-settings').addEventListener('click', openSettings);
document.getElementById('settings-back').addEventListener('click', showOpeningMenu);
document.getElementById('open-records').addEventListener('click', () => {
  renderRecords();
  recordDialog.hidden = false;
  document.getElementById('close-records').focus({ preventScroll: true });
});
document.getElementById('close-records').addEventListener('click', () => {
  recordDialog.hidden = true;
  openingPlay.focus({ preventScroll: true });
});
openingPlay.addEventListener('click', startGame);

async function startGame() {
  if (starting) return;
  const { songId, players, difficulty } = getSelection();
  const song = RT.getSong(songId);
  const button = document.getElementById('start');
  const label = button.querySelector('.start-text');
  starting = true;
  openingPlay.disabled = true;
  const old = document.querySelector('.load-error');
  if (old) old.remove();
  try {
    RT.audio.ensure(); // 버튼을 누른 순간에 소리를 켠다 (휴대폰 정책)
    let buffer = null;
    if (song.audio) {
      button.classList.add('loading');
      label.textContent = '음원 불러오는 중…';
      openingPlayLabel.textContent = '음원 준비 중…';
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
        showOpeningMenu();
        openingPlay.focus({ preventScroll: true });
      },
    });
    openingMenu.hidden = true;
    setupScreen.hidden = true;
    siteScene.hidden = true;
    siteTopbar.hidden = true;
    siteFootnote.hidden = true;
    RT.currentGame.start();
  } catch (err) {
    console.error(err);
    const local = location.protocol === 'file:';
    showError(local
      ? '파일로 직접 열면 원곡 음원을 불러올 수 없습니다. 웹 서버로 열어 주세요.'
      : `음원을 불러오지 못했습니다: ${err.message}`);
  } finally {
    starting = false;
    button.classList.remove('loading');
    label.textContent = '이 설정으로 플레이';
    openingPlay.disabled = false;
    openingPlayLabel.textContent = '플레이!';
  }
}

renderSongs();
document.getElementById('song-options').addEventListener('change', updateSelection);
document.querySelectorAll('input[name="players"], input[name="difficulty"]').forEach((input) => {
  input.addEventListener('change', updateSelection);
});
document.getElementById('start').addEventListener('click', startGame);
const soundLab = new RT.SoundLab();
document.getElementById('open-lab').addEventListener('click', () => soundLab.open());
document.getElementById('pause-button').addEventListener('click', () => {
  if (RT.currentGame) RT.currentGame.pause();
});

// 브라우저가 이전 라디오 선택을 복원한 경우에도 표시를 맞춘다.
window.addEventListener('pageshow', updateSelection);
updateSelection();
sweepCloudsOnLaunch();
