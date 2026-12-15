// =====================================================
//  운영자 로그인 (비밀번호 → 12시간짜리 토큰 발급)
// =====================================================
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';

let cachedSecret = null;
function secret() {
  if (!cachedSecret) {
    cachedSecret = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
  }
  return cachedSecret;
}

function sha256(text) {
  return crypto.createHash('sha256').update(String(text)).digest();
}

export function checkPassword(password) {
  const expected = process.env.ADMIN_PASSWORD || '';
  if (!expected || typeof password !== 'string') return false;
  // 길이와 상관없이 같은 시간에 비교 (타이밍 공격 방지)
  return crypto.timingSafeEqual(sha256(password), sha256(expected));
}

export function signAdminToken() {
  return jwt.sign({ role: 'admin' }, secret(), { expiresIn: '12h' });
}

export function isValidAdminToken(token) {
  if (!token) return false;
  try {
    const payload = jwt.verify(token, secret());
    return payload.role === 'admin';
  } catch {
    return false;
  }
}

// Express 미들웨어: 운영자만 통과
export function requireAdmin(req, res, next) {
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!isValidAdminToken(token)) {
    return res.status(401).json({ message: '운영자 로그인이 필요해요. 다시 로그인해 주세요.' });
  }
  next();
}
