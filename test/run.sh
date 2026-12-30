#!/bin/bash
# build once, then run the named tests side by side; prints only problems
cd "$(dirname "$0")/.."; npx vite build > test/out/build.log 2>&1 || { grep -vE "node_modules|^\s*at " test/out/build.log | head -30; exit 1; }
for t in "$@"; do node test/${t/:/.mjs }$([[ $t == *:* ]] || echo .mjs) > test/out/${t/:/-}.log 2>&1 & done; wait
for t in "$@"; do echo "== $t: $(grep -c '^ok' test/out/${t/:/-}.log) ok"; grep -v '^ok' test/out/${t/:/-}.log | cut -c1-900; done
