import { Navigate, Route, Routes } from 'react-router-dom';
import CustomerLayout from './pages/customer/CustomerLayout.jsx';
import MenuOrderPage from './pages/customer/MenuOrderPage.jsx';
import CheckoutPage from './pages/customer/CheckoutPage.jsx';
import LookupPage from './pages/customer/LookupPage.jsx';
import OrderStatusPage from './pages/customer/OrderStatusPage.jsx';
import AdminApp from './pages/admin/AdminApp.jsx';

// 화면 주소
//   /              손님 - 메뉴 주문
//   /checkout      손님 - 결제 (테스트 결제)
//   /lookup        손님 - 주문번호로 조회
//   /order/:code   손님 - 내 주문 상태 (실시간)
//   /admin         운영자 - 주문 관리
//   /admin/sales   운영자 - 영업 결산 (매출)
//   /admin/menus   운영자 - 메뉴 관리 (품절·수정·추가·삭제)
export default function App() {
  return (
    <Routes>
      <Route element={<CustomerLayout />}>
        <Route index element={<MenuOrderPage />} />
        <Route path="checkout" element={<CheckoutPage />} />
        <Route path="lookup" element={<LookupPage />} />
        <Route path="order/:code" element={<OrderStatusPage />} />
      </Route>
      <Route path="admin/*" element={<AdminApp />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
