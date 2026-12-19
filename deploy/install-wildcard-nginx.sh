#!/usr/bin/env bash
# Install the wildcard tenant nginx site (443 + HTTP->HTTPS redirect) and
# reload nginx. Run on the production host from /srv/iquote after the
# certificate exists:
#
#   sudo bash deploy/issue-wildcard-ssl.sh
#   sudo bash deploy/install-wildcard-nginx.sh
#
# Safety: nginx is only reloaded if `nginx -t` passes. The previous site file
# is kept as a timestamped backup in /root so a bad roll-out can be undone by
# copying it back and reloading.
set -euo pipefail

DOMAIN="trendscore.co.ke"
CERT_NAME="trendscore.co.ke"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="${HERE}/nginx-wildcard.conf"
AVAIL="/etc/nginx/sites-available/iquote-wildcard.trendscore.co.ke"
ENABLED="/etc/nginx/sites-enabled/iquote-wildcard.trendscore.co.ke"
CERT="/etc/letsencrypt/live/${CERT_NAME}/fullchain.pem"

if [ "$(id -u)" -ne 0 ]; then
    echo "Run as root: sudo bash deploy/install-wildcard-nginx.sh" >&2
    exit 1
fi
[ -f "$SRC" ] || { echo "Missing $SRC" >&2; exit 1; }

if [ ! -f "$CERT" ] || ! openssl x509 -in "$CERT" -noout -checkend 0 >/dev/null 2>&1; then
    echo "Wildcard certificate ${CERT} is missing or expired." >&2
    echo "Run: sudo bash deploy/issue-wildcard-ssl.sh" >&2
    exit 1
fi
if ! openssl x509 -in "$CERT" -noout -text | grep -q "DNS:\*\.${DOMAIN}"; then
    echo "Certificate ${CERT} does not contain a *.${DOMAIN} SAN." >&2
    exit 1
fi

# The repo copy may live under /srv/iquote (root-owned) — make sure the
# installed copy is owned by root, like the other site files.
install -m 644 -o root -g root "$SRC" "${AVAIL}.new"
if [ -f "$AVAIL" ]; then
    cp -a "$AVAIL" "/root/iquote-wildcard.trendscore.co.ke.bak.$(date +%Y%m%d-%H%M%S)"
fi
mv "${AVAIL}.new" "$AVAIL"
ln -sfn "$AVAIL" "$ENABLED"

if ! nginx -t; then
    echo "nginx -t failed; restoring the previous site file." >&2
    # Best-effort restore; leave the backup on disk either way.
    BAK="$(ls -t /root/iquote-wildcard.trendscore.co.ke.bak.* 2>/dev/null | head -1 || true)"
    if [ -n "$BAK" ]; then cp -a "$BAK" "$AVAIL"; fi
    exit 1
fi

systemctl reload nginx
echo "Installed ${AVAIL} and reloaded nginx."
echo "Verify:"
echo "  echo | openssl s_client -connect 127.0.0.1:443 -servername nonexistent-tenant-zzz.${DOMAIN} 2>/dev/null | openssl x509 -noout -subject -ext subjectAltName"
echo "  curl -sk -o /dev/null -w '%{http_code}\\n' -H 'Host: nonexistent-tenant-zzz.${DOMAIN}' https://127.0.0.1/"
echo "  curl -s -o /dev/null -w '%{http_code} %{redirect_url}\\n' -H 'Host: nonexistent-tenant-zzz.${DOMAIN}' http://127.0.0.1/"
