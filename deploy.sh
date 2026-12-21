#!/usr/bin/env bash
# Canli sunucuda calistir (guzelteknoloji-b2b kullanicisiyla):
#   bash /home/guzelteknoloji-b2b/repo/deploy.sh

set -euo pipefail

# PM2 surecinin yanlislikla root altina dusmemesi icin koruma
if [ "$(id -u)" -eq 0 ]; then
  echo "HATA: Bu script root olarak calistirilmamalidir! 'guzelteknoloji-b2b' kullanicisiyla calistirin." >&2
  exit 1
fi

# NVM ve Node 22 / PM2 yollarini yukle
export NVM_DIR="$HOME/.nvm"
if [ -s "$NVM_DIR/nvm.sh" ]; then
  # shellcheck disable=SC1090
  source "$NVM_DIR/nvm.sh"
fi
export PATH="$HOME/.nvm/versions/node/v22.22.2/bin:/usr/local/bin:$PATH"

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LIVE_DIR="/home/guzelteknoloji-b2b/htdocs/b2b.guzelteknoloji.com"
PM2_NAME="b2b-backend"

if [ ! -f "$LIVE_DIR/backend/.env" ]; then
  echo "HATA: $LIVE_DIR/backend/.env bulunamadi. Islem durduruldu." >&2
  exit 1
fi

echo "===== Bostan B2B Deploy ====="
echo "Repo : $REPO_DIR"
echo "Canli: $LIVE_DIR"
echo "PM2  : $PM2_NAME"
echo ""

echo "[1/5] Git'ten son surum cekiliyor..."
cd "$REPO_DIR"
git fetch origin main
git pull --ff-only origin main
echo "Aktif commit: $(git log -1 --oneline)"

echo "[2/5] Frontend bagimliliklari yukleniyor ve build aliniyor..."
npm install --no-audit --no-fund
npm run build
if [ ! -f "$REPO_DIR/frontend/index.html" ]; then
  echo "HATA: Build ciktisi ($REPO_DIR/frontend/index.html) olusmadi!" >&2
  exit 1
fi

echo "[3/5] Frontend canli klasore aktariliyor..."
mkdir -p "$LIVE_DIR/frontend"
rsync -a --delete "$REPO_DIR/frontend/" "$LIVE_DIR/frontend/"

echo "[4/5] Backend dosyalari aktariliyor (.env ve uploads korunur)..."
mkdir -p "$LIVE_DIR/backend"
rsync -a --delete \
  --exclude='.env' \
  --exclude='.env.*' \
  --exclude='uploads/' \
  --exclude='node_modules/' \
  --exclude='email-count.json' \
  --exclude='*.log' \
  "$REPO_DIR/backend/" "$LIVE_DIR/backend/"

cd "$LIVE_DIR/backend"
npm install --omit=dev --no-audit --no-fund

echo "[5/5] Backend yeniden baslatiliyor ve kontrol ediliyor..."
if pm2 describe "$PM2_NAME" >/dev/null 2>&1; then
  pm2 restart "$PM2_NAME" --update-env
else
  pm2 start "$LIVE_DIR/backend/server.js" --name "$PM2_NAME"
fi
pm2 save

sleep 2
HEALTH="$(curl -fsS http://127.0.0.1:3000/api/health || true)"
echo "Health: ${HEALTH:-YANIT YOK}"
if [[ "$HEALTH" != *'"ok":true'* ]]; then
  echo "UYARI: Saglik kontrolu beklenen yaniti vermedi! Son loglar:" >&2
  pm2 logs "$PM2_NAME" --lines 25 --nostream >&2 || true
  exit 1
fi

echo ""
echo "===== Deploy basariyla tamamlandi! ====="
pm2 status "$PM2_NAME"
