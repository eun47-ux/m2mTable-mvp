// backend/src/ground/ground.js
// 실제 대화는 "사진 주인"과 "사진 정보가 없는 상대방" 두 사람이 나눈다 — 사진 속
// 인물(person-N)은 대화의 화자가 아니라 대화의 **소재/대상**이다. 그래서 이 모듈이
// 하는 일은 "누가 말했는가"(화자 식별)가 아니라 "이 발화가 사진 속 누구에 대한
// 이야기인가"(주제 귀속)이다.
//
// Scene이 1차 엔티티다. 발화 하나에 여러 인물이 섞여 나올 수 있고(예: "가운데는
// 나고, 옆은 윤아"), 같은 인물에 대해서도 서로 다른 장면이 여러 개 나올 수 있으므로,
// GROUND_ADAPTER(mock/real)가 발화를 {people, scenes}로 나눠서 돌려준다.
// - people: 이름/본인 여부 같은 신원 정보(장면과 무관).
// - scenes: 실제 있었던 장면마다 participants(그 장면에 함께 있던 사람 전원)를
//   가진 독립 레코드. "주인공 1명 + companions"로 나누지 않는 이유는, 그러면
//   같은 장면인데 한쪽 인물에만 정보가 채워지는 비대칭이 생기기 때문 — 참여자
//   전원이 동등하게 같은 scene을 공유하면 이 문제 자체가 없어진다.
// (ARCHITECTURE.md 8장: Ground의 출력은 단정이 아니라 "후보 집합 + confidence"로 설계)
import path from "path";
import { GROUND_ADAPTER, SESSIONS_DIR } from "../../config.js";
import { bus, publish } from "../bus/inspectorBus.js";
import { attributeSpeech as attributeSpeechMock } from "../adapters/ground/mockGroundAdapter.js";
import { attributeSpeech as attributeSpeechReal } from "../adapters/ground/realGroundAdapter.js";

// sessionId -> { photoPath, people: [{personId,bbox,names}], ownerPersonId }
const knownPeople = new Map();

let sceneCounter = 0;

export function registerGroundHandlers() {
  bus.on("event", async (event) => {
    if (event.type === "session:created") {
      knownPeople.delete(event.sessionId);
      return;
    }

    if (event.type === "sense:photo-uploaded") {
      const people = (event.people || []).map((p) => ({ ...p, names: [] }));
      const photoPath = path.join(SESSIONS_DIR, event.sessionId, "media", event.filename);
      knownPeople.set(event.sessionId, { photoPath, people, ownerPersonId: null });
      return;
    }

    if (event.type === "perceive:speech") {
      const known = knownPeople.get(event.sessionId);
      const people = known?.people || [];

      if (people.length === 0) {
        publish("ground:linked", {
          sessionId: event.sessionId,
          text: event.text,
          people: [],
          scenes: [],
          message: `🔗 "${event.text}" → 아직 인식된 인물이 없어 누구 이야기인지 연결 못함`,
        });
        return;
      }

      const isReal = GROUND_ADAPTER === "real";
      let result = { people: [], scenes: [] };
      try {
        result = isReal
          ? await attributeSpeechReal(event.text, people, known.photoPath, known.ownerPersonId)
          : await attributeSpeechMock(event.text, people);
      } catch (e) {
        console.error(`Ground 귀속 실패 (${event.sessionId}):`, e.message);
      }

      // 이름/사진 주인 정보는 세션 동안 계속 기억해서 다음 발화 판단에 다시 알려준다.
      for (const p of result.people || []) {
        const person = people.find((x) => x.personId === p.personId);
        if (!person) continue;
        if (p.name && !person.names.includes(p.name)) {
          person.names.push(p.name);
        }
        if (p.isSelf && !known.ownerPersonId) {
          known.ownerPersonId = p.personId;
        }
      }

      // sceneId를 여기서 한 번만 만들어서, 이 이벤트를 받는 프론트/structureService가
      // 항상 같은 ID를 쓰게 한다(나중에 이미지 생성 요청이 이 ID로 정확한 scene을 찾음).
      const scenes = (result.scenes || []).map((scene) => ({
        ...scene,
        sceneId: `scene-${++sceneCounter}-${Date.now()}`,
      }));

      const label = scenes.length > 0 ? `${scenes.length}개 장면으로 분리` : "특정 장면과 연결되지 않음";

      publish("ground:linked", {
        sessionId: event.sessionId,
        text: event.text,
        people: result.people || [],
        scenes,
        message: `🔗 "${event.text}" → ${label}`,
      });
      return;
    }

    if (event.type === "session:stopped") {
      knownPeople.delete(event.sessionId);
    }
  });
}
