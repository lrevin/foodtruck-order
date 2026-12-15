import { useState } from 'react';
import { won } from '../lib/format.js';
import MenuThumb from './MenuThumb.jsx';

// 운영자 - 메뉴 품절 ON/OFF (+ 이름·가격 수정)
export default function MenuPanel({ menus, busyIds, onToggleSoldOut, onSave }) {
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState({ name: '', price: '', description: '', emoji: '' });

  const startEdit = (m) => {
    setEditingId(m.id);
    setForm({ name: m.name, price: String(m.price), description: m.description, emoji: m.emoji });
  };

  const save = async (m) => {
    const ok = await onSave(m, {
      name: form.name,
      price: Number(form.price),
      description: form.description,
      emoji: form.emoji,
    });
    if (ok) setEditingId(null);
  };

  return (
    <section className="panel">
      <h2 className="panel-title">메뉴 · 품절 관리 <small>바꾸는 즉시 손님 화면에 반영</small></h2>
      <ul className="menu-admin-list">
        {menus.map((m) => {
          const busy = busyIds.has(`menu-${m.id}`);
          if (editingId === m.id) {
            return (
              <li key={m.id} className="menu-admin editing">
                <div className="menu-edit-grid">
                  <input className="input" value={form.emoji} maxLength={4} onChange={(e) => setForm({ ...form, emoji: e.target.value })} aria-label="이모지" />
                  <input className="input" value={form.name} maxLength={30} onChange={(e) => setForm({ ...form, name: e.target.value })} aria-label="메뉴 이름" />
                  <input className="input" value={form.price} inputMode="numeric" onChange={(e) => setForm({ ...form, price: e.target.value.replace(/[^0-9]/g, '') })} aria-label="가격" />
                </div>
                <input className="input" value={form.description} maxLength={100} placeholder="설명" onChange={(e) => setForm({ ...form, description: e.target.value })} />
                <div className="menu-edit-actions">
                  <button className="btn btn-ghost btn-sm" onClick={() => setEditingId(null)}>취소</button>
                  <button className="btn btn-dark btn-sm" disabled={busy} onClick={() => save(m)}>저장</button>
                </div>
              </li>
            );
          }
          return (
            <li key={m.id} className={`menu-admin ${m.isSoldOut ? 'is-soldout' : ''}`}>
              <MenuThumb menu={m} size="sm" />
              <div className="menu-admin-info">
                <strong>{m.name}</strong>
                <span>{won(m.price)}</span>
              </div>
              <button className="link-btn" onClick={() => startEdit(m)}>수정</button>
              <button
                className={`switch ${m.isSoldOut ? 'off' : 'on'}`}
                role="switch"
                aria-checked={!m.isSoldOut}
                disabled={busy}
                onClick={() => onToggleSoldOut(m)}
              >
                <span className="switch-knob" />
                <span className="switch-text">{m.isSoldOut ? '품절' : '판매 중'}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
