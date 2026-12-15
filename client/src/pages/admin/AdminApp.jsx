import { useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { getToken, setToken } from '../../lib/api.js';
import AdminLogin from './AdminLogin.jsx';
import AdminDashboard from './AdminDashboard.jsx';
import SalesReportPage from './SalesReportPage.jsx';
import MenuManagePage from './MenuManagePage.jsx';

// 운영자 화면 묶음: 로그인 안 했으면 로그인 화면부터
export default function AdminApp() {
  const [token, setTokenState] = useState(getToken());

  useEffect(() => {
    document.title = '운영자 | 푸드트럭';
    const onLogout = () => setTokenState('');
    window.addEventListener('admin-logout', onLogout);
    return () => window.removeEventListener('admin-logout', onLogout);
  }, []);

  const login = (t) => {
    setToken(t);
    setTokenState(t);
  };
  const logout = () => {
    setToken('');
    setTokenState('');
  };

  if (!token) return <AdminLogin onLogin={login} />;

  return (
    <Routes>
      <Route index element={<AdminDashboard token={token} onLogout={logout} />} />
      <Route path="sales" element={<SalesReportPage onLogout={logout} />} />
      <Route path="menus" element={<MenuManagePage onLogout={logout} />} />
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  );
}
