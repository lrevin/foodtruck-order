import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import {
  CHANNEL_LABEL,
  ONLINE_PAYMENTS,
  PAYMENT_LABEL,
  STATUS_LABEL,
  dateText,
  recentKstDates,
  shortDateText,
  timeSecText,
  won,
} from '../lib/format.js';

// 영수증 1장 (줄을 눌렀을 때 펼쳐짐)
function Receipt({ order, storeName }) {
  const cancelled = order.status === 'CANCELLED';
  return (
    <div className={`receipt ${cancelled ? 'is-cancelled' : ''}`}>
      <div className="receipt-head">
        <strong>{storeName || '푸드트럭'}</strong>
        <span>영수증</span>
      </div>
      <div className="receipt-meta">
        <div><span>주문번호</span><b>{order.code}</b></div>
        <div><span>주문 일시</span><b>{dateText(order.createdAt)} {timeSecText(order.createdAt)}</b></div>
        <div><span>주문 경로</span><b>{CHANNEL_LABEL[order.channel]}</b></div>
      </div>
      <table className="receipt-items">
        <thead>
          <tr><th>메뉴</th><th>단가</th><th>수량</th><th>금액</th></tr>
        </thead>
        <tbody>
          {order.items.map((it) => (
            <tr key={it.menuId}>
              <td>{it.name}</td>
              <td>{won(it.unitPrice)}</td>
              <td>{it.quantity}</td>
              <td>{won(it.unitPrice * it.quantity)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="receipt-total">
        <span>합계</span>
        <strong>{won(order.totalAmount)}</strong>
      </div>
      <div className="receipt-meta">
        <div>
          <span>결제 수단</span>
          <b>
            {PAYMENT_LABEL[order.paymentMethod] || '-'}
            {ONLINE_PAYMENTS.includes(order.paymentMethod) ? ' (테스트)' : ''}
          </b>
        </div>
        <div><span>결제 상태</span><b className={order.isPaid ? 'paid-yes' : 'paid-no'}>{order.isPaid ? '결제 완료' : '미결제'}</b></div>
        <div><span>주문 상태</span><b>{STATUS_LABEL[order.status]}</b></div>
        {order.memo && <div><span>요청사항</span><b>{order.memo}</b></div>}
      </div>
      {cancelled && <p className="receipt-cancel">취소된 주문 · 매출에서 빠져요</p>}
    </div>
  );
}

// 운영자 - 영수증 내역 (최근 7일, 주문이 들어온 시각을 초 단위로)
export default function ReceiptsView({ storeName }) {
  const dates = useMemo(() => recentKstDates(7), []);
  const [date, setDate] = useState(dates[0].value);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await api(`/admin/receipts?date=${date}`, { admin: true }));
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    setOpenId(null);
    setData(null);
    load();
  }, [load]);

  const isWeek = date === 'week';

  return (
    <div className="r-view">
      <div className="r-dates" role="tablist" aria-label="날짜 선택">
        {dates.map((d) => (
          <button
            key={d.value}
            role="tab"
            aria-selected={date === d.value}
            className={`r-date ${date === d.value ? 'active' : ''}`}
            onClick={() => setDate(d.value)}
          >
            {d.label}
            {d.tag && <small>{d.tag}</small>}
          </button>
        ))}
        <button
          role="tab"
          aria-selected={isWeek}
          className={`r-date ${isWeek ? 'active' : ''}`}
          onClick={() => setDate('week')}
        >
          7일 전체
        </button>
      </div>

      <div className="r-summary">
        <span>
          {data
            ? <>주문 <b>{data.summary.count}건</b> · 합계 <b>{won(data.summary.amount)}</b>{data.summary.cancelled > 0 && <> · 취소 {data.summary.cancelled}건</>}</>
            : '불러오는 중…'}
        </span>
        <button className="btn btn-ghost btn-sm no-print" disabled={loading} onClick={load}>새로고침</button>
      </div>

      {error && <p className="form-error">{error}</p>}

      {data && data.orders.length === 0 && <div className="r-empty">이 기간에는 들어온 주문이 없어요.</div>}

      {data && data.orders.length > 0 && (
        <table className="s-table r-table">
          <thead>
            <tr>
              <th>{isWeek ? '날짜 · 시각' : '시각'}</th>
              <th>주문번호</th>
              <th>주문 내역</th>
              <th>결제</th>
              <th>상태</th>
              <th className="num">금액</th>
            </tr>
          </thead>
          <tbody>
            {data.orders.map((o) => {
              const open = openId === o.id;
              return (
                <Fragment key={o.id}>
                  <tr
                    className={`r-row ${open ? 'open' : ''} ${o.status === 'CANCELLED' ? 'is-cancelled' : ''}`}
                    onClick={() => setOpenId(open ? null : o.id)}
                    tabIndex={0}
                    onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setOpenId(open ? null : o.id)}
                    aria-expanded={open}
                  >
                    <td className="r-time">
                      {isWeek && <small>{shortDateText(o.createdAt)}</small>}
                      {timeSecText(o.createdAt)}
                    </td>
                    <td><span className={`code-chip code-${o.channel}`}>{o.code}</span></td>
                    <td className="r-items">{o.items.map((it) => `${it.name} ×${it.quantity}`).join(', ')}</td>
                    <td className="r-pay">
                      {PAYMENT_LABEL[o.paymentMethod] || '-'}
                      {!o.isPaid && o.status !== 'CANCELLED' && <small className="paid-no"> 미결제</small>}
                    </td>
                    <td><span className={`status-pill status-${o.status}`}>{STATUS_LABEL[o.status]}</span></td>
                    <td className="num"><b>{won(o.totalAmount)}</b></td>
                  </tr>
                  {open && (
                    <tr className="r-receipt-row">
                      <td colSpan={6}>
                        <Receipt order={o} storeName={storeName} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
