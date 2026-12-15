import { CHANNEL_LABEL, PAYMENT_LABEL, elapsedText, timeText, won } from '../lib/format.js';

// 운영자 화면의 주문 카드 1장
export default function OrderCard({ order, now, busy, onStatus, onPaid }) {
  const { status } = order;
  const late = status !== 'READY' && now - new Date(order.createdAt).getTime() > 15 * 60000;

  return (
    <article className={`o-card ch-${order.channel} ${busy ? 'is-busy' : ''} ${late ? 'is-late' : ''}`}>
      <header className="o-card-head">
        <span className={`code-chip code-${order.channel}`}>{order.code}</span>
        <span className="o-channel">{CHANNEL_LABEL[order.channel]}</span>
        <span className="o-time" title={timeText(order.createdAt)}>
          {timeText(order.createdAt)} · {elapsedText(order.createdAt, now)}
        </span>
      </header>

      <ul className="o-items">
        {order.items.map((it) => (
          <li key={it.menuId}>
            <span className="o-item-name">{it.name}</span>
            <span className="o-item-qty">× {it.quantity}</span>
          </li>
        ))}
      </ul>
      {order.memo && <p className="o-memo">📝 {order.memo}</p>}

      <div className="o-pay">
        <div className="o-pay-amount">
          <strong>{won(order.totalAmount)}</strong>
          {PAYMENT_LABEL[order.paymentMethod] && <small>{PAYMENT_LABEL[order.paymentMethod]}</small>}
        </div>
        {order.isPaid ? (
          <button className="pay-badge paid" disabled={busy} onClick={() => onPaid(order, false)} title="눌러서 결제 취소">
            ✓ 결제 완료
          </button>
        ) : (
          <button className="pay-badge unpaid" disabled={busy} onClick={() => onPaid(order, true)}>
            미결제 · 결제 확인
          </button>
        )}
      </div>

      <div className="o-actions">
        {status === 'RECEIVED' && (
          <>
            <button className="btn btn-dark btn-grow" disabled={busy} onClick={() => onStatus(order, 'COOKING')}>
              🔥 조리 시작
            </button>
            <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => onStatus(order, 'CANCELLED')}>
              취소
            </button>
          </>
        )}
        {status === 'COOKING' && (
          <>
            <button className="btn btn-accent btn-grow" disabled={busy} onClick={() => onStatus(order, 'READY')}>
              🔔 준비 완료
            </button>
            <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => onStatus(order, 'RECEIVED')} title="접수됨으로 되돌리기">
              ↩
            </button>
            <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => onStatus(order, 'CANCELLED')}>
              취소
            </button>
          </>
        )}
        {status === 'READY' && (
          <>
            <button className="btn btn-green btn-grow" disabled={busy} onClick={() => onStatus(order, 'PICKED_UP')}>
              ✅ 수령 완료
            </button>
            <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => onStatus(order, 'COOKING')} title="조리 중으로 되돌리기">
              ↩
            </button>
          </>
        )}
        {status === 'PICKED_UP' && (
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => onStatus(order, 'READY')}>
            ↩ 준비 완료로 되돌리기
          </button>
        )}
        {status === 'CANCELLED' && (
          <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => onStatus(order, 'RECEIVED')}>
            ↩ 주문 복구
          </button>
        )}
      </div>
    </article>
  );
}
