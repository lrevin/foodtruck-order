import { useEffect, useMemo, useState } from 'react';
import { won } from '../lib/format.js';
import MenuThumb from './MenuThumb.jsx';

// 운영자 - 트럭 앞에서 말로 받은 주문(현장 주문)을 입력하는 패널
export default function OnsiteOrderPanel({ menus, disabled, onSubmit }) {
  const [cart, setCart] = useState({});
  const [isPaid, setIsPaid] = useState(true);
  const [memo, setMemo] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // 품절된 메뉴는 입력 중인 장바구니에서도 빼기
  useEffect(() => {
    setCart((prev) => {
      const next = { ...prev };
      let changed = false;
      menus.forEach((m) => {
        if (m.isSoldOut && next[m.id]) {
          delete next[m.id];
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [menus]);

  const lines = useMemo(
    () => menus.filter((m) => cart[m.id] > 0).map((m) => ({ menu: m, quantity: cart[m.id] })),
    [menus, cart]
  );
  const total = lines.reduce((s, l) => s + l.menu.price * l.quantity, 0);

  const change = (id, diff) =>
    setCart((prev) => {
      const q = Math.min(20, Math.max(0, (prev[id] || 0) + diff));
      const next = { ...prev };
      if (q === 0) delete next[id];
      else next[id] = q;
      return next;
    });

  const submit = async () => {
    if (lines.length === 0 || submitting) return;
    setSubmitting(true);
    const ok = await onSubmit({
      items: lines.map((l) => ({ menuId: l.menu.id, quantity: l.quantity })),
      isPaid,
      memo,
    });
    setSubmitting(false);
    if (ok) {
      setCart({});
      setMemo('');
      setIsPaid(true);
    }
  };

  return (
    <section className="panel">
      <h2 className="panel-title">현장 주문 입력 <small>트럭 앞 구두 주문</small></h2>
      <div className="onsite-grid">
        {menus.map((m) => (
          <button
            key={m.id}
            className="onsite-menu"
            disabled={disabled || m.isSoldOut}
            onClick={() => change(m.id, 1)}
          >
            <MenuThumb menu={m} size="md" />
            <span className="onsite-name">{m.name}</span>
            <span className="onsite-price">{m.isSoldOut ? '품절' : won(m.price)}</span>
            {cart[m.id] > 0 && <span className="onsite-count">{cart[m.id]}</span>}
          </button>
        ))}
      </div>

      {lines.length > 0 && (
        <ul className="onsite-lines">
          {lines.map((l) => (
            <li key={l.menu.id}>
              <span>{l.menu.name}</span>
              <div className="stepper stepper-sm">
                <button onClick={() => change(l.menu.id, -1)}>−</button>
                <span>{l.quantity}</span>
                <button onClick={() => change(l.menu.id, 1)} disabled={l.quantity >= 20}>+</button>
              </div>
              <span className="onsite-sub">{won(l.menu.price * l.quantity)}</span>
            </li>
          ))}
        </ul>
      )}

      <input
        className="input"
        value={memo}
        maxLength={50}
        placeholder="요청사항 (선택)"
        onChange={(e) => setMemo(e.target.value)}
        disabled={disabled}
      />
      <label className="check">
        <input type="checkbox" checked={isPaid} onChange={(e) => setIsPaid(e.target.checked)} />
        <span>결제 받음 (현금/카드)</span>
      </label>
      <button
        className="btn btn-dark btn-lg btn-block"
        disabled={disabled || lines.length === 0 || submitting}
        onClick={submit}
      >
        {disabled ? '영업 시작 후 입력 가능' : submitting ? '등록 중…' : `현장 주문 등록 · ${won(total)}`}
      </button>
    </section>
  );
}
