// backend/src/adapters/speech/realSpeechAdapter.js
// 진짜 STT: OpenAI Whisper. legacy backend/services/transcriptService.js와
// 같은 패턴(모델, 언어, response_format)을 재사용한다.
// 차이점: legacy는 세션이 끝난 뒤 오디오 파일 하나를 통째로 STT했지만,
// 여기서는 몇 초짜리 구간(segment) 파일 하나씩을 그때그때 STT한다.
import fs from "fs";
import OpenAI from "openai";
import { OPENAI_API_KEY } from "../../../config.js";

const openai = new OpenAI({ apiKey: OPENAI_API_KEY });

export async function transcribe(audioFilePath) {
  const result = await openai.audio.transcriptions.create({
    file: fs.createReadStream(audioFilePath),
    model: "whisper-1",
    language: "ko",
    response_format: "text",
  });

  return typeof result === "string" ? result : String(result);
}
