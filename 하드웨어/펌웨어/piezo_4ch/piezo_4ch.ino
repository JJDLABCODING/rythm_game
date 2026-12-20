// 리듬타운 피에조 4채널 — A0·A1·A2·A3 (각각 보호회로 R1 1MΩ · 제너 5.1V · R2 1kΩ 거쳐 연결)
// 치면 USB 시리얼로 "HIT n", 진동이 가라앉으면 "UP n" 을 보낸다 (n = 1~4 레인, 키 D·F·J·K 순서).
// 속도 115200 (한 줄 보내는 시간 약 0.6ms, 9600 이면 약 7ms) — 게임 아두이노 연결 속도(기본 115200)와 같아야 한다.
// 주의: 아두이노 IDE 시리얼 모니터가 열려 있으면 웹 페이지가 포트를 못 연다 — 닫고 쓸 것.

const int NUM = 4;
const int PINS[NUM] = {A0, A1, A2, A3};
const int LANE_BASE = 1;                 // 1P 우노는 1 (레인 1~4). 2P 용 두 번째 우노는 5 로 바꾼다 (레인 5~8)

int THRESHOLD[NUM] = {60, 60, 60, 60};   // 레인별 감도 (0~1023). 너무 예민하면 올리고, 안 잡히면 내림
const unsigned long LOCKOUT_MS = 50;     // 한 번 친 뒤 이 시간 동안은 다시 세지 않음 (잔진동)
const unsigned long WINDOW_US = 3000;    // 처음 신호 뒤 3ms 동안 네 패드의 가장 센 값을 모은다
const int CROSS_PCT = 50;                // 가장 센 패드의 50% 미만인 패드는 옆 패드 울림으로 보고 버림
                                         // (두 패드를 동시에 치는데 하나만 잡히면 낮추고, 옆 패드가 같이 잡히면 올림)
const bool SHOW_RAW = false;             // true 로 바꾸면 0.1초마다 "RAW a0 a1 a2 a3" 값을 보냄 (감도 맞출 때만)

bool down[NUM];
unsigned long hitAt[NUM];
unsigned long lastRawMs = 0;

// 핀을 바꿔 읽으면 앞 핀 값이 남아 섞인다 (1MΩ 이라 더 심함) — 한 번 버리고 두 번째 값을 쓴다
int readPin(int i) {
  analogRead(PINS[i]);
  return analogRead(PINS[i]);
}

void setup() {
  Serial.begin(115200);
  for (int i = 0; i < NUM; i++) {
    down[i] = false;
    hitAt[i] = 0;
  }
  Serial.println("READY");
}

void loop() {
  unsigned long now = millis();

  // 1) 뗌: 잠금 시간이 지나고 값이 감도 아래로 내려오면 UP
  for (int i = 0; i < NUM; i++) {
    if (down[i] && now - hitAt[i] >= LOCKOUT_MS && readPin(i) < THRESHOLD[i]) {
      down[i] = false;
      Serial.print("UP ");
      Serial.println(LANE_BASE + i);
    }
  }

  // 2) 타격: 쉬고 있는 패드 중 하나라도 감도를 넘었는지
  int peak[NUM];
  bool any = false;
  for (int i = 0; i < NUM; i++) {
    peak[i] = 0;
    if (!down[i]) {
      peak[i] = readPin(i);
      if (peak[i] >= THRESHOLD[i]) any = true;
    }
  }

  if (any) {
    // 3ms 동안 네 패드의 가장 센 값을 모은다 (옆 패드 울림과 진짜 타격을 구별하려고)
    unsigned long t0 = micros();
    while (micros() - t0 < WINDOW_US) {
      for (int i = 0; i < NUM; i++) {
        if (!down[i]) {
          int v = readPin(i);
          if (v > peak[i]) peak[i] = v;
        }
      }
    }

    int best = 0;
    for (int i = 0; i < NUM; i++) {
      if (peak[i] > best) best = peak[i];
    }

    unsigned long t = millis();
    for (int i = 0; i < NUM; i++) {
      if (!down[i] && peak[i] >= THRESHOLD[i] && (long)peak[i] * 100 >= (long)best * CROSS_PCT) {
        down[i] = true;
        hitAt[i] = t;
        Serial.print("HIT ");
        Serial.println(LANE_BASE + i);
      }
    }
  }

  // 감도 맞추기용 원시 값 (게임 시험 화면 기록 칸에 그대로 보인다)
  if (SHOW_RAW && now - lastRawMs >= 100) {
    lastRawMs = now;
    Serial.print("RAW");
    for (int i = 0; i < NUM; i++) {
      Serial.print(' ');
      Serial.print(readPin(i));
    }
    Serial.println();
  }
}
