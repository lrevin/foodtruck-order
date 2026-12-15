import { useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import MenuThumb from '../../components/MenuThumb.jsx';
import { api } from '../../lib/api.js';
import { ONLINE_PAYMENTS, PAYMENT_LABEL, saveRecentOrder, won } from '../../lib/format.js';

// 결제 수단 버튼 (브랜드 로고 대신 글자로만 표시)
const METHODS = [
  { key: 'CARD', title: '신용·체크카드', desc: '모든 카드사' },
  { key: 'KAKAOPAY', title: '카카오페이', desc: '간편결제' },
  { key: 'TOSSPAY', title: '토스페이', desc: '간편결제' },
  { key: 'NAVERPAY', title: '네이버페이', desc: '간편결제' },
  { key: 'ONSITE', title: '트럭에서 결제', desc: '현금·카드, 주문번호 말하기' },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 손님 - 결제 화면
//  실제 결제는 하지 않음 (테스트 결제). 온라인 결제 수단을 고르면 잠깐 "결제 중" 화면을 보여 준 뒤
//  서버에 주문을 넣고, 서버가 '결제 완료'로 접수함. 나중에 PG사를 붙일 때 이 화면의 pay()만 바꾸면 됨.
export default function CheckoutPage() {
  const { store, menus, reload, cart, showNotice } = useOutletContext();
  const navigate = useNavigate();
  const { lines, totalQty, totalAmount, memo, setMemo, clear } = cart;

  const onlineAllowed = Boolean(store?.mockPayment);
  const [method, setMethod] = useState(onlineAllowed ? 'CARD' : 'ONSITE');
  const [agree, setAgree] = useState(false);
  const [agreeError, setAgreeError] = useState('');
  const [phase, setPhase] = useState('idle'); // idle → paying → done
  const [busyAsk, setBusyAsk] = useState(false); // 바쁨 안내 창

  // 결제 화면에 들어오면 최신 품절·영업 상태로 맞추기
  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    if (!onlineAllowed && method !== 'ONSITE') setMethod('ONSITE');
  }, [onlineAllowed, method]);

  const isOnline = ONLINE_PAYMENTS.includes(method);
  const busy = phase !== 'idle';

  // busyAckLevel: 손님이 확인한 바쁨 단계 (1 = 약 20분, 2 = 약 40분, 0 = 아직 안 봄)
  const busyLevel = store?.busy?.level || 0;
  const ordersFull = Boolean(store?.orderLimit?.full);
  const pay = async (busyAckLevel = 0) => {
    if (busy || lines.length === 0) return;
    if (!agree) {
      setAgreeError('주문 내용 확인에 동의해 주세요.');
      return;
    }
    // 가게가 바쁨 모드면 결제 직전에 대기 시간 안내부터
    if (busyLevel > 0 && busyAckLevel < busyLevel) {
      setBusyAsk(true);
      return;
    }
    setBusyAsk(false);
    setPhase('paying');
    try {
      if (isOnline) await sleep(1200); // 테스트 결제: 결제창이 떴다가 승인되는 시간 흉내
      const order = await api('/orders', {
        method: 'POST',
        body: {
          items: lines.map((l) => ({ menuId: l.menu.id, quantity: l.quantity })),
          memo,
          paymentMethod: method,
          busyAcknowledgedLevel: busyAckLevel,
        },
      });
      if (isOnline) {
        setPhase('done');
        await sleep(900);
      }
      saveRecentOrder(order);
      clear();
      navigate(`/order/${order.code}?dayId=${order.businessDayId}&new=1`, { replace: true });
    } catch (e) {
      setPhase('idle');
      // 결제 화면을 연 뒤에 가게가 바쁨 모드로 바뀐 경우 → 안내 창을 띄우고 다시 확인 받기
      if (e.data?.code === 'ORDERS_FULL') {
        showNotice(e.message);
        reload();
        return;
      }
      if (e.data?.code === 'BUSY_CONFIRM_REQUIRED') {
        await reload();
        setBusyAsk(true);
        return;
      }
      showNotice(e.message);
      if (e.status === 409) reload(); // 품절·영업 종료 → 최신 상태로 (장바구니에서 자동으로 빠짐)
    }
  };

  if (!store || menus.length === 0) return <div className="c-empty">불러오는 중…</div>;

  if (lines.length === 0) {
    return (
      <div className="c-empty">
        <p>장바구니가 비어 있어요.</p>
        <Link className="btn btn-accent" to="/">메뉴 담으러 가기</Link>
      </div>
    );
  }

  return (
    <div className="pay">
      <div className="pay-top">
        <Link to="/" className="pay-back" aria-label="메뉴로 돌아가기">‹</Link>
        <h2>결제하기</h2>
      </div>

      {store.isOpen && ordersFull && (
        <div className="c-full-banner" role="status">
          <strong>⏳ 지금은 잠시 주문을 받지 않아요</strong>
          <span>주문이 많이 밀려 있어요. 조금 뒤 다시 시도해 주세요. 장바구니는 그대로 남아 있어요.</span>
        </div>
      )}

      {!store.isOpen && (
        <div className="c-closed-banner">
          <strong>지금은 영업 준비 중이에요</strong>
          <span>영업이 시작되면 결제할 수 있어요.</span>
        </div>
      )}

      <section className="pay-card">
        <div className="pay-card-head">
          <h3>주문 내역</h3>
          <Link to="/" className="pay-edit">수정</Link>
        </div>
        <ul className="pay-lines">
          {lines.map((l) => (
            <li key={l.menu.id}>
              <MenuThumb menu={l.menu} size="sm" />
              <div className="pay-line-info">
                <strong>{l.menu.name}</strong>
                <span>{won(l.menu.price)} × {l.quantity}</span>
              </div>
              <strong className="pay-line-sub">{won(l.subtotal)}</strong>
            </li>
          ))}
        </ul>
        <label className="field">
          <span>요청사항 (선택)</span>
          <input
            value={memo}
            maxLength={50}
            placeholder="예) 소스 적게 주세요"
            onChange={(e) => setMemo(e.target.value)}
          />
        </label>
      </section>

      <section className="pay-card">
        <h3>결제 수단</h3>
        <div className="pay-methods" role="radiogroup" aria-label="결제 수단">
          {METHODS.filter((m) => onlineAllowed || m.key === 'ONSITE').map((m) => (
            <button
              key={m.key}
              type="button"
              role="radio"
              aria-checked={method === m.key}
              className={`pay-method ${method === m.key ? 'selected' : ''} ${m.key === 'ONSITE' ? 'wide' : ''}`}
              onClick={() => setMethod(m.key)}
            >
              <span className="pay-radio" aria-hidden />
              <span className="pay-method-text">
                <strong>{m.title}</strong>
                <small>{m.desc}</small>
              </span>
            </button>
          ))}
        </div>
        {isOnline ? (
          <p className="pay-test-note">
            🧪 <b>테스트 결제</b>예요. 실제로 돈이 빠져나가지 않고, 바로 <b>결제 완료</b>로 접수돼요.
          </p>
        ) : (
          <p className="pay-note">주문 후 트럭에서 <b>주문번호</b>를 말씀하시고 결제해 주세요.</p>
        )}
      </section>

      <section className="pay-card">
        <h3>결제 금액</h3>
        <div className="pay-row"><span>상품 금액 ({totalQty}개)</span><span>{won(totalAmount)}</span></div>
        <div className="pay-row"><span>할인</span><span>0원</span></div>
        <div className="pay-row pay-total"><span>총 결제 금액</span><strong>{won(totalAmount)}</strong></div>
      </section>

      <p className="pay-priority">🚚 현장 주문을 먼저 조리해서, 모바일 주문은 조금 더 기다릴 수 있어요.</p>

      <label className={`pay-agree ${agreeError ? 'has-error' : ''}`}>
        <input
          type="checkbox"
          checked={agree}
          onChange={(e) => {
            setAgree(e.target.checked);
            setAgreeError('');
          }}
        />
        <span>주문 내용을 확인했으며 {isOnline ? '결제에' : '주문에'} 동의합니다. (필수)</span>
      </label>
      {agreeError && <p className="form-error pay-agree-error">{agreeError}</p>}

      <div className="pay-bar">
        <button className="btn btn-accent btn-lg btn-block" disabled={busy || !store.isOpen || ordersFull} onClick={() => pay(0)}>
          {isOnline ? `${won(totalAmount)} 결제하기` : `${won(totalAmount)} 주문하기 (트럭에서 결제)`}
        </button>
      </div>

      {busyAsk && (
        <div className="pay-overlay" role="alertdialog" aria-modal="true" aria-labelledby="busy-title">
          <div className="pay-overlay-box busy-box">
            <div className="busy-icon" aria-hidden>{busyLevel === 2 ? '🔥' : '⏳'}</div>
            <strong id="busy-title">{busyLevel === 2 ? '지금 주문이 많이 몰렸어요' : '지금 주문이 조금 밀려 있어요'}</strong>
            <p className="busy-text">
              조리까지 <b>약 {store.busy.minutes}분</b> 정도 걸릴 수 있어요.
              <br />
              그래도 주문하시겠어요?
            </p>
            <div className="busy-actions">
              <button className="btn btn-ghost" onClick={() => setBusyAsk(false)}>다음에 할게요</button>
              <button className="btn btn-accent" onClick={() => pay(busyLevel)}>
                기다릴게요, {isOnline ? '결제하기' : '주문하기'}
              </button>
            </div>
          </div>
        </div>
      )}

      {busy && (
        <div className="pay-overlay" role="alertdialog" aria-live="assertive">
          <div className="pay-overlay-box">
            {phase === 'paying' ? (
              <>
                <div className="pay-spinner" aria-hidden />
                <strong>{isOnline ? `${PAYMENT_LABEL[method]} 결제 중…` : '주문 접수 중…'}</strong>
                <span>잠시만 기다려 주세요</span>
              </>
            ) : (
              <>
                <div className="pay-check" aria-hidden>✓</div>
                <strong>결제 완료</strong>
                <span>{won(totalAmount)} · 테스트 결제</span>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
