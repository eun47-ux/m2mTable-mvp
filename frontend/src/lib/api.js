// frontend/src/lib/api.js
// 서버와 통신하는 코드는 전부 이 파일에 모아둔다.
// (컴포넌트마다 fetch를 흩어 쓰지 않고, 여기서만 관리)
const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || "http://localhost:3002";

async function requestJson(path, options) {
  const res = await fetch(`${BACKEND_URL}${path}`, options);
  const data = await res.json();
  if (!data.ok) {
    throw new Error(data.error || "요청이 실패했습니다.");
  }
  return data;
}

export function checkHealth() {
  return requestJson("/api/health");
}

export function createSession(sessionId) {
  return requestJson("/api/session/create", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId }),
  });
}

export function getSession(sessionId) {
  return requestJson(`/api/session/${sessionId}`);
}

export function startSession(sessionId) {
  return requestJson(`/api/session/${sessionId}/start`, { method: "POST" });
}

export function stopSession(sessionId) {
  return requestJson(`/api/session/${sessionId}/stop`, { method: "POST" });
}

export function uploadPhoto(sessionId, file) {
  const form = new FormData();
  form.append("photo", file);
  return requestJson(`/api/session/${sessionId}/upload-photo`, {
    method: "POST",
    body: form,
  });
}

// Photo Watcher가 캔버스에서 잘라낸 이미지 Blob을 그대로 보낸다.
// 서버의 저장/인식 로직은 uploadPhoto와 완전히 동일 — source만 auto-capture로 남는다.
export function autoCapturePhoto(sessionId, blob) {
  const form = new FormData();
  form.append("photo", blob, "auto-capture.jpg");
  return requestJson(`/api/session/${sessionId}/auto-capture`, {
    method: "POST",
    body: form,
  });
}

export function injectSpeech(sessionId, text) {
  return requestJson(`/api/session/${sessionId}/inject-speech`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
}

// ComfyUI로 에피소드 하나를 실제 장면 이미지로 만든다. 느리므로(수십 초) 호출하는
// 쪽에서 로딩 상태를 따로 관리해야 한다.
export function generateSceneImage(sessionId, personId, episodeIndex) {
  return requestJson(`/api/session/${sessionId}/generate-image`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ personId, episodeIndex }),
  });
}
