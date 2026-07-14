// backend/config.js
// 서버 설정값을 한 군데 모아두는 파일 (환경변수 .env에서 읽어옴, 없으면 기본값 사용)
import dotenv from "dotenv";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

// override: true — 쉘에 이미 같은 이름의 환경변수가 설정돼 있어도 .env 값을 우선시한다.
// (기본 동작은 이미 있는 값을 안 건드리는데, 그러면 쉘에 남아있는 예전 값이 계속
// .env를 무시하게 돼서 원인 찾기가 어렵다 - 프로젝트를 쉘 상태와 무관하게 만든다)
dotenv.config({ override: true });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 3001은 다른 프로젝트(m2mTable-mvp2)가 이미 쓰고 있어서 3002를 기본값으로 사용
export const PORT = process.env.PORT || 3002;
export const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN || "http://localhost:5173";

// 세션별 데이터(session.json, events.jsonl, media 등)가 저장될 폴더
export const SESSIONS_DIR = path.join(__dirname, "data", "sessions");
fs.mkdirSync(SESSIONS_DIR, { recursive: true });

// "mock" | "real" — 어느 어댑터를 쓸지 (ARCHITECTURE.md 4장: 모델 호출은 교체 가능한 어댑터)
export const VISION_ADAPTER = process.env.VISION_ADAPTER || "mock";
export const STT_ADAPTER = process.env.STT_ADAPTER || "mock";
export const GROUND_ADAPTER = process.env.GROUND_ADAPTER || "mock";
export const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";

// 장면 이미지 생성용 ComfyUI 서버 (레거시 2025_LBW_M2M와 동일한 서버/워크플로우 재사용)
export const COMFY_URL = process.env.COMFY_URL || "http://143.248.107.38:8188";
export const COMFY_API_KEY = process.env.COMFY_API_KEY || "";
export const IMAGE_WORKFLOW_PATH = path.join(__dirname, "workflows", "scene_image_api.json");
