import { useState } from 'react';
import { api } from '../../lib/api.js';

export default function AdminLogin({ onLogin }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!password || loading) return;
    setLoading(true);
    setError('');
    try {
      const { token } = await api('/admin/login', { method: 'POST', body: { password } });
      onLogin(token);
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  return (
    <div className="a-login">
      <form className="a-login-card" onSubmit={submit}>
        <div className="a-login-icon" aria-hidden>🚚</div>
        <h1>운영자 로그인</h1>
        <p>주문 관리 · 품절 설정 · 영업 결산</p>
        <label className="field">
          <span>비밀번호</span>
          <input
            type="password"
            autoFocus
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="server/.env 의 ADMIN_PASSWORD"
          />
        </label>
        {error && <p className="form-error">{error}</p>}
        <button className="btn btn-accent btn-lg btn-block" disabled={loading}>
          {loading ? '확인 중…' : '로그인'}
        </button>
      </form>
    </div>
  );
}
