/**
 * 리듬타운 회원: 대문 오른쪽 위 회원가입·로그인 버튼, 가입·로그인 창, 내 기록(최근 5회).
 * 서버(주원 사이트 /rhythm/api/)가 있을 때만 동작한다. file:// 로 열거나 서버가 없으면
 * 버튼을 누를 때 안내만 하고 게임은 그대로 할 수 있다(점수는 이 브라우저에만 남는다).
 */
(function () {
  const RT = (window.RT = window.RT || {});
  const API = 'api/';
  const DIFF_ORDER = { 상: 0, 중: 1, 하: 2 };
  let user = null;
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

  function renderBar() {
    if (user) {
      bar.innerHTML = `<span class="account-name"><b>${esc(user.id)}</b> 님</span>
        <button type="button" class="account-btn" data-act="records">📜 내 기록</button>
        <button type="button" class="account-btn" data-act="logout">로그아웃</button>`;
    } else {
      bar.innerHTML = `<button type="button" class="account-btn" data-act="signup">회원가입</button>
        <button type="button" class="account-btn primary" data-act="login">로그인</button>`;
    }
  }
  bar.addEventListener('click', (e) => {
    const act = e.target.closest('[data-act]');
    if (!act) return;
    const name = act.dataset.act;
    if (name === 'logout') logout();
    else openDialog(name);
  });

  /* ---------- 창 (회원가입·로그인·내 기록) ---------- */
  const dialog = document.createElement('dialog');
  dialog.className = 'account-dialog';
  document.body.appendChild(dialog);
  // 창 안에서 누른 키가 시작 화면 북 조작(D F J K)으로 가지 않게 한다
  dialog.addEventListener('keydown', (e) => e.stopPropagation());
  dialog.addEventListener('close', () => document.body.classList.remove('in-account'));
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
    if (kind === 'records') dialog.innerHTML = recordsHtml();
    else {
      const f = FORMS[kind];
      dialog.innerHTML = `<form class="account-sheet" method="dialog" novalidate>
        <button type="button" class="account-x" aria-label="닫기" data-close>✕</button>
        <span class="eyebrow">${f.eyebrow}</span><h2>${f.title}</h2>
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
      renderBar();
      dialog.close();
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
      <p class="account-foot">최근 5판까지 남습니다. 2인 플레이는 1P 점수가 저장됩니다.</p>
    </div>`;
  }

  async function logout() {
    try { await call('logout', {}); } catch (_) { /* 쿠키만 지워지면 된다 */ }
    user = null;
    renderBar();
  }

  /* ---------- 게임이 끝나면 점수 보내기 ---------- */
  RT.account = {
    get user() { return user; },
    async submitScore(record) {
      if (!user) return null;
      try {
        const data = await call('scores', record);
        user = data.user;
        return user;
      } catch (e) {
        console.warn('점수 저장 실패:', e.message);
        if (/로그인/.test(e.message)) { user = null; renderBar(); }
        return null;
      }
    },
  };

  renderBar();
  if (online) {
    call('me').then((data) => { user = data.user; renderBar(); }).catch(() => { /* 서버 없음: 버튼만 둔다 */ });
  }
})();
