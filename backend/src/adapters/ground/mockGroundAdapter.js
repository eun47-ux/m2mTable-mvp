// backend/src/adapters/ground/mockGroundAdapter.js
// 진짜 텍스트 이해 없이, 문장 부호로 대충 나눈 뒤 후보 인물에게 순서대로 하나씩
// 배분한다. 실제 귀속 품질을 흉내내려는 게 아니라 mockVisionAdapter/mockSpeechAdapter와
// 같은 역할 — API 비용 없이 "발화 하나 -> 여러 인물에게 각자 다른 텍스트로 나뉘어
// 붙는다"는 파이프라인 구조 자체를 테스트하기 위한 것이다.
let cursor = 0;

export async function attributeSpeech(text, people) {
  if (!people.length) return { matches: [] };

  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const pieces = sentences.length > 0 ? sentences : [text];

  const matches = pieces.map((piece) => {
    const person = people[cursor % people.length];
    cursor += 1;
    return {
      personId: person.personId,
      text: piece,
      confidence: 0.5,
      name: null,
      when: null,
      where: null,
      what: null,
      emotion: null,
      companions: [],
    };
  });

  return { matches };
}
