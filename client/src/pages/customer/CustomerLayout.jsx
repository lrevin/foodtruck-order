import { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useCart } from '../../lib/useCart.js';
import { useStoreData } from '../../lib/useStoreData.js';

// 손님 화면 공통 틀: 위쪽 가게 이름 + 영업 상태 + 탭
//  메뉴·영업 정보, 장바구니, 안내 메시지를 아래 화면들(메뉴/결제/조회)에 나눠 줌
export default function CustomerLayout() {
  const storeData = useStoreData();
  const { store, menus, connected } = storeData;

  const [notice, setNotice] = useState('');
  const noticeTimer = useRef(null);
  const showNotice = useCallback((text) => {
    setNotice(text);
    clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(''), 4000);
  }, []);
  useEffect(() => () => clearTimeout(noticeTimer.current), []);

  const cart = useCart(menus, (names) =>
    showNotice(`품절되었거나 판매가 끝나서 장바구니에서 뺐어요: ${names.join(', ')}`)
  );

  return (
    <div className="c-app">
      <header className="c-header">
        <div className="c-header-top">
          <div className="c-brand">
            <span className="c-brand-icon" aria-hidden>🚚</span>
            <span className="c-brand-name">{store?.name || '푸드트럭'}</span>
          </div>
          {store && (
            <span className={`c-open-badge ${store.isOpen ? 'is-open' : 'is-closed'}`}>
              <span className="dot" />
              {store.isOpen ? '주문 가능' : '영업 준비 중'}
            </span>
          )}
        </div>
        <nav className="c-tabs">
          <NavLink to="/" end className={({ isActive }) => (isActive ? 'active' : '')}>
            메뉴 주문
          </NavLink>
          <NavLink to="/lookup" className={({ isActive }) => (isActive ? 'active' : '')}>
            주문 조회
          </NavLink>
        </nav>
      </header>

      {!connected && <div className="c-offline">인터넷 연결이 불안정해요. 메뉴 정보가 최신이 아닐 수 있어요.</div>}

      <main className="c-main">
        <Outlet context={{ ...storeData, cart, showNotice }} />
      </main>

      {notice && <div className="toast toast-warn" role="alert">{notice}</div>}
    </div>
  );
}
