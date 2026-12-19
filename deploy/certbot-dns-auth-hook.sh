#!/usr/bin/env bash
# DNS-01 auth hook for the Let's Encrypt wildcard certificate of *.trendscore.co.ke.
#
# Let's Encrypt validates a DNS-01 challenge by querying the TXT record
# _acme-challenge.<domain> for CERTBOT_VALIDATION. Cloudoon has no scriptable DNS
# API on the host, so the operator adds that record once in the Cloudoon DNS
# panel. This hook prints the exact record and then polls public DNS until the
# value is visible, at which point certbot proceeds to ask Let's Encrypt to
# validate.
#
# Renewal re-runs the same hook every ~60 days (certbot.timer). The manual-auth-hook
# and manual-cleanup-hook are stored in /etc/letsencrypt/renewal/trendscore.co.ke.conf,
# so renewal does not need anything else from the operator beyond adding the new
# TXT value that this hook prints (the old value stays valid until removed).
#
# Exit 0 as soon as the value is seen. Exit 1 if it never appears so certbot
# fails loudly instead of waiting on the CA.

set -uo pipefail

DOMAIN="${CERTBOT_DOMAIN:-trendscore.co.ke}"
VALUE="${CERTBOT_VALIDATION:-}"
RECORD="_acme-challenge.${DOMAIN}"

if [ -z "$VALUE" ]; then
    echo "DNS auth hook: CERTBOT_VALIDATION is empty; nothing to verify." >&2
    exit 1
fi

echo ""
echo "========================================================================"
echo "  ADD THIS RECORD IN THE CLOUDOON DNS PANEL FOR trendscore.co.ke"
echo ""
echo "    Type : TXT"
echo "    Name : ${RECORD}"
echo "    Value: ${VALUE}"
echo ""
echo "  Leave the record in place; it is harmless and this hook (or certbot)"
echo "  will show the next value on renewal."
echo "========================================================================"
echo ""
echo "  Waiting for public DNS to show the record (checking every 10s, up to 20 min)..."

# Use a small set of public resolvers rather than only the local stub, so that
# what we see is what Let's Encrypt's validators will see. Any resolver that
# returns the value is enough to let certbot try; if we are too early the CA
# will simply retry with its own backoff and our long wait absorbs it.
check_dns() {
    local resolvers="1.1.1.1 8.8.8.8"
    for resolver in $resolvers; do
        if dig +short +time=5 +tries=1 "@${resolver}" TXT "${RECORD}" 2>/dev/null \
            | tr -d '"' | grep -qF -- "$VALUE"; then
            return 0
        fi
    done
    # Fall back to the system resolver too (Cloudoon's own nameservers answer
    # first here, which is the earliest signal the record has been saved).
    if dig +short +time=5 +tries=1 TXT "${RECORD}" 2>/dev/null \
        | tr -d '"' | grep -qF -- "$VALUE"; then
        return 0
    fi
    return 1
}

for i in $(seq 1 120); do
    if check_dns; then
        echo "  ✓ DNS record visible after $((i * 10)) seconds."
        exit 0
    fi
    if [ $((i % 6)) -eq 0 ]; then
        echo "  ... still waiting ($((i * 10))s elapsed); current TXT: $(dig +short TXT "${RECORD}" 2>/dev/null | tr -d '"' | tr '\n' ' ' | sed 's/^$/none/')"
    fi
    sleep 10
done

echo ""
echo "  ✗ Timed out after 20 minutes without seeing the TXT value."
echo "    Confirm the record was saved in the Cloudoon panel for ${RECORD}, then re-run the issuance command."
exit 1
