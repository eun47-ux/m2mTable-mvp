// backend/src/structure/structureService.js
// Ground가 만든 연결을 세션 폴더의 memory.json에 저장한다.
// 1차 엔티티는 Scene이다 — 인물(Person)은 이제 신원 정보(이름, bbox, 사진 주인
// 여부)만 갖고, 실제 "추억/장면" 데이터는 scenes 배열에 독립적으로 쌓인다. 각
// scene은 participants 배열로 누가 함께 있었는지 담기 때문에, 인물별 화면은
// "이 scene에 내가 참여자로 들어있는가"로 걸러서 보여주는 뷰일 뿐이다.
// (예전 Person-primary 방식은 같은 장면이 인물마다 따로 복사돼서 한쪽만 채워지는
// 비대칭 문제가 있었음 — Scene을 1차 엔티티로 바꿔서 근본적으로 해결)
import fs from "fs";
import path from "path";
import { SESSIONS_DIR } from "../../config.js";
import { bus, publish } from "../bus/inspectorBus.js";

const memoryCache = new Map(); // sessionId -> { persons: {[personId]:{...}}, scenes: [...] }

function memoryPath(sessionId) {
  return path.join(SESSIONS_DIR, sessionId, "memory.json");
}

function getMemory(sessionId) {
  if (!memoryCache.has(sessionId)) {
    memoryCache.set(sessionId, { persons: {}, scenes: [] });
  }
  return memoryCache.get(sessionId);
}

function saveMemory(sessionId) {
  fs.writeFileSync(memoryPath(sessionId), JSON.stringify(getMemory(sessionId), null, 2), "utf-8");
}

// 이미지 생성 라우트 등 다른 모듈이 "지금까지 쌓인 인물/장면"을 읽어야 할 때 쓴다.
// 내부 캐시를 직접 넘기면 실수로 변형될 수 있으니 얕은 복사본을 준다.
export function getMemorySnapshot(sessionId) {
  const memory = getMemory(sessionId);
  return { persons: { ...memory.persons }, scenes: [...memory.scenes] };
}

export function registerStructureHandlers() {
  bus.on("event", (event) => {
    if (event.type === "session:created") {
      memoryCache.set(event.sessionId, { persons: {}, scenes: [] });
      return;
    }

    if (event.type === "sense:photo-uploaded") {
      const memory = getMemory(event.sessionId);
      // 세션당 사진은 최신 것으로 교체한다("한 세션 = 사진 한 장" 가정) — 안 그러면
      // 같은 세션에서 재업로드/재캡처할 때마다 이전 사진의 인물이 안 지워지고
      // 계속 남아서 인원 수가 무한히 늘어난다.
      memory.persons = {};
      for (const person of event.people || []) {
        memory.persons[person.personId] = {
          personId: person.personId,
          photoFilename: event.filename,
          bbox: person.bbox,
          names: [],
          isOwner: false,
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
      let changed = false;

      for (const p of event.people || []) {
        const person = memory.persons[p.personId];
        if (!person) continue;
        if (p.name && !person.names.includes(p.name)) {
          person.names.push(p.name);
          changed = true;
        }
        if (p.isSelf && !person.isOwner) {
          person.isOwner = true;
          changed = true;
        }
      }

      for (const scene of event.scenes || []) {
        memory.scenes.push({
          sceneId: scene.sceneId,
          participants: scene.participants || [],
          text: scene.text,
          confidence: scene.confidence,
          when: scene.when ?? null,
          where: scene.where ?? null,
          what: scene.what,
          emotion: scene.emotion ?? null,
          at: event.at,
        });
        changed = true;
      }

      if (changed) {
        saveMemory(event.sessionId);
        publish("structure:updated", {
          sessionId: event.sessionId,
          message: `🧠 장면 ${(event.scenes || []).length}개 추가, 인물 정보 갱신됨`,
        });
      }
    }
  });
}
