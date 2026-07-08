// frontend/src/lib/socket.js
// 서버와 실시간으로 주고받는 연결은 이 파일 하나만 사용한다.
import { io } from 'socket.io-client'

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:3002'

export const socket = io(BACKEND_URL, { autoConnect: true })
