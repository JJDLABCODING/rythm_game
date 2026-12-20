/*
 * 아두이노 연결: 우노 R3 가 USB 시리얼로 보내는 줄을 브라우저(Web Serial, 크롬·엣지)에서 받는다.
 *   RT.arduino   — 연결 관리 (connect/disconnect/on). 시험 화면을 닫아도 연결은 유지된다.
 *   RT.ArduinoLab — 시작 화면의 '아두이노 연결·시험' 화면.
 * 아두이노가 보내는 줄: READY(켜짐) · HIT n(레인 n 누름/타격) · UP n(뗌). n = 1~4 북 4개(2인은 1·2 = 1P, 3·4 = 2P). 5~8 은 같은 자리로 받는다.
 * 게임 화면(js/game.js onArduino)도 같은 연결을 구독해 HIT n 을 레인 키 입력으로 받는다.
 * 이 시험 화면의 북소리는 화면이 열려 있을 때만 낸다(게임 중에는 게임 타격음만).
 */
(function (root) {
  'use strict';
  const RT = (root.RT = root.RT || {});
  const nav = root.navigator || {};

  // ── 연결 관리 ──
  const arduino = {
    supported: 'serial' in nav,
    connected: false,
    ready: false,
    baud: 115200, // 펌웨어 Serial.begin 과 같아야 한다 (예전 시험 펌웨어는 9600 — 시험 화면에서 고를 수 있음)
    port: null,
    reader: null,
    keep: false,
    listeners: new Set(),

    on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
    emit(ev) { this.listeners.forEach((fn) => { try { fn(ev); } catch (e) { console.error(e); } }); },

    async connect(baud) {
      if (!this.supported) throw new Error('이 브라우저는 Web Serial 을 지원하지 않습니다');
      if (this.connected) return;
      const port = await nav.serial.requestPort(); // 사용자가 포트를 고른다(취소하면 NotFoundError)
      this.baud = baud || this.baud;
      await port.open({ baudRate: this.baud });
      this.port = port;
      this.connected = true;
      this.ready = false;
      this.emit({ type: 'status', text: `포트 열림 (속도 ${this.baud}) — 우노가 재시작하는 동안 1~2초 기다리세요` });
      this.readLoop();
    },

    async disconnect() {
      this.keep = false;
      if (this.reader) { try { await this.reader.cancel(); } catch (e) { /* 이미 끊김 */ } }
    },

    async readLoop() {
      this.keep = true;
      const decoder = new TextDecoder();
      let buf = '';
      while (this.port && this.port.readable && this.keep) {
        this.reader = this.port.readable.getReader();
        try {
          for (;;) {
            const { value, done } = await this.reader.read();
            if (done) break;
            buf += decoder.decode(value, { stream: true });
            let i;
            while ((i = buf.indexOf('\n')) >= 0) {
              this.handle(buf.slice(0, i));
              buf = buf.slice(i + 1);
            }
            if (buf.length > 200) buf = ''; // 줄바꿈 없는 쓰레기 값(속도 불일치 등)
          }
        } catch (e) {
          this.emit({ type: 'status', text: '읽기 오류: ' + e.message, bad: true });
          break;
        } finally {
          try { this.reader.releaseLock(); } catch (e) { /* 무시 */ }
          this.reader = null;
        }
      }
      // 읽기가 끝난 뒤(끊기 버튼·USB 빠짐) 여기서만 포트를 닫는다
      if (this.port) { try { await this.port.close(); } catch (e) { /* 무시 */ } }
      this.port = null;
      this.connected = false;
      this.ready = false;
      this.emit({ type: 'closed' });
    },

    handle(raw) {
      const line = raw.trim();
      if (!line) return;
      const t = performance.now();
      const m = /^(HIT|UP)\s*(\d+)?$/i.exec(line);
      if (m) {
        const lane = m[2] ? Number(m[2]) : 1;
        this.emit({ type: m[1].toUpperCase() === 'HIT' ? 'hit' : 'up', lane, raw: line, t });
      } else if (/^READY$/i.test(line)) {
        this.ready = true;
        this.emit({ type: 'ready', raw: line, t });
      } else {
        this.emit({ type: 'line', raw: line, t });
      }
    },
  };
  if (arduino.supported) {
    nav.serial.addEventListener('disconnect', (e) => {
      if (arduino.port && e.target === arduino.port) {
        arduino.emit({ type: 'status', text: 'USB 선이 빠졌습니다', bad: true });
        arduino.disconnect();
      }
    });
  }
  RT.arduino = arduino;

  // ── 시험 화면 ──
  const LANES = [
    { name: '청', color: '#3f7fcf' }, { name: '적', color: '#d2453b' },
    { name: '황', color: '#e8b53f' }, { name: '백', color: '#efe4cc' },
  ];
  const DRUM_KEY = 'rhythmtown.arduinoDrum';
  const bukList = () => (RT.HITS || []).filter((h) => h.group === 'buk');
  const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  class ArduinoLab {
    constructor() {
      this.el = document.getElementById('arduino-lab');
      this.openBtn = document.getElementById('open-arduino');
      this.reset();
      this.sound = true;
      this.drum = 'buk_big'; // 신호가 오면 낼 북 소리 (js/hits.js 의 북 묶음)
      try { const d = localStorage.getItem(DRUM_KEY); if (d && RT.HIT_BY_ID && RT.HIT_BY_ID[d]) this.drum = d; } catch (_) { /* 저장소 없음 */ }
      this.logLines = [];
      this.onKey = this.onKey.bind(this);
      arduino.on((ev) => this.onEvent(ev));
      this.updateOpenButton();
    }

    reset() {
      this.total = 0;
      this.counts = new Array(9).fill(0);
      this.lastHit = 0;
      this.downAt = {};
      this.gap = null;
      this.hold = null;
    }

    open() {
      if (RT.audio) {
        RT.audio.ensure(); // 버튼을 누른 순간에 소리를 켠다
        RT.audio.loadHits(bukList().map((h) => h.id)); // 북 녹음을 미리 받아 둔다
      }
      this.render();
      this.el.hidden = false;
      document.body.classList.add('in-lab');
      root.addEventListener('keydown', this.onKey);
      root.scrollTo(0, 0);
      this.el.querySelector('.lab-close').focus();
    }

    close() {
      root.removeEventListener('keydown', this.onKey);
      this.el.hidden = true;
      document.body.classList.remove('in-lab');
      if (this.openBtn) this.openBtn.focus();
    }

    onKey(e) {
      if (e.code === 'Escape') { e.preventDefault(); this.close(); }
    }

    updateOpenButton() {
      if (!this.openBtn) return;
      this.openBtn.textContent = arduino.connected
        ? '🔌 아두이노 연결됨 · 시험 화면 열기'
        : '🔌 아두이노 연결 · 신호 시험';
      this.openBtn.classList.toggle('on', arduino.connected);
    }

    statusText() {
      if (!arduino.supported) return ['이 브라우저는 아두이노 연결(Web Serial)을 지원하지 않습니다 — PC의 크롬 또는 엣지로 여세요', 'bad'];
      if (!arduino.connected) return ['연결 안 됨', 'wait'];
      if (!arduino.ready) return ['연결됨 · 아두이노 준비 기다리는 중', 'wait'];
      return ['연결됨 · 아두이노 준비됨 — 버튼을 눌러 보세요', 'ok'];
    }

    render() {
      const [st, cls] = this.statusText();
      const pad = (n) => {
        const l = LANES[(n - 1) % 4];
        return `<div class="ard-pad" data-lane="${n}" style="--c:${l.color}"><span class="ard-lamp"><b>${n}</b><small>${l.name}</small></span><span class="ard-count" data-count="${n}">${this.counts[n]}</span></div>`;
      };
      this.el.innerHTML = `
        <div class="lab-inner">
          <header class="lab-head">
            <div>
              <span class="eyebrow">ARDUINO</span>
              <h2 id="arduino-title">아두이노 연결 시험</h2>
              <p>우노 R3 버튼·센서 신호가 이 페이지까지 <b>제대로 오는지</b> 확인합니다. (연결해 두면 게임에서도 패드로 칠 수 있습니다)</p>
            </div>
            <button class="ghost lab-close" type="button">시작 화면으로</button>
          </header>

          <div class="ard-bar">
            <button type="button" class="ard-btn ard-connect"${arduino.connected || !arduino.supported ? ' disabled' : ''}>아두이노 연결</button>
            <button type="button" class="ard-btn off ard-disconnect"${arduino.connected ? '' : ' disabled'}>연결 끊기</button>
            <label class="ard-baud">속도 <select${arduino.connected ? ' disabled' : ''}>${[9600, 115200].map((b) => `<option${b === arduino.baud ? ' selected' : ''}>${b}</option>`).join('')}</select></label>
            <span class="ard-status ${cls}" aria-live="polite">${esc(st)}</span>
          </div>

          <div class="ard-rows">
            <div class="ard-row"><span class="ard-row-name">1P</span>${[1, 2, 3, 4].map(pad).join('')}</div>
            <div class="ard-row two"><span class="ard-row-name">2P</span>${[5, 6, 7, 8].map(pad).join('')}</div>
          </div>

          <div class="ard-stats">
            <div><b data-stat="total">${this.total}</b><span>받은 신호 (HIT)</span></div>
            <div><b data-stat="gap">${this.gap == null ? '-' : this.gap}</b><span>앞 신호와 간격 (ms)</span></div>
            <div><b data-stat="hold">${this.hold == null ? '-' : this.hold}</b><span>누르고 있던 시간 (ms)</span></div>
          </div>

          <div class="ard-tools">
            <button type="button" class="ard-btn off ard-reset">숫자·기록 지우기</button>
            <label><input type="checkbox" class="ard-sound"${this.sound ? ' checked' : ''}> 신호가 오면 북소리</label>
            <select class="ard-drum" aria-label="북 소리 고르기">${bukList().map((h) => `<option value="${h.id}"${h.id === this.drum ? ' selected' : ''}>${esc(h.name)} — ${esc(h.note)}</option>`).join('')}</select>
            <button type="button" class="ard-btn off ard-try">🥁 소리 들어 보기</button>
          </div>

          <pre class="ard-log" aria-label="받은 줄 기록">${esc(this.logLines.join('\n'))}</pre>

          <div class="ard-help">
            <b>연결 방법</b>
            <ol>
              <li>버튼 한쪽 다리 → 디지털 <b>2번</b>, 다른 다리 → <b>GND</b> (저항 필요 없음)</li>
              <li>아두이노에 <code>button_test.ino</code>를 올리고 <b>아두이노 IDE 시리얼 모니터는 닫기</b>(포트는 한 곳에서만 열림)</li>
              <li>위 <b>아두이노 연결</b> → 목록에서 포트(COM3 등) 선택 → <code>READY</code>가 뜨면 버튼 누르기</li>
            </ol>
            <p>아두이노가 보내는 줄: <code>READY</code> 켜짐 · <code>HIT 1</code> 누름 · <code>UP 1</code> 뗌 (숫자 1~4 = 북 4개. 2인 게임은 1·2번 북 = 1P, 3·4번 북 = 2P).
            글자가 깨지면 속도를 아두이노의 <code>Serial.begin</code> 값과 맞추세요. 포트 목록이 비면 충전 전용 USB 선인지 확인하세요.</p>
          </div>
        </div>`;

      const q = (s) => this.el.querySelector(s);
      q('.lab-close').addEventListener('click', () => this.close());
      q('.ard-connect').addEventListener('click', () => this.connect());
      q('.ard-disconnect').addEventListener('click', () => arduino.disconnect());
      q('.ard-reset').addEventListener('click', () => { this.reset(); this.logLines = []; this.render(); });
      q('.ard-sound').addEventListener('change', (e) => { this.sound = e.target.checked; });
      q('.ard-drum').addEventListener('change', (e) => {
        this.drum = e.target.value;
        try { localStorage.setItem(DRUM_KEY, this.drum); } catch (_) { /* 저장소 없음 */ }
        this.playDrum();
      });
      q('.ard-try').addEventListener('click', () => this.playDrum());
      const log = q('.ard-log');
      log.scrollTop = log.scrollHeight;
    }

    async connect() {
      const sel = this.el.querySelector('.ard-baud select');
      try {
        await arduino.connect(Number(sel.value));
      } catch (e) {
        if (e.name === 'NotFoundError') return; // 포트 고르기를 취소함
        this.log('연결 실패: ' + e.message + ' — 아두이노 IDE 시리얼 모니터가 열려 있으면 닫으세요');
      }
      this.refresh();
    }

    // 북소리: 게임 설정(타격음 끔·레인별 소리)과 상관없이 고른 북을 크게 낸다
    playDrum() {
      if (!RT.audio) return;
      try { RT.audio.ensure(); RT.audio.playHit(this.drum, 1); } catch (e) { /* 소리 장치 없음 */ }
    }

    log(text) {
      const d = new Date();
      const two = (x) => String(x).padStart(2, '0');
      const t = `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, '0')}`;
      this.logLines.push(`[${t}] ${text}`);
      if (this.logLines.length > 300) this.logLines.splice(0, this.logLines.length - 300);
      const el = !this.el.hidden && this.el.querySelector('.ard-log');
      if (el) { el.textContent = this.logLines.join('\n'); el.scrollTop = el.scrollHeight; }
    }

    // 연결 상태가 바뀌면 화면 위쪽만 다시 그리지 않고 전체를 다시 그린다(간단하게)
    refresh() {
      this.updateOpenButton();
      if (!this.el.hidden) this.render();
    }

    onEvent(ev) {
      const live = !this.el.hidden;
      const padEl = (n) => live && this.el.querySelector(`.ard-pad[data-lane="${n}"]`);
      if (ev.type === 'hit') {
        const n = ev.lane;
        this.total++;
        if (n >= 1 && n <= 8) this.counts[n]++;
        this.gap = this.lastHit ? Math.round(ev.t - this.lastHit) : null;
        this.lastHit = ev.t;
        this.downAt[n] = ev.t;
        this.log(ev.raw);
        if (this.sound && live) this.playDrum(); // 화면을 닫은 뒤(게임 중)에는 소리 내지 않는다
        const p = padEl(n);
        if (p) {
          p.classList.add('on');
          p.classList.remove('flash'); void p.offsetWidth; p.classList.add('flash');
          if (n > 4) this.el.querySelector('.ard-row.two').classList.add('seen');
        }
        if (live) {
          const c = this.el.querySelector(`[data-count="${n}"]`); if (c) c.textContent = this.counts[n] || 0;
          this.el.querySelector('[data-stat="total"]').textContent = this.total;
          this.el.querySelector('[data-stat="gap"]').textContent = this.gap == null ? '-' : this.gap;
        }
      } else if (ev.type === 'up') {
        const n = ev.lane;
        if (this.downAt[n]) { this.hold = Math.round(ev.t - this.downAt[n]); delete this.downAt[n]; }
        this.log(ev.raw);
        const p = padEl(n);
        if (p) p.classList.remove('on');
        if (live && this.hold != null) this.el.querySelector('[data-stat="hold"]').textContent = this.hold;
      } else if (ev.type === 'ready') {
        this.log('READY — 아두이노 준비됨');
        this.refresh();
      } else if (ev.type === 'line') {
        this.log('알 수 없는 줄: ' + ev.raw);
      } else if (ev.type === 'status') {
        this.log(ev.text);
        this.refresh();
      } else if (ev.type === 'closed') {
        this.log('연결 끊김');
        this.refresh();
      }
    }
  }

  RT.ArduinoLab = ArduinoLab;
})(typeof window !== 'undefined' ? window : globalThis);
