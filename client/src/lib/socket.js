import { io } from 'socket.io-client';

// 실시간 연결 만들기
//  - 운영자 화면: 항상 연결 (token을 넣어서 연결)
//  - 손님 화면: 주문 상태 화면에서 주문이 진행 중일 때만 연결
export function createSocket(token) {
  return io({
    path: '/socket.io',
    auth: token ? { token } : {},
    // 처음부터 WebSocket으로 연결 (안 되는 환경이면 자동으로 일반 HTTP 방식으로 전환)
    transports: ['websocket', 'polling'],
    tryAllTransports: true,
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });
}
