#!/usr/bin/env bash
# Install the position-manager skill into your Claude skills directory.
set -euo pipefail

DEST="${1:-$HOME/.claude/skills/position-manager}"
SRC="$(cd "$(dirname "$0")" && pwd)/skill"

if [ ! -f "$SRC/SKILL.md" ]; then
  echo "error: $SRC/SKILL.md not found" >&2
  exit 1
fi

mkdir -p "$DEST"
cp -R "$SRC/." "$DEST/"
echo "Installed position-manager skill -> $DEST"
echo "Entry point: $DEST/SKILL.md"
