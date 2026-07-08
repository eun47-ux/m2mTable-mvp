// backend/src/perceive/scene/analyzer.js
// Photo Analyzer: 어느 Vision 어댑터(mock/real)를 쓸지 고르고, 그 결과에
// photoId 기반으로 고유한 personId를 붙여 우리 시스템 공통 형태로 정리한다.
// VISION_ADAPTER=mock이면 가짜 인물, real이면 YOLOv8로 실제 감지한 인물.
import { VISION_ADAPTER } from "../../../config.js";
import { detectPeople as detectPeopleMock } from "../../adapters/vision/mockVisionAdapter.js";
import { detectPeople as detectPeopleReal } from "../../adapters/vision/realVisionAdapter.js";

// photoId: 이 분석이 어느 사진에 속하는지 구분하는 값(예: 업로드 파일명).
// 사진을 여러 장 올리면 매번 person-1, person-2...로 이름이 겹치므로,
// 사진마다 다른 photoId를 붙여서 세션 전체에서 인물 ID가 고유하도록 만든다.
export async function analyzePhoto(photoId, imagePath) {
  const isReal = VISION_ADAPTER === "real";
  const detections = isReal ? await detectPeopleReal(imagePath) : await detectPeopleMock();

  const people = detections.map((d, i) => ({
    personId: `${photoId}-person-${i + 1}`,
    bbox: d.bbox,
  }));

  return { peopleCount: people.length, people, mock: !isReal };
}
