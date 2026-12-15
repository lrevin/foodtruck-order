// =====================================================
//  REST API 주소 목록
//   /api/store, /api/menus, /api/orders ...        → 손님용 (로그인 없음)
//   /api/admin/...                                  → 운영자용 (로그인 필요)
// =====================================================
import express from 'express';
import { checkPassword, requireAdmin, signAdminToken } from './auth.js';
import { HttpError } from './errors.js';
import {
  broadcastMenus,
  connectionCount,
  broadcastStore,
  notifyCustomerCancelled,
  notifyOrderCreated,
  notifyOrderUpdated,
} from './realtime.js';
import * as service from './service.js';

// async 함수에서 난 에러를 Express 에러 처리기로 넘겨주는 도우미
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const toId = (value) => {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(400, '번호가 올바르지 않아요.');
  return id;
};

export function createRouter() {
  const router = express.Router();

  // ================= 손님용 =================
  router.get('/health', (req, res) => res.json({ ok: true, connections: connectionCount() }));

  // 메뉴·가게 정보: 서버 메모리 캐시에서 바로 응답
  //  no-cache = 브라우저가 매번 "바뀌었어?" 하고 확인 → 안 바뀌었으면 304(본문 없음)로 짧게 응답
  router.get('/store', wrap(async (req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.json(await service.getStoreInfo());
  }));

  router.get('/menus', wrap(async (req, res) => {
    res.set('Cache-Control', 'no-cache');
    res.json(await service.listMenus());
  }));

  // 모바일 주문 + 결제
  //  paymentMethod: CARD / KAKAOPAY / TOSSPAY / NAVERPAY → 테스트 결제(바로 결제 완료)
  //                 ONSITE → 미결제로 접수, 트럭에서 결제
  router.post('/orders', wrap(async (req, res) => {
    const order = await service.createOrder({
      channel: 'MOBILE',
      items: req.body?.items,
      memo: req.body?.memo,
      paymentMethod: req.body?.paymentMethod,
      busyAcknowledgedLevel: Number(req.body?.busyAcknowledgedLevel) || 0, // 손님이 확인한 바쁨 단계
    });
    notifyOrderCreated(order);
    res.status(201).json(order);
  }));

  // 메뉴 사진 (DB에 저장된 사진을 보내 줌. 주소 뒤 ?v= 가 바뀌기 전까지 브라우저가 1년 동안 저장해 둠)
  router.get('/menus/:id/image', wrap(async (req, res) => {
    const img = await service.getMenuImage(toId(req.params.id));
    res.set({
      'Content-Type': img.mime,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(img.data);
  }));

  // 손님이 자기 주문 취소 {token: 주문할 때 받은 비밀 값}
  router.post('/orders/:id/cancel', wrap(async (req, res) => {
    const order = await service.cancelOrderByCustomer(toId(req.params.id), req.body?.token);
    notifyOrderUpdated(order);
    notifyCustomerCancelled(order);
    res.json(order);
  }));

  // 주문번호로 내 주문 상태 조회
  router.get('/orders/lookup/:code', wrap(async (req, res) => {
    res.json(await service.findOrderByCode(req.params.code, req.query.dayId));
  }));

  // ================= 운영자용 =================
  let failedLogins = 0;
  router.post('/admin/login', wrap(async (req, res) => {
    if (!checkPassword(req.body?.password)) {
      failedLogins += 1;
      // 비밀번호를 계속 틀리면 응답을 점점 늦춤 (무작위 대입 방지)
      await new Promise((r) => setTimeout(r, Math.min(failedLogins, 10) * 300));
      throw new HttpError(401, '비밀번호가 맞지 않아요.');
    }
    failedLogins = 0;
    res.json({ token: signAdminToken() });
  }));

  router.use('/admin', requireAdmin);

  // 주문 목록 (dayId 없으면 영업 중인 날, 그것도 없으면 가장 최근 영업일)
  router.get('/admin/orders', wrap(async (req, res) => {
    let day = null;
    if (req.query.dayId) day = await service.getDay(toId(req.query.dayId));
    if (!day) day = (await service.getOpenDay()) || (await service.getLatestDay());
    const orders = day ? await service.listOrdersOfDay(day.id) : [];
    res.json({ day, orders });
  }));

  // 현장(구두) 주문 입력
  //  paymentMethod: CASH / COUNTER_CARD / TRANSFER / ETC → 결제 완료, null → 미결제(나중에 결제)
  router.post('/admin/orders', wrap(async (req, res) => {
    const order = await service.createOrder({
      channel: 'ONSITE',
      items: req.body?.items,
      memo: req.body?.memo,
      isPaid: req.body?.isPaid !== false,
      paymentMethod: req.body && 'paymentMethod' in req.body ? req.body.paymentMethod : undefined,
    });
    notifyOrderCreated(order);
    res.status(201).json(order);
  }));

  router.patch('/admin/orders/:id/status', wrap(async (req, res) => {
    const order = await service.changeOrderStatus(toId(req.params.id), req.body?.status);
    notifyOrderUpdated(order);
    res.json(order);
  }));

  // 환불 (결제 완료된 주문, 최근 7일)
  router.post('/admin/orders/:id/refund', wrap(async (req, res) => {
    const order = await service.refundOrder(toId(req.params.id));
    notifyOrderUpdated(order);
    res.json(order);
  }));

  router.patch('/admin/orders/:id/paid', wrap(async (req, res) => {
    const order = await service.setOrderPaid(toId(req.params.id), req.body?.isPaid, req.body?.paymentMethod);
    notifyOrderUpdated(order);
    res.json(order);
  }));

  // 메뉴 추가 {name, price, description, image(사진 data URL, 선택)}
  router.post('/admin/menus', wrap(async (req, res) => {
    const menus = await service.createMenu(req.body || {});
    broadcastMenus(menus);
    res.status(201).json(menus);
  }));

  // 메뉴 삭제 (숨김 처리, 지난 매출 기록은 유지)
  router.delete('/admin/menus/:id', wrap(async (req, res) => {
    const menus = await service.deleteMenu(toId(req.params.id));
    broadcastMenus(menus);
    res.json(menus);
  }));

  // 메뉴 품절 / 이름 / 가격 / 설명 변경
  router.patch('/admin/menus/:id', wrap(async (req, res) => {
    const patch = {};
    for (const key of ['isSoldOut', 'name', 'price', 'description', 'emoji', 'image', 'removeImage']) {
      if (req.body && key in req.body) patch[key] = req.body[key];
    }
    const menus = await service.updateMenu(toId(req.params.id), patch);
    broadcastMenus(menus); // 손님 화면에 즉시 반영
    res.json(menus);
  }));

  // 바쁨 단계 바꾸기 {level: 0(끔) | 1(약간 바쁨, 20분) | 2(많이 바쁨, 40분)}
  router.post('/admin/busy', wrap(async (req, res) => {
    const store = await service.setBusyLevel(Number(req.body?.level));
    broadcastStore(store);
    res.json(store);
  }));

  router.post('/admin/business-day/open', wrap(async (req, res) => {
    const day = await service.openDay();
    broadcastStore(await service.getStoreInfo());
    res.json(day);
  }));

  router.post('/admin/business-day/close', wrap(async (req, res) => {
    const day = await service.closeDay();
    broadcastStore(await service.getStoreInfo());
    res.json(day);
  }));

  router.get('/admin/business-days', wrap(async (req, res) => {
    res.json(await service.listDays());
  }));

  // 최근 7일 인기 메뉴 순위
  router.get('/admin/top-menus', wrap(async (req, res) => {
    res.json(await service.getTopMenus());
  }));

  // 영수증 내역: ?date=YYYY-MM-DD (최근 7일 중 하루) 또는 ?date=week (7일 전체)
  router.get('/admin/receipts', wrap(async (req, res) => {
    res.json(await service.listReceipts(req.query.date));
  }));

  router.get('/admin/sales/:dayId', wrap(async (req, res) => {
    res.json(await service.getSalesReport(toId(req.params.dayId)));
  }));

  // 없는 API 주소
  router.use((req, res) => res.status(404).json({ message: '없는 API 주소예요.' }));

  return router;
}
