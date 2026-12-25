#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
expected="v$(node -p "require('./package.json').version")"
if [ "${1:-}" != "$expected" ]; then
  echo "Expected release tag $expected" >&2
  exit 1
fi
