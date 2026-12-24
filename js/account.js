/**
 * 리듬타운 회원: 대문 오른쪽 위 회원가입·로그인 버튼, 가입·로그인 창, 내 기록(최근 5회),
 * 명예의 전당(최고 플레이어 5명 — 게임이 끝나면 결과 위에 띄워 5위 안에 들었는지 알려 준다).
 * 게임은 로그인한 사람만 시작할 수 있다(2026-12-24). 주원 사이트(axcoding.co.kr)이거나 회원 서버가
 * 응답할 때만 막고, file:// · 서버 없는 로컬 시험에서는 그대로 플레이된다.
 * 서버(주원 사이트 /rhythm/api/)가 있을 때만 동작한다. file:// 로 열거나 서버가 없으면
 * 버튼을 누를 때 안내만 하고 게임은 그대로 할 수 있다(점수는 이 브라우저에만 남는다).
 */
(function () {
  const RT = (window.RT = window.RT || {});
  const API = 'api/';
  const DIFF_ORDER = { 상: 0, 중: 1, 하: 2 };
  let user = null;
  let myRank = null;
  let serverOk = false;     // 회원 서버가 응답했는지
  let pendingStart = null;  // 로그인하면 이어서 할 일(게임 시작)
  const listeners = [];
  const NUMERALS = ['壹', '貳', '參', '肆', '伍'];
  const fmt = (n) => Number(n).toLocaleString('ko-KR');
  let online = location.protocol === 'http:' || location.protocol === 'https:';

  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function call(path, body) {
    if (!online) throw new Error('회원 기능은 주원 사이트(joowon.axcoding.co.kr/rhythm/)에서만 쓸 수 있어요.');
    let res;
    try {
      res = await fetch(API + path, body === undefined
        ? { credentials: 'same-origin', cache: 'no-store' }
        : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    } catch (_) {
      throw new Error('서버에 연결하지 못했어요. 잠시 뒤에 다시 해 보세요.');
    }
    let data = null;
    try { data = await res.json(); } catch (_) { /* JSON 아님 */ }
    if (res.status === 429) throw new Error('너무 자주 시도했어요. 1분쯤 뒤에 다시 해 보세요.');
    if (!res.ok || !data) throw new Error((data && data.error) || `서버 오류 (${res.status})`);
    return data;
  }

  /* ---------- 오른쪽 위 버튼 ---------- */
  const bar = document.createElement('nav');
  bar.className = 'account-bar';
  bar.setAttribute('aria-label', '회원');
  document.getElementById('site-topbar').appendChild(bar);

  function mustLogin() {
    return !user && (serverOk || /(^|\.)axcoding\.co\.kr$/.test(location.hostname));
  }

  function renderBar() {
    listeners.forEach((fn) => { try { fn(); } catch (_) { /* 표시만 */ } });
    const hof = '<button type="button" class="account-btn hof" data-act="board" aria-label="명예의 전당">🏆<span class="hof-word"> 명예의 전당</span></button>';
    if (user) {
      bar.innerHTML = `${hof}<span class="account-name"><b>${esc(user.id)}</b> 님</span>
        <button type="button" class="account-btn" data-act="records">📜 내 기록</button>
        <button type="button" class="account-btn" data-act="logout">로그아웃</button>`;
    } else {
      bar.innerHTML = `${hof}<button type="button" class="account-btn" data-act="signup">회원가입</button>
        <button type="button" class="account-btn primary" data-act="login">로그인</button>`;
    }
  }
  bar.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const name = act.dataset.act;
    if (name === 'logout') logout();
    else if (name === 'board') openBoard();
    else openDialog(name);
  });

  /* ---------- 창 (회원가입·로그인·내 기록) ---------- */
  const dialog = document.createElement('dialog');
  dialog.className = 'account-dialog';
  document.body.appendChild(dialog);
  // 창 안에서 누른 키가 시작 화면 북 조작(D F J K)으로 가지 않게 한다
  dialog.addEventListener('keydown', (e) => {
    e.stopPropagation();
    // 명예의 전당은 키보드 K(북 선택과 같은 키)로도 닫는다
    if (dialog.dataset.view === 'board' && !e.repeat && e.code === 'KeyK') { e.preventDefault(); closeBoard(); }
  });
  let boardOpenedAt = 0;
  dialog.addEventListener('close', () => { document.body.classList.remove('in-account'); pendingStart = null; });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

  const FORMS = {
    login: {
      title: '로그인', eyebrow: 'LOGIN', submit: '로그인',
      fields: [
        ['id', '아이디', 'text', 'username', '영어 소문자·숫자'],
        ['password', '비밀번호', 'password', 'current-password', ''],
      ],
      foot: '계정이 없나요? <button type="button" class="link" data-go="signup">회원가입</button>',
    },
    signup: {
      title: '회원가입', eyebrow: 'SIGN UP', submit: '가입하기',
      fields: [
        ['id', '아이디', 'text', 'username', '영어 소문자·숫자·_ 3~20자'],
        ['password', '비밀번호', 'password', 'new-password', '6자 이상'],
        ['password2', '비밀번호 확인', 'password', 'new-password', ''],
        ['phone', '전화번호', 'tel', 'tel', '010-1234-5678'],
        ['email', '이메일', 'email', 'email', 'name@example.com'],
      ],
      foot: '전화번호·이메일은 리듬타운 계정 확인에만 씁니다.<br>이미 계정이 있나요? <button type="button" class="link" data-go="login">로그인</button>',
    },
  };

  function openDialog(kind) {
    dialog.dataset.view = kind;
    if (kind === 'records') dialog.innerHTML = recordsHtml();
    else {
      const f = FORMS[kind];
      dialog.innerHTML = `<form class="account-sheet" method="dialog" novalidate>
        <button type="button" class="account-x" aria-label="닫기" data-close>✕</button>
        <span class="eyebrow">${f.eyebrow}</span><h2>${f.title}</h2>
        ${pendingStart ? '<p class="account-notice">🔒 로그인한 사람만 게임을 할 수 있어요. 계정이 없으면 회원가입부터!</p>' : ''}
        ${f.fields.map(([name, label, type, ac, ph]) => `<label class="account-field"><span>${label}</span>
          <input name="${name}" type="${type}" autocomplete="${ac}" placeholder="${ph}" required
          ${name === 'id' ? 'autocapitalize="off" spellcheck="false" maxlength="20"' : ''}
          ${type === 'password' ? 'maxlength="64"' : ''}></label>`).join('')}
        <p class="account-error" role="alert"></p>
        <button type="submit" class="start account-submit">${f.submit}</button>
        <p class="account-foot">${f.foot}</p>
      </form>`;
      const form = dialog.querySelector('form');
      form.addEventListener('submit', (e) => { e.preventDefault(); submit(kind, form); });
    }
    dialog.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => dialog.close()));
    dialog.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => openDialog(b.dataset.go)));
    document.body.classList.add('in-account');
    if (!dialog.open) dialog.showModal();
    const first = dialog.querySelector('input');
    if (first) first.focus();
  }

  async function submit(kind, form) {
    const v = Object.fromEntries(new FormData(form).entries());
    const err = form.querySelector('.account-error');
    const btn = form.querySelector('.account-submit');
    err.textContent = '';
    if (kind === 'signup' && v.password !== v.password2) { err.textContent = '비밀번호 확인이 다릅니다.'; return; }
    if (Object.entries(v).some(([, x]) => !String(x).trim())) { err.textContent = '빈 칸을 모두 채워 주세요.'; return; }
    btn.disabled = true;
    try {
      const body = kind === 'signup'
        ? { id: v.id, password: v.password, phone: v.phone, email: v.email }
        : { id: v.id, password: v.password };
      const data = await call(kind, body);
      user = data.user;
      if (kind === 'login') call('me').then((d) => { myRank = d.my_rank; }).catch(() => {});
      renderBar();
      const next = pendingStart;
      dialog.close();
      if (next) next();
    } catch (e) {
      err.textContent = e.message;
    } finally {
      btn.disabled = false;
    }
  }

  function recordsHtml() {
    const scores = (user && user.scores) || [];
    const rows = scores.length
      ? scores.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.song)}</td><td><span class="lv lv-${DIFF_ORDER[s.difficulty] ?? 2}">${esc(s.difficulty)}</span>${s.players === 2 ? ' <small>2인</small>' : ''}</td>
          <td class="sc">${Number(s.score).toLocaleString('ko-KR')}</td><td class="sc">${esc(s.accuracy)}%</td><td><small>${esc(String(s.date).slice(5, 16))}</small></td></tr>`).join('')
      : '<tr><td colspan="6" class="empty">아직 기록이 없어요. 한 판 놀고 오세요!</td></tr>';
    return `<div class="account-sheet records">
      <button type="button" class="account-x" aria-label="닫기" data-close>✕</button>
      <span class="eyebrow">MY RECORDS</span><h2>${esc(user ? user.id : '')} 님의 최근 기록</h2>
      <table class="account-table"><thead><tr><th>#</th><th>곡</th><th>난이도</th><th>점수</th><th>정확도</th><th>날짜</th></tr></thead>
      <tbody>${rows}</tbody></table>
      <p class="account-foot">최근 5판까지 남습니다. 2인 플레이는 1P 점수가 저장됩니다.${user && user.best ? `<br>내 최고 기록 ${fmt(user.best.score)}점${myRank ? ` · 명예의 전당 ${myRank}위` : ''}` : ''}</p>
    </div>`;
  }

  async function logout() {
    try { await call('logout', {}); } catch (_) { /* 쿠키만 지워지면 된다 */ }
    user = null; myRank = null;
    renderBar();
  }

  /* ---------- 명예의 전당: 최고 플레이어 5명 ---------- */
  // after: 게임이 끝난 뒤 열 때 [{label, score, mine, status, text}] — 5위 안에 들었는지 알려 주는 줄
  function boardHtml(top, after, count) {
    const meId = user ? user.id : null;
    const rows = NUMERALS.map((num, i) => {
      const r = top[i];
      if (!r) return `<li class="hof-row empty"><span class="hof-num">${num}</span><span class="hof-empty">비어 있는 자리 — 누구든 올라올 수 있어요</span></li>`;
      const me = r.id === meId;
      return `<li class="hof-row rank-${i + 1}${me ? ' me' : ''}">
        <span class="hof-num" aria-label="${i + 1}위">${num}</span>
        <span class="hof-who"><span class="hof-name"><b>${esc(r.id)}</b>${me ? '<em>나</em>' : ''}</span><small>${esc(r.song)} · <span class="lv lv-${DIFF_ORDER[r.difficulty] ?? 2}">${esc(r.difficulty)}</span>${r.players === 2 ? ' · 2인' : ''}</small></span>
        <span class="hof-score">${fmt(r.score)}<small>정확도 ${esc(r.accuracy)}%</small></span>
      </li>`;
    }).join('');
    const banners = (after || []).map((a) => `<p class="hof-banner ${a.status}"><span class="hof-label">${esc(a.label)}</span><span class="hof-text">${a.text}</span></p>`).join('');
    let foot = '';
    if (!user) foot = '로그인하면 내 최고 점수로 이름을 올릴 수 있어요. <button type="button" class="link" data-go="login">로그인</button> · <button type="button" class="link" data-go="signup">회원가입</button>';
    else if (myRank && myRank > 5) foot = `내 순위 ${myRank}위 · 최고 ${fmt(user.best.score)}점`;
    else if (!user.best) foot = '아직 기록이 없어요. 한 판 놀고 오면 순위에 올라요!';
    return `<div class="account-sheet hof-sheet">
      <button type="button" class="account-x" aria-label="닫기" data-close>✕</button>
      <span class="eyebrow">HALL OF FAME</span>
      <h2>명예의 전당</h2>
      <p class="hof-sub">한 사람의 최고 점수로 겨루는 다섯 자리 · 곡·난이도 상관없이${count ? ` · 기록한 사람 ${count}명` : ''}</p>
      ${banners}
      <ol class="hof-list">${rows}</ol>
      ${after ? `<button type="button" class="start account-submit hof-close" data-close>결과 보기 <span aria-hidden="true">▶</span></button>
        <p class="account-foot hof-hint">북 K · 키보드 K 로 닫기</p>` : ''}
      ${foot ? `<p class="account-foot">${foot}</p>` : ''}
    </div>`;
  }

  function showBoard(top, after, count) {
    dialog.dataset.view = 'board';
    dialog.innerHTML = boardHtml(top, after, count);
    dialog.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', closeBoard));
    dialog.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => openDialog(b.dataset.go)));
    document.body.classList.add('in-account');
    boardOpenedAt = performance.now();
    if (!dialog.open) dialog.showModal();
    const btn = dialog.querySelector('.hof-close') || dialog.querySelector('.account-x');
    if (btn) btn.focus({ preventScroll: true });
  }

  function closeBoard() {
    if (dialog.open) dialog.close();
  }

  async function openBoard() {
    try {
      const data = await call('leaderboard');
      showBoard(data.top, null, data.players);
    } catch (e) {
      dialog.dataset.view = 'msg';
      dialog.innerHTML = `<div class="account-sheet"><button type="button" class="account-x" aria-label="닫기" data-close>✕</button>
        <span class="eyebrow">HALL OF FAME</span><h2>명예의 전당</h2><p class="account-error">${esc(e.message)}</p></div>`;
      dialog.querySelector('[data-close]').addEventListener('click', closeBoard);
      document.body.classList.add('in-account');
      if (!dialog.open) dialog.showModal();
    }
  }

  // 로그인하지 않았거나 저장하지 않는 점수: 지금 명단에 넣으면 몇 위인지
  function wouldRank(top, score) {
    const ahead = top.filter((r) => r.score >= score).length;
    return ahead < 5 ? ahead + 1 : null;
  }

  function gapText(top, score) {
    if (top.length < 5) return '';
    const need = top[4].score - score + 1;
    return need > 0 ? ` 5위까지 <b>${fmt(need)}점</b> 더!` : '';
  }

  // 게임이 끝나면 js/game.js 가 부른다. 1P(혼자면 PLAYER) 점수는 로그인했을 때 서버에 저장.
  RT.onGameFinished = async (records) => {
    if (!online || !records.length) return;
    const after = [];
    let top; let count;
    try {
      if (user) {
        const mine = records[0];
        const data = await call('scores', { song: mine.song, difficulty: mine.difficulty, players: mine.players, score: mine.score, accuracy: mine.accuracy });
        user = data.user; myRank = data.my_rank; top = data.top; count = data.players;
        const inTop = myRank && myRank <= 5;
        let text;
        if (inTop && data.best_updated) text = `🎉 <b>${myRank}위</b>로 명예의 전당에 올랐어요! 새 최고 기록 <b>${fmt(mine.score)}점</b>`;
        else if (inTop) text = `명예의 전당 <b>${myRank}위</b> 자리를 지키고 있어요. 이번 판 ${fmt(mine.score)}점 · 내 최고 ${fmt(user.best.score)}점`;
        else if (data.best_updated) text = `새 최고 기록 ${fmt(mine.score)}점! 하지만 아직 5위 안에는 못 들었어요.${gapText(top, mine.score)}`;
        else text = `아쉽게 5위 안에 못 들었어요. 이번 판 ${fmt(mine.score)}점 · 내 최고 ${fmt(user.best.score)}점.${gapText(top, user.best.score)}`;
        after.push({ label: records.length > 1 ? `1P ${user.id}` : user.id, status: inTop ? 'in' : 'out', text });
        records.slice(1).forEach((r) => after.push(guestLine(top, r, '저장 안 됨(1P만 저장)')));
      } else {
        const data = await call('leaderboard');
        top = data.top; count = data.players;
        records.forEach((r) => after.push(guestLine(top, r, '로그인하면 이름이 올라가요')));
      }
    } catch (e) {
      console.warn('명예의 전당을 불러오지 못했어요:', e.message);
      return;
    }
    renderBar();
    // 결과 화면이 아직 떠 있을 때만 (그새 다시 하기를 누르지 않았으면)
    const result = document.getElementById('result');
    if (result && !result.hidden) showBoard(top, after, count);
  };

  function guestLine(top, r, note) {
    const rank = wouldRank(top, r.score);
    return rank
      ? { label: r.label, status: 'in', text: `🎉 ${fmt(r.score)}점 — <b>${rank}위</b>에 들 수 있는 점수예요! <small>(${note})</small>` }
      : { label: r.label, status: 'out', text: `${fmt(r.score)}점 — 아쉽게 5위 안에 못 들었어요.${gapText(top, r.score)}` };
  }

  RT.account = {
    get user() { return user; },
    // 창이 떠 있을 때 북 입력: K(선택) = 명예의 전당 닫기
    navInput(lane) {
      if (dialog.dataset.view !== 'board' || performance.now() - boardOpenedAt < 1000) return;
      if (lane === 3) closeBoard();
    },
    close: closeBoard,
    mustLogin,
    // 게임 시작 전에 부른다: 로그인 창을 열고, 로그인·가입에 성공하면 next() 로 이어서 시작
    requireLogin(next) {
      pendingStart = next;
      openDialog('login');
      pendingStart = next; // openDialog 가 창을 새로 그려도 유지
    },
    onChange(fn) { listeners.push(fn); },
    ready: null,
  };

  renderBar();
  RT.account.ready = online
    ? call('me').then((data) => { serverOk = true; user = data.user; myRank = data.my_rank; renderBar(); }).catch(() => { /* 서버 없음 */ })
    : Promise.resolve();
})();
