import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import AdminHeader from '../../components/AdminHeader.jsx';
import OnsiteOrderPanel from '../../components/OnsiteOrderPanel.jsx';
import OrderCard from '../../components/OrderCard.jsx';
import QrModal from '../../components/QrModal.jsx';
import { api } from '../../lib/api.js';
import { playBeep, unlockAudio } from '../../lib/beep.js';
import { STATUS_LABEL, dateTimeText, won } from '../../lib/format.js';
import { createSocket } from '../../lib/socket.js';

const COLUMNS = ['RECEIVED', 'COOKING', 'READY'];

// 주문 목록에 새 주문/바뀐 주문을 끼워 넣기 (주문번호 순으로 정렬 = 먼저 주문한 사람이 위)
function upsert(list, order) {
  const next = list.filter((o) => o.id !== order.id);
  next.push(order);
  return next.sort((a, b) => a.orderNo - b.orderNo);
}

export default function AdminDashboard({ token, onLogout }) {
  const navigate = useNavigate();
  const [store, setStore] = useState(null);
  const [menus, setMenus] = useState([]);
  const [day, setDay] = useState(null);
  const [orders, setOrders] = useState([]);
  const [busyIds, setBusyIds] = useState(() => new Set());
  const [toast, setToast] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [showHistory, setShowHistory] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [connected, setConnected] = useState(true);
  const toastTimer = useRef(null);
  const dayIdRef = useRef(null);

  const showToast = useCallback((text, type = 'info') => {
    setToast({ text, type });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  const loadAll = useCallback(async () => {
    try {
      const [s, m, o] = await Promise.all([
        api('/store'),
        api('/menus'),
        api('/admin/orders', { admin: true }),
      ]);
      setStore(s);
      setMenus(m);
      setDay(o.day);
      dayIdRef.current = o.day?.id ?? null;
      setOrders(o.orders);
    } catch (e) {
      showToast(e.message, 'error');
    }
  }, [showToast]);

  // 실시간 연결
  useEffect(() => {
    loadAll();
    const socket = createSocket(token);
    socket.on('connect', () => {
      setConnected(true);
      loadAll(); // 끊겼던 사이 들어온 주문까지 다시 받아오기
    });
    socket.on('disconnect', () => setConnected(false));
    socket.on('auth:error', () => window.dispatchEvent(new Event('admin-logout')));
    socket.on('order:created', (order) => {
      if (order.businessDayId !== dayIdRef.current) return;
      setOrders((list) => upsert(list, order));
      if (order.channel === 'MOBILE') {
        playBeep();
        showToast(`📱 새 모바일 주문 ${order.code} 들어왔어요!`, 'new');
      }
    });
    socket.on('order:updated', (order) => {
      if (order.businessDayId !== dayIdRef.current) return;
      setOrders((list) => upsert(list, order));
    });
    socket.on('order:customer-cancelled', (order) => {
      if (order.businessDayId !== dayIdRef.current) return;
      setOrders((list) => upsert(list, order));
      playBeep();
      showToast(
        `🙅 손님이 ${order.code} 주문을 취소했어요${order.refundedAt ? ' (자동 환불)' : ''}`,
        'error'
      );
    });
    socket.on('menus:updated', setMenus);
    socket.on('store:updated', (s) => {
      setStore(s);
      if ((s.businessDay?.id ?? null) !== dayIdRef.current && s.isOpen) loadAll();
    });
    return () => socket.disconnect();
  }, [token, loadAll, showToast]);

  // 경과 시간 표시용 시계 (30초마다)
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  // 첫 클릭 때 알림음 준비 (브라우저 정책)
  useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  useEffect(() => () => clearTimeout(toastTimer.current), []);

  const isOpen = Boolean(store?.isOpen);
  const visibleOrders = isOpen ? orders : [];

  const byStatus = useMemo(() => {
    const map = { RECEIVED: [], COOKING: [], READY: [], PICKED_UP: [], CANCELLED: [] };
    visibleOrders.forEach((o) => map[o.status]?.push(o));
    return map;
  }, [visibleOrders]);

  const summary = useMemo(() => {
    const valid = visibleOrders.filter((o) => o.status !== 'CANCELLED' && !o.refundedAt);
    return {
      revenue: valid.reduce((s, o) => s + o.totalAmount, 0),
      unpaid: valid.filter((o) => !o.isPaid).length,
      count: valid.length,
    };
  }, [visibleOrders]);

  const history = useMemo(
    () => [...byStatus.PICKED_UP, ...byStatus.CANCELLED].sort((a, b) => b.orderNo - a.orderNo),
    [byStatus]
  );

  const withBusy = async (key, fn) => {
    setBusyIds((s) => new Set(s).add(key));
    try {
      return await fn();
    } catch (e) {
      showToast(e.message, 'error');
      return false;
    } finally {
      setBusyIds((s) => {
        const n = new Set(s);
        n.delete(key);
        return n;
      });
    }
  };

  // ----- 주문 상태 / 결제 -----
  const changeStatus = (order, status) => {
    if (status === 'CANCELLED' && !window.confirm(`${order.code} 주문을 취소할까요?`)) return;
    if (status === 'PICKED_UP' && !order.isPaid &&
      !window.confirm(`${order.code} 은(는) 아직 결제 확인이 안 됐어요.\n그래도 수령 완료로 처리할까요?`)) return;
    withBusy(`order-${order.id}`, async () => {
      const updated = await api(`/admin/orders/${order.id}/status`, { method: 'PATCH', admin: true, body: { status } });
      setOrders((list) => upsert(list, updated));
      return true;
    });
  };

  const changePaid = (order, isPaid, paymentMethod) => {
    if (!isPaid && !window.confirm(`${order.code} 의 결제 완료 표시를 취소할까요?`)) return;
    withBusy(`order-${order.id}`, async () => {
      const body = paymentMethod ? { isPaid, paymentMethod } : { isPaid };
      const updated = await api(`/admin/orders/${order.id}/paid`, { method: 'PATCH', admin: true, body });
      setOrders((list) => upsert(list, updated));
      return true;
    });
  };

  // ----- 현장 주문 -----
  const createOnsite = (payload) =>
    withBusy('onsite', async () => {
      const order = await api('/admin/orders', { method: 'POST', admin: true, body: payload });
      setOrders((list) => upsert(list, order));
      showToast(
        `🧾 현장 주문 ${order.code} 등록${order.isPaid ? '' : ' (미결제)'}! 손님께 번호를 알려 주세요.`,
        'new'
      );
      return true;
    });

  // ----- 바쁨 모드 -----
  const busyOn = Boolean(store?.busy?.on);
  const toggleBusy = () =>
    withBusy('busy', async () => {
      const next = await api('/admin/busy', { method: 'POST', admin: true, body: { on: !busyOn } });
      setStore(next);
      showToast(
        next.busy.on
          ? '🔥 바쁨 모드 켜짐 · 모바일 손님에게 주문 전 20~30분 대기 안내가 떠요'
          : '바쁨 모드 꺼짐 · 모바일 주문이 평소처럼 바로 접수돼요'
      );
    });

  // ----- 영업 시작 / 종료 -----
  const openBusiness = () =>
    withBusy('day', async () => {
      await api('/admin/business-day/open', { method: 'POST', admin: true });
      await loadAll();
      showToast('영업을 시작했어요. 이제 손님이 주문할 수 있어요!');
    });

  const closeBusiness = () => {
    const active = byStatus.RECEIVED.length + byStatus.COOKING.length + byStatus.READY.length;
    const warnings = [];
    if (active > 0) warnings.push(`· 아직 끝나지 않은 주문 ${active}건`);
    if (summary.unpaid > 0) warnings.push(`· 결제 확인 안 된 주문 ${summary.unpaid}건`);
    const msg = `오늘 영업을 종료할까요?\n종료하면 손님 주문이 막히고 결산 화면으로 이동해요.${
      warnings.length ? `\n\n⚠️ 확인해 주세요\n${warnings.join('\n')}` : ''
    }`;
    if (!window.confirm(msg)) return;
    withBusy('day', async () => {
      const closed = await api('/admin/business-day/close', { method: 'POST', admin: true });
      navigate(`/admin/sales?dayId=${closed.id}`);
    });
  };

  return (
    <div className="a-app">
      <AdminHeader storeName={store?.name} isOpen={store ? isOpen : undefined} onLogout={onLogout}>
        {isOpen && (
          <button
            className={`busy-toggle ${busyOn ? 'on' : ''}`}
            aria-pressed={busyOn}
            disabled={busyIds.has('busy')}
            onClick={toggleBusy}
            title="켜 두면 모바일 손님이 주문 전에 '최소 20~30분 이상 걸릴 수 있어요' 안내를 보고 동의해야 주문돼요"
          >
            <span className="busy-dot" aria-hidden />
            🔥 바쁨! {busyOn ? 'ON' : 'OFF'}
          </button>
        )}
        <button className="btn btn-ghost-light btn-sm" onClick={() => setShowQr(true)}>손님용 QR</button>
        {store && (isOpen ? (
          <button className="btn btn-danger btn-sm" disabled={busyIds.has('day')} onClick={closeBusiness}>
            영업 종료
          </button>
        ) : (
          <button className="btn btn-accent btn-sm" disabled={busyIds.has('day')} onClick={openBusiness}>
            영업 시작
          </button>
        ))}
      </AdminHeader>

      {isOpen && busyOn && (
        <div className="a-busy-banner" role="status">
          <b>🔥 바쁨 모드 켜짐</b>
          <span>모바일 손님은 주문 직전에 &quot;최소 20~30분 이상 걸릴 수 있어요&quot; 안내를 보고 동의해야 주문할 수 있어요.</span>
          <button className="btn btn-sm busy-off-btn" disabled={busyIds.has('busy')} onClick={toggleBusy}>바쁨 모드 끄기</button>
        </div>
      )}

      {!connected && <div className="a-offline">실시간 연결이 끊겼어요. 다시 연결하는 중… (새 주문이 늦게 보일 수 있어요)</div>}

      <div className="a-layout">
        <aside className="a-side">
          <OnsiteOrderPanel menus={menus} disabled={!isOpen} onSubmit={createOnsite} />
          <Link className="a-side-link" to="/admin/menus">품절·메뉴 수정은 <b>메뉴 관리</b>에서 →</Link>
        </aside>

        <main className="a-main">
          {store && !isOpen ? (
            <div className="a-closed">
              <div className="a-closed-icon" aria-hidden>🌙</div>
              <h2>지금은 영업 종료 상태예요</h2>
              <p>
                <b>영업 시작</b>을 누르면 주문번호가 1번부터 새로 시작되고, 손님이 모바일로 주문할 수 있어요.
              </p>
              <button className="btn btn-accent btn-lg" disabled={busyIds.has('day')} onClick={openBusiness}>
                영업 시작하기
              </button>
              {day && (
                <Link className="a-closed-link" to={`/admin/sales?dayId=${day.id}`}>
                  지난 영업({dateTimeText(day.openedAt)}) 결산 보기 →
                </Link>
              )}
            </div>
          ) : (
            <>
              <div className="a-summary">
                <div><span>접수 대기</span><strong>{byStatus.RECEIVED.length}</strong></div>
                <div><span>조리 중</span><strong>{byStatus.COOKING.length}</strong></div>
                <div><span>픽업 대기</span><strong>{byStatus.READY.length}</strong></div>
                <div className={summary.unpaid ? 'warn' : ''}><span>미결제</span><strong>{summary.unpaid}</strong></div>
                <div><span>오늘 주문 / 매출</span><strong>{summary.count}건 · {won(summary.revenue)}</strong></div>
              </div>

              <div className="a-board">
                {COLUMNS.map((status) => (
                  <section key={status} className={`a-col col-${status}`}>
                    <h3>
                      {STATUS_LABEL[status]} <span className="a-col-count">{byStatus[status].length}</span>
                    </h3>
                    <div className="a-col-list">
                      {byStatus[status].length === 0 && <p className="a-col-empty">없음</p>}
                      {byStatus[status].map((o) => (
                        <OrderCard
                          key={o.id}
                          order={o}
                          now={now}
                          busy={busyIds.has(`order-${o.id}`)}
                          onStatus={changeStatus}
                          onPaid={changePaid}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>

              <section className="a-history">
                <button className="a-history-toggle" onClick={() => setShowHistory((v) => !v)}>
                  {showHistory ? '▾' : '▸'} 완료 · 취소된 주문 ({history.length})
                </button>
                {showHistory && (
                  <div className="a-history-list">
                    {history.length === 0 && <p className="a-col-empty">없음</p>}
                    {history.map((o) => (
                      <OrderCard
                        key={o.id}
                        order={o}
                        now={now}
                        busy={busyIds.has(`order-${o.id}`)}
                        onStatus={changeStatus}
                        onPaid={changePaid}
                      />
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </main>
      </div>

      {toast && <div className={`toast toast-${toast.type}`} role="status">{toast.text}</div>}
      {showQr && <QrModal storeName={store?.name} onClose={() => setShowQr(false)} />}
    </div>
  );
}
