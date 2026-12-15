// =====================================================
//  DB 연결 (AWS RDS MySQL)
//  - 서버가 켜질 때 DB / 테이블이 없으면 자동으로 만들고
//  - 메뉴가 하나도 없으면 기본 메뉴 4개를 넣어 줍니다.
// =====================================================
import fs from 'node:fs/promises';
import mysql from 'mysql2/promise';

export let pool = null;

// 처음 설치할 때 들어가는 기본 메뉴 4종 (운영자 화면에서 이름/가격 수정 가능)
const DEFAULT_MENUS = [
//  imageUrl : client/public/menu 폴더 안의 사진 (정사각형 480x480)
  { name: '치즈 핫도그', price: 4500, description: '사장님이 미쳤어요\ 치즈가 이만큼이나!', emoji: '🌭', imageUrl: '/menu/hotdog.jpg' },
  { name: '회오리 감자', price: 4000, description: '강원도 햇감자에 치즈 시즈닝은 사기다..', emoji: '🥔', imageUrl: '/menu/potato.jpg' },
  { name: '닭꼬치', price: 5000, description: '숯불향 가득 달콤 짭짤 양념', emoji: '🍢', imageUrl: '/menu/skewer.jpg' },
  { name: '레몬에이드', price: 3500, description: '사장님의 수제 레몬에이드', emoji: '🍋', imageUrl: '/menu/lemonade.jpg' },
];

function connectionConfig() {
  const config = {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    charset: 'utf8mb4',
    timezone: 'Z', // DB에는 UTC로 저장, 화면에서 한국 시간으로 바꿔서 보여줌
    connectTimeout: 10000,
  };
  if (String(process.env.DB_SSL).toLowerCase() === 'true') {
    // mysql2에 들어있는 AWS RDS 공식 인증서 묶음으로 암호화 + 인증서 검증
    config.ssl = 'Amazon RDS';
  }
  return config;
}

function databaseName() {
  const name = process.env.DB_NAME || 'foodtruck';
  if (!/^[A-Za-z0-9_]+$/.test(name)) {
    throw new Error('DB_NAME 에는 영문, 숫자, _ 만 쓸 수 있어요.');
  }
  return name;
}

export async function initDb() {
  const dbName = databaseName();

  // 1) 데이터베이스가 없으면 만들기
  const conn = await mysql.createConnection(connectionConfig());
  await conn.query(
    `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await conn.end();

  // 2) 커넥션 풀 만들기
  pool = mysql.createPool({
    ...connectionConfig(),
    database: dbName,
    waitForConnections: true,
    connectionLimit: 10,
  });

  // 3) 테이블 만들기 (sql/schema.sql)
  const schemaPath = new URL('../sql/schema.sql', import.meta.url);
  const schema = await fs.readFile(schemaPath, 'utf8');
  const statements = schema
    .split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const sql of statements) {
    await pool.query(sql);
  }

  // 4) 메뉴가 비어 있으면 기본 메뉴 넣기
  const [[{ cnt }]] = await pool.query('SELECT COUNT(*) AS cnt FROM menus');
  if (Number(cnt) === 0) {
    await pool.query(
      'INSERT INTO menus (name, price, description, emoji, image_url, sort_order) VALUES ?',
      [DEFAULT_MENUS.map((m, i) => [m.name, m.price, m.description, m.emoji, m.imageUrl, i + 1])]
    );
    console.log('[DB] 기본 메뉴 4개를 등록했어요.');
  }

  // 5) 예전 버전으로 만든 DB라면 새로 생긴 칸을 자동으로 추가 (데이터는 그대로 유지)
  const ensureColumn = async (table, column, ddl) => {
    const [cols] = await pool.query(
      `SELECT COUNT(*) AS cnt FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
      [dbName, table, column]
    );
    if (Number(cols[0].cnt) === 0) {
      await pool.query(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
      console.log(`[DB] ${table}.${column} 칸을 추가했어요.`);
      return true;
    }
    return false;
  };
  const addedImageColumn = await ensureColumn('menus', 'image_url', "image_url VARCHAR(200) NOT NULL DEFAULT '' AFTER emoji");
  await ensureColumn('menus', 'is_deleted', 'is_deleted TINYINT(1) NOT NULL DEFAULT 0 AFTER is_sold_out');
  await ensureColumn('orders', 'payment_method', "payment_method VARCHAR(20) NOT NULL DEFAULT '' AFTER is_paid");
  await ensureColumn('orders', 'refunded_at', 'refunded_at DATETIME(3) NULL AFTER payment_method');
  await ensureColumn('orders', 'customer_token', "customer_token VARCHAR(64) NOT NULL DEFAULT '' AFTER refunded_at");

  // 영수증 내역(시간순 조회)을 빠르게 하는 색인
  const [idx] = await pool.query(
    `SELECT COUNT(*) AS cnt FROM information_schema.STATISTICS
      WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'orders' AND INDEX_NAME = 'idx_orders_created'`,
    [dbName]
  );
  if (Number(idx[0].cnt) === 0) {
    await pool.query('CREATE INDEX idx_orders_created ON orders (created_at)');
  }

  // 사진 칸을 방금 새로 만든 경우에만, 기본 메뉴에 기본 사진 넣기
  //  (운영자가 '사진 빼기'를 한 메뉴에 서버를 다시 켤 때마다 사진이 되살아나지 않도록)
  if (addedImageColumn) {
    for (const m of DEFAULT_MENUS) {
      await pool.query("UPDATE menus SET image_url = ? WHERE name = ? AND image_url = ''", [m.imageUrl, m.name]);
    }
  }

  console.log(`[DB] 연결 완료: ${process.env.DB_HOST || '127.0.0.1'} / ${dbName}`);
}

// 트랜잭션 도우미: fn 안에서 에러가 나면 자동으로 되돌림(rollback)
export async function withTransaction(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    try {
      await conn.rollback();
    } catch {
      // 롤백 실패는 무시 (원래 에러를 그대로 전달)
    }
    throw err;
  } finally {
    conn.release();
  }
}
