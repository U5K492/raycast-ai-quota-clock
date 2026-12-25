#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

if [ "$#" -ne 1 ] || ! printf '%s\n' "$1" | grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+$'; then
  echo "Usage: sh scripts/update.sh vMAJOR.MINOR.PATCH" >&2
  exit 1
fi
changes=$(git status --porcelain)
if [ -n "$changes" ]; then
  echo "Save local changes before updating." >&2
  exit 1
fi

git fetch --no-tags origin "refs/tags/$1:refs/tags/$1"
git checkout --detach --no-overwrite-ignore "refs/tags/$1"
exec sh scripts/install.sh
