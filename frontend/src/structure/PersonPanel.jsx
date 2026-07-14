import { useEffect, useRef, useState } from 'react'
import { socket } from '../lib/socket'
import { generateSceneImage } from '../lib/api'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3002'
const THUMB_WIDTH = 160
const THUMB_HEIGHT = 110
// 인물이 적으면 컬럼이 패널 폭을 꽉 채우도록 늘어나고(1fr), 인물이 많아지면
// 이 값 밑으로는 안 좁아지는 대신 패널이 가로 스크롤된다.
const MIN_COLUMN_WIDTH = 100

// personId는 사진마다 겹치지 않게 "photo-<파일명>-person-1"처럼 길게 저장되는데,
// 화면에 보여줄 땐 뒤의 "person-1"만 짧게 보여준다.
function shortLabel(personId) {
  return personId.match(/person-\d+$/)?.[0] || personId
}

// bbox 영역을 원본 비율 그대로 캔버스에 그린다("contain" 방식 — 억지로 늘려서
// 꽉 채우지 않고, 박스 비율과 안 맞는 나머지 부분은 회색으로 남긴다).
function CroppedThumbnail({ photoUrl, bbox }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    canvas.width = THUMB_WIDTH
    canvas.height = THUMB_HEIGHT
    ctx.fillStyle = '#e5e5e5'
    ctx.fillRect(0, 0, THUMB_WIDTH, THUMB_HEIGHT)

    const img = new Image()
    img.onload = () => {
      const safeWidth = Math.max(0.001, Math.min(1, bbox.width))
      const safeHeight = Math.max(0.001, Math.min(1, bbox.height))
      const sx = bbox.x * img.naturalWidth
      const sy = bbox.y * img.naturalHeight
      const sw = safeWidth * img.naturalWidth
      const sh = safeHeight * img.naturalHeight
      if (sw <= 0 || sh <= 0) return

      // 크롭 영역의 실제 비율을 유지한 채 캔버스 안에 최대한 맞추고(letterbox) 가운데 정렬
      const scale = Math.min(THUMB_WIDTH / sw, THUMB_HEIGHT / sh)
      const dw = sw * scale
      const dh = sh * scale
      const dx = (THUMB_WIDTH - dw) / 2
      const dy = (THUMB_HEIGHT - dh) / 2

      ctx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh)
    }
    img.src = photoUrl
  }, [photoUrl, bbox.x, bbox.y, bbox.width, bbox.height])

  return (
    <canvas
      ref={canvasRef}
      style={{
        width: '100%',
        height: THUMB_HEIGHT,
        borderRadius: 8,
        border: '1px solid #ddd',
        display: 'block',
      }}
    />
  )
}

function EpisodeField({ label, value }) {
  return (
    <div style={{ fontSize: 11, color: value ? '#333' : '#bbb', display: 'flex', gap: 4 }}>
      <span style={{ fontWeight: 600, minWidth: 48 }}>{label}</span>
      <span>{value || '-'}</span>
    </div>
  )
}

function PersonPanel({ session }) {
  // personId -> { personId, photoFilename, bbox, names, isOwner } — 신원 정보만.
  const [persons, setPersons] = useState({})
  // scene은 세션 레벨의 독립 배열(행). 인물은 열이고, 참여 여부는 scene.participants로 판단한다 —
  // 인물마다 따로 복사해서 저장하지 않으므로 대칭이 저절로 보장된다.
  const [scenes, setScenes] = useState([])
  // sceneId -> { status: 'loading'|'done'|'error', filename?, error? }
  const [imageStates, setImageStates] = useState({})

  useEffect(() => {
    const handleEvent = (event) => {
      if (event.type === 'sense:photo-uploaded') {
        // 세션당 사진은 최신 것으로 교체한다 — 안 그러면 같은 세션에서
        // 재업로드/재캡처할 때마다 이전 사진의 인물이 안 지워지고 계속 쌓인다.
        const next = {}
        for (const p of event.people || []) {
          next[p.personId] = {
            personId: p.personId,
            photoFilename: event.filename,
            bbox: p.bbox,
            names: [],
            isOwner: false,
          }
        }
        setPersons(next)
      }

      if (event.type === 'ground:linked') {
        if (event.people?.length) {
          setPersons((prev) => {
            const next = { ...prev }
            for (const p of event.people) {
              const person = next[p.personId]
              if (!person) continue
              const names =
                p.name && !person.names.includes(p.name) ? [...person.names, p.name] : person.names
              next[p.personId] = { ...person, names, isOwner: person.isOwner || !!p.isSelf }
            }
            return next
          })
        }
        if (event.scenes?.length) {
          setScenes((prev) => [...prev, ...event.scenes])
        }
      }
    }

    socket.on('inspector:event', handleEvent)
    return () => socket.off('inspector:event', handleEvent)
  }, [])

  const personList = Object.values(persons)
  const gridTemplateColumns = `repeat(${Math.max(personList.length, 1)}, minmax(${MIN_COLUMN_WIDTH}px, 1fr))`

  function sceneCountFor(personId) {
    return scenes.filter((s) => s.participants?.includes(personId)).length
  }

  // 이름이 아직 안 나온 사람과 나온 사람을 한눈에 구분할 수 있도록, 이름 칸을 항상 남겨둔다
  // (이름을 알면 "person-4 (윤아)", 모르면 "person-4 (-)").
  function nameSlot(names) {
    return names.length > 0 ? names.join(', ') : '-'
  }

  function resolveLabel(personId) {
    const p = persons[personId]
    if (!p) return shortLabel(personId)
    return `${shortLabel(p.personId)} (${nameSlot(p.names)})`
  }

  async function handleGenerateImage(sceneId) {
    setImageStates((prev) => ({ ...prev, [sceneId]: { status: 'loading' } }))
    try {
      const data = await generateSceneImage(session.sessionId, sceneId)
      setImageStates((prev) => ({ ...prev, [sceneId]: { status: 'done', filename: data.filename } }))
    } catch (e) {
      setImageStates((prev) => ({ ...prev, [sceneId]: { status: 'error', error: e.message } }))
    }
  }

  return (
    <div style={{ marginTop: 16, padding: 16, border: '1px solid #ddd', borderRadius: 12 }}>
      <h2 style={{ marginTop: 0 }}>Person Panel</h2>
      <p style={{ fontSize: 12, color: '#888', marginTop: -8 }}>
        세로축은 장면(scene) 하나하나, 가로축은 인물입니다. 체크된 칸이 그 장면에 함께 있었던
        사람입니다 — 같은 장면이 인물마다 복사되지 않고 한 번만 저장됩니다.
      </p>

      {personList.length === 0 && <p style={{ color: '#888' }}>아직 인식된 인물이 없습니다.</p>}

      {personList.length > 0 && (
        <div style={{ overflowX: 'auto', paddingBottom: 8 }}>
          {/* 인물 헤더 행 — 아래 모든 scene 행과 같은 grid-template-columns를 써서 열이 정렬되게 한다 */}
          <div style={{ display: 'grid', gridTemplateColumns, gap: 8 }}>
            {personList.map((person) => {
              const photoUrl = session
                ? `${BACKEND_URL}/sessions/${session.sessionId}/media/${person.photoFilename}`
                : null
              return (
                <div key={person.personId}>
                  {photoUrl && <CroppedThumbnail photoUrl={photoUrl} bbox={person.bbox} />}
                  <b style={{ fontSize: 12 }}>
                    {shortLabel(person.personId)} ({nameSlot(person.names)})
                  </b>
                  <div style={{ fontSize: 10, color: '#888' }}>
                    에피소드 {sceneCountFor(person.personId)}개
                  </div>
                  {person.isOwner && (
                    <div style={{ fontSize: 10, color: '#888' }}>사진 주인</div>
                  )}
                </div>
              )
            })}
          </div>

          {scenes.length === 0 && (
            <p style={{ color: '#888', fontSize: 12, marginTop: 12 }}>아직 나온 장면이 없습니다.</p>
          )}

          {/* scene마다 한 행 — 위 헤더와 정렬된 체크 표시 + 그 아래 상세 카드(전체 폭, 1번만) */}
          {scenes.map((scene) => {
            const imageState = imageStates[scene.sceneId]
            const imageUrl =
              imageState?.status === 'done' && session
                ? `${BACKEND_URL}/sessions/${session.sessionId}/generated-images/${imageState.filename}`
                : null
            const status = imageState?.status || 'idle'
            const participantLabels = (scene.participants || []).map(resolveLabel)

            return (
              <div key={scene.sceneId} style={{ marginTop: 14, paddingTop: 10, borderTop: '1px solid #eee' }}>
                <div style={{ display: 'grid', gridTemplateColumns, gap: 8 }}>
                  {personList.map((person) => {
                    const isIn = scene.participants?.includes(person.personId)
                    return (
                      <div
                        key={person.personId}
                        style={{
                          textAlign: 'center',
                          fontSize: 16,
                          color: isIn ? '#2a9d3f' : '#ddd',
                        }}
                      >
                        {isIn ? '✅' : '—'}
                      </div>
                    )
                  })}
                </div>

                <div
                  style={{
                    marginTop: 6,
                    border: '1px solid #eee',
                    borderRadius: 8,
                    padding: 10,
                    background: '#fafafa',
                    maxWidth: 480,
                  }}
                >
                  <EpisodeField label="when" value={scene.when} />
                  <EpisodeField label="where" value={scene.where} />
                  <EpisodeField label="what" value={scene.what} />
                  <EpisodeField label="emotion" value={scene.emotion} />
                  <EpisodeField label="with" value={participantLabels.join(', ')} />
                  <p style={{ fontSize: 11, color: '#999', margin: '6px 0 0 0', fontStyle: 'italic' }}>
                    "{scene.text}" <span style={{ fontStyle: 'normal' }}>(확률 {scene.confidence})</span>
                  </p>

                  {status === 'done' && imageUrl && (
                    <img
                      src={imageUrl}
                      alt="생성된 장면"
                      style={{ width: '100%', borderRadius: 6, marginTop: 6, display: 'block' }}
                    />
                  )}
                  {status === 'error' && (
                    <p style={{ fontSize: 11, color: 'crimson', margin: '6px 0 0 0' }}>❌ {imageState.error}</p>
                  )}

                  <button
                    onClick={() => handleGenerateImage(scene.sceneId)}
                    disabled={status === 'loading'}
                    style={{ marginTop: 6, fontSize: 12 }}
                  >
                    {status === 'loading' ? '⏳ 생성 중...' : status === 'done' ? '🎨 다시 생성' : '🎨 이미지 생성'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default PersonPanel
