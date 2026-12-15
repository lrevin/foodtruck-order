import { useCallback, useEffect, useRef, useState } from 'react';
import AdminHeader from '../../components/AdminHeader.jsx';
import MenuPanel from '../../components/MenuPanel.jsx';
import { api } from '../../lib/api.js';

// 운영자 - 메뉴 관리 화면 (품절 ON/OFF, 이름·가격 수정, 메뉴 추가, 메뉴 삭제)
export default function MenuManagePage({ onLogout }) {
  const [store, setStore] = useState(null);
  const [menus, setMenus] = useState([]);
  const [busyIds, setBusyIds] = useState(() => new Set());
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  const showToast = useCallback((text, type = 'info') => {
    setToast({ text, type });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => {
    Promise.all([api('/store'), api('/menus')])
      .then(([s, m]) => {
        setStore(s);
        setMenus(m);
      })
      .catch((e) => showToast(e.message, 'error'));
    return () => clearTimeout(toastTimer.current);
  }, [showToast]);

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

  const toggleSoldOut = (menu) =>
    withBusy(`menu-${menu.id}`, async () => {
      setMenus(await api(`/admin/menus/${menu.id}`, { method: 'PATCH', admin: true, body: { isSoldOut: !menu.isSoldOut } }));
      showToast(`${menu.name} → ${menu.isSoldOut ? '판매 중' : '품절'}`);
      return true;
    });

  const saveMenu = (menu, patch) =>
    withBusy(`menu-${menu.id}`, async () => {
      setMenus(await api(`/admin/menus/${menu.id}`, { method: 'PATCH', admin: true, body: patch }));
      showToast('메뉴를 수정했어요.');
      return true;
    });

  const createMenu = (input) =>
    withBusy('menu-new', async () => {
      setMenus(await api('/admin/menus', { method: 'POST', admin: true, body: input }));
      showToast(`'${input.name}' 메뉴를 추가했어요.`);
      return true;
    });

  const deleteMenu = (menu) =>
    withBusy(`menu-${menu.id}`, async () => {
      setMenus(await api(`/admin/menus/${menu.id}`, { method: 'DELETE', admin: true }));
      showToast(`'${menu.name}' 메뉴를 삭제했어요.`);
      return true;
    });

  return (
    <div className="a-app">
      <AdminHeader storeName={store?.name} isOpen={store ? store.isOpen : undefined} onLogout={onLogout} />
      <div className="m-page">
        <div className="s-top">
          <div>
            <h1>메뉴 관리</h1>
            <p className="s-sub">메뉴 {menus.length}개 · 메뉴를 추가하거나 수정할 때 사진을 올릴 수 있어요</p>
          </div>
        </div>
        <MenuPanel
          menus={menus}
          busyIds={busyIds}
          onToggleSoldOut={toggleSoldOut}
          onSave={saveMenu}
          onCreate={createMenu}
          onDelete={deleteMenu}
        />
      </div>
      {toast && <div className={`toast toast-${toast.type}`} role="status">{toast.text}</div>}
    </div>
  );
}
