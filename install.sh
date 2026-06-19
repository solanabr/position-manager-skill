#!/usr/bin/env bash
set -euo pipefail

# Position Manager Skill — Installer
# Usage: ./install.sh [target-dir]
# Default target: ~/.claude/skills/position-manager/

BOLD='\033[1m'
DIM='\033[2m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m'

# ─── Config ──────────────────────────────────────────────────────────────

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SKILL_SRC="$SCRIPT_DIR/skill"

# Default install location
if [ -n "${1:-}" ]; then
  TARGET_DIR="$1"
elif [ -d ".claude/skills" ]; then
  TARGET_DIR=".claude/skills/position-manager"
elif [ -d "../.claude/skills" ]; then
  TARGET_DIR="../.claude/skills/position-manager"
else
  TARGET_DIR="${HOME}/.claude/skills/position-manager"
fi

# ─── Banner ──────────────────────────────────────────────────────────────

echo ""
echo -e "${BOLD}  Position Manager Skill Installer${NC}"
echo -e "${DIM}  CLMM position management for Solana DEXes${NC}"
echo ""

# ─── Install ─────────────────────────────────────────────────────────────

echo -e "  Target: ${BOLD}${TARGET_DIR}${NC}"

if [ ! -d "$SKILL_SRC" ]; then
  echo -e "  ${RED}Error:${NC} skill/ directory not found alongside installer"
  echo "  Run this script from the position-manager-skill repository root."
  exit 1
fi

mkdir -p "$TARGET_DIR"
cp -r "$SKILL_SRC"/*.md "$TARGET_DIR/"
echo -e "  ${GREEN}✓${NC} Copied skill files to ${TARGET_DIR}"

# ─── .gitignore entry ────────────────────────────────────────────────────

PROJECT_ROOT="$(cd "$TARGET_DIR/../../.." 2>/dev/null && pwd || true)"
if [ -n "$PROJECT_ROOT" ] && [ -f "$PROJECT_ROOT/.gitignore" ]; then
  if ! grep -qF "position-manager" "$PROJECT_ROOT/.gitignore" 2>/dev/null; then
    echo "" >> "$PROJECT_ROOT/.gitignore"
    echo "# Position manager skill (external)" >> "$PROJECT_ROOT/.gitignore"
    echo "skills/position-manager/" >> "$PROJECT_ROOT/.gitignore"
    echo -e "  ${GREEN}✓${NC} Added to .gitignore"
  fi
fi

# ─── Summary ─────────────────────────────────────────────────────────────

echo ""
echo -e "  ${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo -e "  ${GREEN}  Installation complete!${NC}"
echo -e "  ${GREEN}━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━${NC}"
echo ""
echo -e "  ${BOLD}Files installed:${NC}"
for f in "$TARGET_DIR"/*.md; do
  echo -e "    ${DIM}→${NC} $(basename "$f")"
done
echo ""
echo -e "  ${BOLD}Next steps:${NC}"
echo "    1. Add to your Solana AI Kit:"
echo "       git submodule add https://github.com/CoachCryptos/position-manager-skill .claude/skills/ext/position-manager"
echo "    2. Install npm dependencies:"
echo "       npm install @raydium-io/raydium-sdk-v2 @orca-so/whirlpools-sdk @meteora-ag/dlmm"
echo "    3. Load in Claude Code / Codex:"
echo "       SKILL.md is the entry point — agents route to specialized files automatically"
echo ""
