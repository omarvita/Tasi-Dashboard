#!/bin/bash
# Fast local run: every test file in its own process at the same time (~7 s instead of ~20 s). Prints failures only.
#   bash tests/run_parallel.sh            V=1 bash tests/run_parallel.sh  → also every file with its time
# run_tests.mjs imports all *.test.mjs files; here its own assertions run with those imports skipped. CI still runs run_tests.mjs itself.
cd "$(dirname "$0")/.." || exit 2
export O=$(mktemp -d)
OWN="tests/.own_tests.$$.mjs"
trap 'rm -f "$OWN"; rm -rf "$O"' EXIT
one() {
  local n; n=$(basename "$1"); case "$n" in .own_tests*) n=run_tests.mjs;; esac
  local s=$SECONDS; node "$1" > "$O/$n.log" 2>&1; local c=$?
  printf '%s exit=%s %ss %s\n' "$n" "$c" $((SECONDS - s)) "$(grep -E '[0-9]+ passed, [0-9]+ failed' "$O/$n.log" | tail -1)"
  [ $c -ne 0 ] && tail -30 "$O/$n.log" >&2
}
export -f one
grep -vE "^[[:space:]]*await import\('\./[a-z_0-9]+\.test\.mjs'\);" tests/run_tests.mjs > "$OWN"
ls tests/*.test.mjs tests/*.test.cjs "$OWN" | xargs -P "$(nproc)" -I{} bash -c 'one {}' | sort > "$O/sum"
# a test file that CI would never run is a silent gap
for f in tests/*.test.mjs; do grep -q "$(basename "$f")" tests/run_tests.mjs || echo "⚠ $(basename "$f") is not imported by run_tests.mjs"; done
grep -vE 'exit=0 .* 0 failed' "$O/sum"
[ -n "$V" ] && cat "$O/sum"
n=$(grep -c exit= "$O/sum"); ok=$(grep -cE 'exit=0 .* 0 failed' "$O/sum")
echo "test files: $n, passed: $ok"
[ "$n" = "$ok" ]
