// backend/src/adapters/ground/realGroundAdapter.js
// 진짜 귀속 판단: 발화 텍스트 + 후보 인물의 실제 크롭 이미지(왼쪽부터 순서, 지금까지
// 알려진 이름)를 OpenAI Chat Completions(gpt-4o, 멀티모달)에 넘겨서 두 가지를 뽑는다.
//
// - people: 이 발화에서 이름이 밝혀지거나 자기 자신으로 지목된 "신원 정보"만
//   (장면과 무관한, 사람에 대한 사실).
// - scenes: 실제로 있었던 구체적인 장면/추억. participants 배열에 그 장면에
//   함께 있었던 사람 전원(발화자 본인 포함)을 담는다 — "주인공 1명 + companions"로
//   나누던 예전 방식은 "같은 장면인데 누구 쪽엔 채워지고 누구 쪽엔 안 채워지는"
//   비대칭 문제가 있었다. participants를 쓰면 장면이 하나만 존재하고 모두가
//   동등한 참여자라서 이 문제 자체가 생기지 않는다.
//
// 텍스트만으로는 "검정색옷 제일 끝" 같은 외형 묘사를 실제로 확인할 방법이 없어서
// bbox 위치 순서만으로 추측하다가 엉뚱한 사람에게 붙는 문제가 있었다. 그래서 각
// 인물을 bbox대로 잘라낸 실제 이미지를 같이 보내 모델이 옷 색깔 등을 직접
// 확인하고 판단하게 한다.
import OpenAI from "openai";
import { OPENAI_API_KEY } from "../../../config.js";
import { cropPersonToDataUrl } from "../../lib/cropImage.js";

const openai = new OpenAI({ apiKey: OPENAI_API_KEY });

const RESPONSE_SCHEMA = {
  name: "ground_attribution",
  schema: {
    type: "object",
    properties: {
      reasoning: {
        type: "string",
        description:
          "발화에 등장하는 인물 언급을 순서대로 나열하고, 각 이미지를 실제로 보고 옷 색깔 등 외형이 일치하는지 확인한 뒤 몇 번째 인물인지 정리한다. 그다음 이 발화에 몇 개의 서로 다른 장면(다른 때/장소/활동)이 있는지, 각 장면에 누가 함께 있었는지 정리한다. people/scenes를 채우기 전에 먼저 여기서 정리한다.",
      },
      people: {
        type: "array",
        items: {
          type: "object",
          properties: {
            personId: { type: "string" },
            name: { type: ["string", "null"] },
            isSelf: { type: "boolean" },
          },
          required: ["personId", "name", "isSelf"],
          additionalProperties: false,
        },
        description: "이름이 밝혀졌거나 발화자 본인으로 지목된 인물마다 하나씩. 장면과 무관한 신원 정보.",
      },
      scenes: {
        type: "array",
        items: {
          type: "object",
          properties: {
            participants: { type: "array", items: { type: "string" } },
            text: { type: "string" },
            confidence: { type: "number" },
            when: { type: ["string", "null"] },
            where: { type: ["string", "null"] },
            what: { type: "string" },
            emotion: { type: ["string", "null"] },
          },
          required: ["participants", "text", "confidence", "when", "where", "what", "emotion"],
          additionalProperties: false,
        },
        description: "실제로 있었던 구체적인 장면마다 하나씩. what이 불분명하면 scene으로 만들지 않는다.",
      },
    },
    required: ["reasoning", "people", "scenes"],
    additionalProperties: false,
  },
  strict: true,
};

function buildPromptText(text, people, ownerPersonId) {
  const ownerLine = ownerPersonId
    ? `\n참고: personId="${ownerPersonId}"는 이미 이 세션에서 사진 주인(발화자 본인)으로 확인되었다. "나", "나랑", "우리"라는 표현은 이 인물을 가리킨다.\n`
    : "";

  return `아래는 사진을 보며 나눈 대화 중 한 발화(transcript)다. 이 발화에서 언급된 인물들의 실제 크롭 사진을 아래에 왼쪽부터 순서대로 붙여준다. 각 이미지를 직접 보고, 발화에서 말한 옷 색깔 등 외형 묘사가 실제로 어느 이미지와 맞는지 확인해서 판단해라 — 위치 순서만으로 추측하지 말고 반드시 이미지를 봐라.
${ownerLine}
발화:
"""
${text}
"""

이 발화를 분석해서 두 가지, people(신원 정보)과 scenes(실제 장면)를 뽑아라.

## people
발화에서 이름이 밝혀지거나("이름은 윤아"), 발화자 본인으로 지목된("이 사람이 나야", "이게 나야") 인물마다 하나씩 만든다.
- personId: 옷 색깔·헤어스타일 등 외형 묘사가 나오면 실제 이미지를 보고 그 외형과 일치하는 사람으로 배정한다. 이미지상 외형과 다르면 절대 배정하지 않는다. "가운데/옆/제일 끝/왼쪽/오른쪽" 같은 상대 위치 표현은 이미지가 주어진 왼쪽부터의 순서로 해석하되, 외형 묘사와 충돌하면 외형을 우선한다.
- name: 그 인물의 실제 이름이 명시적으로 언급됐으면 넣고, 아니면 null.
- isSelf: 발화자가 자기 자신으로 지목했으면 true, 아니면 false. name과 isSelf는 서로 다른 사람에 대한 것일 수도, 같은 사람에 대한 것일 수도 있다(예: 나중에 발화자가 자기 이름도 말하면 둘 다 채워질 수 있음).

## scenes
발화 속에서 실제로 있었던 구체적인 장면/사건마다 하나씩 만든다.
- participants: 그 장면에 함께 있었던 사람 전원의 personId(발화자 본인이 함께 있었으면 위 ownerPersonId 또는 이번에 새로 지목된 본인도 포함시킨다). 한 명만 언급됐으면 1명만 넣는다.
- what: 반드시 채운다 — 무엇을 했는지 불분명하면 그건 scene이 아니다(그럴 땐 scenes에 넣지 말고, 이름/자기소개 정보는 people에만 남긴다).
- when/where/emotion: 발화에 명시적으로 나온 경우에만 채우고, 없으면 null(추측해서 채우지 말 것). 이 값들은 나중에 그 장면을 그림으로 그리는 데 쓰일 것이므로, 있으면 짧고 구체적이며 눈에 보이는 표현으로 쓴다(예: where: "떡볶이 가게", what: "매운 떡볶이를 먹으며 웃음", emotion: "즐거움"). emotion은 그 장면/추억 자체의 감정이지, 지금 이 얘기를 하는 발화자의 말투나 기분이 아니다.
- text: 그 장면을 설명한 원문 문장(들). 여러 문장이 이어져도 **같은 장면**(비슷한 때·장소·활동)이면 하나로 합친다.
- confidence: 인물 배정과 장면 해석이 얼마나 확실한지(외형과 이름/관계까지 명확히 일치할수록 1에 가깝게, 애매하면 낮게).
- **서로 다른 장면은 절대 하나로 합치지 않는다.** 같은 인물이 등장해도 다른 때·장소·활동이면 별도의 scene을 만든다. 예: "어제 윤아랑 떡볶이 먹었어. 근데 지난 주말엔 같이 영화도 봤어"는 서로 다른 장면 2개(떡볶이 장면, 영화 장면)이므로 scenes에 2개를 만든다.
- 발화 중 사진 자체에 대한 얘기이거나(예: "이건 부산 놀러갔을 때 사진") 특정 장면을 가리키지 않는 부분은 결과에서 뺀다.
- 언급되지 않은 인물은 participants에 넣지 않는다.`;
}

async function buildMessageContent(text, people, photoPath, ownerPersonId) {
  const content = [{ type: "text", text: buildPromptText(text, people, ownerPersonId) }];

  for (let i = 0; i < people.length; i++) {
    const p = people[i];
    const names = p.names?.length ? ` / 알려진 이름: ${p.names.join(", ")}` : "";
    const dataUrl = await cropPersonToDataUrl(photoPath, p.bbox);
    content.push({
      type: "text",
      text: `${i + 1}번째(왼쪽부터 순서) personId="${p.personId}"${names}의 실제 사진:`,
    });
    content.push({ type: "image_url", image_url: { url: dataUrl } });
  }

  return content;
}

export async function attributeSpeech(text, people, photoPath, ownerPersonId) {
  if (!people.length) return { people: [], scenes: [] };

  const sorted = [...people].sort((a, b) => a.bbox.x - b.bbox.x);
  const content = await buildMessageContent(text, sorted, photoPath, ownerPersonId);

  const completion = await openai.chat.completions.create({
    model: "gpt-4o",
    temperature: 0,
    messages: [{ role: "user", content }],
    response_format: { type: "json_schema", json_schema: RESPONSE_SCHEMA },
  });

  const raw = completion.choices[0]?.message?.content || "{}";
  const parsed = JSON.parse(raw);
  return {
    people: Array.isArray(parsed.people) ? parsed.people : [],
    scenes: Array.isArray(parsed.scenes) ? parsed.scenes : [],
  };
}
