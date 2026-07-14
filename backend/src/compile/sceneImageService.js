// backend/src/compile/sceneImageService.js
// 에피소드 하나를 실제 장면 이미지로 만든다. 발화마다 실시간으로 도는 Ground/Structure와
// 달리, 이건 연구자가 Person Panel 카드에서 "이미지 생성"을 눌렀을 때만 도는 별도의,
// 나중 단계다(레거시 2025_LBW_M2M도 STT→장면 추출→이미지 생성을 단계별로 따로 실행했음).
//
// 레거시와 같은 ComfyUI 서버 + 같은 워크플로우 구조(크롭 2장을 Google Gemini
// "Nano Banana" 이미지 생성 모델에 넣는 GeminiImageNode)를 그대로 재사용한다 —
// 우리는 이미 Ground가 인물별로 when/where/what/emotion/companions를 구조화해뒀으니,
// 레거시처럼 대화 전체를 다시 분석할 필요 없이 이 필드들을 조합하기만 하면 된다.
import fs from "fs";
import path from "path";
import { COMFY_URL, COMFY_API_KEY, IMAGE_WORKFLOW_PATH, SESSIONS_DIR } from "../../config.js";
import { cropPersonToBuffer } from "../lib/cropImage.js";
import { publish } from "../bus/inspectorBus.js";
import { getMemorySnapshot } from "../structure/structureService.js";

function loadWorkflow() {
  return JSON.parse(fs.readFileSync(IMAGE_WORKFLOW_PATH, "utf-8"));
}

function findNodeIdsByClassType(workflow, classType) {
  return Object.keys(workflow).filter((id) => workflow[id]?.class_type === classType);
}

async function uploadImageToComfy(buffer, filename) {
  const form = new FormData();
  form.append("image", new Blob([buffer], { type: "image/jpeg" }), filename);
  const res = await fetch(`${COMFY_URL}/upload/image`, { method: "POST", body: form });
  if (!res.ok) throw new Error(`ComfyUI 이미지 업로드 실패: ${res.status}`);
  const data = await res.json();
  return data.subfolder ? `${data.subfolder}/${data.name}` : data.name;
}

async function submitWorkflow(workflow) {
  const payload = { prompt: workflow };
  if (COMFY_API_KEY) payload.extra_data = { api_key_comfy_org: COMFY_API_KEY };
  const res = await fetch(`${COMFY_URL}/prompt`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(`ComfyUI 워크플로우 제출 실패: ${res.status} ${await res.text()}`);
  return res.json();
}

function extractImageFiles(historyItem) {
  const outputs = historyItem?.outputs || {};
  const images = [];
  for (const nodeOutput of Object.values(outputs)) {
    if (!nodeOutput || typeof nodeOutput !== "object") continue;
    const pool = Array.isArray(nodeOutput.images) ? nodeOutput.images : [];
    for (const item of pool) {
      if (item?.filename && /\.(png|jpg|jpeg|webp)$/i.test(item.filename)) {
        images.push({ filename: item.filename, subfolder: item.subfolder || "", type: item.type || "output" });
      }
    }
  }
  return images;
}

// ComfyUI 워크플로우가 노드 실행 중 에러를 내면(예: API 키 인증 실패) status.status_str이
// "error"로 남는다. 이걸 안 보고 이미지가 나오길 기다리기만 하면, 이미 실패한 작업을
// 5분 타임아웃까지 조용히 계속 폴링하게 된다 — 실제로 겪은 문제라 바로 잡아서 던진다.
function findExecutionError(historyItem) {
  const messages = historyItem?.status?.messages || [];
  const errorMsg = messages.find(([type]) => type === "execution_error");
  return errorMsg?.[1]?.exception_message || null;
}

async function waitForImageOutput(promptId, timeoutMs = 300000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const res = await fetch(`${COMFY_URL}/history/${promptId}`);
    if (res.ok) {
      const historyMap = await res.json();
      const historyItem = historyMap?.[promptId];

      const executionError = findExecutionError(historyItem);
      if (executionError) throw new Error(`ComfyUI 실행 오류: ${executionError}`);

      const images = extractImageFiles(historyItem);
      if (images.length) return images;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  return [];
}

async function downloadComfyImage(fileInfo, destPath) {
  const params = new URLSearchParams({
    filename: fileInfo.filename,
    type: fileInfo.type || "output",
    subfolder: fileInfo.subfolder || "",
  });
  const res = await fetch(`${COMFY_URL}/view?${params.toString()}`);
  if (!res.ok) throw new Error(`ComfyUI 이미지 다운로드 실패: ${res.status}`);
  const buffer = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(destPath, buffer);
}

// when/where/what/emotion을 레거시 scene_text 스타일(사실만, 꾸밈어 없이, 한 문장)로
// 조합한다. 별도 LLM 호출 없이 템플릿으로 먼저 시도 — 자연스러움이 부족하면 나중에
// 가벼운 다듬기 단계를 추가할 수 있다.
function buildScenePrompt(episode) {
  const parts = [];
  if (episode.when) parts.push(episode.when);
  if (episode.where) parts.push(`${episode.where}에서`);
  parts.push(episode.what);
  if (episode.emotion) parts.push(`분위기: ${episode.emotion}.`);
  return `${parts.join(" ")} 이 장면을 실제 사진처럼 생성해줘.`;
}

export async function generateSceneImage({ sessionId, personId, episodeIndex }) {
  const memory = getMemorySnapshot(sessionId);
  const person = memory.persons[personId];
  if (!person) throw new Error(`인물을 찾을 수 없습니다: ${personId}`);

  const episode = person.episodes[episodeIndex];
  if (!episode) throw new Error(`에피소드를 찾을 수 없습니다: ${personId}[${episodeIndex}]`);
  if (!episode.what) throw new Error("무엇을 했는지(what)가 명확하지 않은 에피소드는 이미지로 만들 수 없습니다");

  const photoPath = path.join(SESSIONS_DIR, sessionId, "media", person.photoFilename);

  publish("scene:image-requested", {
    sessionId,
    personId,
    episodeIndex,
    message: `🎨 "${episode.what}" 장면 이미지 생성 요청`,
  });

  // 동행자(companions) 중 실제로 지금 memory에 있는 인물의 크롭을 하나 고른다.
  // 없으면(혼자 있는 장면) 본인 크롭을 한 번 더 써서 2-이미지 워크플로우 구조를 유지한다.
  const companionId = (episode.companions || []).find((id) => memory.persons[id]);
  const companion = companionId ? memory.persons[companionId] : null;
  const companionPhotoPath = companion
    ? path.join(SESSIONS_DIR, sessionId, "media", companion.photoFilename)
    : photoPath;
  const companionBbox = companion ? companion.bbox : person.bbox;

  const [personCropBuffer, companionCropBuffer] = await Promise.all([
    cropPersonToBuffer(photoPath, person.bbox),
    cropPersonToBuffer(companionPhotoPath, companionBbox),
  ]);

  const workflow = loadWorkflow();
  const loadImageNodeIds = findNodeIdsByClassType(workflow, "LoadImage");
  if (loadImageNodeIds.length < 2) {
    throw new Error(`워크플로우에 LoadImage 노드가 2개 이상 필요합니다 (found: ${loadImageNodeIds.length})`);
  }

  const [crop1Filename, crop2Filename] = await Promise.all([
    uploadImageToComfy(personCropBuffer, `${personId}.jpg`),
    uploadImageToComfy(companionCropBuffer, `${companionId || personId}-companion.jpg`),
  ]);
  workflow[loadImageNodeIds[0]].inputs.image = crop1Filename;
  workflow[loadImageNodeIds[1]].inputs.image = crop2Filename;

  const geminiNodeId = findNodeIdsByClassType(workflow, "GeminiImageNode")[0];
  if (geminiNodeId) {
    workflow[geminiNodeId].inputs.prompt = buildScenePrompt(episode);
  }

  const saveImageNodeId = findNodeIdsByClassType(workflow, "SaveImage")[0];
  if (saveImageNodeId) {
    workflow[saveImageNodeId].inputs.filename_prefix = `M2M/${sessionId}/${personId}`;
  }

  const submitResult = await submitWorkflow(workflow);
  const promptId = submitResult?.prompt_id;
  if (!promptId) throw new Error("ComfyUI가 prompt_id를 반환하지 않았습니다");

  publish("scene:image-generating", {
    sessionId,
    personId,
    episodeIndex,
    promptId,
    message: "⏳ ComfyUI에서 이미지 생성 중...",
  });

  const images = await waitForImageOutput(promptId);
  if (!images.length) throw new Error("ComfyUI에서 이미지 결과를 받지 못했습니다(타임아웃)");

  const outDir = path.join(SESSIONS_DIR, sessionId, "generated-images");
  fs.mkdirSync(outDir, { recursive: true });
  const outFilename = `${personId}-${episodeIndex}-${Date.now()}.png`;
  await downloadComfyImage(images[0], path.join(outDir, outFilename));

  publish("scene:image-generated", {
    sessionId,
    personId,
    episodeIndex,
    filename: outFilename,
    message: "✅ 장면 이미지 생성 완료",
  });

  return { filename: outFilename };
}
