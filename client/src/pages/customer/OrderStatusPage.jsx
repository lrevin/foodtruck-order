import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { ACTIVE_STATUSES, ONLINE_PAYMENTS, PAYMENT_LABEL, STATUS_LABEL, timeText, won } from '../../lib/format.js';
import { createSocket } from '../../lib/socket.js';

const STEPS = [
  { key: 'RECEIVED', label: '주문 접수', icon: '📝' },
  { key: 'COOKING', label: '조리 중', icon: '🔥' },
  { key: 'READY', label: '준비 완료', icon: '🔔' },
];

const MESSAGE = {
  RECEIVED: '주문이 접수됐어요. 곧 조리를 시작할게요!',
  COOKING: '맛있게 만드는 중이에요. 조금만 기다려 주세요.',
  READY: '준비 완료! 트럭으로 와서 받아 가세요 🎉',
  PICKED_UP: '맛있게 드세요! 이용해 주셔서 감사해요.',
  CANCELLED: '주문이 취소되었어요. 궁금한 점은 트럭에 문의해 주세요.',
};

// 손님 - 내 주문 상태 (운영자가 바꾸면 실시간으로 바뀜)
export default function OrderStatusPage() {
  const { code } = useParams();
  const [params] = useSearchParams();
  const dayId = params.get('dayId');
  const isNew = params.get('new') === '1';
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const lastStatus = useRef(null);

  const load = useCallback(async () => {
    try {
      const q = dayId ? `?dayId=${encodeURIComponent(dayId)}` : '';
      const data = await api(`/orders/lookup/${encodeURIComponent(code)}${q}`);
      setOrder(data);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [code, dayId]);

  useEffect(() => {
    load();
  }, [load]);

  // 실시간 구독: 주문이 진행 중(접수됨·조리 중·준비 완료)일 때만 연결
  //  수령 완료·취소가 되면 자동으로 연결을 끊음 → 기다리는 손님만 서버에 연결돼 있음
  const isActive = Boolean(order && ACTIVE_STATUSES.includes(order.status));
  useEffect(() => {
    if (!isActive) return undefined;
    const socket = createSocket();
    const watch = () => socket.emit('order:watch', { dayId: order.businessDayId, orderNo: order.orderNo });
    socket.on('connect', () => {
      watch();
      load();
    });
    socket.on('order:updated', (o) => {
      if (o.businessDayId === order.businessDayId && o.orderNo === order.orderNo) setOrder(o);
    });
    return () => socket.disconnect();
  }, [isActive, order?.businessDayId, order?.orderNo]); // eslint-disable-line react-hooks/exhaustive-deps

  // 폰 화면을 껐다 켜거나 다른 앱에서 돌아오면 최신 상태 다시 불러오기
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  // 준비 완료로 바뀌면 진동 + 탭 제목 변경
  useEffect(() => {
    if (!order) return;
    if (lastStatus.current && lastStatus.current !== 'READY' && order.status === 'READY') {
      try {
        navigator.vibrate?.([300, 150, 300]);
      } catch {
        // 진동 미지원
      }
    }
    lastStatus.current = order.status;
    document.title = order.status === 'READY' ? `🔔 ${order.code} 준비 완료!` : `${order.code} 주문 상태`;
    return () => {
      document.title = '푸드트럭 주문';
    };
  }, [order]);

  if (error) {
    return (
      <div className="c-empty">
        <p>{error}</p>
        <Link className="btn btn-dark" to="/lookup">번호 다시 입력</Link>
      </div>
    );
  }
  if (!order) return <div className="c-empty">주문을 불러오는 중…</div>;

  const stepIndex = STEPS.findIndex((s) => s.key === order.status);
  const doneAll = order.status === 'PICKED_UP';
  const cancelled = order.status === 'CANCELLED';

  return (
    <div className="c-status">
      {isNew && !cancelled && (
        <div className="c-status-new">주문 완료! 아래 번호를 기억해 주세요 (화면 캡처 추천)</div>
      )}

      <div className={`c-ticket status-${order.status}`}>
        <span className="c-ticket-label">주문번호</span>
        <strong className="c-ticket-code">{order.code}</strong>
        <span className="c-ticket-time">{timeText(order.createdAt)} 주문</span>
      </div>

      <p className={`c-status-msg status-${order.status}`}>
        {order.refundedAt ? '결제가 환불되었어요. 궁금한 점은 트럭에 문의해 주세요.' : MESSAGE[order.status]}
      </p>

      {!cancelled && (
        <ol className="c-steps">
          {STEPS.map((s, i) => {
            const state = doneAll || i < stepIndex ? 'done' : i === stepIndex ? 'current' : 'todo';
            return (
              <li key={s.key} className={`c-step ${state}`}>
                <span className="c-step-icon">{s.icon}</span>
                <span className="c-step-label">{s.label}</span>
              </li>
            );
          })}
        </ol>
      )}

      <div className="c-status-card">
        <div className="c-status-row">
          <span>현재 상태</span>
          <strong className={`status-pill status-${order.status}`}>{STATUS_LABEL[order.status]}</strong>
        </div>
        <div className="c-status-row">
          <span>결제</span>
          {order.refundedAt ? (
            <strong className="paid-no">환불 완료</strong>
          ) : order.isPaid ? (
            <strong className="paid-yes">
              결제 완료
              {PAYMENT_LABEL[order.paymentMethod] && order.paymentMethod !== 'COUNTER'
                ? ` · ${PAYMENT_LABEL[order.paymentMethod]}${ONLINE_PAYMENTS.includes(order.paymentMethod) ? ' (테스트)' : ''}`
                : ''}
            </strong>
          ) : (
            <strong className="paid-no">트럭에서 결제해 주세요</strong>
          )}
        </div>
        <ul className="c-status-items">
          {order.items.map((it) => (
            <li key={it.menuId}>
              <span>{it.name} × {it.quantity}</span>
              <span>{won(it.unitPrice * it.quantity)}</span>
            </li>
          ))}
        </ul>
        {order.memo && <p className="c-status-memo">요청사항: {order.memo}</p>}
        <div className="c-status-total">
          <span>합계</span>
          <strong>{won(order.totalAmount)}</strong>
        </div>
      </div>

      <p className="c-hint">이 화면을 켜 두면 상태가 바뀔 때 자동으로 알려 드려요.</p>
      <Link className="btn btn-ghost btn-block" to="/">메뉴로 돌아가기</Link>
    </div>
  );
}
