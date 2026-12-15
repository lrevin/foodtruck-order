import { useState } from 'react';
import { won } from '../lib/format.js';
import MenuThumb from './MenuThumb.jsx';

const EMPTY_FORM = { emoji: '🍽️', name: '', price: '', description: '' };

// 메뉴 입력 칸 (추가·수정 공통)
function MenuForm({ form, setForm, onCancel, onSubmit, submitLabel, busy }) {
  return (
    <div className="menu-form">
      <div className="menu-form-grid">
        <label className="mf-field mf-emoji">
          <span>이모지</span>
          <input className="input" value={form.emoji} maxLength={4} onChange={(e) => setForm({ ...form, emoji: e.target.value })} />
        </label>
        <label className="mf-field mf-name">
          <span>메뉴 이름</span>
          <input className="input" value={form.name} maxLength={30} placeholder="예) 아이스티" onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <label className="mf-field mf-price">
          <span>가격 (원)</span>
          <input className="input" value={form.price} inputMode="numeric" placeholder="3000" onChange={(e) => setForm({ ...form, price: e.target.value.replace(/[^0-9]/g, '') })} />
        </label>
        <label className="mf-field mf-desc">
          <span>설명 (선택)</span>
          <input className="input" value={form.description} maxLength={100} placeholder="손님 화면에 보이는 한 줄 설명" onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </label>
      </div>
      <div className="menu-form-actions">
        <button className="btn btn-ghost btn-sm" onClick={onCancel}>취소</button>
        <button className="btn btn-dark btn-sm" disabled={busy} onClick={onSubmit}>{submitLabel}</button>
      </div>
    </div>
  );
}

// 운영자 - 메뉴 관리 (품절 ON/OFF, 수정, 추가, 삭제)
export default function MenuPanel({ menus, busyIds, onToggleSoldOut, onSave, onCreate, onDelete }) {
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_FORM);
  const [adding, setAdding] = useState(false);
  const [addForm, setAddForm] = useState(EMPTY_FORM);

  const startEdit = (m) => {
    setAdding(false);
    setEditingId(m.id);
    setEditForm({ name: m.name, price: String(m.price), description: m.description, emoji: m.emoji });
  };

  const saveEdit = async (m) => {
    const ok = await onSave(m, { ...editForm, price: editForm.price === '' ? '' : Number(editForm.price) });
    if (ok) setEditingId(null);
  };

  const submitAdd = async () => {
    const ok = await onCreate({ ...addForm, price: addForm.price === '' ? '' : Number(addForm.price) });
    if (ok) {
      setAdding(false);
      setAddForm(EMPTY_FORM);
    }
  };

  const remove = (m) => {
    if (!window.confirm(`'${m.name}' 메뉴를 삭제할까요?\n손님 화면에서 바로 사라지고, 지난 매출 기록은 그대로 남아요.`)) return;
    onDelete(m);
  };

  return (
    <section className="panel menu-manage">
      <div className="menu-manage-head">
        <h2 className="panel-title">
          메뉴 목록 <small>품절·수정·삭제는 바꾸는 즉시 손님 화면에 반영돼요</small>
        </h2>
        {!adding && (
          <button
            className="btn btn-accent btn-sm"
            onClick={() => {
              setEditingId(null);
              setAdding(true);
            }}
          >
            + 메뉴 추가
          </button>
        )}
      </div>

      {adding && (
        <div className="menu-admin adding">
          <strong className="menu-form-title">새 메뉴</strong>
          <MenuForm
            form={addForm}
            setForm={setAddForm}
            onCancel={() => {
              setAdding(false);
              setAddForm(EMPTY_FORM);
            }}
            onSubmit={submitAdd}
            submitLabel="추가하기"
            busy={busyIds.has('menu-new')}
          />
        </div>
      )}

      <ul className="menu-admin-list">
        {menus.map((m) => {
          const busy = busyIds.has(`menu-${m.id}`);
          if (editingId === m.id) {
            return (
              <li key={m.id} className="menu-admin editing">
                <strong className="menu-form-title">{m.name} 수정</strong>
                <MenuForm
                  form={editForm}
                  setForm={setEditForm}
                  onCancel={() => setEditingId(null)}
                  onSubmit={() => saveEdit(m)}
                  submitLabel="저장"
                  busy={busy}
                />
              </li>
            );
          }
          return (
            <li key={m.id} className={`menu-admin ${m.isSoldOut ? 'is-soldout' : ''}`}>
              <MenuThumb menu={m} size="sm" />
              <div className="menu-admin-info">
                <strong>{m.name}</strong>
                <span>{won(m.price)}{m.description ? ` · ${m.description}` : ''}</span>
              </div>
              <button className="link-btn" onClick={() => startEdit(m)}>수정</button>
              <button className="link-btn link-danger" disabled={busy} onClick={() => remove(m)}>삭제</button>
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
