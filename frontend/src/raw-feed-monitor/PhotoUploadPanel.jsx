import { useState } from 'react'
import { uploadPhoto } from '../lib/api'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3002'

// personId는 사진마다 겹치지 않게 "photo-<파일명>-person-1"처럼 길게 저장되는데,
// 화면에 겹쳐 보여줄 땐 뒤의 "person-1"만 짧게 보여준다.
function shortLabel(personId) {
  return personId.match(/person-\d+$/)?.[0] || personId
}

function PhotoUploadPanel({ session }) {
  const [file, setFile] = useState(null)
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [result, setResult] = useState(null) // { filename, analysis }

  const isRunning = session?.status === 'running'
  const canUpload = isRunning && !!file

  const handleUpload = async () => {
    setError('')
    setStatus('업로드 중...')
    setResult(null)
    try {
      const data = await uploadPhoto(session.sessionId, file)
      setStatus(`✅ 업로드 완료: ${data.filename}`)
      setResult({ filename: data.filename, analysis: data.analysis })
    } catch (e) {
      setError(e.message)
      setStatus('')
    }
  }

  const photoUrl = result ? `${BACKEND_URL}/sessions/${session.sessionId}/media/${result.filename}` : null

  return (
    <div style={{ maxWidth: 420, marginTop: 16, padding: 16, border: '1px solid #ddd', borderRadius: 12 }}>
      <h2 style={{ marginTop: 0 }}>Photo Upload</h2>

      {!session && <p style={{ color: '#888' }}>먼저 세션을 생성해주세요.</p>}
      {session && !isRunning && <p style={{ color: '#888' }}>세션을 시작해야 업로드할 수 있습니다.</p>}

      <input
        type="file"
        accept="image/*"
        disabled={!isRunning}
        onChange={(e) => setFile(e.target.files?.[0] || null)}
      />
      <button onClick={handleUpload} disabled={!canUpload} style={{ marginLeft: 8 }}>
        업로드
      </button>

      {status && <p>{status}</p>}
      {error && <p style={{ color: 'crimson' }}>{error}</p>}

      {photoUrl && (
        <div style={{ marginTop: 12 }}>
          <div style={{ position: 'relative', display: 'inline-block', maxWidth: '100%' }}>
            <img src={photoUrl} alt="업로드한 사진" style={{ maxWidth: '100%', display: 'block' }} />
            {result.analysis.people.map((person) => (
              <div
                key={person.personId}
                style={{
                  position: 'absolute',
                  left: `${person.bbox.x * 100}%`,
                  top: `${person.bbox.y * 100}%`,
                  width: `${person.bbox.width * 100}%`,
                  height: `${person.bbox.height * 100}%`,
                  border: '2px solid #ff3b30',
                  boxSizing: 'border-box',
                }}
              >
                <span
                  style={{
                    position: 'absolute',
                    top: -20,
                    left: 0,
                    background: '#ff3b30',
                    color: 'white',
                    fontSize: 11,
                    padding: '2px 4px',
                    borderRadius: 4,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {shortLabel(person.personId)}
                </span>
              </div>
            ))}
          </div>
          <p style={{ marginTop: 8, color: '#888', fontSize: 13 }}>
            {result.analysis.mock
              ? `🧪 인식된 인물: ${result.analysis.peopleCount}명 — 아직 가짜(mock) 결과입니다.`
              : `✅ 인식된 인물: ${result.analysis.peopleCount}명 — 실제 Vision 모델(YOLOv8) 결과입니다.`}
          </p>
        </div>
      )}
    </div>
  )
}

export default PhotoUploadPanel
