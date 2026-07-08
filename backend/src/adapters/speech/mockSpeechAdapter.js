// backend/src/adapters/speech/mockSpeechAdapter.js
// 가짜 STT: 진짜 오디오를 듣지 않고, 세션이 진행되는 동안 몇 초마다 미리 정해둔
// 문장을 "누군가 말했다"는 이벤트로 흘려보낸다. realSpeechAdapter.js와 달리
// 오디오 파일이 필요 없으므로 인터페이스 모양이 다르다 — 여긴 세션 단위
// 시작/종료 타이머고, real 쪽은 구간(segment) 하나당 transcribe() 호출이다.
// 어느 걸 쓸지는 speechPerception.js가 STT_ADAPTER 값을 보고 고른다.
import { publish } from "../../bus/inspectorBus.js";

const SAMPLE_SENTENCES = [
  "그때 정말 재밌었어",
  "우리 그날 바다 갔었잖아",
  "이 사진 어디서 찍은 거야?",
  "진짜 오랜만이다 이거",
  "그다음에 뭐 했더라",
];

const INTERVAL_MS = 4000;
const activeTimers = new Map(); // sessionId -> intervalId

export function startMockSpeech(sessionId) {
  if (activeTimers.has(sessionId)) return; // 이미 돌고 있으면 중복 시작 방지

  const timer = setInterval(() => {
    const text = SAMPLE_SENTENCES[Math.floor(Math.random() * SAMPLE_SENTENCES.length)];
    publish("perceive:speech", {
      sessionId,
      text,
      message: `🗣️ "${text}"`,
    });
  }, INTERVAL_MS);

  activeTimers.set(sessionId, timer);
}

export function stopMockSpeech(sessionId) {
  const timer = activeTimers.get(sessionId);
  if (timer) {
    clearInterval(timer);
    activeTimers.delete(sessionId);
  }
}
