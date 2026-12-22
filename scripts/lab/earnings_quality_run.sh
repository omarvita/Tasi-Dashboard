#!/bin/bash
# bash scripts/lab/earnings_quality_run.sh <out dir> <old checkout (pre-fix page, same data/)> — 8 lab runs, 3 at a time (~2 min)
OUT=$1; OLD=$2; cd "$(dirname "$0")/../.." || exit 2; mkdir -p "$OUT"; export NODE_PATH=$(npm root -g) OUT OLD
one() { IFS='|' read -r id port eq <<< "$1"; echo "window.__EQ = $eq;" > "$OUT/$id.js"; root=$PWD; [ "$id" = old ] && root=$OLD
  node scripts/lab/method_lab.cjs --port $port --root "$root" --variant "$OUT/$id.js,scripts/lab/earnings_quality_test.js" --out "$OUT/$id.json" > "$OUT/$id.log" 2>&1; echo "$id exit $?"; }
export -f one
printf '%s\n' 'old|8801|{}' 'off|8802|{f1:0,f2:0,f3:0}' 'f1|8803|{f1:1,f2:0,f3:0}' 'f2|8804|{f1:0,f2:1,f3:0}' 'f2x40|8805|{f1:0,f2:1,f3:0,x:0.40}' \
  'f2x66|8806|{f1:0,f2:1,f3:0,x:0.66}' 'f3|8807|{f1:0,f2:0,f3:1}' 'all|8808|{f1:1,f2:1,f3:1}' | xargs -d '\n' -P 3 -I{} bash -c 'one "{}"'
