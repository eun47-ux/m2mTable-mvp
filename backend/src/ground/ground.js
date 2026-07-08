// backend/src/ground/ground.js
// 실제 대화는 "사진 주인"과 "사진 정보가 없는 상대방" 두 사람이 나눈다 — 사진 속
// 인물(person-N)은 대화의 화자가 아니라 대화의 **소재/대상**이다. 그래서 이 모듈이
// 하는 일은 "누가 말했는가"(화자 식별)가 아니라 "이 발화가 사진 속 누구에 대한
// 이야기인가"(주제 귀속)이다.
//
// 발화 하나에 여러 인물이 섞여 나올 수 있으므로(예: "가운데는 나고, 옆은 윤아,
// 끝은 지윤이야"), GROUND_ADAPTER(mock/real)가 발화를 인물별로 나눠서
// {personId, text, confidence, name} 배열(matches)로 돌려준다. 언급되지 않은
// 인물은 결과에 아예 포함되지 않는다 — 예전처럼 "일단 다 후보"로 취급해
// 균등하게 1/N을 뿌리지 않는다.
// (ARCHITECTURE.md 8장: Ground의 출력은 단정이 아니라 "후보 집합 + confidence"로 설계)
import path from "path";
import { GROUND_ADAPTER, SESSIONS_DIR } from "../../config.js";
import { bus, publish } from "../bus/inspectorBus.js";
import { attributeSpeech as attributeSpeechMock } from "../adapters/ground/mockGroundAdapter.js";
import { attributeSpeech as attributeSpeechReal } from "../adapters/ground/realGroundAdapter.js";

// sessionId -> { photoPath: 최근 업로드 사진의 실제 파일 경로, people: 그 사진에서 인식된 인물 목록 (+ 대화 중 알게 된 이름) }
const knownPeople = new Map();

export function registerGroundHandlers() {
  bus.on("event", async (event) => {
    if (event.type === "session:created") {
      knownPeople.delete(event.sessionId);
      return;
    }

    if (event.type === "sense:photo-uploaded") {
      const people = (event.people || []).map((p) => ({ ...p, names: [] }));
      const photoPath = path.join(SESSIONS_DIR, event.sessionId, "media", event.filename);
      knownPeople.set(event.sessionId, { photoPath, people });
      return;
    }

    if (event.type === "perceive:speech") {
      const known = knownPeople.get(event.sessionId);
      const people = known?.people || [];

      if (people.length === 0) {
        publish("ground:linked", {
          sessionId: event.sessionId,
          text: event.text,
          matches: [],
          message: `🔗 "${event.text}" → 아직 인식된 인물이 없어 누구 이야기인지 연결 못함`,
        });
        return;
      }

      const isReal = GROUND_ADAPTER === "real";
      let matches = [];
      try {
        const result = isReal
          ? await attributeSpeechReal(event.text, people, known.photoPath)
          : await attributeSpeechMock(event.text, people);
        matches = result.matches || [];
      } catch (e) {
        console.error(`Ground 귀속 실패 (${event.sessionId}):`, e.message);
      }

      // 이번 발화에서 새로 알게 된 이름은 다음 발화 판단을 위해 캐시에 누적해둔다.
      for (const match of matches) {
        if (!match.name) continue;
        const person = people.find((p) => p.personId === match.personId);
        if (person && !person.names.includes(match.name)) {
          person.names.push(match.name);
        }
      }

      const label =
        matches.length > 0
          ? matches.map((m) => m.personId).join(", ") + "에 대한 이야기로 분리"
          : "특정 인물과 연결되지 않음";

      publish("ground:linked", {
        sessionId: event.sessionId,
        text: event.text,
        matches,
        message: `🔗 "${event.text}" → ${label}`,
      });
      return;
    }

    if (event.type === "session:stopped") {
      knownPeople.delete(event.sessionId);
    }
  });
}
