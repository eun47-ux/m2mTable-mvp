// backend/src/api/compileRoutes.js
// 발화마다 실시간으로 도는 Ground/Structure와 달리, 이미지 생성은 연구자가 "이
// 에피소드로 이미지 만들기"를 명시적으로 눌렀을 때만 도는 별도 단계다(ComfyUI
// 호출 자체가 느리고 비용이 들기 때문에 실시간 경로에 절대 끼워넣지 않는다).
import { Router } from "express";
import { generateSceneImage } from "../compile/sceneImageService.js";

const router = Router();

router.post("/session/:sessionId/generate-image", async (req, res) => {
  try {
    const { sessionId } = req.params;
    const { personId, episodeIndex } = req.body || {};

    if (!personId || episodeIndex === undefined || episodeIndex === null) {
      return res.status(400).json({ ok: false, error: "personId와 episodeIndex가 필요합니다." });
    }

    const result = await generateSceneImage({ sessionId, personId, episodeIndex });
    res.json({ ok: true, ...result });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

export default router;
