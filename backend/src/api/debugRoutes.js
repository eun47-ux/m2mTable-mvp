// backend/src/api/debugRoutes.js
// 연구자가 파이프라인을 테스트하기 위한 "수동 개입" 엔드포인트 모음.
// 실제 센싱 경로(Sense/Perceive)를 흉내내는 게 아니라, 그 뒷단(Ground/Structure)만
// 따로 테스트할 수 있게 지름길을 열어준다. 그래서 이벤트에 항상 "직접 입력"임을
// 남겨서, 나중에 events.jsonl을 다시 볼 때 실제 발화와 헷갈리지 않게 한다.
import { Router } from "express";
import { getSession } from "../session/sessionService.js";
import { publish } from "../bus/inspectorBus.js";

const router = Router();

router.post("/session/:sessionId/inject-speech", (req, res) => {
  try {
    const { sessionId } = req.params;
    const session = getSession(sessionId);

    if (session.status !== "running") {
      return res.status(400).json({ ok: false, error: "세션이 진행 중일 때만 입력할 수 있습니다." });
    }

    const text = (req.body?.text || "").trim();
    if (!text) {
      return res.status(400).json({ ok: false, error: "text가 비어 있습니다." });
    }

    publish("perceive:speech", {
      sessionId,
      text,
      injected: true, // STT를 거치지 않고 연구자가 직접 넣은 발화라는 표시
      message: `🗣️ "${text}" (직접 입력)`,
    });

    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

export default router;
