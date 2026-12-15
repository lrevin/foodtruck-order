import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { loadRecentOrders, timeText, won } from '../../lib/format.js';

// 손님 - 주문번호 입력해서 내 주문 찾기
export default function LookupPage() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const recent = loadRecentOrders();

  const submit = (e) => {
    e.preventDefault();
    const value = code.trim().toUpperCase().replace(/\s+/g, '');
    if (!/^([MT]-?)?\d{1,6}$/.test(value)) {
      setError('주문번호를 확인해 주세요. 예) M-012 또는 12');
      return;
    }
    navigate(`/order/${encodeURIComponent(value)}`);
  };

  return (
    <div className="c-lookup">
      <form className="c-lookup-card" onSubmit={submit}>
        <h2>내 주문 확인하기</h2>
        <p>주문할 때 받은 번호를 입력하면 지금 어떤 상태인지 알려 드려요.</p>
        <input
          className="c-lookup-input"
          value={code}
          inputMode="text"
          autoCapitalize="characters"
          placeholder="M-012"
          onChange={(e) => {
            setCode(e.target.value);
            setError('');
          }}
        />
        {error && <p className="form-error">{error}</p>}
        <button className="btn btn-accent btn-lg btn-block" type="submit">조회하기</button>
      </form>

      {recent.length > 0 && (
        <section className="c-recent">
          <h3>이 폰에서 한 주문</h3>
          <ul>
            {recent.map((o) => (
              <li key={`${o.dayId}-${o.code}`}>
                <Link to={`/order/${o.code}?dayId=${o.dayId}`}>
                  <span className="code-chip code-MOBILE">{o.code}</span>
                  <span className="c-recent-meta">
                    {o.createdAt ? timeText(o.createdAt) : ''} · {won(o.totalAmount)}
                  </span>
                  <span aria-hidden>›</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
