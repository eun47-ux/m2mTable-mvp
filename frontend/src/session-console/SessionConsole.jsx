import { useState } from 'react'
import { createSession, startSession, stopSession } from '../lib/api'

const STATUS_LABEL = {
  created: '생성됨 (대기 중)',
  running: '진행 중',
  stopped: '종료됨',
}

function SessionConsole({ session, onSessionChange }) {
  const [sessionIdInput, setSessionIdInput] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleCreate = async () => {
    setError('')
    setLoading(true)
    try {
      const data = await createSession(sessionIdInput)
      onSessionChange(data.session)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  const handleStart = async () => {
    setError('')
    setLoading(true)
    try {
      const data = await startSession(session.sessionId)
      onSessionChange(data.session)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  const handleStop = async () => {
    setError('')
    setLoading(true)
    try {
      const data = await stopSession(session.sessionId)
      onSessionChange(data.session)
    } catch (e) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ maxWidth: 420, padding: 16, border: '1px solid #ddd', borderRadius: 12 }}>
      <h2 style={{ marginTop: 0 }}>Session Console</h2>

      <div style={{ display: 'flex', gap: 8 }}>
        <input
          value={sessionIdInput}
          onChange={(e) => setSessionIdInput(e.target.value)}
          placeholder="세션 ID 입력 (예: pilot01)"
          disabled={!!session}
          style={{ flex: 1, padding: 8 }}
        />
        <button onClick={handleCreate} disabled={!!session || loading || !sessionIdInput.trim()}>
          생성
        </button>
      </div>

      {error && <p style={{ color: 'crimson' }}>{error}</p>}

      {session && (
        <div style={{ marginTop: 16 }}>
          <p>
            세션 ID: <b>{session.sessionId}</b>
          </p>
          <p>
            상태: <b>{STATUS_LABEL[session.status] || session.status}</b>
          </p>

          <div style={{ display: 'flex', gap: 8 }}>
            <button onClick={handleStart} disabled={loading || session.status === 'running'}>
              시작
            </button>
            <button onClick={handleStop} disabled={loading || session.status !== 'running'}>
              종료
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default SessionConsole
