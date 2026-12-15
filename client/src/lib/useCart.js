import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

// =====================================================
//  손님 장바구니 (메뉴 화면 ↔ 결제 화면이 같이 씀)
//   - 새로고침해도 남아 있도록 브라우저 세션 저장소에 보관 (탭을 닫으면 사라짐)
//   - 품절되거나 삭제된 메뉴는 자동으로 빠짐
// =====================================================
const CART_KEY = 'foodtruck_cart';

function loadSaved() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(CART_KEY) || '{}');
    return {
      items: saved.items && typeof saved.items === 'object' ? saved.items : {},
      memo: typeof saved.memo === 'string' ? saved.memo : '',
    };
  } catch {
    return { items: {}, memo: '' };
  }
}

export function useCart(menus, onRemoved) {
  const [items, setItems] = useState(() => loadSaved().items); // { menuId: 수량 }
  const [memo, setMemo] = useState(() => loadSaved().memo);
  const knownNames = useRef(new Map()); // 메뉴가 삭제돼도 안내 문구에 이름을 쓰려고 기억해 둠

  useEffect(() => {
    try {
      sessionStorage.setItem(CART_KEY, JSON.stringify({ items, memo }));
    } catch {
      // 저장 못 해도 장바구니는 화면에서 그대로 동작
    }
  }, [items, memo]);

  // 품절됐거나 메뉴판에서 사라진 메뉴 빼기 (메뉴 목록을 불러온 뒤에만)
  useEffect(() => {
    if (menus.length === 0) return;
    const byId = new Map(menus.map((m) => [m.id, m]));
    menus.forEach((m) => knownNames.current.set(m.id, m.name));
    const removed = [];
    const next = {};
    for (const [id, qty] of Object.entries(items)) {
      const menu = byId.get(Number(id));
      if (!menu || menu.isSoldOut) removed.push(knownNames.current.get(Number(id)) || '판매가 끝난 메뉴');
      else next[id] = qty;
    }
    if (removed.length > 0) {
      setItems(next);
      onRemoved?.(removed);
    }
  }, [menus]); // eslint-disable-line react-hooks/exhaustive-deps

  const changeQty = useCallback((menuId, diff) => {
    setItems((prev) => {
      const q = Math.min(20, Math.max(0, (prev[menuId] || 0) + diff));
      const next = { ...prev };
      if (q === 0) delete next[menuId];
      else next[menuId] = q;
      return next;
    });
  }, []);

  const clear = useCallback(() => {
    setItems({});
    setMemo('');
  }, []);

  const lines = useMemo(
    () =>
      menus
        .filter((m) => items[m.id] > 0)
        .map((m) => ({ menu: m, quantity: items[m.id], subtotal: m.price * items[m.id] })),
    [menus, items]
  );
  const totalQty = lines.reduce((s, l) => s + l.quantity, 0);
  const totalAmount = lines.reduce((s, l) => s + l.subtotal, 0);

  return { items, lines, totalQty, totalAmount, memo, setMemo, changeQty, clear };
}
