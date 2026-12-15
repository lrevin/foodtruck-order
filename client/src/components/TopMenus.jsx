import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { shortDateText, won } from '../lib/format.js';
import MenuThumb from './MenuThumb.jsx';

// 운영자 - 최근 7일 인기 메뉴 순위 (판매 수량이 많은 순서)
export default function TopMenus() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    api('/admin/top-menus', { admin: true })
      .then((d) => {
        setData(d);
        setError('');
      })
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const items = data?.items || [];
  const maxQty = Math.max(1, ...items.map((i) => i.quantity));
  const range = data
    ? `${shortDateText(`${data.range.oldest}T12:00:00+09:00`)} ~ ${shortDateText(`${data.range.today}T12:00:00+09:00`)}`
    : '';

  return (
    <aside className="top-menus">
      <div className="top-head">
        <div>
          <h2>최근 7일 인기 메뉴</h2>
          <span>{range} · 판매 수량 순 · 취소·환불 제외</span>
        </div>
        <button className="link-btn no-print" onClick={load}>새로고침</button>
      </div>

      {error && <p className="form-error">{error}</p>}
      {data && items.length === 0 && <p className="top-empty">최근 7일 동안 팔린 메뉴가 없어요.</p>}

      <ol className="top-list">
        {items.map((m) => (
          <li key={m.menuId} className={`top-item rank-${m.rank}`}>
            <span className="top-rank">{m.rank}</span>
            <MenuThumb menu={m} size="sm" />
            <div className="top-info">
              <div className="top-name">
                <strong>{m.name}</strong>
                {m.isDeleted && <small className="s-deleted">삭제된 메뉴</small>}
              </div>
              <div className="top-bar">
                <div className="top-bar-fill" style={{ width: `${(m.quantity / maxQty) * 100}%` }} />
              </div>
              <span className="top-sub">{won(m.amount)} · 주문 {m.orders}건</span>
            </div>
            <strong className="top-qty">{m.quantity.toLocaleString('ko-KR')}개</strong>
          </li>
        ))}
      </ol>
    </aside>
  );
}
