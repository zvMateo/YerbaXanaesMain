#!/usr/bin/env bash
# Entorno de QA LOCAL aislado (DB propia, mails capturados, credenciales TEST).
# Guía completa: docs/qa-local-staging.md
#
#   ./scripts/qa-local.sh init        # crea el archivo de variables (plantilla)
#   ./scripts/qa-local.sh infra       # DB Postgres + Mailpit en Docker, migra y siembra
#   ./scripts/qa-local.sh api         # API (desde un cwd vacío: NO lee apps/api/.env)
#   ./scripts/qa-local.sh ecommerce   # tienda en :3000
#   ./scripts/qa-local.sh backoffice  # admin en :3002
#   ./scripts/qa-local.sh admin       # crea el usuario admin local
#   ./scripts/qa-local.sh tunnel      # URL pública temporal -> API (para el webhook de MP)
#   ./scripts/qa-local.sh down        # baja y BORRA DB + Mailpit de QA
#
# Aislamiento: todas las variables salen de QA_ENV_FILE
# (default ~/.config/yerbaxanaes/qa-local.env, fuera del repo). Los .env reales
# del repo (con credenciales de producción) no se leen para la API.
set -euo pipefail

cd "$(dirname "$0")/.."
ROOT="$PWD"

ENV_FILE="${QA_ENV_FILE:-$HOME/.config/yerbaxanaes/qa-local.env}"
DB_CONTAINER=yerba-qa-db
MAIL_CONTAINER=yerba-qa-mailpit
DB_PORT=5437
SMTP_PORT=1026
MAIL_UI_PORT=8026
QA_DB_URL="postgresql://qa:qa@localhost:${DB_PORT}/yerba_qa"

say() { printf '\033[1;32m==> %s\033[0m\n' "$1"; }
die() { printf '\033[1;31m%s\033[0m\n' "$1" >&2; exit 1; }

write_template() {
  mkdir -p "$(dirname "$ENV_FILE")"
  [[ -e "$ENV_FILE" ]] && die "Ya existe $ENV_FILE (no lo piso). Editalo a mano."
  umask 077
  cat > "$ENV_FILE" <<EOF
# ---- QA local YerbaXanaes. Archivo FUERA del repo: no lo commitees. ----
# Completar SOLO con credenciales de PRUEBA de Mercado Pago (usuario vendedor de prueba).

# Base de datos propia de QA (la crea ./scripts/qa-local.sh infra)
DATABASE_URL=${QA_DB_URL}

# --- Mercado Pago (PRUEBA) ---
MP_ACCESS_TOKEN=
NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY=
# Secret que muestra el panel de MP al configurar el webhook con la URL del túnel
MP_WEBHOOK_SECRET=

# --- URLs locales ---
NODE_ENV=development
PORT=3001
API_URL=http://localhost:3001
NEXT_PUBLIC_API_URL=http://localhost:3001
FRONTEND_URL=http://localhost:3000
BACKOFFICE_URL=http://localhost:3002
NEXT_PUBLIC_SITE_URL=http://localhost:3000
ALLOWED_ORIGINS=http://localhost:3000,http://localhost:3002
REVALIDATE_SECRET=qa-local-revalidate-secret

# --- Backoffice ---
BETTER_AUTH_SECRET=qa-local-better-auth-secret-0123456789abcdef
BETTER_AUTH_BASE_URL=http://localhost:3002
NEXT_PUBLIC_APP_URL=http://localhost:3002
ADMIN_EMAILS=admin-qa@yerbaxanaes.test
ADMIN_EMAIL=admin-qa@yerbaxanaes.test
ADMIN_PASSWORD=cambiame-qa-12345
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=

# --- Mails: Mailpit local (UI: http://localhost:${MAIL_UI_PORT}). Nada sale a internet. ---
SMTP_HOST=localhost
SMTP_PORT=${SMTP_PORT}
SMTP_SECURE=false
SMTP_USER=qa
SMTP_PASS=qa
EMAIL_FROM="YerbaXanaes QA <qa@yerbaxanaes.test>"
ORDER_NOTIFY_EMAIL=duena-qa@yerbaxanaes.test
RESEND_API_KEY=

# Opcional: acelerar el caso B03 (carrito abandonado -> CANCELLED) de 15 a 1 minuto
# MP_CART_ABANDONED_TTL_MINUTES=1

# --- Servicios que en QA van vacíos (si no, un .env real podría completarlos) ---
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
SENTRY_DSN=
NEXT_PUBLIC_SENTRY_DSN=
# MiCorreo: vacío = sin cotización real (el checkout cae a cotización manual).
# Solo para probar cotización/sucursales: credenciales PROD de la clienta, SOLO LECTURA.
# NUNCA importar envíos desde acá.
CA_ENVIRONMENT=PROD
CA_USER_TOKEN=
CA_PASSWORD_TOKEN=
CA_EMAIL=
CA_PASSWORD=
CA_CUSTOMER_ID=
CA_POSTAL_CODE_ORIGIN=
EOF
  say "Creado $ENV_FILE (permisos 600). Completá MP_ACCESS_TOKEN y NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY."
}

load_env() {
  [[ -f "$ENV_FILE" ]] || die "No existe $ENV_FILE. Corré: ./scripts/qa-local.sh init"
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a

  # Guardas de aislamiento
  [[ "${DATABASE_URL:-}" == *"localhost:${DB_PORT}/"* ]] \
    || die "DATABASE_URL debe apuntar a la DB de QA (localhost:${DB_PORT}). Valor actual no permitido."
  [[ "${NODE_ENV:-}" != "production" ]] || die "NODE_ENV=production no está permitido en QA local."
}

mp_check() {
  if [[ -z "${MP_ACCESS_TOKEN:-}" ]]; then
    printf '\033[1;33m[aviso] MP_ACCESS_TOKEN vacío: los pagos con MP no van a funcionar.\033[0m\n'
    return
  fi
  # El prefijo es la señal confiable: TEST- = sandbox, APP_USR- = producción.
  # (Con credenciales TEST- de la app de la clienta, /users/me devuelve el nombre
  # de SU cuenta, no un TESTUSER; por eso no se valida por nickname.)
  if [[ "${MP_ACCESS_TOKEN}" != TEST-* ]]; then
    die "MP_ACCESS_TOKEN no empieza con TEST-: parece una credencial de PRODUCCIÓN. Frenado por seguridad."
  fi
  if [[ "${NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY:-}" != TEST-* ]]; then
    die "NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY no empieza con TEST-. Frenado por seguridad."
  fi
  local nick
  nick=$(curl -fsS -m 10 -H "Authorization: Bearer ${MP_ACCESS_TOKEN}" \
    https://api.mercadopago.com/users/me 2>/dev/null \
    | grep -oE '"nickname":"[^"]*"' | head -1 | cut -d'"' -f4 || true)
  if [[ -z "$nick" ]]; then
    printf '\033[1;33m[aviso] No pude validar el token de MP (token inválido o sin red).\033[0m\n'
  else
    say "Token de MP OK: credencial TEST- (cuenta '$nick')"
  fi
}

cmd_infra() {
  load_env
  say "Postgres de QA (:${DB_PORT})"
  docker inspect "$DB_CONTAINER" >/dev/null 2>&1 || docker run -d --name "$DB_CONTAINER" \
    -p "127.0.0.1:${DB_PORT}:5432" \
    -e POSTGRES_USER=qa -e POSTGRES_PASSWORD=qa -e POSTGRES_DB=yerba_qa \
    postgres:16-alpine >/dev/null
  docker start "$DB_CONTAINER" >/dev/null
  until docker exec "$DB_CONTAINER" pg_isready -U qa -d yerba_qa >/dev/null 2>&1; do sleep 1; done

  say "Mailpit (SMTP :${SMTP_PORT}, UI http://localhost:${MAIL_UI_PORT})"
  docker inspect "$MAIL_CONTAINER" >/dev/null 2>&1 || docker run -d --name "$MAIL_CONTAINER" \
    -p "127.0.0.1:${SMTP_PORT}:1025" -p "127.0.0.1:${MAIL_UI_PORT}:8025" \
    -e MP_SMTP_AUTH_ACCEPT_ANY=1 -e MP_SMTP_AUTH_ALLOW_INSECURE=1 \
    axllent/mailpit >/dev/null
  docker start "$MAIL_CONTAINER" >/dev/null

  say "Migraciones + seed de demo"
  (cd apps/api && bunx prisma generate && bunx prisma migrate deploy && bun run seed:demo)
  say "Listo. Siguiente: ./scripts/qa-local.sh api"
}

cmd_api() {
  load_env
  mp_check
  say "Compilando API"
  (cd apps/api && bun run build)
  # cwd vacío => ConfigModule no encuentra .env y NO carga credenciales reales.
  local run_dir="$HOME/.cache/yerbaxanaes-qa-run"
  mkdir -p "$run_dir"
  cd "$run_dir"
  say "API en http://localhost:${PORT:-3001} (cwd aislado: $run_dir)"
  exec node "$ROOT/apps/api/dist/main"
}

cmd_ecommerce() { load_env; cd apps/ecommerce; exec bun run dev; }
cmd_backoffice() { load_env; cd apps/backoffice; exec bun run dev; }

cmd_admin() {
  load_env
  # NODE_ENV=development: en producción el alta por email está cerrada a propósito.
  (cd apps/backoffice && NODE_ENV=development bun run scripts/create-admin.ts)
}

cmd_tunnel() {
  say "Túnel público -> http://localhost:${PORT:-3001} (Ctrl+C para cortar)"
  say "Copiá la URL https://*.trycloudflare.com y configurala en MP como: <URL>/payments/webhook"
  exec docker run --rm --network host cloudflare/cloudflared:latest \
    tunnel --no-autoupdate --url "http://localhost:${PORT:-3001}"
}

cmd_down() {
  say "Borrando contenedores de QA (DB y Mailpit)"
  docker rm -f "$DB_CONTAINER" "$MAIL_CONTAINER" >/dev/null 2>&1 || true
}

case "${1:-}" in
  init) write_template ;;
  infra) cmd_infra ;;
  api) cmd_api ;;
  ecommerce) cmd_ecommerce ;;
  backoffice) cmd_backoffice ;;
  admin) cmd_admin ;;
  tunnel) cmd_tunnel ;;
  down) cmd_down ;;
  *) sed -n '2,16p' "$0"; exit 1 ;;
esac
