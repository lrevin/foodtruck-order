# 🚚 푸드트럭 주문 시스템

행사장 푸드트럭(트럭 1대, 메뉴 4종)을 위한 주문 시스템입니다.
구두 주문 때문에 생기던 문제(결제한 손님 누락, 주문 순서 헷갈림, 품절 안내 누락)를 해결합니다.

| 화면 | 주소 | 누가 |
|---|---|---|
| 메뉴 주문 | `/` | 손님 (휴대폰) |
| 주문 조회 | `/lookup` → `/order/M-012` | 손님 |
| 주문 관리 | `/admin` | 운영자 (태블릿/노트북) |
| 영업 결산 | `/admin/sales` | 운영자 |

---

## 1. 기능 정리

### 손님 (모바일 웹)
- 메뉴 4종을 담고 주문 → **주문번호(예: `M-012`)** 발급
- 운영자가 품절로 바꾸면 **새로고침 없이 즉시** 품절 표시 + 장바구니에서 자동으로 빠짐
- 품절된 메뉴는 서버에서도 한 번 더 막음 (품절 직후 주문 버튼을 눌러도 거절됨)
- 주문번호 입력 → **접수됨 → 조리 중 → 준비 완료** 단계가 실시간으로 바뀜 (준비 완료 시 진동)
- 영업 종료 상태면 주문 불가

### 운영자
- **주문 보드**: 접수됨 / 조리 중 / 준비 완료 3칸, 먼저 들어온 주문이 위
- 새 모바일 주문이 오면 **알림음 + 알림창**
- **현장 주문 입력**: 트럭 앞에서 말로 받은 주문을 버튼으로 입력 (기본 "결제 받음")
- **결제 확인 버튼**: 모바일 주문은 "미결제"로 들어오고, 돈을 받으면 눌러서 "결제 완료"
  - 미결제 주문을 수령 완료로 누르면 한 번 더 경고 → 결제 누락 방지
- **품절 스위치**: 누르는 즉시 모든 손님 화면에 반영
- 메뉴 이름·가격·설명 수정
- **손님용 QR 코드** 표시/인쇄 (트럭에 붙여 두기)
- 15분 넘게 처리 안 된 주문은 빨간 테두리
- **영업 시작 / 영업 종료** 버튼 (종료 시 끝나지 않은 주문·미결제 주문 경고)

### 영업 결산 화면
- 메뉴별 **판매 수량 / 판매 금액 / 매출 비중**
- 금일 **총 판매 수량, 총 매출, 주문 건수**(모바일/현장 구분), 취소 건수
- 미결제가 포함되어 있으면 경고
- 지난 영업일도 골라서 볼 수 있음, 인쇄/PDF 저장 가능

### 주문번호 규칙
| 경로 | 표기 | 예시 |
|---|---|---|
| 모바일 주문 | `M-번호` | M-001, M-003 |
| 현장 주문 | `T-번호` | T-002, T-004 |

- 번호는 **모바일/현장 상관없이 서버에 먼저 도착한 순서대로** 1, 2, 3 … 하나의 순번으로 매깁니다.
  → `M-007`과 `T-008`이 있으면 M-007 손님이 **반드시 먼저** 주문한 손님입니다.
- 동시에 여러 명이 주문해도 DB 잠금으로 줄을 세우기 때문에 번호가 겹치거나 순서가 뒤바뀌지 않습니다.
  (테스트: 40건 동시 주문 → 1~40번 중복 없이, 시간 순서와 번호 순서 일치)
- 영업 시작을 누를 때마다 1번부터 다시 시작합니다.

### 데이터 저장 (AWS RDS)
주문, 메뉴(품절 상태 포함), 영업 상태, 주문번호 순번이 모두 RDS MySQL에 저장됩니다.
**서버를 껐다 켜도** 진행 중이던 주문, 품절 상태, 다음 주문번호가 그대로 이어집니다.

---

## 2. 폴더 구조

```
C:\2224052-2
├─ README.md               ← 지금 이 파일
├─ package.json            ← 한 번에 설치/빌드/실행하는 명령 모음
├─ server\                 ← 서버 (Node.js + Express + Socket.IO + MySQL)
│  ├─ .env.example         ← 설정 예시 (복사해서 .env 로 사용)
│  ├─ sql\schema.sql       ← DB 테이블 (서버가 자동으로 만들어 줌)
│  └─ src\
│     ├─ index.js          ← 서버 시작
│     ├─ db.js             ← RDS 연결, 테이블 자동 생성, 기본 메뉴 등록
│     ├─ service.js        ← 핵심 로직 (주문번호, 품절, 상태, 결산)
│     ├─ routes.js         ← API 주소
│     ├─ realtime.js       ← 실시간 알림 (Socket.IO)
│     ├─ auth.js           ← 운영자 로그인
│     └─ errors.js
└─ client\                 ← 화면 (React + Vite)
   ├─ public\menu\         ← 메뉴 사진 4장
   └─ src\
      ├─ App.jsx           ← 화면 주소 연결
      ├─ styles.css        ← 디자인
      ├─ lib\              ← API 호출, 실시간 연결, 표시 도우미
      ├─ components\       ← 주문 카드, 품절 패널, 현장 주문 패널, QR, 메뉴 사진
      └─ pages\
         ├─ customer\      ← 손님 화면 (메뉴 주문, 주문 조회, 주문 상태)
         └─ admin\         ← 운영자 화면 (로그인, 주문 관리, 영업 결산)
```

### 전체 구조
```
 손님 휴대폰 ─┐                         ┌─ RDS (MySQL)
              ├─ http ─▶ EC2 (Node 서버) ┤   주문 / 메뉴 / 영업일 저장
 운영자 태블릿 ┘  ◀─ 실시간(Socket.IO) ─  └─
```

---

## 3. AWS에 올리기 (따라 하기)

> 순서: **① RDS 만들기 → ② EC2 만들기 → ③ 둘 연결 → ④ 코드 올리기 → ⑤ 실행**
> 리전은 모두 **서울(ap-northeast-2)** 로 통일하세요.

### ① RDS (MySQL) 만들기
RDS 콘솔 → **데이터베이스 생성**

| 항목 | 선택 |
|---|---|
| 생성 방식 | 표준 생성 |
| 엔진 | MySQL (버전 기본값) |
| 템플릿 | 프리 티어 |
| DB 인스턴스 식별자 | `foodtruck-db` |
| 마스터 사용자 이름 | `admin` |
| 자격 증명 관리 | 자체 관리 → 암호 직접 입력 (**메모해 두기**) |
| 인스턴스 | db.t4g.micro (또는 db.t3.micro) |
| 스토리지 자동 조정 | 체크 해제 |
| 컴퓨팅 리소스 | EC2 컴퓨팅 리소스에 연결 안 함 |
| 퍼블릭 액세스 | 아니요 |
| VPC 보안 그룹 | 새로 생성 → `foodtruck-db-sg` |
| 모니터링 | Performance Insights / 향상된 모니터링 체크 해제 |
| 추가 구성 → 초기 DB 이름 | `foodtruck` |

**데이터베이스 생성** → 5~10분 뒤 상태가 `사용 가능`이 되면
`foodtruck-db` 클릭 → **연결 & 보안** 탭의 **엔드포인트** 복사해 두기.

### ② EC2 만들기
EC2 콘솔 → **인스턴스 시작**

| 항목 | 선택 |
|---|---|
| 이름 | `foodtruck-server` |
| AMI | Amazon Linux 2023 (기본값) |
| 인스턴스 유형 | t3.micro (프리 티어) |
| 키 페어 | 새 키 페어 생성 (`foodtruck-key`) — 브라우저 접속만 할 거면 없어도 됨 |
| 네트워크 설정 → 보안 그룹 | 보안 그룹 생성, **SSH(22) 허용**, **인터넷에서 HTTP 트래픽 허용(80)** 체크 |
| 스토리지 | 8 GiB 그대로 |

**인스턴스 시작** 클릭.

> 💡 (추천) **탄력적 IP**를 하나 받아서 이 EC2에 연결해 두면, 서버를 껐다 켜도 주소가 안 바뀌어서
> 인쇄해 둔 QR 코드를 계속 쓸 수 있어요.
> EC2 콘솔 왼쪽 메뉴 → 탄력적 IP → 탄력적 IP 주소 할당 → 작업 → 탄력적 IP 주소 연결 → `foodtruck-server` 선택.

### ③ RDS ↔ EC2 연결 (버튼 한 번)
RDS 콘솔 → `foodtruck-db` 선택 → 오른쪽 위 **작업** → **EC2 연결 설정**
→ EC2 인스턴스 `foodtruck-server` 선택 → **계속** → **설정**

(이러면 EC2만 RDS의 3306 포트에 접속할 수 있게 보안 그룹이 자동으로 만들어져요.)

### ④ 코드를 GitHub에 올리기 (내 PC에서)
GitHub에서 새 저장소(예: `foodtruck-order`)를 **Public**으로 만든 뒤,
내 PC에서 **명령 프롬프트(cmd)** 를 열고 한 줄씩 붙여넣기:

```bat
cd C:\2224052-2
git init
git add .
git commit -m "푸드트럭 주문 시스템"
git branch -M main
git remote add origin https://github.com/lrevin/foodtruck-order.git
git push -u origin main
```

> `.env`(비밀번호 파일)는 `.gitignore` 에 들어 있어서 GitHub에 올라가지 않아요.

### ⑤ EC2에서 실행하기
EC2 콘솔 → `foodtruck-server` 선택 → **연결** → **EC2 Instance Connect** → **연결**
(브라우저에 검은 터미널 창이 열려요.) 아래를 **블록마다 통째로** 붙여넣고 엔터.

**5-1. 프로그램 설치 (Node.js 22, git)**
```bash
sudo dnf install -y git
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
source ~/.bashrc
nvm install 22
node -v
```
→ `v22.x.x` 가 나오면 성공.

**5-2. 코드 받기**
```bash
cd ~
git clone https://github.com/lrevin/foodtruck-order.git
cd foodtruck-order
```

**5-3. 설정 파일 만들기**
```bash
cp server/.env.example server/.env
nano server/.env
```
편집기가 열리면 아래 값들을 바꾸세요. (방향키로 이동)

```
PORT=80
STORE_NAME=우리 가게 이름
ADMIN_PASSWORD=운영자가 쓸 비밀번호
JWT_SECRET=아무 영어+숫자 긴 문자열
DB_HOST=①에서 복사한 RDS 엔드포인트
DB_USER=admin
DB_PASSWORD=①에서 정한 RDS 마스터 암호
DB_NAME=foodtruck
DB_SSL=true
```
저장: `Ctrl + O` → `엔터` → 나가기: `Ctrl + X`

**5-4. 설치 + 화면 빌드**
```bash
npm run setup
```

**5-5. 80번 포트 사용 허용 (한 번만)**
```bash
sudo setcap 'cap_net_bind_service=+ep' "$(readlink -f "$(which node)")"
```

**5-6. 서버 실행 (pm2: 꺼져도 자동으로 다시 켜 줌)**
```bash
npm install -g pm2
pm2 start npm --name foodtruck -- start
pm2 logs foodtruck --lines 20
```
로그에 아래 두 줄이 보이면 성공! (`Ctrl + C` 로 로그 보기만 끝내기, 서버는 계속 켜져 있음)
```
[DB] 연결 완료: foodtruck-db.xxxx... / foodtruck
[서버 실행] http://localhost:80  (운영자 화면: /admin)
```

**5-7. EC2를 재부팅해도 자동 실행되게**
```bash
pm2 save
pm2 startup
```
→ 화면에 `sudo env PATH=...` 로 시작하는 긴 줄이 나오면, **그 줄을 그대로 복사해서 붙여넣고 엔터.**

### ⑥ 접속해 보기
EC2 콘솔에서 `foodtruck-server`의 **퍼블릭 IPv4 주소** 확인 (예: `3.38.12.34`)

| 화면 | 주소 |
|---|---|
| 손님 | `http://3.38.12.34` |
| 운영자 | `http://3.38.12.34/admin` |

운영자 화면 → 로그인 → **영업 시작** → 휴대폰으로 손님 주소 접속해서 주문해 보기.
운영자 화면의 **손님용 QR** 버튼을 누르면 휴대폰으로 바로 찍을 수 있는 QR이 나와요.

---

## 4. 코드 고친 뒤 서버에 다시 반영하기

내 PC (cmd):
```bat
cd C:\2224052-2
git add .
git commit -m "수정 내용"
git push
```
EC2 터미널:
```bash
cd ~/foodtruck-order
git pull
npm run setup
pm2 restart foodtruck
```

---

## 5. (선택) 내 PC에서 먼저 돌려 보기

내 PC에 MySQL이 있을 때만 해당돼요. (RDS는 퍼블릭 액세스를 껐기 때문에 내 PC에서는 접속이 안 돼요.)

1. `server\.env.example` 을 복사해서 `server\.env` 로 이름 바꾸고
   `DB_HOST=127.0.0.1`, `DB_USER`/`DB_PASSWORD` 는 내 MySQL 계정, `DB_SSL=false`, `PORT=4000`
2. cmd 창 1:
   ```bat
   cd C:\2224052-2
   npm run setup
   npm start
   ```
3. 브라우저에서 `http://localhost:4000` (손님), `http://localhost:4000/admin` (운영자)

화면 코드를 고치면서 바로바로 보고 싶으면 cmd 창 2에서:
```bat
cd C:\2224052-2\client
npm run dev
```
→ `http://localhost:5173` (저장할 때마다 자동 새로고침)

---

## 6. 메뉴 사진 바꾸기

사진은 `client\public\menu` 폴더에 있어요. (모든 메뉴가 같은 크기의 정사각형으로 보이도록 화면에서 가운데 기준으로 맞춰 잘라 줘요.)

| 메뉴 | 파일 |
|---|---|
| 치즈 핫도그 | `hotdog.jpg` |
| 회오리 감자 | `potato.jpg` |
| 닭꼬치 | `skewer.jpg` |
| 레몬에이드 | `lemonade.jpg` |

새 사진으로 바꾸려면 **같은 이름**으로 덮어쓰고 4장(코드 고친 뒤 다시 반영하기)대로 올리면 끝이에요.
정사각형(예: 480×480)으로 잘라서 넣으면 가장 깔끔하게 보여요.

---

## 7. API 목록

| 방법 | 주소 | 설명 | 로그인 |
|---|---|---|---|
| GET | `/api/store` | 가게 이름, 영업 중 여부 | |
| GET | `/api/menus` | 메뉴 + 품절 여부 | |
| POST | `/api/orders` | 모바일 주문 `{items:[{menuId,quantity}], memo}` | |
| GET | `/api/orders/lookup/:code` | 주문번호로 상태 조회 (`M-012`, `12` 모두 가능) | |
| POST | `/api/admin/login` | `{password}` → 토큰 | |
| GET | `/api/admin/orders` | 오늘 주문 목록 | ✅ |
| POST | `/api/admin/orders` | 현장 주문 `{items, isPaid, memo}` | ✅ |
| PATCH | `/api/admin/orders/:id/status` | `{status}` RECEIVED/COOKING/READY/PICKED_UP/CANCELLED | ✅ |
| PATCH | `/api/admin/orders/:id/paid` | `{isPaid}` | ✅ |
| PATCH | `/api/admin/menus/:id` | `{isSoldOut, name, price, description, emoji}` | ✅ |
| POST | `/api/admin/business-day/open` | 영업 시작 | ✅ |
| POST | `/api/admin/business-day/close` | 영업 종료 | ✅ |
| GET | `/api/admin/business-days` | 영업일 목록 | ✅ |
| GET | `/api/admin/sales/:dayId` | 영업 결산 | ✅ |

실시간 이벤트 (Socket.IO): `menus:updated`, `store:updated`, `order:created`(운영자), `order:updated`

---

## 8. 문제 해결

| 증상 | 해결 |
|---|---|
| `[DB 연결 실패] connect ETIMEDOUT` | ③ RDS↔EC2 연결 설정을 했는지, `DB_HOST` 가 엔드포인트와 같은지 확인 |
| `Access denied for user 'admin'` | `server/.env` 의 `DB_PASSWORD` 확인 |
| `EACCES: permission denied 0.0.0.0:80` | 5-5 명령을 다시 실행 (nvm으로 node를 새로 깔았으면 다시 해야 함) |
| 브라우저에서 접속이 안 됨 | EC2 보안 그룹 인바운드에 HTTP(80) 이 있는지, 주소를 `https://` 가 아니라 `http://` 로 입력했는지 |
| 운영자 화면에 새 주문 알림음이 안 남 | 운영자 화면을 연 뒤 아무 곳이나 한 번 클릭 (브라우저 정책) |
| 서버 상태 보기 | `pm2 status`, `pm2 logs foodtruck` |

---

## 9. 다음에 추가하면 좋은 것
- 모바일 선결제 (토스페이먼츠 등 PG 연동) → 지금은 "주문 후 트럭에서 결제" 방식
- HTTPS (도메인 + 인증서) → 지금은 http
- 메뉴별 재고 수량 (0개가 되면 자동 품절)
- React Native 앱 (지금 모바일 웹으로도 충분히 동작해서 우선 웹으로 구현)
