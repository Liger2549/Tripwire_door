#!/bin/bash
# Store the NETPIE keys of the web device(s) in /opt/tripwire/.env without showing them, then restart the site.
# Run it in a terminal (it asks for the keys):   ssh -t myuser@5.45.97.103 /opt/tripwire/bin/set-netpie-keys.sh
# Keys: netpie.io -> project Tripwire -> Devices -> tripwire-web (same device group as tripwire-esp32).
# Anyone who opens the site can use these keys: give the site only web devices, never the ESP32's own keys.
set -euo pipefail
K=${TRIPWIRE_HOME:-/opt/tripwire}
ENV="$K/.env"
touch "$ENV" && chmod 600 "$ENV"

ask() {   # ask <suffix> <label>
    local n=$1 label=$2 id token secret
    echo "== $label =="
    read -rp  '  Client ID: ' id
    read -rsp '  Token (hidden): ' token; echo
    read -rsp '  Secret (hidden): ' secret; echo
    id=${id//[[:space:]]/}; token=${token//[[:space:]]/}; secret=${secret//[[:space:]]/}
    if [ -z "$id" ] || [ -z "$token" ] || [ -z "$secret" ]; then echo 'All three are needed. Nothing was changed.'; exit 1; fi
    case "$id$token$secret" in *[!A-Za-z0-9_.~-]*) echo 'Unexpected characters (copy only the values). Nothing was changed.'; exit 1 ;; esac
    sed -i "/^NETPIE_CLIENT_ID$n=/d; /^NETPIE_TOKEN$n=/d; /^NETPIE_SECRET$n=/d" "$ENV"
    printf 'NETPIE_CLIENT_ID%s=%s\nNETPIE_TOKEN%s=%s\nNETPIE_SECRET%s=%s\n' "$n" "$id" "$n" "$token" "$n" "$secret" >> "$ENV"
}

ask "" 'Web device 1 (tripwire-web)'
for n in 2 3 4; do
    read -rp "Add web device $n for one more screen at a time? [y/N] " more
    [ "${more,,}" = y ] || { sed -i "/^NETPIE_CLIENT_ID_$n=/d; /^NETPIE_TOKEN_$n=/d; /^NETPIE_SECRET_$n=/d" "$ENV"; continue; }
    ask "_$n" "Web device $n"
done

echo 'Keys saved. Restarting the site...'
SHA=$(cat "$K/DEPLOYED")
TRIPWIRE_SHA=$SHA docker compose -p tripwire -f "$K/releases/$SHA/deploy/docker-compose.yml" up -d --force-recreate web
sleep 3
docker logs tripwire-web-1 2>&1 | grep 'tripwire:' | tail -1
