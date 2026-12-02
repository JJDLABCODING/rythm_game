"""브라우저 실행 검사 (선택): python3 tests/browser_smoke.py [스크린샷 폴더]

Playwright(파이썬)와 Chrome이 있어야 한다. 이 저장소를 임시 로컬 웹 서버(127.0.0.1, 빈 포트)로 열어
0) 타격음 시험실에서 녹음 타격음을 모두 불러오고 고른 묶음이 저장되는지, '고른 곡 같이 틀기'로 음원이 재생되는지,
1) 첫 곡 1인·하: 실제 키 입력 이벤트를 노트 시각에 보내 판정이 되는지,
2) Esc 일시정지·계속하기,
3) 가장 짧은 곡 2인·상 자동 연주(?auto=1)로 곡 끝까지 진행 후 결과 화면,
4) 곡마다 음원을 불러와 재생하며 자동 연주로 노트가 판정되는지 확인한다.
"""
import functools
import http.server
import pathlib
import sys
import threading
import time

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SONG_LABEL = 'label:has(input[name="song"][value="{}"])'
OUT = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None

# 페이지 안에서 노트 시각에 맞춰 키 이벤트를 보내는 스크립트
PRESS_NOTES = """
(count) => new Promise((resolve) => {
  const game = RT.currentGame;
  const pl = game.players[0];
  const codes = ['KeyD', 'KeyF', 'KeyJ', 'KeyK'];
  const all = pl.lanes.flat().sort((a, b) => a.time - b.time).slice(0, count);
  let i = 0;
  const errors = [];
  function tick() {
    const now = RT.audio.songTime(performance.now());
    while (i < all.length && now >= all[i].time - 0.004) {
      const n = all[i++];
      const code = codes[n.lane];
      window.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
      errors.push(Math.round((now - n.time) * 1000));
      setTimeout(() => window.dispatchEvent(new KeyboardEvent('keyup', { code, bubbles: true })), 40);
    }
    if (i < all.length) requestAnimationFrame(tick);
    else setTimeout(() => resolve({ counts: pl.counts, combo: pl.combo, offsetsMs: errors }), 300);
  }
  requestAnimationFrame(tick);
})
"""

def to_settings(page, url):
    """곡·인원·난이도 선택 화면까지 간다. 오프닝(Space → 타이틀 메뉴 → 설정)이 있는 디자인이면 그것을 지나간다."""
    page.goto(url)
    page.wait_for_load_state('load')
    if page.is_visible('#begin-intro'):
        page.keyboard.press('Space')
        page.wait_for_selector('#open-settings', state='visible', timeout=10000)
        page.wait_for_timeout(1100)  # 흰 화면이 걷히는 시간
        page.click('#open-settings')
    page.wait_for_selector('#start', state='visible', timeout=10000)
    page.wait_for_timeout(1700)  # 첫 진입 구름 커튼이 걷히는 시간


def shot(page, name):
    if OUT:
        OUT.mkdir(parents=True, exist_ok=True)
        page.screenshot(path=str(OUT / f'{name}.png'))


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def main():
    problems = []
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(QuietHandler, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    URL = f'http://127.0.0.1:{server.server_address[1]}/index.html'
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path='/usr/bin/google-chrome',
            args=['--autoplay-policy=no-user-gesture-required'],
        )
        page = browser.new_page(viewport={'width': 1280, 'height': 760})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        # 탭 아이콘(favicon.ico) 404 는 브라우저가 알아서 찾는 것이라 무시한다
        page.on('console', lambda m: errors.append(f'{m.text} {m.location.get("url", "")}') if m.type == 'error' and 'favicon.ico' not in str(m.location) else None)
        page.on('response', lambda r: errors.append(f'{r.status} {r.url}') if r.status >= 400 and not r.url.endswith('/favicon.ico') else None)

        # 0) 타격음 시험실: 녹음 소리를 모두 불러오고, 고른 소리가 저장되는지
        to_settings(page, URL)
        shot(page, '01-start')
        page.click('#open-lab')
        page.wait_for_timeout(800)
        lab = page.evaluate('() => [RT.audio.hitBuffers.size, RT.HITS.filter((h) => !h.synthOnly).length]')
        print('타격음 불러오기:', lab)
        if lab[0] != lab[1]:
            problems.append(f'타격음 파일을 다 불러오지 못함: {lab}')
        page.keyboard.press('KeyD')
        page.click('[data-preset="drum"]')
        kit = page.evaluate("() => JSON.parse(localStorage.getItem('rhythmtown.settings')).hitKit")
        if kit[0] != ['kick_sdb']:
            problems.append(f'타격음 묶음이 저장되지 않음: {kit}')
        shot(page, '01b-sound-lab')
        page.click('.lab-music')
        page.wait_for_function('() => RT.audio.source && RT.audio.source.buffer', timeout=20000)
        print('시험실 음악:', page.evaluate('() => +RT.audio.source.buffer.duration.toFixed(1)'), '초 음원 재생')
        page.click('.lab-music')
        page.click('[data-preset="mix"]')
        page.keyboard.press('Escape')

        songs = page.evaluate('() => RT.songs.map(s => ({id: s.id, length: s.length}))')
        print('곡 목록:', songs)
        first_id = songs[0]['id']
        short_id = min(songs, key=lambda s: s['length'])['id']

        # 1) 1인·하 키 입력 판정
        to_settings(page, URL)
        page.click(SONG_LABEL.format(first_id))
        page.click('label:has(input[name="players"][value="1"])')
        page.click('label:has(input[value="하"])')
        page.click('#start')
        page.wait_for_timeout(1200)
        shot(page, '02-countdown')
        page.wait_for_function('() => RT.currentGame && RT.currentGame.state === "playing"', timeout=30000)
        state = page.evaluate('() => [RT.currentGame.state, RT.audio.ctx.state]')
        print('시작 상태:', state)
        if state != ['playing', 'running']:
            problems.append(f'게임이 시작되지 않음: {state}')
        res = page.evaluate(PRESS_NOTES, 10)
        print('키 입력 10개 판정:', res['counts'], '연속', res['combo'], '누른 시각 오차(ms):', res['offsetsMs'])
        hits = res['counts']['perfect'] + res['counts']['great'] + res['counts']['good']
        if hits < 9:
            problems.append(f'정확히 누른 키가 판정되지 않음: {res["counts"]}')
        shot(page, '03-play-1p')

        # 2) 일시정지
        page.keyboard.press('Escape')
        page.wait_for_timeout(300)
        paused = page.evaluate('() => [RT.currentGame.state, RT.audio.ctx.state, !document.getElementById("pause-menu").hidden]')
        t1 = page.evaluate('() => RT.audio.songTime(performance.now())')
        page.wait_for_timeout(700)
        t2 = page.evaluate('() => RT.audio.songTime(performance.now())')
        shot(page, '04-pause')
        print('일시정지:', paused, '멈춘 동안 시간 변화', round(t2 - t1, 3))
        if paused != ['paused', 'suspended', True] or abs(t2 - t1) > 0.01:
            problems.append(f'일시정지 이상: {paused}, {t2 - t1}')
        page.keyboard.press('Escape')
        page.wait_for_timeout(500)
        if page.evaluate('() => RT.currentGame.state') != 'playing':
            problems.append('Esc로 계속하기 실패')

        # 2-1) 일시정지 → 처음부터 다시: 지난 판 시각 때문에 새 판 노트가 미리 '어이쿠' 처리되면 안 된다
        page.keyboard.press('Escape')
        page.wait_for_timeout(300)
        page.click('#pause-menu [data-act="restart"]')
        page.wait_for_timeout(600)
        again = page.evaluate('''() => { const g = RT.currentGame; const p = g.players[0];
          return { state: g.state, judged: p.judgedCount, now: +RT.audio.songTime(performance.now()).toFixed(2) }; }''')
        print('처음부터 다시:', again)
        if again['state'] != 'playing' or again['judged'] != 0 or again['now'] > 0:
            problems.append(f'처음부터 다시 후 노트가 미리 판정됨: {again}')
        page.click('#pause-button')
        page.click('text=시작 화면으로')
        page.wait_for_timeout(300)
        if not (page.is_visible('#start') or page.is_visible('#play-now')):   # 새 디자인은 타이틀 메뉴로 돌아간다
            problems.append('시작 화면으로 돌아가지 못함')

        # 3) 2인·상 자동 연주로 끝까지
        to_settings(page, URL + '?auto=1')
        page.click(SONG_LABEL.format(short_id))
        page.click('label:has(input[name="players"][value="2"])')
        page.click('label:has(input[value="상"])')
        page.click('#start')
        page.wait_for_function('() => RT.currentGame && RT.currentGame.state === "playing"', timeout=30000)
        page.wait_for_timeout(30000)
        shot(page, '05-play-2p-chorus')
        end = time.time() + 70
        while time.time() < end and page.evaluate('() => RT.currentGame.state') != 'finished':
            page.wait_for_timeout(1000)
        final = page.evaluate('() => RT.currentGame.players.map(p => ({score: p.score, counts: p.counts, maxCombo: p.maxCombo, total: p.total}))')
        print('2인 자동 연주 결과:', final)
        shot(page, '06-result-2p')
        if not page.is_visible('#result'):
            problems.append('결과 화면이 나오지 않음')
        for pl in final:
            if pl['counts']['miss'] > 0:
                problems.append(f'자동 연주인데 놓친 노트가 있음: {pl}')

        # 4) 원곡(음원) 곡: 음원을 불러와 재생하고 자동 연주로 판정되는지
        ids = page.evaluate('() => RT.songs.filter(s => s.kind === "audio").map(s => s.id)')
        for n, sid in enumerate(ids):
            to_settings(page, URL + '?auto=1')
            page.click(f'label:has(input[name="song"][value="{sid}"])')
            page.click(f'label:has(input[name="players"][value="{1 + n % 2}"])')
            page.click('label:has(input[value="중"])')
            page.click('#start')
            page.wait_for_function('() => RT.currentGame && RT.currentGame.state === "playing"', timeout=30000)
            # 전주가 조용한 곡은 첫 노트가 늦게 나온다: 노트 5개가 판정될 때까지(최대 40초) 기다린다
            try:
                page.wait_for_function('() => RT.audio.songTime(performance.now()) >= 8 && RT.currentGame.players.every(p => p.judgedCount >= 5)', timeout=40000)
            except Exception:
                pass
            info = page.evaluate("""() => { const g = RT.currentGame, a = RT.audio;
              const t = a.songTime(performance.now());
              return { title: g.song.title, playing: !!(a.source && a.source.buffer), bufSec: a.source ? +a.source.buffer.duration.toFixed(2) : 0,
                       songTime: +t.toFixed(2), counts: g.players.map(p => p.counts), judged: g.players.map(p => p.judgedCount) }; }""")
            shot(page, f'07-audio-{sid}')
            print('원곡 재생:', info)
            if not info['playing'] or info['songTime'] < 8:
                problems.append(f'{sid}: 음원이 재생되지 않음 {info}')
            for c, j in zip(info['counts'], info['judged']):
                if j < 5 or c['miss'] > 0:
                    problems.append(f'{sid}: 자동 연주 판정 이상 {info}')
            page.keyboard.press('Escape')
            page.wait_for_timeout(300)
            page.click('text=시작 화면으로')

        if errors:
            problems.append('브라우저 오류: ' + ' | '.join(errors))
        browser.close()
    server.shutdown()

    if problems:
        print('\n문제:')
        for pr in problems:
            print(' -', pr)
        sys.exit(1)
    print('\n브라우저 검사 통과')


if __name__ == '__main__':
    main()
