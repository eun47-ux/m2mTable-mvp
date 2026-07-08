import { useEffect, useState } from 'react'
import { socket } from '../lib/socket'

const MAX_EVENTS = 30

function TimelineInspector() {
  const [events, setEvents] = useState([])

  useEffect(() => {
    const handleEvent = (event) => {
      setEvents((prev) => [event, ...prev].slice(0, MAX_EVENTS))
    }
    socket.on('inspector:event', handleEvent)
    return () => socket.off('inspector:event', handleEvent)
  }, [])

  return (
    <div style={{ maxWidth: 420, marginTop: 16, padding: 16, border: '1px solid #ddd', borderRadius: 12 }}>
      <h2 style={{ marginTop: 0 }}>Timeline Inspector</h2>
      <p style={{ fontSize: 12, color: '#888', marginTop: -8 }}>
        서버가 실제로 받은 것을 실시간으로 보여줍니다 (최근 {MAX_EVENTS}개)
      </p>

      {events.length === 0 && <p style={{ color: '#888' }}>아직 이벤트가 없습니다.</p>}

      <ul style={{ listStyle: 'none', padding: 0, margin: 0, maxHeight: 300, overflowY: 'auto' }}>
        {events.map((event, idx) => (
          <li key={idx} style={{ padding: '6px 0', borderBottom: '1px solid #eee', fontSize: 13 }}>
            <span style={{ color: '#888' }}>{new Date(event.at).toLocaleTimeString()}</span>{' '}
            <b>[{event.sessionId}]</b> {event.message}
          </li>
        ))}
      </ul>
    </div>
  )
}

export default TimelineInspector
