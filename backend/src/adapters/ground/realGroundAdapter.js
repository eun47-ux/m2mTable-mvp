// backend/src/adapters/ground/realGroundAdapter.js
// 진짜 귀속 판단: 발화 텍스트 + 후보 인물의 실제 크롭 이미지(왼쪽부터 순서, 지금까지
// 알려진 이름)를 OpenAI Chat Completions(gpt-4o, 멀티모달)에 넘겨서, 발화 안에서
// 각 인물에 대해 언급된 부분만 뽑아 인물별로 분리한다. 관계없는 인물은 결과에서
// 아예 뺀다(강제로 전원에게 안 붙임).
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
          "발화에 등장하는 인물 언급을 순서대로 나열하고, 각 이미지를 실제로 보고 옷 색깔 등 외형이 일치하는지 확인한 뒤 몇 번째 인물로 판단했는지와 그 근거를 짧게 적는다. 그다음 한 인물에 대해 서로 다른 장면(다른 때/장소/활동)이 여러 개 언급되는지도 확인해서 몇 개의 장면으로 나눌지 정리한다. matches를 채우기 전에 먼저 여기서 정리한다.",
      },
      matches: {
        type: "array",
        items: {
          type: "object",
          properties: {
            personId: { type: "string" },
            text: { type: "string" },
            confidence: { type: "number" },
            name: { type: ["string", "null"] },
            when: { type: ["string", "null"] },
            where: { type: ["string", "null"] },
            what: { type: ["string", "null"] },
            emotion: { type: ["string", "null"] },
            companions: {
              type: "array",
              items: { type: "string" },
              description: "이 에피소드에 이 인물과 함께 있었다고 언급된 다른 인물들의 personId 목록",
            },
          },
          required: [
            "personId",
            "text",
            "confidence",
            "name",
            "when",
            "where",
            "what",
            "emotion",
            "companions",
          ],
          additionalProperties: false,
        },
      },
    },
    required: ["reasoning", "matches"],
    additionalProperties: false,
  },
  strict: true,
};

function buildPromptText(text, people) {
  return `아래는 사진을 보며 나눈 대화 중 한 발화(transcript)다. 이 발화에서 언급된 인물들의 실제 크롭 사진을 아래에 왼쪽부터 순서대로 붙여준다. 각 이미지를 직접 보고, 발화에서 말한 옷 색깔 등 외형 묘사가 실제로 어느 이미지와 맞는지 확인해서 판단해라 — 위치 순서만으로 추측하지 말고 반드시 이미지를 봐라.

발화:
"""
${text}
"""

이 발화에서 위 인물 중 특정 인물에 대해 언급한 부분만 골라서 인물별로, 그리고 장면별로 나눠라. matches의 각 원소는 "한 명의, 한 장면"에 대한 내용만 담아야 한다 — 서로 다른 두 사람에 대한 언급을 하나의 원소에 합치지 말고, 같은 사람이라도 서로 다른 장면이면 절대 하나로 합치지 마라. 규칙:
- 옷 색깔·헤어스타일 등 외형 묘사가 나오면, 실제 이미지를 보고 그 외형과 일치하는 사람에게 배정한다. 이미지상 외형과 다르면 절대 배정하지 않는다.
- "가운데", "옆", "제일 끝", "왼쪽/오른쪽" 같은 상대 위치 표현은 이미지가 주어진 왼쪽부터의 순서를 기준으로 해석하되, 외형 묘사와 충돌하면 외형(실제로 보이는 색/모습)을 우선한다.
- 발화자가 사진 속 인물 중 하나를 자기 자신으로 지목하면(예: "이 사람이 나야", "이게 나야"), 그것도 그 인물에 대한 유효한 정보이므로 반드시 해당 인물의 text에 포함시킨다. 다만 이 경우 name은 실제 이름이 나오지 않는 한 null로 둔다("나"를 name에 넣지 않는다).
- 실제로 뽑을 text에는 그 인물에 대해 말한 내용(자기소개, 이름, 관계, 에피소드 등)만 담고, 옷 색깔 묘사 자체는 text에서 빼도 된다(그건 판단용 힌트일 뿐).
- 한 인물에 대해 여러 문장이 이어지더라도, 그 문장들이 **같은 장면**(비슷한 때·장소·활동을 설명)이면 하나로 합쳐서 그 인물의 text로 만든다. 문장이 바로 붙어있지 않고 뒤에서 이름으로 다시 언급되며 같은 장면에 대한 추가 사실이 나와도(예: "...그리고 다른 얘기. 윤아랑은 항상 떡볶이 먹었지") 같은 장면이면 이어붙인다.
- 하지만 한 인물에 대해 **서로 다른 장면**(다른 때, 다른 장소, 또는 다른 활동)이 여러 개 언급되면 절대 하나로 합치지 않는다 — matches 배열에 그 인물에 대한 원소를 장면 수만큼 따로 만든다(같은 personId가 배열에 여러 번 나올 수 있다). 각 장면은 나중에 각각 독립된 그림으로 만들어지기 때문에, 서로 다른 장면을 하나의 when/where/what으로 뭉뚱그리면 안 된다. 예: "어제 윤아랑 떡볶이 먹었어. 근데 지난 주말엔 같이 영화도 봤어"는 윤아에 대한 서로 다른 장면 2개(떡볶이 장면, 영화 장면)이므로 personId가 같은 match를 2개(각각 다른 when/where/what) 만든다.
- 각 문장은 그 문장이 실제로 가리키는 한 사람의 text에만 넣는다 — 같은 문장을 다른 인물의 text에 그대로 중복해서 넣지 않는다.
- 발화 중 사진 자체에 대한 얘기이거나(예: "이건 부산 놀러갔을 때 사진") 특정 인물을 가리키지 않는 부분은 결과에서 뺀다.
- 발화에서 그 인물의 실제 이름이 명시적으로 언급됐으면 name에 넣고, 아니면 null로 둔다.
- 외형과 이름/관계까지 명확히 일치할수록 confidence를 1에 가깝게, 이미지로 확인이 애매하면 낮게 준다.
- 언급되지 않은 인물은 결과 배열에 아예 포함하지 않는다.

추가로 각 match마다 when(언제)/where(어디서)/what(무엇을)/emotion(감정) 필드도 채운다. 이 값들은 나중에 그 장면을 그림으로 그리는 데 쓰일 것이므로, 있으면 짧고 구체적이며 눈에 보이는 표현으로 쓴다(예: where: "떡볶이 가게", what: "매운 떡볶이를 먹으며 웃음", emotion: "즐거움"). emotion은 그 에피소드/추억 자체의 감정이지, 지금 이 얘기를 하는 발화자의 말투나 기분이 아니다. 이 발화에 해당 정보가 명시적으로 없으면 절대 추측해서 채우지 말고 null로 둔다.

companions 필드도 채운다: 이 에피소드(what으로 뽑은 그 장면)에 이 인물 말고 다른 인물도 같이 있었다고 명시적으로 언급됐으면(예: "지윤이랑 같이 등하교했어" → 지윤이 언급된 그 에피소드에는 지윤의 personId를 companions에 넣고, 반대로 지윤 쪽 match에도 이 인물의 personId를 넣는다), 위 후보 인물 목록에서 해당하는 personId를 찾아 넣는다. 언급된 인물이 후보 목록에 없거나(예: 사진에 없는 사람) 함께 있었다는 언급이 없으면 빈 배열로 둔다.`;
}

async function buildMessageContent(text, people, photoPath) {
  const content = [{ type: "text", text: buildPromptText(text, people) }];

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

export async function attributeSpeech(text, people, photoPath) {
  if (!people.length) return { matches: [] };

  const sorted = [...people].sort((a, b) => a.bbox.x - b.bbox.x);
  const content = await buildMessageContent(text, sorted, photoPath);

  const completion = await openai.chat.completions.create({
    model: "gpt-4o",
    temperature: 0,
    messages: [{ role: "user", content }],
    response_format: { type: "json_schema", json_schema: RESPONSE_SCHEMA },
  });

  const raw = completion.choices[0]?.message?.content || "{}";
  const parsed = JSON.parse(raw);
  return { matches: Array.isArray(parsed.matches) ? parsed.matches : [] };
}
