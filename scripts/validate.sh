#!/usr/bin/env bash
set -euo pipefail

# Position Manager Skill Validator
# Checks structure, content, and quality of the skill package.

SKILL_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ERRORS=0
WARNINGS=0

pass()  { echo "  ✅ $1"; }
warn()  { echo "  ⚠️  $1"; WARNINGS=$((WARNINGS + 1)); }
fail()  { echo "  ❌ $1"; ERRORS=$((ERRORS + 1)); }

section() { echo ""; echo "━━━ $1 ━━━"; }

# ── 1. File structure ─────────────────────────────────────────────────
section "File Structure"
REQUIRED_FILES=(
  "README.md" "CLAUDE.md" "install.sh" "marketplace.json"
  "skill/SKILL.md"
  "mcp/index.js" "mcp/package.json"
  "commands/analyze-positions.md"
  "commands/track-pnl.md"
  "commands/check-risk.md"
  "commands/suggest-rebalance.md"
  "commands/open-position.md"
  "agents/position-analyst.md" "agents/risk-manager.md" "agents/rebalance-advisor.md"
)
for f in "${REQUIRED_FILES[@]}"; do
  if [[ -f "$SKILL_DIR/$f" ]]; then
    pass "$f exists"
  else
    fail "Missing required file: $f"
  fi
done

# ── 2. YAML frontmatter ──────────────────────────────────────────────
section "YAML Frontmatter"
for md in "$SKILL_DIR"/commands/*.md "$SKILL_DIR"/agents/*.md "$SKILL_DIR"/skill/*.md; do
  [[ -f "$md" ]] || continue
  base="$(basename "$md")"
  first_line="$(head -1 "$md")"
  if [[ "$first_line" == "---" ]]; then
    # Check closing delimiter exists within first 30 lines
    if head -30 "$md" | awk 'NR>1 && /^---/{found=1; exit} END{exit !found}'; then
      pass "$base: valid frontmatter"
    else
      fail "$base: unclosed frontmatter block"
    fi
  else
    fail "$base: missing YAML frontmatter (no opening ---)"
  fi
done

# ── 3. Broken internal links ─────────────────────────────────────────
section "Internal Links"
for md in "$SKILL_DIR"/commands/*.md "$SKILL_DIR"/agents/*.md "$SKILL_DIR"/skill/*.md "$SKILL_DIR"/*.md; do
  [[ -f "$md" ]] || continue
  base="$(basename "$md")"
  links=$(grep -oP '\[.*?\]\(\K[^)]+' "$md" 2>/dev/null | grep -v '^http' || true)
  for link in $links; do
    # Strip anchors
    clean_link="${link%%#*}"
    [[ -z "$clean_link" ]] && continue
    target="$SKILL_DIR/$clean_link"
    if [[ ! -e "$target" ]]; then
      fail "$base: broken link -> $clean_link"
    fi
  done
done

# ── 4. AI artifacts ──────────────────────────────────────────────────
section "AI Artifacts"
for md in "$SKILL_DIR"/commands/*.md "$SKILL_DIR"/agents/*.md "$SKILL_DIR"/skill/*.md \
          "$SKILL_DIR"/*.md "$SKILL_DIR"/templates/*.md "$SKILL_DIR"/examples/*.md; do
  [[ -f "$md" ]] || continue
  base="$(basename "$md")"
  if grep -qP '[\x{4e00}-\x{9fff}]' "$md" 2>/dev/null; then
    fail "$base: contains Chinese/CJK characters"
  fi
  if grep -qiP '(lorem ipsum|placeholder text|TODO: replace|fill in here|example placeholder)' "$md" 2>/dev/null; then
    fail "$base: contains placeholder text"
  fi
done

# ── 5. Install script syntax ─────────────────────────────────────────
section "Install Script"
if [[ -f "$SKILL_DIR/install.sh" ]]; then
  if bash -n "$SKILL_DIR/install.sh" 2>/dev/null; then
    pass "install.sh: syntax OK"
  else
    fail "install.sh: syntax error"
  fi
  if head -1 "$SKILL_DIR/install.sh" | grep -q 'bash'; then
    pass "install.sh: has bash shebang"
  else
    warn "install.sh: missing #!/usr/bin/env bash shebang"
  fi
  if grep -q 'set -e' "$SKILL_DIR/install.sh"; then
    pass "install.sh: uses set -e"
  else
    warn "install.sh: missing 'set -e' (recommended)"
  fi
fi

# ── 6. MCP server ────────────────────────────────────────────────────
section "MCP Server"
if [[ -f "$SKILL_DIR/mcp/index.js" ]]; then
  for tool in get_positions get_pool_info calculate_il get_lending_health get_token_price calculate_pnl generate_dashboard track_history get_explorer_links; do
    if grep -q "\"$tool\"" "$SKILL_DIR/mcp/index.js"; then
      pass "Tool '$tool' registered"
    else
      fail "Tool '$tool' not found in mcp/index.js"
    fi
  done
  if grep -q '"type": "module"' "$SKILL_DIR/mcp/package.json" 2>/dev/null; then
    pass "mcp/package.json: ESM module type"
  fi
fi

# ── Summary ───────────────────────────────────────────────────────────
section "Summary"
echo "  Errors:   $ERRORS"
echo "  Warnings: $WARNINGS"
if [[ $ERRORS -gt 0 ]]; then
  echo "  Result:   FAILED"
  exit 1
else
  echo "  Result:   PASSED"
  exit 0
fi
