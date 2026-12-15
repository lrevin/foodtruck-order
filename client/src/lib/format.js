// =====================================================
//  화면 표시용 도우미 (금액, 시간, 상태 이름)
// =====================================================
export const won = (n) => `${Number(n || 0).toLocaleString('ko-KR')}원`;

const KST = 'Asia/Seoul';

export const timeText = (iso) =>
  new Date(iso).toLocaleTimeString('ko-KR', { timeZone: KST, hour: '2-digit', minute: '2-digit' });

// 시:분:초 (24시간)
export const timeSecText = (iso) =>
  new Date(iso).toLocaleTimeString('ko-KR', {
    timeZone: KST,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

// 월.일 (예: 12.15)
export const shortDateText = (iso) => {
  const parts = new Intl.DateTimeFormat('ko-KR', { timeZone: KST, month: 'numeric', day: 'numeric' }).formatToParts(new Date(iso));
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return `${get('month')}.${get('day')}`;
};

// 오늘부터 n일 전까지 한국 날짜 목록 [{ value: 'YYYY-MM-DD', label: '12.15 (화)', tag: '오늘' }, ...]
export function recentKstDates(n = 7) {
  const list = [];
  for (let i = 0; i < n; i += 1) {
    const d = new Date(Date.now() - i * 86400000);
    const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: KST, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    const weekday = new Intl.DateTimeFormat('ko-KR', { timeZone: KST, weekday: 'short' }).format(d);
    list.push({ value: ymd, label: `${shortDateText(d)} (${weekday})`, tag: i === 0 ? '오늘' : i === 1 ? '어제' : '' });
  }
  return list;
}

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

// 결제 수단 이름
export const PAYMENT_LABEL = {
  CARD: '신용·체크카드',
  KAKAOPAY: '카카오페이',
  TOSSPAY: '토스페이',
  NAVERPAY: '네이버페이',
  ONSITE: '트럭에서 결제',
  COUNTER: '현장 결제',
  CASH: '현금',
  COUNTER_CARD: '카드',
  TRANSFER: '계좌이체',
  ETC: '기타',
};
export const ONLINE_PAYMENTS = ['CARD', 'KAKAOPAY', 'TOSSPAY', 'NAVERPAY'];

// 트럭에서 직접 받는 결제 수단 (현장 주문 입력, 결제 확인 버튼)
export const COUNTER_PAYMENTS = [
  { key: 'CASH', label: '현금', icon: '💵' },
  { key: 'COUNTER_CARD', label: '카드', icon: '💳' },
  { key: 'TRANSFER', label: '계좌이체', icon: '🏦' },
  { key: 'ETC', label: '기타', icon: '🧾' },
];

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
      token: order.customerToken || '', // 이 폰에서 주문을 취소할 때 쓰는 비밀 값
    });
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 10)));
  } catch {
    // 저장 못 해도 주문에는 지장 없음
  }
}

// 이 폰에서 한 주문이면 취소용 비밀 값을 돌려줌 (아니면 '')
export function findRecentToken(code, dayId) {
  const found = loadRecentOrders().find((o) => o.code === code && Number(o.dayId) === Number(dayId));
  return found?.token || '';
}
