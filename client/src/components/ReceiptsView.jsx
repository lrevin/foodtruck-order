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

const CHANNEL_FILTERS = [
  { key: 'ALL', label: '전체' },
  { key: 'ONSITE', label: '현장 주문' },
  { key: 'MOBILE', label: '모바일 주문' },
];

// 매출에 들어가는 주문인지 (취소·환불 제외)
const isCounted = (o) => o.status !== 'CANCELLED' && !o.refundedAt;

// 환불할 수 있는지 + 못 하면 이유
function refundState(order) {
  if (order.refundedAt) return { can: false, reason: '이미 환불된 주문이에요.' };
  if (order.status === 'CANCELLED') return { can: false, reason: '취소된 주문은 환불할 수 없어요.' };
  if (!order.isPaid) return { can: false, reason: '결제가 안 된 주문이라 환불할 게 없어요. (주문 관리에서 취소)' };
  return { can: true, reason: '' };
}

// 주문번호 검색: "M-012", "m12", "12", "T-3" 모두 가능
function matchesSearch(order, query) {
  const q = query.trim().toUpperCase().replace(/\s+/g, '');
  if (!q) return true;
  const m = q.match(/^([MT])?-?0*(\d+)$/);
  if (m) {
    if (m[1] && order.code[0] !== m[1]) return false;
    return order.orderNo === Number(m[2]);
  }
  return order.code.includes(q);
}

// 영수증 1장 (줄을 눌렀을 때 펼쳐짐)
function Receipt({ order, storeName, onRefund, refunding }) {
  const cancelled = !isCounted(order);
  const refund = refundState(order);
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
        <div>
          <span>결제 상태</span>
          {order.refundedAt ? (
            <b className="paid-no">환불 완료</b>
          ) : (
            <b className={order.isPaid ? 'paid-yes' : 'paid-no'}>{order.isPaid ? '결제 완료' : '미결제'}</b>
          )}
        </div>
        {order.refundedAt && (
          <div><span>환불 일시</span><b>{dateText(order.refundedAt)} {timeSecText(order.refundedAt)}</b></div>
        )}
        <div><span>주문 상태</span><b>{STATUS_LABEL[order.status]}</b></div>
        {order.memo && <div><span>요청사항</span><b>{order.memo}</b></div>}
      </div>
      {order.refundedAt && <p className="receipt-cancel">환불된 주문 · 매출에서 빠져요</p>}
      {!order.refundedAt && order.status === 'CANCELLED' && <p className="receipt-cancel">취소된 주문 · 매출에서 빠져요</p>}

      <div className="receipt-actions no-print">
        {refund.can ? (
          <button className="btn btn-danger btn-sm btn-block" disabled={refunding} onClick={() => onRefund(order)}>
            {refunding ? '환불 처리 중…' : `${won(order.totalAmount)} 환불하기`}
          </button>
        ) : (
          !order.refundedAt && order.status !== 'CANCELLED' && <small className="receipt-hint">{refund.reason}</small>
        )}
      </div>
    </div>
  );
}

// 운영자 - 영수증 내역 (최근 7일, 주문이 들어온 시각을 초 단위로)
export default function ReceiptsView({ storeName }) {
  const dates = useMemo(() => recentKstDates(7), []);
  const [date, setDate] = useState(dates[0].value);
  const [channel, setChannel] = useState('ALL');
  const [sort, setSort] = useState('desc'); // desc: 최신순, asc: 오래된순
  const [query, setQuery] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [refundingId, setRefundingId] = useState(null);
  const [toast, setToast] = useState('');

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

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  // 경로 필터 + 주문번호 검색 + 시간 정렬 (화면에서 바로 처리)
  const list = useMemo(() => {
    if (!data) return [];
    const filtered = data.orders.filter(
      (o) => (channel === 'ALL' || o.channel === channel) && matchesSearch(o, query)
    );
    filtered.sort((a, b) => {
      const diff = new Date(a.createdAt) - new Date(b.createdAt) || a.id - b.id;
      return sort === 'asc' ? diff : -diff;
    });
    return filtered;
  }, [data, channel, query, sort]);

  const summary = useMemo(() => {
    const counted = list.filter(isCounted);
    return {
      count: counted.length,
      amount: counted.reduce((s, o) => s + o.totalAmount, 0),
      cancelled: list.filter((o) => o.status === 'CANCELLED' && !o.refundedAt).length,
      refunded: list.filter((o) => o.refundedAt).length,
      refundedAmount: list.filter((o) => o.refundedAt).reduce((s, o) => s + o.totalAmount, 0),
    };
  }, [list]);

  const refund = async (order) => {
    const online = ONLINE_PAYMENTS.includes(order.paymentMethod);
    const note = online
      ? '테스트 결제라 실제로 돈이 오가지는 않아요.'
      : '현장에서 받은 돈(현금·카드)은 손님께 직접 돌려주세요.';
    const cancelNote = ['RECEIVED', 'COOKING', 'READY'].includes(order.status) ? '\n아직 수령 전이라 주문도 같이 취소돼요.' : '';
    if (!window.confirm(`${order.code} 주문 ${won(order.totalAmount)}을(를) 환불할까요?\n${note}${cancelNote}\n환불한 주문은 매출에서 빠지고 되돌릴 수 없어요.`)) return;
    setRefundingId(order.id);
    try {
      await api(`/admin/orders/${order.id}/refund`, { method: 'POST', admin: true });
      setToast(`${order.code} 환불 완료`);
      await load();
    } catch (e) {
      setToast(e.message);
    } finally {
      setRefundingId(null);
    }
  };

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

      <div className="r-tools no-print">
        <div className="r-seg" role="tablist" aria-label="주문 경로">
          {CHANNEL_FILTERS.map((f) => (
            <button
              key={f.key}
              role="tab"
              aria-selected={channel === f.key}
              className={channel === f.key ? 'active' : ''}
              onClick={() => setChannel(f.key)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <div className="r-seg" role="tablist" aria-label="시간 정렬">
          <button role="tab" aria-selected={sort === 'desc'} className={sort === 'desc' ? 'active' : ''} onClick={() => setSort('desc')}>
            최신순 ↓
          </button>
          <button role="tab" aria-selected={sort === 'asc'} className={sort === 'asc' ? 'active' : ''} onClick={() => setSort('asc')}>
            오래된순 ↑
          </button>
        </div>
        <label className="r-search">
          <span aria-hidden>🔍</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="주문번호 검색 (예: M-012, 12)"
            aria-label="주문번호 검색"
          />
          {query && (
            <button type="button" aria-label="검색어 지우기" onClick={() => setQuery('')}>✕</button>
          )}
        </label>
      </div>

      <div className="r-summary">
        <span>
          {data ? (
            <>
              주문 <b>{summary.count}건</b> · 합계 <b>{won(summary.amount)}</b>
              {summary.cancelled > 0 && <> · 취소 {summary.cancelled}건</>}
              {summary.refunded > 0 && <> · 환불 {summary.refunded}건({won(summary.refundedAmount)})</>}
            </>
          ) : (
            '불러오는 중…'
          )}
        </span>
        <button className="btn btn-ghost btn-sm no-print" disabled={loading} onClick={load}>새로고침</button>
      </div>

      {error && <p className="form-error">{error}</p>}

      {data && list.length === 0 && (
        <div className="r-empty">
          {data.orders.length === 0 ? '이 기간에는 들어온 주문이 없어요.' : '조건에 맞는 주문이 없어요.'}
        </div>
      )}

      {data && list.length > 0 && (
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
            {list.map((o) => {
              const open = openId === o.id;
              return (
                <Fragment key={o.id}>
                  <tr
                    className={`r-row ${open ? 'open' : ''} ${isCounted(o) ? '' : 'is-cancelled'}`}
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
                      {!o.isPaid && isCounted(o) && <small className="paid-no"> 미결제</small>}
                    </td>
                    <td>
                      {o.refundedAt ? (
                        <span className="status-pill status-REFUNDED">환불됨</span>
                      ) : (
                        <span className={`status-pill status-${o.status}`}>{STATUS_LABEL[o.status]}</span>
                      )}
                    </td>
                    <td className="num"><b>{won(o.totalAmount)}</b></td>
                  </tr>
                  {open && (
                    <tr className="r-receipt-row">
                      <td colSpan={6}>
                        <Receipt order={o} storeName={storeName} onRefund={refund} refunding={refundingId === o.id} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}

      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
