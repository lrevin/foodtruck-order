import { useEffect, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import MenuThumb from '../../components/MenuThumb.jsx';
import { won } from '../../lib/format.js';

// 손님 - 메뉴 고르기 → "주문하기" 누르면 결제 화면(/checkout)으로
export default function MenuOrderPage() {
  const { store, menus, error, reload, reloadIfStale, cart } = useOutletContext();
  const navigate = useNavigate();
  const [moving, setMoving] = useState(false);

  // 처음 들어온 손님에게 "현장 주문 우선" 안내 (확인하면 그날은 다시 안 띄움)
  const todayKey = `foodtruck_onboarding_${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' })}`;
  const [showGuide, setShowGuide] = useState(() => {
    try {
      return localStorage.getItem(todayKey) !== '1';
    } catch {
      return true;
    }
  });
  const closeGuide = () => {
    setShowGuide(false);
    try {
      localStorage.setItem(todayKey, '1');
    } catch {
      // 무시
    }
  };

  const isOpen = Boolean(store?.isOpen);
  const ordersFull = Boolean(store?.orderLimit?.full); // 주문이 너무 많이 쌓여 잠시 마감
  const { items, totalQty, totalAmount, changeQty } = cart;

  // 장바구니에 담긴 게 있을 때만, 화면이 켜져 있을 때 30초마다 품절·영업 상태 확인
  useEffect(() => {
    if (totalQty === 0) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') reloadIfStale(25000);
    }, 30000);
    return () => clearInterval(timer);
  }, [totalQty > 0, reloadIfStale]); // eslint-disable-line react-hooks/exhaustive-deps

  // 주문이 마감된 동안에는 20초마다 다시 열렸는지 확인
  useEffect(() => {
    if (!ordersFull) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') reloadIfStale(15000);
    }, 20000);
    return () => clearInterval(timer);
  }, [ordersFull, reloadIfStale]);

  const add = (menuId, diff) => {
    if (diff > 0) reloadIfStale(10000); // 담을 때 오래된 정보면 최신으로
    changeQty(menuId, diff);
  };

  const goCheckout = async () => {
    setMoving(true);
    await reload(); // 결제 화면으로 가기 직전에 최신 품절 상태로 맞추기
    setMoving(false);
    navigate('/checkout');
  };

  if (error && menus.length === 0) {
    return (
      <div className="c-empty">
        <p>{error}</p>
        <button className="btn btn-dark" onClick={reload}>다시 시도</button>
      </div>
    );
  }
  if (!store) return <div className="c-empty">메뉴를 불러오는 중…</div>;

  return (
    <>
      {showGuide && isOpen && (
        <div className="pay-overlay" role="dialog" aria-modal="true" aria-labelledby="guide-title">
          <div className="pay-overlay-box guide-box">
            <div className="busy-icon" aria-hidden>🚚</div>
            <strong id="guide-title">주문 전에 꼭 확인해 주세요</strong>
            <ul className="guide-list">
              <li><b>트럭 앞 현장 주문을 먼저</b> 조리해요.</li>
              <li>그래서 <b>모바일 주문은 더 기다릴 수 있어요.</b></li>
              <li>준비가 끝나면 주문 상태 화면에서 알려 드려요. 주문번호를 기억해 주세요.</li>
            </ul>
            <button className="btn btn-accent btn-lg btn-block" onClick={closeGuide}>확인했어요</button>
          </div>
        </div>
      )}

      {isOpen && ordersFull && (
        <div className="c-full-banner" role="status">
          <strong>⏳ 지금은 잠시 주문을 받지 않아요</strong>
          <span>주문이 많이 밀려 있어요. 조금만 기다리면 자동으로 다시 열려요. (트럭에서 직접 주문은 가능해요)</span>
        </div>
      )}

      {!isOpen && (
        <div className="c-closed-banner">
          <strong>지금은 영업 준비 중이에요</strong>
          <span>영업이 시작되면 이 화면에서 바로 주문할 수 있어요.</span>
        </div>
      )}

      <section className="c-menu-list">
        {menus.map((m) => {
          const qty = items[m.id] || 0;
          return (
            <article key={m.id} className={`c-menu ${m.isSoldOut ? 'is-soldout' : ''}`}>
              <MenuThumb menu={m} size="lg" />
              <div className="c-menu-body">
                <h3>{m.name}</h3>
                {m.description && <p>{m.description}</p>}
                <strong className="c-menu-price">{won(m.price)}</strong>
              </div>
              <div className="c-menu-action">
                {m.isSoldOut ? (
                  <span className="c-soldout-tag">품절</span>
                ) : qty === 0 ? (
                  <button className="btn btn-accent btn-sm" disabled={!isOpen} onClick={() => add(m.id, 1)}>
                    담기
                  </button>
                ) : (
                  <div className="stepper">
                    <button aria-label="하나 빼기" onClick={() => add(m.id, -1)}>−</button>
                    <span>{qty}</span>
                    <button aria-label="하나 더" disabled={qty >= 20} onClick={() => add(m.id, 1)}>+</button>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </section>

      <p className="c-hint">
        {store.mockPayment
          ? '카드·간편결제로 미리 결제하거나, 트럭에서 결제할 수 있어요.'
          : <>주문 후 트럭에서 <b>주문번호</b>를 말하고 결제해 주세요.</>}
      </p>

      {totalQty > 0 && (
        <div className="c-cartbar">
          <div className="c-cartbar-info">
            <span>{totalQty}개 담음</span>
            <strong>{won(totalAmount)}</strong>
          </div>
          <button className="btn btn-accent btn-lg" disabled={!isOpen || ordersFull || moving} onClick={goCheckout}>
            {moving ? '확인 중…' : ordersFull ? '잠시 주문 마감' : '주문하기'}
          </button>
        </div>
      )}
    </>
  );
}
