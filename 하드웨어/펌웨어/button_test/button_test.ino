// 리듬타운 버튼 1개 시험 — 버튼을 누르면 USB 시리얼로 "HIT 1" 을 보낸다
// 연결: 버튼 한쪽 다리 → 디지털 2번, 다른 쪽 다리 → GND (저항 필요 없음, 내부 풀업 사용)
// 속도 9600. 웹 테스트 페이지(하드웨어/시리얼테스트.html)와 같은 속도여야 한다.
// 주의: 아두이노 IDE 시리얼 모니터가 열려 있으면 웹 페이지가 포트를 못 연다 — 닫고 쓸 것.

const int BUTTON_PIN = 2;
const int LED_PIN = 13;                 // 보드의 L 표시 LED: 누르는 동안 켜짐
const unsigned long DEBOUNCE_MS = 20;   // 버튼 접점 떨림 무시 시간

bool pressed = false;
unsigned long changedMs = 0;

void setup() {
  pinMode(BUTTON_PIN, INPUT_PULLUP);    // 안 누르면 HIGH, 누르면 LOW
  pinMode(LED_PIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("READY");
}

void loop() {
  bool now = (digitalRead(BUTTON_PIN) == LOW);
  unsigned long t = millis();

  if (now != pressed && t - changedMs >= DEBOUNCE_MS) {
    pressed = now;
    changedMs = t;
    digitalWrite(LED_PIN, pressed ? HIGH : LOW);
    Serial.println(pressed ? "HIT 1" : "UP 1");
  }
}
