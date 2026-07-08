// backend/src/sense/senseSocket.js
// 브라우저(RawFeedMonitor)가 몇 초마다 보내는 "완결된 구간(segment)" 파일을 받아 저장한다.
// sense:start/stop은 세션 하나 안에서 "녹음 시작/일시중지"로 여러 번 오갈 수 있다
// (세션 시작/종료와는 별개 개념 - RecordingControl 참고).
import { ensureSegmentCounter, saveSegment, clearSegmentCounter } from "./senseService.js";
import { bus, publish } from "../bus/inspectorBus.js";

const stats = new Map(); // sessionId -> { segmentCount, totalBytes } (세션 전체 누적)

export function registerSenseHandlers(io) {
  // 세션이 완전히 끝났을 때만 진짜로 정리한다 (녹음 일시중지는 정리 대상 아님)
  bus.on("event", (event) => {
    if (event.type === "session:stopped") {
      clearSegmentCounter(event.sessionId);
      stats.delete(event.sessionId);
    }
  });

  io.on("connection", (socket) => {
    socket.on("sense:start", (sessionId) => {
      ensureSegmentCounter(sessionId); // 이미 진행 중이던 세션이면 번호를 이어간다
      if (!stats.has(sessionId)) {
        stats.set(sessionId, { segmentCount: 0, totalBytes: 0 });
      }
      console.log(`🎥 녹음 시작: ${sessionId}`);
      publish("sense:start", { sessionId, message: "🎥 녹음 시작" });
    });

    socket.on("sense:segment", ({ sessionId, chunk }) => {
      try {
        const buffer = Buffer.from(chunk);
        const { filePath, filename, segmentIndex } = saveSegment(sessionId, buffer);

        const current = stats.get(sessionId) || { segmentCount: 0, totalBytes: 0 };
        current.segmentCount += 1;
        current.totalBytes += buffer.byteLength;
        stats.set(sessionId, current);

        console.log(`📦 구간 저장: ${sessionId} → ${filename} (${buffer.byteLength} bytes)`);
        publish("sense:segment", {
          sessionId,
          filePath,
          filename,
          segmentIndex,
          message: `📦 구간 ${segmentIndex} 저장 (누적 ${current.segmentCount}개, ${Math.round(current.totalBytes / 1024)}KB)`,
        });
      } catch (e) {
        console.error(`구간 저장 실패 (${sessionId}):`, e.message);
      }
    });

    socket.on("sense:stop", (sessionId) => {
      console.log(`🛑 녹음 일시중지: ${sessionId}`);
      publish("sense:stop", { sessionId, message: "🛑 녹음 일시중지" });
      // 세그먼트 번호/통계는 여기서 지우지 않는다 - 같은 세션에서 다시
      // 녹음을 시작하면 번호가 이어져야 파일이 안 겹친다.
    });
  });
}
