#!/usr/bin/env bash
# =============================================================
# iQuote — Resend Webhook Setup
# =============================================================
# Run ON the production server (as a user that can write .env.prod).
#
# Usage:
#   bash deploy/setup-resend-webhook.sh
#
# Why this exists:
#   The application learns the real fate of an email only from the provider's
#   webhook: delivered, bounced, or suppressed. Without it, a delivery that the
#   provider accepted but never sent stays marked "Sent" forever and nobody
#   notices the customer never received anything.
#
#   This script creates (or reuses) the Resend webhook for the platform URL,
#   writes the signing secret into .env.prod, and makes sure docker-compose
#   passes RESEND_WEBHOOK_SECRET through to the api container.
# =============================================================

set -euo pipefail

REPO_DIR="${REPO_DIR:-/srv/iquote}"
ENV_FILE="${ENV_FILE:-${REPO_DIR}/.env.prod}"
COMPOSE_FILE="${COMPOSE_FILE:-docker-compose.prod.yml}"
PLATFORM_URL="${PLATFORM_URL:-https://iquote.trendscore.co.ke}"
WEBHOOK_URL="${PLATFORM_URL}/api/webhooks/resend"

echo "=== iQuote Resend Webhook Setup ==="
echo "  Repo:   ${REPO_DIR}"
echo "  Env:    ${ENV_FILE}"
echo "  Target: ${WEBHOOK_URL}"
echo ""

if [ ! -f "${ENV_FILE}" ]; then
    echo "  ERROR: ${ENV_FILE} not found. Run from the server where the app is deployed."
    exit 1
fi

cd "${REPO_DIR}"

RESEND_API_KEY="$(grep -E '^RESEND_API_KEY=' "${ENV_FILE}" | cut -d= -f2- || true)"
if [ -z "${RESEND_API_KEY}" ]; then
    echo "  ERROR: RESEND_API_KEY is not set in ${ENV_FILE}."
    exit 1
fi

# ---- 1. Look for an existing webhook on the target URL ----
echo "[1/3] Checking for an existing webhook..."
EXISTING_SECRET=""
EXISTING_ID=""
CREATE_JSON="$(curl -s -m 30 -X POST 'https://api.resend.com/webhooks' \
    -H "Authorization: Bearer ${RESEND_API_KEY}" \
    -H 'Content-Type: application/json' \
    -d "{\"endpoint\":\"${WEBHOOK_URL}\",\"events\":[\"email.sent\",\"email.delivered\",\"email.bounced\",\"email.suppressed\",\"email.failed\"]}" 2>/dev/null || echo '')"

# The create call returns the secret on first creation. A second call for the
# same endpoint fails with "already exists", in which case we read the secret
# back from the webhook list instead.
NEW_SECRET="$(printf '%s' "${CREATE_JSON}" | python3 -c "
import json,sys
try:
    body = json.load(sys.stdin)
    print(body.get('signing_secret') or body.get('secret') or '')
except Exception:
    print('')
" 2>/dev/null || echo '')"

if [ -n "${NEW_SECRET}" ]; then
    echo "  Created a new webhook for ${WEBHOOK_URL}."
    SECRET="${NEW_SECRET}"
else
    echo "  A webhook already exists for this endpoint (or the provider refused the create)."
    LIST_ALL="$(curl -s -m 30 -H "Authorization: Bearer ${RESEND_API_KEY}" 'https://api.resend.com/webhooks' 2>/dev/null || echo '')"
    SECRET="$(printf '%s' "${LIST_ALL}" | python3 -c "
import json,sys
try:
    rows = json.load(sys.stdin).get('data') or []
except Exception:
    rows = []
target = '${WEBHOOK_URL}'
for row in rows:
    if row.get('endpoint') == target:
        print(row.get('signing_secret') or row.get('secret') or '')
        break
" 2>/dev/null || echo '')"
    if [ -z "${SECRET}" ]; then
        echo ""
        echo "  ERROR: could not read a signing secret for ${WEBHOOK_URL}."
        echo "  The webhook list hides secrets for webhooks created in another session."
        echo "  Delete the existing webhook in the Resend dashboard and run this again,"
        echo "  or paste the secret manually:"
        echo "    RESEND_WEBHOOK_SECRET=<secret>  in ${ENV_FILE}"
        exit 1
    fi
    echo "  Reusing the existing webhook."
fi

# ---- 2. Write the secret into .env.prod ----
echo "[2/3] Writing RESEND_WEBHOOK_SECRET into ${ENV_FILE}..."
cp "${ENV_FILE}" "${ENV_FILE}.bak.$(date -u +%Y%m%dT%H%M%SZ)"
if grep -qE '^RESEND_WEBHOOK_SECRET=' "${ENV_FILE}"; then
    python3 - "${ENV_FILE}" "${SECRET}" <<'PY'
import io, sys
path, secret = sys.argv[1], sys.argv[2]
lines = io.open(path, encoding='utf-8').read().splitlines(True)
out = []
for line in lines:
    if line.startswith('RESEND_WEBHOOK_SECRET='):
        out.append('RESEND_WEBHOOK_SECRET=' + secret + '\n')
    else:
        out.append(line)
io.open(path, 'w', encoding='utf-8', newline='').writelines(out)
PY
else
    printf 'RESEND_WEBHOOK_SECRET=%s\n' "${SECRET}" >> "${ENV_FILE}"
fi
echo "  Saved (previous file kept as a .bak)."

# ---- 3. Make sure compose passes it through ----
echo "[3/3] Checking docker-compose.prod.yml passes the secret to the api container..."
if grep -q 'RESEND_WEBHOOK_SECRET' "${COMPOSE_FILE}"; then
    echo "  Already passed through."
else
    echo "  ERROR: ${COMPOSE_FILE} does not pass RESEND_WEBHOOK_SECRET to the api service."
    echo "  Add this line under the api service's 'environment:' block:"
    echo "      RESEND_WEBHOOK_SECRET: \${RESEND_WEBHOOK_SECRET:-}"
    exit 1
fi

echo ""
echo "=== Done. Restart the api container to pick up the secret ==="
echo "  cd ${REPO_DIR} && docker compose -f ${COMPOSE_FILE} up -d api"
echo ""
echo "Then confirm the provider can reach the endpoint:"
echo "  curl -s https://api.resend.com/webhooks -H \"Authorization: Bearer \$RESEND_API_KEY\""
