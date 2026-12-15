// =====================================================
//  실시간 알림 (Socket.IO)
//   - 'admin' 방 : 운영자 화면들 (새 주문, 주문 변경)
//   - 'order:{영업일}:{번호}' 방 : 자기 주문을 보고 있는 손님
//   - 전체 : 메뉴(품절) 변경, 영업 상태 변경
// =====================================================
import { Server } from 'socket.io';
import { isValidAdminToken } from './auth.js';

let io = null;

export function setupRealtime(httpServer) {
  io = new Server(httpServer, {
    path: '/socket.io',
    pingInterval: 20000,
    pingTimeout: 20000,
  });

  io.on('connection', (socket) => {
    // 운영자 확인
    const token = socket.handshake.auth?.token;
    if (token) {
      if (isValidAdminToken(token)) {
        socket.join('admin');
        socket.emit('admin:ready');
      } else {
        socket.emit('auth:error', { message: '로그인이 만료되었어요. 다시 로그인해 주세요.' });
      }
    }

    // 손님이 자기 주문 상태를 실시간으로 받기
    socket.on('order:watch', (payload) => {
      const dayId = Number(payload?.dayId);
      const orderNo = Number(payload?.orderNo);
      for (const room of socket.rooms) {
        if (room.startsWith('order:')) socket.leave(room);
      }
      if (Number.isInteger(dayId) && Number.isInteger(orderNo)) {
        socket.join(`order:${dayId}:${orderNo}`);
      }
    });
  });

  return io;
}

// 지금 연결돼 있는 실시간 연결 수 (운영자 + 주문 기다리는 손님)
export function connectionCount() {
  return io ? io.engine.clientsCount : 0;
}

export function broadcastMenus(menus) {
  io?.emit('menus:updated', menus);
}

export function broadcastStore(store) {
  io?.emit('store:updated', store);
}

export function notifyOrderCreated(order) {
  io?.to('admin').emit('order:created', order);
}

export function notifyOrderUpdated(order) {
  io?.to('admin').emit('order:updated', order);
  io?.to(`order:${order.businessDayId}:${order.orderNo}`).emit('order:updated', order);
}

// 손님이 직접 주문을 취소했을 때 운영자 화면에 알림
export function notifyCustomerCancelled(order) {
  io?.to('admin').emit('order:customer-cancelled', order);
}
