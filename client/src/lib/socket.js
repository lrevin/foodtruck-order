import { io } from 'socket.io-client';

// 실시간 연결 만들기 (운영자는 token을 넣어서 연결)
export function createSocket(token) {
  return io({
    path: '/socket.io',
    auth: token ? { token } : {},
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });
}
