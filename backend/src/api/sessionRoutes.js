// backend/src/api/sessionRoutes.js
import { Router } from "express";
import { createSession, getSession, startSession, stopSession } from "../session/sessionService.js";

const router = Router();

router.post("/session/create", (req, res) => {
  try {
    const session = createSession(req.body?.sessionId);
    res.json({ ok: true, session });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

router.get("/session/:sessionId", (req, res) => {
  try {
    const session = getSession(req.params.sessionId);
    res.json({ ok: true, session });
  } catch (e) {
    res.status(404).json({ ok: false, error: e.message });
  }
});

router.post("/session/:sessionId/start", (req, res) => {
  try {
    const session = startSession(req.params.sessionId);
    res.json({ ok: true, session });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

router.post("/session/:sessionId/stop", (req, res) => {
  try {
    const session = stopSession(req.params.sessionId);
    res.json({ ok: true, session });
  } catch (e) {
    res.status(400).json({ ok: false, error: e.message });
  }
});

export default router;
