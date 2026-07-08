// 세션 시작/종료와는 별개로, "지금 실제로 녹음(카메라+발화 인식)이 켜져 있는지"를
// 다루는 컨트롤. 세션 하나 안에서 여러 번 켰다 껐다 할 수 있다 - 세션은 열어둔
// 채로 준비 시간을 갖거나, 대화 중간에 잠깐 멈췄다 이어갈 수 있게 하기 위함.
function RecordingControl({ session, recording, onToggleRecording }) {
  const canToggle = session?.status === 'running'

  return (
    <div style={{ maxWidth: 420, marginTop: 16, padding: 16, border: '1px solid #ddd', borderRadius: 12 }}>
      <h2 style={{ marginTop: 0 }}>Recording Control</h2>

      {!canToggle && (
        <p style={{ color: '#888', fontSize: 13 }}>세션이 진행 중이어야 녹음을 시작할 수 있습니다.</p>
      )}

      <button onClick={() => onToggleRecording(!recording)} disabled={!canToggle}>
        {recording ? '⏹ 녹음 종료' : '🔴 녹음 시작'}
      </button>

      {recording && (
        <p style={{ color: '#888', fontSize: 13, marginTop: 8 }}>
          녹음 중입니다. 다시 눌러 잠깐 멈췄다가, 나중에 이어서 녹음할 수 있습니다.
        </p>
      )}
    </div>
  )
}

export default RecordingControl
