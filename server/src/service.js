// =====================================================
//  핵심 로직: 영업일 / 메뉴(품절) / 주문 / 매출 집계
// =====================================================
import crypto from 'node:crypto';
import { pool, withTransaction } from './db.js';
import { HttpError } from './errors.js';

// ---------- 공통 ----------
export const STATUSES = ['RECEIVED', 'COOKING', 'READY', 'PICKED_UP', 'CANCELLED'];
const STATUS_LABEL = {
  RECEIVED: '접수됨',
  COOKING: '조리 중',
  READY: '준비 완료',
  PICKED_UP: '수령 완료',
  CANCELLED: '취소됨',
};

// 어떤 상태에서 어떤 상태로 바꿀 수 있는지 (실수했을 때 되돌리기 포함)
const TRANSITIONS = {
  RECEIVED: ['COOKING', 'READY', 'CANCELLED'],
  COOKING: ['RECEIVED', 'READY', 'CANCELLED'],
  READY: ['COOKING', 'PICKED_UP', 'CANCELLED'],
  PICKED_UP: ['READY'],
  CANCELLED: ['RECEIVED'],
};

// 결제 수단
//  모바일: CARD / KAKAOPAY / TOSSPAY / NAVERPAY = 온라인 결제(지금은 테스트 결제, 바로 승인)
//          ONSITE = 주문만 하고 트럭에서 결제
//  트럭에서 직접 받은 결제: CASH(현금) / COUNTER_CARD(카드) / TRANSFER(계좌이체) / ETC(기타)
//          (예전 버전에서 '결제 받음'으로 입력한 현장 주문은 COUNTER 로 남아 있음)
export const ONLINE_PAYMENT_METHODS = ['CARD', 'KAKAOPAY', 'TOSSPAY', 'NAVERPAY'];
export const COUNTER_PAYMENT_METHODS = ['CASH', 'COUNTER_CARD', 'TRANSFER', 'ETC'];
const MOBILE_PAYMENT_METHODS = [...ONLINE_PAYMENT_METHODS, 'ONSITE'];

// 테스트 결제 사용 여부 (server/.env 에 MOCK_PAYMENT=false 를 넣으면 온라인 결제 버튼이 사라지고 현장 결제만 남음)
export function isMockPaymentEnabled() {
  return String(process.env.MOCK_PAYMENT ?? 'true').toLowerCase() !== 'false';
}

// 주문 번호 앞글자: 모바일 = M, 현장(트럭 앞 구두 주문) = T
// 번호 자체는 모바일/현장 구분 없이 "먼저 들어온 순서"대로 1, 2, 3 ... 공통으로 매김
export const CHANNEL_PREFIX = { MOBILE: 'M', ONSITE: 'T' };

export function orderCode(channel, orderNo) {
  return `${CHANNEL_PREFIX[channel]}-${String(orderNo).padStart(3, '0')}`;
}

const toNumber = (v) => Number(v ?? 0);

// ---------- 메모리 캐시 ----------
// 메뉴와 가게 정보(영업 여부)는 거의 안 바뀌는데 손님 화면은 자주 불러옴
// → DB를 매번 읽지 않고 서버 메모리에 둔 값을 바로 돌려줌.
//   값이 바뀌는 곳(품절·메뉴 수정, 영업 시작·종료)에서 invalidate() 로 바로 비움.
//   혹시 DB를 직접 고친 경우를 대비해 30초가 지나면 자동으로 다시 읽음.
//   동시에 1만 명이 요청해도 DB 조회는 딱 한 번만 일어남 (조회 중인 Promise 공유)
const CACHE_TTL_MS = 30_000;
const cache = new Map(); // key → { value, expiresAt }
const pendingLoads = new Map(); // key → { promise, version }
const versions = new Map(); // key → 값이 바뀐 횟수

async function cached(key, loader) {
  const entry = cache.get(key);
  if (entry && entry.expiresAt > Date.now()) return entry.value;

  const version = versions.get(key) || 0;
  const pending = pendingLoads.get(key);
  if (pending && pending.version === version) return pending.promise;

  const promise = loader().finally(() => {
    if (pendingLoads.get(key)?.promise === promise) pendingLoads.delete(key);
  });
  pendingLoads.set(key, { promise, version });
  const value = await promise;
  // 읽는 도중에 값이 바뀌었으면(invalidate) 이 결과는 오래된 값이라 저장하지 않음
  if ((versions.get(key) || 0) === version) {
    cache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  }
  return value;
}

function invalidate(key) {
  versions.set(key, (versions.get(key) || 0) + 1);
  cache.delete(key);
}

// ---------- 영업일 ----------
function mapDay(row) {
  if (!row) return null;
  return {
    id: row.id,
    openedAt: row.opened_at,
    closedAt: row.closed_at,
    isOpen: row.is_open === 1,
    lastOrderNo: row.last_order_no,
  };
}

export async function getOpenDay(conn = pool) {
  const [rows] = await conn.query('SELECT * FROM business_days WHERE is_open = 1 LIMIT 1');
  return mapDay(rows[0]);
}

export async function getLatestDay(conn = pool) {
  const [rows] = await conn.query('SELECT * FROM business_days ORDER BY id DESC LIMIT 1');
  return mapDay(rows[0]);
}

export async function getDay(id, conn = pool) {
  const [rows] = await conn.query('SELECT * FROM business_days WHERE id = ?', [id]);
  return mapDay(rows[0]);
}

export async function listDays() {
  const [rows] = await pool.query('SELECT * FROM business_days ORDER BY id DESC LIMIT 90');
  return rows.map(mapDay);
}

// ---------- 바쁨 모드 (단계) ----------
// 0 = 꺼짐, 1 = 약간 바쁨(약 20분), 2 = 많이 바쁨(약 40분)
// 켜 두면 모바일 손님이 주문(결제) 직전에 대기 시간 안내를 보고 동의해야 주문됨
export const BUSY_LEVELS = {
  1: { label: '약간 바쁨', minutes: 20 },
  2: { label: '많이 바쁨', minutes: 40 },
};

function busyInfo(level, since = null) {
  const def = BUSY_LEVELS[level];
  if (!def) return { level: 0, on: false, label: '', minutes: 0, since: null, notice: '' };
  return {
    level,
    on: true,
    label: def.label,
    minutes: def.minutes,
    since,
    notice: `지금 주문이 ${level === 2 ? '많이 몰려' : '조금 밀려'} 있어 조리까지 약 ${def.minutes}분 정도 걸릴 수 있어요.`,
  };
}

async function getBusyLevel(conn = pool) {
  const [rows] = await conn.query("SELECT setting_value, updated_at FROM store_settings WHERE setting_key = 'busy_mode'");
  const level = Number(rows[0]?.setting_value || 0);
  return busyInfo(BUSY_LEVELS[level] ? level : 0, rows[0]?.updated_at ?? null);
}

export async function setBusyLevel(level, conn = pool) {
  if (![0, 1, 2].includes(level)) throw new HttpError(400, '바쁨 단계 값이 올바르지 않아요. (0, 1, 2)');
  await conn.query(
    `INSERT INTO store_settings (setting_key, setting_value, updated_at) VALUES ('busy_mode', ?, ?)
     ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_at = VALUES(updated_at)`,
    [String(level), new Date()]
  );
  invalidate('store');
  return getStoreInfo();
}

// ---------- 주문 자동 마감 ----------
// 접수됨 + 조리 중 주문이 이 개수 이상 쌓이면 모바일 주문을 자동으로 막음 (현장 주문은 운영자 판단)
// server/.env 의 MAX_PENDING_ORDERS 로 바꿀 수 있음 (기본 20)
export function maxPendingOrders() {
  const n = Number(process.env.MAX_PENDING_ORDERS || 20);
  return Number.isInteger(n) && n > 0 ? n : 20;
}

// locking=true: 트랜잭션 안에서 다른 주문이 방금 커밋한 것까지 포함해 최신 값으로 셈 (잠금 읽기)
async function countPendingOrders(dayId, conn = pool, locking = false) {
  const [[{ cnt }]] = await conn.query(
    `SELECT COUNT(*) AS cnt FROM orders WHERE business_day_id = ? AND status IN ('RECEIVED', 'COOKING')${locking ? ' LOCK IN SHARE MODE' : ''}`,
    [dayId]
  );
  return Number(cnt);
}

export const ORDERS_FULL_MESSAGE = '지금 주문이 많이 밀려 있어 잠시 모바일 주문을 받지 않아요. 잠시 후 다시 시도해 주세요.';

export function getStoreInfo() {
  return cached('store', async () => {
    const openDay = await getOpenDay();
    const busy = await getBusyLevel();
    const max = maxPendingOrders();
    const pending = openDay ? await countPendingOrders(openDay.id) : 0;
    return {
      name: process.env.STORE_NAME || '푸드트럭',
      isOpen: Boolean(openDay),
      businessDay: openDay ? { id: openDay.id, openedAt: openDay.openedAt } : null,
      mockPayment: isMockPaymentEnabled(),
      busy,
      orderLimit: { max, pending, full: pending >= max },
    };
  });
}

export async function openDay() {
  try {
    await pool.query('INSERT INTO business_days (opened_at, is_open) VALUES (?, 1)', [new Date()]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, '이미 영업 중이에요.');
    throw err;
  } finally {
    invalidate('store');
  }
  return getOpenDay();
}

export async function closeDay() {
  const day = await getOpenDay();
  if (!day) throw new HttpError(409, '지금은 영업 중이 아니에요.');
  await pool.query(
    'UPDATE business_days SET is_open = NULL, closed_at = ? WHERE id = ? AND is_open = 1',
    [new Date(), day.id]
  );
  await setBusyLevel(0); // 영업이 끝나면 바쁨 모드도 자동으로 끔
  invalidate('store');
  return getDay(day.id);
}

// ---------- 메뉴 ----------
function mapMenu(row) {
  return {
    id: row.id,
    name: row.name,
    price: row.price,
    description: row.description,
    emoji: row.emoji,
    imageUrl: row.image_url || '',
    isSoldOut: row.is_sold_out === 1,
    sortOrder: row.sort_order,
  };
}

export function listMenus() {
  return cached('menus', async () => {
    const [rows] = await pool.query('SELECT * FROM menus WHERE is_deleted = 0 ORDER BY sort_order, id');
    return rows.map(mapMenu);
  });
}

// 메뉴 입력값 검사 (추가·수정 공통). required=true 면 이름·가격 필수
function validateMenuFields(input, { required }) {
  const out = {};
  if (required || 'name' in input) {
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    if (name.length < 1 || name.length > 30) throw new HttpError(400, '메뉴 이름은 1~30자로 적어 주세요.');
    out.name = name;
  }
  if (required || 'price' in input) {
    const price = Number(input.price);
    if (input.price === '' || !Number.isInteger(price) || price < 0 || price > 1000000) {
      throw new HttpError(400, '가격은 0 ~ 1,000,000 사이의 정수로 적어 주세요.');
    }
    out.price = price;
  }
  if ('description' in input) {
    const desc = typeof input.description === 'string' ? input.description.trim() : '';
    if (desc.length > 100) throw new HttpError(400, '설명은 100자 이내로 적어 주세요.');
    out.description = desc;
  }
  if ('emoji' in input) {
    const emoji = typeof input.emoji === 'string' ? input.emoji.trim() : '';
    if (emoji.length > 8) throw new HttpError(400, '이모지는 하나만 넣어 주세요.');
    out.emoji = emoji;
  }
  return out;
}

const MAX_MENUS = 20;

// ---------- 메뉴 사진 ----------
// 브라우저가 보내는 'data:image/jpeg;base64,....' 를 검사해서 실제 이미지인지 확인
const MAX_IMAGE_BYTES = 1.5 * 1024 * 1024;
const IMAGE_SIGNATURES = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': (b) => b.subarray(0, 4).toString('ascii') === 'RIFF' && b.subarray(8, 12).toString('ascii') === 'WEBP',
};

function parseImage(dataUrl) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(typeof dataUrl === 'string' ? dataUrl : '');
  if (!m) throw new HttpError(400, '사진 형식이 올바르지 않아요. (JPG · PNG · WEBP)');
  const mime = m[1];
  const data = Buffer.from(m[2], 'base64');
  if (data.length === 0) throw new HttpError(400, '사진이 비어 있어요.');
  if (data.length > MAX_IMAGE_BYTES) throw new HttpError(400, '사진 용량이 너무 커요. (최대 1.5MB)');
  if (!IMAGE_SIGNATURES[mime](data)) throw new HttpError(400, '사진 파일이 손상되었거나 이미지가 아니에요.');
  return { mime, data };
}

async function saveMenuImage(conn, menuId, image) {
  const now = new Date();
  await conn.query(
    `INSERT INTO menu_images (menu_id, mime, data, updated_at) VALUES (?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE mime = VALUES(mime), data = VALUES(data), updated_at = VALUES(updated_at)`,
    [menuId, image.mime, image.data, now]
  );
  // ?v= 뒤 숫자가 바뀌면 브라우저가 예전 사진 대신 새 사진을 받아 감
  await conn.query('UPDATE menus SET image_url = ? WHERE id = ?', [`/api/menus/${menuId}/image?v=${now.getTime()}`, menuId]);
}

export async function getMenuImage(menuId) {
  const [rows] = await pool.query('SELECT mime, data, updated_at FROM menu_images WHERE menu_id = ?', [menuId]);
  if (rows.length === 0) throw new HttpError(404, '사진이 없어요.');
  return rows[0];
}

// 메뉴 추가 (맨 뒤에 붙음) - input.image 에 사진(data URL)을 넣으면 사진도 같이 저장
export async function createMenu(input = {}) {
  const fields = validateMenuFields(input, { required: true });
  const image = input.image ? parseImage(input.image) : null;
  const [[{ cnt }]] = await pool.query('SELECT COUNT(*) AS cnt FROM menus WHERE is_deleted = 0');
  if (Number(cnt) >= MAX_MENUS) throw new HttpError(409, `메뉴는 최대 ${MAX_MENUS}개까지 등록할 수 있어요.`);
  await withTransaction(async (conn) => {
    const [ins] = await conn.query(
      `INSERT INTO menus (name, price, description, emoji, sort_order)
       SELECT ?, ?, ?, ?, COALESCE(MAX(sort_order), 0) + 1 FROM menus`,
      [fields.name, fields.price, fields.description ?? '', fields.emoji || '🍽️']
    );
    if (image) await saveMenuImage(conn, ins.insertId, image);
  });
  invalidate('menus');
  return listMenus();
}

// 메뉴 삭제 = 숨김 처리 (지난 주문·매출 기록이 이 메뉴를 가리키고 있어서 실제로 지우지 않음)
export async function deleteMenu(id) {
  const [[{ cnt }]] = await pool.query('SELECT COUNT(*) AS cnt FROM menus WHERE is_deleted = 0');
  if (Number(cnt) <= 1) throw new HttpError(409, '메뉴가 최소 1개는 있어야 해요.');
  const [result] = await pool.query('UPDATE menus SET is_deleted = 1 WHERE id = ? AND is_deleted = 0', [id]);
  invalidate('menus');
  if (result.affectedRows === 0) throw new HttpError(404, '메뉴를 찾을 수 없어요.');
  return listMenus();
}

export async function updateMenu(id, patch = {}) {
  const sets = [];
  const values = [];

  if ('isSoldOut' in patch) {
    if (typeof patch.isSoldOut !== 'boolean') throw new HttpError(400, '품절 값이 올바르지 않아요.');
    sets.push('is_sold_out = ?');
    values.push(patch.isSoldOut ? 1 : 0);
  }
  const fields = validateMenuFields(patch, { required: false });
  for (const key of ['name', 'price', 'description', 'emoji']) {
    if (key in fields) {
      sets.push(`${key} = ?`);
      values.push(fields[key]);
    }
  }
  const image = patch.image ? parseImage(patch.image) : null; // 새 사진
  const removeImage = patch.removeImage === true; // 사진 빼기 → 이모지로 표시
  if (sets.length === 0 && !image && !removeImage) throw new HttpError(400, '바꿀 내용이 없어요.');

  try {
    await withTransaction(async (conn) => {
      // 메뉴 행을 잠금 (품절로 바꾸는 순간 진행 중인 주문 트랜잭션이 끝날 때까지 기다렸다가 반영됨)
      const [rows] = await conn.query('SELECT id FROM menus WHERE id = ? AND is_deleted = 0 FOR UPDATE', [id]);
      if (rows.length === 0) throw new HttpError(404, '메뉴를 찾을 수 없어요.');
      if (sets.length > 0) await conn.query(`UPDATE menus SET ${sets.join(', ')} WHERE id = ?`, [...values, id]);
      if (image) await saveMenuImage(conn, id, image);
      else if (removeImage) {
        await conn.query('DELETE FROM menu_images WHERE menu_id = ?', [id]);
        await conn.query("UPDATE menus SET image_url = '' WHERE id = ?", [id]);
      }
    });
  } finally {
    invalidate('menus');
  }
  return listMenus();
}

// ---------- 주문 ----------
function mapOrder(row, items) {
  return {
    id: row.id,
    businessDayId: row.business_day_id,
    orderNo: row.order_no,
    code: orderCode(row.channel, row.order_no),
    channel: row.channel,
    status: row.status,
    isPaid: row.is_paid === 1,
    paymentMethod: row.payment_method || '',
    refundedAt: row.refunded_at || null,
    totalAmount: row.total_amount,
    memo: row.memo,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    items: items.map((it) => ({
      menuId: it.menu_id,
      name: it.menu_name,
      unitPrice: it.unit_price,
      quantity: it.quantity,
    })),
  };
}

async function withItems(rows, conn = pool) {
  if (rows.length === 0) return [];
  const [items] = await conn.query(
    'SELECT * FROM order_items WHERE order_id IN (?) ORDER BY id',
    [rows.map((r) => r.id)]
  );
  const grouped = new Map();
  for (const it of items) {
    if (!grouped.has(it.order_id)) grouped.set(it.order_id, []);
    grouped.get(it.order_id).push(it);
  }
  return rows.map((r) => mapOrder(r, grouped.get(r.id) || []));
}

export async function getOrderById(id, conn = pool) {
  const [rows] = await conn.query('SELECT * FROM orders WHERE id = ?', [id]);
  if (rows.length === 0) throw new HttpError(404, '주문을 찾을 수 없어요.');
  const [order] = await withItems(rows, conn);
  return order;
}

export async function listOrdersOfDay(dayId) {
  const [rows] = await pool.query(
    'SELECT * FROM orders WHERE business_day_id = ? ORDER BY order_no ASC',
    [dayId]
  );
  return withItems(rows);
}

// 장바구니 검사: 같은 메뉴는 합치고, 수량 범위 확인
function normalizeItems(items) {
  if (!Array.isArray(items) || items.length === 0) {
    throw new HttpError(400, '메뉴를 하나 이상 담아 주세요.');
  }
  const merged = new Map();
  for (const item of items) {
    const menuId = Number(item?.menuId);
    const quantity = Number(item?.quantity);
    if (!Number.isInteger(menuId) || menuId <= 0 || !Number.isInteger(quantity) || quantity < 1) {
      throw new HttpError(400, '주문 수량이 올바르지 않아요.');
    }
    merged.set(menuId, (merged.get(menuId) || 0) + quantity);
  }
  for (const quantity of merged.values()) {
    if (quantity > 20) throw new HttpError(400, '한 메뉴는 한 번에 최대 20개까지 주문할 수 있어요.');
  }
  return [...merged].map(([menuId, quantity]) => ({ menuId, quantity }));
}

/**
 * 주문 만들기 (모바일 / 현장 공통)
 *  1) 영업 중인지 확인
 *  2) 메뉴를 잠그고(공유 잠금) 품절 여부 확인 → 품절이면 거절
 *  3) 영업일 행을 잠그고 주문 번호 +1 발급  ← 먼저 도착한 주문이 무조건 더 작은 번호
 *  4) 주문 + 주문 상세 저장
 *  모두 하나의 트랜잭션이라 중간에 실패하면 아무것도 저장되지 않음
 */
export async function createOrder({ channel, items, isPaid = false, memo = '', paymentMethod, busyAcknowledgedLevel = 0 }) {
  if (!CHANNEL_PREFIX[channel]) throw new HttpError(400, '주문 경로가 올바르지 않아요.');
  const lines = normalizeItems(items);

  if (channel === 'MOBILE') {
    const store = await getStoreInfo();
    // 주문이 너무 많이 쌓였으면 (빠른 안내용, 정확한 확인은 아래 트랜잭션 안에서 한 번 더)
    if (store.orderLimit.full) throw new HttpError(409, ORDERS_FULL_MESSAGE, { code: 'ORDERS_FULL' });
    // 바쁨 모드인데 손님이 지금 단계의 대기 안내를 아직 확인하지 않았으면 안내부터 보여 주게 함
    //  (20분 안내를 본 뒤 40분으로 바뀌었으면 다시 확인 받음)
    if (store.busy.level > 0 && !(Number(busyAcknowledgedLevel) >= store.busy.level)) {
      throw new HttpError(409, store.busy.notice, { code: 'BUSY_CONFIRM_REQUIRED', busy: store.busy });
    }
  }

  // 결제 수단 정하기
  let method;
  let paid;
  if (channel === 'MOBILE') {
    method = paymentMethod || 'ONSITE';
    if (!MOBILE_PAYMENT_METHODS.includes(method)) throw new HttpError(400, '결제 수단이 올바르지 않아요.');
    if (ONLINE_PAYMENT_METHODS.includes(method) && !isMockPaymentEnabled()) {
      throw new HttpError(400, '지금은 온라인 결제를 받지 않아요. 트럭에서 결제해 주세요.');
    }
    // 테스트 결제: 실제로 돈이 오가지 않고 바로 '결제 완료'로 처리
    // (나중에 PG사를 연결하면 이 자리에서 PG 결제 승인 결과를 확인하면 됨)
    paid = ONLINE_PAYMENT_METHODS.includes(method);
  } else {
    // 현장 주문: 결제 수단을 고르면 결제 완료, 안 고르면 미결제(나중에 결제)
    if (paymentMethod) {
      if (!COUNTER_PAYMENT_METHODS.includes(paymentMethod)) throw new HttpError(400, '결제 수단이 올바르지 않아요.');
      method = paymentMethod;
      paid = true;
    } else if (paymentMethod === undefined && isPaid) {
      method = 'COUNTER'; // 예전 방식(결제 받음 체크) 요청과 호환
      paid = true;
    } else {
      method = '';
      paid = false;
    }
  }
  const cleanMemo = typeof memo === 'string' ? memo.trim().slice(0, 100) : '';

  // 모바일 주문: 주문한 폰만 알 수 있는 취소용 비밀 값
  const customerToken = channel === 'MOBILE' ? crypto.randomBytes(24).toString('hex') : '';

  const orderId = await withTransaction(async (conn) => {
    const day = await getOpenDay(conn);
    if (!day) throw new HttpError(409, '지금은 주문을 받지 않는 시간이에요. (영업 준비 중)');

    const [menuRows] = await conn.query(
      'SELECT * FROM menus WHERE id IN (?) LOCK IN SHARE MODE',
      [lines.map((l) => l.menuId)]
    );
    const menuById = new Map(menuRows.map((m) => [m.id, m]));
    const soldOut = [];
    for (const line of lines) {
      const menu = menuById.get(line.menuId);
      if (!menu) throw new HttpError(400, '존재하지 않는 메뉴가 있어요. 새로고침 해 주세요.');
      if (menu.is_sold_out === 1 || menu.is_deleted === 1) soldOut.push(menu);
    }
    if (soldOut.length > 0) {
      const reason = soldOut.some((m) => m.is_deleted === 1) ? '판매가 끝났거나 품절된' : '품절된';
      throw new HttpError(409, `${reason} 메뉴가 있어요: ${soldOut.map((m) => m.name).join(', ')}`, {
        code: 'SOLD_OUT',
        soldOutMenuIds: soldOut.map((m) => m.id),
      });
    }

    const total = lines.reduce((sum, l) => sum + menuById.get(l.menuId).price * l.quantity, 0);

    // 주문 번호 발급 (이 UPDATE가 행 잠금을 걸기 때문에 동시에 들어와도 한 줄로 세워짐)
    const [upd] = await conn.query(
      'UPDATE business_days SET last_order_no = LAST_INSERT_ID(last_order_no + 1) WHERE id = ? AND is_open = 1',
      [day.id]
    );
    if (upd.affectedRows === 0) throw new HttpError(409, '방금 영업이 종료되었어요.');
    // 주문 번호 잠금을 잡은 뒤에 다시 세기 → 동시에 몰려도 20건을 넘지 않음
    if (channel === 'MOBILE' && (await countPendingOrders(day.id, conn, true)) >= maxPendingOrders()) {
      throw new HttpError(409, ORDERS_FULL_MESSAGE, { code: 'ORDERS_FULL' });
    }
    const [[{ no }]] = await conn.query('SELECT LAST_INSERT_ID() AS no');
    const orderNo = Number(no);
    const now = new Date();

    const [ins] = await conn.query(
      `INSERT INTO orders
        (business_day_id, order_no, channel, status, is_paid, payment_method, total_amount, memo, customer_token, created_at, updated_at)
       VALUES (?, ?, ?, 'RECEIVED', ?, ?, ?, ?, ?, ?, ?)`,
      [day.id, orderNo, channel, paid ? 1 : 0, method, total, cleanMemo, customerToken, now, now]
    );
    await conn.query(
      'INSERT INTO order_items (order_id, menu_id, menu_name, unit_price, quantity) VALUES ?',
      [
        lines.map((l) => {
          const menu = menuById.get(l.menuId);
          return [ins.insertId, menu.id, menu.name, menu.price, l.quantity];
        }),
      ]
    );
    return ins.insertId;
  });

  invalidate('store'); // 쌓인 주문 수가 바뀜
  const order = await getOrderById(orderId);
  // 비밀 값은 주문한 손님에게 이 응답으로 딱 한 번만 알려 줌 (조회·운영자 화면에는 안 나감)
  return channel === 'MOBILE' ? { ...order, customerToken } : order;
}

// 손님이 입력한 주문번호로 찾기 ("M-012", "m12", "12", "T-003" 모두 가능)
export async function findOrderByCode(code, dayId) {
  const match = String(code || '')
    .trim()
    .toUpperCase()
    .match(/^(?:([MT])\s*-?\s*)?(\d{1,6})$/);
  if (!match) throw new HttpError(400, '주문번호 형식이 올바르지 않아요. 예) M-012');
  const prefix = match[1];
  const orderNo = Number(match[2]);

  let day = null;
  if (dayId) day = await getDay(Number(dayId));
  if (!day) day = (await getOpenDay()) || (await getLatestDay());
  if (!day) throw new HttpError(404, '해당 주문번호를 찾을 수 없어요.');

  const [rows] = await pool.query(
    'SELECT * FROM orders WHERE business_day_id = ? AND order_no = ?',
    [day.id, orderNo]
  );
  const row = rows[0];
  if (!row || (prefix && CHANNEL_PREFIX[row.channel] !== prefix)) {
    throw new HttpError(404, '해당 주문번호를 찾을 수 없어요. 번호를 다시 확인해 주세요.');
  }
  const [order] = await withItems(rows);
  return order;
}

async function lockOrderForEdit(conn, id) {
  const [rows] = await conn.query(
    `SELECT o.*, d.is_open AS day_open
       FROM orders o JOIN business_days d ON d.id = o.business_day_id
      WHERE o.id = ? FOR UPDATE`,
    [id]
  );
  const row = rows[0];
  if (!row) throw new HttpError(404, '주문을 찾을 수 없어요.');
  if (row.day_open !== 1) throw new HttpError(409, '영업이 종료된 날의 주문은 바꿀 수 없어요.');
  if (row.refunded_at) throw new HttpError(409, '환불된 주문은 바꿀 수 없어요.');
  return row;
}

export async function changeOrderStatus(id, status) {
  if (!STATUSES.includes(status)) throw new HttpError(400, '주문 상태 값이 올바르지 않아요.');
  await withTransaction(async (conn) => {
    const row = await lockOrderForEdit(conn, id);
    if (row.status === status) return;
    if (!TRANSITIONS[row.status].includes(status)) {
      throw new HttpError(
        409,
        `'${STATUS_LABEL[row.status]}' 상태에서는 '${STATUS_LABEL[status]}'(으)로 바꿀 수 없어요.`
      );
    }
    await conn.query('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?', [status, new Date(), id]);
  });
  invalidate('store'); // 쌓인 주문 수가 바뀜
  return getOrderById(id);
}

/**
 * 손님이 직접 주문 취소 (모바일 주문)
 *  - 주문한 폰에 저장된 비밀 값(customerToken)이 맞아야 함 → 남의 주문은 취소 불가
 *  - '접수됨' 상태일 때만 (조리가 시작되면 트럭에 문의)
 *  - 온라인(테스트) 결제한 주문은 자동으로 환불 처리, 트럭에서 결제할 주문은 그냥 취소
 */
export async function cancelOrderByCustomer(id, token) {
  if (typeof token !== 'string' || token.length < 10) throw new HttpError(403, '이 폰에서 한 주문만 취소할 수 있어요.');
  await withTransaction(async (conn) => {
    const [rows] = await conn.query(
      `SELECT o.*, d.is_open AS day_open
         FROM orders o JOIN business_days d ON d.id = o.business_day_id
        WHERE o.id = ? FOR UPDATE`,
      [id]
    );
    const row = rows[0];
    const expected = Buffer.from(row?.customer_token || '');
    const given = Buffer.from(token);
    if (!row || row.channel !== 'MOBILE' || expected.length === 0 || expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) {
      throw new HttpError(403, '이 폰에서 한 주문만 취소할 수 있어요.');
    }
    if (row.status === 'CANCELLED') throw new HttpError(409, '이미 취소된 주문이에요.');
    if (row.status !== 'RECEIVED') {
      throw new HttpError(409, '조리가 이미 시작되어 취소할 수 없어요. 트럭에 문의해 주세요.');
    }
    if (row.day_open !== 1) throw new HttpError(409, '영업이 끝나서 취소할 수 없어요. 트럭에 문의해 주세요.');
    const now = new Date();
    const autoRefund = row.is_paid === 1 && ONLINE_PAYMENT_METHODS.includes(row.payment_method);
    await conn.query("UPDATE orders SET status = 'CANCELLED', refunded_at = ?, updated_at = ? WHERE id = ?", [
      autoRefund ? now : null,
      now,
      id,
    ]);
  });
  invalidate('store'); // 쌓인 주문 수가 바뀜
  return getOrderById(id);
}

// 결제 확인 / 결제 취소
//  isPaid=true 일 때 paymentMethod(현금·카드·계좌이체·기타)를 같이 보내면 결제 수단도 기록
export async function setOrderPaid(id, isPaid, paymentMethod) {
  if (typeof isPaid !== 'boolean') throw new HttpError(400, '결제 값이 올바르지 않아요.');
  if (paymentMethod !== undefined && paymentMethod !== null && !COUNTER_PAYMENT_METHODS.includes(paymentMethod)) {
    throw new HttpError(400, '결제 수단이 올바르지 않아요.');
  }
  await withTransaction(async (conn) => {
    const row = await lockOrderForEdit(conn, id);
    let method = row.payment_method;
    if (isPaid && paymentMethod) {
      method = paymentMethod;
    } else if (!isPaid && (COUNTER_PAYMENT_METHODS.includes(method) || method === 'COUNTER')) {
      // 트럭에서 받은 결제를 취소하면 원래 상태로 (모바일: 트럭에서 결제 / 현장: 미정)
      method = row.channel === 'MOBILE' ? 'ONSITE' : '';
    }
    await conn.query('UPDATE orders SET is_paid = ?, payment_method = ?, updated_at = ? WHERE id = ?', [
      isPaid ? 1 : 0,
      method,
      new Date(),
      id,
    ]);
  });
  return getOrderById(id);
}

// ---------- 매출 집계 (취소된 주문은 제외) ----------
export async function getSalesReport(dayId) {
  const day = await getDay(dayId);
  if (!day) throw new HttpError(404, '해당 영업일을 찾을 수 없어요.');

  const [menuRows] = await pool.query(
    `SELECT oi.menu_id,
            SUM(oi.quantity)                 AS qty,
            SUM(oi.quantity * oi.unit_price) AS amount
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
      WHERE o.business_day_id = ? AND o.status <> 'CANCELLED' AND o.refunded_at IS NULL
      GROUP BY oi.menu_id`,
    [day.id]
  );
  const soldByMenu = new Map(menuRows.map((r) => [r.menu_id, r]));
  // 지금 메뉴 전부 + 삭제된 메뉴 중 이날 팔린 것
  const [allRows] = await pool.query('SELECT * FROM menus ORDER BY sort_order, id');
  const menus = allRows
    .filter((r) => r.is_deleted === 0 || soldByMenu.has(r.id))
    .map((r) => ({ ...mapMenu(r), isDeleted: r.is_deleted === 1 }));
  const perMenu = menus.map((m) => ({
    isDeleted: m.isDeleted,
    menuId: m.id,
    name: m.name,
    emoji: m.emoji,
    imageUrl: m.imageUrl,
    price: m.price,
    quantity: toNumber(soldByMenu.get(m.id)?.qty),
    amount: toNumber(soldByMenu.get(m.id)?.amount),
  }));

  const [[sum]] = await pool.query(
    `SELECT COUNT(*)                                                     AS orders,
            COALESCE(SUM(total_amount), 0)                               AS revenue,
            COALESCE(SUM(channel = 'MOBILE'), 0)                         AS mobile_orders,
            COALESCE(SUM(CASE WHEN channel = 'MOBILE' THEN total_amount END), 0) AS mobile_revenue,
            COALESCE(SUM(channel = 'ONSITE'), 0)                         AS onsite_orders,
            COALESCE(SUM(CASE WHEN channel = 'ONSITE' THEN total_amount END), 0) AS onsite_revenue,
            COALESCE(SUM(is_paid = 0), 0)                                AS unpaid_orders,
            COALESCE(SUM(CASE WHEN is_paid = 0 THEN total_amount END), 0) AS unpaid_amount
       FROM orders
      WHERE business_day_id = ? AND status <> 'CANCELLED' AND refunded_at IS NULL`,
    [day.id]
  );
  const [[cancel]] = await pool.query(
    `SELECT COUNT(*) AS cnt, COALESCE(SUM(total_amount), 0) AS amount
       FROM orders WHERE business_day_id = ? AND status = 'CANCELLED' AND refunded_at IS NULL`,
    [day.id]
  );
  const [[refund]] = await pool.query(
    `SELECT COUNT(*) AS cnt, COALESCE(SUM(total_amount), 0) AS amount
       FROM orders WHERE business_day_id = ? AND refunded_at IS NOT NULL`,
    [day.id]
  );

  return {
    day,
    perMenu,
    totals: {
      quantity: perMenu.reduce((s, m) => s + m.quantity, 0),
      revenue: toNumber(sum.revenue),
      orders: toNumber(sum.orders),
      mobileOrders: toNumber(sum.mobile_orders),
      mobileRevenue: toNumber(sum.mobile_revenue),
      onsiteOrders: toNumber(sum.onsite_orders),
      onsiteRevenue: toNumber(sum.onsite_revenue),
      unpaidOrders: toNumber(sum.unpaid_orders),
      unpaidAmount: toNumber(sum.unpaid_amount),
      cancelledOrders: toNumber(cancel.cnt),
      cancelledAmount: toNumber(cancel.amount),
      refundedOrders: toNumber(refund.cnt),
      refundedAmount: toNumber(refund.amount),
    },
  };
}

// ---------- 영수증 내역 (최대 7일 전까지) ----------
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const RECEIPT_DAYS = 7; // 오늘 포함 7일

// 한국 날짜 'YYYY-MM-DD' (오늘에서 daysAgo 만큼 전)
function kstDateString(daysAgo = 0) {
  return new Date(Date.now() + KST_OFFSET_MS - daysAgo * 86400000).toISOString().slice(0, 10);
}

// 한국 날짜 하루의 시작 시각(UTC Date)
function kstDayStart(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d) - KST_OFFSET_MS);
}

// 최근 7일(오늘 포함) 범위
function recentWeekRange() {
  const today = kstDateString(0);
  const oldest = kstDateString(RECEIPT_DAYS - 1);
  return { today, oldest, from: kstDayStart(oldest), to: new Date(kstDayStart(today).getTime() + 86400000) };
}

/**
 * 환불 (전액)
 *  - 결제 완료된 주문만 환불할 수 있음 (미결제 주문은 '취소'로 처리)
 *  - 최근 7일 안의 주문만 (영업이 끝난 날의 주문도 가능)
 *  - 아직 수령 전(접수됨·조리 중·준비 완료)이면 주문도 같이 취소됨
 *  - 환불된 주문은 매출에서 빠지고, 결산에 '환불'로 따로 표시됨
 *  - 지금은 테스트 결제라 실제 돈은 오가지 않음. 현장 결제는 돈을 직접 돌려줘야 함
 *    (나중에 PG사를 붙이면 이 자리에서 PG 환불 API를 부르면 됨)
 */
export async function refundOrder(id) {
  const { from } = recentWeekRange();
  await withTransaction(async (conn) => {
    const [rows] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [id]);
    const row = rows[0];
    if (!row) throw new HttpError(404, '주문을 찾을 수 없어요.');
    if (row.refunded_at) throw new HttpError(409, '이미 환불된 주문이에요.');
    if (row.is_paid !== 1) throw new HttpError(409, '결제가 안 된 주문은 환불할 수 없어요. 주문 관리에서 취소해 주세요.');
    if (row.status === 'CANCELLED') throw new HttpError(409, '취소된 주문은 환불할 수 없어요.');
    if (row.created_at < from) throw new HttpError(409, `환불은 최근 ${RECEIPT_DAYS}일 안의 주문만 할 수 있어요.`);
    const now = new Date();
    const nextStatus = ['RECEIVED', 'COOKING', 'READY'].includes(row.status) ? 'CANCELLED' : row.status;
    await conn.query('UPDATE orders SET refunded_at = ?, status = ?, updated_at = ? WHERE id = ?', [
      now,
      nextStatus,
      now,
      id,
    ]);
  });
  invalidate('store'); // 쌓인 주문 수가 바뀜
  return getOrderById(id);
}

/**
 * 최근 7일 동안 많이 팔린 메뉴 순위 (판매 수량 순, 같으면 매출 순)
 *  취소·환불된 주문은 빼고 계산, 삭제된 메뉴도 팔린 적이 있으면 포함
 */
export async function getTopMenus() {
  const { today, oldest, from, to } = recentWeekRange();
  const [rows] = await pool.query(
    `SELECT oi.menu_id,
            SUM(oi.quantity)                 AS qty,
            SUM(oi.quantity * oi.unit_price) AS amount,
            COUNT(DISTINCT o.id)             AS orders
       FROM order_items oi
       JOIN orders o ON o.id = oi.order_id
      WHERE o.created_at >= ? AND o.created_at < ?
        AND o.status <> 'CANCELLED' AND o.refunded_at IS NULL
      GROUP BY oi.menu_id
      ORDER BY qty DESC, amount DESC`,
    [from, to]
  );
  const [menuRows] = rows.length
    ? await pool.query('SELECT * FROM menus WHERE id IN (?)', [rows.map((r) => r.menu_id)])
    : [[]];
  const menuById = new Map(menuRows.map((m) => [m.id, m]));
  return {
    range: { oldest, today },
    items: rows.map((r, i) => {
      const m = menuById.get(r.menu_id);
      return {
        rank: i + 1,
        menuId: r.menu_id,
        name: m?.name ?? '알 수 없는 메뉴',
        emoji: m?.emoji ?? '',
        imageUrl: m?.image_url ?? '',
        isDeleted: m ? m.is_deleted === 1 : true,
        quantity: toNumber(r.qty),
        amount: toNumber(r.amount),
        orders: toNumber(r.orders),
      };
    }),
  };
}

/**
 * date: 'YYYY-MM-DD' (한국 날짜, 최근 7일 안) 또는 'week' (최근 7일 전체)
 * 주문이 들어온 시각 순서로, 취소된 주문도 포함해서 돌려줌 (화면에서 취소 표시)
 */
export async function listReceipts(date) {
  const today = kstDateString(0);
  const oldest = kstDateString(RECEIPT_DAYS - 1);
  let from;
  let to;
  if (!date || date === 'week') {
    from = kstDayStart(oldest);
    to = new Date(kstDayStart(today).getTime() + 86400000);
  } else {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new HttpError(400, '날짜 형식이 올바르지 않아요. 예) 2026-12-15');
    if (date < oldest || date > today) {
      throw new HttpError(400, `영수증 내역은 최근 ${RECEIPT_DAYS}일(${oldest} ~ ${today})까지만 볼 수 있어요.`);
    }
    from = kstDayStart(date);
    to = new Date(from.getTime() + 86400000);
  }

  const [rows] = await pool.query(
    'SELECT * FROM orders WHERE created_at >= ? AND created_at < ? ORDER BY created_at ASC, id ASC',
    [from, to]
  );
  const orders = await withItems(rows);
  const valid = orders.filter((o) => o.status !== 'CANCELLED' && !o.refundedAt);
  return {
    range: { date: date || 'week', today, oldest },
    orders,
    summary: {
      count: valid.length,
      amount: valid.reduce((s, o) => s + o.totalAmount, 0),
      cancelled: orders.filter((o) => o.status === 'CANCELLED' && !o.refundedAt).length,
      refunded: orders.filter((o) => o.refundedAt).length,
    },
  };
}
