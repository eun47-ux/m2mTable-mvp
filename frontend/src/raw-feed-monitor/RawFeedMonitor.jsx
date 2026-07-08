import { useEffect, useRef, useState } from 'react'
import { socket } from '../lib/socket'

function pickMimeType() {
  const candidates = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm']
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || ''
}

// 구간 하나의 길이. MediaRecorder를 이 시간마다 완전히 멈췄다가 새로 시작해서,
// "이어붙인 조각"이 아니라 "그 자체로 유효하게 재생 가능한 파일"을 하나씩 만든다.
// (실제 STT를 붙이려면 Whisper에 통째로 넘길 수 있는 파일 단위가 필요하다)
const SEGMENT_DURATION_MS = 6000

function RawFeedMonitor({ session, recording }) {
  const videoRef = useRef(null)
  const [stream, setStream] = useState(null)
  const [cameraStatus, setCameraStatus] = useState('카메라 권한 요청 중...')
  const [segmentCount, setSegmentCount] = useState(0)

  // 마운트 시 한 번만 카메라/마이크 권한을 요청하고, 세션과 무관하게 항상 미리보기를 켜둔다
  useEffect(() => {
    let cancelled = false

    navigator.mediaDevices
      .getUserMedia({ video: true, audio: true })
      .then((mediaStream) => {
        if (cancelled) {
          mediaStream.getTracks().forEach((track) => track.stop())
          return
        }
        setStream(mediaStream)
        setCameraStatus('✅ 연결됨')
      })
      .catch((e) => {
        setCameraStatus(`❌ 카메라/마이크 접근 실패: ${e.message}`)
      })

    return () => {
      cancelled = true
    }
  }, [])

  // video 미리보기 엘리먼트에 스트림 연결
  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream
  }, [stream])

  // 컴포넌트가 사라질 때 카메라/마이크 트랙 정리
  useEffect(() => {
    return () => {
      stream?.getTracks().forEach((track) => track.stop())
    }
  }, [stream])

  // 세션이 바뀌면(새 세션) 구간 카운트를 0부터 다시 센다.
  // 같은 세션 안에서 녹음을 껐다 켰다 하는 것만으로는 리셋하지 않는다 -
  // 서버도 구간 번호를 세션 안에서 이어서 매기기 때문에 화면 숫자도 이어져야 맞다.
  useEffect(() => {
    setSegmentCount(0)
  }, [session?.sessionId])

  // "녹음"이 켜져 있고, 세션도 진행 중이고, 카메라 스트림이 준비된 상태일 때만 서버로 전송한다.
  useEffect(() => {
    const isActive = recording && session?.status === 'running'
    if (!isActive || !stream) return undefined

    const sessionId = session.sessionId
    const mimeType = pickMimeType()
    let stopped = false
    let currentRecorder = null
    let segmentTimeoutId = null

    socket.emit('sense:start', sessionId)

    function startSegment() {
      if (stopped) return

      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
      currentRecorder = recorder

      recorder.ondataavailable = async (event) => {
        if (!event.data || event.data.size === 0) return
        const buffer = await event.data.arrayBuffer()
        socket.emit('sense:segment', { sessionId, chunk: buffer })
        setSegmentCount((count) => count + 1)
      }

      recorder.onstop = () => {
        if (!stopped) startSegment() // 이 구간이 끝나면 바로 다음 구간 시작
      }

      recorder.start() // timeslice 없음 - stop() 시점에 구간 전체가 blob 하나로 나옴

      segmentTimeoutId = setTimeout(() => {
        if (recorder.state !== 'inactive') recorder.stop()
      }, SEGMENT_DURATION_MS)
    }

    startSegment()

    return () => {
      stopped = true
      if (segmentTimeoutId) clearTimeout(segmentTimeoutId)
      if (currentRecorder && currentRecorder.state !== 'inactive') {
        currentRecorder.stop()
      }
      socket.emit('sense:stop', sessionId)
    }
  }, [recording, session?.status, session?.sessionId, stream])

  const isActive = recording && session?.status === 'running'

  return (
    <div style={{ maxWidth: 420, marginTop: 16, padding: 16, border: '1px solid #ddd', borderRadius: 12 }}>
      <h2 style={{ marginTop: 0 }}>Raw Feed Monitor</h2>
      <p>카메라 상태: {cameraStatus}</p>
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        style={{ width: '100%', borderRadius: 8, background: '#000' }}
      />
      {isActive ? (
        <p>
          🔴 녹화 중 · 전송된 구간: {segmentCount}개 (약 {SEGMENT_DURATION_MS / 1000}초 간격)
        </p>
      ) : (
        <p style={{ color: '#888' }}>녹음을 시작하면 자동으로 서버에 전송합니다.</p>
      )}
    </div>
  )
}

export default RawFeedMonitor
