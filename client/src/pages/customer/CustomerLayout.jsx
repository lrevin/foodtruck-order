import { NavLink, Outlet } from 'react-router-dom';
import { useStoreData } from '../../lib/useStoreData.js';

// 손님 화면 공통 틀: 위쪽 가게 이름 + 영업 상태 + 탭
export default function CustomerLayout() {
  const storeData = useStoreData();
  const { store, connected } = storeData;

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

      {!connected && <div className="c-offline">연결이 잠시 끊겼어요. 다시 연결하는 중…</div>}

      <main className="c-main">
        <Outlet context={storeData} />
      </main>
    </div>
  );
}
