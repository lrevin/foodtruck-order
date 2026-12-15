import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import MenuThumb from '../../components/MenuThumb.jsx';
import { api } from '../../lib/api.js';
import { saveRecentOrder, won } from '../../lib/format.js';

// 손님 - 메뉴 고르고 주문하기
export default function MenuOrderPage() {
  const { store, menus, error, reload, reloadIfStale } = useOutletContext();
  const navigate = useNavigate();
  const [cart, setCart] = useState({}); // { menuId: 수량 }
  const [notice, setNotice] = useState('');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [memo, setMemo] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const noticeTimer = useRef(null);

  const isOpen = Boolean(store?.isOpen);

  const showNotice = (text) => {
    setNotice(text);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(''), 4000);
  };
  useEffect(() => () => clearTimeout(noticeTimer.current), []);

  // 운영자가 품절로 바꾸면 → 장바구니에서 즉시 빼고 안내
  useEffect(() => {
    const soldOutInCart = menus.filter((m) => m.isSoldOut && cart[m.id]);
    if (soldOutInCart.length > 0) {
      setCart((prev) => {
        const next = { ...prev };
        soldOutInCart.forEach((m) => delete next[m.id]);
        return next;
      });
      showNotice(`방금 품절되어 장바구니에서 뺐어요: ${soldOutInCart.map((m) => m.name).join(', ')}`);
    }
  }, [menus]); // eslint-disable-line react-hooks/exhaustive-deps

  const cartLines = useMemo(
    () =>
      menus
        .filter((m) => cart[m.id] > 0)
        .map((m) => ({ menu: m, quantity: cart[m.id], subtotal: m.price * cart[m.id] })),
    [menus, cart]
  );
  const totalQty = cartLines.reduce((s, l) => s + l.quantity, 0);
  const totalAmount = cartLines.reduce((s, l) => s + l.subtotal, 0);

  // 장바구니에 담긴 게 있을 때만, 화면이 켜져 있을 때 30초마다 품절·영업 상태 확인
  useEffect(() => {
    if (totalQty === 0) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') reloadIfStale(25000);
    }, 30000);
    return () => clearInterval(timer);
  }, [totalQty > 0, reloadIfStale]); // eslint-disable-line react-hooks/exhaustive-deps

  const openSheet = async () => {
    await reload(); // 주문 확인 직전에 최신 품절 상태로 맞추기
    setSheetOpen(true);
  };

  const changeQty = (menuId, diff) => {
    if (diff > 0) reloadIfStale(10000); // 담을 때 오래된 정보면 최신으로
    setCart((prev) => {
      const q = Math.min(20, Math.max(0, (prev[menuId] || 0) + diff));
      const next = { ...prev };
      if (q === 0) delete next[menuId];
      else next[menuId] = q;
      return next;
    });
  };

  const submitOrder = async () => {
    if (submitting || cartLines.length === 0) return;
    setSubmitting(true);
    try {
      const order = await api('/orders', {
        method: 'POST',
        body: {
          items: cartLines.map((l) => ({ menuId: l.menu.id, quantity: l.quantity })),
          memo,
        },
      });
      saveRecentOrder(order);
      setCart({});
      setMemo('');
      setSheetOpen(false);
      navigate(`/order/${order.code}?dayId=${order.businessDayId}&new=1`);
    } catch (e) {
      showNotice(e.message);
      if (e.status === 409) {
        setSheetOpen(false);
        reload();
      }
    } finally {
      setSubmitting(false);
    }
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
          const qty = cart[m.id] || 0;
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
                  <button className="btn btn-accent btn-sm" disabled={!isOpen} onClick={() => changeQty(m.id, 1)}>
                    담기
                  </button>
                ) : (
                  <div className="stepper">
                    <button aria-label="하나 빼기" onClick={() => changeQty(m.id, -1)}>−</button>
                    <span>{qty}</span>
                    <button aria-label="하나 더" disabled={qty >= 20} onClick={() => changeQty(m.id, 1)}>+</button>
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </section>

      <p className="c-hint">주문 후 트럭에서 <b>주문번호</b>를 말하고 결제해 주세요.</p>

      {notice && <div className="toast toast-warn" role="alert">{notice}</div>}

      {totalQty > 0 && (
        <div className="c-cartbar">
          <div className="c-cartbar-info">
            <span>{totalQty}개 담음</span>
            <strong>{won(totalAmount)}</strong>
          </div>
          <button className="btn btn-accent btn-lg" disabled={!isOpen} onClick={openSheet}>
            주문하기
          </button>
        </div>
      )}

      {sheetOpen && cartLines.length > 0 && (
        <div className="sheet-backdrop" onClick={() => !submitting && setSheetOpen(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
            <div className="sheet-handle" />
            <h2>주문 확인</h2>
            <ul className="sheet-lines">
              {cartLines.map((l) => (
                <li key={l.menu.id}>
                  <span className="sheet-line-name"><MenuThumb menu={l.menu} size="xs" />{l.menu.name} × {l.quantity}</span>
                  <span>{won(l.subtotal)}</span>
                </li>
              ))}
            </ul>
            <div className="sheet-total">
              <span>합계</span>
              <strong>{won(totalAmount)}</strong>
            </div>
            <label className="field">
              <span>요청사항 (선택)</span>
              <input
                value={memo}
                maxLength={50}
                placeholder="예) 소스 적게 주세요"
                onChange={(e) => setMemo(e.target.value)}
              />
            </label>
            <p className="sheet-note">💳 결제는 트럭에서 주문번호를 말씀하시고 해 주세요.</p>
            <div className="sheet-actions">
              <button className="btn btn-ghost" disabled={submitting} onClick={() => setSheetOpen(false)}>
                더 담기
              </button>
              <button className="btn btn-accent btn-lg" disabled={submitting} onClick={submitOrder}>
                {submitting ? '주문 중…' : `${won(totalAmount)} 주문 확정`}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
