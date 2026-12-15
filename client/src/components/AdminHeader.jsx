import { NavLink } from 'react-router-dom';

// 운영자 화면 위쪽 막대 (주문 관리 / 영업 결산 이동 + 오른쪽 버튼들)
export default function AdminHeader({ storeName, isOpen, children, onLogout }) {
  return (
    <header className="a-header">
      <div className="a-header-left">
        <span className="a-logo" aria-hidden>🚚</span>
        <div>
          <div className="a-store-name">{storeName || '푸드트럭'} <small>운영자</small></div>
          {isOpen !== undefined && (
            <span className={`a-open-state ${isOpen ? 'is-open' : 'is-closed'}`}>
              <span className="dot" /> {isOpen ? '영업 중 · 주문 받는 중' : '영업 종료 · 주문 막힘'}
            </span>
          )}
        </div>
        <nav className="a-nav">
          <NavLink to="/admin" end>주문 관리</NavLink>
          <NavLink to="/admin/sales">영업 결산</NavLink>
          <NavLink to="/admin/menus">메뉴 관리</NavLink>
        </nav>
      </div>
      <div className="a-header-right">
        {children}
        <button className="btn btn-ghost-light btn-sm" onClick={onLogout}>로그아웃</button>
      </div>
    </header>
  );
}
