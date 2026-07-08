// backend/src/perceive/speech/speechPerception.js
// STT_ADAPTER 설정에 따라 mock(타이머 기반 가짜 문장) 또는 real(구간별 진짜
// Whisper 호출) 중 하나로 동작한다. 이 파일이 그 선택을 담당하는 유일한
// 자리이므로, server.js는 mock/real을 전혀 신경 쓸 필요가 없다.
import { STT_ADAPTER } from "../../../config.js";
import { bus, publish } from "../../bus/inspectorBus.js";
import { startMockSpeech, stopMockSpeech } from "../../adapters/speech/mockSpeechAdapter.js";
import { transcribe } from "../../adapters/speech/realSpeechAdapter.js";

function registerRealSpeechHandlers() {
  bus.on("event", async (event) => {
    if (event.type !== "sense:segment") return;

    try {
      const text = await transcribe(event.filePath);
      const trimmed = (text || "").trim();
      if (!trimmed) return; // 무음/빈 구간은 건너뜀

      publish("perceive:speech", {
        sessionId: event.sessionId,
        text: trimmed,
        message: `🗣️ "${trimmed}"`,
      });
    } catch (e) {
      console.error(`STT 실패 (${event.sessionId}, ${event.filename}):`, e.message);
    }
  });
}

function registerMockSpeechHandlers() {
  // 세션이 아니라 "녹음"이 켜져 있는 동안만 가짜 발화를 흘려보낸다.
  // 한 세션 안에서 녹음을 여러 번 켰다 껐다 해도 그때마다 정확히 반응한다.
  bus.on("event", (event) => {
    if (event.type === "sense:start") startMockSpeech(event.sessionId);
    if (event.type === "sense:stop") stopMockSpeech(event.sessionId);
  });
}

export function registerSpeechPerceptionHandlers() {
  if (STT_ADAPTER === "real") {
    registerRealSpeechHandlers();
  } else {
    registerMockSpeechHandlers();
  }
}
