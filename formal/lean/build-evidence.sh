#!/usr/bin/env bash
# Rebuild the FV06 Lean proof from clean and write evidence/FV06/lean/build.txt.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
out="$here/../../evidence/FV06/lean/build.txt"
lake="${LAKE:-$HOME/.elan/bin/lake}"
cd "$here"
{
  echo "# FV06 Lean build, $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "# toolchain: $(cat lean-toolchain)"
  echo "# command: rm -rf .lake && $lake build -v"
  echo
  rm -rf .lake
  status=0
  "$lake" build -v 2>&1 || status=$?
  echo
  echo "# exit status of lake build: $status"
  echo
  echo "# grep -nwE 'sorry|admit|axiom|native_decide' *.lean"
  echo "# (-w: the word 'axioms' in '#print axioms' does not match 'axiom')"
  grep -nwE 'sorry|admit|axiom|native_decide' ./*.lean || echo "(no hits)"
} > "$out"
echo "wrote $out"
