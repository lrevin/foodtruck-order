// =====================================================
//  서버 시작 파일
//   - /api/*        : REST API
//   - /socket.io/*  : 실시간 알림
//   - 그 외         : 빌드된 React 화면 (client/dist)
// =====================================================
import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { initDb } from './db.js';
import { HttpError } from './errors.js';
import { setupRealtime } from './realtime.js';
import { createRouter } from './routes.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4000);

if (!process.env.ADMIN_PASSWORD) {
  console.error('[설정 오류] server/.env 파일에 ADMIN_PASSWORD 를 적어 주세요.');
  process.exit(1);
}
if (!process.env.JWT_SECRET) {
  console.warn('[주의] JWT_SECRET 이 비어 있어요. 서버를 다시 켜면 운영자가 다시 로그인해야 해요.');
}

try {
  await initDb();
} catch (err) {
  console.error('[DB 연결 실패]', err.message);
  console.error(' → server/.env 의 DB_HOST / DB_USER / DB_PASSWORD 와 RDS 보안 그룹(3306 포트)을 확인해 주세요.');
  process.exit(1);
}

const app = express();
app.disable('x-powered-by');
// 메뉴 사진은 요청이 커서(최대 약 2MB) 메뉴 관리 주소만 크게 허용, 나머지는 작게
app.use('/api/admin/menus', express.json({ limit: '3mb' }));
app.use(express.json({ limit: '50kb' }));

app.use('/api', createRouter());

// React 빌드 결과물 제공 (client 폴더에서 npm run build 하면 생김)
const distDir = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, { index: false, maxAge: '1h' }));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
      return next();
    }
    res.set('Cache-Control', 'no-cache');
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  console.warn('[주의] client/dist 가 없어요. client 폴더에서 "npm run build" 를 먼저 해 주세요.');
}

// 에러 처리 (화면에는 한국어 메시지만, 자세한 내용은 서버 로그에)
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ message: err.message, ...err.extra });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ message: '사진이 너무 커요. 다른 사진을 골라 주세요.' });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: '요청 형식이 올바르지 않아요.' });
  }
  console.error('[서버 오류]', err);
  res.status(500).json({ message: '서버에 문제가 생겼어요. 잠시 후 다시 시도해 주세요.' });
});

const server = http.createServer(app);
setupRealtime(server);

server.listen(PORT, () => {
  console.log(`[서버 실행] http://localhost:${PORT}  (운영자 화면: /admin)`);
});

// pm2 재시작 / 종료 시 깔끔하게 닫기
const shutdown = () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 3000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
