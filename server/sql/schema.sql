-- =====================================================
--  푸드트럭 주문 시스템 DB 스키마 (MySQL 8 / MariaDB)
--  서버가 켜질 때 자동으로 실행됩니다. (이미 있으면 건너뜀)
-- =====================================================

-- 메뉴 (운영자 화면에서 추가/삭제, 삭제는 숨김 처리라 지난 매출 기록이 유지됨)
CREATE TABLE IF NOT EXISTS menus (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  name         VARCHAR(30)  NOT NULL,
  price        INT          NOT NULL,
  description  VARCHAR(100) NOT NULL DEFAULT '',
  emoji        VARCHAR(16)  NOT NULL DEFAULT '',
  image_url    VARCHAR(200) NOT NULL DEFAULT '',
  is_sold_out  TINYINT(1)   NOT NULL DEFAULT 0,
  is_deleted   TINYINT(1)   NOT NULL DEFAULT 0,
  sort_order   INT          NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 영업일 (영업 시작 ~ 영업 종료 한 번이 1개 행)
--   is_open : 영업 중이면 1, 종료되면 NULL
--             UNIQUE 라서 "영업 중"인 날은 동시에 딱 하나만 존재할 수 있음
--   last_order_no : 그날 마지막으로 발급한 주문 번호 (모바일/현장 공통 순번)
CREATE TABLE IF NOT EXISTS business_days (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  opened_at      DATETIME(3) NOT NULL,
  closed_at      DATETIME(3) NULL,
  is_open        TINYINT(1)  NULL,
  last_order_no  INT         NOT NULL DEFAULT 0,
  UNIQUE KEY uq_business_days_open (is_open)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 주문
--   channel : MOBILE(손님 모바일) / ONSITE(현장 구두 주문을 운영자가 입력)
--   status  : RECEIVED(접수) → COOKING(조리 중) → READY(준비 완료) → PICKED_UP(수령 완료)
--             CANCELLED(취소)
--   payment_method : CARD / KAKAOPAY / TOSSPAY / NAVERPAY (모바일 테스트 결제)
--                    ONSITE (모바일 주문 후 트럭에서 결제) / COUNTER (현장 주문을 운영자가 입력)
--   refunded_at    : 환불한 시각 (환불 안 했으면 NULL). 환불된 주문은 매출에서 빠짐
--   customer_token : 모바일 주문한 손님 폰에만 알려 주는 비밀 값 (손님이 직접 주문 취소할 때 본인 확인용)
CREATE TABLE IF NOT EXISTS orders (
  id               BIGINT AUTO_INCREMENT PRIMARY KEY,
  business_day_id  INT          NOT NULL,
  order_no         INT          NOT NULL,
  channel          VARCHAR(10)  NOT NULL,
  status           VARCHAR(12)  NOT NULL DEFAULT 'RECEIVED',
  is_paid          TINYINT(1)   NOT NULL DEFAULT 0,
  payment_method   VARCHAR(20)  NOT NULL DEFAULT '',
  refunded_at      DATETIME(3)  NULL,
  customer_token   VARCHAR(64)  NOT NULL DEFAULT '',
  total_amount     INT          NOT NULL,
  memo             VARCHAR(100) NOT NULL DEFAULT '',
  created_at       DATETIME(3)  NOT NULL,
  updated_at       DATETIME(3)  NOT NULL,
  UNIQUE KEY uq_orders_day_no (business_day_id, order_no),
  KEY idx_orders_day_status (business_day_id, status),
  KEY idx_orders_created (created_at),
  CONSTRAINT fk_orders_day FOREIGN KEY (business_day_id) REFERENCES business_days(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 주문 상세 (메뉴 이름/가격은 주문 당시 값을 그대로 복사해서 저장)
CREATE TABLE IF NOT EXISTS order_items (
  id          BIGINT AUTO_INCREMENT PRIMARY KEY,
  order_id    BIGINT      NOT NULL,
  menu_id     INT         NOT NULL,
  menu_name   VARCHAR(30) NOT NULL,
  unit_price  INT         NOT NULL,
  quantity    INT         NOT NULL,
  KEY idx_order_items_order (order_id),
  CONSTRAINT fk_items_order FOREIGN KEY (order_id) REFERENCES orders(id),
  CONSTRAINT fk_items_menu  FOREIGN KEY (menu_id)  REFERENCES menus(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 메뉴 사진 (운영자가 올린 사진을 DB에 그대로 저장 → 서버를 바꿔도 사진이 남음)
--   사진은 브라우저에서 정사각형 480x480 JPEG로 줄여서 올라옴 (보통 50~100KB)
CREATE TABLE IF NOT EXISTS menu_images (
  menu_id     INT          PRIMARY KEY,
  mime        VARCHAR(30)  NOT NULL,
  data        MEDIUMBLOB   NOT NULL,
  updated_at  DATETIME(3)  NOT NULL,
  CONSTRAINT fk_menu_images_menu FOREIGN KEY (menu_id) REFERENCES menus(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 가게 설정 (바쁨 모드 등, 서버를 다시 켜도 유지)
--   busy_mode : '1' 이면 바쁨 모드 (모바일 주문 전에 20~30분 대기 안내), '0' 이면 꺼짐
CREATE TABLE IF NOT EXISTS store_settings (
  setting_key    VARCHAR(50)  PRIMARY KEY,
  setting_value  VARCHAR(200) NOT NULL,
  updated_at     DATETIME(3)  NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
