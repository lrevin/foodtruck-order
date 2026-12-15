#!/usr/bin/env bash
# =====================================================
#  푸드트럭 주문 시스템 - EC2 한 번에 설치/실행 스크립트
#  (Amazon Linux 2023 기준)
#
#  처음 설치할 때도, 코드를 고친 뒤 다시 반영할 때도 이것 하나만 실행하면 됩니다.
#    bash setup.sh
# =====================================================
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/lrevin/foodtruck-order.git}"
APP_DIR="${APP_DIR:-$HOME/foodtruck-order}"
APP_NAME="foodtruck"

step() { echo; echo "========== $1 =========="; }
fail() { echo; echo "❌ $1"; exit 1; }

# ---------- 1. 기본 프로그램 (git, setcap) ----------
step "1/7 기본 프로그램 설치"
sudo dnf install -y -q git libcap >/dev/null
echo "✅ git 준비 완료"

# ---------- 2. Node.js 22 (nvm) ----------
step "2/7 Node.js 설치"
export NVM_DIR="$HOME/.nvm"
if [ ! -s "$NVM_DIR/nvm.sh" ]; then
  curl -fsSL -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash >/dev/null
fi
set +u  # nvm 은 set -u 와 같이 쓰면 오류가 나서 잠시 끔
# shellcheck disable=SC1091
. "$NVM_DIR/nvm.sh"
nvm install 22 >/dev/null
nvm alias default 22 >/dev/null
nvm use 22 >/dev/null
set -u
echo "✅ Node $(node -v) 준비 완료"

# ---------- 3. 코드 받기 / 최신으로 맞추기 ----------
step "3/7 코드 받기"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" pull --ff-only || fail "git pull 실패. $APP_DIR 에서 직접 고친 파일이 있는지 확인해 주세요."
  echo "✅ 최신 코드로 업데이트했어요"
else
  git clone "$REPO_URL" "$APP_DIR" || fail "코드를 못 받았어요. 저장소 주소($REPO_URL)와 Public 설정을 확인해 주세요."
  echo "✅ 코드 받기 완료"
fi
cd "$APP_DIR"

# ---------- 4. 설정 파일(.env) ----------
step "4/7 설정 입력"
ENV_FILE="server/.env"
USE_OLD="n"
if [ -f "$ENV_FILE" ]; then
  read -r -p "이전에 입력한 설정이 있어요. 그대로 쓸까요? (Y/n): " ans
  case "${ans:-Y}" in [nN]*) USE_OLD="n" ;; *) USE_OLD="y" ;; esac
fi

ask() { # ask 변수이름 "질문" "기본값"
  local __var="$1" __q="$2" __def="${3:-}" __v=""
  while true; do
    if [ -n "$__def" ]; then read -r -p "$__q [$__def]: " __v; __v="${__v:-$__def}"
    else read -r -p "$__q: " __v; fi
    if [ -z "$__v" ]; then echo "  → 비워 둘 수 없어요."; continue; fi
    case "$__v" in *\'*) echo "  → 작은따옴표(')는 쓸 수 없어요."; continue ;; esac
    printf -v "$__var" '%s' "$__v"; break
  done
}
ask_secret() { # ask_secret 변수이름 "질문"  (입력해도 화면에 안 보임)
  local __var="$1" __q="$2" __v="" __v2=""
  while true; do
    read -r -s -p "$__q: " __v; echo
    if [ -z "$__v" ]; then echo "  → 비워 둘 수 없어요."; continue; fi
    case "$__v" in *\'*) echo "  → 작은따옴표(')는 쓸 수 없어요."; continue ;; esac
    read -r -s -p "  한 번 더 입력: " __v2; echo
    if [ "$__v" != "$__v2" ]; then echo "  → 두 번 입력한 값이 달라요. 다시 입력해 주세요."; continue; fi
    printf -v "$__var" '%s' "$__v"; break
  done
}

if [ "$USE_OLD" = "n" ]; then
  echo "(입력 후 엔터. [ ] 안의 값은 그냥 엔터 치면 그대로 써요. 비밀번호는 입력해도 화면에 안 보여요.)"
  echo
  ask        DB_HOST        "RDS 엔드포인트 (foodtruck-db.xxxx.ap-northeast-2.rds.amazonaws.com)"
  ask        DB_USER        "RDS 마스터 사용자 이름" "admin"
  ask_secret DB_PASSWORD    "RDS 마스터 암호"
  ask        STORE_NAME     "가게 이름 (손님 화면 맨 위)" "행복 푸드트럭"
  ask_secret ADMIN_PASSWORD "운영자 화면 로그인 비밀번호 (새로 정하기)"
  JWT_SECRET="$(openssl rand -hex 32)"

  cat > "$ENV_FILE" <<EOF
PORT=80
STORE_NAME='$STORE_NAME'
ADMIN_PASSWORD='$ADMIN_PASSWORD'
JWT_SECRET='$JWT_SECRET'
DB_HOST='$DB_HOST'
DB_PORT=3306
DB_USER='$DB_USER'
DB_PASSWORD='$DB_PASSWORD'
DB_NAME=foodtruck
DB_SSL=true
EOF
  chmod 600 "$ENV_FILE"
  echo "✅ 설정 저장 완료 (server/.env)"
else
  echo "✅ 이전 설정 그대로 사용"
fi

# ---------- 5. 설치 + 화면 빌드 ----------
step "5/7 설치 + 화면 빌드 (1~3분 걸려요)"
npm install --prefix server --no-audit --no-fund --loglevel=error
npm install --prefix client --no-audit --no-fund --loglevel=error
npm run build --prefix client --silent >/dev/null
echo "✅ 빌드 완료"

# ---------- 6. 80번 포트 허용 + pm2로 실행 ----------
step "6/7 서버 실행"
sudo setcap 'cap_net_bind_service=+ep' "$(readlink -f "$(command -v node)")"
command -v pm2 >/dev/null 2>&1 || npm install -g pm2 --loglevel=error >/dev/null
if pm2 describe "$APP_NAME" >/dev/null 2>&1; then
  pm2 restart "$APP_NAME" --update-env >/dev/null
else
  pm2 start npm --name "$APP_NAME" --cwd "$APP_DIR" -- start >/dev/null
fi
pm2 save >/dev/null

# 재부팅해도 자동 실행
sudo env PATH="$PATH:$(dirname "$(command -v node)")" "$(command -v pm2)" startup systemd -u "$USER" --hp "$HOME" >/dev/null
pm2 save >/dev/null
echo "✅ pm2 등록 완료 (EC2를 재부팅해도 자동으로 켜져요)"

# ---------- 7. 잘 켜졌는지 확인 ----------
step "7/7 동작 확인"
OK="n"
for _ in $(seq 1 15); do
  if curl -fs http://localhost/api/health >/dev/null 2>&1; then OK="y"; break; fi
  sleep 2
done

if [ "$OK" != "y" ]; then
  echo "❌ 서버가 켜지지 않았어요. 아래 로그를 확인해 주세요."
  echo
  pm2 logs "$APP_NAME" --lines 25 --nostream || true
  echo
  echo "자주 있는 원인"
  echo "  · [DB 연결 실패] ETIMEDOUT → RDS 콘솔 > foodtruck-db > 작업 > 'EC2 연결 설정' 을 했는지 확인"
  echo "  · Access denied            → RDS 암호가 틀림. 이 스크립트를 다시 실행하고 'n' 을 눌러 다시 입력"
  echo "  · ENOTFOUND                → RDS 엔드포인트 주소 오타"
  exit 1
fi

TOKEN="$(curl -fs -X PUT http://169.254.169.254/latest/api/token -H 'X-aws-ec2-metadata-token-ttl-seconds: 60' || true)"
IP="$(curl -fs -H "X-aws-ec2-metadata-token: $TOKEN" http://169.254.169.254/latest/meta-data/public-ipv4 || true)"
IP="${IP:-<EC2 퍼블릭 IP>}"

echo
echo "🎉 설치 완료! 서버가 켜져 있어요."
echo
echo "  손님 화면   : http://$IP"
echo "  운영자 화면 : http://$IP/admin"
echo
echo "  · 코드를 고친 뒤 다시 반영: bash ~/setup.sh  (설정은 'Y' 로 그대로 사용)"
echo "  · 서버 로그 보기          : pm2 logs $APP_NAME"
