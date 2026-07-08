// backend/src/adapters/vision/realVisionAdapter.js
// 진짜 Vision 모델: YOLOv8(사람 클래스)로 사진 속 인물을 찾는다.
//
// 여기까지 오는 동안 두 번 모델을 바꿨다:
//   1) coco-ssd(SSD-MobileNet, 몸 전체 인식) — 사람이 붙어 있으면 중복 제거
//      로직이 일부 인물을 통째로 삼켜버리는 문제.
//   2) 얼굴 인식(BlazeFace) + 몸 관절(MoveNet)로 얼굴 주변을 확장 — 인원수는
//      안정적이었지만, "가까이 붙은 사람"에서 몸 확장이 이웃과 섞이는 문제가
//      있었고, 무엇보다 얼굴이 또렷하게 안 보이는 사진(옆모습, 작은 얼굴,
//      멀리 있는 사람)에서는 애초에 인원수 자체를 놓쳤다.
//   3) (지금) YOLOv8 — 사람 전체를 하나의 모델로 한 번에 찾는다. 얼굴이 아니라
//      "사람처럼 생긴 형태" 전체로 학습된 모델이라 옆모습/작은 사람/겹친 사람에
//      더 강하다. bbox도 원래 보이는 만큼만(상반신만 보이면 상반신만) 나오는
//      게 이 모델의 기본 동작이라, 이전처럼 얼굴→몸 확장을 따로 안 해도 된다.
//
// 모델 파일(models/yolov8m.onnx)은 저장소에 커밋하지 않는다(99MB) - 아래
// 명령으로 언제든 다시 만들 수 있다(최초 1회, Python 환경 필요):
//   pip install ultralytics onnx
//   python3 -c "from ultralytics import YOLO; YOLO('yolov8m.pt').export(format='onnx', imgsz=640, opset=12)"
//   → 생성된 yolov8m.onnx를 backend/models/ 로 옮기면 된다.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import * as tf from "@tensorflow/tfjs-node";
import * as ort from "onnxruntime-node";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MODEL_PATH = path.join(__dirname, "../../../models/yolov8m.onnx");

const INPUT_SIZE = 640;
const PERSON_CLASS_INDEX = 0; // COCO 클래스 0번 = person
const CONFIDENCE_THRESHOLD = 0.35;
const IOU_THRESHOLD = 0.5; // 겹치는 박스를 하나로 합칠 기준

let sessionPromise = null;
function getSession() {
  if (!sessionPromise) {
    sessionPromise = ort.InferenceSession.create(MODEL_PATH);
  }
  return sessionPromise;
}

function iou(a, b) {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  const interArea = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  if (interArea <= 0) return 0;
  const areaA = a.width * a.height;
  const areaB = b.width * b.height;
  return interArea / (areaA + areaB - interArea);
}

// 신뢰도 높은 박스부터 채택하고, 이미 채택한 박스와 많이 겹치는 건 버린다
// (같은 사람을 두 번 세는 것 방지)
function nonMaxSuppression(boxes, iouThreshold) {
  const sorted = [...boxes].sort((a, b) => b.score - a.score);
  const kept = [];
  for (const box of sorted) {
    if (kept.every((k) => iou(k, box) < iouThreshold)) kept.push(box);
  }
  return kept;
}

// YOLO 입력은 정사각형(640x640)이라, 원본 비율 그대로 줄인 뒤 남는 자리를
// 검은색으로 채우는 "레터박스" 방식을 쓴다. 그냥 늘려버리면(정사각형이 아닌
// 사진에서) 사람이 옆으로 눌려 보여서 인식률이 떨어진다.
async function letterboxToModelInput(imageTensor) {
  const [origH, origW] = imageTensor.shape;
  const scale = Math.min(INPUT_SIZE / origW, INPUT_SIZE / origH);
  const newW = Math.round(origW * scale);
  const newH = Math.round(origH * scale);
  const padX = Math.floor((INPUT_SIZE - newW) / 2);
  const padY = Math.floor((INPUT_SIZE - newH) / 2);

  const resized = tf.image.resizeBilinear(imageTensor, [newH, newW]);
  const padded = tf.pad(resized, [
    [padY, INPUT_SIZE - newH - padY],
    [padX, INPUT_SIZE - newW - padX],
    [0, 0],
  ]);
  const normalized = tf.div(padded, 255.0);
  const transposed = tf.transpose(normalized, [2, 0, 1]); // HWC -> CHW (모델이 요구하는 순서)
  const data = await transposed.data();

  resized.dispose();
  padded.dispose();
  normalized.dispose();
  transposed.dispose();

  return { data: Float32Array.from(data), origW, origH, scale, padX, padY };
}

export async function detectPeople(imagePath) {
  const session = await getSession();

  const imageBuffer = fs.readFileSync(imagePath);
  const original = tf.node.decodeImage(imageBuffer, 3);

  let prepared;
  try {
    prepared = await letterboxToModelInput(original);
  } finally {
    original.dispose();
  }

  const inputTensor = new ort.Tensor("float32", prepared.data, [1, 3, INPUT_SIZE, INPUT_SIZE]);
  const outputs = await session.run({ images: inputTensor });
  const output = outputs[session.outputNames[0]]; // [1, 84, 8400]: 4(bbox) + 80(COCO 클래스 점수)

  const numBoxes = output.dims[2];
  const buf = output.data;

  const candidates = [];
  for (let i = 0; i < numBoxes; i++) {
    const personScore = buf[(4 + PERSON_CLASS_INDEX) * numBoxes + i];
    if (personScore < CONFIDENCE_THRESHOLD) continue;

    const cx = buf[0 * numBoxes + i];
    const cy = buf[1 * numBoxes + i];
    const w = buf[2 * numBoxes + i];
    const h = buf[3 * numBoxes + i];

    // 모델 입력(640x640, 레터박스 포함) 좌표 → 원본 이미지의 0~1 비율로 되돌린다
    const x1 = (cx - w / 2 - prepared.padX) / prepared.scale / prepared.origW;
    const y1 = (cy - h / 2 - prepared.padY) / prepared.scale / prepared.origH;
    const boxW = w / prepared.scale / prepared.origW;
    const boxH = h / prepared.scale / prepared.origH;

    const x = Math.max(0, x1);
    const y = Math.max(0, y1);

    candidates.push({
      x,
      y,
      width: Math.min(1 - x, boxW),
      height: Math.min(1 - y, boxH),
      score: personScore,
    });
  }

  const kept = nonMaxSuppression(candidates, IOU_THRESHOLD);
  return kept.map((b) => ({
    bbox: { x: b.x, y: b.y, width: b.width, height: b.height },
    score: b.score,
  }));
}
