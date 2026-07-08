import { useEffect, useRef, useState } from 'react'
import { socket } from '../lib/socket'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3002'
const THUMB_WIDTH = 200
const THUMB_HEIGHT = 140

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

// 이미지 생성 프롬프트로 바로 쓸 수 있도록 언제/어디서/무엇을/감정으로 구조화된
// 한 개의 에피소드 카드. 값이 없는 필드는 "-"로 흐리게 표시한다.
function EpisodeField({ label, value }) {
  return (
    <div style={{ fontSize: 11, color: value ? '#333' : '#bbb', display: 'flex', gap: 4 }}>
      <span style={{ fontWeight: 600, minWidth: 48 }}>{label}</span>
      <span>{value || '-'}</span>
    </div>
  )
}

function EpisodeCard({ episode }) {
  return (
    <div style={{ border: '1px solid #eee', borderRadius: 8, padding: 8, background: '#fafafa' }}>
      <EpisodeField label="when" value={episode.when} />
      <EpisodeField label="where" value={episode.where} />
      <EpisodeField label="what" value={episode.what} />
      <EpisodeField label="emotion" value={episode.emotion} />
      <p style={{ fontSize: 11, color: '#999', margin: '6px 0 0 0', fontStyle: 'italic' }}>
        "{episode.text}" <span style={{ fontStyle: 'normal' }}>(확률 {episode.confidence})</span>
      </p>
    </div>
  )
}

function PersonPanel({ session }) {
  const [persons, setPersons] = useState({}) // personId -> { personId, photoFilename, bbox, names, episodes }

  useEffect(() => {
    const handleEvent = (event) => {
      if (event.type === 'sense:photo-uploaded') {
        setPersons((prev) => {
          const next = { ...prev }
          for (const p of event.people || []) {
            next[p.personId] = {
              personId: p.personId,
              photoFilename: event.filename,
              bbox: p.bbox,
              names: [],
              episodes: [],
            }
          }
          return next
        })
      }

      if (event.type === 'ground:linked') {
        setPersons((prev) => {
          const next = { ...prev }
          for (const match of event.matches || []) {
            const person = next[match.personId]
            if (!person) continue
            const names =
              match.name && !person.names.includes(match.name)
                ? [...person.names, match.name]
                : person.names
            next[match.personId] = {
              ...person,
              names,
              episodes: [
                ...person.episodes,
                {
                  text: match.text,
                  confidence: match.confidence,
                  at: event.at,
                  when: match.when ?? null,
                  where: match.where ?? null,
                  what: match.what ?? null,
                  emotion: match.emotion ?? null,
                },
              ],
            }
          }
          return next
        })
      }
    }

    socket.on('inspector:event', handleEvent)
    return () => socket.off('inspector:event', handleEvent)
  }, [])

  const personList = Object.values(persons)

  return (
    <div style={{ marginTop: 16, padding: 16, border: '1px solid #ddd', borderRadius: 12 }}>
      <h2 style={{ marginTop: 0 }}>Person Panel</h2>
      <p style={{ fontSize: 12, color: '#888', marginTop: -8 }}>
        사진 속 인물이 직접 말한 게 아니라, 대화 참여자들이 이 인물에 대해 나눈 이야기가 인물별 열(column)에
        에피소드 카드로 쌓입니다
      </p>

      {personList.length === 0 && <p style={{ color: '#888' }}>아직 인식된 인물이 없습니다.</p>}

      <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 8 }}>
        {personList.map((person) => {
          const photoUrl = session
            ? `${BACKEND_URL}/sessions/${session.sessionId}/media/${person.photoFilename}`
            : null

          return (
            <div
              key={person.personId}
              style={{
                flex: '0 0 220px',
                width: 220,
                border: '1px solid #eee',
                borderRadius: 10,
                padding: 10,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              {photoUrl && <CroppedThumbnail photoUrl={photoUrl} bbox={person.bbox} />}
              <div>
                <b style={{ fontSize: 13 }}>
                  {shortLabel(person.personId)}
                  {person.names.length > 0 && ` (${person.names.join(', ')})`}
                </b>
                <p style={{ fontSize: 12, color: '#888', margin: '4px 0' }}>
                  에피소드 {person.episodes.length}개
                </p>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {person.episodes.map((ep, idx) => (
                  <EpisodeCard key={idx} episode={ep} />
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default PersonPanel
