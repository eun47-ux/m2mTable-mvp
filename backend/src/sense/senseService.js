// backend/src/sense/senseService.js
// 웹캠/마이크는 몇 초 단위의 "구간(segment)" 파일로 저장한다. 하나로 계속
// 이어붙이지 않는 이유: MediaRecorder는 녹화 시작 시점에 딱 한 번만 파일
// 헤더를 쓰기 때문에, 브라우저 쪽에서 매번 녹화를 완전히 멈췄다가 새로
// 시작해야 "그 자체로 유효하게 재생 가능한" 파일이 나온다. 그래야 STT(Whisper)
// 에도 그대로 넘길 수 있다.
import fs from "fs";
import path from "path";
import { SESSIONS_DIR } from "../../config.js";

const segmentCounters = new Map(); // sessionId -> 다음 구간 번호

// 세션 하나 안에서 "녹음 시작/일시중지"를 여러 번 할 수 있다. 그때마다 1로
// 리셋해버리면 재개할 때 segment-001.webm을 또 만들어서 이전 녹음분을
// 덮어써버린다. 그래서 이미 값이 있으면 건드리지 않고 이어서 번호를 매긴다.
// 진짜로 처음부터 다시 시작해야 하는 시점(새 세션 생성)에만 clearSegmentCounter를 쓴다.
export function ensureSegmentCounter(sessionId) {
  if (!segmentCounters.has(sessionId)) {
    segmentCounters.set(sessionId, 1);
  }
}

export function saveSegment(sessionId, buffer) {
  const mediaDir = path.join(SESSIONS_DIR, sessionId, "media");
  fs.mkdirSync(mediaDir, { recursive: true });

  const segmentIndex = segmentCounters.get(sessionId) || 1;
  const filename = `segment-${String(segmentIndex).padStart(3, "0")}.webm`;
  const filePath = path.join(mediaDir, filename);
  fs.writeFileSync(filePath, buffer);

  segmentCounters.set(sessionId, segmentIndex + 1);
  return { filePath, filename, segmentIndex };
}

export function clearSegmentCounter(sessionId) {
  segmentCounters.delete(sessionId);
}

// 카메라 스트리밍 대신, 사진 한 장을 업로드하는 방식으로 센싱하는 경우
export function savePhotoUpload(sessionId, file) {
  const mediaDir = path.join(SESSIONS_DIR, sessionId, "media");
  fs.mkdirSync(mediaDir, { recursive: true });

  const ext = path.extname(file.originalname || "") || ".jpg";
  const filename = `photo-${Date.now()}${ext}`;
  const destPath = path.join(mediaDir, filename);

  fs.copyFileSync(file.path, destPath);
  fs.unlinkSync(file.path);

  return { filename, path: destPath };
}
