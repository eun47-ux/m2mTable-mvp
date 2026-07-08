// backend/src/api/senseRoutes.js
import { Router } from "express";
import multer from "multer";
import { savePhotoUpload } from "../sense/senseService.js";
import { getSession } from "../session/sessionService.js";
import { analyzePhoto } from "../perceive/scene/analyzer.js";
import { publish } from "../bus/inspectorBus.js";

const upload = multer({ dest: "tmp/" });
const router = Router();

router.post("/session/:sessionId/upload-photo", upload.single("photo"), async (req, res) => {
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
    console.log(`🖼️  사진 업로드됨: ${sessionId} → ${result.filename}`);
    console.log(`🧑 인식 결과(${modeLabel}): ${analysis.peopleCount}명`);
    publish("sense:photo-uploaded", {
      sessionId,
      filename: result.filename, // 이 인물들이 어느 사진에서 나왔는지 (Structure가 사용)
      people: analysis.people, // Ground가 발화를 연결할 때 참고하는 "현재 인식된 인물 목록"
      message: `🖼️ 사진 업로드 + 인식 완료 (${analysis.peopleCount}명, ${modeLabel})`,
    });
    res.json({ ok: true, ...result, analysis });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

export default router;
