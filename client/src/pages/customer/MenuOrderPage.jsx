import { useEffect, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import MenuThumb from '../../components/MenuThumb.jsx';
import { won } from '../../lib/format.js';

// 손님 - 메뉴 고르기 → "주문하기" 누르면 결제 화면(/checkout)으로
export default function MenuOrderPage() {
  const { store, menus, error, reload, reloadIfStale, cart } = useOutletContext();
  const navigate = useNavigate();
  const [moving, setMoving] = useState(false);

  const isOpen = Boolean(store?.isOpen);
  const { items, totalQty, totalAmount, changeQty } = cart;

  // 장바구니에 담긴 게 있을 때만, 화면이 켜져 있을 때 30초마다 품절·영업 상태 확인
  useEffect(() => {
    if (totalQty === 0) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') reloadIfStale(25000);
    }, 30000);
    return () => clearInterval(timer);
  }, [totalQty > 0, reloadIfStale]); // eslint-disable-line react-hooks/exhaustive-deps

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
          <button className="btn btn-accent btn-lg" disabled={!isOpen || moving} onClick={goCheckout}>
            {moving ? '확인 중…' : '주문하기'}
          </button>
        </div>
      )}
    </>
  );
}
