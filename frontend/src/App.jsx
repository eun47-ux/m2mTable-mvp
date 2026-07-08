import { useEffect, useState } from 'react'
import './App.css'
import { checkHealth } from './lib/api'
import SessionConsole from './session-console/SessionConsole'
import RecordingControl from './session-console/RecordingControl'
import SpeechDebugPanel from './session-console/SpeechDebugPanel'
import SenseInput from './raw-feed-monitor/SenseInput'
import TimelineInspector from './timeline-inspector/TimelineInspector'
import PersonPanel from './structure/PersonPanel'

function App() {
  const [backendStatus, setBackendStatus] = useState('확인 중...')
  const [session, setSession] = useState(null)
  const [recording, setRecording] = useState(false)

  useEffect(() => {
    checkHealth()
      .then(() => setBackendStatus('✅ 연결됨'))
      .catch(() => setBackendStatus('❌ 백엔드에 연결할 수 없음 (backend가 켜져 있는지 확인)'))
  }, [])

  // 세션이 "진행 중"이 아니게 되면(종료 등) 녹음 상태도 같이 리셋한다
  const handleSessionChange = (newSession) => {
    setSession(newSession)
    if (newSession?.status !== 'running') {
      setRecording(false)
    }
  }

  return (
    <div style={{ padding: 24, fontFamily: 'system-ui, sans-serif' }}>
      <h1>Perception Engine Inspector</h1>
      <p>세션 시작과 녹음 시작을 분리</p>
      <p>백엔드 상태: {backendStatus}</p>

      <SessionConsole session={session} onSessionChange={handleSessionChange} />
      <RecordingControl session={session} recording={recording} onToggleRecording={setRecording} />
      <SpeechDebugPanel session={session} />
      <SenseInput session={session} recording={recording} />
      <TimelineInspector />
      <PersonPanel session={session} />
    </div>
  )
}

export default App
