// backend/src/adapters/vision/mockVisionAdapter.js
// 실제 이미지를 보지 않고, 랜덤하게 2~3명의 위치(bbox)를 만들어낸다.
// realVisionAdapter.js와 정확히 같은 모양(Promise<Array<{ bbox }>>)을 돌려줘야
// analyzer.js가 둘 중 뭘 쓰든 신경 쓰지 않아도 된다.
function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

export async function detectPeople() {
  const peopleCount = 2 + Math.floor(Math.random() * 2); // 2~3명

  return Array.from({ length: peopleCount }, (_, i) => {
    const width = randomBetween(0.18, 0.28);
    const height = randomBetween(0.4, 0.7);
    const slot = (i + 0.5) / peopleCount;
    const x = Math.min(Math.max(slot - width / 2, 0), 1 - width);
    const y = randomBetween(0.15, 0.3);

    return { bbox: { x, y, width, height } };
  });
}
