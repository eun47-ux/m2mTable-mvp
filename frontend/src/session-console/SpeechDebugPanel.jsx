import { useState } from 'react'
import { injectSpeech } from '../lib/api'

// STT 없이 텍스트를 바로 발화 이벤트로 주입한다. Ground/Structure(발화 →
// 인물 연결 → 이야기 누적)만 따로 확인하고 싶을 때 쓰는 디버깅 도구.
function SpeechDebugPanel({ session }) {
  const [text, setText] = useState('')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')

  const isRunning = session?.status === 'running'
  const canSubmit = isRunning && text.trim().length > 0

  const handleSubmit = async () => {
    setError('')
    setStatus('')
    const trimmed = text.trim()
    try {
      await injectSpeech(session.sessionId, trimmed)
      setStatus(`✅ "${trimmed}" 발화로 주입됨`)
      setText('')
    } catch (e) {
      setError(e.message)
    }
  }

  return (
    <div style={{ maxWidth: 420, marginTop: 16, padding: 16, border: '1px solid #ddd', borderRadius: 12 }}>
      <h2 style={{ marginTop: 0 }}>Speech Debug (전사본 직접 입력)</h2>
      <p style={{ fontSize: 12, color: '#888', marginTop: -8 }}>
        STT 없이 텍스트를 바로 발화로 주입합니다. Ground/Structure만 따로 테스트할 때 씁니다.
      </p>

      {!session && <p style={{ color: '#888' }}>먼저 세션을 생성해주세요.</p>}
      {session && !isRunning && <p style={{ color: '#888' }}>세션이 진행 중이어야 입력할 수 있습니다.</p>}

      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        disabled={!isRunning}
        placeholder="예: 그때 정말 재밌었어"
        rows={2}
        style={{ width: '100%', boxSizing: 'border-box', padding: 8, fontFamily: 'inherit' }}
      />
      <button onClick={handleSubmit} disabled={!canSubmit} style={{ marginTop: 8 }}>
        발화로 주입
      </button>

      {status && <p style={{ fontSize: 13 }}>{status}</p>}
      {error && <p style={{ color: 'crimson', fontSize: 13 }}>{error}</p>}
    </div>
  )
}

export default SpeechDebugPanel
