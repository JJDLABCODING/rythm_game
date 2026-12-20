// 리듬타운 1채널 피에조 시험 — A0 (보호회로 R1 1MΩ · 제너 5.1V · R2 1kΩ 거쳐 연결)
// 시리얼 모니터 속도 9600 — 치면 "HIT", 1초 동안 안 치면 "no hit"

const int PIN = A0;
const int THRESHOLD = 60;              // 이 값 이상이면 침 (0~1023) — 너무 예민하면 올리고, 안 잡히면 내림
const unsigned long LOCKOUT_MS = 50;   // 한 번 친 뒤 이 시간 동안은 다시 세지 않음 (잔진동)

unsigned long lastHitMs = 0;
unsigned long lastPrintMs = 0;

void setup() {
  Serial.begin(9600);
  Serial.println("ready");
}

void loop() {
  int v = analogRead(PIN);
  unsigned long now = millis();

  if (v >= THRESHOLD && now - lastHitMs >= LOCKOUT_MS) {
    Serial.println("HIT");
    lastHitMs = now;
    lastPrintMs = now;
  }

  if (now - lastPrintMs >= 1000) {
    Serial.println("no hit");
    lastPrintMs = now;
  }
}
