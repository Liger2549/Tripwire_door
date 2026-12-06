#!/bin/sh
# Runs when the nginx container starts: writes /config.js from the NETPIE_* variables in /opt/tripwire/.env.
# NETPIE_CLIENT_ID / NETPIE_TOKEN / NETPIE_SECRET is the first web device; _2, _3, _4 add more
# (NETPIE allows one connection per device, so each extra device lets one more screen be open at the same time).
# Values may only hold letters, digits and - _ . ~ (set-netpie-keys.sh checks this); others are skipped.
set -eu
out=/usr/share/nginx/html/config.js
devices=""
count=0
for n in "" _2 _3 _4; do
    eval "id=\${NETPIE_CLIENT_ID$n:-}; tok=\${NETPIE_TOKEN$n:-}; sec=\${NETPIE_SECRET$n:-}"
    [ -n "$id" ] && [ -n "$tok" ] || continue
    case "$id$tok$sec" in
        *[!A-Za-z0-9_.~-]*) echo "tripwire: NETPIE keys$n contain unexpected characters, skipped" >&2; continue ;;
    esac
    devices="$devices{\"clientId\":\"$id\",\"token\":\"$tok\",\"secret\":\"$sec\"},"
    count=$((count + 1))
done
url=${NETPIE_WS_URL:-wss://mqtt.netpie.io:443/mqtt}
case "$url" in wss://*) ;; *) url=wss://mqtt.netpie.io:443/mqtt ;; esac
case "$url" in *[\"\\]*) url=wss://mqtt.netpie.io:443/mqtt ;; esac
printf 'window.TRIPWIRE_CONFIG = {"url":"%s","devices":[%s]};\n' "$url" "${devices%,}" > "$out"
echo "tripwire: wrote config.js with $count NETPIE device key(s)"
