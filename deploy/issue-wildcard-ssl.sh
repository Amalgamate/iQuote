#!/usr/bin/env bash
# Issue the Let's Encrypt wildcard certificate for *.trendscore.co.ke.
#
# Uses DNS-01, because that is the only challenge that can authorise a wildcard
# name. DNS for trendscore.co.ke is served by Cloudoon, which has no scriptable
# API on this host, so the flow is:
#
#   1. certbot runs with deploy/certbot-dns-auth-hook.sh
#   2. the hook prints the TXT value to add in the Cloudoon DNS panel and waits
#      until it is visible in DNS
#   3. certbot completes the challenge and writes
#      /etc/letsencrypt/live/trendscore.co.ke/{fullchain,privkey}.pem
#   4. the renewal profile remembers the hooks, so `certbot renew` (the
#      certbot.timer) re-runs them every ~60 days. Renewal still needs the
#      operator to add the new TXT value the hook prints — without a Cloudoon
#      API that is unavoidable. Add a Cloudoon DNS plugin later to make
#      renewal fully unattended.
#
# Run from /srv/iquote on the production host:
#   sudo bash deploy/issue-wildcard-ssl.sh
set -euo pipefail

DOMAIN="trendscore.co.ke"
CERT_NAME="trendscore.co.ke"
EMAIL="admin@trendscore.co.ke"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
AUTH_HOOK="${HERE}/certbot-dns-auth-hook.sh"
CLEANUP_HOOK="${HERE}/certbot-dns-cleanup-hook.sh"

if [ "$(id -u)" -ne 0 ]; then
    echo "Run as root: sudo bash deploy/issue-wildcard-ssl.sh" >&2
    exit 1
fi

[ -f "$AUTH_HOOK" ]    || { echo "Missing $AUTH_HOOK" >&2; exit 1; }
[ -f "$CLEANUP_HOOK" ] || { echo "Missing $CLEANUP_HOOK" >&2; exit 1; }
chmod +x "$AUTH_HOOK" "$CLEANUP_HOOK"

# Refuse to overwrite a valid certificate by accident. certbot renew is the
# right tool once it exists; this script is for the first issuance or a forced
# re-issue after expiry.
if [ -f "/etc/letsencrypt/live/${CERT_NAME}/fullchain.pem" ] \
   && openssl x509 -in "/etc/letsencrypt/live/${CERT_NAME}/fullchain.pem" -noout -checkend 86400 >/dev/null 2>&1; then
    echo "Certificate ${CERT_NAME} already exists and is valid; nothing to do."
    echo "To force a re-issue: sudo certbot certonly --force-renewal ... (see below)"
    exit 0
fi

echo "=== Wildcard certificate: *.${DOMAIN} + ${DOMAIN} ==="
echo ""
echo "  certbot will print a TXT value to add in the Cloudoon DNS panel:"
echo "    Type:  TXT"
echo "    Name:  _acme-challenge.${DOMAIN}"
echo "    Value: <printed by the hook>"
echo "  The hook waits up to 20 minutes for the record to appear."
echo ""

# -d "${DOMAIN}" (the apex) is included alongside the wildcard so the cert
# also covers https://trendscore.co.ke if the apex A record is ever pointed at
# this server. DNS-01 never validates A records, so the fact that the apex
# currently points at another provider does not affect issuance.
certbot certonly \
    --cert-name "$CERT_NAME" \
    --manual \
    --preferred-challenges dns \
    --agree-tos \
    --email "$EMAIL" \
    -d "*.${DOMAIN}" \
    -d "${DOMAIN}" \
    --manual-auth-hook "$AUTH_HOOK" \
    --manual-cleanup-hook "$CLEANUP_HOOK" \
    --non-interactive

echo ""
echo "=== Certificate issued: /etc/letsencrypt/live/${CERT_NAME} ==="
echo ""
echo "Next: install deploy/nginx-wildcard.conf (443 block) and reload nginx:"
echo "  sudo bash deploy/install-wildcard-nginx.sh"
echo ""
echo "Test renewal without touching the live cert:"
echo "  sudo certbot renew --cert-name ${CERT_NAME} --dry-run"
