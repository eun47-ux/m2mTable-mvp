// backend/src/session/sessionService.js
import fs from "fs";
import path from "path";
import { SESSIONS_DIR } from "../../config.js";
import { publish } from "../bus/inspectorBus.js";

function sessionJsonPath(sessionId) {
  return path.join(SESSIONS_DIR, sessionId, "session.json");
}

function sanitizeSessionId(rawId) {
  const trimmed = (rawId || "").trim();
  return trimmed.replace(/[^a-zA-Z0-9-_]/g, "_");
}

function readSessionFile(sessionId) {
  const filePath = sessionJsonPath(sessionId);
  if (!fs.existsSync(filePath)) {
    throw new Error(`세션을 찾을 수 없습니다: ${sessionId}`);
  }
  return JSON.parse(fs.readFileSync(filePath, "utf-8"));
}

function writeSessionFile(sessionId, session) {
  fs.writeFileSync(sessionJsonPath(sessionId), JSON.stringify(session, null, 2), "utf-8");
}

export function createSession(rawSessionId) {
  const sessionId = sanitizeSessionId(rawSessionId);
  if (!sessionId) {
    throw new Error("sessionId가 비어 있습니다.");
  }

  const sessionDir = path.join(SESSIONS_DIR, sessionId);
  if (fs.existsSync(sessionDir)) {
    throw new Error(`이미 존재하는 세션입니다: ${sessionId}`);
  }

  fs.mkdirSync(sessionDir, { recursive: true });
  fs.mkdirSync(path.join(sessionDir, "media"), { recursive: true });

  const session = {
    sessionId,
    status: "created",
    createdAt: new Date().toISOString(),
    startedAt: null,
    stoppedAt: null,
  };

  writeSessionFile(sessionId, session);
  publish("session:created", { sessionId, message: "🆕 세션 생성됨" });
  return session;
}

export function getSession(sessionId) {
  return readSessionFile(sessionId);
}

export function startSession(sessionId) {
  const session = readSessionFile(sessionId);
  if (session.status === "running") {
    throw new Error("이미 진행 중인 세션입니다.");
  }

  session.status = "running";
  session.startedAt = new Date().toISOString();
  writeSessionFile(sessionId, session);
  publish("session:started", { sessionId, message: "▶️ 세션 시작됨" });
  return session;
}

export function stopSession(sessionId) {
  const session = readSessionFile(sessionId);
  if (session.status !== "running") {
    throw new Error("진행 중이 아닌 세션은 종료할 수 없습니다.");
  }

  session.status = "stopped";
  session.stoppedAt = new Date().toISOString();
  writeSessionFile(sessionId, session);
  publish("session:stopped", { sessionId, message: "⏹️ 세션 종료됨" });
  return session;
}
