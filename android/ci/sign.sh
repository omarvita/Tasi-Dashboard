#!/bin/bash
# sign.sh <unsigned.apk> <signed.apk> — signs with the key in $ANDROID_KEY (base64 PKCS#8, made in the dashboard's settings). The certificate is
# worked out from the key with fixed dates and number, so it is the same file every time: Android then accepts each build as an update.
set -euo pipefail; umask 077; D=$(mktemp -d); trap 'rm -rf "$D"' EXIT
printf '%s' "$ANDROID_KEY" | tr -d ' \r\n' | base64 -d > "$D/key.pk8"; openssl pkcs8 -inform DER -in "$D/key.pk8" -nocrypt -out "$D/key.pem"
openssl req -new -key "$D/key.pem" -subj "/CN=TASI Dashboard app" -out "$D/r.csr"; : > "$D/index.txt"; echo 01 > "$D/serial"
printf '[ca]\ndefault_ca=c\n[c]\nnew_certs_dir=%s\ndatabase=%s/index.txt\nserial=%s/serial\ndefault_md=sha256\npolicy=p\nemail_in_dn=no\n[p]\ncommonName=supplied\n' "$D" "$D" "$D" > "$D/ca.cnf"
openssl ca -batch -notext -config "$D/ca.cnf" -selfsign -keyfile "$D/key.pem" -in "$D/r.csr" -startdate 20261201000000Z -enddate 20561201000000Z -out "$D/cert.pem" 2> "$D/ca.log" || { cat "$D/ca.log"; exit 1; }
if [ "${1:-}" = --cert ]; then openssl x509 -in "$D/cert.pem" -noout -fingerprint -sha256 -dates; exit 0; fi
BT=$(ls -d "$ANDROID_HOME"/build-tools/* | sort -V | tail -1); "$BT/zipalign" -f -p 4 "$1" "$D/a.apk"
"$BT/apksigner" sign --key "$D/key.pk8" --cert "$D/cert.pem" --out "$2" "$D/a.apk"; "$BT/apksigner" verify --print-certs "$2" | grep -i sha-256
