// backend/src/lib/cropImage.js
// bbox(0~1 정규화 좌표)로 사람 영역만 잘라낸 이미지를 만든다. Ground(멀티모달 판단
// 프롬프트용 data URL)와 장면 이미지 생성(ComfyUI 업로드용 파일 Buffer) 둘 다
// 같은 크롭 로직을 쓴다 — realVisionAdapter.js와 같은 tfjs-node 디코드/인코드 패턴.
import fs from "fs";
import * as tf from "@tensorflow/tfjs-node";

export async function cropPersonToBuffer(photoPath, bbox) {
  const buffer = fs.readFileSync(photoPath);
  const image = tf.node.decodeImage(buffer, 3);
  try {
    const [height, width] = image.shape;
    const x0 = Math.max(0, Math.min(width - 1, Math.floor(bbox.x * width)));
    const y0 = Math.max(0, Math.min(height - 1, Math.floor(bbox.y * height)));
    const w = Math.max(1, Math.min(width - x0, Math.round(bbox.width * width)));
    const h = Math.max(1, Math.min(height - y0, Math.round(bbox.height * height)));

    const cropped = image.slice([y0, x0, 0], [h, w, 3]);
    try {
      const jpeg = await tf.node.encodeJpeg(cropped);
      return Buffer.from(jpeg);
    } finally {
      cropped.dispose();
    }
  } finally {
    image.dispose();
  }
}

export async function cropPersonToDataUrl(photoPath, bbox) {
  const buffer = await cropPersonToBuffer(photoPath, bbox);
  return `data:image/jpeg;base64,${buffer.toString("base64")}`;
}
