# IMPLEMENTATION_PLAN.md — Perception Engine 구현 계획 (초보자용 안내)

> 이 문서는 `ARCHITECTURE.md`(설계 결정)를 실제로 어떤 순서로, 어떤 파일부터 만들지 정리한 **실행 계획**이다.
> 코드는 아직 없다. Step 1부터 순서대로 하나씩 만들고, 매 Step마다 "진짜 되는지" 눈으로 확인한 다음 다음 Step으로 넘어간다.

---

## 0. 이 문서를 읽는 법

개발이 처음이라면 아래 순서로 읽으면 된다:

1. **1장**: 우리가 결국 뭘 만드는지 그림으로 이해
2. **2장**: 왜 하필 이 순서로 만드는지 (원칙)
3. **3장**: 처음 보는 기술 이름들이 각각 뭘 하는 물건인지
4. **4장**: 완성됐을 때 폴더가 어떤 모습일지
5. **5장**: Step 1부터 Step 10까지, 각 Step에서 뭘 만들고 어떻게 확인하는지

막히는 부분이 있으면 해당 Step만 다시 천천히 설명해달라고 하면 된다.

---

## 1. 큰 그림: 결국 뭘 만드는가

물리적으로는 이런 배치다: 테이블 위 웹캠 1대 + 마이크 1개 + 그 옆에서 화면을 보는 연구자 노트북.

```
[웹캠/마이크]                     [백엔드 서버]                    [연구자 화면 (React)]
 브라우저에서                      Node.js                          Session Console
 getUserMedia로                   - 영상/음성 저장                   Timeline Inspector
 캡처 --(실시간 전송)-->            - 이벤트 버스                --(실시간 이벤트)-->
                                  - 사진/대화 분석(처음엔 가짜)
                                  - 인물별 정보 저장
                                        |
                                        v
                                 [데이터 폴더 (파일로 저장)]
```

중요한 전제: **지금 단계에서는 AI가 진짜로 사진을 인식하거나 대화를 알아듣지 않는다.** 대신 "가짜(mock) 응답"을 주는 스텁으로 전체 배관(파이프)이 잘 이어지는지부터 만든다. 진짜 AI(Vision 모델, Whisper STT)는 제일 마지막 Step에서 끼워 넣는다.

**왜 이렇게 하는가**: 처음부터 진짜 AI를 붙이면, 뭔가 안 될 때 "배관이 잘못됐나? 모델이 잘못됐나?"를 구분할 수 없다. 가짜 응답으로 배관부터 검증하면 문제 범위가 항상 명확하다. 이건 `ARCHITECTURE.md` 4장에서 정한 "모델 호출은 교체 가능한 어댑터"라는 원칙을 실제 개발 순서에 그대로 적용한 것이다. `.env.example`에 이미 있던 `VISION_ADAPTER=mock` / `STT_ADAPTER=mock` 힌트도 같은 이유다.

---

## 2. 왜 이 순서로 만드는가 (개발 원칙 3가지)

1. **가짜부터, 진짜는 맨 나중에.** 위에서 설명한 이유.
2. **매 Step마다 눈으로 확인 가능해야 한다.** "코드는 다 짰는데 뭐가 되는지 모르겠다"는 상태를 만들지 않는다. Step이 끝나면 브라우저를 열어서 뭔가 눈에 보이는 변화를 확인한다.
3. **연구자 화면(Inspector)이 참여자 화면보다 먼저 나온다.** 이 프로젝트엔 애초에 참여자용 화면이 없다(테이블+사진+침묵하는 AI가 전부). 우리가 만드는 유일한 화면은 연구자용 계기판이므로, 예쁘게 꾸미는 데 시간 쓰지 않고 "지금 상태를 보여주는 것" 자체에 집중한다.

---

## 3. 처음 보는 기술 이름 설명 (각 1~2문장)

| 기술 | 뭘 하는 것인가 | 왜 이걸 골랐나 |
|---|---|---|
| Node.js + Express | 서버 프로그램. 요청을 받아 처리하고 응답한다 | legacy 코드와 같은 조합이라 참고하기 쉽다 |
| React + Vite | 화면(연구자 Inspector)을 만드는 도구 | legacy `frontend/`와 동일한 조합, 새로 배울 게 적다 |
| **Socket.IO** | 서버 ↔ 브라우저가 새로고침 없이 실시간으로 메시지를 주고받게 해주는 라이브러리 | 우리 시스템은 "지금 이 순간 뭐가 인식됐는지"를 실시간으로 보여줘야 하므로 일반 REST 요청(fetch)만으로는 부족하다. 더 기본적인 `ws` 라이브러리도 있지만, Socket.IO는 연결이 끊겼을 때 자동으로 재연결해주는 등 초보자가 신경 쓰지 않아도 되는 부분을 대신 처리해줘서 이번 선택으로는 더 낫다 |
| `EventEmitter` (Node 내장) | "이벤트 버스" 역할. 어떤 코드가 "이런 일이 있었다"고 외치면(emit), 관심 있는 다른 코드가 그걸 듣는다(on/subscribe) | 별도 설치가 필요 없고, `ARCHITECTURE.md`에서 정한 "이벤트 버스" 개념을 가장 단순하게 구현하는 방법이다. Kafka 같은 진짜 메시지 브로커는 지금 필요 없다 |
| JSONL 파일 (`events.jsonl`) | 데이터베이스 대신, 한 줄에 이벤트 하나씩 텍스트로 계속 추가(append)하는 저장 방식 | 세션 하나를 통째로 "다시 재생(replay)"할 수 있어야 하는데, 한 줄씩 쌓인 로그 파일은 위에서부터 다시 읽으면 그대로 재생이 된다. DB 설치·설정을 배울 필요가 없다 |
| `getUserMedia` / `MediaRecorder` (브라우저 내장) | 브라우저에서 웹캠·마이크에 접근해서 영상/음성을 가져오는 표준 기능 | Node.js는 카메라에 직접 접근하려면 복잡한 별도 프로그램이 더 필요하다. 반면 브라우저는 이미 카메라 접근 기능이 내장돼 있고 어디서나 잘 동작한다. 그래서 "캡처"는 브라우저 탭 하나가 담당하고, 그 결과만 서버로 실시간 전송한다 |

---

## 4. 최종 폴더 구조 (한 번에 다 만들지 않고, Step마다 하나씩 채워나감)

```
/backend
  server.js                     # Express + Socket.IO 서버 시작점
  /src
    /session                    # 세션 생성/시작/종료 (Step 2)
    /sense                       # 웹캠/마이크 스트림 수신 + 저장 (Step 3)
    /bus                         # 이벤트 버스(EventEmitter) + JSONL 로그 저장 (Step 5)
    /perceive
      /scene                     # Photo Watcher + Analyzer, 지금은 mock (Step 6)
      /speech                    # STT, 지금은 mock (Step 7)
    /ground                      # 발화 → 인물 연결 규칙 (Step 8)
    /structure                   # 인물별 정보 누적 저장 (Step 9)
    /adapters
      /vision                    # mock → real (Step 10)
      /speech                    # mock → real (Step 10)
  /data
    /sessions/<세션id>/
      session.json
      events.jsonl
      memory.json                # 인물별 누적 정보
      media/                     # 원본 영상/음성 파일

/frontend
  /src
    /session-console             # 세션 생성/시작/종료 화면 (Step 2)
    /raw-feed-monitor             # 웹캠/마이크 캡처 + 서버로 전송 (Step 3)
    /timeline-inspector           # 실시간/재생 다중 트랙 화면 (Step 4, 이후 계속 확장)
    /lib/socket.js                # Socket.IO 클라이언트 연결 헬퍼
```

---

## 5. 단계별 계획

### Step 1 — 프로젝트 뼈대 만들기 ✅ 완료
- **목표**: `/backend`와 `/frontend`가 각각 "일단 켜지는" 상태로 만든다.
- **내용**: `backend`에 Express 서버(`GET /api/health`만 있는 상태), `frontend`에 Vite+React 앱(빈 화면에 글자 하나) 생성.
- **확인 방법**: `http://localhost:3002/api/health` 접속 시 `{ ok: true }` 응답 확인. `http://localhost:5173` 접속 시 화면에 글자가 뜨는지 확인. (포트 3001은 별도의 다른 프로젝트 `m2mTable-mvp2`가 쓰고 있어서, 이 프로젝트는 3002를 사용한다.)
- **관련 설계**: ARCHITECTURE.md 6장(Backend/Frontend 기본 형태).

### Step 2 — Session Console: 세션 생성/시작/종료 ✅ 완료
- **목표**: 연구자가 "세션 ID"를 입력하고 시작/종료 버튼을 누르면 세션 폴더(`/backend/data/sessions/<id>/session.json`)가 생기고 상태가 바뀐다.
- **내용**: REST API 3개(`POST /api/session/create`, `POST /api/session/:id/start`, `POST /api/session/:id/stop`) + React 폼 화면.
- **확인 방법**: 화면에서 세션 ID를 입력하고 "생성" 누르면 `session.json` 파일이 실제로 생기는지 확인.
- **관련 설계**: ARCHITECTURE.md 2장(Session Console), 6장.

### Step 3 — Sense: 웹캠/마이크를 서버로 실시간 전송 ✅ 완료
- **목표**: 브라우저에서 캡처한 영상/음성이 서버로 전송되고, 서버가 그걸 파일로 저장한다.
- **내용**: `raw-feed-monitor`에서 `getUserMedia`로 캡처 → `MediaRecorder`로 잘게 잘라 → Socket.IO로 서버 전송 → 서버는 `media/` 폴더에 저장 + "프레임/오디오 청크 받음" 이벤트만 콘솔에 출력(아직 분석 없음).
- **확인 방법**: 세션 시작 후 웹캠 앞에서 손을 흔들면, 서버 콘솔에 "청크 받음" 로그가 계속 찍히는지 확인. 세션 종료 후 `media/` 폴더에 파일이 저장돼 있는지 확인.
- **관련 설계**: ARCHITECTURE.md 3장 1번(Sense).

### Step 3.5 — Sense 입력 방식 2가지 지원 (카메라 / 사진 업로드) ✅ 완료
- **목표**: 웹캠으로 계속 관찰하는 방식 대신, 사진 파일을 직접 업로드해서 인식시키는 방식도 선택할 수 있게 한다. (예: 웹캠이 없는 환경에서 테스트하거나, 특정 사진으로 반복 테스트하고 싶을 때)
- **내용**: `SenseInput`이 "웹캠으로 인식" / "🖼️ 사진 업로드" 두 버튼으로 모드를 전환. 업로드 모드는 `POST /api/session/:id/upload-photo`(multer)로 한 장을 받아 `media/photo-<timestamp>.jpg`로 저장. 두 모드 모두 세션이 "진행 중"일 때만 동작.
- **확인 방법**: 두 모드를 각각 켜보고 `media/` 폴더에 `capture.webm`(카메라) 또는 `photo-*.jpg`(업로드)가 저장되는지 확인.
- **비고**: 아직 Photo Analyzer(사진 속 인물 수 인식)는 만들지 않았으므로, 이 단계는 "입력 방법 선택"까지만 다룬다. 실제 인물 인식은 Step 6에서 다룬다 — 그때는 두 입력 방식 모두 같은 Analyzer 로직을 공유하게 된다(ARCHITECTURE.md 3장 2번 참고: Analyzer는 "사진이 어디서 왔는지"와 무관하게 동작해야 함).

### Step 3.6 — Photo Analyzer (mock) 미리 맛보기 ✅ 완료
- **왜 순서를 당겼는가**: 원래 계획은 Step 4(Timeline Inspector) → Step 5(Event Bus) → Step 6(Photo Analyzer) 순서였지만, "Vision 인식이 실제로 되는지"를 눈으로 빨리 확인하고 싶다는 요청이 있어 Analyzer의 mock 버전만 먼저 만들었다. 이 부분이 ARCHITECTURE.md 8장에서 말한 "가장 큰 기술적 리스크" 지점이라 먼저 감을 잡아보는 것이 합리적이라고 판단.
- **목표**: 업로드한 사진을 화면에 다시 보여주고, 그 위에 "인식된 인물" 위치(bbox)를 겹쳐서 그린다. 단, 진짜 Vision 모델은 아직 없고 랜덤한 가짜(mock) 결과다.
- **내용**:
  - `backend/src/perceive/scene/analyzer.js` — `analyzePhoto()`가 2~3명을 랜덤하게 만들어내고, 각 인물의 bbox를 사진 크기에 대한 **비율(0~1)** 로 반환. (실제 픽셀 크기를 몰라도 되고, 나중에 진짜 모델 결과로 교체하기도 쉬움)
  - `upload-photo` 응답에 `analysis` 필드로 이 결과를 포함해서 같이 돌려줌.
  - `server.js`에 `/sessions` 정적 경로 추가 → 브라우저가 업로드된 사진을 직접 볼 수 있음.
  - `PhotoUploadPanel.jsx`가 업로드 성공 후 사진을 `<img>`로 보여주고, bbox 비율만큼 절대위치(`position: absolute`, %) div를 겹쳐서 빨간 박스 + 라벨(person-1, person-2...)로 표시. "가짜(mock) 결과"라고 화면에 명시.
- **확인 방법**: 사진을 업로드하면 그 사진이 화면에 뜨고, 그 위에 랜덤한 개수의 빨간 박스가 겹쳐 보이는지 확인. 새로고침 없이 다시 업로드하면 인물 수가 매번 랜덤하게 바뀌는지도 확인.
- **관련 설계**: ARCHITECTURE.md 3장 2번(Perceive:Scene, Photo Analyzer), 4장(모델 호출은 mock/real 교체 가능한 어댑터).
- **아직 안 한 것**: 진짜 Vision 모델 연동(Step 10), 카메라 모드에서 자동으로 사진을 감지해 분석을 트리거하는 것(Photo Watcher, 아직 없음 — 지금은 "업로드"라는 명시적 행동이 트리거), Person 엔티티를 세션 전체에 걸쳐 누적 저장하는 것(Step 9, Structure).

### Step 4 — Timeline Inspector 뼈대: 실시간 확인 화면 ✅ 완료
- **목표**: 연구자 화면에서 "서버가 지금 실제로 무엇을 받고 처리했는지"를 실시간으로 볼 수 있게 한다.
- **내용**:
  - `backend/src/bus/inspectorBus.js` — `publish(type, payload)` 하나만 호출하면 되는 작은 이벤트 버스(Node 내장 `EventEmitter` 사용). Step 5(Event Bus + JSONL 로그)의 축소판 미리보기.
  - `senseSocket.js`(캡처 시작/청크 수신/캡처 종료)와 `senseRoutes.js`(사진 업로드+인식 완료)에서 이 버스에 발행하도록 연결.
  - `server.js`가 버스 이벤트를 받아 `io.emit('inspector:event', ...)`로 접속한 모든 프론트엔드에 실시간 전달.
  - `frontend/src/timeline-inspector/TimelineInspector.jsx` — `inspector:event`를 구독해서 최근 30개를 시간 역순 목록으로 표시.
- **확인 방법**: 카메라 모드로 세션을 진행하면 "캡처 시작" → "청크 수신(누적 N개, K KB)"이 실시간으로 쌓이는지, 사진을 업로드하면 "사진 업로드 + 인식 완료" 이벤트가 뜨는지 확인. 프론트엔드가 자체적으로 세는 "전송된 청크" 숫자와 서버가 확인해준 숫자가 일치하는지도 확인.
- **관련 설계**: ARCHITECTURE.md 2장(Timeline Inspector), 3장 6번(Event Bus), 6장(WebSocket 레이어).
- **원래 계획과 다르게 조정한 부분**: 원래 계획에 있던 "오디오 레벨"은 넣지 않았다. 실제 음량을 서버에서 계산하려면 webm 오디오를 디코딩해야 해서 이 단계 범위를 벗어난다고 판단했고, 대신 "서버가 실제로 청크를 받았다는 것 자체"를 실시간으로 확인하는 데 집중했다 — 이게 이 단계의 진짜 목적("파이프가 살아있는지 확인")에 더 맞다고 봤다.

### Step 5 — Event Bus + 로그 저장 ✅ 완료
- **목표**: 지금까지 여기저기 흩어져 있던 "무슨 일이 있었다"는 신호들을 하나의 통로(EventEmitter)로 모으고, 세션 폴더의 `events.jsonl`에 순서대로 기록한다.
- **내용**:
  - `backend/src/bus/eventLog.js` — `appendEventToLog(event)`가 `event.sessionId` 기준으로 `data/sessions/<id>/events.jsonl`에 한 줄씩 추가(append-only, 다시 읽고 고쳐쓰지 않음).
  - `server.js`에서 버스 이벤트가 발생할 때마다 `io.emit(...)`(Step 4, 실시간 화면 표시)과 `appendEventToLog(...)`(이번 Step, 파일 저장)를 같이 호출.
  - `sessionService.js`의 `createSession`/`startSession`/`stopSession`도 이 버스에 발행하도록 연결 — 그래서 `events.jsonl`이 Sense 활동뿐 아니라 세션의 생성부터 종료까지 전체 히스토리를 담는다.
- **확인 방법**: 세션을 생성→시작→(카메라/업로드 사용)→종료까지 진행한 뒤 `events.jsonl`을 열어보면, `session:created` → `session:started` → `sense:*` 이벤트들 → `session:stopped` 순서로 한 줄씩 쌓여 있고, 각 줄이 유효한 JSON인지 확인.
- **관련 설계**: ARCHITECTURE.md 3장 6번(Event Bus), 1장("read-modify-write 대신 append-only").
- **참고**: Step 4에서 이미 `inspectorBus.js`(pub/sub 통로)를 만들어뒀기 때문에, 이번 Step은 그 통로에 "파일에도 남기기"라는 구독자 하나를 추가한 것에 가깝다 — 새로 만든 코드가 예상보다 적은 이유.

### Step 6 — Perceive:Scene (지금은 Mock) — Step 3.6에서 대부분 선행 완료 ✅
- **목표**: "사진이 놓였다"는 상황을 흉내 내고, 그 사진에 인물이 몇 명 있는지 가짜로 알려준다.
- **원래 계획**: "사진 놓기 시뮬레이션" 버튼(가짜 Watcher) → 미리 정해둔 인물 수(가짜 Analyzer) 이벤트 발행.
- **실제로 된 것**: Step 3.6에서 사용자 요청으로 먼저 만든 실제 사진 업로드 기능이 사실상 "가짜 Watcher"보다 낫다 — 버튼으로 흉내내는 대신, 진짜 사진을 업로드하면 그게 곧 "새 사진 감지됨" 트리거가 된다. `analyzer.js`가 랜덤한 인물 수 + bbox를 만들어주는 것도 이미 완료. Step 5에서 이 이벤트(`sense:photo-uploaded`)가 `events.jsonl`에도 남도록 연결까지 끝났다.
- **남은 차이점**: 지금은 "업로드"라는 명시적 행동이 트리거다. 원래 설계(ARCHITECTURE.md)가 말하는 진짜 Photo Watcher(카메라 영상에서 자동으로 "사진이 새로 놓였다"를 감지하는 것)는 아직 없다 — 이건 실제 Vision 모델이 붙는 Step 10과 함께, 혹은 그 이후 별도로 다룬다.
- **관련 설계**: ARCHITECTURE.md 3장 2번(Perceive:Scene, Watcher/Analyzer 이원 구조).

### Step 7 — Perceive:Speech (지금은 Mock) ✅ 완료
- **목표**: 실제 음성 인식 대신, 몇 초마다 미리 정해둔 문장을 "지금 이 사람이 말했다"는 이벤트로 발행한다.
- **내용**:
  - `backend/src/perceive/speech/mockSpeech.js` — `startMockSpeech(sessionId)`가 4초마다 미리 정해둔 문장 중 하나를 랜덤으로 골라 `perceive:speech` 이벤트로 발행(`{ text, message }`). `stopMockSpeech(sessionId)`는 타이머를 멈춘다.
  - `server.js`가 버스에서 `session:started`/`session:stopped` 이벤트를 감지해서 이 시작/종료 함수를 자동으로 호출 — 카메라/업로드 모드와 무관하게, 세션이 "진행 중"인 동안에는 항상 가짜 발화가 흐른다.
- **확인 방법**: 세션 진행 중 Timeline Inspector에 "🗣️ ..." 이벤트가 청크 수신 이벤트와 자연스럽게 섞여서 실시간으로 흘러가는지 확인. 세션을 종료한 뒤에는 더 이상 새 발화 이벤트가 생기지 않는지(타이머가 실제로 멈췄는지)도 확인.
- **관련 설계**: ARCHITECTURE.md 3장 3번(Perceive:Speech).
- **참고**: Step 4~5에서 만든 이벤트 버스 덕분에, 이번에도 새 발행자 하나만 추가하면 됐다 — Timeline Inspector와 `events.jsonl` 저장 쪽은 코드를 전혀 건드리지 않았는데도 자동으로 새 이벤트 타입을 받아 처리했다.

### Step 8 — Ground: 발화를 인물에 연결하기 ✅ 완료
- **목표**: Step 6의 "지금 인식된 인물들"과 Step 7의 "지금 나온 발화"를 연결하는 가장 단순한 규칙을 만든다.
- **내용**:
  - `senseRoutes.js`가 발행하는 `sense:photo-uploaded` 이벤트에 `people`(personId + bbox 배열)을 포함하도록 수정.
  - `backend/src/ground/ground.js` — 세션별로 "가장 최근에 인식된 인물 목록"을 기억하다가, `perceive:speech` 이벤트가 오면 그 인물 전체를 후보로 삼아 `ground:linked` 이벤트를 발행. 인물이 아직 하나도 없으면 "연결하지 못함"이라고 명시. 규칙은 `ARCHITECTURE.md` 8장에서 이미 정한 대로: 단정하지 않고 **후보 집합 + confidence**(인원수분의 1)로 기록.
  - `server.js`에서 이벤트 버스 구독 순서를 조정 — "원본 이벤트 로그 기록"이 "Ground의 파생 이벤트 발행"보다 먼저 등록되도록 해서, `events.jsonl`에 `perceive:speech`가 그걸 연결한 `ground:linked`보다 항상 먼저 기록되게 함(같은 버스에 동기적으로 재귀 발행되므로 등록 순서가 곧 로그 순서가 됨).
- **확인 방법**: 사진 업로드 전에는 발화가 나와도 "아직 인식된 인물이 없어 연결하지 못함"이 뜨고, 사진 업로드 후에는 "person-1, person-2 후보로 연결됨 (각 0.5)"처럼 인원수에 맞는 confidence로 뜨는지 확인. `events.jsonl`에서 발화-연결 순서가 논리적으로 맞는지도 확인.
- **관련 설계**: ARCHITECTURE.md 3장 4번(Ground), 8장(모호성 인정 — "후보 사진 집합"을 "후보 인물 집합"으로 정정했던 부분이 정확히 여기서 그대로 구현됨).
- **표현 정정 (Step 9 이후 발견)**: 실제 대화는 "사진 주인"과 "사진 정보가 없는 상대방" 두 사람이 나누고, 사진 속 인물(person-N)은 화자가 아니라 **이야기의 대상**이다. `ARCHITECTURE.md`는 처음부터 이렇게("이 발화가 이 인물에 관한 것") 정확히 설계돼 있었지만, 구현 당시 코드 주석과 이벤트 메시지가 "누가 말했는지 몰라서"처럼 화자 식별로 잘못 읽히게 쓰여 있었다. 로직(후보 전체에 confidence 균등 배분)은 애초에 옳았고 바뀌지 않았다 — `ground.js`의 주석과 `ground:linked` 메시지 문구("...에 대한 이야기로 추정"), `PersonPanel.jsx`의 안내 문구만 정정했다.

### Step 9 — Structure: 인물별 정보 누적 저장 ✅ 완료
- **목표**: Ground가 만든 연결을 인물별로 차곡차곡 쌓아서 `memory.json`에 저장하고, Timeline Inspector와는 별도의 화면에서 "이 인물: 지금까지 나온 이야기 목록"을 볼 수 있게 한다.
- **사전 작업 (버그 수정)**: mock analyzer가 사진마다 `person-1`, `person-2`처럼 번호를 새로 매기다 보니, 사진을 두 번 업로드하면 서로 다른 사람인데 같은 ID로 겹치는 문제가 있었다. `analyzePhoto(photoId)`가 업로드 파일명을 받아 `${photoId}-person-1`처럼 세션 전체에서 고유한 ID를 만들도록 먼저 고쳤다.
- **내용**:
  - `backend/src/structure/structureService.js` — 세션별로 `{ persons: { [personId]: { photoFilename, bbox, episodes: [] } } }` 형태를 메모리에 들고 있다가 `sense:photo-uploaded`(인물 등록)와 `ground:linked`(에피소드 추가)에 반응해 갱신하고, 매번 세션 폴더의 `memory.json`에 저장.
  - `frontend/src/structure/PersonPanel.jsx` — Timeline Inspector와 나란히 배치된 **별도 패널**. 같은 `inspector:event` 스트림을 구독해서, 인물마다 카드 하나(사진 속 그 인물 위치에 빨간 박스 + 지금까지 연결된 이야기 목록)를 실시간으로 그린다.
- **확인 방법**: 사진을 두 번(서로 다른 시점에) 업로드해서 인물이 총 6명(3명+3명)이 되는지, 각 카드가 자기 사진과 자기 이야기만 갖고 있는지, 두 번째 사진을 올린 뒤로는 새 발화가 **두 번째 사진 인물에게만** 계속 연결되는지 확인. `memory.json` 파일도 직접 열어서 구조 확인.
- **관련 설계**: ARCHITECTURE.md 3장 5번(Structure, Person-primary Memory Unit), 2장(연구자 화면은 시간축 하나가 아니라 목적에 따라 나눌 수 있다는 원칙 — Timeline Inspector는 "무슨 일이 있었는지", Person Panel은 "지금 무엇을 알고 있는지").

### Step 10 — Mock을 진짜로 교체
- **목표**: 여기까지 배관이 다 검증됐으니, 이제 진짜 AI를 하나씩 끼운다. Vision과 Speech는 필요 조건(비용, 구조 변경 범위)이 달라서 두 개의 하위 단계로 나눠 진행한다.
- **관련 설계**: ARCHITECTURE.md 4장(어댑터 원칙), Decision Log.

#### Step 10a — Vision(Photo Analyzer)을 진짜로 교체 ✅ 완료
- **선정한 모델**: `@tensorflow/tfjs-node` + `@tensorflow-models/coco-ssd`. 무료, 서버에서, 오프라인으로 동작하고 API 키가 필요 없다. 흥미롭게도 legacy 프론트엔드(`frontend/package.json`)에 이 두 패키지가 이미 설치돼 있었는데 실제로는 한 번도 연결되지 않은 죽은 의존성이었다 — 이번에 제대로 연결했다.
- **내용**:
  - `backend/src/adapters/vision/mockVisionAdapter.js` / `realVisionAdapter.js` — 둘 다 `detectPeople() → Promise<[{bbox}]>` 같은 모양으로 통일. real은 coco-ssd로 `class === "person"`만 걸러내고 픽셀 bbox를 0~1 비율로 정규화.
  - `backend/src/perceive/scene/analyzer.js` — 더 이상 직접 가짜 데이터를 만들지 않고, `config.js`의 `VISION_ADAPTER` 값에 따라 두 어댑터 중 하나를 골라 호출하는 오케스트레이터 역할만 한다.
  - `senseRoutes.js`가 이제 어댑터 호출이 비동기(real 모드에서 모델 추론 시간이 걸림)이므로 `async`로 수정.
  - 프론트엔드(`PhotoUploadPanel.jsx`)도 `analysis.mock` 값에 따라 "가짜(mock) 결과"/"실제 Vision 모델 결과"를 구분해서 표시.
- **확인 방법**:
  - **회귀 확인**: `VISION_ADAPTER=mock`(기본값)으로 기존 흐름이 그대로 동작하는지 확인.
  - **실제 확인**: `VISION_ADAPTER=real`로 legacy의 실제 인물 사진(`source files/4people.jfif`, 4명이 나온 사진)을 업로드 → 정확히 4명 인식, bbox가 사진 속 각 인물 위치에 실제로 맞게 그려지는 것을 스크린샷으로 확인. `mock: false`도 응답에서 확인.
  - **(주의) 이후 coco-ssd의 한계가 드러나 다른 모델로 교체됨** — 바로 아래 "Step 10a 보완" 참고.
- **아직 안 한 것**: 카메라 영상에서 자동으로 사진을 감지하는 Photo Watcher(여전히 "업로드"가 트리거), bbox 신뢰도가 낮은 감지 결과를 걸러내는 것 외의 후처리(예: 겹치는 박스 병합).

#### Step 10a 보완 — Vision 모델을 coco-ssd → 얼굴 인식(Human)으로 교체 ✅ 완료
- **문제 발견**: 실사용 중 3명이 어깨동무하고 붙어 앉은 단체 사진을 올렸더니 2명만 인식됨(가운데 인물 누락). coco-ssd는 "몸 전체"를 찾는 범용 사물 인식 모델이라, 사람들이 겹쳐 있으면 중복 제거 로직(NMS)이 겹치는 박스를 하나로 합치거나 아예 없애버리는 게 알려진 약점 — 실제로 그 문제가 그대로 나타난 것으로 확인.
- **대응**: `@vladmandic/human`(활발히 유지보수되는 오픈소스, 기존 `tfjs-node` 위에서 바로 동작)의 얼굴 인식(BlazeFace)으로 교체. 몸통과 달리 얼굴은 단체 사진에서도 서로 잘 안 겹쳐서 훨씬 안정적으로 인원수를 센다.
- **튜닝하며 알게 된 것 2가지** (둘 다 안 하면 오히려 coco-ssd보다 결과가 나쁨):
  1. BlazeFace 기본 설정은 화상통화처럼 얼굴 1개만 추적하는 용도(`maxDetected: 1`)라, 반드시 넉넉히 올려야 여러 명을 다 잡는다.
  2. 스마트폰 사진처럼 아주 큰 원본(5760×3840)을 그대로 넣으면 오히려 작고 먼 얼굴을 못 찾는다 — 긴 변이 1920px 넘으면 비율 유지한 채 줄여서 넣어야 잘 찾는다(원본보다 작은 사진은 그대로 둠).
  - `realVisionAdapter.js`의 인터페이스(`detectPeople(imagePath) → Promise<[{bbox}]>`)는 그대로 유지 — `analyzer.js`, `mockVisionAdapter.js`, 프론트엔드 등 다른 코드는 전혀 안 건드림. 더 이상 안 쓰는 `@tensorflow-models/coco-ssd`는 제거.
  - 부수적으로, personId가 `photo-<파일명>-person-1`처럼 길어서 화면 라벨이 알아보기 어려웠던 것도 같이 정리 — 내부 ID는 그대로 두고 화면 표시만 `person-1`처럼 짧게 자르도록 `PhotoUploadPanel.jsx`/`PersonPanel.jsx`에 `shortLabel()` 추가.
- **확인 방법**: 문제가 됐던 3인 근접 사진을 실제 API로 재업로드 → 3명 모두, 각자 얼굴 위치에 정확히 인식됨을 스크린샷으로 확인. 기존 4인 사진도 재확인(4명 그대로 유지). 라벨이 `person-1`/`person-2`/`person-3`로 짧게 표시되는 것도 확인. mock 어댑터 코드는 이번에 전혀 손대지 않아 회귀 위험 없음.
- **관련 설계**: ARCHITECTURE.md 4장(모델 호출은 교체 가능한 어댑터 — 실제로 모델 하나를 통째로 갈아끼워도 나머지 파이프라인이 전혀 안 흔들린다는 게 이번에 실증됨).

#### Step 10a 보완 2 — bbox를 얼굴만이 아니라 "보이는 만큼" 상반신/전신까지 확장 ✅ 완료
- **요청**: 얼굴만이 아니라, 상체가 보이면 상체까지, 전신이 보이면 전신까지 유동적으로 bbox를 넓혀달라는 요청. + Person Panel에서 원본 사진(bbox 표시) 옆에 그 인물만 잘라낸 crop 이미지를 나란히 보고 싶다는 요청.
- **접근**: 얼굴 인식은 그대로 "몇 명, 어디"를 정하는 역할을 유지하고, 각 얼굴 주변만 다시 크롭해서 몸 관절(MoveNet, Human 라이브러리에 포함)을 찾아 bbox를 넓히는 2단계 구조. 몸 관절 모델(`movenet-lightning`)은 한 이미지에서 1명분만 찾는 모델이라, 전체 사진에 바로 돌리면 여러 명 중 1명만 잡힌다 — 그래서 얼굴마다 그 주변만 크롭해서 "사실상 그 사람만 있는" 작은 이미지로 만든 다음 따로따로 돌린다.
  - 어깨/팔꿈치/손목 관절이 신뢰도 있게 잡히면 상반신까지, 골반/무릎/발목까지 잡히면 전신까지 bbox를 넓힌다. 몸이 전혀 안 잡히면 얼굴만 유지.
- **시행착오**: 첫 시도에서 3인 근접 사진(어깨동무)에 돌렸더니 bbox가 완전히 뒤섞였다 — 몸을 찾으려고 넉넉하게(얼굴 폭의 5배) 잘라낸 크롭 안에 **옆 사람까지 같이 들어가버려서**, "1명분만 찾는" 몸 인식 모델이 엉뚱하게 이웃 사람의 관절을 잡아버린 것. 이를 막기 위해, 크롭을 만들 때 **가장 가까운 이웃 얼굴과의 중간 지점을 넘어서지 않도록** 폭을 제한하는 안전장치(`neighborLimits`)를 추가 — 사람이 빽빽하게 붙어 있을수록 자동으로 크롭이 좁아져서 안전한(대체로 얼굴 위주) 쪽으로, 여유 공간이 있는 사람일수록 넉넉하게 전신까지 확장되는 결과를 확인.
- **Person Panel crop 미리보기**: 실제 크롭 이미지 파일을 새로 만드는 대신, 원본 이미지 하나에 CSS `background-position`/`background-size`만 계산해서 bbox 부분만 잘라 보여주는 방식(`CroppedThumbnail`) — 서버에 추가 요청/저장 없이 프론트엔드에서만 처리. 카드 레이아웃을 [원본+bbox 표시] → [크롭 미리보기] → [이야기 목록] 순서로 배치.
- **확인 방법**: 3인 근접 사진과 4인 사진 둘 다 재테스트 — 여유 공간이 있는 인물은 전신까지, 붙어 있는 인물은 안전하게 얼굴 위주로 확장되는 것을 스크린샷으로 확인. Person Panel 각 카드에서 크롭 미리보기가 정확히 그 인물만 잘라서 보여주는 것도 확인.
- **남은 한계**: 사람이 아주 빽빽하게 겹쳐 있으면(예: 뒷사람이 앞사람에 거의 가려짐) 이웃 제한 때문에 몸 확장이 거의 안 되고 얼굴 위주로만 남을 수 있다 — 완벽한 인물 분리보다는 "틀리게 확장하느니 안전하게 작게"를 택한 트레이드오프.
- **관련 설계**: ARCHITECTURE.md 4장(어댑터 인터페이스 유지), 8장(과설계 위험 — 여기서도 "완벽한 세그멘테이션"까지 가지 않고 실용적인 수준에서 멈춤).

#### Step 10a 보완 3 — Vision 모델을 얼굴 인식(Human) → YOLOv8로 최종 교체 ✅ 완료
- **문제 제기**: legacy에서는 정확도를 사람(GUI로 crop)이 보정했는데, GUI-less라 그 방법을 못 씀. 실사용해보니 **인원수 자체가 틀리는** 경우(놓치거나 없는 사람을 잡음)가 있었다.
- **검토 후 기각한 방향**: NVIDIA의 오픈소스 비전 모델(PeopleNet 등, TAO Toolkit)은 GPU + TensorRT/Triton 추론 서버가 필요해서, 지금 프로젝트의 원칙(무료·오프라인·순수 Node.js)과 정면으로 배치된다고 판단해 채택하지 않음. 대신 "완전 자동화" 대신 "연구자가 Inspector에서 보정" 옵션도 논의했으나, 이번엔 자동 인식 자체를 더 개선하는 쪽을 먼저 시도하기로 함(연구자 보정 UI는 미룸).
- **왜 얼굴 인식(Human/BlazeFace)이 인원수를 놓쳤는가**: BlazeFace는 정면 얼굴이 또렷하게 보여야 잘 잡는 모델이라, 옆모습·작은 얼굴·먼 사람에게 약하다. 반면 YOLO는 "얼굴"이 아니라 "사람처럼 생긴 형태 전체"로 학습돼 있어 훨씬 강건하다.
- **모델**: `yolov8m.onnx`(COCO의 person 클래스, class index 0). Node.js에는 사전 변환된 ONNX 파일이 npm으로 안 풀려서, Python(`ultralytics` 패키지)으로 1회성 변환이 필요했다.
  - **삽질**: 이 컴퓨터의 시스템 Python(3.13)에는 PyTorch가 아직 배포되지 않아 설치 자체가 안 됨 → conda의 별도 Python 3.10 가상환경(`vision310`)에서 `pip install ultralytics` 후 `model.export(format="onnx")`로 해결. 이건 **1회성 변환 작업**이라 실제 앱 실행에는 Python이 전혀 필요 없다 — 결과물(`yolov8m.onnx`, 99MB)만 있으면 됨.
  - 모델 파일은 용량 때문에 git에 커밋하지 않고(`backend/models/`를 `.gitignore`에 추가) 재현 명령을 코드 주석에 남겨둠.
- **또 다른 삽질**: `onnxruntime-node`(추론 실행용 npm 패키지)의 최신 버전(1.27.0)이 이 기기(Intel Mac)용 네이티브 바이너리를 아예 안 담고 있어서(Apple Silicon용만 있음) 모델 로딩 자체가 실패했다. **`1.19.2`로 정확히 버전을 고정**(caret 없이)해서 해결 — 이후 버전에서 darwin-x64 지원이 빠진 것으로 보인다는 걸 기록해둔다.
- **부수 효과**: YOLO의 person 박스는 원래 "실제 보이는 만큼만" 나오는 게 기본 동작이라(상반신만 보이면 상반신만), 지난번에 따로 만들었던 "얼굴→몸 관절 확장" 로직이 통째로 필요 없어졌다 — 오히려 구조가 더 단순해졌다(사진 한 장에 모델 한 번 호출 → NMS로 중복 제거, 끝).
- **확인 방법**: 3인 근접 사진, 4인 사진 둘 다 재테스트 — 인원수 정확, 신뢰도도 높고(0.5~0.93), 박스가 이전보다 훨씬 깔끔하게 각자 상반신을 감쌈(이웃과 안 섞임)을 스크린샷으로 확인. 더 이상 안 쓰는 `@vladmandic/human` 의존성 제거, `package.json`의 `onnxruntime-node` 버전을 정확히 고정.
- **관련 설계**: ARCHITECTURE.md 4장(어댑터 인터페이스가 세 번째 모델 교체에도 그대로 버팀), Decision Log(무료/오프라인 원칙 유지).

#### Step 10b — Speech(STT)를 진짜로 교체 ✅ 완료
- **구조 변경**: 세션 내내 하나의 파일(`capture.webm`)에 계속 이어붙이던 방식을 버리고, **몇 초짜리 완결된 구간(segment) 파일**을 반복해서 만드는 방식으로 바꿨다.
  - `RawFeedMonitor.jsx` — `MediaRecorder`를 6초(`SEGMENT_DURATION_MS`)마다 `stop()` → 새 인스턴스로 다시 `start()`. MediaRecorder는 녹화 시작 시점에 딱 한 번만 파일 헤더를 쓰기 때문에, 이렇게 완전히 멈췄다 다시 시작해야 각 구간이 "그 자체로 유효하게 재생 가능한" 파일이 된다. `sense:chunk`(청크 스트림) → `sense:segment`(구간 하나 통째) 이벤트로 교체.
  - `senseService.js`/`senseSocket.js` — `fs.createWriteStream`으로 이어쓰던 것을 `fs.writeFileSync`로 구간 하나씩 완결 저장(`segment-001.webm`, `segment-002.webm`, ...)하도록 변경.
- **어댑터**:
  - `backend/src/adapters/speech/realSpeechAdapter.js` — legacy `backend/services/transcriptService.js`와 같은 OpenAI Whisper 호출 패턴(`whisper-1`, `language: "ko"`, `response_format: "text"`) 재사용. 차이점은 세션 종료 후 한 번이 아니라, 구간이 끝날 때마다 그때그때 호출.
  - `backend/src/adapters/speech/mockSpeechAdapter.js` — 기존 `mockSpeech.js`를 이 경로로 이동만 함(내용 동일).
  - `backend/src/perceive/speech/speechPerception.js` — `STT_ADAPTER` 값에 따라 mock 타이머 또는 real 구간별 STT 중 하나를 고르는 오케스트레이터. mock/real이 완전히 다른 동작 방식(타이머 vs 파일당 호출)이라 Vision 때처럼 동일한 함수 시그니처로 통일하진 않았고, 그 대신 이 오케스트레이터가 분기를 전담한다.
- **트러블슈팅**: 테스트 중 OpenAI 키가 계속 401로 거부됐는데, 원인은 키 자체가 아니라 **쉘 환경변수에 남아있던 예전 `OPENAI_API_KEY`가 `.env` 값을 계속 가리고 있었던 것**이었다(dotenv는 기본적으로 이미 있는 환경변수를 안 건드림). `config.js`에 `dotenv.config({ override: true })`를 적용해 프로젝트가 쉘 상태와 무관하게 항상 `.env` 값을 쓰도록 고쳤다.
- **확인 방법**:
  - **어댑터 단독 검증**: `realSpeechAdapter.transcribe()`를 legacy의 실제 한국어 음성 파일(`source files/추억사진_변정아.m4a`)로 직접 호출 → 길고 자연스러운 한국어 대화가 정확히 텍스트로 나옴.
  - **전체 파이프라인 검증**: ffmpeg로 그 음성을 wav로 변환 → Chromium의 `--use-file-for-fake-audio-capture` 옵션으로 "가짜 마이크"에 실제 음성을 흘려보냄 → 브라우저가 6초 구간으로 녹음 → 서버 저장 → 진짜 Whisper STT → Timeline Inspector에 실제 대화 내용("이때 어디였어?", "용문산 갑자기 용문산에 가자고 해가지고...")이 그대로 뜨는 것 확인. Ground가 "아직 인식된 인물이 없어 연결 못함"으로 정상 반응하는 것도 확인(사진 업로드 전이라 당연한 결과).
  - **비용 방지**: 검증 후 `.env`의 `STT_ADAPTER`는 다시 `mock`으로 되돌려뒀다 — 실제로 쓰려면 다시 `real`로 바꿔야 한다.
- **관련 설계**: ARCHITECTURE.md 4장(어댑터 원칙), Decision Log.

### Step 10.5 — 세션 시작과 녹음 시작 분리 ✅ 완료
- **문제 제기**: "시작" 버튼 하나가 세션 전체(카메라 녹화 + 발화 인식)를 다 켜버려서, 대화 중간에 잠깐 멈췄다 이어가려면 세션을 통째로 끝내고 새로 만들어야 했다.
- **목표**: "세션이 열려 있다"(행정적 컨테이너)와 "지금 녹음/발화 인식이 켜져 있다"(실제 데이터 수집)를 분리해서, 세션 하나 안에서 녹음을 여러 번 껐다 켰다 할 수 있게 한다.
- **내용**:
  - `frontend/src/session-console/RecordingControl.jsx`(신규) — 세션이 "진행 중"일 때만 눌리는 "🔴 녹음 시작"/"⏹ 녹음 종료" 토글. `App.jsx`가 `recording` state로 관리하고, 세션이 running이 아니게 되면 자동으로 꺼짐.
  - `RawFeedMonitor.jsx` — 녹화 조건을 `session.status === 'running'`에서 `recording && session.status === 'running'`으로 변경.
  - `speechPerception.js`의 mock 분기 — 트리거를 `session:started`/`session:stopped`에서 `sense:start`/`sense:stop`으로 변경. real 분기(구간별 STT)는 이미 `sense:segment`에 반응하고 있어서 자동으로 같이 해결됨.
  - **놓칠 뻔한 버그**: `sense:start`가 매번 구간 번호를 1로 리셋하고 있었는데, 이러면 녹음을 재개할 때 `segment-001.webm`을 또 만들어서 **이전 녹음분을 덮어써버린다.** `senseService.js`의 `resetSegmentCounter` → `ensureSegmentCounter`(이미 있으면 안 건드림)로 바꾸고, 진짜 정리는 `session:stopped`(세션이 완전히 끝날 때)로만 하도록 옮겼다.
  - 사진 업로드(`PhotoUploadPanel`)는 이 변경과 무관하게 세션이 "진행 중"이기만 하면 계속 가능 — 한 번의 동작이라 녹음 온/오프에 묶을 이유가 없다고 판단.
- **확인 방법**: 세션 시작 → (녹음 아직 안 켬, 대기 문구 확인) → 녹음 시작(구간 1, 2 생성 + mock 발화 발생) → 녹음 종료(발화 멈춤, 6초 더 기다려도 안 늘어남 확인) → **일시정지 중 사진 업로드 가능** 확인 → 녹음 재개 → **구간 번호가 3부터 이어짐**(1로 안 돌아감) 확인. 실제 파일 목록(`segment-001~004.webm`)이 하나도 안 겹치고 다 남아있는지 디스크에서 직접 확인.
- **관련 설계**: ARCHITECTURE.md 2장(연구자 도구 원칙), 6장(REST=세션 라이프사이클, 소켓/버스=실시간 활동 — 이번에 그 경계를 더 명확히 함).

### Step 10.6 — 전사본 직접 입력 (Speech Debug) ✅ 완료
- **문제 제기**: 실제 STT를 안 거치고 "발화 → Ground → Structure" 뒷단만 빠르게 테스트하고 싶은데, 지금은 mock 타이머(4초마다 정해진 문장) 아니면 실제 녹음/STT뿐이라 원하는 문장을 마음대로 넣어볼 방법이 없었다. (오디오 파일 업로드도 검토했지만, 그건 STT 자체를 테스트하는 다른 목적이라 비용도 들고 별도 기능으로 남겨둠 — 이번엔 비용 없는 텍스트 직접 입력만 먼저 구현.)
- **내용**:
  - `backend/src/api/debugRoutes.js`(신규) — `POST /api/session/:id/inject-speech`. STT를 완전히 건너뛰고 받은 텍스트를 그대로 `perceive:speech` 이벤트로 발행. 세션이 "진행 중"일 때만 동작(사진 업로드와 동일한 조건).
  - 이벤트에 `injected: true`와 메시지에 "(직접 입력)" 표시를 항상 남긴다 — 나중에 `events.jsonl`을 다시 볼 때 실제 발화와 헷갈리지 않도록 하기 위함(연구 데이터 신뢰성 문제라 중요하게 다룸).
  - `frontend/src/session-console/SpeechDebugPanel.jsx`(신규) — 텍스트 입력창 + "발화로 주입" 버튼. `RecordingControl` 바로 아래, `SenseInput`(사진 인식) 위에 배치 — 녹음 상태와 무관하게 세션 진행 중이면 항상 사용 가능(사진 업로드와 같은 원칙).
- **확인 방법**: 사진 업로드 **전** 주입 → "아직 인식된 인물이 없어 연결 못함" 정상 표시. 사진 업로드 **후** 주입 → 인식된 인물 전원에게 정상 연결되고 Person Panel에 이야기가 쌓임. Timeline Inspector에 "(직접 입력)" 표시 확인, `events.jsonl`에 `injected: true` 필드로 실제 기록되는 것까지 확인.
- **관련 설계**: ARCHITECTURE.md 2장(Inspector는 연구자용 디버깅 도구), 5장(Sense 입력 방식을 카메라/업로드로 나눈 것과 같은 패턴을 Speech에도 적용 — 이번엔 "직접 입력"이라는 세 번째 경로).

### Step 10.7 — Ground를 "균등 배분"에서 "LLM 기반 인물별 귀속"으로 재설계 ✅ 완료
- **문제 제기**: Step 10.6까지도 `ground.js`는 발화 텍스트 내용을 전혀 안 보고, "지금까지 인식된 인물 전체"에게 **똑같은 원문을** 균등 확률(1/N)로 그대로 복붙하고 있었다(Ground가 사실상 "모른다"를 표현하던 자리표시자였음). 한 발화 안에 여러 인물이 순서대로 설명되면(예: "가운데는 나, 옆은 윤아, 끝은 지윤") 관계없는 사람한테까지 전체 문단이 다 쌓이는 문제가 있었다.
- **목표**: 발화 하나를 실제로 이해해서, 언급된 인물별로 텍스트를 쪼개 각자에게만 붙인다. 언급 안 된 인물은 아예 후보에서 뺀다(강제 배분 폐지). 이름이 나오면 저장해서 다음 발화부터는 위치 설명 없이 이름만으로도 그 사람을 알아본다.
- **내용**:
  - `backend/src/adapters/ground/mockGroundAdapter.js`(신규) — API 비용 없이 파이프라인 구조(하나의 발화 → 여러 명에게 각자 다른 텍스트로 분리)만 테스트하기 위한 간단한 mock. 문장 부호로 대충 나눠 후보에게 순서대로 하나씩 배분(실제 언어 이해는 안 함 — mockVision/mockSpeech와 같은 역할).
  - `backend/src/adapters/ground/realGroundAdapter.js`(신규) — OpenAI Chat Completions(`gpt-4o`, `temperature: 0`) + 구조화 출력(`response_format: json_schema`, `strict: true`)으로 `{ matches: [{personId, text, confidence, name}] }` 형태를 강제. bbox의 x좌표로 "왼쪽부터 순서"를 프롬프트에 같이 줘서 "가운데/옆/제일 끝" 같은 상대 위치 표현을 해석하게 함.
  - `ground.js` 재작성 — `GROUND_ADAPTER`(mock/real)로 어댑터를 고르고, `perceive:speech`마다 `attributeSpeech(text, people)` 호출. 결과에서 `name`이 나온 인물은 그 세션의 `knownPeople` 캐시에 이름을 누적해뒀다가 다음 발화의 프롬프트에 "알려진 이름"으로 같이 넘김.
  - `structureService.js` / `frontend/src/structure/PersonPanel.jsx` — 이벤트 스키마를 `candidates: [{personId, confidence}]`(전원 공유 텍스트) → `matches: [{personId, text, confidence, name}]`(인물별 고유 텍스트)로 변경. `person.names` 필드 추가, Person Panel 라벨에 이름 같이 표시(예: `person-4 (윤아)`).
  - `config.js` / `.env` / `.env.example` — `GROUND_ADAPTER` 환경변수 추가(기본 mock, 검증 후 `real`로 전환해둠).
- **모델/프롬프트 트러블슈팅**: 처음엔 `gpt-4o-mini`로 시작했는데, "가운데는 나, 옆은 윤아"처럼 **한 발화에 서로 다른 두 사람이 인접해서 설명되는 경우** 두 사람의 텍스트를 한 사람에게 합쳐버리는 오류가 반복됐다(프롬프트 규칙을 여러 번 구체화해도 잘 안 고쳐짐). `gpt-4o`로 모델을 올리고 `temperature: 0` + "각 문장은 실제로 가리키는 한 사람에게만" 규칙을 추가하니 동일 케이스를 여러 번 반복 실행해도 안정적으로 인물별로 깔끔하게 분리됨 → 최종적으로 `gpt-4o` 사용으로 확정.
- **확인 방법**:
  - 합성 bbox(왼쪽/가운데/오른쪽 3명)로 어댑터 함수만 직접 여러 번 호출해서 반복 검증(가운데=본인 자기소개, 옆=윤아, 끝=지윤이 매번 서로 다른 personId로 정확히 분리되는지, 사진 자체에 대한 문장은 제외되는지).
  - 실제 4인 그룹 사진을 세션에 업로드(YOLO로 실제 bbox 인식) → Speech Debug Panel로 사용자가 준 예시 문장을 그대로 주입 → Person Panel에서 **언급된 3명만** 각자 고유한 이야기로 정확히 나뉘고(`person-1 (지윤)`, `person-3`(본인 자기소개, 이름 없음), `person-4 (윤아)`), **언급 안 된 person-2는 이야기 0개로 비어있는 것**까지 스크린샷으로 확인. Timeline Inspector 메시지("→ 3명에 대한 이야기로 분리")도 정상.
- **비용 안내**: `GROUND_ADAPTER=real`은 발화 하나당 `gpt-4o` 호출 1회 발생(Vision의 `VISION_ADAPTER=real`처럼 검증 후 `.env`에 `real`로 남겨둠). 비용이 걱정되면 `.env`에서 `mock`으로 바꾸면 됨.
- **알려진 한계(이번 범위 밖)**: (1) 이번 검증은 Speech Debug Panel(한 덩어리 텍스트) 기준이고, 실제 마이크는 6초 단위로 잘라 STT하기 때문에 긴 발화가 여러 세그먼트에 걸쳐 쪼개질 수 있다 — 세그먼트를 하나의 "발화 단위"로 묶는 버퍼링은 별도 작업 필요. (2) "이 사진은 부산 놀러갔을 때 사진"처럼 특정 인물이 아니라 사진 전체에 대한 문장은 지금 구조상 저장할 곳이 없어 그냥 버려진다(Person-primary 설계의 의도된 결과).
- **관련 설계**: ARCHITECTURE.md 3장(Ground=주제 귀속, 화자 식별 아님), 8장(Ground의 출력은 단정이 아니라 후보+confidence — `matches` 배열도 여전히 이 원칙을 따름, 다만 이제 "후보"가 균등 배분이 아니라 실제 판단의 결과).

#### Step 10.7 보완 — "옷 색깔" 같은 외형 묘사가 엉뚱한 사람에게 매핑되는 문제 ✅ 완료
- **문제 제기**(사용자 발견): "검정색옷 제일 끝에 있는 친구는 지윤이야"라고 했는데, 실제로는 왼쪽에 있는 흰옷 입은 사람에게 귀속됨.
- **원인**: 위 1차 구현은 bbox의 **x좌표 순서(왼쪽부터 몇 번째)만 텍스트로** 프롬프트에 넣었을 뿐, 모델이 실제 사진을 본 적이 없었다. 그래서 "검정색옷"이라는 색깔 묘사를 검증할 방법이 없이, "제일 끝"이라는 위치 표현만으로 순서에 끼워 맞추고 있었다 — 실제로 그 자리에 있는 사람이 무슨 색 옷을 입었는지와 무관하게 추측한 것.
- **수정**: `realGroundAdapter.js`를 텍스트 전용 호출에서 **멀티모달(gpt-4o vision) 호출**로 바꿈. `tfjs-node`(`realVisionAdapter.js`와 동일한 decode/encode 패턴)로 각 인물을 bbox대로 실제 잘라내 base64 JPEG로 만들고, "n번째(왼쪽부터) personId=... 의 실제 사진"이라는 라벨과 함께 이미지를 프롬프트에 순서대로 첨부. 프롬프트에 "위치 순서만으로 추측하지 말고 반드시 이미지를 봐서 옷 색깔 등 외형이 실제로 일치하는지 확인하라"는 규칙을 추가.
- **검증 중 발견한 점**: 처음 재현에 쓴 4인 사진(모두 같은 베이지색 재킷 착용)으로 테스트했더니 결과가 `matches: []`(아무도 매칭 안 됨)로 나와서 당황했는데, 확인해보니 그 사진엔애초에 빨간 옷도 검정 옷도 입은 사람이 없어서 **모델이 실제로 없는 색을 억지로 배정하지 않고 정직하게 매칭을 거부한 것**이었다(오히려 의도한 대로 동작한 것 — 예전처럼 틀린 사람에게 억지로 붙이는 것보다 훨씬 안전함). 그래서 실제로 검정/줄무늬/흰옷처럼 서로 다른 색이 뚜렷한 5인 사진으로 다시 테스트함.
- **재현 테스트**: 검정 재킷(왼쪽)/줄무늬 원피스(가운데)/흰 니트(오른쪽)를 입은 실제 5인 사진 업로드 → "제일 왼쪽 위에 검은 재킷 입은 사람이 나고, 맨 오른쪽 위에 흰옷 입은 사람은 윤아야 ... 가운데 위에 줄무늬 옷 입은 친구는 지윤이야"를 Speech Debug Panel로 주입 → Person Panel에서 검정 재킷 사람=본인, 흰옷 사람=윤아, 줄무늬 사람=지윤으로 **실제 이미지 속 옷 색깔과 정확히 일치**하게 귀속되는 것을 스크린샷으로 확인(예전엔 옷 색깔 정보가 아예 없어서 이런 검증 자체가 불가능했음).
- **관련 설계**: ARCHITECTURE.md 8장(Ground의 판단은 실제 관측 가능한 신호에 기반해야 함 — 이번 수정으로 "위치 텍스트 추측"에서 "실제 이미지 관측"으로 근거가 바뀜).

### Step 10.8 — 에피소드를 언제/어디서/무엇을/감정으로 구조화 + Person Panel 보드형 UI ✅ 완료
- **문제 제기**: Person Panel에 발화 원문이 그대로 쌓이는 건 좋은데, 나중에 이 에피소드로 이미지를 생성하려면 원문 텍스트만으로는 부족하다. 각 에피소드를 언제/어디서/무엇을/감정으로 구조화하고, 사람별로 한눈에 비교할 수 있는 보드 형태(가로: 인물, 세로: 그 인물의 에피소드 카드)로 보여줬으면 함.
- **내용**:
  - `realGroundAdapter.js` — 이미 인물별 텍스트를 나누던 같은 gpt-4o 호출에 `when`/`where`/`what`/`emotion`(모두 nullable) 필드를 추가로 뽑도록 스키마·프롬프트 확장. 별도 LLM 호출을 늘리지 않음(이미 하던 "이 문장은 이 사람 얘기"라는 판단을 더 세분화하는 것뿐). 발화에 명시적으로 없으면 추측하지 말고 null로 두도록 명시. "감정"은 지금 말하는 사람의 말투가 아니라 그 추억/에피소드 자체의 감정으로 해석하도록 프롬프트에 명시(사용자 확인).
  - `mockGroundAdapter.js` — 같은 필드를 null로 채워서 새 스키마 형태를 API 비용 없이도 테스트 가능하게 유지.
  - `structureService.js` — `person.episodes`에 저장하는 객체에 `when/where/what/emotion` 필드 추가(memory.json에도 그대로 저장됨).
  - `frontend/src/structure/PersonPanel.jsx` 전면 개편 — 기존 "사람마다 세로 블록" 레이아웃을 **가로 스크롤 보드**로 교체: 인물 = 컬럼(헤더에 크롭 썸네일 + 이름), 그 아래로 에피소드 카드가 세로로 쌓임. 각 카드는 🕐언제/📍어디서/📝무엇을/🙂감정을 라벨과 함께 보여주고(값 없으면 "-"), 원문 텍스트+confidence는 카드 하단에 작은 인용구로 남겨 신뢰성 유지. 공간 확보를 위해 기존에 있던 "원본 사진 위 bbox 오버레이"는 컬럼 헤더에서 뺐다(크롭 썸네일만 유지 — 원본 대조는 Photo Upload 패널에서 계속 가능).
  - 범위 관련 확인된 사항(사용자 확인): "이건 부산 놀러갔을 때 사진"처럼 특정 인물이 아니라 사진 전체에 대한 문맥 문장은 이번에도 그대로 버려짐(사진 단위 컨텍스트를 모든 인물에게 물려주는 건 별도 작업으로 남김).
- **트러블슈팅(테스트 스크립트 이슈, 앱 버그 아님)**: 6인 사진(이미지 6장 첨부)으로 첫 E2E 테스트를 돌렸을 때 Person Panel에 에피소드가 전부 0개로 나와서 당황했는데, 확인해보니 이미지가 많아 gpt-4o 응답이 평소(3인 기준 수 초)보다 오래 걸려서 **테스트 스크립트가 9초만 기다리고 세션을 먼저 종료해버린 것**이었다(`events.jsonl`을 직접 열어보니 `ground:linked`가 `session:stopped` *다음*에 기록돼 있어서 확인). 실제 파이프라인은 정상 동작 중이었고, 테스트를 "에피소드 개수가 늘어날 때까지 기다리기"로 바꾸니(`page.waitForFunction`) 정상적으로 확인됨 — 사람이 많은 사진일수록 Ground 응답이 오래 걸릴 수 있다는 것도 같이 확인.
- **확인 방법**: 5인 사진(검정 재킷/줄무늬/흰옷 색이 뚜렷한) 업로드 후 "왼쪽 검정 재킷=나, 오른쪽 흰옷=윤아(어제 학교 끝나고 떡볶이 가게에서 떡볶이 먹으며 웃음), 가운데 줄무늬=지윤(등하교)"을 주입 → Person Panel 보드에서 윤아 카드가 🕐어제/📍떡볶이 가게/📝떡볶이를 먹으며 웃음/🙂즐거움으로 정확히 채워지고, 본인/지윤 카드는 (해당 정보가 발화에 없었으므로) 전부 "-"로 정직하게 비어있는 것을 스크린샷으로 확인. 언급 안 된 나머지 인물(person-1, 4, 5)은 카드 자체가 안 생기는 것도 확인.
- **관련 설계**: ARCHITECTURE.md 3장(Structure = Ground의 판단을 인물별로 누적 — 이번에 에피소드의 내부 구조만 richer해짐, Person-primary 원칙 자체는 그대로), Decision Log(추후 이미지 생성 단계에서 이 구조화 필드를 프롬프트로 바로 소비할 수 있게 설계).

#### Step 10.8 보완 — 아이콘→텍스트 라벨, 크롭 썸네일 비율 보존 ✅ 완료
- **문제 제기**(사용자 발견): 카드의 🕐📍📝🙂 아이콘 대신 `when`/`where`/`what`/`emotion` 텍스트 라벨을 원함. 또한 크롭 썸네일이 고정 박스에 억지로 꽉 채워지도록(`background-size`를 가로/세로 다르게 늘림) 되어 있어서 인물 비율이 찌그러짐.
- **수정**: `EpisodeField`를 아이콘 대신 `label` prop(영문 텍스트)으로 변경. `CroppedThumbnail`을 CSS `background-size` 트릭에서 `<canvas>` 기반으로 교체 — bbox 크롭 영역의 실제 비율을 유지한 채(`Math.min(가로비, 세로비)`로 스케일) 캔버스 중앙에 그리고, 남는 여백은 회색(`#e5e5e5`)으로 채움(letterbox). 픽셀 읽기(`toDataURL`/`getImageData`)를 안 하므로 크로스오리진(5173→3002) 이미지를 CORS 설정 없이도 문제없이 그릴 수 있음.
- **확인 방법**: 세로로 긴 인물 크롭(가로:세로 ≈ 0.4)을 200x140 박스에 표시했을 때 좌우로 회색 여백이 생기고 인물 비율 자체는 안 찌그러지는 것을 스크린샷으로 확인.

### Step 10.9 — Photo Watcher: 웹캠에서 "사진이 놓이는 순간" 자동 감지 ✅ 완료
- **문제 제기**(사용자 질문에서 출발): "웹캠으로 인식" 모드가 실제로 뭘 하는지 물어봐서 코드를 다시 확인해보니, **지금까지 웹캠 모드는 오디오/영상 구간을 6초씩 잘라 저장하는 것(STT용)만 하고 있었고, 인물 인식(Vision)은 전혀 트리거하지 않고 있었다** — `analyzePhoto`를 호출하는 곳은 코드 전체에서 사진 업로드 라우트 하나뿐이었음. ARCHITECTURE.md에서 원래 구상했던 "Photo Watcher(경량·연속 변화 감지) → Photo Analyzer(1회성 정밀 인식)" 중 Watcher 쪽이 실제로는 구현된 적이 없었던 것.
- **목표**: 물리적 테이블에 사진을 "놓는" 행위를 웹캠으로 스스로 감지해서, 사람이 업로드 버튼을 누르지 않아도 자동으로 Photo Analyzer(기존 YOLO 파이프라인)가 돌게 한다. 나중에 실제 물리적 서비스(카메라가 테이블을 내려다보는 키오스크 형태)로 갈 때도 그대로 확장 가능한 구조로 설계.
- **내용**:
  - `backend/src/api/senseRoutes.js` — 사진 저장+인식 로직을 `handlePhotoUpload(req, res, source)` 공통 함수로 뽑아내고, 기존 `/upload-photo`(수동)와 새 `/auto-capture`(자동 감지) 두 라우트가 이 함수를 공유. `sense:photo-uploaded` 이벤트에 `source: "manual-upload" | "auto-capture"` 태그를 추가(Speech Debug의 `injected: true`와 같은 이유 — 나중에 `events.jsonl` 볼 때 실제 카메라 감지인지 테스트용 업로드인지 구분하기 위함). Ground/Structure/PersonPanel은 이벤트 모양이 그대로라 전혀 수정 안 함.
  - `frontend/src/lib/api.js` — `autoCapturePhoto(sessionId, blob)` 추가(`uploadPhoto`와 동일하되 파일 대신 캔버스 Blob 전송).
  - `frontend/src/raw-feed-monitor/RawFeedMonitor.jsx`에 Photo Watcher 상태머신 추가:
    - 500ms마다 비디오 프레임을 160x90 캔버스로 축소해서 그레이스케일 평균 절대 차이(mean abs diff)를 이전 샘플과 비교.
    - `IDLE → CHANGING(diff > 임계값) → 그 상태가 1.5초 이상 조용히 유지되면 STABLE → TRIGGER`. 트리거 시점에 마지막으로 실제 분석했던 프레임과도 다시 비교해서, 실질적으로 같은 장면이면(예: 손이 스쳐 지나간 것) 재분석하지 않고 건너뜀.
    - 트리거되면 원본 해상도로 별도 캔버스에 캡처 → `autoCapturePhoto` 호출 → 3초 debounce.
    - 임계값들(`CHANGE_THRESHOLD=12`, `STABLE_DURATION_MS=1500`, `REANALYZE_THRESHOLD=10`, `DEBOUNCE_MS=3000`)은 전부 파일 상단에 이름 붙여 모아둠 — 조명/카메라 환경에 따라 실측하며 튜닝해야 하는 값이라는 것을 사용자와 사전에 합의함.
    - 상태머신을 기다리지 않고 강제로 지금 캡처하는 "📸 지금 바로 캡처" 수동 버튼도 같이 추가(Speech Debug의 수동 입력과 같은 취지 — 튜닝/디버깅용).
    - Photo Watcher는 "녹음 시작" 토글과 무관하게 세션이 "진행 중"이기만 하면 자동으로 항상 감시함(사진 업로드 탭이 언제든 가능한 것과 같은 원칙 — 사용자와 사전 확인).
  - `RawFeedMonitor` 하단에 Watcher 상태("👀 감시 중" / "✋ 변화 감지 중..." / "📸 캡처됨 → 분석 중...")를 표시해서 연구자가 눈으로 확인 가능하게 함.
- **검증 방법**: 실제 웹캠 대신, ffmpeg로 "빈 회색 화면 2초 + 실제 5인 사진을 6초간 고정" 합성 영상(.y4m)을 만들어서 Chromium의 `--use-file-for-fake-video-capture` 옵션으로 "가짜 웹캠"에 흘려보냄 → Photo Watcher가 변화(회색→사진 전환)를 감지하고 안정화된 뒤 자동으로 캡처 → Timeline Inspector에 "🖼️ 사진 업로드 + 인식 완료 (5명, real, 자동 캡처)"가 뜨고 Person Panel에도 5명이 정상적으로 채워지는 것을 확인(실제 YOLO가 그 사진에서 뽑은 인원수와 정확히 일치).
- **알려진 한계(이번 범위 밖)**: (1) 임계값은 이번 테스트 환경 기준 값이라 실제 웹캠/조명에서는 다시 튜닝이 필요할 수 있음. (2) 한 프레임에 사진이 여러 장 동시에 놓이는 경우 지금 로직은 구분 못 하고 그 프레임에서 검출된 사람 전부를 하나의 "사진"으로 묶어서 처리함(8장에서 이미 열어둔 다중 사진 확장 지점, 이번엔 손 안 댐). (3) 조명 변화나 카메라 흔들림도 "변화"로 오인할 수 있음 — 실제 배포 환경에서 재검증 필요.
- **관련 설계**: ARCHITECTURE.md 3장(Perceive:Scene = Photo Watcher(경량·연속) + Photo Analyzer(1회성·중량) 이원 구조 — 이번에 Watcher 쪽을 처음 실제로 구현), 5장(나중에 물리적 카메라로 바뀌어도 Sense 레이어가 어댑터 형태라 diff 로직만 옮기면 확장 가능하다는 점 논의).

#### Step 10.9 보완 — 같은 사진이 살짝 움직여도 계속 새로 인식되는 문제 ✅ 완료
- **문제 제기**(사용자 발견): 웹캠으로 쓰면 사진이 조금만 움직여도 Photo Watcher가 새 사진으로 오인해서 계속 재감지 → Person Panel에 중복 컬럼이 계속 쌓임.
- **검토한 대안**: (1) 물리적 확인 버튼 — GUI-less/무개입 원칙에 정면으로 배치되어 기각. (2) 처음 한 번만 인식하고 이후 영구 잠금 — 원래는 "세션당 여러 사진"을 전제로 한 기존 설계와 충돌한다고 봤으나, **사용자가 지금 범위를 "한 세션 = 사진 한 장" 시나리오로 명확히 확정**해줘서 이 방식이 실제로 맞는 선택이 됨(사진을 여러 장 다루는 확장은 나중에 별도로 재검토하기로 함).
- **수정**: `senseRoutes.js`에 세션ID 기준 `autoCaptureLocked` Set 추가. `/auto-capture`(Photo Watcher 전용 경로)만 세션당 1회로 제한하고, 이미 잠긴 세션이면 YOLO 재실행 없이 `{ok:true, skipped:true}`만 응답. 분석 실패 시엔 잠금을 다시 풀어서 재시도 가능하게 함. **`/upload-photo`(수동 업로드)와 "지금 바로 캡처" 버튼은 이 잠금과 무관하게 항상 동작** — 연구자가 의도적으로 다시 테스트하려는 것까지 막을 이유는 없다고 판단(기존 Speech Debug 수동 입력과 같은 원칙). `RawFeedMonitor.jsx`의 수동 캡처 버튼은 그래서 `autoCapturePhoto`가 아니라 `uploadPhoto`를 호출하도록 분리.
- **클라이언트 쪽**: 자동 감지가 성공하거나(`skipped`든 실제 분석이든) 한 번 응답을 받으면 Watcher의 `setInterval` 자체를 멈춰서(`clearInterval`) 그 세션에서는 프레임 diff 계산도 더 이상 하지 않음 — 화면에 "🔒 인식 완료 (이 세션은 더 이상 자동 감지하지 않음)" 표시.
- **확인 방법**: ffmpeg로 만든 "회색 2초 + 사진 6초" 합성 영상을 가짜 웹캠에 흘려보내되, 이번엔 **20초(영상 2바퀴 이상 반복)** 동안 관찰 — Timeline에 "자동 캡처" 이벤트가 정확히 1번만 기록되고, Person Panel도 5명(중복 없이) 한 번만 채워지는 것을 확인. 이전 테스트(Step 10.9 본편)는 1바퀴만 보고 끝내서 이 반복 재감지 문제를 놓쳤었음 — 이번에 검증 시간을 늘려서 재현·확인함.
- **관련 설계**: ARCHITECTURE.md 2장(GUI-less/무개입 원칙 — 물리적 확인 버튼 대안을 기각한 근거), Decision Log("한 세션 = 사진 한 장" 범위 확정을 기록).

### Step 10.10 — 카메라 선택 드롭다운 (아이폰을 웹캠으로 쓰기 위한 준비) ✅ 완료
- **문제 제기**: 노트북 내장 카메라 말고 아이폰(Continuity Camera)을 카메라로 쓸 수 있는지 질문. `RawFeedMonitor.jsx`가 `getUserMedia({video:true, audio:true})`만 호출해서 OS 기본 카메라를 무조건 쓰고 있었고, 어떤 장치를 쓸지 고를 방법이 없었음.
- **검토한 대안**: 커스텀 WebRTC로 휴대폰 전용 페이지에서 카메라를 스트리밍하는 방식도 검토했으나, 아이폰+Mac 조합이면 Apple Continuity Camera(OS 레벨, 앱 설치 불필요, 무료)가 훨씬 간단해서 "OS 레벨 가상 카메라 + 앱에 카메라 선택 드롭다운 추가" 방향으로 확정(사용자 선택).
- **내용**: `RawFeedMonitor.jsx`에 `videoDevices`/`selectedDeviceId` state 추가. 최초 `getUserMedia` 성공 *직후*에 `enumerateDevices()`를 호출해 `videoinput` 목록을 가져옴(권한 얻기 전에 호출하면 장치 이름이 빈 문자열로 나오는 브라우저 제약 때문에 순서가 중요). 카메라 상태 표시 바로 아래에 `<select>` 드롭다운 추가 — 다른 장치를 고르면 기존 스트림 트랙을 정리하고 `getUserMedia({video:{deviceId:{exact:...}}, audio:true})`로 새 스트림을 받아 `stream` state를 교체. 미리보기/구간 녹화/Photo Watcher가 전부 이 `stream` state 하나만 보고 있어서 다른 코드는 손대지 않음.
- **확인 방법**: Chrome 가짜 카메라 플래그는 기본적으로 비디오 장치를 1개(`fake_device_0`)만 노출해서 "여러 장치 중 실제로 다른 걸로 바뀌는지"까지는 자동화로 확인 못 함(하드웨어 페어링이 필요한 부분이라 계획 단계에서부터 한계로 명시해둠). 대신 (1) 권한 승인 후 드롭다운에 장치 이름이 빈 문자열이 아니라 제대로("fake_device_0") 뜨는지, (2) 장치를 다시 선택했을 때 스트림 정리+재요청 코드 경로가 에러 없이 돌고 비디오가 계속 재생되는지 확인. 실제 아이폰 연동은 사용자가 Continuity Camera를 켠 환경에서 직접 확인해야 함(안내 전달).
- **관련 설계**: 없음(아키텍처 변경 아니고 Sense 레이어의 입력 장치 선택 UX 개선).

#### Step 10.10 보완 — "다시 연결" 버튼 + StrictMode 이중 마운트로 인한 연결 경쟁 상태 수정 ✅ 완료
- **추가 요청**: 카메라 연결이 실패했을 때(`Requested device not found` 등) 새로고침 없이 재시도할 수 있는 "🔄 다시 연결" 버튼 요청. 마운트 시 자동 연결 로직을 `connectCamera()`라는 재사용 가능한 함수로 리팩터링해서 버튼에서도 그대로 호출.
- **버그 발견**: 리팩터링 직후 "아이폰으로는 전에 됐는데 지금은 계속 안 된다"는 신고가 들어옴. 원인은 `main.jsx`가 `<React.StrictMode>`를 쓰고 있어서 개발 모드에서 컴포넌트 마운트를 **일부러 두 번** 실행하는데, 최초 버전의 `connectCamera`엔 이걸 막는 잠금이 없어서 `getUserMedia`가 거의 동시에 두 번 나가는 경쟁 상태가 있었음. 일반 웹캠은 이런 중복 요청을 대충 봐주지만, 아이폰 Continuity Camera는 네트워크로 스트리밍되는 가상 장치라 훨씬 예민하게 반응해서 연결이 깨졌던 것으로 추정.
- **수정**: `connectingRef`(지금 요청이 진행 중인지)와 `mountedRef`(이 effect가 아직 살아있는지) 두 개의 ref로 재작성. 이미 연결 요청이 진행 중이면 새 요청을 아예 안 보내고(StrictMode의 두 번째 마운트 호출은 조용히 무시됨), 첫 번째 요청의 결과는 두 번째 마운트에서 `mountedRef`가 다시 true가 된 덕분에 정상적으로 반영됨. 기존 스트림 정리도 "새 스트림을 확실히 받은 뒤에만" 하도록 순서를 바꿔서, 재연결이 실패해도 기존에 잘 되던 연결을 잃지 않게 함. `handleDeviceChange`(드롭다운 전환)에도 같은 `connectingRef` 잠금을 적용.
- **디버깅 과정에서의 시행착오**: 처음엔 Photo Booth를 직접 열어서 카메라 메뉴를 확인해주려 했으나, Claude Code의 터미널에 macOS 손쉬운 사용(Accessibility) 권한이 없어서 `osascript`로 메뉴를 클릭하는 시도가 실패함(`System Events에 오류 발생: 보조 접근이 허용되지 않습니다`) — 화면 캡처(스크린샷) 권한은 있어서 Photo Booth 창 자체는 볼 수 있었지만 카메라 목록 드롭다운까지는 열 수 없었음. 이 시도 대신 코드를 직접 재검토해서 실제 원인(StrictMode 경쟝 상태)을 찾음.
- **확인 방법**: 가짜 카메라로 초기 연결 + "다시 연결" 버튼 클릭을 다시 테스트해서 회귀가 없는지 확인(콘솔 에러 없음, 스트림 정상 교체). 다만 이 버그 자체가 실제 Continuity Camera에서만 뚜렷하게 나타나는 것이라, StrictMode 경쟁 상태가 "확실한 원인"이라고 100% 단정하긴 어렵고 정황상 가장 유력한 설명으로 보고 수정함 — 사용자가 실제 아이폰으로 재확인 필요.
- **관련 설계**: 없음(버그 수정).

#### Step 10.10 보완 2 — 나중에 연결한 아이폰이 드롭다운에 안 뜨는 문제 ✅ 완료
- **문제 제기**: StrictMode 수정 이후에도 "아이폰이 기기 선택 드롭다운에 안 뜬다"는 신고. 사용자가 "아이폰/맥 설정을 내가 잘못했는지"까지 의심함.
- **원인 확인**: `system_profiler SPCameraDataType`으로 macOS가 실제로 보고 있는 카메라 목록을 직접 조회 → **"EuniPhone" 카메라가 내장 카메라와 함께 정상적으로 잡혀 있음을 확인**. 즉 아이폰/Mac 설정 문제가 전혀 아니었고, macOS↔iPhone 페어링(Continuity Camera) 자체는 이 순간에도 정상이었음. 문제는 브라우저 페이지 쪽 — 코드가 최초 연결 시점(또는 "다시 연결" 클릭 시점)에만 `enumerateDevices()`를 불렀고, **그 이후 새로 연결된 장치를 알려주는 `devicechange` 이벤트를 전혀 안 듣고 있었음.**
- **수정**: `navigator.mediaDevices.addEventListener('devicechange', ...)`로 장치 목록이 바뀔 때마다 자동으로 `enumerateDevices()`를 다시 불러 `videoDevices`를 갱신하는 별도 `useEffect` 추가. 이제 페이지를 열어둔 채로 나중에 아이폰을 연결해도 사용자가 아무것도 안 눌러도 드롭다운에 자동으로 나타남.
- **트러블슈팅 방법 관련 메모**: `system_profiler SPCameraDataType`이 "브라우저 코드 문제 vs OS/페어링 문제"를 가르는 데 결정적이었음 — 브라우저를 거치지 않고 macOS가 실제로 뭘 보고 있는지 직접 확인할 수 있어서, 사용자에게 "설정을 잘못했나" 걱정시키지 않고 바로 원인을 좁힐 수 있었음. 앞으로 카메라/장치 인식 관련 이슈가 또 생기면 이 명령을 가장 먼저 써볼 것.
- **확인 방법**: 가짜 카메라 환경에서 회귀 테스트(콘솔 에러 없음, 초기 연결·다시 연결 정상). `devicechange` 이벤트 자체는 Playwright 가짜 장치로는 발생시킬 수 없어서(실제 장치 연결/해제가 필요) 이 부분은 사용자가 실제 아이폰으로 재확인 필요.
- **관련 설계**: 없음(버그 수정).

### Step 10.11 — 에피소드에 companions(함께 있던 사람) 추가 + 레거시 세션 저장 방식 비교 ✅ 완료
- **문제 제기**: 나중에 Person Panel 정보로 장면 이미지를 생성하려면 "누가/어디서/무엇을" 정보가 필요한데, 지금 스키마에 빠진 게 없는지 검토 요청. 세션 데이터 저장 방식도 레거시(`legacy/2025_LBW_M2M`)와 비교해서 어떤 방식이 더 나은지 비판적 검토 요청.
- **레거시 조사 결과**: `imageService.js`/`transcriptService.js`를 읽어보니, 레거시는 모든 장면을 **"본인 + 상대방 한 명" 페어**로 만들고(`scenes.json`의 `pair: ["4","1"]`), 이미지 생성 시 **두 사람의 얼굴 크롭을 둘 다** ComfyUI에 넘겨 image-to-image로 생성함(외모를 텍스트로 설명할 필요 없음 — 지금 우리 시스템도 크롭이 이미 있으니 같은 전략 가능). 이게 지금 설계에 빠진 부분을 정확히 짚어줌: 지금은 에피소드가 항상 한 사람에게만 귀속돼서, "윤아랑 같이 떡볶이 먹었다" 같은 **두 사람이 같이 나오는 장면**을 표현할 방법이 없었음.
- **추가한 필드**: `companions`(배열, personId 목록) — 이 에피소드에 함께 있었다고 언급된 다른 인물. 외모 묘사 필드는 추가하지 않음(레거시처럼 실제 크롭을 이미지 생성에 직접 참조로 쓰면 되므로 텍스트 설명 불필요하다고 판단).
  - `realGroundAdapter.js` — 스키마에 `companions: string[]` 추가(required, 없으면 빈 배열). 프롬프트에 "이 에피소드에 다른 인물도 같이 있었다고 언급되면 양쪽 매치에 서로의 personId를 넣어라(상호 참조)" 지시 추가.
  - `mockGroundAdapter.js` — `companions: []`로 채워서 스키마 형태만 맞춤.
  - `structureService.js` — episode에 `companions` 저장.
  - `PersonPanel.jsx` — `resolveLabel(personId)` 헬퍼로 companions의 personId를 사람이 읽을 수 있는 라벨("person-2" 또는 이름 알면 "person-2 (지윤)")로 바꿔서 카드에 `with` 필드로 표시.
- **확인 방법**: 5인 사진에서 "검정재킷=나, 흰옷=윤아, 어제 나랑 윤아랑 같이 떡볶이 가게에서 먹으며 웃었다"를 주입 → 윤아 에피소드의 `with`에 `person-2`(본인)가 정확히 채워지는 것을 확인. (반대쪽인 본인 에피소드에는 상호 참조가 안 채워짐 — LLM 판단의 자연스러운 편차로 보고 이번엔 추가로 프롬프트를 손보지 않음. 필요한 정보 자체는 한쪽에 이미 남아있어서 데이터 손실은 아님.)
- **세션 저장 방식 비교 (레거시 vs 현재)**:
  - 레거시: 세션 폴더에 단계별 산출 파일을 순차로 쌓는 **오프라인 배치 파이프라인**(`session.json`→`transcript.txt`(STT, 세션 종료 후 1회)→`scenes.json`(대화 전체를 LLM에 한 번에 넣어 일괄 추출)→`images/`). 재실행하면 이전 산출물이 통째로 덮어써짐.
  - 현재: `memory.json`(인물별 현재 상태, 계속 갱신) + `events.jsonl`(모든 이벤트 append-only 원본 로그) — Ground가 발화 하나가 들어올 때마다 즉시 처리하는 **실시간 증분 처리**.
  - **결론(비판적 검토)**: 레거시의 오프라인 배치 구조를 그대로 가져오는 건 기각 — 이 프로젝트의 핵심 가치(Pipeline Inspector로 AI 이해 과정을 실시간으로 지켜보는 연구 도구)와 정면으로 배치되고, `events.jsonl`이 감사 관점에서도 더 우수함(레거시는 재실행 시 이전 판단 근거가 사라짐). 다만 레거시의 "완성된 scene_text 문장으로 컴파일"하는 아이디어는, 지금처럼 실시간으로 잘게 쌓는 에피소드 수집과는 **별개의, 나중 단계(실제 이미지 생성 붙일 때)**로 분리해서 참고할 가치가 있다고 기록해둠 — 지금 당장 만들지는 않음.
- **관련 설계**: ARCHITECTURE.md 3장(Structure 원칙 유지, 에피소드 내부 구조만 richer), Decision Log(향후 이미지 생성 단계 설계 시 이 비교 내용 참고).

### Step 10.12 — 에피소드 카드 필터링 + ComfyUI 이미지 생성 연동 ✅ 완료 (실제 이미지 생성까지 검증됨)
- **문제 제기**: (1) Person Panel 카드가 "무엇을(what)"이 불명확한 발화까지 카드로 만들어서 노이즈가 있었음. (2) 레거시(2025_LBW_M2M)처럼 에피소드 → ComfyUI → 장면 이미지 자동 생성을 연결해야 함.
- **카드 필터링**: `PersonPanel.jsx`에서 `what`이 있는 에피소드만 카드로 렌더링(원본 데이터는 `memory.json`/`events.jsonl`에 필터 없이 전부 남음 — 화면 표시만 추림). 카드 인덱스가 아니라 `person.episodes`의 원본 인덱스를 이미지 생성 요청에 써야 해서, 필터링 후에도 `originalIndex`를 같이 들고 다니도록 구현.
- **ComfyUI 연동**: 레거시가 쓰던 서버(`143.248.107.38:8188`)와 워크플로우(`M2M_image_api.json` → `backend/workflows/scene_image_api.json`로 복사)를 그대로 재사용. 크롭 2장(인물 + `companions`) → Google Gemini "Nano Banana"(`GeminiImageNode`) 이미지 생성 → 다운로드해서 세션 폴더에 저장, 흐름은 레거시(Python)와 동일하되 Node로 재구현(`fetch` 기반, 새 의존성 추가 안 함).
  - `backend/src/lib/cropImage.js`(신규) — `realGroundAdapter.js`에 있던 크롭 로직을 공용 유틸로 추출(Ground와 이미지 생성 둘 다 재사용).
  - `backend/src/compile/sceneImageService.js`(신규) — 에피소드의 when/where/what/emotion을 템플릿으로 조합해 프롬프트 생성(별도 LLM 호출 없음), 크롭 업로드 → 워크플로우 제출 → 폴링 → 다운로드까지 전담.
  - `backend/src/api/compileRoutes.js`(신규) — `POST /api/session/:id/generate-image`. 발화마다 실시간으로 도는 Ground와 달리, 연구자가 명시적으로 누를 때만 도는 별도 단계(느리고 비용이 들기 때문에 실시간 경로에 절대 안 낌).
  - `PersonPanel.jsx` — `what` 있는 카드에 "🎨 이미지 생성" 버튼, 로딩/완료/실패 상태 표시, 완료 시 카드 안에 결과 이미지 표시.
  - `structureService.js`에 `getMemorySnapshot(sessionId)` export 추가 — 다른 모듈이 인물/에피소드 현재 상태를 읽을 수 있게(복사본 반환, 내부 캐시 직접 노출 안 함).
- **실제 테스트하다 발견한 버그**: 처음엔 `COMFY_API_KEY`가 아직 없어서 실패할 걸 예상하고 테스트했는데, ComfyUI의 `/history` 응답에 `status.status_str: "error"`가 남는데도 **폴링 코드가 이걸 안 보고 이미지가 나올 때까지 계속 기다리기만 해서, 실패한 작업을 5분 타임아웃까지 조용히 폴링하는 버그**를 실제로 겪었다(`ComfyUI 실행 오류: Unauthorized: Please login first to use this node.`가 즉시 떴어야 하는데 안 뜸). `waitForImageOutput`에 에러 상태 감지를 추가해서 즉시 실패하도록 수정 — 재테스트로 몇 초 만에 정확한 에러 메시지가 뜨는 것 확인.
- **확인 방법**: 5인 사진 + "떡볶이 가게" 에피소드로 전체 파이프라인을 실제로 태워봄 — 1차로는 API 키가 없는 상태에서 크롭 업로드 → 워크플로우 제출 → GeminiImageNode 실행까지 정상 도달하고 그 지점에서 정확히 실패하는 것까지 확인(ComfyUI `/queue`, `/history` 엔드포인트 직접 조회로 검증). **사용자가 `.env`에 실제 `COMFY_API_KEY`를 채운 뒤 재검증** — `scene:image-generated ✅` 이벤트까지 정상 발행되고, `generated-images/` 폴더에 실제 PNG(5MB)가 저장됨을 확인. 생성된 이미지를 직접 열어보니 검정 재킷/흰옷 크롭의 인물 특징이 반영된 채로 "떡볶이 가게에서 함께 웃으며 떡볶이를 먹는" 장면이 정확히 만들어짐 — when/where/what/emotion 4개 필드가 이미지에 전부 반영되는 것까지 육안으로 확인. Person-primary 구조화(Ground) → ComfyUI 이미지 생성까지 전체 파이프라인이 처음으로 끝까지 실증됨.
- **관련 설계**: ARCHITECTURE.md 없음(새 "Compile" 단계, 기존 Sense/Perceive/Ground/Structure와 별개의 후처리 스테이지). Decision Log에 "레거시 ComfyUI 서버/워크플로우 재사용, 프롬프트 조합은 템플릿 우선(LLM 다듬기는 필요시 나중에)" 기록.

#### Step 10.12 보완 — 한 사람에 대해 서로 다른 장면이 what 하나로 뭉쳐지는 문제 ✅ 완료
- **문제 제기**(사용자 발견): 발화 하나에 같은 인물에 대한 서로 다른 장면(예: "어제 떡볶이 먹었어... 근데 지난 주말엔 영화도 봤어")이 여러 개 나오면, `what`에 여러 내용이 혼재된 채로 에피소드 하나에 뭉쳐서 저장되고 있었음. 나중에 각 장면을 독립된 이미지/영상으로 만들려면 장면별로 따로 저장돼야 함.
- **원인**: `realGroundAdapter.js` 프롬프트의 "한 인물에 대해 여러 문장이 이어지면 무조건 하나로 합쳐서 text로 만든다" 규칙이 장면이 같은지 다른지 구분 없이 무조건 병합하도록 지시하고 있었음.
- **수정**: 규칙을 "같은 장면(비슷한 때·장소·활동)이면 합치고, 서로 다른 장면이면 절대 합치지 말고 matches 배열에 그 인물에 대한 원소를 장면 수만큼 따로 만들어라(같은 personId가 여러 번 나올 수 있다)"로 변경. `reasoning` 필드 설명에도 장면 수를 먼저 정리하는 단계를 추가.
  - **다운스트림 코드는 수정 불필요였음**: `structureService.js`/`PersonPanel.jsx`는 이미 `matches` 배열을 그냥 순회하면서 각 원소를 독립된 episode로 push하고 있어서, 같은 personId가 여러 번 나와도 자연스럽게 별도 에피소드로 쌓임 — 애초에 "한 사람이 matches에 한 번만 나온다"는 가정이 코드에 없었고, 프롬프트 규칙만 이 가정에 맞춰 잘못 짜여 있었던 것.
- **확인 방법**: "어제 윤아랑 떡볶이 먹으며 웃었다"(떡볶이 가게 장면) + "지난 주말엔 윤아랑 영화 봤다, 무서웠다"(영화관 장면)를 한 발화로 주입 → 어댑터 단독 테스트에서 같은 personId로 매치 2개(각각 다른 when/where/what/emotion)가 나오는 것 확인 → 실제 UI에서도 윤아 컬럼에 카드가 2개(각각 독립된 "🎨 이미지 생성" 버튼 포함) 쌓이는 것까지 확인.
- **관련 설계**: 없음(프롬프트 규칙 수정).

### Step 10.13 — Person-primary → Scene-primary로 구조 전환 ✅ 완료
- **문제 제기**: 옵션 A(장면당 N명 이미지 생성)를 만들기 전에, `with`(companions) 데이터가 애초에 어떻게 정해지는지 다시 검토해달라는 요청. 검토 결과 세 가지 근본 문제를 확인함: (1) "사진 주인"이 세션에 구조적으로 기억되지 않아서 매 발화마다 "나"가 누군지 다시 추측해야 했음, (2) 대칭성이 전적으로 LLM 판단에 의존해서 실제로 한쪽만 채워지는 경우가 자주 있었음(예: 윤아 쪽엔 본인이 companion으로 잡히는데 본인 쪽엔 윤아가 안 잡힘), (3) "나랑 윤아랑 떡볶이 먹었어" 발화가 윤아 쪽 에피소드에만 장면 정보가 남고 본인 쪽은 "이 사람이 나다"라는 빈 껍데기(what: null)로만 남아서 본인 카드에서는 그 추억이 아예 안 보였음.
- **비판적으로 검토한 대안**: 사용자가 "각 인물별로 나올 수 있는 정보 경우의 수(조합)를 미리 인덱스로 만들어두는" 방식을 제안 → 기각. 인원 N명 기준 가능한 조합이 2^N-1개라 대부분 평생 안 쓰이는 빈 슬롯으로 남고(사진마다 인원수도 미리 알 수 없음), 조합 슬롯 하나에도 서로 다른 여러 장면이 들어갈 수 있어서 진짜 문제(장면 구분)가 안 풀림. 대신 **Scene을 1차 엔티티로 승격**하는 방향으로 결정 — 인물은 신원 정보(이름, bbox, 사진 주인 여부)만 갖고, 실제 "추억" 데이터는 `participants` 배열(그 장면에 함께 있던 사람 전원, 동등한 참여자)을 가진 독립된 scene 레코드로 저장. 인물 컬럼은 이제 "이 scene에 내가 참여자로 들어있는가"로 걸러서 보여주는 **뷰**일 뿐 — 데이터를 인물마다 복사해서 저장하지 않으므로 대칭 문제가 애초에 발생할 수 없음.
- **내용**:
  - `realGroundAdapter.js` — 응답 스키마를 `matches: [{personId,...,companions}]`에서 `{people: [{personId,name,isSelf}], scenes: [{participants,text,confidence,when,where,what,emotion}]}`로 전면 재작성. `people`은 장면과 무관한 신원 정보(이름/본인 여부)만, `scenes`는 `what`이 반드시 있어야 하는 실제 장면(불명확하면 애초에 scene을 안 만듦 — 예전에 프론트에서 하던 "what 있는 것만 카드로" 필터가 이제 Ground 단계에서 원천적으로 처리됨). `attributeSpeech`가 `ownerPersonId`를 추가로 받아서, 이미 확인된 사진 주인을 프롬프트에 "person-2는 이미 사진 주인으로 확인됨"으로 알려줘 매번 "나"를 재추측하지 않게 함.
  - `mockGroundAdapter.js` — 같은 `{people, scenes}` 형태로(무료 테스트 경로 유지).
  - `ground.js` — `sceneId`를 여기서 한 번만 생성해서(`scene-${counter}-${Date.now()}`) 이벤트와 structureService가 항상 같은 ID를 공유하게 함(나중에 이미지 생성 요청이 정확한 scene을 찾을 수 있도록). `people` 결과에서 `isSelf: true`가 나오면 세션별 `ownerPersonId`로 기억해서 다음 발화부터 계속 프롬프트에 피드백.
  - `structureService.js` — `memory.json` 구조를 `{persons: {...}, episodes: [...]}`(인물에 중첩)에서 `{persons: {신원 정보만}, scenes: [독립 배열]}`로 변경.
  - `sceneImageService.js`/`compileRoutes.js` — `{personId, episodeIndex}` 대신 `{sceneId}`로 조회. `scene.participants`에서 앞의 2명(지금 워크플로우가 2-이미지 고정이라 3명 이상은 옵션 A에서 다룰 예정 — 알려진 한계로 명시).
  - `PersonPanel.jsx` — `persons`(신원) + `scenes`(세션 레벨 배열) 두 state로 분리. 인물 컬럼은 `scenes.filter(s => s.participants.includes(personId))`로 계산하는 뷰. "사진 주인" 텍스트 태그 추가. `imageStates`를 `sceneId`로 키를 바꿔서, 어느 참여자 카드에서 생성하든 같은 scene이면 상태가 같이 반영됨.
- **확인 방법**: "왼쪽 검정재킷=나, 오른쪽 흰옷=윤아, 어제 떡볶이 가게에서 같이 웃음, 지난 주말엔 같이 영화보고 무서워함"을 주입 → (1) 어댑터 단독 테스트에서 두 scene 모두 `participants: ["p-1","p-2"]`로 양쪽 다 포함되는 것 확인. (2) 실제 UI에서 본인 컬럼에 "사진 주인" 태그가 뜨고, 본인·윤아 컬럼 둘 다 카드 2개가 완전히 대칭으로(각자 상대방이 `with`에 정확히 표시) 나타나는 것 확인. (3) "이미지 생성" 버튼도 새 `sceneId` 기반으로 정상 동작해서 실제 ComfyUI 이미지가 카드에 표시되는 것까지 재확인(회귀 없음).
- **관련 설계**: 없음(데이터 모델 재설계). Decision Log: "Person-primary에서 Scene-primary로 전환 — 근거: 장면이 인과적으로 먼저고 참여자 조합은 그 결과일 뿐이므로, 참여자 전원이 하나의 scene 레코드를 공유하는 게 인물마다 복사해서 대칭을 맞추려 애쓰는 것보다 근본적으로 맞는 모델. 기각된 대안: 인물 조합 경우의 수를 미리 인덱스로 만드는 방식(조합 폭발), 거울 매치를 코드로 자동 생성해 대칭을 보정하는 패치(Scene-primary가 이 문제를 구조적으로 아예 없앰)."

#### Step 10.13 보완 — Person Panel을 scene-행/인물-열 매트릭스 UI로 재구성 ✅ 완료
- **문제 제기**(사용자 발견): Step 10.13에서 데이터 모델(Scene-primary)을 설명할 때 썼던 표(세로축 scene, 가로축 인물, 체크 표시)를 사용자가 실제 Person Panel **화면 구조**로도 그렇게 구현하기로 한 것으로 이해하고 있었는데, 실제로는 "인물별 컬럼 보드 + 그 인물이 참여한 scene 카드를 컬럼마다 복사해서 표시"하는 형태로 구현되어 있었음. 데이터는 옳게 대칭이었지만(같은 scene을 양쪽에서 정확히 가리킴), 화면에는 같은 scene 카드가 참여자 수만큼 중복 렌더링되고 있어서 사용자가 원래 그린 표와 어긋났음.
- **원인**: 표는 데이터 모델("scene이 참여자 배열을 갖는다")을 설명하려고 그린 것이었는데, 그걸 실제 UI로도 그대로 옮기겠다는 확인을 따로 받지 않은 채 구현함.
- **수정**: `PersonPanel.jsx`를 표 그대로의 CSS Grid 매트릭스로 재작성.
  - 인물 헤더 행(사진 썸네일 + 이름 슬롯 + "사진 주인" 태그)과, scene마다 한 행씩(그 아래 참여 여부 체크 스트립)이 **같은 `gridTemplateColumns`**를 공유해서 열이 시각적으로 정렬됨.
  - scene은 이제 참여자 수와 무관하게 **딱 한 번만** 렌더링됨 — 체크 스트립 아래에 상세 카드(when/where/what/emotion/with/원문/이미지 생성 버튼)가 하나만 오고, 참여자 전원의 라벨은 `with` 필드에 나열되는 식으로 정보가 중복되지 않음.
- **확인 방법**: 6인 사진 + "본인·윤아가 떡볶이 가게(어제)·영화관(지난 주말) 두 장면에 함께 있었다"를 주입 → E2E 테스트로 (1) 헤더에 6개 인물 컬럼이 이름 슬롯과 함께 정상 표시(`person-6 (윤아)` 등 이름 확인된 사람만 이름 표시), (2) "사진 주인" 태그가 정확히 1개만 렌더링, (3) scene 카드가 참여자 수(2명)만큼 중복되지 않고 **정확히 2개**(장면 수만큼)만 렌더링, (4) 두 카드 모두 `with`에 두 참여자가 정확히 나열, (5) "이미지 생성" 버튼도 회귀 없이 정상 동작(실제 ComfyUI 이미지 생성 확인)까지 확인. 스크린샷으로도 체크 스트립이 올바른 인물 컬럼 아래 정렬되는 것을 육안 확인.
- **관련 설계**: 없음(UI를 이미 확정된 데이터 모델에 맞춰 정정한 것 — 아키텍처/데이터 모델 변경 아님).

### Step 10.14 — Person Panel 가독성 개선(에피소드 카운트, 컬럼 폭) + 인물 누적 버그 수정 ✅ 완료
- **요청 1**: 인물별로 에피소드(scene)가 몇 개 쌓였는지 한눈에 세고 싶다는 요청 → 각 인물 헤더 아래 "에피소드 N개"(`scenes.filter(s => s.participants.includes(personId)).length`) 표시 추가.
- **요청 2**: 인물 컬럼이 고정 150px라 인원이 적을 때 패널 폭을 다 못 채우던 문제 → `gridTemplateColumns`를 `repeat(N, 150px)`에서 `repeat(N, minmax(100px, 1fr))`로 변경. 인물이 적으면 컬럼이 패널 폭에 맞춰 늘어나고, 100px 밑으로는 안 좁아지는 대신(사람이 아주 많아지면) 가로 스크롤로 대체됨.
- **요청 3(비판적 검토, 미구현)**: 사용자가 "인물 조합(경우의 수)별로 색상 코딩해서 에피소드를 배치"하는 대안 이미지를 제시하며 현재 매트릭스 방식과 비교 요청. 검토 결과: 이 방식은 Step 10.13에서 이미 검토·기각한 "조합 인덱스" 아이디어의 변형이라 같은 문제(인물 N명이면 조합이 최대 2^N-1개로 폭발, 대부분 안 쓰이는 조합)를 그대로 가짐 + 데이터가 두 군데(색깔 블록 / 조합별 카드)에 이중 표현되어 유지보수 부담만 커짐. 현재 매트릭스 구조는 유지하기로 하고, "누가 어디 해당하는지 안 보인다"는 진짜 불만은 체크 표시를 사람 사진 썸네일로 바꾸거나 `with` 필드를 텍스트 대신 얼굴 칩으로 바꾸는 식으로 시각적 식별력만 보강하자고 제안(사용자 승인 대기, 아직 미구현).
- **버그 신고**: "발화가 주입될 때마다 사람이 추가된다"는 신고. 재현 테스트로 확인한 결과, **발화 주입 자체는 원인이 아니었음**(사진 업로드 1회 후 서로 다른 발화 5개를 순차로 주입 — 사진에 없는 제3의 인물 이름 언급 포함 — 해도 컬럼 수는 6개로 고정, 안 늘어남. `people`/`scenes.participants`에 매칭 안 되는 personId는 프론트·백엔드 둘 다 원래도 무시하도록 가드되어 있었음).
  - **진짜 원인**: 사진을 세션 안에서 **다시 업로드/재캡처**하면, `personId`가 파일명 기반(`photoId-person-N`)이라 매번 겹치지 않는 새 인물 세트가 생기는데, `structureService.js`/`PersonPanel.jsx` 둘 다 이걸 기존 인물 목록에 **누적**(merge)만 하고 교체하지 않고 있었음. `RawFeedMonitor.jsx` 주석에 이미 "한 세션 = 사진 한 장" 가정이 명시돼 있었는데 코드가 이 가정을 안 지키고 있었던 것. 실제 사용 흐름에서 사진 재촬영/재업로드와 발화가 시간상 붙어서 일어나다 보니 "말할 때마다 늘어난다"로 보였을 가능성이 높음.
  - **수정**: `structureService.js`의 `sense:photo-uploaded` 핸들러에서 `memory.persons`를 매번 새 객체로 교체(`memory.persons = {}` 후 채움). `PersonPanel.jsx`의 같은 이벤트 핸들러도 `setPersons((prev) => ({...prev, ...}))`(누적)에서 `setPersons(next)`(교체)로 변경. `scenes` 배열 자체는 손대지 않음(감사 로그 원칙 유지 — 재업로드 전 대화 내용도 `events.jsonl`/`memory.json`에 그대로 남음). 알려진 남는 제약: 세션 중간에 실제로 다른 사진으로 재업로드하면, 이전 사진 인물을 참조하던 과거 scene 행은 매트릭스에 체크 표시 없이 남는다(드문 edge case로 지금은 손대지 않음).
- **확인 방법**: (1) 사진 업로드 1회 + 서로 다른 발화 5개 순차 주입 → 컬럼 6개로 고정 확인(성장 없음, 수정 전에도 이미 이 케이스는 문제 없었음 — 버그 원인이 발화가 아님을 입증하는 대조군). (2) 사진 업로드 → 발화로 이름 부여("윤아") → 같은 사진 재업로드 → 컬럼이 6개로 **리셋**되고(12개로 안 늘어남) 이름도 새 인물 세트 기준으로 초기화되는 것 확인. 콘솔 에러 없음.
- **관련 설계**: 없음(버그 수정 + UI 가독성 개선).

### (이후, 이번 계획 범위 밖) Step 11+
- Replay 모드(저장된 `events.jsonl`을 다시 재생), Hand Tracking 추가, 다중 카메라, 옵션 A(장면당 참여자 N명 전원 이미지 생성 — 워크플로우 동적 확장 필요) — `ARCHITECTURE.md` 5장·8장에서 이미 열어둔 확장 지점 + 이번 대화에서 논의된 다음 단계. 지금은 손대지 않는다.

---

## 6. 지금 하려는 것

바로 이어서 **Step 1(프로젝트 뼈대)**부터 실제로 코드를 만든다. Step 1이 끝나면 잠깐 멈추고 결과를 같이 확인한 뒤, 이해가 됐으면 Step 2로 넘어가는 식으로 진행한다.
