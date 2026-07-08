import { useEffect, useState } from 'react'
import { socket } from '../lib/socket'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3002'

// personId는 사진마다 겹치지 않게 "photo-<파일명>-person-1"처럼 길게 저장되는데,
// 화면에 보여줄 땐 뒤의 "person-1"만 짧게 보여준다.
function shortLabel(personId) {
  return personId.match(/person-\d+$/)?.[0] || personId
}

// 원본 이미지 하나를 그대로 두고, CSS background-position만 조정해서
// bbox 부분만 잘라 보여준다(실제 크롭 이미지 파일을 새로 안 만들어도 됨).
function CroppedThumbnail({ photoUrl, bbox }) {
  const safeWidth = Math.max(0.01, Math.min(0.999, bbox.width))
  const safeHeight = Math.max(0.01, Math.min(0.999, bbox.height))

  return (
    <div
      style={{
        width: 80,
        height: 100,
        flexShrink: 0,
        borderRadius: 8,
        border: '1px solid #ddd',
        backgroundColor: '#f2f2f2',
        backgroundImage: `url(${photoUrl})`,
        backgroundRepeat: 'no-repeat',
        backgroundSize: `${100 / safeWidth}% ${100 / safeHeight}%`,
        backgroundPosition: `${(bbox.x / (1 - safeWidth)) * 100}% ${(bbox.y / (1 - safeHeight)) * 100}%`,
      }}
    />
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
                { text: match.text, confidence: match.confidence, at: event.at },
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
    <div style={{ maxWidth: 420, marginTop: 16, padding: 16, border: '1px solid #ddd', borderRadius: 12 }}>
      <h2 style={{ marginTop: 0 }}>Person Panel</h2>
      <p style={{ fontSize: 12, color: '#888', marginTop: -8 }}>
        사진 속 인물이 직접 말한 게 아니라, 대화 참여자들이 이 인물에 대해 나눈 이야기가 쌓입니다
      </p>

      {personList.length === 0 && <p style={{ color: '#888' }}>아직 인식된 인물이 없습니다.</p>}

      {personList.map((person) => {
        const photoUrl = session
          ? `${BACKEND_URL}/sessions/${session.sessionId}/media/${person.photoFilename}`
          : null

        return (
          <div
            key={person.personId}
            style={{ marginTop: 12, padding: 10, border: '1px solid #eee', borderRadius: 10 }}
          >
            <div style={{ display: 'flex', gap: 10 }}>
              {photoUrl && (
                <div style={{ position: 'relative', width: 100, flexShrink: 0 }}>
                  <img src={photoUrl} alt={person.personId} style={{ width: '100%', display: 'block' }} />
                  <div
                    style={{
                      position: 'absolute',
                      left: `${person.bbox.x * 100}%`,
                      top: `${person.bbox.y * 100}%`,
                      width: `${person.bbox.width * 100}%`,
                      height: `${person.bbox.height * 100}%`,
                      border: '2px solid #ff3b30',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              )}
              {photoUrl && <CroppedThumbnail photoUrl={photoUrl} bbox={person.bbox} />}
              <div style={{ flex: 1 }}>
                <b style={{ fontSize: 13 }}>
                  {shortLabel(person.personId)}
                  {person.names.length > 0 && ` (${person.names.join(', ')})`}
                </b>
                <p style={{ fontSize: 12, color: '#888', margin: '4px 0' }}>
                  이 인물에 대해 나온 이야기 {person.episodes.length}개
                </p>
              </div>
            </div>

            {person.episodes.length > 0 && (
              <ul style={{ listStyle: 'none', padding: 0, margin: '8px 0 0 0' }}>
                {person.episodes.map((ep, idx) => (
                  <li key={idx} style={{ fontSize: 12, padding: '3px 0', color: '#444' }}>
                    "{ep.text}"{' '}
                    <span style={{ color: '#aaa' }}>(이 인물 얘기일 확률 {ep.confidence})</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )
      })}
    </div>
  )
}

export default PersonPanel
