#!/usr/bin/env bash
# DNS-01 cleanup hook for the Let's Encrypt wildcard certificate of *.trendscore.co.ke.
#
# The challenge TXT records live in the Cloudoon DNS panel, which has no scriptable
# API on this host, so there is nothing to remove automatically. The record left
# behind is inert (_acme-challenge.* is only read during validation), and when the
# next renewal runs the hook prints the new value to add.
echo "  (DNS cleanup) The _acme-challenge TXT record can be removed from the Cloudoon panel at any time; it is not consulted outside the challenge."
exit 0
