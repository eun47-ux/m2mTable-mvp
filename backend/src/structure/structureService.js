// backend/src/structure/structureService.js
// Ground가 만든 연결을 인물별로 차곡차곡 쌓아서 세션 폴더의 memory.json에 저장한다.
// 1차 엔티티는 Person이다 — 사진(Photo)은 그 인물이 어디서 나왔는지 알려주는
// 부모 정보일 뿐, memory.json 안에서 정보가 쌓이는 단위는 항상 "인물"이다.
// (ARCHITECTURE.md 3장 5번: Person-primary Memory Unit)
import fs from "fs";
import path from "path";
import { SESSIONS_DIR } from "../../config.js";
import { bus, publish } from "../bus/inspectorBus.js";

const memoryCache = new Map(); // sessionId -> { persons: { [personId]: {...} } }

function memoryPath(sessionId) {
  return path.join(SESSIONS_DIR, sessionId, "memory.json");
}

function getMemory(sessionId) {
  if (!memoryCache.has(sessionId)) {
    memoryCache.set(sessionId, { persons: {} });
  }
  return memoryCache.get(sessionId);
}

function saveMemory(sessionId) {
  fs.writeFileSync(memoryPath(sessionId), JSON.stringify(getMemory(sessionId), null, 2), "utf-8");
}

// 이미지 생성 라우트 등 다른 모듈이 "지금까지 쌓인 인물/에피소드"를 읽어야 할 때 쓴다.
// 내부 캐시를 직접 넘기면 실수로 변형될 수 있으니 얕은 복사본을 준다.
export function getMemorySnapshot(sessionId) {
  const memory = getMemory(sessionId);
  return { persons: { ...memory.persons } };
}

export function registerStructureHandlers() {
  bus.on("event", (event) => {
    if (event.type === "session:created") {
      memoryCache.set(event.sessionId, { persons: {} });
      return;
    }

    if (event.type === "sense:photo-uploaded") {
      const memory = getMemory(event.sessionId);
      for (const person of event.people || []) {
        memory.persons[person.personId] = {
          personId: person.personId,
          photoFilename: event.filename,
          bbox: person.bbox,
          names: [],
          episodes: [],
        };
      }
      saveMemory(event.sessionId);
      publish("structure:updated", {
        sessionId: event.sessionId,
        message: `🧠 인물 ${(event.people || []).length}명 메모리에 새로 등록`,
      });
      return;
    }

    if (event.type === "ground:linked") {
      const memory = getMemory(event.sessionId);
      let updatedCount = 0;

      for (const match of event.matches || []) {
        const person = memory.persons[match.personId];
        if (!person) continue;
        person.episodes.push({
          text: match.text,
          confidence: match.confidence,
          at: event.at,
          when: match.when ?? null,
          where: match.where ?? null,
          what: match.what ?? null,
          emotion: match.emotion ?? null,
          companions: match.companions ?? [],
        });
        if (match.name && !person.names.includes(match.name)) {
          person.names.push(match.name);
        }
        updatedCount++;
      }

      if (updatedCount > 0) {
        saveMemory(event.sessionId);
        publish("structure:updated", {
          sessionId: event.sessionId,
          message: `🧠 인물 ${updatedCount}명의 기록에 에피소드 추가됨`,
        });
      }
    }
  });
}
