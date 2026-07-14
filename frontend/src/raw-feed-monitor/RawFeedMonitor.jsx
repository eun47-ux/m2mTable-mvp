import { useEffect, useRef, useState } from 'react'
import { socket } from '../lib/socket'
import { autoCapturePhoto, uploadPhoto } from '../lib/api'

function pickMimeType() {
  const candidates = ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm']
  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || ''
}

// 구간 하나의 길이. MediaRecorder를 이 시간마다 완전히 멈췄다가 새로 시작해서,
// "이어붙인 조각"이 아니라 "그 자체로 유효하게 재생 가능한 파일"을 하나씩 만든다.
// (실제 STT를 붙이려면 Whisper에 통째로 넘길 수 있는 파일 단위가 필요하다)
const SEGMENT_DURATION_MS = 6000

// --- Photo Watcher 설정값 ---
// 조명/카메라/거리에 따라 실측하면서 조정이 필요한 값들이라 한군데 모아둔다.
const WATCHER_SAMPLE_INTERVAL_MS = 500 // 이 간격으로 프레임을 저해상도로 샘플링해서 변화를 본다
const DIFF_WIDTH = 160
const DIFF_HEIGHT = 90
const CHANGE_THRESHOLD = 12 // 그레이스케일 0~255 기준, 이 이상 평균 차이가 나면 "변화 중"
const STABLE_DURATION_MS = 1500 // 변화가 이 시간만큼 계속 잠잠해야 "안정됐다"고 판단
const DEBOUNCE_MS = 3000 // 캡처 실패 직후 이 시간 동안은 새로 트리거하지 않음

function toGrayscale(imageData) {
  const { data } = imageData
  const gray = new Uint8ClampedArray(data.length / 4)
  for (let i = 0; i < gray.length; i++) {
    const o = i * 4
    gray[i] = (data[o] + data[o + 1] + data[o + 2]) / 3
  }
  return gray
}

function meanAbsDiff(a, b) {
  if (!a || !b || a.length !== b.length) return Infinity
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i])
  return sum / a.length
}

function RawFeedMonitor({ session, recording }) {
  const videoRef = useRef(null)
  const diffCanvasRef = useRef(null)
  const captureCanvasRef = useRef(null)
  const manualCaptureRef = useRef(null)
  const [stream, setStream] = useState(null)
  const [cameraStatus, setCameraStatus] = useState('카메라 권한 요청 중...')
  const [segmentCount, setSegmentCount] = useState(0)
  const [watcherStatus, setWatcherStatus] = useState('watching') // watching | changing | capturing
  const [watcherMessage, setWatcherMessage] = useState('')
  const [videoDevices, setVideoDevices] = useState([])
  const [selectedDeviceId, setSelectedDeviceId] = useState('')
  // connectingRef: 지금 getUserMedia 요청이 이미 진행 중인지. React StrictMode는
  // 개발 모드에서 마운트를 일부러 두 번 실행하는데, 이 잠금이 없으면 getUserMedia가
  // 거의 동시에 두 번 나가는 경쟁 상태가 생긴다. 일반 웹캠은 대충 넘어가지만
  // 아이폰 Continuity Camera는 이런 동시 요청에 훨씬 예민해서 연결이 깨질 수 있다.
  // mountedRef: 지금 이 effect가 살아있는(cleanup이 아직 안 불린) 상태인지. StrictMode의
  // 두 번째 마운트에서 다시 true가 되므로, 첫 번째 시도의 결과를 두 번째 마운트에서도
  // 정상적으로 반영할 수 있다.
  const connectingRef = useRef(false)
  const mountedRef = useRef(true)

  // 카메라/마이크 권한을 요청하고 미리보기를 켠다. 마운트 시 한 번 자동으로 돌고,
  // "다시 연결" 버튼으로도 똑같이 다시 부를 수 있다(페이지 새로고침 없이 재시도).
  // 권한을 얻기 전에는 enumerateDevices()가 장치 이름을 안 주기 때문에, 반드시
  // getUserMedia가 성공한 *뒤에* 장치 목록을 가져와야 이름(예: "iPhone")이 제대로 보인다 —
  // 그래서 이 함수가 성공할 때마다 장치 목록도 같이 새로고침된다(방금 연결한 아이폰이
  // 드롭다운에 뒤늦게 뜨는 경우에도 도움이 됨).
  async function connectCamera() {
    if (connectingRef.current) return // 이미 요청 중이면 중복으로 또 보내지 않는다
    connectingRef.current = true
    setCameraStatus('카메라 권한 요청 중...')

    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
      if (!mountedRef.current) {
        mediaStream.getTracks().forEach((track) => track.stop())
        return
      }
      // 새 스트림을 확실히 받은 뒤에만 기존 스트림을 정리한다(실패 시 기존 연결을 잃지 않도록).
      setStream((prev) => {
        prev?.getTracks().forEach((track) => track.stop())
        return mediaStream
      })
      setCameraStatus('✅ 연결됨')

      const currentDeviceId = mediaStream.getVideoTracks()[0]?.getSettings().deviceId
      if (currentDeviceId) setSelectedDeviceId(currentDeviceId)

      const devices = await navigator.mediaDevices.enumerateDevices()
      if (!mountedRef.current) return
      setVideoDevices(devices.filter((d) => d.kind === 'videoinput'))
    } catch (e) {
      if (!mountedRef.current) return
      setCameraStatus(`❌ 카메라/마이크 접근 실패: ${e.message}`)
    } finally {
      connectingRef.current = false
    }
  }

  useEffect(() => {
    mountedRef.current = true
    connectCamera()
    return () => {
      mountedRef.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 페이지를 연 뒤에 아이폰을 새로 연결하거나(Continuity Camera) 연결을 끊는 등
  // 카메라 장치 목록 자체가 바뀌면 브라우저가 devicechange 이벤트를 준다. 이걸 안
  // 듣고 있으면, 나중에 연결한 아이폰이 "다시 연결"을 누르기 전까지 드롭다운에
  // 계속 안 뜨는 것처럼 보일 수 있다 — 그래서 항상 최신 목록으로 자동 갱신한다.
  useEffect(() => {
    function refreshDeviceList() {
      navigator.mediaDevices.enumerateDevices().then((devices) => {
        setVideoDevices(devices.filter((d) => d.kind === 'videoinput'))
      })
    }
    navigator.mediaDevices.addEventListener('devicechange', refreshDeviceList)
    return () => {
      navigator.mediaDevices.removeEventListener('devicechange', refreshDeviceList)
    }
  }, [])

  // 카메라 드롭다운에서 다른 장치(예: Continuity Camera로 잡힌 아이폰)를 고르면
  // 지금 쓰던 스트림을 정리하고 그 장치로 새로 스트림을 받는다. 미리보기/구간
  // 녹화/Photo Watcher는 전부 stream state 하나만 보고 있어서 이것만 바꾸면 된다.
  async function handleDeviceChange(deviceId) {
    if (connectingRef.current) return // 다른 연결 시도와 겹치지 않게
    connectingRef.current = true
    setSelectedDeviceId(deviceId)
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { deviceId: { exact: deviceId } },
        audio: true,
      })
      setStream((prev) => {
        prev?.getTracks().forEach((track) => track.stop())
        return newStream
      })
      setCameraStatus('✅ 연결됨')
    } catch (e) {
      setCameraStatus(`❌ 카메라 전환 실패: ${e.message}`)
    } finally {
      connectingRef.current = false
    }
  }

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

  // Photo Watcher: 녹음 토글과 무관하게, 세션이 "진행 중"이기만 하면 계속 감시한다
  // (사진을 테이블에 놓는 행위는 대화 시작/녹음과는 별개의 행동이라는 판단).
  // 지금은 "한 세션 = 사진 한 장" 시나리오라, 자동 감지가 한 번 성공하면(또는
  // 서버가 이미 그렇다고 알려주면) 그 세션에서는 더 이상 감시하지 않는다 —
  // 안 그러면 같은 사진이 살짝만 움직여도 새 사진으로 오인해서 계속 재감지된다.
  // 수동 "지금 바로 캡처" 버튼은 이 잠금과 무관하게 항상 동작(uploadPhoto 사용).
  useEffect(() => {
    const isWatching = session?.status === 'running' && !!stream
    if (!isWatching) return undefined

    const sessionId = session.sessionId
    let stopped = false
    let capturing = false
    let debounceUntil = 0
    let prevGray = null
    let stableSince = null
    let intervalId = null

    const diffCanvas = diffCanvasRef.current
    const diffCtx = diffCanvas.getContext('2d', { willReadFrequently: true })

    function captureBlob() {
      const video = videoRef.current
      const captureCanvas = captureCanvasRef.current
      captureCanvas.width = video.videoWidth
      captureCanvas.height = video.videoHeight
      const ctx = captureCanvas.getContext('2d')
      ctx.drawImage(video, 0, 0, captureCanvas.width, captureCanvas.height)
      return new Promise((resolve) => captureCanvas.toBlob(resolve, 'image/jpeg', 0.9))
    }

    // 상태머신 기다리지 않고 지금 즉시 캡처(수동 버튼) - 세션당 1회 잠금과 무관하게
    // 항상 통하도록 auto-capture가 아니라 일반 업로드 경로를 그대로 쓴다.
    manualCaptureRef.current = async () => {
      if (capturing) return
      capturing = true
      setWatcherMessage('📸 캡처됨 → 분석 중...')
      try {
        const blob = await captureBlob()
        if (!blob) throw new Error('캡처 실패')
        const file = new File([blob], 'manual-capture.jpg', { type: 'image/jpeg' })
        const data = await uploadPhoto(sessionId, file)
        setWatcherMessage(`✅ 수동 캡처 → 인물 ${data.analysis.peopleCount}명 인식`)
      } catch (e) {
        setWatcherMessage(`❌ 캡처 실패: ${e.message}`)
      } finally {
        capturing = false
      }
    }

    async function autoTrigger() {
      capturing = true
      setWatcherStatus('capturing')
      setWatcherMessage('📸 캡처됨 → 분석 중...')
      try {
        const blob = await captureBlob()
        if (!blob) throw new Error('캡처 실패')

        const data = await autoCapturePhoto(sessionId, blob)
        if (data.skipped) {
          setWatcherMessage('🔒 이 세션은 이미 사진을 인식했습니다 (자동 감지 종료)')
        } else {
          setWatcherMessage(`✅ 자동 감지 → 인물 ${data.analysis.peopleCount}명 인식 (자동 감지 종료)`)
        }
        // "한 세션 = 사진 한 장" 시나리오이므로, 성공/이미 잠긴 상태 둘 다 더 이상 감시할 필요 없다.
        stopped = true
        setWatcherStatus('locked')
        if (intervalId) clearInterval(intervalId)
      } catch (e) {
        setWatcherMessage(`❌ 캡처 실패: ${e.message}`)
        capturing = false
        debounceUntil = Date.now() + DEBOUNCE_MS
        stableSince = null
        setWatcherStatus('watching')
      }
    }

    intervalId = setInterval(() => {
      if (stopped || capturing) return
      const video = videoRef.current
      if (!video || video.videoWidth === 0) return

      diffCtx.drawImage(video, 0, 0, DIFF_WIDTH, DIFF_HEIGHT)
      const imageData = diffCtx.getImageData(0, 0, DIFF_WIDTH, DIFF_HEIGHT)
      const gray = toGrayscale(imageData)

      const diff = meanAbsDiff(prevGray, gray)
      prevGray = gray

      if (Date.now() < debounceUntil) {
        return // 방금 캡처 실패했으니 잠깐 무시
      }

      if (diff > CHANGE_THRESHOLD) {
        stableSince = null
        setWatcherStatus('changing')
        setWatcherMessage('✋ 변화 감지 중...')
        return
      }

      // 변화가 잠잠함 - 안정 판정 타이머 시작/유지
      if (stableSince === null) stableSince = Date.now()
      setWatcherStatus('watching')

      if (Date.now() - stableSince >= STABLE_DURATION_MS) {
        autoTrigger()
      }
    }, WATCHER_SAMPLE_INTERVAL_MS)

    return () => {
      stopped = true
      if (intervalId) clearInterval(intervalId)
      manualCaptureRef.current = null
    }
  }, [session?.status, session?.sessionId, stream])

  const isActive = recording && session?.status === 'running'
  const isWatching = session?.status === 'running' && !!stream

  return (
    <div style={{ maxWidth: 420, marginTop: 16, padding: 16, border: '1px solid #ddd', borderRadius: 12 }}>
      <h2 style={{ marginTop: 0 }}>Raw Feed Monitor</h2>
      <p>
        카메라 상태: {cameraStatus}{' '}
        <button onClick={() => connectCamera()} style={{ marginLeft: 4 }}>
          🔄 다시 연결
        </button>
      </p>
      {videoDevices.length > 0 && (
        <select
          value={selectedDeviceId}
          onChange={(e) => handleDeviceChange(e.target.value)}
          style={{ marginBottom: 8, maxWidth: '100%' }}
        >
          {videoDevices.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || `카메라 ${d.deviceId.slice(0, 6)}`}
            </option>
          ))}
        </select>
      )}
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        style={{ width: '100%', borderRadius: 8, background: '#000' }}
      />
      <canvas ref={diffCanvasRef} width={DIFF_WIDTH} height={DIFF_HEIGHT} style={{ display: 'none' }} />
      <canvas ref={captureCanvasRef} style={{ display: 'none' }} />

      {isActive ? (
        <p>
          🔴 녹화 중 · 전송된 구간: {segmentCount}개 (약 {SEGMENT_DURATION_MS / 1000}초 간격)
        </p>
      ) : (
        <p style={{ color: '#888' }}>녹음을 시작하면 자동으로 서버에 전송합니다.</p>
      )}

      <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid #eee' }}>
        <p style={{ margin: 0, fontSize: 13 }}>
          Photo Watcher:{' '}
          {!isWatching
            ? '세션이 진행 중이어야 감시합니다.'
            : watcherStatus === 'locked'
              ? '🔒 인식 완료 (이 세션은 더 이상 자동 감지하지 않음)'
              : watcherStatus === 'changing'
                ? '✋ 변화 감지 중...'
                : watcherStatus === 'capturing'
                  ? '📸 캡처됨 → 분석 중...'
                  : '👀 감시 중'}
        </p>
        <p style={{ margin: '2px 0 0 0', fontSize: 11, color: '#aaa' }}>
          한 세션에 사진은 한 장만 자동 인식합니다. 다른 사진으로 다시 테스트하려면 아래 수동 캡처를 쓰세요.
        </p>
        {watcherMessage && (
          <p style={{ margin: '4px 0 0 0', fontSize: 12, color: '#888' }}>{watcherMessage}</p>
        )}
        <button
          disabled={!isWatching}
          onClick={() => manualCaptureRef.current?.()}
          style={{ marginTop: 6 }}
        >
          📸 지금 바로 캡처
        </button>
      </div>
    </div>
  )
}

export default RawFeedMonitor
