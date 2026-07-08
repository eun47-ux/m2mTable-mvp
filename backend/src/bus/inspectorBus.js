// backend/src/bus/inspectorBus.js
// 파이프라인 여기저기서 "이런 일이 있었다"를 알리고 싶을 때 여기에 publish()만 호출한다.
// server.js가 이 이벤트들을 받아서 Timeline Inspector(프론트엔드)로 실시간 전달한다.
// (Step 5에서 이 이벤트들을 events.jsonl 파일에도 이어붙일 예정 — 지금은 전달만 한다)
import { EventEmitter } from "events";

export const bus = new EventEmitter();

export function publish(type, payload) {
  bus.emit("event", { type, at: new Date().toISOString(), ...payload });
}
