import { useState } from 'react'
import RawFeedMonitor from './RawFeedMonitor'
import PhotoUploadPanel from './PhotoUploadPanel'

function SenseInput({ session, recording }) {
  const [mode, setMode] = useState('camera')

  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ display: 'flex', gap: 8 }}>
        <button onClick={() => setMode('camera')} disabled={mode === 'camera'}>
          📷 웹캠으로 인식
        </button>
        <button onClick={() => setMode('upload')} disabled={mode === 'upload'}>
          🖼️ 사진 업로드
        </button>
      </div>

      {mode === 'camera' ? (
        <RawFeedMonitor session={session} recording={recording} />
      ) : (
        <PhotoUploadPanel session={session} />
      )}
    </div>
  )
}

export default SenseInput
