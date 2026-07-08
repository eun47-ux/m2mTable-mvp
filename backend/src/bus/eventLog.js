// backend/src/bus/eventLog.js
// inspectorBus에 발행된 이벤트를 세션 폴더의 events.jsonl에 한 줄씩 이어붙인다.
// (읽고-고치고-다시쓰는 방식이 아니라, 항상 파일 끝에 추가만 한다 — append-only)
import fs from "fs";
import path from "path";
import { SESSIONS_DIR } from "../../config.js";

export function appendEventToLog(event) {
  if (!event.sessionId) return; // 세션과 무관한 이벤트는 기록하지 않음

  const sessionDir = path.join(SESSIONS_DIR, event.sessionId);
  fs.mkdirSync(sessionDir, { recursive: true });

  const logPath = path.join(sessionDir, "events.jsonl");
  fs.appendFileSync(logPath, JSON.stringify(event) + "\n", "utf-8");
}
