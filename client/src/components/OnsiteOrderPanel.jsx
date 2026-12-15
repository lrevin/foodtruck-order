import { useEffect, useMemo, useState } from 'react';
import { COUNTER_PAYMENTS, PAYMENT_LABEL, won } from '../lib/format.js';
import MenuThumb from './MenuThumb.jsx';

// '현금으로' / '카드로' 처럼 받침에 맞는 조사 붙이기
function withEuro(word) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  const hasBatchim = code >= 0 && code <= 11171 && code % 28 !== 0 && code % 28 !== 8; // ㄹ받침은 '로'
  return `${word}${hasBatchim ? '으로' : '로'}`;
}

// 운영자 - 트럭 앞에서 말로 받은 주문(현장 주문)을 입력하는 패널
//  결제 수단: 현금 / 카드 / 계좌이체 / 기타 중 하나를 고르면 '결제 완료'로 등록
//            아래 '아직 안 받음'을 누르면 '미결제(나중에 결제)'로 등록
export default function OnsiteOrderPanel({ menus, disabled, onSubmit, warning = '' }) {
  const [cart, setCart] = useState({});
  const [payMethod, setPayMethod] = useState('CASH');
  const [memo, setMemo] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // 품절된 메뉴는 입력 중인 장바구니에서도 빼기
  useEffect(() => {
    setCart((prev) => {
      const next = { ...prev };
      let changed = false;
      Object.keys(next).forEach((id) => {
        const menu = menus.find((m) => m.id === Number(id));
        if (!menu || menu.isSoldOut) {
          delete next[id];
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
      paymentMethod: payMethod, // null 이면 미결제
      memo,
    });
    setSubmitting(false);
    if (ok) {
      setCart({});
      setMemo('');
      setPayMethod('CASH');
    }
  };

  const submitLabel = () => {
    if (disabled) return '영업 시작 후 입력 가능';
    if (submitting) return '등록 중…';
    return `현장 주문 등록 · ${won(total)}${payMethod ? ` · ${PAYMENT_LABEL[payMethod]}` : ' · 미결제'}`;
  };

  return (
    <section className="panel">
      <h2 className="panel-title">현장 주문 입력 <small>트럭 앞 구두 주문</small></h2>
      {warning && <p className="onsite-warning">⚠️ {warning}</p>}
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

      <div className="paymethod">
        <span className="paymethod-label">결제 수단</span>
        <div className="paymethod-grid" role="radiogroup" aria-label="결제 수단">
          {COUNTER_PAYMENTS.map((p) => (
            <button
              key={p.key}
              type="button"
              role="radio"
              aria-checked={payMethod === p.key}
              className={`paymethod-btn ${payMethod === p.key ? 'selected' : ''}`}
              disabled={disabled}
              onClick={() => setPayMethod(p.key)}
            >
              <span aria-hidden>{p.icon}</span>
              {p.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className={`paymethod-later ${payMethod ? '' : 'selected'}`}
          aria-pressed={!payMethod}
          disabled={disabled}
          onClick={() => setPayMethod(null)}
        >
          아직 안 받음 (미결제)
        </button>
        <small className={`paymethod-hint ${payMethod ? '' : 'unpaid'}`}>
          {payMethod
            ? `${withEuro(PAYMENT_LABEL[payMethod])} 받은 걸로 '결제 완료' 등록돼요.`
            : '미결제로 등록돼요. 돈을 받으면 주문 카드에서 결제 확인을 눌러 주세요.'}
        </small>
      </div>

      <button
        className="btn btn-dark btn-lg btn-block"
        disabled={disabled || lines.length === 0 || submitting}
        onClick={submit}
      >
        {submitLabel()}
      </button>
    </section>
  );
}
