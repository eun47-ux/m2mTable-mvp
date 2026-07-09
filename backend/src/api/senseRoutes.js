// backend/src/api/senseRoutes.js
import { Router } from "express";
import multer from "multer";
import { savePhotoUpload } from "../sense/senseService.js";
import { getSession } from "../session/sessionService.js";
import { analyzePhoto } from "../perceive/scene/analyzer.js";
import { bus, publish } from "../bus/inspectorBus.js";

const upload = multer({ dest: "tmp/" });
const router = Router();

// 지금은 "한 세션 = 사진 한 장" 시나리오로 설계한다. Photo Watcher가 세션당
// 한 번만 자동으로 캡처하도록, 성공한 세션ID를 여기 기록해둔다. 수동 업로드
// (사진 업로드 탭, "지금 바로 캡처" 버튼)는 이 잠금과 무관하게 언제든 가능하다 —
// 연구자가 의도적으로 재업로드/재캡처하려는 것까지 막을 이유는 없기 때문.
// 한 세션에 여러 사진을 다루도록 확장하게 되면 이 잠금 자체를 다시 검토해야 한다.
const autoCaptureLocked = new Set();
bus.on("event", (event) => {
  if (event.type === "session:created") autoCaptureLocked.delete(event.sessionId);
});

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
      res.status(400).json({ ok: false, error: "세션이 진행 중일 때만 업로드할 수 있습니다." });
      return false;
    }
    if (!req.file) {
      res.status(400).json({ ok: false, error: "photo 파일이 필요합니다." });
      return false;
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
    return true;
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
    return false;
  }
}

router.post("/session/:sessionId/upload-photo", upload.single("photo"), (req, res) =>
  handlePhotoUpload(req, res, "manual-upload")
);

// Photo Watcher(웹캠 화면을 계속 지켜보다가, 변화가 있다가 다시 안정된 순간을
// 감지하면 자동으로 캡처해서 여기로 보낸다)가 쓰는 경로. 업로드와 저장/인식
// 로직은 완전히 동일하고, source 태그만 다르다. 세션당 한 번만 통과시킨다 —
// 그 이후로는 사진이 살짝 움직여도 새 사진으로 오인해 계속 재감지되는 문제가 있었음.
router.post("/session/:sessionId/auto-capture", upload.single("photo"), async (req, res) => {
  const { sessionId } = req.params;
  if (autoCaptureLocked.has(sessionId)) {
    return res.json({ ok: true, skipped: true, reason: "already-captured" });
  }
  autoCaptureLocked.add(sessionId); // 분석이 오래 걸리는 동안 중복 요청이 겹치는 것도 막는다
  const success = await handlePhotoUpload(req, res, "auto-capture");
  if (!success) autoCaptureLocked.delete(sessionId); // 실패했으면 다시 시도할 수 있게 잠금을 풀어준다
});

export default router;
