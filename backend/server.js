// backend/server.js
import http from "http";
import express from "express";
import cors from "cors";
import { Server } from "socket.io";
import { PORT, FRONTEND_ORIGIN, SESSIONS_DIR } from "./config.js";
import sessionRoutes from "./src/api/sessionRoutes.js";
import senseRoutes from "./src/api/senseRoutes.js";
import debugRoutes from "./src/api/debugRoutes.js";
import compileRoutes from "./src/api/compileRoutes.js";
import { registerSenseHandlers } from "./src/sense/senseSocket.js";
import { bus } from "./src/bus/inspectorBus.js";
import { appendEventToLog } from "./src/bus/eventLog.js";
import { registerGroundHandlers } from "./src/ground/ground.js";
import { registerStructureHandlers } from "./src/structure/structureService.js";
import { registerSpeechPerceptionHandlers } from "./src/perceive/speech/speechPerception.js";

const app = express();

app.use(cors({ origin: FRONTEND_ORIGIN }));
app.use(express.json());

app.get("/api/health", (req, res) => {
  res.json({ ok: true, message: "backend is running" });
});

app.use("/api", sessionRoutes);
app.use("/api", senseRoutes);
app.use("/api", debugRoutes);
app.use("/api", compileRoutes);

// 세션 폴더 안의 파일(업로드한 사진 등)을 브라우저에서 바로 볼 수 있게 정적으로 서빙
app.use("/sessions", express.static(SESSIONS_DIR));

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: FRONTEND_ORIGIN },
  // 영상 청크가 socket.io 기본 1MB 제한보다 커질 수 있어 넉넉히 늘려둔다
  maxHttpBufferSize: 1e7,
});
registerSenseHandlers(io);

// 내부 이벤트 버스에 뭔가 발행되면
// 1) 접속한 모든 프론트엔드(Timeline Inspector)에게 실시간으로 전달하고
// 2) 세션 폴더의 events.jsonl에도 한 줄 남긴다 (나중에 다시 읽어볼 수 있도록)
// 이 구독을 registerGroundHandlers() 등보다 먼저 등록해둬야, 파생 이벤트가
// 원본 이벤트보다 로그에 먼저 찍히는 일이 없다 (같은 버스에 동기적으로 재귀
// 발행되기 때문에 등록 순서가 곧 처리 순서다).
bus.on("event", (event) => {
  io.emit("inspector:event", event);
  appendEventToLog(event);
});

registerGroundHandlers();
registerStructureHandlers();
registerSpeechPerceptionHandlers();

server.listen(PORT, () => {
  console.log(`✅ Backend on http://localhost:${PORT}`);
});
