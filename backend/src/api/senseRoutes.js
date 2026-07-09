// backend/src/api/senseRoutes.js
import { Router } from "express";
import multer from "multer";
import { savePhotoUpload } from "../sense/senseService.js";
import { getSession } from "../session/sessionService.js";
import { analyzePhoto } from "../perceive/scene/analyzer.js";
import { publish } from "../bus/inspectorBus.js";

const upload = multer({ dest: "tmp/" });
const router = Router();

// 사진 한 장을 저장 + 인식하는 공통 로직. 수동 업로드든(사람이 파일 선택)
// Photo Watcher의 자동 캡처든(카메라가 스스로 판단해서 캡처) 여기로 합류한다 —
// 서버 입장에서는 사진이 어떻게 왔는지와 무관하게 결과가 동일해야 하기 때문.
// source만 다르게 남겨서 나중에 events.jsonl을 볼 때 구분할 수 있게 한다
// (Speech Debug의 injected: true와 같은 이유 — 연구 데이터 신뢰성).
async function handlePhotoUpload(req, res, source) {
  try {
    const { sessionId } = req.params;
    const session = getSession(sessionId);

    if (session.status !== "running") {
      return res.status(400).json({ ok: false, error: "세션이 진행 중일 때만 업로드할 수 있습니다." });
    }
    if (!req.file) {
      return res.status(400).json({ ok: false, error: "photo 파일이 필요합니다." });
    }

    const result = savePhotoUpload(sessionId, req.file);
    // photoId로 filename을 넘겨서, 사진마다 인물 ID가 겹치지 않게 한다
    const analysis = await analyzePhoto(result.filename, result.path);
    const modeLabel = analysis.mock ? "mock" : "real";
    console.log(`🖼️  사진 업로드됨(${source}): ${sessionId} → ${result.filename}`);
    console.log(`🧑 인식 결과(${modeLabel}): ${analysis.peopleCount}명`);
    publish("sense:photo-uploaded", {
      sessionId,
      filename: result.filename, // 이 인물들이 어느 사진에서 나왔는지 (Structure가 사용)
      people: analysis.people, // Ground가 발화를 연결할 때 참고하는 "현재 인식된 인물 목록"
      source, // "manual-upload" | "auto-capture"
      message: `🖼️ 사진 업로드 + 인식 완료 (${analysis.peopleCount}명, ${modeLabel}${source === "auto-capture" ? ", 자동 캡처" : ""})`,
    });
    res.json({ ok: true, ...result, analysis });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
}

router.post("/session/:sessionId/upload-photo", upload.single("photo"), (req, res) =>
  handlePhotoUpload(req, res, "manual-upload")
);

// Photo Watcher(웹캠 화면을 계속 지켜보다가, 변화가 있다가 다시 안정된 순간을
// 감지하면 자동으로 캡처해서 여기로 보낸다)가 쓰는 경로. 업로드와 저장/인식
// 로직은 완전히 동일하고, source 태그만 다르다.
router.post("/session/:sessionId/auto-capture", upload.single("photo"), (req, res) =>
  handlePhotoUpload(req, res, "auto-capture")
);

export default router;
