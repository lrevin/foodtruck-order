// =====================================================
//  화면 표시용 도우미 (금액, 시간, 상태 이름)
// =====================================================
export const won = (n) => `${Number(n || 0).toLocaleString('ko-KR')}원`;

const KST = 'Asia/Seoul';

export const timeText = (iso) =>
  new Date(iso).toLocaleTimeString('ko-KR', { timeZone: KST, hour: '2-digit', minute: '2-digit' });

export const dateText = (iso) =>
  new Date(iso).toLocaleDateString('ko-KR', {
    timeZone: KST,
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  });

export const dateTimeText = (iso) =>
  new Date(iso).toLocaleString('ko-KR', {
    timeZone: KST,
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

export function elapsedText(iso, now = Date.now()) {
  const min = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  if (min < 1) return '방금';
  if (min < 60) return `${min}분 전`;
  return `${Math.floor(min / 60)}시간 ${min % 60}분 전`;
}

export const STATUS_LABEL = {
  RECEIVED: '접수됨',
  COOKING: '조리 중',
  READY: '준비 완료',
  PICKED_UP: '수령 완료',
  CANCELLED: '취소됨',
};

export const CHANNEL_LABEL = { MOBILE: '모바일', ONSITE: '현장' };

export const ACTIVE_STATUSES = ['RECEIVED', 'COOKING', 'READY'];

// 손님 폰에 "내 주문" 기록 저장 (최근 10개)
const RECENT_KEY = 'foodtruck_recent_orders';

export function loadRecentOrders() {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function saveRecentOrder(order) {
  try {
    const list = loadRecentOrders().filter(
      (o) => !(o.code === order.code && o.dayId === order.businessDayId)
    );
    list.unshift({
      code: order.code,
      dayId: order.businessDayId,
      createdAt: order.createdAt,
      totalAmount: order.totalAmount,
    });
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 10)));
  } catch {
    // 저장 못 해도 주문에는 지장 없음
  }
}
